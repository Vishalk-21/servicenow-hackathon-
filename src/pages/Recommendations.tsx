import { useEffect } from 'react';
import { ArrowRight, Clock3, GitBranch, LockKeyhole, MapPin, Plus, ShieldAlert } from 'lucide-react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { DepartmentIcon, getDepartmentMeta, Progress } from '../components';
import { concernLabels } from '../data';
import { JourneyPlanner } from '../Journey';
import { rankServices } from '../routing';
import { useApp } from '../store';

export default function Recommendations() {
  const { concerns, preference, selected, plan, setSelected, toggleConcern } = useApp();
  const nav = useNavigate();
  const matches = rankServices(concerns, preference);

  // Merge any strategy-chosen services (such as financial-help in 'earliest') with standard matches
  const displayServices = (() => {
    const base = [...matches];
    if (plan) {
      for (const action of plan.actions) {
        if (!base.some((s) => s.id === action.id)) {
          const meta = getDepartmentMeta(action.id);
          if (meta) {
            base.unshift({
              ...meta,
              intents: [...meta.intents],
              modes: [...meta.modes],
              services: [...meta.services],
            });
          }
        }
      }
    }
    return base;
  })();

  useEffect(() => {
    const valid = selected.filter((id) => displayServices.some((service) => service.id === id));
    if (valid.length !== selected.length || !selected.length) {
      setSelected(valid.length ? valid : matches.filter((service) => service.id !== 'peer').map((service) => service.id));
    }
  }, [concerns, preference]);

  if (!concerns.length) return <Navigate to="/support" replace />;

  const covered = concerns.filter((intent) =>
    displayServices.some((service) => selected.includes(service.id) && service.intents.includes(intent)),
  );
  const remaining = concerns.filter((intent) => !covered.includes(intent));
  const ratio = covered.length / concerns.length;

  return (
    <main className="journey-dashboard page">
      <div className="container">
        <header className="journey-hero">
          <div className="journey-hero-copy">
            <p className="journey-kicker">
              <GitBranch size={17} /> CareBridge · Journey orchestrator
            </p>
            <h1>Your path to support</h1>
            <p>Compare your options, preview waiting-time bridges, and decide what to share.</p>
            <Progress step={2} />
          </div>
          <div className="journey-hero-stat" aria-label={`${covered.length} of ${concerns.length} concerns covered`}>
            <b>
              {covered.length}
              <span>/{concerns.length}</span>
            </b>
            <span>Concerns covered</span>
          </div>
        </header>

        <div className="journey-concerns">
          <strong>Confirmed concerns</strong>
          <div className="chips">
            {concerns.map((intent) => (
              <button
                key={intent}
                className="chip"
                aria-label={`Remove ${concernLabels[intent]}`}
                onClick={() => toggleConcern(intent)}
              >
                {concernLabels[intent]} ×
              </button>
            ))}
            <Link className="chip" to="/support">
              <Plus size={14} /> Edit in chat
            </Link>
          </div>
        </div>

        <div className="recommendgrid journey-columns">
          <div>
            <JourneyPlanner />

            <section className="card service-panel">
              <div className="section-heading">
                <h2>Choose your services</h2>
                <span>{selected.length} selected</span>
              </div>
              <p className="muted" style={{ marginTop: 2 }}>
                Every selection is under your control. Unchecked services receive nothing.
              </p>

              {displayServices.map((service) => {
                const action = plan?.actions.find((item) => item.id === service.id);
                const checked = selected.includes(service.id);
                const isParallel = plan?.parallelActions?.includes(service.id);
                return (
                  <article className="service-choice" data-selected={checked} key={service.id}>
                    <DepartmentIcon id={service.id} />
                    <div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                        <h3>{service.name}</h3>
                        {action && <span className="tag">{isParallel ? 'Can start in parallel' : 'Recommended'}</span>}
                      </div>
                      <p>{service.description}</p>
                      <div className="service-facts">
                        <span>
                          <Clock3 size={14} /> Simulated wait: {action ? `${action.waitDays} days` : service.wait}
                        </span>
                        <span>
                          <MapPin size={14} /> {action?.mode ?? service.modes.join(' · ')}
                        </span>
                      </div>
                      <details style={{ marginTop: 8 }}>
                        <summary style={{ cursor: 'pointer', color: '#166534', fontWeight: 600, fontSize: 13 }}>
                          Why this service?
                        </summary>
                        <p style={{ margin: '6px 0 0', fontSize: 13 }}>
                          {action?.explanation ??
                            `Matches ${service.intents
                              .filter((intent) => concerns.includes(intent))
                              .map((intent) => concernLabels[intent])
                              .join(', ')}.`}
                        </p>
                      </details>
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      aria-label={`Select ${service.name}`}
                      onChange={() =>
                        setSelected(
                          checked ? selected.filter((id) => id !== service.id) : [...selected, service.id],
                        )
                      }
                    />
                  </article>
                );
              })}
            </section>
          </div>

          <aside className="card summarybox journey-summary">
            <LockKeyhole size={22} color="#15803D" style={{ marginBottom: 8 }} />
            <h2>Before you share</h2>
            <p style={{ marginTop: 4 }}>Review the separate minimum-necessary summary each service will receive.</p>

            <div
              className="journey-meter"
              role="progressbar"
              aria-label="Concern coverage"
              aria-valuenow={covered.length}
              aria-valuemin={0}
              aria-valuemax={concerns.length}
            >
              <span style={{ width: `${ratio * 100}%` }} />
            </div>
            <p className="muted" style={{ fontSize: 12, margin: '4px 0 12px' }}>
              {covered.length} of {concerns.length} confirmed concerns covered · {selected.length} service(s) selected
            </p>

            {plan && (
              <div className="explain" style={{ margin: '0 0 12px' }}>
                <div style={{ fontSize: 12 }}>
                  <strong>First simulated contact:</strong> {plan.firstSupportDays ?? '—'} day(s)
                </div>
                {!!plan.selectedInterim?.length && (
                  <div style={{ fontSize: 12, marginTop: 4 }}>
                    <strong>Saved bridge resources:</strong> {plan.selectedInterim.length}
                  </div>
                )}
              </div>
            )}

            {!!remaining.length && (
              <p className="journey-warning">
                This selection leaves {remaining.map((intent) => concernLabels[intent]).join(', ')} uncovered.
              </p>
            )}

            <button className="btn primary" disabled={!selected.length} onClick={() => nav('/review')}>
              Review information sharing <ArrowRight size={17} />
            </button>

            <Link
              to="/resources"
              className="cardlink"
              style={{ marginTop: 14, justifyContent: 'center', fontSize: 13 }}
            >
              <ShieldAlert size={14} /> Prefer direct human support?
            </Link>
          </aside>
        </div>
      </div>
    </main>
  );
}
