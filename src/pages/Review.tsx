import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle2, LockKeyhole, ShieldCheck, ShieldOff } from 'lucide-react';
import { DepartmentIcon, getDepartmentMeta, PageTitle } from '../components';
import { SupportMap } from '../Journey';
import { requestApi } from '../requestApi';
import { useApp } from '../store';
import type { Request } from '../store';

type Preview = { summary: string; included: string[]; excluded: string[]; purpose?: string };

export default function Review() {
  const { selected, setSelected, plan, addRequest } = useApp();
  const nav = useNavigate();
  const { hash } = useLocation();
  const [previews, setPreviews] = useState<Record<string, Preview>>({});
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [deadline, setDeadline] = useState(false);
  const [error, setError] = useState('');
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [key] = useState(() => crypto.randomUUID());
  const journeyId = plan?.id;

  useEffect(() => {
    if (hash === '#submit-request') document.getElementById('submit-request')?.focus();
  }, [hash]);

  useEffect(() => {
    const abort = new AbortController();
    setConsent(false);
    setPreviews({});
    setError('');
    void Promise.all(
      selected.map(async (department_id) => [
        department_id,
        await requestApi<Preview>(
          '/privacy/preview',
          'POST',
          { department_id, journey_id: journeyId, include_deadline: deadline },
          undefined,
          abort.signal,
        ),
      ] as const),
    )
      .then((entries) => {
        if (!abort.signal.aborted) setPreviews(Object.fromEntries(entries));
      })
      .catch((cause) => {
        if (!abort.signal.aborted) setError((cause as Error).message);
      });
    return () => abort.abort();
  }, [selected, journeyId, deadline]);

  if (!selected.length) return <Navigate to="/support" />;

  const editKey = (id: string) => (id === 'financial' ? `${id}:${deadline}` : id);
  const summary = (id: string) => edits[editKey(id)] ?? previews[id]?.summary ?? '';
  const ready = selected.every((id) => previews[id] && summary(id).trim());

  async function submit() {
    if (!consent || !ready || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const approvals = Object.fromEntries(
        await Promise.all(
          selected.map(async (id) => [
            id,
            (
              await requestApi<{ approvalId: string }>('/privacy/approve', 'POST', {
                department_id: id,
                journey_id: journeyId,
                include_deadline: deadline,
                summary: summary(id),
                consent: true,
              })
            ).approvalId,
          ]),
        ),
      );
      const request = await requestApi<Request>('/requests', 'POST', {
        idempotency_key: key,
        consent: true,
        journey_id: journeyId,
        journey_version: plan?.version,
        summaries: Object.fromEntries(selected.map((id) => [id, summary(id)])),
        approvals,
      });
      addRequest(request);
      nav('/confirmation/' + request.id);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="page journey-dashboard">
      <div className="container">
        <PageTitle
          title="Review what will be shared"
          subtitle="Your story. Your choice. Inspect the exact minimum-necessary payload each university service will receive."
          step={3}
        />

        {/* Intelligent Privacy Firewall 3-layer overview */}
        <section className="firewall-layers" aria-label="Intelligent Privacy Firewall">
          <div className="firewall-layer locked">
            <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <ShieldOff size={15} color="#64748B" /> Layer 1 · Raw Chat (Locked)
            </strong>
            <p className="muted" style={{ fontSize: 12, margin: '6px 0 0' }}>
              Your full conversation stays out of department assignments.
            </p>
          </div>
          <div className="firewall-layer">
            <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <ShieldCheck size={15} color="#1D4ED8" /> Layer 2 · Confirmed Categories
            </strong>
            <p className="muted" style={{ fontSize: 12, margin: '6px 0 0' }}>
              Each service sees only its own relevant category and approved facts.
            </p>
          </div>
          <div className="firewall-layer approved">
            <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <LockKeyhole size={15} color="#15803D" /> Layer 3 · Hash-Verified Consent
            </strong>
            <p className="muted" style={{ fontSize: 12, margin: '6px 0 0' }}>
              Editing any summary automatically requires fresh approval before submission.
            </p>
          </div>
        </section>

        {plan && <SupportMap plan={plan} selected={selected} mode="review" />}

        <div className="recommendgrid">
          <div>
            <div className="notice" style={{ padding: 14, borderRadius: 12, marginBottom: 16 }}>
              Your full conversation is excluded from department requests.
            </div>

            {plan?.feeDeadlineDays && selected.includes('financial') && (
              <div className="card journey-section" style={{ padding: 16 }}>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={deadline}
                    disabled={submitting}
                    onChange={(event) => {
                      setConsent(false);
                      setDeadline(event.target.checked);
                    }}
                  />
                  <span>
                    Include my reported fee deadline in the Financial Aid summary ({plan.feeDeadlineDays} days — excluded
                    from all other departments)
                  </span>
                </label>
              </div>
            )}

            {selected.map((id) => {
              const department = getDepartmentMeta(id);
              const preview = previews[id];
              const currentText = summary(id);
              return (
                <section className="card journey-section" key={id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                    <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                      <DepartmentIcon id={id} />
                      <div>
                        <h3>{department?.name ?? id}</h3>
                        <p className="muted" style={{ fontSize: 13, margin: '2px 0 0' }}>
                          {preview?.purpose ?? `Coordinate ${department?.name ?? id} support`}
                        </p>
                      </div>
                    </div>
                    <button
                      className="btn secondary sm"
                      disabled={submitting}
                      onClick={() => setSelected(selected.filter((item) => item !== id))}
                    >
                      Remove service
                    </button>
                  </div>

                  {preview ? (
                    <div style={{ marginTop: 14 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <label htmlFor={`summary-${id}`} style={{ fontWeight: 600, fontSize: 13 }}>
                          Approved summary
                        </label>
                        <span className="muted" style={{ fontSize: 12 }}>
                          {currentText.length}/400
                        </span>
                      </div>
                      <textarea
                        id={`summary-${id}`}
                        className="textarea"
                        disabled={submitting}
                        maxLength={400}
                        value={currentText}
                        onChange={(event) => {
                          setConsent(false);
                          setEdits({ ...edits, [editKey(id)]: event.target.value });
                        }}
                      />
                      <p className="muted" style={{ fontSize: 12, margin: '8px 0' }}>
                        <strong>Relevant categories:</strong> {preview.included.map((item) => item.replaceAll('_', ' ')).join(', ')}.
                      </p>
                      <details style={{ fontSize: 13 }}>
                        <summary style={{ cursor: 'pointer', color: '#475569', fontWeight: 600 }}>
                          What will not be shared?
                        </summary>
                        <p style={{ margin: '6px 0 0' }}>
                          {preview.excluded.map((item) => item.replaceAll('_', ' ')).join(', ')}.
                        </p>
                      </details>
                    </div>
                  ) : (
                    <p className="muted" style={{ marginTop: 12 }}>
                      Preparing department preview…
                    </p>
                  )}
                </section>
              );
            })}

            {ready && (
              <details className="card journey-section">
                <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 15 }}>
                  Compare sharing by department
                </summary>
                <div className="privacy-matrix">
                  <table>
                    <caption>Categories in the generated previews. Your edited summaries appear above.</caption>
                    <thead>
                      <tr>
                        <th scope="col">Information</th>
                        {selected.map((id) => (
                          <th scope="col" key={id}>
                            {getDepartmentMeta(id)?.name ?? id}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {[...new Set(selected.flatMap((id) => [...previews[id].included, 'raw_chat']))].map((category) => (
                        <tr key={category}>
                          <th scope="row">{category.replaceAll('_', ' ')}</th>
                          {selected.map((id) => {
                            const allowed = previews[id].included.includes(category);
                            return (
                              <td key={id}>
                                {allowed ? (
                                  <span style={{ color: '#166534', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                    <CheckCircle2 size={14} /> In preview
                                  </span>
                                ) : (
                                  <span style={{ color: '#64748B', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                    <LockKeyhole size={13} /> Excluded
                                  </span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}
          </div>

          <aside className="card summarybox journey-summary" id="submit-request" tabIndex={-1} style={{ scrollMarginTop: 96 }}>
            <LockKeyhole size={22} color="#15803D" style={{ marginBottom: 8 }} />
            <h3>Request overview</h3>
            <p style={{ margin: '6px 0 14px' }}>{selected.length} selected service(s) ready for consent-gated delivery.</p>

            <label className="check">
              <input
                type="checkbox"
                checked={consent}
                disabled={!ready || submitting}
                onChange={(event) => setConsent(event.target.checked)}
              />
              <span>I agree to share the approved information with the selected university support services.</span>
            </label>

            <button
              className="btn primary"
              style={{ marginTop: 16 }}
              disabled={!ready || !consent || submitting}
              onClick={() => void submit()}
            >
              {submitting ? 'Submitting securely…' : 'Submit Support Request'}
            </button>
            {error && (
              <p role="alert" style={{ color: '#B91C1C', fontSize: 13, marginTop: 10 }}>
                {error}
              </p>
            )}
            <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>
              This creates a request inside the fictional prototype with SHA-256 payload verification.
            </p>
            {plan && (
              <Link className="cardlink" to="/recommendations" style={{ marginTop: 8 }}>
                Back to your journey
              </Link>
            )}
          </aside>
        </div>
      </div>
    </main>
  );
}
