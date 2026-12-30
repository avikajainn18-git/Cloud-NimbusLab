const express = require('express');
const mongoose = require('mongoose');
const VM = require('../models/VM');
const EventLog = require('../models/EventLog');
const { authenticate } = require('../middleware/auth');
const { SYSTEM_CONFIG, getOsImage } = require('../config/system');
const { getClusterSnapshot, selectHost } = require('../services/placement');

const router = express.Router();

function normalizeTenantId(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// GET /api/vms — admin sees all VMs; tenants see ONLY their own VMs
router.get('/', authenticate, async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role === 'admin') {
      if (req.query.tenantId) {
        filter.tenantId = normalizeTenantId(req.query.tenantId);
      }
    } else {
      filter.tenantId = req.user.tenantId;
    }

    if (req.query.status && ['Running', 'Stopped', 'Terminated'].includes(req.query.status)) {
      filter.status = req.query.status;
    }

    const vms = await VM.find(filter).sort({ createdAt: -1 }).lean();
    return res.json({ vms });
  } catch (err) {
    return next(err);
  }
});

// POST /api/vms — create & place a VM using the active placement policy
router.post('/', authenticate, async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const osImageId = String(req.body.osImage || '').trim();
    const vcpu = Number(req.body.vcpu);
    const ramGb = Number(req.body.ramGb);

    // Tenant isolation: non-admin users can only provision VMs inside their own tenant
    let tenantId;
    if (req.user.role === 'admin') {
      tenantId = normalizeTenantId(req.body.tenant || req.body.tenantId || 'default');
    } else {
      const requested = req.body.tenant || req.body.tenantId;
      if (requested && normalizeTenantId(requested) !== req.user.tenantId) {
        return res.status(403).json({
          error: `Tenants can only create VMs under their own tenant (${req.user.tenantId}).`,
        });
      }
      tenantId = req.user.tenantId;
    }

    if (!name || name.length < 2 || name.length > 64) {
      return res.status(400).json({ error: 'VM name must be between 2 and 64 characters.' });
    }
    if (!tenantId) {
      return res.status(400).json({ error: 'A valid tenant identifier is required.' });
    }
    if (!Number.isInteger(vcpu) || vcpu < 1) {
      return res.status(400).json({ error: 'vCPU must be a positive whole number.' });
    }
    if (!Number.isInteger(ramGb) || ramGb < 1) {
      return res.status(400).json({ error: 'RAM (GB) must be a positive whole number.' });
    }

    const image = getOsImage(osImageId);
    if (!image) {
      return res.status(400).json({
        error: `Invalid OS image "${osImageId}". Choose one of: ${SYSTEM_CONFIG.osImages.map((i) => i.id).join(', ')}.`,
      });
    }
    if (vcpu < image.minVcpu || ramGb < image.minRamGb) {
      return res.status(400).json({
        error: `${image.name} requires at least ${image.minVcpu} vCPU and ${image.minRamGb} GB RAM.`,
      });
    }

    const { hosts, placementPolicy } = await getClusterSnapshot();
    const { host: targetHost, reason } = selectHost(hosts, vcpu, ramGb, placementPolicy);

    if (!targetHost) {
      return res.status(409).json({
        error: reason,
        code: 'INSUFFICIENT_CAPACITY',
        placementPolicy,
        requested: { vcpu, ramGb },
      });
    }

    const now = new Date();
    const vm = await VM.create({
      name,
      tenantId,
      hostId: targetHost.hostId,
      vcpu,
      ramGb,
      osImage: image.id,
      status: 'Running',
      placementPolicyUsed: placementPolicy,
      createdBy: req.user.email,
      lastStartedAt: now,
    });

    await EventLog.create({
      vmId: vm._id,
      vmName: vm.name,
      tenantId: vm.tenantId,
      type: 'CREATE',
      fromHostId: null,
      toHostId: targetHost.hostId,
      vcpu: vm.vcpu,
      ramGb: vm.ramGb,
      osImage: vm.osImage,
      placementPolicy,
      performedBy: req.user.email,
      details: `Created and placed on ${targetHost.hostId} using ${placementPolicy} (${vm.vcpu} vCPU, ${vm.ramGb} GB RAM, ${image.name}).`,
      timestamp: now,
    });

    return res.status(201).json({
      vm,
      placement: {
        hostId: targetHost.hostId,
        hostName: targetHost.name,
        policy: placementPolicy,
      },
      message: `VM "${vm.name}" created and placed on ${targetHost.hostId} using ${placementPolicy}.`,
    });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/vms/:id — lifecycle actions: start, stop, terminate, migrate (admin only)
router.patch('/:id', authenticate, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid VM ID format.' });
    }

    const action = String(req.body.action || '').trim().toLowerCase();
    if (!['start', 'stop', 'terminate', 'migrate'].includes(action)) {
      return res.status(400).json({
        error: 'Invalid action. Supported actions: start, stop, terminate, migrate.',
      });
    }

    const vm = await VM.findById(id);
    if (!vm) {
      return res.status(404).json({ error: 'VM not found.' });
    }

    // Tenant isolation check
    if (req.user.role !== 'admin' && vm.tenantId !== req.user.tenantId) {
      return res.status(403).json({ error: 'You do not have permission to manage this VM.' });
    }

    const now = new Date();

    // STOP
    if (action === 'stop') {
      if (vm.status !== 'Running') {
        return res.status(409).json({
          error: `Cannot stop VM "${vm.name}" because its status is ${vm.status}.`,
        });
      }

      const updated = await VM.findOneAndUpdate(
        { _id: vm._id, status: 'Running' },
        { status: 'Stopped', lastStoppedAt: now },
        { new: true }
      );
      if (!updated) {
        return res.status(409).json({ error: 'VM state changed concurrently. Please refresh and retry.' });
      }

      await EventLog.create({
        vmId: updated._id,
        vmName: updated.name,
        tenantId: updated.tenantId,
        type: 'STOP',
        fromHostId: updated.hostId,
        toHostId: updated.hostId,
        vcpu: updated.vcpu,
        ramGb: updated.ramGb,
        osImage: updated.osImage,
        performedBy: req.user.email,
        details: `Stopped on ${updated.hostId}. Released ${updated.vcpu} vCPU and ${updated.ramGb} GB RAM.`,
        timestamp: now,
      });

      return res.json({
        vm: updated,
        message: `VM "${updated.name}" stopped. Resources released on ${updated.hostId}.`,
      });
    }

    // START (reacquires resources on current host, or auto-migrates if current host is full)
    if (action === 'start') {
      if (vm.status !== 'Stopped') {
        return res.status(409).json({
          error: `Cannot start VM "${vm.name}" because its status is ${vm.status}.`,
        });
      }

      const { hosts, placementPolicy } = await getClusterSnapshot();
      const currentHost = hosts.find((h) => h.hostId === vm.hostId);
      const originalHostId = vm.hostId;
      let targetHostId = vm.hostId;
      let autoMigrated = false;

      if (
        currentHost &&
        currentHost.status === 'Online' &&
        currentHost.freeVcpu >= vm.vcpu &&
        currentHost.freeRamGb >= vm.ramGb
      ) {
        targetHostId = currentHost.hostId;
      } else {
        // Current host is full — try automatic migration using the active placement policy
        const { host: fallbackHost, reason } = selectHost(
          hosts,
          vm.vcpu,
          vm.ramGb,
          placementPolicy,
          originalHostId
        );

        if (!fallbackHost) {
          const currentFree = currentHost
            ? `${currentHost.hostId} has ${currentHost.freeVcpu} free vCPU and ${currentHost.freeRamGb} GB free RAM`
            : `${originalHostId} is unavailable`;
          return res.status(409).json({
            error: `Cannot restart "${vm.name}": ${currentFree}. Auto-migration failed: ${reason}`,
            code: 'INSUFFICIENT_CAPACITY',
          });
        }

        targetHostId = fallbackHost.hostId;
        autoMigrated = true;
      }

      const updated = await VM.findOneAndUpdate(
        { _id: vm._id, status: 'Stopped' },
        { status: 'Running', hostId: targetHostId, lastStartedAt: now },
        { new: true }
      );
      if (!updated) {
        return res.status(409).json({ error: 'VM state changed concurrently. Please refresh and retry.' });
      }

      if (autoMigrated) {
        await EventLog.create({
          vmId: updated._id,
          vmName: updated.name,
          tenantId: updated.tenantId,
          type: 'MIGRATE',
          fromHostId: originalHostId,
          toHostId: targetHostId,
          vcpu: updated.vcpu,
          ramGb: updated.ramGb,
          osImage: updated.osImage,
          placementPolicy,
          performedBy: req.user.email,
          details: `Auto-migrated on restart from ${originalHostId} (full) to ${targetHostId} using ${placementPolicy}.`,
          timestamp: now,
        });
      }

      await EventLog.create({
        vmId: updated._id,
        vmName: updated.name,
        tenantId: updated.tenantId,
        type: 'START',
        fromHostId: targetHostId,
        toHostId: targetHostId,
        vcpu: updated.vcpu,
        ramGb: updated.ramGb,
        osImage: updated.osImage,
        performedBy: req.user.email,
        details: autoMigrated
          ? `Started on ${targetHostId} after auto-migration from ${originalHostId}.`
          : `Started on ${targetHostId}. Reacquired ${updated.vcpu} vCPU and ${updated.ramGb} GB RAM.`,
        timestamp: new Date(now.getTime() + 1),
      });

      return res.json({
        vm: updated,
        autoMigrated,
        message: autoMigrated
          ? `Host ${originalHostId} was full. VM "${updated.name}" auto-migrated to ${targetHostId} and started.`
          : `VM "${updated.name}" started on ${targetHostId}.`,
      });
    }

    // TERMINATE
    if (action === 'terminate') {
      if (vm.status === 'Terminated') {
        return res.status(409).json({ error: `VM "${vm.name}" is already terminated.` });
      }

      const previousStatus = vm.status;
      const updated = await VM.findOneAndUpdate(
        { _id: vm._id, status: { $in: ['Running', 'Stopped'] } },
        { status: 'Terminated', terminatedAt: now },
        { new: true }
      );
      if (!updated) {
        return res.status(409).json({ error: 'VM state changed concurrently. Please refresh and retry.' });
      }

      await EventLog.create({
        vmId: updated._id,
        vmName: updated.name,
        tenantId: updated.tenantId,
        type: 'TERMINATE',
        fromHostId: updated.hostId,
        toHostId: null,
        vcpu: updated.vcpu,
        ramGb: updated.ramGb,
        osImage: updated.osImage,
        performedBy: req.user.email,
        details: `Terminated (previous state: ${previousStatus}) on ${updated.hostId}. Billing stopped permanently.`,
        timestamp: now,
      });

      return res.json({
        vm: updated,
        message: `VM "${updated.name}" terminated.`,
      });
    }

    // MIGRATE (Admin-only, Running VMs only)
    if (action === 'migrate') {
      if (req.user.role !== 'admin') {
        return res.status(403).json({
          error: 'Only administrators can live-migrate virtual machines.',
        });
      }
      if (vm.status !== 'Running') {
        return res.status(409).json({
          error: `Only Running VMs can be live-migrated (current status: ${vm.status}).`,
        });
      }

      const targetHostId = String(req.body.targetHostId || req.body.hostId || '').trim();
      if (!targetHostId) {
        return res.status(400).json({ error: 'targetHostId is required for migration.' });
      }
      if (targetHostId === vm.hostId) {
        return res.status(400).json({
          error: `VM "${vm.name}" is already running on ${targetHostId}.`,
        });
      }

      const { hosts } = await getClusterSnapshot();
      const targetHost = hosts.find((h) => h.hostId === targetHostId);
      if (!targetHost) {
        return res.status(404).json({ error: `Target host "${targetHostId}" does not exist.` });
      }
      if (targetHost.status !== 'Online') {
        return res.status(409).json({ error: `Target host "${targetHostId}" is offline.` });
      }

      if (targetHost.freeVcpu < vm.vcpu && targetHost.freeRamGb < vm.ramGb) {
        return res.status(409).json({
          error: `Migration rejected: ${targetHostId} only has ${targetHost.freeVcpu} free vCPU (needs ${vm.vcpu}) and ${targetHost.freeRamGb} GB free RAM (needs ${vm.ramGb} GB).`,
          code: 'INSUFFICIENT_CAPACITY',
        });
      }
      if (targetHost.freeVcpu < vm.vcpu) {
        return res.status(409).json({
          error: `Migration rejected: ${targetHostId} only has ${targetHost.freeVcpu} free vCPU (needs ${vm.vcpu} vCPU).`,
          code: 'INSUFFICIENT_CAPACITY',
        });
      }
      if (targetHost.freeRamGb < vm.ramGb) {
        return res.status(409).json({
          error: `Migration rejected: ${targetHostId} only has ${targetHost.freeRamGb} GB free RAM (needs ${vm.ramGb} GB).`,
          code: 'INSUFFICIENT_CAPACITY',
        });
      }

      const fromHostId = vm.hostId;
      const updated = await VM.findOneAndUpdate(
        { _id: vm._id, status: 'Running', hostId: fromHostId },
        { hostId: targetHostId },
        { new: true }
      );
      if (!updated) {
        return res.status(409).json({ error: 'VM state changed concurrently. Please refresh and retry.' });
      }

      await EventLog.create({
        vmId: updated._id,
        vmName: updated.name,
        tenantId: updated.tenantId,
        type: 'MIGRATE',
        fromHostId,
        toHostId: targetHostId,
        vcpu: updated.vcpu,
        ramGb: updated.ramGb,
        osImage: updated.osImage,
        performedBy: req.user.email,
        details: `Admin live-migrated from ${fromHostId} to ${targetHostId} (${updated.vcpu} vCPU, ${updated.ramGb} GB RAM).`,
        timestamp: now,
      });

      return res.json({
        vm: updated,
        message: `VM "${updated.name}" live-migrated from ${fromHostId} to ${targetHostId}.`,
      });
    }
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
