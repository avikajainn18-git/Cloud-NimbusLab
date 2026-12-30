import React from 'react';
import { Server } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ResourceBar } from '../components/ResourceBar';
import { StatusBadge } from '../components/StatusBadge';

export function HostsPage({ hostsData }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const hosts = hostsData?.hosts || [];
  const policy = hostsData?.placementPolicy || 'Best-Fit';

  return (
    <div>
      <div className="alert alert-info">
        <span>
          <strong>Pool Specification:</strong> 4 physical hosts × (16 physical cores, 32 GB RAM).
          CPU overcommit is <strong>1.5×</strong> (24 vCPU per host). RAM is never overcommitted.
          Active scheduler: <strong>{policy}</strong>.
        </span>
      </div>

      <div className="grid-2">
        {hosts.map((host) => (
          <div className="card" key={host.hostId}>
            <div className="host-card-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 9,
                    background: '#eff6ff',
                    color: '#2563eb',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Server size={19} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>
                    <span className="mono">{host.hostId}</span> · {host.name}
                  </div>
                  <div style={{ fontSize: 12, color: '#64748b' }}>
                    Zone: {host.zone} · Overcommit: {host.cpuOvercommitRatio}×
                  </div>
                </div>
              </div>
              <StatusBadge status={host.status} />
            </div>

            <div className="host-meta-grid">
              <div>
                <span style={{ color: '#64748b' }}>Physical</span>
                <strong>{host.physicalCores} cores / {host.ramCapacityGb} GB</strong>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Virtual Cap.</span>
                <strong>{host.vcpuCapacity} vCPU / {host.ramCapacityGb} GB</strong>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Free Now</span>
                <strong style={{ color: '#059669' }}>
                  {host.freeVcpu} vCPU / {host.freeRamGb} GB
                </strong>
              </div>
            </div>

            <ResourceBar
              label={`vCPU (Used: ${host.usedVcpu}, Free: ${host.freeVcpu})`}
              used={host.usedVcpu}
              total={host.vcpuCapacity}
              unit="vCPU"
            />
            <ResourceBar
              label={`RAM (Used: ${host.usedRamGb} GB, Free: ${host.freeRamGb} GB)`}
              used={host.usedRamGb}
              total={host.ramCapacityGb}
              unit="GB"
            />

            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#475569' }}>
                Hosted VMs ({host.runningVmCount} running, {host.stoppedVmCount} stopped)
                {!isAdmin && ' — showing your tenant VMs only'}
              </div>
              {host.vms.length === 0 ? (
                <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 6 }}>
                  No visible VMs currently assigned to this host.
                </div>
              ) : (
                <div className="host-vm-chips">
                  {host.vms.map((vm) => (
                    <span
                      key={vm._id}
                      className={`vm-chip ${vm.status === 'Stopped' ? 'stopped' : ''}`}
                    >
                      <span className="mono" style={{ fontWeight: 600 }}>{vm.name}</span>
                      <span style={{ color: '#64748b' }}>
                        {vm.vcpu}c/{vm.ramGb}G · {vm.status}
                      </span>
                      {isAdmin && (
                        <span style={{ color: '#2563eb', fontWeight: 600 }}>
                          {vm.tenantId}
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
