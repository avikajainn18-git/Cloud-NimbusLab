import React from 'react';
import { Server, Cpu, MemoryStick, Monitor, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ResourceBar } from '../components/ResourceBar';
import { StatusBadge } from '../components/StatusBadge';

export function DashboardPage({
  hostsData,
  vms,
  events,
  onChangePolicy,
  changingPolicy,
  onNavigate,
}) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const totals = hostsData?.totals || {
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
  };
  const hosts = hostsData?.hosts || [];
  const policy = hostsData?.placementPolicy || 'Best-Fit';

  const visibleRunning = vms.filter((v) => v.status === 'Running').length;
  const visibleStopped = vms.filter((v) => v.status === 'Stopped').length;
  const visibleTerminated = vms.filter((v) => v.status === 'Terminated').length;

  return (
    <div>
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Physical Hosts</span>
            <Server size={15} color="#2563eb" />
          </div>
          <div className="kpi-value">{totals.hostCount}</div>
          <div className="kpi-sub">
            {totals.physicalCores} physical cores total
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Cluster vCPU</span>
            <Cpu size={15} color="#7c3aed" />
          </div>
          <div className="kpi-value">
            {totals.usedVcpu}
            <span style={{ fontSize: 16, fontWeight: 500, color: '#64748b' }}>
              {' '}/ {totals.vcpuCapacity}
            </span>
          </div>
          <div className="kpi-sub">
            {totals.freeVcpu} vCPU free (1.5× overcommit)
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Cluster RAM</span>
            <MemoryStick size={15} color="#059669" />
          </div>
          <div className="kpi-value">
            {totals.usedRamGb}
            <span style={{ fontSize: 16, fontWeight: 500, color: '#64748b' }}>
              {' '}/ {totals.ramCapacityGb} GB
            </span>
          </div>
          <div className="kpi-sub">
            {totals.freeRamGb} GB free (no overcommit)
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>{isAdmin ? 'All VMs' : 'My VMs'}</span>
            <Monitor size={15} color="#d97706" />
          </div>
          <div className="kpi-value">{visibleRunning}</div>
          <div className="kpi-sub">
            Running · {visibleStopped} stopped · {visibleTerminated} terminated
          </div>
        </div>
      </div>

      {/* Placement Policy Control */}
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div>
            <div className="card-title">Placement Scheduler Policy</div>
            <div className="card-subtitle">
              {policy === 'Best-Fit'
                ? 'Best-Fit packs each VM onto the fitting host with the smallest remaining free capacity.'
                : 'First-Fit places each VM onto the first host (host-1 → host-4) with enough free capacity.'}
            </div>
          </div>

          {isAdmin ? (
            <div className="policy-toggle">
              {['Best-Fit', 'First-Fit'].map((opt) => (
                <button
                  key={opt}
                  type="button"
                  disabled={changingPolicy}
                  className={policy === opt ? 'active' : ''}
                  onClick={() => onChangePolicy(opt)}
                >
                  {opt}
                </button>
              ))}
            </div>
          ) : (
            <span className="policy-pill">{policy} (Admin Controlled)</span>
          )}
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <div>
              <div className="card-title">Host Capacity Overview</div>
              <div className="card-subtitle">Live usage calculated from Running VMs</div>
            </div>
            <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('hosts')}>
              View Hosts <ArrowRight size={13} />
            </button>
          </div>

          {hosts.map((h) => (
            <div
              key={h.hostId}
              style={{
                paddingBottom: 12,
                marginBottom: 12,
                borderBottom: '1px solid #e2e8f0',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <strong className="mono">{h.hostId}</strong>
                <span style={{ fontSize: 12, color: '#64748b' }}>
                  {h.runningVmCount} running · {h.stoppedVmCount} stopped
                </span>
              </div>
              <ResourceBar label="vCPU" used={h.usedVcpu} total={h.vcpuCapacity} unit="vCPU" />
              <ResourceBar label="RAM" used={h.usedRamGb} total={h.ramCapacityGb} unit="GB" />
            </div>
          ))}
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <div className="card-title">Recent Lifecycle & Migration Events</div>
              <div className="card-subtitle">
                {isAdmin ? 'Cluster-wide persistent audit log' : `Events for tenant "${user?.tenantId}"`}
              </div>
            </div>
            <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('events')}>
              Full Log <ArrowRight size={13} />
            </button>
          </div>

          {events.length === 0 ? (
            <div className="empty-state">
              No lifecycle events yet. Create a VM from VM Inventory to get started.
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>VM</th>
                    <th>Details</th>
                    <th>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {events.slice(0, 6).map((ev) => (
                    <tr key={ev._id}>
                      <td><StatusBadge status={ev.type} /></td>
                      <td className="mono" style={{ fontWeight: 600 }}>{ev.vmName}</td>
                      <td style={{ fontSize: 12, color: '#475569' }}>{ev.details}</td>
                      <td style={{ fontSize: 11.5, color: '#64748b', whiteSpace: 'nowrap' }}>
                        {new Date(ev.timestamp).toLocaleTimeString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
