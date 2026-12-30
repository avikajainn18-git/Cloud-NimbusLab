import React, { useState } from 'react';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';

export function EventsPage({ events }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [typeFilter, setTypeFilter] = useState('ALL');

  const filtered = events.filter((ev) =>
    typeFilter === 'ALL' ? true : ev.type === typeFilter
  );

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <div className="card-title">Persistent Event & Migration Log</div>
          <div className="card-subtitle">
            {isAdmin
              ? 'Showing all cluster lifecycle and migration events stored in MongoDB.'
              : `Showing lifecycle events for tenant "${user?.tenantId}" only.`}
          </div>
        </div>

        <select
          className="form-control"
          style={{ width: 'auto', padding: '7px 12px' }}
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
        >
          <option value="ALL">All events ({events.length})</option>
          <option value="CREATE">CREATE</option>
          <option value="START">START</option>
          <option value="STOP">STOP</option>
          <option value="MIGRATE">MIGRATE</option>
          <option value="TERMINATE">TERMINATE</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">No matching events found.</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Type</th>
                <th>VM</th>
                <th>Tenant</th>
                <th>Host Movement</th>
                <th>Actor</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((ev) => (
                <tr key={ev._id}>
                  <td className="mono" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                    {new Date(ev.timestamp).toLocaleString()}
                  </td>
                  <td><StatusBadge status={ev.type} /></td>
                  <td className="mono" style={{ fontWeight: 600 }}>{ev.vmName}</td>
                  <td className="mono">{ev.tenantId}</td>
                  <td className="mono" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                    {ev.fromHostId && ev.toHostId && ev.fromHostId !== ev.toHostId
                      ? `${ev.fromHostId} → ${ev.toHostId}`
                      : ev.toHostId || ev.fromHostId || '—'}
                  </td>
                  <td style={{ fontSize: 12, color: '#64748b' }}>{ev.performedBy}</td>
                  <td style={{ fontSize: 12.5, color: '#334155' }}>{ev.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
