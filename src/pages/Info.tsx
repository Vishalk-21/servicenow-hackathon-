import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, LockKeyhole, LogIn, LogOut, ShieldCheck, Sparkles, UserPlus, UserRoundCheck } from 'lucide-react';
import { toast } from 'sonner';
import { PageTitle, UrgentPanel } from '../components';
import { requestApi } from '../requestApi';
import type { AuthUser } from '../requestApi';
import { useApp } from '../store';

export function Privacy() {
  return (
    <main className="page">
      <div className="container">
        <PageTitle title="Privacy by design" subtitle="Understand what is processed, stored and shared." />
        <div className="grid">
          <div className="card">
            <span className="iconbox" style={{ background: '#F8FAFC', color: '#112B3C' }}>
              <LockKeyhole size={22} />
            </span>
            <h3>Your conversation</h3>
            <p style={{ marginTop: 8 }}>
              Messages are used temporarily to understand concerns. The server keeps recent messages in memory for short
              context only. Department requests contain only the summaries you explicitly approve.
            </p>
          </div>
          <div className="card">
            <span className="iconbox" style={{ background: '#EAF7E6', color: '#15803D' }}>
              <ShieldCheck size={22} />
            </span>
            <h3>Minimum necessary</h3>
            <p style={{ marginTop: 8 }}>
              Every selected department receives a separate editable summary relevant to its responsibilities, bound by a
              server-side SHA-256 payload digest.
            </p>
          </div>
          <div className="card">
            <span className="iconbox" style={{ background: '#EFF6FF', color: '#1D4ED8' }}>
              <UserRoundCheck size={22} />
            </span>
            <h3>Your consent</h3>
            <p style={{ marginTop: 8 }}>
              No assignment is created until you actively approve the exact summaries and check the consent box.
              Alternative referrals require fresh consent.
            </p>
          </div>
        </div>
        <div className="card" style={{ marginTop: 20 }}>
          <h2>AI processing notice</h2>
          <p style={{ marginTop: 10 }}>
            When configured, submitted text may be processed by Google Gemini on the server to identify support
            categories. Gemini is not a medical professional and does not decide which department receives a request.
            Deterministic routing uses verified service records. If Gemini is unavailable, you can use basic concern
            matching or select services manually.
          </p>
          <p className="muted" style={{ marginBottom: 0 }}>
            No real credentials or real student information should be entered into this demonstration.
          </p>
        </div>
      </div>
    </main>
  );
}

export function Resources() {
  return (
    <main className="page">
      <div className="container">
        <PageTitle title="Human support" subtitle="You can bypass AI and speak to someone directly at any time." />
        <UrgentPanel />
        <div className="card" style={{ marginTop: 20 }}>
          <h2>Prefer direct support?</h2>
          <p style={{ margin: '10px 0 18px' }}>
            Browse the fictional university directory and choose the service that feels right. In a real deployment,
            verified campus phone numbers, office locations and emergency resources would be configured by the
            university.
          </p>
          <Link className="btn primary" to="/services">
            Browse all services
          </Link>
        </div>
      </div>
    </main>
  );
}

export function Login({ initialMode = 'login' }: { initialMode?: 'login' | 'register' }) {
  const nav = useNavigate();
  const { user, setAuth, logout } = useApp();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (mode === 'register' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const endpoint = mode === 'register' ? '/auth/register' : '/auth/login';
      const body = mode === 'register' ? { name, email, password } : { email, password };
      const res = await requestApi<{ token: string; user: AuthUser }>(endpoint, 'POST', body);
      await setAuth(res.token, res.user);
      toast.success(mode === 'register' ? `Account created! Welcome, ${res.user.name}.` : `Welcome back, ${res.user.name}.`);
      nav('/requests');
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function loginAsRahul() {
    setBusy(true);
    setError('');
    try {
      const res = await requestApi<{ token: string; user: AuthUser }>('/auth/demo-rahul', 'POST');
      await setAuth(res.token, res.user);
      toast.success('Signed in as Rahul Sharma (Demo)');
      nav('/support');
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (user) {
    return (
      <main className="page">
        <div className="container">
          <div className="card" style={{ maxWidth: 480, margin: '36px auto' }}>
            <span className="tag" style={{ marginBottom: 12 }}>
              <CheckCircle2 size={13} /> Signed in
            </span>
            <h1>{user.name}</h1>
            <p className="muted" style={{ marginTop: 4 }}>
              {user.email} · Your support journeys and requests are synced to your account.
            </p>
            <div style={{ display: 'grid', gap: 10, marginTop: 20 }}>
              <Link className="btn primary" to="/requests">
                View My Requests
              </Link>
              <Link className="btn secondary" to="/support">
                Open Support Assistant
              </Link>
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  void logout().then(() => toast.success('Signed out'));
                }}
              >
                <LogOut size={16} /> Sign out
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="page">
      <div className="container">
        <div className="card" style={{ maxWidth: 480, margin: '32px auto' }}>
          <div className="chips" role="tablist" aria-label="Authentication mode" style={{ marginBottom: 18 }}>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`btn sm ${mode === 'login' ? 'primary' : 'secondary'}`}
              style={{ flex: 1 }}
              onClick={() => {
                setMode('login');
                setError('');
              }}
            >
              <LogIn size={15} /> Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={`btn sm ${mode === 'register' ? 'primary' : 'secondary'}`}
              style={{ flex: 1 }}
              onClick={() => {
                setMode('register');
                setError('');
              }}
            >
              <UserPlus size={15} /> Register
            </button>
          </div>

          <h1>{mode === 'login' ? 'Student sign in' : 'Create student account'}</h1>
          <p className="muted" style={{ marginTop: 4, marginBottom: 16, fontSize: 14 }}>
            {mode === 'login'
              ? 'Sign in to access and track your support requests across sessions.'
              : 'Register a CareBridge account to save your requests in MongoDB.'}
          </p>

          {error && (
            <p role="alert" style={{ color: '#B91C1C', fontSize: 13, fontWeight: 600, marginBottom: 12 }}>
              {error}
            </p>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'grid', gap: 12 }}>
            {mode === 'register' && (
              <label style={{ fontSize: 13, fontWeight: 600 }}>
                Full name
                <input
                  className="search"
                  style={{ width: '100%', marginTop: 5 }}
                  placeholder="e.g. Rahul Sharma"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  minLength={2}
                  required
                />
              </label>
            )}

            <label style={{ fontSize: 13, fontWeight: 600 }}>
              University email
              <input
                className="search"
                type="email"
                style={{ width: '100%', marginTop: 5 }}
                placeholder="student@example.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>

            <label style={{ fontSize: 13, fontWeight: 600 }}>
              Password
              <input
                className="search"
                type="password"
                style={{ width: '100%', marginTop: 5 }}
                placeholder={mode === 'register' ? 'At least 6 characters' : 'Enter password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={mode === 'register' ? 6 : 1}
                required
              />
            </label>

            {mode === 'register' && (
              <label style={{ fontSize: 13, fontWeight: 600 }}>
                Confirm password
                <input
                  className="search"
                  type="password"
                  style={{ width: '100%', marginTop: 5 }}
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  minLength={6}
                  required
                />
              </label>
            )}

            <button className="btn primary" type="submit" disabled={busy} style={{ marginTop: 4 }}>
              {busy ? 'Please wait…' : mode === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </form>

          <hr style={{ borderColor: '#E2E8F0', margin: '18px 0' }} />

          <button
            type="button"
            className="btn secondary"
            style={{ width: '100%' }}
            disabled={busy}
            onClick={() => void loginAsRahul()}
          >
            <Sparkles size={16} color="#15803D" /> Continue as demo student (Rahul Sharma)
          </button>
          <p className="muted" style={{ fontSize: 12, marginTop: 10, marginBottom: 0 }}>
            Please use fictional credentials for this prototype demonstration.
          </p>
        </div>
      </div>
    </main>
  );
}
