import React from 'react';

export function ResourceBar({ label, used, total, unit }) {
  const pct = total > 0 ? Math.min(100, Math.round((used / total) * 1000) / 10) : 0;
  let color = '#2563eb';
  if (pct >= 85) color = '#dc2626';
  else if (pct >= 65) color = '#d97706';

  return (
    <div className="res-bar-wrap">
      <div className="res-bar-label">
        <span>{label}</span>
        <span className="mono">
          {used} / {total} {unit} ({pct}%)
        </span>
      </div>
      <div className="res-bar-track">
        <div
          className="res-bar-fill"
          style={{ width: `${pct}%`, background: color }}
        />
      </div>
    </div>
  );
}
