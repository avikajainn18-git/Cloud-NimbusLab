import React, { useState } from 'react';
import { Cloud, ShieldCheck, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [tenantId, setTenantId] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register(name, email, password, tenantId);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (demoEmail, demoPassword) => {
    setMode('login');
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError('');
  };

  return (
    <div className="login-page">
      <div className="login-grid">
        <div className="login-hero">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 24 }}>
              <div className="brand-icon" style={{ width: 40, height: 40 }}>
                <Cloud size={22} />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 18 }}>NimbusLab</div>
                <div style={{ fontSize: 12, color: '#93c5fd' }}>ABES Cloud Hackathon 2026 · Problem 1</div>
              </div>
            </div>
            <h1>Mini IaaS Cloud Console</h1>
            <p>
              Multi-tenant virtual machine provisioning, hypervisor overcommit scheduling, live
              migration, and event-log metering backed by MongoDB Atlas.
            </p>

            <div className="spec-list">
              <div className="spec-box">
                <strong>4 Hosts</strong>
                <span>16 pCores · 32 GB RAM each</span>
              </div>
              <div className="spec-box">
                <strong>24 vCPU / host</strong>
                <span>1.5× CPU overcommit · 1× RAM</span>
              </div>
              <div className="spec-box">
                <strong>Best-Fit / First-Fit</strong>
                <span>Admin-switchable placement</span>
              </div>
              <div className="spec-box">
                <strong>₹3/vCPU-h · ₹0.50/GB-h</strong>
                <span>Running-period event billing</span>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#bfdbfe' }}>
            <ShieldCheck size={16} />
            <span>Strict backend tenant isolation with JWT authentication</span>
          </div>
        </div>

        <div className="login-panel">
          <div className="tab-switch">
            <button
              type="button"
              className={`tab-btn ${mode === 'login' ? 'active' : ''}`}
              onClick={() => { setMode('login'); setError(''); }}
            >
              Sign In
            </button>
            <button
              type="button"
              className={`tab-btn ${mode === 'register' ? 'active' : ''}`}
              onClick={() => { setMode('register'); setError(''); }}
            >
              Register Tenant
            </button>
          </div>

          {error && (
            <div className="alert alert-error">
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit}>
            {mode === 'register' && (
              <>
                <div className="form-group">
                  <label className="form-label">Full Name</label>
                  <input
                    className="form-control"
                    type="text"
                    required
                    placeholder="e.g. Rohan Sharma"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Tenant ID</label>
                  <input
                    className="form-control mono"
                    type="text"
                    required
                    placeholder="e.g. cse-sec-1"
                    value={tenantId}
                    onChange={(e) => setTenantId(e.target.value)}
                  />
                  <div className="form-hint">Lowercase letters, numbers and hyphens only.</div>
                </div>
              </>
            )}

            <div className="form-group">
              <label className="form-label">Email Address</label>
              <input
                className="form-control"
                type="email"
                required
                placeholder="you@nimbuslab.local"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Password</label>
              <input
                className="form-control"
                type="password"
                required
                minLength={6}
                placeholder="Enter password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <button
              className="btn btn-primary"
              type="submit"
              disabled={submitting}
              style={{ width: '100%', padding: '10px 16px' }}
            >
              <span>{submitting ? 'Please wait...' : mode === 'login' ? 'Sign In to Console' : 'Create Tenant Account'}</span>
              <ArrowRight size={16} />
            </button>
          </form>

          <div className="demo-creds">
            <strong style={{ color: '#334155' }}>Seeded evaluator accounts (click to fill):</strong>
            <button
              type="button"
              className="demo-cred-btn"
              onClick={() => fillDemo('admin@nimbuslab.local', 'Admin@123')}
            >
              <span><strong>Admin</strong> · admin@nimbuslab.local</span>
              <span className="mono">Admin@123</span>
            </button>
            <button
              type="button"
              className="demo-cred-btn"
              onClick={() => fillDemo('cse@nimbuslab.local', 'Tenant@123')}
            >
              <span><strong>Tenant (cse-lab)</strong> · cse@nimbuslab.local</span>
              <span className="mono">Tenant@123</span>
            </button>
            <button
              type="button"
              className="demo-cred-btn"
              onClick={() => fillDemo('ai@nimbuslab.local', 'Tenant@123')}
            >
              <span><strong>Tenant (ai-club)</strong> · ai@nimbuslab.local</span>
              <span className="mono">Tenant@123</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
