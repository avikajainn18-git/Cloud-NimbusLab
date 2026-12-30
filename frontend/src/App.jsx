import React, { useState, useEffect, useCallback } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { apiRequest } from './api/client';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { HostsPage } from './pages/HostsPage';
import { VmsPage } from './pages/VmsPage';
import { BillingPage } from './pages/BillingPage';
import { EventsPage } from './pages/EventsPage';

function ConsoleApp() {
  const { user, loading } = useAuth();
  const [activePage, setActivePage] = useState('dashboard');
  const [hostsData, setHostsData] = useState(null);
  const [vms, setVms] = useState([]);
  const [events, setEvents] = useState([]);
  const [config, setConfig] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [changingPolicy, setChangingPolicy] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [notice, setNotice] = useState(null);

  const notify = useCallback((type, message) => {
    setNotice({ type, message });
  }, []);

  const loadAll = useCallback(async () => {
    if (!user) return;
    setRefreshing(true);
    try {
      const [h, v, e, c] = await Promise.all([
        apiRequest('/api/hosts'),
        apiRequest('/api/vms'),
        apiRequest('/api/events?limit=150'),
        apiRequest('/api/config'),
      ]);
      setHostsData(h);
      setVms(v.vms || []);
      setEvents(e.events || []);
      setConfig(c);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      notify('error', err.message);
    } finally {
      setRefreshing(false);
    }
  }, [user, notify]);

  useEffect(() => {
    if (user) {
      loadAll();
    } else {
      setHostsData(null);
      setVms([]);
      setEvents([]);
      setConfig(null);
      setNotice(null);
    }
  }, [user, loadAll]);

  const handleChangePolicy = async (policy) => {
    setChangingPolicy(true);
    try {
      const res = await apiRequest('/api/config/placement', {
        method: 'PATCH',
        body: { policy },
      });
      notify('success', res.message);
      await loadAll();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setChangingPolicy(false);
    }
  };

  if (loading) {
    return (
      <div className="login-page">
        <div className="card" style={{ padding: '28px 36px', fontWeight: 600 }}>
          Loading NimbusLab Console...
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <Layout
      activePage={activePage}
      onNavigate={(page) => { setActivePage(page); setNotice(null); }}
      placementPolicy={hostsData?.placementPolicy}
      onRefresh={loadAll}
      refreshing={refreshing}
    >
      {notice && (
        <div className={`alert ${notice.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          <span>{notice.message}</span>
          <button className="alert-close" onClick={() => setNotice(null)}>×</button>
        </div>
      )}

      {activePage === 'dashboard' && (
        <DashboardPage
          hostsData={hostsData}
          vms={vms}
          events={events}
          onChangePolicy={handleChangePolicy}
          changingPolicy={changingPolicy}
          onNavigate={setActivePage}
        />
      )}

      {activePage === 'hosts' && <HostsPage hostsData={hostsData} />}

      {activePage === 'vms' && (
        <VmsPage
          vms={vms}
          hostsData={hostsData}
          config={config}
          onRefresh={loadAll}
          onNotify={notify}
        />
      )}

      {activePage === 'billing' && <BillingPage refreshKey={refreshKey} />}

      {activePage === 'events' && <EventsPage events={events} />}
    </Layout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ConsoleApp />
    </AuthProvider>
  );
}
