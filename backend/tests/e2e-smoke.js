/**
 * End-to-end smoke test against a live NimbusLab API instance.
 * Usage:
 *   BASE_URL=http://localhost:5000 node tests/e2e-smoke.js
 *   BASE_URL=https://your-app.onrender.com node tests/e2e-smoke.js
 */
const assert = require('assert');

const BASE_URL = (process.env.BASE_URL || 'http://localhost:5000').replace(/\/+$/, '');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@nimbuslab.local';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@123';
const TENANT_EMAIL = process.env.TENANT_EMAIL || 'cse@nimbuslab.local';
const TENANT_PASSWORD = process.env.TENANT_PASSWORD || 'Tenant@123';

async function req(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: options.method || 'GET',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

async function main() {
  console.log(`Running NimbusLab E2E smoke test against ${BASE_URL}`);

  // 1. /health
  const health = await req('/health');
  assert.strictEqual(health.status, 200, `Expected /health 200, got ${health.status}`);
  assert.strictEqual(health.data.problem, 1, 'problem must equal 1');
  assert.ok(health.data.roll_no && health.data.commit, '/health must include roll_no and commit');
  console.log('✓ GET /health:', JSON.stringify(health.data));

  // 2. Login admin + tenant
  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  });
  assert.strictEqual(adminLogin.status, 200, 'Admin login failed');
  const adminToken = adminLogin.data.token;

  const tenantLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: TENANT_EMAIL, password: TENANT_PASSWORD },
  });
  assert.strictEqual(tenantLogin.status, 200, 'Tenant login failed');
  const tenantToken = tenantLogin.data.token;
  console.log('✓ Auth logins passed (admin + cse-lab)');

  // 3. GET /api/hosts
  const hostsRes = await req('/api/hosts', { token: adminToken });
  assert.strictEqual(hostsRes.status, 200);
  assert.strictEqual(hostsRes.data.hosts.length, 4, 'Must have 4 hosts');
  assert.strictEqual(hostsRes.data.hosts[0].physicalCores, 16);
  assert.strictEqual(hostsRes.data.hosts[0].vcpuCapacity, 24);
  assert.strictEqual(hostsRes.data.hosts[0].ramCapacityGb, 32);
  console.log(`✓ GET /api/hosts: 4 hosts verified (policy=${hostsRes.data.placementPolicy})`);

  // 4. Create VM as tenant cse-lab
  const createRes = await req('/api/vms', {
    method: 'POST',
    token: tenantToken,
    body: { name: `smoke-${Date.now()}`, vcpu: 2, ramGb: 4, osImage: 'ubuntu-24.04' },
  });
  assert.strictEqual(createRes.status, 201, `Create VM failed: ${JSON.stringify(createRes.data)}`);
  const vm = createRes.data.vm;
  console.log(`✓ POST /api/vms: created ${vm.name} on ${vm.hostId}`);

  // 5. Over-sized rejection check
  const rejectRes = await req('/api/vms', {
    method: 'POST',
    token: tenantToken,
    body: { name: 'too-big', vcpu: 2, ramGb: 64, osImage: 'ubuntu-24.04' },
  });
  assert.strictEqual(rejectRes.status, 409, 'Expected 409 for oversized VM');
  console.log(`✓ Oversized VM rejected (409): ${rejectRes.data.error}`);

  // 6. Tenant isolation checks
  const otherBill = await req('/api/tenants/ai-club/bill', { token: tenantToken });
  assert.strictEqual(otherBill.status, 403, 'Tenant must not read another tenant bill');
  const tenantMigrate = await req(`/api/vms/${vm._id}`, {
    method: 'PATCH',
    token: tenantToken,
    body: { action: 'migrate', targetHostId: vm.hostId === 'host-1' ? 'host-2' : 'host-1' },
  });
  assert.strictEqual(tenantMigrate.status, 403, 'Tenant must not migrate VMs');
  console.log('✓ Tenant isolation verified (403 on cross-tenant bill & migration)');

  // 7. Admin live migration
  const targetHostId = vm.hostId === 'host-1' ? 'host-2' : 'host-1';
  const migrateRes = await req(`/api/vms/${vm._id}`, {
    method: 'PATCH',
    token: adminToken,
    body: { action: 'migrate', targetHostId },
  });
  assert.strictEqual(migrateRes.status, 200, `Migration failed: ${JSON.stringify(migrateRes.data)}`);
  assert.strictEqual(migrateRes.data.vm.hostId, targetHostId);
  console.log(`✓ Admin live migration verified (${vm.hostId} -> ${targetHostId})`);

  // 8. Stop -> Start -> Terminate
  const stopRes = await req(`/api/vms/${vm._id}`, {
    method: 'PATCH',
    token: tenantToken,
    body: { action: 'stop' },
  });
  assert.strictEqual(stopRes.status, 200);
  assert.strictEqual(stopRes.data.vm.status, 'Stopped');

  const startRes = await req(`/api/vms/${vm._id}`, {
    method: 'PATCH',
    token: tenantToken,
    body: { action: 'start' },
  });
  assert.strictEqual(startRes.status, 200);
  assert.strictEqual(startRes.data.vm.status, 'Running');

  const termRes = await req(`/api/vms/${vm._id}`, {
    method: 'PATCH',
    token: tenantToken,
    body: { action: 'terminate' },
  });
  assert.strictEqual(termRes.status, 200);
  assert.strictEqual(termRes.data.vm.status, 'Terminated');
  console.log('✓ Lifecycle verified (Stop -> Start -> Terminate)');

  // 9. Billing endpoint
  const billRes = await req('/api/tenants/cse-lab/bill', { token: tenantToken });
  assert.strictEqual(billRes.status, 200);
  assert.ok(billRes.data.summary.runningPeriodCount >= 2, 'Expected >= 2 running periods for smoke VM');
  console.log(`✓ GET /api/tenants/cse-lab/bill: total=₹${billRes.data.summary.totalCost.toFixed(2)}, periods=${billRes.data.summary.runningPeriodCount}`);

  console.log('\nALL E2E SMOKE TESTS PASSED!');
}

main().catch((err) => {
  console.error('E2E SMOKE TEST FAILED:', err.message);
  process.exit(1);
});
