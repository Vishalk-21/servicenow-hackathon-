import { useState } from 'react';
import { Clock3, LockKeyhole, ShieldAlert } from 'lucide-react';
import { Empty, getDepartmentMeta, PageTitle, StatusBadge } from '../components';
import { requestApi } from '../requestApi';
import type { Request } from '../store';

const nextStatuses: Record<string, string[]> = {
  Submitted: ['Acknowledged', 'Declined', 'Cancelled'],
  Acknowledged: ['Appointment offered', 'Support in progress', 'Declined', 'Cancelled'],
  'Appointment offered': ['Appointment confirmed', 'Cancelled'],
  'Appointment confirmed': ['Support in progress', 'Cancelled'],
  'Support in progress': ['Completed', 'Cancelled'],
};

export default function Staff() {
  const [password, setPassword] = useState('');
  const [rows, setRows] = useState<Request[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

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

  return (
    <main className="page">
      <div className="container">
        <PageTitle
          title="Staff assignment demo"
          subtitle="Restricted fictional department console: staff see only their department's approved summary, never raw student chat."
        />
        {error && (
          <p role="alert" style={{ color: '#B91C1C', fontWeight: 600 }}>
            {error}
          </p>
        )}

        {rows === null ? (
          <form
            className="card"
            style={{ maxWidth: 520 }}
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => setRows(await requestApi<Request[]>('/staff/assignments', 'GET', undefined, password)));
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <LockKeyhole size={18} color="#15803D" />
              <h3>Department Staff Sign-In (Demo)</h3>
            </div>
            <p className="muted" style={{ fontSize: 13, marginBottom: 14 }}>
              Enter your configured demo department password (`DEMO_STAFF_PASSWORD` or `DEMO_ACADEMIC_STAFF_PASSWORD`).
            </p>
            <label style={{ display: 'block', marginBottom: 14, fontWeight: 600, fontSize: 14 }}>
              Staff demo password
              <input
                className="search"
                style={{ width: '100%', marginTop: 6 }}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>
            <button className="btn primary" disabled={busy}>
              Unlock department assignments
            </button>
          </form>
        ) : (
          <>
            <div className="chips" style={{ marginBottom: 20 }}>
              <button
                className="btn secondary sm"
                onClick={() => {
                  setRows(null);
                  setPassword('');
                }}
                disabled={busy}
              >
                Lock staff view
              </button>
              <button
                className="btn secondary sm"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await requestApi('/staff/demo/run-deadline-check?advance_hours=25', 'POST', undefined, password);
                    setRows(await requestApi<Request[]>('/staff/assignments', 'GET', undefined, password));
                  })
                }
              >
                <Clock3 size={14} /> Run deadline check (+25h simulated)
              </button>
            </div>

            {rows.length === 0 && (
              <Empty title="No assigned requests" body="Submit a request for your configured demo department first." />
            )}

            <div className="grid">
              {rows.flatMap((row) =>
                row.assignments.map((assignment) => {
                  const key = row.id + ':' + assignment.departmentId;
                  return (
                    <article className="card" key={key}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                        <StatusBadge status={assignment.status} recoveryState={assignment.recoveryState} />
                        <span className="muted" style={{ fontSize: 12 }}>
                          {row.id}
                        </span>
                      </div>
                      <h3>{getDepartmentMeta(assignment.departmentId)?.name ?? assignment.departmentId}</h3>

                      <div className="explain">
                        <b>Approved summary (Layer 4 payload only)</b>
                        <p style={{ margin: '6px 0 0' }}>{assignment.summary}</p>
                      </div>

                      {assignment.responseDueAt && assignment.status === 'Submitted' && (
                        <button
                          className="btn secondary sm"
                          style={{ marginTop: 12, width: '100%' }}
                          disabled={busy || assignment.recoveryState === 'overdue_detected'}
                          onClick={() =>
                            void run(async () => {
                              await requestApi(`/staff/demo/${row.id}/miss-response`, 'POST', undefined, password);
                              setRows(await requestApi<Request[]>('/staff/assignments', 'GET', undefined, password));
                            })
                          }
                        >
                          <ShieldAlert size={14} />
                          {assignment.recoveryState === 'overdue_detected'
                            ? 'Missed target recorded'
                            : 'Simulate missed response target'}
                        </button>
                      )}

                      <label style={{ display: 'block', marginTop: 12, fontSize: 12, color: '#475569' }}>
                        Optional student-visible note or decline reason
                        <input
                          className="search"
                          style={{ width: '100%', height: 38, marginTop: 4, fontSize: 13 }}
                          placeholder="e.g. Initial slot offered or outside remit"
                          maxLength={240}
                          value={notes[key] ?? ''}
                          onChange={(e) => setNotes({ ...notes, [key]: e.target.value })}
                        />
                      </label>

                      <div className="chips" style={{ marginTop: 12 }}>
                        {(nextStatuses[assignment.status] ?? []).map((status) => (
                          <button
                            key={status}
                            className="chip"
                            disabled={busy}
                            onClick={() =>
                              void run(async () => {
                                const updated = await requestApi<Request>(
                                  `/requests/${row.id}/assignments/${assignment.departmentId}`,
                                  'PATCH',
                                  { status, note: notes[key]?.trim() || undefined },
                                  password,
                                );
                                setRows((current) => current?.map((item) => (item.id === row.id ? updated : item)) ?? null);
                              })
                            }
                          >
                            {status === 'Appointment offered' ? 'Offer simulated appointment' : status}
                          </button>
                        ))}
                      </div>
                    </article>
                  );
                }),
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
