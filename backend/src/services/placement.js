const Host = require('../models/Host');
const VM = require('../models/VM');
const SystemSetting = require('../models/SystemSetting');
const { SYSTEM_CONFIG } = require('../config/system');

const PLACEMENT_SETTING_KEY = 'placementPolicy';

/**
 * Pure calculation of live resource usage per host from Running VMs only.
 * Stopped and Terminated VMs do not consume CPU or RAM.
 */
function computeHostsWithUsage(hosts, vms) {
  return hosts.map((host) => {
    const h = typeof host.toObject === 'function' ? host.toObject() : { ...host };
    const hostedVms = vms.filter(
      (vm) => vm.hostId === h.hostId && vm.status !== 'Terminated'
    );
    const runningVms = hostedVms.filter((vm) => vm.status === 'Running');
    const stoppedVms = hostedVms.filter((vm) => vm.status === 'Stopped');

    const usedVcpu = runningVms.reduce((sum, vm) => sum + vm.vcpu, 0);
    const usedRamGb = runningVms.reduce((sum, vm) => sum + vm.ramGb, 0);
    const freeVcpu = Math.max(0, h.vcpuCapacity - usedVcpu);
    const freeRamGb = Math.max(0, h.ramCapacityGb - usedRamGb);

    return {
      hostId: h.hostId,
      name: h.name,
      zone: h.zone,
      status: h.status || 'Online',
      physicalCores: h.physicalCores,
      cpuOvercommitRatio: SYSTEM_CONFIG.cpuOvercommitRatio,
      vcpuCapacity: h.vcpuCapacity,
      ramCapacityGb: h.ramCapacityGb,
      usedVcpu,
      freeVcpu,
      usedRamGb,
      freeRamGb,
      cpuUtilizationPct: h.vcpuCapacity > 0 ? Math.round((usedVcpu / h.vcpuCapacity) * 1000) / 10 : 0,
      ramUtilizationPct: h.ramCapacityGb > 0 ? Math.round((usedRamGb / h.ramCapacityGb) * 1000) / 10 : 0,
      runningVmCount: runningVms.length,
      stoppedVmCount: stoppedVms.length,
      vms: hostedVms.map((vm) => ({
        _id: vm._id,
        name: vm.name,
        tenantId: vm.tenantId,
        vcpu: vm.vcpu,
        ramGb: vm.ramGb,
        osImage: vm.osImage,
        status: vm.status,
      })),
    };
  });
}

/**
 * Pure placement algorithm.
 * - Best-Fit: pick fitting host with the tightest remaining normalized fit.
 * - First-Fit: pick the first fitting host in hostId order.
 * Returns { host, reason }.
 */
function selectHost(hostsWithUsage, reqVcpu, reqRamGb, policy = SYSTEM_CONFIG.defaultPlacementPolicy, excludeHostId = null) {
  const onlineHosts = [...hostsWithUsage]
    .filter((h) => h.status === 'Online' && h.hostId !== excludeHostId)
    .sort((a, b) => a.hostId.localeCompare(b.hostId, undefined, { numeric: true }));

  if (onlineHosts.length === 0) {
    return {
      host: null,
      reason: excludeHostId
        ? `No other online host is available (excluding ${excludeHostId}).`
        : 'No online hosts are available in the cluster.',
    };
  }

  const fitting = onlineHosts.filter(
    (h) => h.freeVcpu >= reqVcpu && h.freeRamGb >= reqRamGb
  );

  if (fitting.length === 0) {
    return {
      host: null,
      reason: buildRejectionReason(onlineHosts, reqVcpu, reqRamGb),
    };
  }

  if (policy === 'First-Fit') {
    return { host: fitting[0], reason: null };
  }

  // Default: Best-Fit (minimize leftover normalized RAM + vCPU slack)
  fitting.sort((a, b) => {
    const scoreA =
      (a.freeRamGb - reqRamGb) / a.ramCapacityGb +
      (a.freeVcpu - reqVcpu) / a.vcpuCapacity;
    const scoreB =
      (b.freeRamGb - reqRamGb) / b.ramCapacityGb +
      (b.freeVcpu - reqVcpu) / b.vcpuCapacity;

    if (Math.abs(scoreA - scoreB) > 1e-9) return scoreA - scoreB;
    if (a.freeRamGb !== b.freeRamGb) return a.freeRamGb - b.freeRamGb;
    if (a.freeVcpu !== b.freeVcpu) return a.freeVcpu - b.freeVcpu;
    return a.hostId.localeCompare(b.hostId, undefined, { numeric: true });
  });

  return { host: fitting[0], reason: null };
}

function buildRejectionReason(onlineHosts, reqVcpu, reqRamGb) {
  const hostsWithRam = onlineHosts.filter((h) => h.freeRamGb >= reqRamGb);
  const hostsWithVcpu = onlineHosts.filter((h) => h.freeVcpu >= reqVcpu);

  const maxRamHost = onlineHosts.reduce((best, h) =>
    h.freeRamGb > best.freeRamGb ? h : best
  );
  const maxVcpuHost = onlineHosts.reduce((best, h) =>
    h.freeVcpu > best.freeVcpu ? h : best
  );

  if (hostsWithRam.length === 0 && hostsWithVcpu.length === 0) {
    return `No host has ${reqVcpu} free vCPU (max: ${maxVcpuHost.freeVcpu} on ${maxVcpuHost.hostId}) or ${reqRamGb} GB free RAM (max: ${maxRamHost.freeRamGb} GB on ${maxRamHost.hostId}).`;
  }
  if (hostsWithRam.length === 0) {
    return `No host has ${reqRamGb} GB free RAM (max available: ${maxRamHost.freeRamGb} GB on ${maxRamHost.hostId}).`;
  }
  if (hostsWithVcpu.length === 0) {
    return `No host has ${reqVcpu} free vCPU (max available: ${maxVcpuHost.freeVcpu} vCPU on ${maxVcpuHost.hostId}).`;
  }
  return `No single host has both ${reqVcpu} free vCPU and ${reqRamGb} GB free RAM together (best free vCPU: ${maxVcpuHost.freeVcpu} on ${maxVcpuHost.hostId}; best free RAM: ${maxRamHost.freeRamGb} GB on ${maxRamHost.hostId}).`;
}

async function getActivePlacementPolicy() {
  const setting = await SystemSetting.findOne({ key: PLACEMENT_SETTING_KEY }).lean();
  if (
    setting &&
    SYSTEM_CONFIG.allowedPlacementPolicies.includes(setting.value)
  ) {
    return setting.value;
  }
  return SYSTEM_CONFIG.defaultPlacementPolicy;
}

async function setActivePlacementPolicy(policy, updatedBy) {
  if (!SYSTEM_CONFIG.allowedPlacementPolicies.includes(policy)) {
    throw new Error(`Invalid placement policy: ${policy}`);
  }
  await SystemSetting.findOneAndUpdate(
    { key: PLACEMENT_SETTING_KEY },
    { value: policy, updatedBy: updatedBy || 'admin' },
    { upsert: true, new: true }
  );
  return policy;
}

async function getClusterSnapshot() {
  const [hosts, vms, placementPolicy] = await Promise.all([
    Host.find().sort({ hostId: 1 }).lean(),
    VM.find({ status: { $ne: 'Terminated' } }).lean(),
    getActivePlacementPolicy(),
  ]);

  const hostsWithUsage = computeHostsWithUsage(hosts, vms);
  return { hosts: hostsWithUsage, placementPolicy };
}

module.exports = {
  PLACEMENT_SETTING_KEY,
  computeHostsWithUsage,
  selectHost,
  buildRejectionReason,
  getActivePlacementPolicy,
  setActivePlacementPolicy,
  getClusterSnapshot,
};
