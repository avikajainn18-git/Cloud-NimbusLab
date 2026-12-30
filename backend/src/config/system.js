// Single source of truth for all NimbusLab system parameters (Problem 1 specification).
const SYSTEM_CONFIG = {
  problemNumber: 1,
  projectName: 'NimbusLab',

  // Physical server pool
  physicalHostCount: 4,
  physicalCoresPerHost: 16,
  ramGbPerHost: 32,

  // Virtualization overcommit (RAM is never overcommitted)
  cpuOvercommitRatio: 1.5,
  get vcpuCapacityPerHost() {
    return Math.floor(this.physicalCoresPerHost * this.cpuOvercommitRatio); // 24 vCPU
  },

  // Placement policies
  defaultPlacementPolicy: 'Best-Fit',
  allowedPlacementPolicies: ['Best-Fit', 'First-Fit'],

  // Metering & billing rates (INR)
  billingRates: {
    currency: 'INR',
    symbol: '₹',
    perVcpuHour: 3.0,
    perRamGbHour: 0.5,
  },

  // OS Image Catalogue (minimum 4 required)
  osImages: [
    {
      id: 'ubuntu-24.04',
      name: 'Ubuntu 24.04 LTS',
      family: 'Linux',
      minVcpu: 1,
      minRamGb: 1,
      description: 'General-purpose lab VM image with SSH and APT.',
    },
    {
      id: 'debian-12',
      name: 'Debian 12 Bookworm',
      family: 'Linux',
      minVcpu: 1,
      minRamGb: 1,
      description: 'Lightweight stable Linux server for systems labs.',
    },
    {
      id: 'rocky-9',
      name: 'Rocky Linux 9',
      family: 'Linux',
      minVcpu: 1,
      minRamGb: 2,
      description: 'Enterprise RPM-compatible environment for DevOps classes.',
    },
    {
      id: 'python-lab',
      name: 'Ubuntu Python & DS Lab',
      family: 'Linux',
      minVcpu: 2,
      minRamGb: 4,
      description: 'Preconfigured Python 3, Jupyter, NumPy and Pandas stack.',
    },
    {
      id: 'alpine-3.20',
      name: 'Alpine Linux 3.20',
      family: 'Linux',
      minVcpu: 1,
      minRamGb: 1,
      description: 'Minimal footprint image for networking and containers.',
    },
  ],

  // Host definitions seeded into MongoDB on first startup
  defaultHosts: [
    { hostId: 'host-1', name: 'nimbus-node-01', zone: 'rack-a' },
    { hostId: 'host-2', name: 'nimbus-node-02', zone: 'rack-a' },
    { hostId: 'host-3', name: 'nimbus-node-03', zone: 'rack-b' },
    { hostId: 'host-4', name: 'nimbus-node-04', zone: 'rack-b' },
  ],
};

function getOsImage(id) {
  return SYSTEM_CONFIG.osImages.find((img) => img.id === id) || null;
}

module.exports = { SYSTEM_CONFIG, getOsImage };
