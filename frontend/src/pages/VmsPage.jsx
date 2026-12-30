import React, { useState } from 'react';
import { Plus, Play, Square, Trash2, ArrowLeftRight, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { StatusBadge } from '../components/StatusBadge';
import { apiRequest } from '../api/client';

export function VmsPage({ vms, hostsData, config, onRefresh, onNotify }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const osImages = config?.osImages || [];
  const hosts = hostsData?.hosts || [];

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showCreate, setShowCreate] = useState(false);
  const [migrateVm, setMigrateVm] = useState(null);
  const [targetHostId, setTargetHostId] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [modalError, setModalError] = useState('');

  // Create form state
  const [form, setForm] = useState({
    name: '',
    tenant: isAdmin ? 'cse-lab' : user?.tenantId || '',
    vcpu: 2,
    ramGb: 4,
    osImage: osImages[0]?.id || 'ubuntu-24.04',
  });

  const openCreateModal = () => {
    setForm({
      name: '',
      tenant: isAdmin ? 'cse-lab' : user?.tenantId || '',
      vcpu: 2,
      ramGb: 4,
      osImage: osImages[0]?.id || 'ubuntu-24.04',
    });
    setModalError('');
    setShowCreate(true);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setModalError('');
    setBusyId('create');
    try {
      const res = await apiRequest('/api/vms', {
        method: 'POST',
        body: {
          name: form.name.trim(),
          tenant: isAdmin ? form.tenant.trim() : user.tenantId,
          vcpu: Number(form.vcpu),
          ramGb: Number(form.ramGb),
          osImage: form.osImage,
        },
      });
      setShowCreate(false);
      onNotify('success', res.message);
      await onRefresh();
    } catch (err) {
      setModalError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleAction = async (vm, action) => {
    if (action === 'terminate') {
      const ok = window.confirm(
        `Terminate VM "${vm.name}"? This stops billing permanently and cannot be undone.`
      );
      if (!ok) return;
    }

    setBusyId(vm._id);
    try {
      const res = await apiRequest(`/api/vms/${vm._id}`, {
        method: 'PATCH',
        body: { action },
      });
      onNotify('success', res.message);
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    } finally {
      setBusyId(null);
    }
  };

  const openMigrateModal = (vm) => {
    const candidates = hosts.filter((h) => h.hostId !== vm.hostId);
    setTargetHostId(candidates[0]?.hostId || '');
    setModalError('');
    setMigrateVm(vm);
  };

  const handleMigrate = async (e) => {
    e.preventDefault();
    if (!migrateVm) return;
    setModalError('');
    setBusyId(migrateVm._id);
    try {
      const res = await apiRequest(`/api/vms/${migrateVm._id}`, {
        method: 'PATCH',
        body: { action: 'migrate', targetHostId },
      });
      setMigrateVm(null);
      onNotify('success', res.message);
      await onRefresh();
    } catch (err) {
      setModalError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const filtered = vms.filter((vm) =>
    statusFilter === 'ALL' ? true : vm.status === statusFilter
  );

  const imageName = (id) => osImages.find((i) => i.id === id)?.name || id;

  return (
    <div>
      <div className="card">
        <div className="card-header">
          <div>
            <div className="card-title">
              {isAdmin ? 'All Virtual Machines' : `Virtual Machines — ${user?.tenantId}`}
            </div>
            <div className="card-subtitle">
              Placed by <strong>{hostsData?.placementPolicy || 'Best-Fit'}</strong>. Stopped VMs release CPU & RAM and pause billing.
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <select
              className="form-control"
              style={{ width: 'auto', padding: '7px 10px' }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="ALL">All states ({vms.length})</option>
              <option value="Running">Running ({vms.filter((v) => v.status === 'Running').length})</option>
              <option value="Stopped">Stopped ({vms.filter((v) => v.status === 'Stopped').length})</option>
              <option value="Terminated">Terminated ({vms.filter((v) => v.status === 'Terminated').length})</option>
            </select>

            <button className="btn btn-primary" onClick={openCreateModal}>
              <Plus size={15} /> Create VM
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            No virtual machines found. Click <strong>Create VM</strong> to provision one.
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Tenant</th>
                  <th>Host</th>
                  <th>Size</th>
                  <th>OS Image</th>
                  <th>Policy</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((vm) => (
                  <tr key={vm._id}>
                    <td className="mono" style={{ fontWeight: 600 }}>{vm.name}</td>
                    <td className="mono">{vm.tenantId}</td>
                    <td className="mono">{vm.hostId}</td>
                    <td className="mono" style={{ whiteSpace: 'nowrap' }}>
                      {vm.vcpu} vCPU / {vm.ramGb} GB
                    </td>
                    <td>{imageName(vm.osImage)}</td>
                    <td style={{ fontSize: 12, color: '#64748b' }}>
                      {vm.placementPolicyUsed || 'Best-Fit'}
                    </td>
                    <td><StatusBadge status={vm.status} /></td>
                    <td>
                      <div className="actions-row">
                        {vm.status === 'Running' && (
                          <>
                            <button
                              className="btn btn-warning btn-sm"
                              disabled={busyId === vm._id}
                              onClick={() => handleAction(vm, 'stop')}
                            >
                              <Square size={12} /> Stop
                            </button>
                            {isAdmin && (
                              <button
                                className="btn btn-secondary btn-sm"
                                disabled={busyId === vm._id}
                                onClick={() => openMigrateModal(vm)}
                              >
                                <ArrowLeftRight size={12} /> Migrate
                              </button>
                            )}
                            <button
                              className="btn btn-danger btn-sm"
                              disabled={busyId === vm._id}
                              onClick={() => handleAction(vm, 'terminate')}
                            >
                              <Trash2 size={12} /> Terminate
                            </button>
                          </>
                        )}
                        {vm.status === 'Stopped' && (
                          <>
                            <button
                              className="btn btn-success btn-sm"
                              disabled={busyId === vm._id}
                              onClick={() => handleAction(vm, 'start')}
                            >
                              <Play size={12} /> Start
                            </button>
                            <button
                              className="btn btn-danger btn-sm"
                              disabled={busyId === vm._id}
                              onClick={() => handleAction(vm, 'terminate')}
                            >
                              <Trash2 size={12} /> Terminate
                            </button>
                          </>
                        )}
                        {vm.status === 'Terminated' && (
                          <span style={{ fontSize: 12, color: '#94a3b8' }}>No actions</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create VM Modal */}
      {showCreate && (
        <div className="modal-backdrop">
          <div className="modal">
            <div className="modal-header">
              <h3>Provision Virtual Machine</h3>
              <button className="alert-close" onClick={() => setShowCreate(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreate}>
              <div className="modal-body">
                {modalError && (
                  <div className="alert alert-error">
                    <span>{modalError}</span>
                  </div>
                )}

                <div className="form-group">
                  <label className="form-label">VM Name</label>
                  <input
                    className="form-control mono"
                    type="text"
                    required
                    minLength={2}
                    maxLength={64}
                    placeholder="e.g. python-lab-01"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Tenant</label>
                  <input
                    className="form-control mono"
                    type="text"
                    required
                    disabled={!isAdmin}
                    value={form.tenant}
                    onChange={(e) => setForm({ ...form, tenant: e.target.value })}
                  />
                  {!isAdmin && (
                    <div className="form-hint">Tenants can only create VMs inside their own tenant.</div>
                  )}
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">vCPU (max 24 per host)</label>
                    <input
                      className="form-control"
                      type="number"
                      min={1}
                      max={64}
                      required
                      value={form.vcpu}
                      onChange={(e) => setForm({ ...form, vcpu: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">RAM in GB (max 32 per host)</label>
                    <input
                      className="form-control"
                      type="number"
                      min={1}
                      max={64}
                      required
                      value={form.ramGb}
                      onChange={(e) => setForm({ ...form, ramGb: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">OS Image Catalogue</label>
                  <select
                    className="form-control"
                    value={form.osImage}
                    onChange={(e) => setForm({ ...form, osImage: e.target.value })}
                  >
                    {osImages.map((img) => (
                      <option key={img.id} value={img.id}>
                        {img.name} (min {img.minVcpu} vCPU, {img.minRamGb} GB RAM)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-hint" style={{ background: '#f8fafc', padding: 10, borderRadius: 7, border: '1px solid #e2e8f0' }}>
                  Active placement: <strong>{hostsData?.placementPolicy || 'Best-Fit'}</strong>.
                  Estimated burn rate:{' '}
                  <strong className="mono">
                    ₹{(Number(form.vcpu || 0) * 3 + Number(form.ramGb || 0) * 0.5).toFixed(2)}/hr
                  </strong>{' '}
                  while Running.
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowCreate(false)}
                >
                  Cancel
                </button>
                <button className="btn btn-primary" type="submit" disabled={busyId === 'create'}>
                  {busyId === 'create' ? 'Placing VM...' : 'Launch VM'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Live Migration Modal (Admin only) */}
      {migrateVm && (
        <div className="modal-backdrop">
          <div className="modal">
            <div className="modal-header">
              <h3>Live Migrate VM</h3>
              <button className="alert-close" onClick={() => setMigrateVm(null)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleMigrate}>
              <div className="modal-body">
                {modalError && (
                  <div className="alert alert-error">
                    <span>{modalError}</span>
                  </div>
                )}

                <p style={{ marginBottom: 14, color: '#334155' }}>
                  Move running VM <strong className="mono">{migrateVm.name}</strong> ({migrateVm.vcpu} vCPU, {migrateVm.ramGb} GB RAM)
                  from <strong className="mono">{migrateVm.hostId}</strong> to another host:
                </p>

                <div className="form-group">
                  <label className="form-label">Target Physical Host</label>
                  <select
                    className="form-control mono"
                    required
                    value={targetHostId}
                    onChange={(e) => setTargetHostId(e.target.value)}
                  >
                    {hosts
                      .filter((h) => h.hostId !== migrateVm.hostId)
                      .map((h) => {
                        const fits = h.freeVcpu >= migrateVm.vcpu && h.freeRamGb >= migrateVm.ramGb;
                        return (
                          <option key={h.hostId} value={h.hostId}>
                            {h.hostId} — Free: {h.freeVcpu} vCPU, {h.freeRamGb} GB RAM {fits ? '(fits)' : '(insufficient)'}
                          </option>
                        );
                      })}
                  </select>
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setMigrateVm(null)}
                >
                  Cancel
                </button>
                <button className="btn btn-primary" type="submit" disabled={busyId === migrateVm._id}>
                  {busyId === migrateVm._id ? 'Migrating...' : 'Confirm Live Migration'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
