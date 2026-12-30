const bcrypt = require('bcryptjs');
const Host = require('../models/Host');
const User = require('../models/User');
const SystemSetting = require('../models/SystemSetting');
const { SYSTEM_CONFIG } = require('../config/system');
const { PLACEMENT_SETTING_KEY } = require('./placement');

async function seedDatabase() {
  // 1. Ensure the 4 physical hosts exist with exact Problem 1 parameters
  for (const hostDef of SYSTEM_CONFIG.defaultHosts) {
    await Host.findOneAndUpdate(
      { hostId: hostDef.hostId },
      {
        $setOnInsert: {
          hostId: hostDef.hostId,
          name: hostDef.name,
          zone: hostDef.zone,
          physicalCores: SYSTEM_CONFIG.physicalCoresPerHost,
          vcpuCapacity: SYSTEM_CONFIG.vcpuCapacityPerHost,
          ramCapacityGb: SYSTEM_CONFIG.ramGbPerHost,
          status: 'Online',
        },
      },
      { upsert: true, new: true }
    );
  }

  // 2. Ensure default placement policy setting exists (do not overwrite admin changes on restart!)
  await SystemSetting.findOneAndUpdate(
    { key: PLACEMENT_SETTING_KEY },
    {
      $setOnInsert: {
        key: PLACEMENT_SETTING_KEY,
        value: SYSTEM_CONFIG.defaultPlacementPolicy,
        updatedBy: 'system',
      },
    },
    { upsert: true, new: true }
  );

  // 3. Seed evaluator/demo users if enabled (default true so fresh cloud DB works immediately)
  const shouldSeedUsers = (process.env.SEED_DEMO_USERS || 'true').toLowerCase() !== 'false';
  if (!shouldSeedUsers) return;

  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@nimbuslab.local').toLowerCase().trim();
  const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@123';
  const tenantPassword = process.env.TENANT_DEFAULT_PASSWORD || 'Tenant@123';

  const demoUsers = [
    {
      name: 'Cloud Admin',
      email: adminEmail,
      password: adminPassword,
      role: 'admin',
      tenantId: 'admin',
    },
    {
      name: 'CSE Lab Tenant',
      email: 'cse@nimbuslab.local',
      password: tenantPassword,
      role: 'tenant',
      tenantId: 'cse-lab',
    },
    {
      name: 'AI Club Tenant',
      email: 'ai@nimbuslab.local',
      password: tenantPassword,
      role: 'tenant',
      tenantId: 'ai-club',
    },
  ];

  for (const u of demoUsers) {
    const existing = await User.findOne({ email: u.email }).lean();
    if (!existing) {
      const passwordHash = await bcrypt.hash(u.password, 10);
      await User.create({
        name: u.name,
        email: u.email,
        passwordHash,
        role: u.role,
        tenantId: u.tenantId,
      });
      console.log(`[seed] Created user ${u.email} (${u.role}, tenant=${u.tenantId})`);
    }
  }
}

module.exports = { seedDatabase };
