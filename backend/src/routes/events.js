const express = require('express');
const EventLog = require('../models/EventLog');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// GET /api/events — persistent lifecycle & migration log (tenant-isolated)
router.get('/', authenticate, async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role === 'admin') {
      if (req.query.tenantId) {
        filter.tenantId = String(req.query.tenantId).trim().toLowerCase();
      }
    } else {
      filter.tenantId = req.user.tenantId;
    }

    if (req.query.type) {
      const type = String(req.query.type).trim().toUpperCase();
      if (['CREATE', 'START', 'STOP', 'TERMINATE', 'MIGRATE'].includes(type)) {
        filter.type = type;
      }
    }

    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
    const events = await EventLog.find(filter)
      .sort({ timestamp: -1, _id: -1 })
      .limit(limit)
      .lean();

    return res.json({ events });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
