import React, { useState } from 'react';
import {
  Cloud,
  LayoutDashboard,
  Server,
  Monitor,
  ReceiptIndianRupee,
  ScrollText,
  LogOut,
  Menu,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'hosts', label: 'Host Inventory', icon: Server },
  { id: 'vms', label: 'VM Inventory', icon: Monitor },
  { id: 'billing', label: 'Billing', icon: ReceiptIndianRupee },
  { id: 'events', label: 'Event Log', icon: ScrollText },
];

export function Layout({ activePage, onNavigate, placementPolicy, onRefresh, refreshing, children }) {
  const { user, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const pageTitle = NAV_ITEMS.find((n) => n.id === activePage)?.label || 'Console';

  const handleNav = (id) => {
    onNavigate(id);
    setSidebarOpen(false);
  };

  return (
    <div className="app-shell">
      <div
        className={`sidebar-overlay ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-icon">
            <Cloud size={19} />
          </div>
          <div>
            <div className="brand-title">NimbusLab</div>
            <div className="brand-sub">Mini IaaS Console · P1</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className={`nav-item ${activePage === item.id ? 'active' : ''}`}
                onClick={() => handleNav(item.id)}
              >
                <Icon size={17} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="user-pill">
            <div className="user-name">{user?.name}</div>
            <div className="user-meta">
              <span className={`role-chip ${user?.role}`}>{user?.role}</span>
              <span className="mono">{user?.tenantId}</span>
            </div>
          </div>
          <button className="btn btn-ghost" onClick={logout}>
            <LogOut size={15} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="mobile-menu-btn"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle menu"
            >
              <Menu size={18} />
            </button>
            <h1>{pageTitle}</h1>
          </div>

          <div className="topbar-right">
            {placementPolicy && (
              <span className="policy-pill">Placement: {placementPolicy}</span>
            )}
            <button
              className="btn btn-secondary btn-sm"
              onClick={onRefresh}
              disabled={refreshing}
            >
              <RefreshCw size={14} />
              {refreshing ? 'Syncing...' : 'Refresh'}
            </button>
          </div>
        </header>

        <main className="content">{children}</main>
      </div>
    </div>
  );
}
