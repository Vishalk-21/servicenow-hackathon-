import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, ShieldAlert } from 'lucide-react';
import { requestApi } from './requestApi';
import { useApp } from './store';
import type { Assignment, Request } from './store';

type RecoveryOption = {
  id: string;
  name: string;
  description: string;
  wait_days: number;
  modes: string[];
  reason: string;
};

export function RecoveryPanel({ request, assignment }: { request: Request; assignment: Assignment }) {
  const [options, setOptions] = useState<RecoveryOption[]>([]);
  const [chosenDept, setChosenDept] = useState<string>('');
  const [summary, setSummary] = useState<string>();
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const path = `/requests/${request.id}/assignments/${assignment.departmentId}`;

  useEffect(() => {
    const abort = new AbortController();
    void requestApi<{ alternatives: RecoveryOption[] }>(`${path}/recovery-options`, 'GET', undefined, undefined, abort.signal)
      .then((res) => {
        if (!abort.signal.aborted) {
          setOptions(res.alternatives);
        }
      })
      .catch(() => {});
    return () => abort.abort();
  }, [path, request.assignments.length, assignment.recoveryState]);

  const alternative = request.assignments.find((item) => item.recoveryFrom === assignment.departmentId);
  const primaryAlternative = options[0];
  const canExplore = Boolean(primaryAlternative) && !alternative;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function openPreview(deptId: string) {
    setChosenDept(deptId);
    setConsent(false);
    const preview = await requestApi<{ summary: string }>('/privacy/preview', 'POST', {
      department_id: deptId,
      request_id: request.id,
      source_department: assignment.departmentId,
    });
    setSummary(preview.summary);
  }

  const activeAlt = options.find((o) => o.id === chosenDept) ?? primaryAlternative;

  return (
    <section className="recovery-panel" aria-label="Zero Dead-End Recovery">
      <h3>
        <AlertTriangle size={18} color="#C2410C" />
        {assignment.status === 'Declined' ? 'This referral was declined' : 'Your request needs a follow-up'}
      </h3>
      <p style={{ margin: '8px 0 12px', fontSize: 14 }}>
        {assignment.responseDueAt && `Simulated acknowledgement target: ${new Date(assignment.responseDueAt).toLocaleString()}. `}
        Your original request stays visible while you decide next steps.
      </p>

      {alternative && (
        <p style={{ fontWeight: 600, color: '#166534' }}>
          An alternative referral was submitted with your approval.
        </p>
      )}

      <div className="chips" style={{ marginTop: 10 }}>
        {assignment.recoveryState === 'human_review_requested' ? (
          <span className="status-badge awaiting">
            <ShieldAlert size={13} /> Human review was requested in this demo.
          </span>
        ) : (
          <button
            className="btn secondary sm"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                useApp.getState().addRequest(await requestApi<Request>(path + '/human-review', 'POST'));
              })
            }
          >
            Request human review
          </button>
        )}

        {canExplore && summary === undefined && options.length === 1 && (
          <button
            className="btn primary sm"
            disabled={busy}
            onClick={() => void run(async () => openPreview(primaryAlternative.id))}
          >
            Explore alternative support <ArrowRight size={14} />
          </button>
        )}

        {canExplore && summary === undefined && options.length > 1 && (
          <>
            <button
              className="btn primary sm"
              disabled={busy}
              onClick={() => void run(async () => openPreview(primaryAlternative.id))}
            >
              Explore alternative support <ArrowRight size={14} />
            </button>
            {options.slice(1).map((opt) => (
              <button
                key={opt.id}
                className="btn secondary sm"
                disabled={busy}
                onClick={() => void run(async () => openPreview(opt.id))}
              >
                Or try {opt.name}
              </button>
            ))}
          </>
        )}
      </div>

      {canExplore && summary !== undefined && activeAlt && (
        <div className="explain" style={{ background: '#fff', borderColor: '#FDBA74' }}>
          <h4 style={{ marginBottom: 4 }}>{activeAlt.name}</h4>
          <p className="muted" style={{ fontSize: 13, margin: '0 0 10px' }}>
            {activeAlt.description} Approve a separate minimum-necessary summary before sharing it with this service
            (simulated wait: {activeAlt.wait_days} day(s)).
          </p>

          <label style={{ display: 'block', fontSize: 13, fontWeight: 600 }}>
            Alternative summary
            <textarea
              className="textarea"
              style={{ marginTop: 6 }}
              maxLength={400}
              value={summary}
              disabled={busy}
              onChange={(event) => {
                setSummary(event.target.value);
                setConsent(false);
              }}
            />
          </label>

          <label className="check" style={{ marginTop: 10 }}>
            <input
              type="checkbox"
              checked={consent}
              disabled={busy}
              onChange={(event) => setConsent(event.target.checked)}
            />
            <span>
              {activeAlt.id === 'financial-help'
                ? 'I approve sharing this summary with the Help Desk.'
                : `I approve sharing this summary with ${activeAlt.name}.`}
            </span>
          </label>

          <div className="chips" style={{ marginTop: 12 }}>
            <button
              className="btn primary sm"
              disabled={!consent || !summary.trim() || busy}
              onClick={() =>
                void run(async () => {
                  const ctx = {
                    department_id: activeAlt.id,
                    request_id: request.id,
                    source_department: assignment.departmentId,
                  };
                  const { approvalId } = await requestApi<{ approvalId: string }>('/privacy/approve', 'POST', {
                    ...ctx,
                    summary,
                    consent: true,
                  });
                  const updated = await requestApi<Request>(path + '/recovery', 'POST', {
                    department_id: activeAlt.id,
                    summary,
                    consent: true,
                    approval_id: approvalId,
                  });
                  useApp.getState().addRequest(updated);
                  setSummary(undefined);
                  setConsent(false);
                })
              }
            >
              Submit alternative referral
            </button>
            <button
              className="btn secondary sm"
              disabled={busy}
              onClick={() => {
                setSummary(undefined);
                setConsent(false);
              }}
            >
              Keep waiting
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" style={{ color: '#B91C1C', fontSize: 13, marginTop: 10 }}>
          {error}
        </p>
      )}
    </section>
  );
}
