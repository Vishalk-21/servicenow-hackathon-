import { useEffect } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Check, Clock3, Copy } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { getDepartmentMeta, StatusBadge } from '../components';
import { SupportMap } from '../Journey';
import { useApp } from '../store';

export default function Confirmation() {
  const { requestId } = useParams();
  const r = useApp((s) => s.requests.find((x) => x.id === requestId));
  const reduced = useReducedMotion();

  useEffect(() => {
    if (r) useApp.getState().reset();
  }, [r?.id]);

  if (!r) {
    return (
      <main className="page">
        <div className="container">
          <div className="card empty">
            <p role="status">Request confirmation is unavailable.</p>
            <Link className="btn primary" to="/requests">
              My Requests
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="page journey-dashboard">
      <div className="container">
        <div className="success">
          <motion.div
            className="successicon"
            initial={reduced ? false : { scale: 0.75, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.25 }}
          >
            <Check size={44} />
          </motion.div>
          <h1>Your support request has been submitted.</h1>
          <p className="lead" style={{ margin: '12px auto 0' }}>
            Your request was created within the CareBridge prototype system. No real university department has been
            contacted.
          </p>

          <div className="card" style={{ textAlign: 'left', margin: '28px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <span className="muted" style={{ fontSize: 12 }}>
                  Public request ID
                </span>
                <h2 style={{ margin: '4px 0 6px' }}>{requestId}</h2>
              </div>
              <button
                type="button"
                className="btn secondary sm"
                onClick={() => {
                  void navigator.clipboard?.writeText(requestId ?? '');
                  toast.success('Request ID copied');
                }}
              >
                <Copy size={14} /> Copy ID
              </button>
            </div>

            <p className="muted" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <Clock3 size={15} /> Submitted {new Date(r.createdAt).toLocaleString()}
            </p>

            <h3 style={{ marginTop: 18, marginBottom: 10, fontSize: 16 }}>Selected services</h3>
            {r.assignments.map((a) => (
              <div className="concern" key={a.departmentId}>
                <span style={{ fontWeight: 600 }}>{getDepartmentMeta(a.departmentId)?.name ?? a.departmentId}</span>
                <StatusBadge status={a.status} recoveryState={a.recoveryState} />
              </div>
            ))}

            <div className="notice" style={{ borderRadius: 10, marginTop: 18 }}>
              Submitting a request does not mean an appointment has already been booked. You can follow every update in
              real time.
            </div>
          </div>

          {r.journey && (
            <div style={{ textAlign: 'left', marginBottom: 24 }}>
              <SupportMap plan={r.journey} assignments={r.assignments} mode="active" />
            </div>
          )}

          <div className="actions" style={{ justifyContent: 'center' }}>
            <Link className="btn primary" to={`/requests/${requestId}`}>
              Track My Request <ArrowRight size={17} />
            </Link>
            <Link className="btn secondary" to="/">
              Return Home
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
