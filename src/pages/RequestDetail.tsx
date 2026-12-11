import { useEffect, useState } from 'react';
import { Activity, CalendarCheck2, LockKeyhole, RefreshCw } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Empty, getDepartmentMeta, StatusBadge } from '../components';
import { SupportMap, WaitingTimeBridge } from '../Journey';
import { RecoveryPanel } from '../RecoveryPanel';
import { requestApi } from '../requestApi';
import { useApp } from '../store';
import type { Request } from '../store';

type SharingRecord = {
  departmentId: string;
  departmentName: string;
  approvedSummary: string;
  recoveryFrom?: string | null;
  consent?: { digest?: string; approvedAt?: string; policyVersion?: string; included?: string[] } | null;
};

export default function RequestDetail() {
  const { requestId } = useParams();
  const request = useApp((s) => s.requests.find((item) => item.id === requestId));
  const user = useApp((s) => s.user);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState<SharingRecord[] | null>(null);

  useEffect(() => {
    if (!requestId) return;
    const abort = new AbortController();
    const refresh = () => {
      void requestApi<Request>(`/requests/${requestId}`, 'GET', undefined, undefined, abort.signal)
        .then((record) => {
          if (!abort.signal.aborted) useApp.getState().addRequest(record);
        })
        .catch(() => {});
      void requestApi<{ records: SharingRecord[] }>(`/requests/${requestId}/sharing-records`, 'GET', undefined, undefined, abort.signal)
        .then((res) => {
          if (!abort.signal.aborted) setSharing(res.records);
        })
        .catch(() => {});
    };
    refresh();
    const timer = window.setInterval(refresh, 15000);
    return () => {
      abort.abort();
      window.clearInterval(timer);
    };
  }, [requestId]);

  if (!request) {
    return (
      <main className="page">
        <div className="container">
          <Empty
            title="Request unavailable"
            body="Check My Requests for requests created in this browser session."
            action={
              <Link className="btn primary" to="/requests">
                My Requests
              </Link>
            }
          />
        </div>
      </main>
    );
  }

  async function refreshNow() {
    if (!requestId) return;
    setBusy(true);
    try {
      useApp.getState().addRequest(await requestApi<Request>(`/requests/${requestId}`, 'GET'));
    } finally {
      setBusy(false);
    }
  }

  async function followUp(departmentId: string) {
    setBusy(true);
    setError('');
    try {
      const updated = await requestApi<Request>(`/requests/${requestId}/assignments/${departmentId}/follow-up`, 'POST');
      useApp.getState().addRequest(updated);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const pending = request.assignments.filter((assignment) => ['Submitted', 'Awaiting review'].includes(assignment.status)).length;
  const acknowledged = request.assignments.filter((assignment) => !['Submitted', 'Awaiting review', 'Declined', 'Cancelled'].includes(assignment.status)).length;

  return (
    <main className="page journey-dashboard">
      <div className="container">
        <header className="journey-hero journey-section">
          <div className="journey-hero-copy">
            <p className="journey-kicker">
              <Activity size={17} /> Closed-loop support tracking
            </p>
            <h1>{request.id}</h1>
            <p>
              Created {new Date(request.createdAt).toLocaleString()} · {acknowledged}/{request.assignments.length} acknowledged · {user ? user.name : 'Fictional university demo'}
            </p>
            <button
              type="button"
              className="btn secondary sm"
              style={{ marginTop: 14 }}
              disabled={busy}
              onClick={() => void refreshNow()}
            >
              <RefreshCw size={14} /> Refresh status
            </button>
          </div>
          <div className="journey-hero-stat">
            <b>{pending}</b>
            <span>Awaiting acknowledgement</span>
          </div>
        </header>

        {request.journey && <SupportMap plan={request.journey} assignments={request.assignments} mode="active" />}

        {request.journey && <WaitingTimeBridge plan={request.journey} />}

        {error && (
          <p role="alert" style={{ color: '#B91C1C', fontWeight: 600 }}>
            {error}
          </p>
        )}

        {request.assignments.map((assignment) => {
          const deptName = getDepartmentMeta(assignment.departmentId)?.name ?? assignment.departmentId;
          const events = assignment.events?.length
            ? assignment.events
            : [
                { label: 'Submitted', at: request.createdAt },
                ...(assignment.status !== 'Submitted'
                  ? [{ label: assignment.status, at: assignment.updatedAt ?? request.createdAt }]
                  : []),
              ];
          return (
            <section className="card" style={{ marginBottom: 18 }} key={assignment.departmentId}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <h2>{deptName}</h2>
                  {assignment.recoveryFrom && (
                    <span className="muted" style={{ fontSize: 12 }}>
                      Recovery alternative for {getDepartmentMeta(assignment.recoveryFrom)?.name ?? assignment.recoveryFrom}
                    </span>
                  )}
                </div>
                <StatusBadge status={assignment.status} recoveryState={assignment.recoveryState} />
              </div>

              <p style={{ margin: '10px 0 6px' }}>
                Current status: <b>{assignment.status}</b>
              </p>

              {assignment.appointment && (
                <div className="notice" style={{ borderRadius: 10, margin: '10px 0', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <CalendarCheck2 size={16} />
                  <span>
                    Simulated appointment offered for {new Date(assignment.appointment.scheduledAt).toLocaleString()}
                  </span>
                </div>
              )}

              <div className="timeline">
                {events.map((event, index) => (
                  <div className="event" key={index}>
                    <b>{event.label}</b>
                    {event.note && (
                      <p style={{ margin: '4px 0', fontSize: 13, color: '#1E293B' }}>
                        Staff note: {event.note}
                      </p>
                    )}
                    <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                      {new Date(event.at).toLocaleString()}
                      {'simulated' in event && event.simulated ? ' · Simulated time' : ''}
                    </p>
                  </div>
                ))}
              </div>

              {['Submitted', 'Awaiting review'].includes(assignment.status) && (
                <button className="btn secondary sm" disabled={busy} onClick={() => void followUp(assignment.departmentId)}>
                  Request follow-up
                </button>
              )}

              {assignment.recoveryState &&
                !['not_required', 'recovered'].includes(assignment.recoveryState) &&
                ['Submitted', 'Awaiting review', 'Declined'].includes(assignment.status) && (
                  <RecoveryPanel request={request} assignment={assignment} />
                )}
            </section>
          );
        })}

        {sharing && sharing.length > 0 && (
          <details className="card journey-section">
            <summary style={{ cursor: 'pointer', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
              <LockKeyhole size={16} color="#15803D" /> Privacy sharing records &amp; consent receipts ({sharing.length})
            </summary>
            <div style={{ marginTop: 14, display: 'grid', gap: 12 }}>
              {sharing.map((rec) => (
                <div key={rec.departmentId} className="explain" style={{ marginTop: 0 }}>
                  <strong>{rec.departmentName}</strong>
                  <p style={{ margin: '6px 0' }}>{rec.approvedSummary}</p>
                  {rec.consent?.digest && (
                    <p className="muted" style={{ fontSize: 11, margin: 0, wordBreak: 'break-all' }}>
                      Policy v{rec.consent.policyVersion ?? '2.0'} · Payload SHA-256: {rec.consent.digest.slice(0, 24)}…
                    </p>
                  )}
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    </main>
  );
}
