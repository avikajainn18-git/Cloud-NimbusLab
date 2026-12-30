const assert = require('assert');
const { SYSTEM_CONFIG } = require('../src/config/system');
const { computeHostsWithUsage, selectHost } = require('../src/services/placement');
const { calculateTenantBillFromEvents } = require('../src/services/billing');

// 1. Verify Problem 1 system parameters
assert.strictEqual(SYSTEM_CONFIG.physicalHostCount, 4, 'Must have 4 physical hosts');
assert.strictEqual(SYSTEM_CONFIG.physicalCoresPerHost, 16, 'Must have 16 physical cores per host');
assert.strictEqual(SYSTEM_CONFIG.ramGbPerHost, 32, 'Must have 32 GB RAM per host');
assert.strictEqual(SYSTEM_CONFIG.cpuOvercommitRatio, 1.5, 'CPU overcommit must be 1.5');
assert.strictEqual(SYSTEM_CONFIG.vcpuCapacityPerHost, 24, 'Virtual CPU capacity must be 24 vCPU per host');
assert.strictEqual(SYSTEM_CONFIG.defaultPlacementPolicy, 'Best-Fit', 'Default policy must be Best-Fit');
assert.strictEqual(SYSTEM_CONFIG.billingRates.perVcpuHour, 3, 'vCPU rate must be ₹3/vCPU-hour');
assert.strictEqual(SYSTEM_CONFIG.billingRates.perRamGbHour, 0.5, 'RAM rate must be ₹0.50/GB-hour');
assert.ok(SYSTEM_CONFIG.osImages.length >= 4, 'Must have at least 4 OS images');

const baseHosts = SYSTEM_CONFIG.defaultHosts.map((h) => ({
  ...h,
  physicalCores: 16,
  vcpuCapacity: 24,
  ramCapacityGb: 32,
  status: 'Online',
}));

// 2. Verify host usage computation ignores Stopped & Terminated VMs
const vms = [
  { _id: '1', name: 'vm-a', tenantId: 'cse-lab', hostId: 'host-1', vcpu: 8, ramGb: 16, status: 'Running', osImage: 'ubuntu-24.04' },
  { _id: '2', name: 'vm-b', tenantId: 'cse-lab', hostId: 'host-1', vcpu: 10, ramGb: 16, status: 'Stopped', osImage: 'ubuntu-24.04' },
  { _id: '3', name: 'vm-c', tenantId: 'ai-club', hostId: 'host-2', vcpu: 20, ramGb: 24, status: 'Running', osImage: 'python-lab' },
  { _id: '4', name: 'vm-d', tenantId: 'ai-club', hostId: 'host-3', vcpu: 24, ramGb: 32, status: 'Terminated', osImage: 'debian-12' },
];

const usage = computeHostsWithUsage(baseHosts, vms);
const h1 = usage.find((h) => h.hostId === 'host-1');
assert.strictEqual(h1.usedVcpu, 8, 'Stopped VM must not consume vCPU');
assert.strictEqual(h1.freeVcpu, 16);
assert.strictEqual(h1.usedRamGb, 16, 'Stopped VM must not consume RAM');
assert.strictEqual(h1.freeRamGb, 16);
assert.strictEqual(h1.runningVmCount, 1);
assert.strictEqual(h1.stoppedVmCount, 1);

const h2 = usage.find((h) => h.hostId === 'host-2');
assert.strictEqual(h2.freeVcpu, 4);
assert.strictEqual(h2.freeRamGb, 8);

const h3 = usage.find((h) => h.hostId === 'host-3');
assert.strictEqual(h3.freeVcpu, 24, 'Terminated VM must not consume vCPU');
assert.strictEqual(h3.freeRamGb, 32, 'Terminated VM must not consume RAM');

// 3. Best-Fit picks host-2 (4 free vCPU, 8 free RAM) for a 4 vCPU, 8 GB VM
const bf = selectHost(usage, 4, 8, 'Best-Fit');
assert.strictEqual(bf.host.hostId, 'host-2', 'Best-Fit should choose tightest fitting host (host-2)');

// 4. First-Fit picks host-1 (first host in order that fits)
const ff = selectHost(usage, 4, 8, 'First-Fit');
assert.strictEqual(ff.host.hostId, 'host-1', 'First-Fit should choose first fitting host (host-1)');

// 5. Rejection reasons explain exact bottleneck
const fullHosts = usage.map((h) => ({ ...h, freeVcpu: 10, freeRamGb: 8 }));
const rejRam = selectHost(fullHosts, 4, 12, 'Best-Fit');
assert.strictEqual(rejRam.host, null);
assert.ok(rejRam.reason.includes('12 GB free RAM'), `Expected RAM rejection reason, got: ${rejRam.reason}`);

const cpuLimitedHosts = usage.map((h) => ({ ...h, freeVcpu: 2, freeRamGb: 20 }));
const rejCpu = selectHost(cpuLimitedHosts, 4, 8, 'Best-Fit');
assert.strictEqual(rejCpu.host, null);
assert.ok(rejCpu.reason.includes('4 free vCPU'), `Expected vCPU rejection reason, got: ${rejCpu.reason}`);

// 6. Billing reconstructs Running periods ONLY (stopped gap MUST NOT be billed)
const t0 = new Date('2026-12-30T10:00:00.000Z');
const t1 = new Date('2026-12-30T12:00:00.000Z'); // +2h running
const t2 = new Date('2026-12-30T17:00:00.000Z'); // +5h stopped (MUST NOT BE BILLED)
const t3 = new Date('2026-12-30T18:00:00.000Z'); // +1h running
const t4 = new Date('2026-12-30T20:00:00.000Z'); // +2h terminated (MUST NOT BE BILLED)

const billEvents = [
  { vmId: 'vm1', vmName: 'lab-1', tenantId: 'cse-lab', type: 'CREATE', vcpu: 2, ramGb: 4, timestamp: t0 },
  { vmId: 'vm1', vmName: 'lab-1', tenantId: 'cse-lab', type: 'STOP', vcpu: 2, ramGb: 4, timestamp: t1 },
  { vmId: 'vm1', vmName: 'lab-1', tenantId: 'cse-lab', type: 'START', vcpu: 2, ramGb: 4, timestamp: t2 },
  { vmId: 'vm1', vmName: 'lab-1', tenantId: 'cse-lab', type: 'TERMINATE', vcpu: 2, ramGb: 4, timestamp: t3 },
];

const bill = calculateTenantBillFromEvents(
  'cse-lab',
  billEvents,
  { vm1: { name: 'lab-1', status: 'Terminated', vcpu: 2, ramGb: 4 } },
  t4
);

// Total running = 2h + 1h = 3h
// vCPU-hours = 2 * 3 = 6 -> 6 * ₹3 = ₹18
// RAM GB-hours = 4 * 3 = 12 -> 12 * ₹0.50 = ₹6
// Total = ₹24
assert.strictEqual(bill.summary.runningPeriodCount, 2, 'Should have exactly 2 running periods');
assert.strictEqual(bill.summary.totalVcpuHours, 6, 'vCPU-hours must be 6 (stopped time excluded)');
assert.strictEqual(bill.summary.totalRamGbHours, 12, 'RAM GB-hours must be 12 (stopped time excluded)');
assert.strictEqual(bill.summary.totalCpuCost, 18, 'CPU cost must be ₹18');
assert.strictEqual(bill.summary.totalRamCost, 6, 'RAM cost must be ₹6');
assert.strictEqual(bill.summary.totalCost, 24, 'Total bill must be ₹24');

console.log('ALL LOGIC TESTS PASSED!');
