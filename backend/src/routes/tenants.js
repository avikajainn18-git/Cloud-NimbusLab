const express = require('express');
const User = require('../models/User');
const VM = require('../models/VM');
const { authenticate } = require('../middleware/auth');
const { getTenantBill } = require('../services/billing');

const router = express.Router();

// GET /api/tenants — list tenants (admin sees all; tenant sees only self)
router.get('/', authenticate, async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') {
      return res.json({
        tenants: [{ tenantId: req.user.tenantId, name: req.user.name }],
      });
    }

    const [userTenants, vmTenantIds] = await Promise.all([
      User.find({ role: 'tenant' }).select('name email tenantId').lean(),
      VM.distinct('tenantId'),
    ]);

    const map = new Map();
    for (const u of userTenants) {
      map.set(u.tenantId, { tenantId: u.tenantId, name: u.name, email: u.email });
    }
    for (const tid of vmTenantIds) {
      if (!map.has(tid)) {
        map.set(tid, { tenantId: tid, name: tid, email: null });
      }
    }

    const tenants = Array.from(map.values()).sort((a, b) =>
      a.tenantId.localeCompare(b.tenantId)
    );
    return res.json({ tenants });
  } catch (err) {
    return next(err);
  }
});

// GET /api/tenants/:id/bill — reconstructed strictly from persisted Running period events
router.get('/:id/bill', authenticate, async (req, res, next) => {
  try {
    const requestedTenantId = String(req.params.id || '').trim().toLowerCase();
    if (!requestedTenantId) {
      return res.status(400).json({ error: 'Tenant ID is required.' });
    }

    // Strict backend tenant isolation
    if (req.user.role !== 'admin' && req.user.tenantId !== requestedTenantId) {
      return res.status(403).json({
        error: 'Access denied. Tenants can only view their own billing statement.',
      });
    }

    const bill = await getTenantBill(requestedTenantId);
    return res.json(bill);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
