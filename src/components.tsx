import { useRef } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Bridge,
  CalendarCheck2,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  HeartHandshake,
  HelpCircle,
  LockKeyhole,
  Menu,
  Send,
  ShieldCheck,
  Sparkles,
  UserRound,
  Users,
  XCircle,
} from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { useApp } from './store';
import { departments } from './data';

export function getDepartmentMeta(id: string) {
  const found = departments.find((d) => d.id === id);
  if (found) return found;
  if (id === 'financial-help') {
    return {
      id: 'financial-help',
      name: 'Financial Assistance Help Desk',
      short: 'Financial Help Desk',
      description: 'Rapid initial guidance on fee payment options and application checklists.',
      intents: ['financial_support'] as const,
      icon: CircleDollarSign,
      color: '#15803D',
      bg: '#ECFDF5',
      modes: ['Online'],
      wait: '1 day',
      hours: 'Mon–Fri, 8:30–18:00',
      services: ['Rapid fee triage', 'Payment plan checklist'],
    };
  }
  return undefined;
}

export function Logo() {
  return (
    <Link to="/" className="logo">
      <span className="mark" aria-hidden="true">
        <Bridge size={22} />
      </span>
      <span>CareBridge AI</span>
    </Link>
  );
}

export function Navbar() {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const user = useApp((s) => s.user);
  const closeMenu = () => {
    if (detailsRef.current) detailsRef.current.open = false;
  };

  return (
    <header className="nav">
      <div className="container navin">
        <Logo />
        <nav className="navlinks" aria-label="Primary">
          <NavLink to="/" end>
            Home
          </NavLink>
          <NavLink to="/support">Get Support</NavLink>
          <NavLink to="/services">University Services</NavLink>
          <NavLink to="/requests">My Requests</NavLink>
        </nav>

        <div className="nav-actions">
          <Link className="icon-btn" to="/resources" aria-label="Help and human support" title="Help & Human Support">
            <HelpCircle size={20} />
          </Link>
          {(!user || user.email === 'rahul.sharma@example.edu') && <span className="demo">DEMO</span>}
          <Link className="btn primary sm" to="/support">
            Get Support
          </Link>
          {user ? (
            <Link className="btn secondary sm" to="/login" aria-label={`Student profile: ${user.name}`} title={`Signed in as ${user.name}`}>
              <UserRound size={16} /> {user.name.split(' ')[0]}
            </Link>
          ) : (
            <Link className="btn secondary sm" to="/login" aria-label="Student profile">
              <UserRound size={16} /> Sign In
            </Link>
          )}
        </div>

        <details className="mobilemenu" ref={detailsRef}>
          <summary className="btn secondary sm" aria-label="Open menu">
            <Menu size={18} />
          </summary>
          <nav className="mobilelinks" aria-label="Mobile navigation" onClick={closeMenu}>
            <NavLink to="/" end>
              Home
            </NavLink>
            <NavLink to="/support">Get Support</NavLink>
            <NavLink to="/services">University Services</NavLink>
            <NavLink to="/requests">My Requests</NavLink>
            <NavLink to="/login">{user ? `${user.name.split(' ')[0]} (Account)` : 'Sign In / Register'}</NavLink>
            <NavLink to="/resources">Human Support</NavLink>
            <NavLink to="/privacy">Privacy</NavLink>
            <NavLink to="/staff/demo">Staff Demo</NavLink>
          </nav>
        </details>
      </div>
    </header>
  );
}

export function Footer() {
  const user = useApp((s) => s.user);
  return (
    <footer className="footer">
      <div className="container">
        <div className="footergrid">
          <div>
            <Logo />
            <p style={{ maxWidth: 380, lineHeight: 1.65, marginTop: 12 }}>
              Helping university students navigate fragmented support with clarity, privacy-first sharing, and
              closed-loop tracking.
            </p>
          </div>
          <div>
            <b>Student Journey</b>
            <p>
              <Link to="/support">AI Support Assistant</Link>
            </p>
            <p>
              <Link to="/services">University Services</Link>
            </p>
            <p>
              <Link to="/requests">My Requests</Link>
            </p>
          </div>
          <div>
            <b>Trust &amp; Safety</b>
            <p>
              <Link to="/privacy">Privacy by Design</Link>
            </p>
            <p>
              <Link to="/resources">Human Assistance</Link>
            </p>
            <p>
              <Link to="/login">{user ? `${user.name} (Account)` : 'Student Sign In / Register'}</Link>
            </p>
          </div>
          <div>
            <b>Demonstration</b>
            <p>
              <Link to="/staff/demo">Staff Workflow Demo</Link>
            </p>
            <p style={{ fontSize: 13 }}>WCAG 2.2 AA Keyboard &amp; Screen-Reader Ready</p>
          </div>
        </div>
        <hr style={{ borderColor: '#1C4054', margin: '32px 0 18px' }} />
        <small style={{ color: '#9FB4C2', display: 'block', lineHeight: 1.6 }}>
          CareBridge AI is a fictional prototype built for Track 01 (Student Triage &amp; Routing). All departments,
          availability, and requests are simulated; no real university department or emergency service is contacted.
        </small>
      </div>
    </footer>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Navbar />
      {children}
      <Footer />
    </>
  );
}

export function Progress({ step }: { step: number }) {
  return (
    <div className="progress" aria-label={`Step ${step} of 4`}>
      {[1, 2, 3, 4].map((x) => (
        <span key={x} className={x <= step ? 'on' : ''} />
      ))}
    </div>
  );
}

export function DepartmentIcon({ id, size = 22 }: { id: string; size?: number }) {
  const d = getDepartmentMeta(id);
  const Icon = d?.icon || HeartHandshake;
  return (
    <span className="iconbox" style={{ background: d?.bg ?? '#EAF7E6', color: d?.color ?? '#15803D' }}>
      <Icon size={size} />
    </span>
  );
}

export function StatusBadge({ status, recoveryState }: { status: string; recoveryState?: string }) {
  if (recoveryState && !['not_required', 'recovered'].includes(recoveryState) && ['Submitted', 'Awaiting review'].includes(status)) {
    return (
      <span className="status-badge recovery">
        <AlertTriangle size={13} aria-hidden="true" />
        {recoveryState === 'human_review_requested' ? 'Human review requested' : 'Recovery available'}
      </span>
    );
  }
  const map: Record<string, { cls: string; Icon: typeof Send }> = {
    Submitted: { cls: 'submitted', Icon: Send },
    'Awaiting review': { cls: 'awaiting', Icon: Clock3 },
    Acknowledged: { cls: 'acknowledged', Icon: CheckCircle2 },
    'Appointment offered': { cls: 'confirmed', Icon: CalendarCheck2 },
    'Appointment confirmed': { cls: 'confirmed', Icon: CalendarCheck2 },
    'Support in progress': { cls: 'acknowledged', Icon: Sparkles },
    Completed: { cls: 'completed', Icon: CheckCircle2 },
    Declined: { cls: 'declined', Icon: XCircle },
    Cancelled: { cls: 'neutral', Icon: XCircle },
  };
  const meta = map[status] ?? { cls: 'neutral', Icon: Clock3 };
  const Icon = meta.Icon;
  return (
    <span className={`status-badge ${meta.cls}`}>
      <Icon size={13} aria-hidden="true" />
      {status}
    </span>
  );
}

export function UrgentPanel() {
  return (
    <div className="urgent" role="region" aria-label="Immediate human support">
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <ShieldCheck size={20} />
        <b>Your immediate safety matters — Need immediate human support?</b>
      </div>
      <p style={{ margin: '10px 0 14px', lineHeight: 1.55 }}>
        You do not need to wait for a routine support appointment. Stop this automated flow and contact local
        emergency services or a trusted person. Verified campus emergency contacts would appear here when configured.
      </p>
      <Link className="btn secondary sm" to="/resources">
        View human support options <ArrowRight size={15} />
      </Link>
    </div>
  );
}

export function Empty({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="card empty">
      <Sparkles size={36} style={{ color: '#81CF62', margin: '0 auto 12px', display: 'block' }} />
      <h3>{title}</h3>
      <p style={{ maxWidth: 420, margin: '8px auto 18px' }}>{body}</p>
      {action}
    </div>
  );
}

export function ServiceCard({ id }: { id: string }) {
  const d = getDepartmentMeta(id)!;
  return (
    <article className="card card-interactive">
      <DepartmentIcon id={id} />
      <h3>{d.name}</h3>
      <p style={{ margin: '8px 0 14px' }}>{d.description}</p>
      <div className="meta">
        <span>{d.modes.join(' · ')}</span>
        <span>Simulated wait: {d.wait}</span>
      </div>
      <Link className="cardlink" to={`/services?service=${id}`} style={{ marginTop: 16 }}>
        Explore support <ArrowRight size={15} />
      </Link>
    </article>
  );
}

export function PageTitle({
  title,
  subtitle,
  step,
}: {
  title: string;
  subtitle: string;
  step?: number;
}) {
  const user = useApp((s) => s.user);
  const isCustomUser = Boolean(user && user.email !== 'rahul.sharma@example.edu');
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>{title}</h1>
          <p className="muted" style={{ marginTop: 6 }}>
            {subtitle}
          </p>
        </div>
        {isCustomUser ? <span className="tag">Signed in: {user!.name}</span> : <span className="demo">FICTIONAL DEMONSTRATION</span>}
      </div>
      {step && <Progress step={step} />}
    </>
  );
}

export function HeroIllustration() {
  const reduced = useReducedMotion();
  const user = useApp((s) => s.user);
  const heroLabel = user ? `${user.name.split(' ')[0]} · Active` : 'Rahul · Y2';
  return (
    <div className="heroart" role="img" aria-label={`Illustration of ${user ? user.name : 'a student'} connected to coordinated academic, financial, wellbeing, and welfare support`}>
      <div className="heroart-header">
        <span className="heroart-pill">
          <Sparkles size={14} color="#15803D" />
          One conversation → Coordinated plan
        </span>
        <span className="heroart-pill">
          <LockKeyhole size={14} color="#112B3C" />
          Consent-gated sharing
        </span>
      </div>

      <div className="heroart-svg-wrap">
        <svg viewBox="0 0 460 270" width="100%" height="260" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          {/* Ambient campus rings */}
          <circle cx="230" cy="135" r="108" stroke="#BFE2BE" strokeWidth="1.5" strokeDasharray="6 6" />
          <circle cx="230" cy="135" r="72" stroke="#D2E8D8" strokeWidth="1.5" />

          {/* Connecting pathways */}
          <motion.path
            d="M230 135 C 160 135, 130 70, 88 64"
            stroke="#2563EB"
            strokeWidth="2.2"
            strokeLinecap="round"
            initial={reduced ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.8, delay: 0.1 }}
          />
          <motion.path
            d="M230 135 C 300 135, 330 70, 372 64"
            stroke="#15803D"
            strokeWidth="2.2"
            strokeLinecap="round"
            initial={reduced ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.8, delay: 0.2 }}
          />
          <motion.path
            d="M230 135 C 160 135, 130 200, 88 206"
            stroke="#7C3AED"
            strokeWidth="2.2"
            strokeDasharray="5 4"
            strokeLinecap="round"
            initial={reduced ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.8, delay: 0.3 }}
          />
          <motion.path
            d="M230 135 C 300 135, 330 200, 372 206"
            stroke="#0369A1"
            strokeWidth="2.2"
            strokeLinecap="round"
            initial={reduced ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.8, delay: 0.4 }}
          />

          {/* Central Student Card / Avatar */}
          <g transform="translate(182, 82)">
            <rect width="96" height="106" rx="24" fill="#112B3C" />
            <rect x="4" y="4" width="88" height="98" rx="20" stroke="#81CF62" strokeOpacity="0.45" strokeWidth="1.5" />
            {/* Student avatar head & shoulders */}
            <circle cx="48" cy="39" r="18" fill="#F2C7A5" />
            <path d="M31 35c2-11 11-16 18-16 9 0 16 6 17 16-4-4-10-6-17-6s-13 2-18 6z" fill="#1E293B" />
            <path d="M22 84c0-14 11-22 26-22s26 8 26 22" fill="#81CF62" />
            <rect x="18" y="80" width="60" height="18" rx="9" fill="#0B1F2E" />
            <text x="48" y="92" textAnchor="middle" fill="#EAF7E6" fontSize="10" fontWeight="700" fontFamily="Inter, sans-serif">
              {heroLabel}
            </text>
          </g>

          {/* Top-left: Academic */}
          <g transform="translate(14, 34)">
            <rect width="128" height="52" rx="14" fill="#FFFFFF" stroke="#BFDBFE" strokeWidth="1.5" />
            <rect x="10" y="12" width="28" height="28" rx="8" fill="#EFF6FF" />
            <text x="46" y="25" fill="#112B3C" fontSize="11.5" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
              Academic
            </text>
            <text x="46" y="39" fill="#475569" fontSize="10" fontFamily="Inter, sans-serif">
              Parallel · 3d wait
            </text>
          </g>

          {/* Top-right: Financial */}
          <g transform="translate(318, 34)">
            <rect width="128" height="52" rx="14" fill="#FFFFFF" stroke="#86EFAC" strokeWidth="1.5" />
            <rect x="10" y="12" width="28" height="28" rx="8" fill="#ECFDF5" />
            <text x="46" y="25" fill="#112B3C" fontSize="11.5" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
              Financial Aid
            </text>
            <text x="46" y="39" fill="#166534" fontSize="10" fontFamily="Inter, sans-serif">
              Bridge · 1d desk
            </text>
          </g>

          {/* Bottom-left: Wellbeing */}
          <g transform="translate(14, 182)">
            <rect width="128" height="52" rx="14" fill="#FFFFFF" stroke="#DDD6FE" strokeWidth="1.5" />
            <rect x="10" y="12" width="28" height="28" rx="8" fill="#F5F3FF" />
            <text x="46" y="25" fill="#112B3C" fontSize="11.5" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
              Wellbeing
            </text>
            <text x="46" y="39" fill="#6D28D9" fontSize="10" fontFamily="Inter, sans-serif">
              Optional · Peer
            </text>
          </g>

          {/* Bottom-right: Recovery */}
          <g transform="translate(318, 182)">
            <rect width="128" height="52" rx="14" fill="#FFFFFF" stroke="#BAE6FD" strokeWidth="1.5" />
            <rect x="10" y="12" width="28" height="28" rx="8" fill="#F0F9FF" />
            <text x="46" y="25" fill="#112B3C" fontSize="11.5" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
              Closed-Loop
            </text>
            <text x="46" y="39" fill="#0369A1" fontSize="10" fontFamily="Inter, sans-serif">
              Auto-recovery
            </text>
          </g>
        </svg>

        {/* Overlay crisp Lucide icons inside the 4 node squares */}
        <span style={{ position: 'absolute', left: 'calc(14 / 460 * 100% + 16px)', top: 'calc(34 / 270 * 100% + 18px)', pointerEvents: 'none' }}>
          <BookOpen size={15} color="#2563EB" />
        </span>
        <span style={{ position: 'absolute', left: 'calc(318 / 460 * 100% + 16px)', top: 'calc(34 / 270 * 100% + 18px)', pointerEvents: 'none' }}>
          <CircleDollarSign size={15} color="#15803D" />
        </span>
        <span style={{ position: 'absolute', left: 'calc(14 / 460 * 100% + 16px)', top: 'calc(182 / 270 * 100% + 18px)', pointerEvents: 'none' }}>
          <HeartHandshake size={15} color="#7C3AED" />
        </span>
        <span style={{ position: 'absolute', left: 'calc(318 / 460 * 100% + 16px)', top: 'calc(182 / 270 * 100% + 18px)', pointerEvents: 'none' }}>
          <Users size={15} color="#0369A1" />
        </span>
      </div>

      <div className="heroart-footer">
        <div className="heroart-mini">
          <strong>Multi-Intent AI</strong>
          <span>Never pick just 1 box</span>
        </div>
        <div className="heroart-mini">
          <strong>Privacy Firewall</strong>
          <span>Separate dept summaries</span>
        </div>
        <div className="heroart-mini">
          <strong>Zero Dead-Ends</strong>
          <span>Tracks &amp; recovers</span>
        </div>
      </div>
    </div>
  );
}
