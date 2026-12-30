const express = require('express');
const { authenticate, requireAdmin } = require('../middleware/auth');
const { SYSTEM_CONFIG } = require('../config/system');
const {
  getClusterSnapshot,
  getActivePlacementPolicy,
  setActivePlacementPolicy,
} = require('../services/placement');

const router = express.Router();

// GET /api/hosts — live host inventory with physical, virtual, used and free resources
router.get('/hosts', authenticate, async (req, res, next) => {
  try {
    const { hosts, placementPolicy } = await getClusterSnapshot();
    const isAdmin = req.user.role === 'admin';

    // Strict tenant isolation: tenants see cluster capacity metrics,
    // but only their own VM entries on each host.
    const visibleHosts = hosts.map((host) => ({
      ...host,
      vms: isAdmin
        ? host.vms
        : host.vms.filter((vm) => vm.tenantId === req.user.tenantId),
    }));

    const totals = hosts.reduce(
      (acc, h) => {
        acc.hostCount += 1;
        acc.physicalCores += h.physicalCores;
        acc.vcpuCapacity += h.vcpuCapacity;
        acc.ramCapacityGb += h.ramCapacityGb;
        acc.usedVcpu += h.usedVcpu;
        acc.freeVcpu += h.freeVcpu;
        acc.usedRamGb += h.usedRamGb;
        acc.freeRamGb += h.freeRamGb;
        acc.runningVmCount += h.runningVmCount;
        acc.stoppedVmCount += h.stoppedVmCount;
        return acc;
      },
      {
        hostCount: 0,
        physicalCores: 0,
        vcpuCapacity: 0,
        ramCapacityGb: 0,
        usedVcpu: 0,
        freeVcpu: 0,
        usedRamGb: 0,
        freeRamGb: 0,
        runningVmCount: 0,
        stoppedVmCount: 0,
      }
    );

    return res.json({
      placementPolicy,
      rates: SYSTEM_CONFIG.billingRates,
      totals,
      hosts: visibleHosts,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/config — system parameters, OS image catalogue, active placement policy
router.get('/config', authenticate, async (req, res, next) => {
  try {
    const placementPolicy = await getActivePlacementPolicy();
    return res.json({
      projectName: SYSTEM_CONFIG.projectName,
      physicalHostCount: SYSTEM_CONFIG.physicalHostCount,
      physicalCoresPerHost: SYSTEM_CONFIG.physicalCoresPerHost,
      ramGbPerHost: SYSTEM_CONFIG.ramGbPerHost,
      cpuOvercommitRatio: SYSTEM_CONFIG.cpuOvercommitRatio,
      vcpuCapacityPerHost: SYSTEM_CONFIG.vcpuCapacityPerHost,
      placementPolicy,
      allowedPlacementPolicies: SYSTEM_CONFIG.allowedPlacementPolicies,
      billingRates: SYSTEM_CONFIG.billingRates,
      osImages: SYSTEM_CONFIG.osImages,
    });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/config/placement — admin-only switch between Best-Fit and First-Fit
router.patch('/config/placement', authenticate, requireAdmin, async (req, res, next) => {
  try {
    const policy = String(req.body.policy || '').trim();
    if (!SYSTEM_CONFIG.allowedPlacementPolicies.includes(policy)) {
      return res.status(400).json({
        error: `Invalid placement policy. Allowed values: ${SYSTEM_CONFIG.allowedPlacementPolicies.join(', ')}.`,
      });
    }
    const updated = await setActivePlacementPolicy(policy, req.user.email);
    return res.json({
      placementPolicy: updated,
      message: `Active placement policy updated to ${updated}.`,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
