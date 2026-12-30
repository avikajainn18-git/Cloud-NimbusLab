const EventLog = require('../models/EventLog');
const VM = require('../models/VM');
const { SYSTEM_CONFIG } = require('../config/system');

const MS_PER_HOUR = 3600000;

function round(num, decimals = 4) {
  const factor = Math.pow(10, decimals);
  return Math.round(num * factor) / factor;
}

/**
 * Pure billing reconstruction from persisted lifecycle events.
 * Strictly sums Running periods only:
 *   - CREATE or START opens a running interval.
 *   - STOP or TERMINATE closes the open running interval.
 *   - Stopped periods and post-termination time are NEVER billed.
 *   - If an interval is still open, it is closed at `now` (marked isLive: true).
 */
function calculateTenantBillFromEvents(tenantId, events, vmsById = {}, now = new Date()) {
  const rates = SYSTEM_CONFIG.billingRates;
  const nowMs = new Date(now).getTime();

  // Group relevant lifecycle events by VM id
  const eventsByVm = new Map();
  for (const ev of events) {
    if (!['CREATE', 'START', 'STOP', 'TERMINATE'].includes(ev.type)) continue;
    const key = String(ev.vmId);
    if (!eventsByVm.has(key)) eventsByVm.set(key, []);
    eventsByVm.get(key).push(ev);
  }

  let totalVcpuHours = 0;
  let totalRamGbHours = 0;
  let totalCpuCost = 0;
  let totalRamCost = 0;

  const vmBreakdown = [];

  for (const [vmId, vmEvents] of eventsByVm.entries()) {
    vmEvents.sort((a, b) => {
      const diff = new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
      if (diff !== 0) return diff;
      // Deterministic tie-breaker: start events before stop events at identical timestamp
      const order = { CREATE: 0, START: 1, STOP: 2, TERMINATE: 3 };
      return (order[a.type] ?? 9) - (order[b.type] ?? 9);
    });

    const latestEvent = vmEvents[vmEvents.length - 1];
    const vmMeta = vmsById[vmId] || {};

    let openStart = null;
    const periods = [];

    for (const ev of vmEvents) {
      const ts = new Date(ev.timestamp);
      const tsMs = ts.getTime();
      if (Number.isNaN(tsMs)) continue;

      if (ev.type === 'CREATE' || ev.type === 'START') {
        if (!openStart) {
          openStart = {
            startedAt: ts,
            startMs: tsMs,
            vcpu: ev.vcpu ?? vmMeta.vcpu ?? 0,
            ramGb: ev.ramGb ?? vmMeta.ramGb ?? 0,
          };
        }
      } else if ((ev.type === 'STOP' || ev.type === 'TERMINATE') && openStart) {
        const endMs = Math.max(openStart.startMs, tsMs);
        periods.push(buildPeriod(openStart, new Date(endMs), endMs, false, rates));
        openStart = null;
      }
    }

    // If still running at billing time, close interval at `now`
    if (openStart) {
      const endMs = Math.max(openStart.startMs, nowMs);
      periods.push(buildPeriod(openStart, new Date(endMs), endMs, true, rates));
    }

    const vmVcpuHours = periods.reduce((s, p) => s + p.vcpuHours, 0);
    const vmRamGbHours = periods.reduce((s, p) => s + p.ramGbHours, 0);
    const vmCpuCost = periods.reduce((s, p) => s + p.cpuCost, 0);
    const vmRamCost = periods.reduce((s, p) => s + p.ramCost, 0);
    const vmTotalHours = periods.reduce((s, p) => s + p.durationHours, 0);

    totalVcpuHours += vmVcpuHours;
    totalRamGbHours += vmRamGbHours;
    totalCpuCost += vmCpuCost;
    totalRamCost += vmRamCost;

    vmBreakdown.push({
      vmId,
      vmName: vmMeta.name || latestEvent.vmName,
      status: vmMeta.status || (openStart ? 'Running' : latestEvent.type === 'TERMINATE' ? 'Terminated' : 'Stopped'),
      osImage: vmMeta.osImage || latestEvent.osImage || null,
      vcpu: vmMeta.vcpu ?? latestEvent.vcpu,
      ramGb: vmMeta.ramGb ?? latestEvent.ramGb,
      runningHours: round(vmTotalHours, 4),
      vcpuHours: round(vmVcpuHours, 4),
      ramGbHours: round(vmRamGbHours, 4),
      cpuCost: round(vmCpuCost, 2),
      ramCost: round(vmRamCost, 2),
      totalCost: round(vmCpuCost + vmRamCost, 2),
      runningPeriods: periods,
    });
  }

  // Sort VMs by highest cost first
  vmBreakdown.sort((a, b) => b.totalCost - a.totalCost);

  return {
    tenantId,
    generatedAt: new Date(nowMs).toISOString(),
    currency: rates.currency,
    symbol: rates.symbol,
    rates: {
      perVcpuHour: rates.perVcpuHour,
      perRamGbHour: rates.perRamGbHour,
    },
    method: 'event_log_running_periods',
    summary: {
      vmCount: vmBreakdown.length,
      runningPeriodCount: vmBreakdown.reduce((s, vm) => s + vm.runningPeriods.length, 0),
      totalVcpuHours: round(totalVcpuHours, 4),
      totalRamGbHours: round(totalRamGbHours, 4),
      totalCpuCost: round(totalCpuCost, 2),
      totalRamCost: round(totalRamCost, 2),
      totalCost: round(totalCpuCost + totalRamCost, 2),
    },
    vms: vmBreakdown,
  };
}

function buildPeriod(openStart, endedAt, endMs, isLive, rates) {
  const durationHours = (endMs - openStart.startMs) / MS_PER_HOUR;
  const vcpuHours = openStart.vcpu * durationHours;
  const ramGbHours = openStart.ramGb * durationHours;
  const cpuCost = vcpuHours * rates.perVcpuHour;
  const ramCost = ramGbHours * rates.perRamGbHour;

  return {
    startedAt: openStart.startedAt.toISOString(),
    endedAt: endedAt.toISOString(),
    isLive,
    vcpu: openStart.vcpu,
    ramGb: openStart.ramGb,
    durationHours: round(durationHours, 4),
    vcpuHours: round(vcpuHours, 4),
    ramGbHours: round(ramGbHours, 4),
    cpuCost: round(cpuCost, 4),
    ramCost: round(ramCost, 4),
    totalCost: round(cpuCost + ramCost, 4),
  };
}

async function getTenantBill(tenantId) {
  const normalizedTenant = String(tenantId).trim().toLowerCase();
  const [events, vms] = await Promise.all([
    EventLog.find({
      tenantId: normalizedTenant,
      type: { $in: ['CREATE', 'START', 'STOP', 'TERMINATE'] },
    })
      .sort({ timestamp: 1, _id: 1 })
      .lean(),
    VM.find({ tenantId: normalizedTenant }).lean(),
  ]);

  const vmsById = {};
  for (const vm of vms) {
    vmsById[String(vm._id)] = vm;
  }

  return calculateTenantBillFromEvents(normalizedTenant, events, vmsById, new Date());
}

module.exports = {
  calculateTenantBillFromEvents,
  getTenantBill,
};
