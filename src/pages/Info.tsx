import { Link } from 'react-router-dom';
import { LockKeyhole, ShieldCheck, UserRoundCheck } from 'lucide-react';
import { PageTitle, UrgentPanel } from '../components';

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

export function Login() {
  return (
    <main className="page">
      <div className="container">
        <div className="card" style={{ maxWidth: 460, margin: '36px auto' }}>
          <h1>Student sign in</h1>
          <p className="muted" style={{ marginTop: 4 }}>
            Fictional demonstration persona: Rahul Sharma (Year 2)
          </p>
          <label style={{ display: 'block', marginTop: 16, fontSize: 14, fontWeight: 600 }}>
            Demo Student Email
            <input
              className="search"
              style={{ width: '100%', margin: '8px 0 16px' }}
              value="rahul.sharma@example.edu"
              readOnly
            />
          </label>
          <Link className="btn primary" style={{ width: '100%' }} to="/requests">
            Continue as demo student
          </Link>
          <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>
            Demo requests are scoped to your browser session identifier.
          </p>
        </div>
      </div>
    </main>
  );
}
