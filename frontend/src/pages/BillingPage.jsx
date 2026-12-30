import React, { useState, useEffect, useCallback } from 'react';
import { ReceiptIndianRupee, Clock, Cpu, MemoryStick } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';

export function BillingPage({ refreshKey }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [tenants, setTenants] = useState([]);
  const [selectedTenant, setSelectedTenant] = useState(isAdmin ? '' : user?.tenantId || '');
  const [bill, setBill] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const loadTenants = async () => {
      try {
        const res = await apiRequest('/api/tenants');
        if (!active) return;
        const list = res.tenants || [];
        setTenants(list);
        if (isAdmin) {
          setSelectedTenant((prev) => prev || list[0]?.tenantId || '');
        } else {
          setSelectedTenant(user.tenantId);
        }
      } catch (err) {
        if (active) setError(err.message);
      }
    };
    loadTenants();
    return () => { active = false; };
  }, [isAdmin, user.tenantId]);

  const loadBill = useCallback(async (tenantId) => {
    if (!tenantId) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/api/tenants/${encodeURIComponent(tenantId)}/bill`);
      setBill(data);
    } catch (err) {
      setError(err.message);
      setBill(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedTenant) {
      loadBill(selectedTenant);
    }
  }, [selectedTenant, refreshKey, loadBill]);

  return (
    <div>
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div>
            <div className="card-title">Metered Billing Statement</div>
            <div className="card-subtitle">
              Reconstructed strictly from persisted <span className="mono">EventLog</span> Running periods (₹3.00/vCPU-hr, ₹0.50/GB-hr). Stopped periods are never billed.
            </div>
          </div>

          {isAdmin && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <label className="form-label" style={{ marginBottom: 0 }}>Tenant:</label>
              <select
                className="form-control mono"
                style={{ width: 'auto', padding: '7px 12px' }}
                value={selectedTenant}
                onChange={(e) => setSelectedTenant(e.target.value)}
              >
                {tenants.length === 0 && <option value="">No tenants yet</option>}
                {tenants.map((t) => (
                  <option key={t.tenantId} value={t.tenantId}>
                    {t.tenantId}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="alert alert-error">
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="card empty-state">Calculating bill from persisted Running events...</div>
      ) : !bill ? (
        <div className="card empty-state">Select a tenant to view billing details.</div>
      ) : (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">
                <span>Total Accrued Bill</span>
                <ReceiptIndianRupee size={15} color="#059669" />
              </div>
              <div className="kpi-value" style={{ color: '#059669' }}>
                ₹{bill.summary.totalCost.toFixed(2)}
              </div>
              <div className="kpi-sub">Tenant: {bill.tenantId}</div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">
                <span>vCPU Cost</span>
                <Cpu size={15} color="#2563eb" />
              </div>
              <div className="kpi-value">₹{bill.summary.totalCpuCost.toFixed(2)}</div>
              <div className="kpi-sub">
                {bill.summary.totalVcpuHours.toFixed(4)} vCPU-hrs × ₹3.00
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">
                <span>RAM Cost</span>
                <MemoryStick size={15} color="#7c3aed" />
              </div>
              <div className="kpi-value">₹{bill.summary.totalRamCost.toFixed(2)}</div>
              <div className="kpi-sub">
                {bill.summary.totalRamGbHours.toFixed(4)} GB-hrs × ₹0.50
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">
                <span>Running Periods</span>
                <Clock size={15} color="#d97706" />
              </div>
              <div className="kpi-value">{bill.summary.runningPeriodCount}</div>
              <div className="kpi-sub">
                Across {bill.summary.vmCount} VM(s)
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <div className="card-title">Per-VM Breakdown & Running Periods</div>
                <div className="card-subtitle">
                  Calculated at {new Date(bill.generatedAt).toLocaleString()}
                </div>
              </div>
            </div>

            {bill.vms.length === 0 ? (
              <div className="empty-state">
                No billable VM activity recorded for tenant <span className="mono">{bill.tenantId}</span>.
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>VM Name</th>
                      <th>Status</th>
                      <th>Size</th>
                      <th>Running Hours</th>
                      <th>vCPU Cost</th>
                      <th>RAM Cost</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bill.vms.map((vm) => (
                      <React.Fragment key={vm.vmId}>
                        <tr>
                          <td className="mono" style={{ fontWeight: 600 }}>{vm.vmName}</td>
                          <td><StatusBadge status={vm.status} /></td>
                          <td className="mono">{vm.vcpu} vCPU / {vm.ramGb} GB</td>
                          <td className="mono">{vm.runningHours.toFixed(4)} h</td>
                          <td className="mono">₹{vm.cpuCost.toFixed(2)}</td>
                          <td className="mono">₹{vm.ramCost.toFixed(2)}</td>
                          <td className="mono" style={{ fontWeight: 700 }}>
                            ₹{vm.totalCost.toFixed(2)}
                          </td>
                        </tr>
                        {vm.runningPeriods.map((p, idx) => (
                          <tr key={`${vm.vmId}-${idx}`} style={{ background: '#f8fafc' }}>
                            <td colSpan={3} style={{ paddingLeft: 28, fontSize: 12, color: '#475569' }}>
                              Period #{idx + 1}:{' '}
                              <span className="mono">{new Date(p.startedAt).toLocaleString()}</span>
                              {' → '}
                              <span className="mono">
                                {p.isLive ? 'Now (Running)' : new Date(p.endedAt).toLocaleString()}
                              </span>
                            </td>
                            <td className="mono" style={{ fontSize: 12, color: '#475569' }}>
                              {p.durationHours.toFixed(4)} h
                            </td>
                            <td className="mono" style={{ fontSize: 12, color: '#475569' }}>
                              ₹{p.cpuCost.toFixed(4)}
                            </td>
                            <td className="mono" style={{ fontSize: 12, color: '#475569' }}>
                              ₹{p.ramCost.toFixed(4)}
                            </td>
                            <td className="mono" style={{ fontSize: 12, color: '#475569' }}>
                              ₹{p.totalCost.toFixed(4)}
                            </td>
                          </tr>
                        ))}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
