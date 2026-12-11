import {
  Activity,
  ArrowRight,
  ChevronRight,
  GitBranch,
  HeartHandshake,
  LockKeyhole,
  MessageCircle,
  Route,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { Footer, HeroIllustration, Navbar, ServiceCard } from '../components';
import { useApp } from '../store';

export default function Home() {
  const reduced = useReducedMotion();
  const user = useApp((s) => s.user);

  return (
    <>
      <Navbar />
      <main>
        <section className="container hero">
          <motion.div
            initial={reduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
          >
            <span className="eyebrow">
              <HeartHandshake size={16} /> Your university support, simplified.
            </span>
            <h1>
              You don&apos;t have to figure it out <span className="accent-word">alone</span>.
            </h1>
            <p className="lead">
              Tell us what&apos;s on your mind once. CareBridge AI understands interconnected concerns, builds a
              personalized support journey, protects what each department sees, and tracks every referral so nothing falls
              through the cracks.
            </p>
            <div className="actions">
              <Link className="btn primary" to="/support">
                Get Support Now <ArrowRight size={18} />
              </Link>
              <Link className="btn secondary" to="/services">
                Explore University Services
              </Link>
              <Link className="btn ghost" to="/support?demo=rahul">
                <Sparkles size={16} /> {user && user.email !== 'rahul.sharma@example.edu' ? 'Quick Guided Demo' : "Try Rahul's Demo"}
              </Link>
            </div>
            <div className="trust">
              <LockKeyhole size={16} color="#15803D" />
              Private by design. You&apos;re always in control of what you share.
            </div>
          </motion.div>

          <motion.div
            initial={reduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.08 }}
          >
            <HeroIllustration />
          </motion.div>
        </section>

        {/* University Challenge Context Strip */}
        <section className="strip" aria-label="University support challenge context">
          <div className="container stripin">
            <div className="stripitem">
              <strong>+40%</strong>
              <span>Rise in student mental-health referrals</span>
            </div>
            <div className="stripitem">
              <strong>12 Depts</strong>
              <span>Fragmented campus support services unified</span>
            </div>
            <div className="stripitem">
              <strong>3 Weeks</strong>
              <span>Typical first wait bridged with interim options</span>
            </div>
          </div>
        </section>

        {/* ISOE 4-pillar capability overview */}
        <section className="section">
          <div className="container">
            <div className="sectionhead">
              <h2>More than a recommendation. A complete support journey.</h2>
              <p>
                Built for Track 01 (Student Triage &amp; Routing): one conversation turns confusion into an explainable,
                consent-gated, recoverable support plan.
              </p>
            </div>
            <div className="grid-4">
              {[
                {
                  Icon: MessageCircle,
                  title: 'Understand your concerns',
                  body: 'Share multiple overlapping worries in English, Hindi, or Hinglish—and edit or confirm every detected concern.',
                  color: '#2563EB',
                  bg: '#EFF6FF',
                },
                {
                  Icon: GitBranch,
                  title: 'Build your support journey',
                  body: 'See parallel pathways, compare Balanced, Earliest, Online-first, or Fewer-referral strategies, and preview interim help.',
                  color: '#15803D',
                  bg: '#ECFDF5',
                },
                {
                  Icon: ShieldCheck,
                  title: 'Protect your information',
                  body: 'Our Privacy Firewall creates separate minimum-necessary summaries per department. Raw chat is never shared.',
                  color: '#7C3AED',
                  bg: '#F5F3FF',
                },
                {
                  Icon: Activity,
                  title: 'Keep your request moving',
                  body: 'Zero Dead-End Routing monitors response targets and offers fresh-consent alternatives if a referral stalls.',
                  color: '#B45309',
                  bg: '#FFFBEB',
                },
              ].map(({ Icon, title, body, color, bg }) => (
                <article className="card" key={title}>
                  <span className="iconbox" style={{ background: bg, color }}>
                    <Icon size={22} />
                  </span>
                  <h3>{title}</h3>
                  <p style={{ marginTop: 8 }}>{body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 6 Support categories */}
        <section className="section white">
          <div className="container">
            <div className="sectionhead">
              <h2>Whatever you&apos;re facing, support is available.</h2>
              <p>Explore university services directly without AI, or let CareBridge connect the dots for you.</p>
            </div>
            <div className="grid">
              {['academic', 'financial', 'wellbeing', 'health', 'accommodation', 'welfare'].map((id) => (
                <ServiceCard key={id} id={id} />
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="section">
          <div className="container">
            <div className="sectionhead">
              <h2>How CareBridge works</h2>
              <p>Tell your story once, compare your options clearly, and stay informed after you submit.</p>
            </div>
            <div className="steps">
              {[
                ['1', 'Tell us what you need', 'Share in your own words or pick services directly from the directory.'],
                ['2', 'Discover the right support', 'Review your interactive Support Map, strategy trade-offs, and waiting-time bridge.'],
                ['3', 'Submit and track your request', 'Approve separate department summaries and follow every milestone in real time.'],
              ].map(([n, t, b]) => (
                <article className="card" key={n}>
                  <div className="stepnum">{n}</div>
                  <h3 style={{ marginTop: 16 }}>{t}</h3>
                  <p style={{ marginTop: 8 }}>{b}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Privacy & Urgent Human Support */}
        <section className="section white">
          <div className="container" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 28, alignItems: 'center' }}>
            <div>
              <span className="eyebrow">
                <Route size={15} /> Built around your choices
              </span>
              <h2 style={{ fontSize: 30, margin: '18px 0 14px' }}>Share less. Get the right help.</h2>
              <p className="lead">
                AI helps navigate verified services; human professionals provide care. You can edit every concern,
                preview every summary, bypass AI completely, or leave at any time.
              </p>
              <Link to="/privacy" className="cardlink" style={{ marginTop: 14 }}>
                How we protect your privacy <ChevronRight size={16} />
              </Link>
            </div>
            <div className="urgent">
              <h3>Need immediate help?</h3>
              <p style={{ margin: '10px 0 16px', lineHeight: 1.6 }}>
                Use the human assistance pathway directly without completing an AI conversation. Fictional campus contacts
                are clearly labelled—real contact numbers are never invented in this prototype.
              </p>
              <Link className="btn secondary sm" to="/resources">
                Find human assistance <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
