import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Clock3, Search } from 'lucide-react';
import { Empty, getDepartmentMeta, PageTitle, StatusBadge } from '../components';
import { useApp } from '../store';

export default function Requests() {
  const all = useApp((s) => s.requests);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('All statuses');

  const closed = (r: (typeof all)[number]) =>
    r.assignments.every((a) => ['Completed', 'Declined', 'Cancelled'].includes(a.status));

  const activeCount = all.filter((r) => !closed(r)).length;
  const completedCount = all.length - activeCount;
  const recoveryCount = all.filter((r) =>
    r.assignments.some(
      (a) =>
        a.recoveryState &&
        !['not_required', 'recovered'].includes(a.recoveryState) &&
        ['Submitted', 'Awaiting review', 'Declined'].includes(a.status),
    ),
  ).length;

  const requests = all.filter(
    (r) =>
      r.id.toLowerCase().includes(query.trim().toLowerCase()) &&
      (status === 'All statuses' || (status === 'Completed' ? closed(r) : !closed(r))),
  );

  return (
    <main className="page">
      <div className="container">
        <PageTitle title="My requests" subtitle="Closed-loop tracking across every university service you selected." />

        {all.length > 0 && (
          <div className="grid" style={{ marginBottom: 24 }}>
            <div className="card" style={{ padding: 18 }}>
              <span className="muted" style={{ fontSize: 12 }}>
                Active requests
              </span>
              <h2 style={{ fontSize: 28, marginTop: 4 }}>{activeCount}</h2>
            </div>
            <div className="card" style={{ padding: 18 }}>
              <span className="muted" style={{ fontSize: 12 }}>
                Completed / closed
              </span>
              <h2 style={{ fontSize: 28, marginTop: 4 }}>{completedCount}</h2>
            </div>
            <div className="card" style={{ padding: 18, borderColor: recoveryCount ? '#FDBA74' : undefined }}>
              <span className="muted" style={{ fontSize: 12 }}>
                Needs recovery / follow-up
              </span>
              <h2 style={{ fontSize: 28, marginTop: 4, color: recoveryCount ? '#C2410C' : undefined }}>
                {recoveryCount}
              </h2>
            </div>
          </div>
        )}

        <div className="chips" style={{ marginBottom: 24 }}>
          <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: 360 }}>
            <Search size={17} style={{ position: 'absolute', left: 13, top: 14, color: '#64748B' }} />
            <input
              className="search"
              aria-label="Search request ID"
              placeholder="Search request ID (e.g. CB-2026-...)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{ paddingLeft: 38, width: '100%' }}
            />
          </div>
          <select className="search" aria-label="Filter status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option>All statuses</option>
            <option>Active</option>
            <option>Completed</option>
          </select>
        </div>

        {!requests.length ? (
          <Empty
            title="No support requests yet"
            body="When you submit a consent-approved request, its live timeline and recovery options will appear here."
            action={
              <Link className="btn primary" to="/support">
                Get support
              </Link>
            }
          />
        ) : (
          <div className="grid">
            {requests.map((r) => {
              const needsRecovery = r.assignments.some(
                (a) =>
                  a.recoveryState &&
                  !['not_required', 'recovered'].includes(a.recoveryState) &&
                  ['Submitted', 'Awaiting review', 'Declined'].includes(a.status),
              );
              const lastAt = [r.createdAt, ...r.assignments.map((a) => a.updatedAt ?? r.createdAt)].sort().at(-1)!;
              return (
                <article className="card card-interactive" key={r.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span className="tag">{closed(r) ? 'CLOSED' : 'ACTIVE'}</span>
                    <span className="muted" style={{ fontSize: 12 }}>
                      {new Date(r.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <h3 style={{ marginTop: 14 }}>{r.id}</h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, margin: '12px 0' }}>
                    {r.assignments.map((a) => (
                      <div key={a.departmentId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 13 }}>
                        <span>{getDepartmentMeta(a.departmentId)?.name ?? a.departmentId}</span>
                        <StatusBadge status={a.status} recoveryState={a.recoveryState} />
                      </div>
                    ))}
                  </div>
                  {needsRecovery && (
                    <div className="journey-warning" style={{ marginBottom: 12, padding: '8px 10px', fontSize: 12 }}>
                      <AlertTriangle size={13} style={{ verticalAlign: 'text-bottom', marginRight: 5 }} />
                      Recovery action available
                    </div>
                  )}
                  <div className="meta">
                    <Clock3 size={14} /> Last updated {new Date(lastAt).toLocaleString()}
                  </div>
                  <Link className="btn secondary" style={{ width: '100%', marginTop: 16 }} to={`/requests/${r.id}`}>
                    View details <ArrowRight size={15} />
                  </Link>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
