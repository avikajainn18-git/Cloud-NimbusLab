import React from 'react';

export function StatusBadge({ status }) {
  const normalized = String(status || '').toLowerCase();
  let cls = 'badge-terminated';
  if (normalized === 'running' || normalized === 'online') cls = 'badge-running';
  else if (normalized === 'stopped') cls = 'badge-stopped';
  else if (normalized === 'migrate') cls = 'badge-migrate';
  else if (normalized === 'create' || normalized === 'start') cls = 'badge-create';
  else if (normalized === 'stop') cls = 'badge-stopped';
  else if (normalized === 'terminate' || normalized === 'terminated') cls = 'badge-terminated';
  else if (normalized === 'offline') cls = 'badge-danger';

  return (
    <span className={`badge ${cls}`}>
      <span className="badge-dot" />
      {status}
    </span>
  );
}
