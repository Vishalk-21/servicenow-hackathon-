import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  BookmarkCheck,
  CalendarClock,
  CheckCircle2,
  Columns3,
  GitBranch,
  Hourglass,
  Laptop,
  List,
  Minimize2,
  Route,
  Scale,
  ShieldAlert,
  Sparkles,
  UserRound,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getDepartmentMeta, StatusBadge } from './components';
import { concernLabels } from './data';
import type { Intent } from './data';
import { requestApi } from './requestApi';
import { useApp } from './store';
import type { Assignment } from './store';

export type Strategy = 'balanced' | 'earliest' | 'online' | 'fewer';

type Node = {
  id: string;
  title: string;
  type: string;
  waitDays?: number;
  mode?: string;
  explanation?: string;
  purpose?: string;
  hasPrerequisite?: boolean;
};

export type Plan = {
  id: string;
  version: number;
  strategy: Strategy;
  concerns: string[];
  coverage: number;
  uncovered: string[];
  nodes: Node[];
  edges: { source: string; target: string; type: string; policy_reference?: string }[];
  actions: (Node & { mode: string; waitDays: number; intentIds?: string[] })[];
  interim: (Node & { forService: string; waitDays: number })[];
  executionOrder?: string[];
  parallelActions: string[];
  deadlineConflict: boolean;
  feeDeadlineDays: number | null;
  selectedInterim?: string[];
  limitations?: string[];
  preference?: string;
  firstSupportDays: number | null;
  lastSupportDays: number | null;
};

const STRATEGY_META: Record<
  Strategy,
  { label: string; desc: string; Icon: typeof Scale }
> = {
  balanced: { label: 'Balanced', desc: 'Best fit & full coverage', Icon: Scale },
  earliest: { label: 'Earliest available', desc: 'Shortest simulated wait', Icon: Zap },
  online: { label: 'Online-first', desc: 'Prioritizes virtual support', Icon: Laptop },
  fewer: { label: 'Fewer referrals', desc: 'Minimal steps & handoffs', Icon: Minimize2 },
};

export function WaitingTimeBridge({
  plan,
  editable = false,
  busy = false,
  onToggleInterim,
}: {
  plan: Plan;
  editable?: boolean;
  busy?: boolean;
  onToggleInterim?: (resourceId: string) => void;
}) {
  if (!plan.interim.length && !plan.deadlineConflict) return null;

  return (
    <section className="card journey-section" aria-label="Smart Waiting-Time Bridge">
      <div className="section-heading">
        <h3>
          <Hourglass size={18} color="#15803D" /> Smart Waiting-Time Bridge
        </h3>
        <span>Support while you wait</span>
      </div>
      <p className="muted" style={{ marginTop: 4 }}>
        Explore earlier optional resources without losing your place with primary university departments.
      </p>

      {plan.deadlineConflict && (
        <div className="journey-warning" style={{ marginTop: 12, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <CalendarClock size={18} style={{ flex: 'none', marginTop: 2 }} />
          <div>
            <strong>Deadline notice:</strong> The simulated Financial Aid appointment wait is later than your
            student-reported fee deadline of {plan.feeDeadlineDays} days. You may explore the earlier Financial
            Assistance Help Desk while keeping Financial Aid on your plan.
          </div>
        </div>
      )}

      <div className="bridge-timeline" aria-label="Waiting timeline">
        <div className="bridge-step">
          <span className="bridge-day">Day 0 · Start</span>
          <strong style={{ display: 'block', fontSize: 14 }}>Request submitted</strong>
          <p className="muted" style={{ fontSize: 12, margin: '6px 0 0' }}>
            Approved summaries are delivered with your explicit consent.
          </p>
        </div>

        {plan.interim.map((item) => {
          const isSaved = plan.selectedInterim?.includes(item.id);
          return (
            <div key={`timeline-${item.id}`} className={`bridge-step interim ${isSaved ? 'saved' : ''}`}>
              <span className="bridge-day">
                Day {item.waitDays} · Optional bridge
              </span>
              <strong style={{ display: 'block', fontSize: 14 }}>{item.title}</strong>
              <p className="muted" style={{ fontSize: 12, margin: '6px 0 0' }}>
                {item.purpose}
              </p>
              {isSaved && (
                <span className="tag" style={{ marginTop: 8 }}>
                  <BookmarkCheck size={12} /> Saved for later
                </span>
              )}
            </div>
          );
        })}

        {plan.actions.map((action) => (
          <div key={`appt-${action.id}`} className="bridge-step">
            <span className="bridge-day">~Day {action.waitDays} · Estimated</span>
            <strong style={{ display: 'block', fontSize: 14 }}>{action.title}</strong>
            <p className="muted" style={{ fontSize: 12, margin: '6px 0 0' }}>
              {action.mode} · Primary department
            </p>
          </div>
        ))}
      </div>

      {plan.interim.map((item) => {
        const isSaved = plan.selectedInterim?.includes(item.id);
        return (
          <details key={item.id} style={{ marginTop: 10, padding: '10px 12px', border: '1px solid #E2E8F0', borderRadius: 10 }}>
            <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: 14 }}>
              {item.title} · simulated {item.waitDays} day(s)
            </summary>
            <p style={{ margin: '8px 0 12px' }}>{item.purpose}. This is an optional resource and does not replace professional care.</p>
            {editable && onToggleInterim && (
              <button className="btn secondary sm" disabled={busy} onClick={() => onToggleInterim(item.id)}>
                {isSaved ? 'Remove saved resource' : 'Save resource to my journey'}
              </button>
            )}
          </details>
        );
      })}
    </section>
  );
}

export function SupportMap({
  plan,
  assignments,
  selected,
  mode = 'planning',
}: {
  plan: Plan;
  assignments?: Assignment[];
  selected?: string[];
  mode?: 'planning' | 'review' | 'active' | 'completed';
}) {
  const [active, setActive] = useState<string>();
  const [viewMode, setViewMode] = useState<'graph' | 'list'>('graph');
  const [zoom, setZoom] = useState(1);
  const canvas = useRef<HTMLDivElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const [paths, setPaths] = useState<{ source: string; target: string; type: string; d: string }[]>([]);
  const reducedMotion = useReducedMotion();
  const user = useApp((s) => s.user);

  const nodes: Node[] = useMemo(() => {
    const base = plan.nodes.map((node) =>
      node.type === 'concern' ? { ...node, title: concernLabels[node.id as Intent] ?? node.title } : node,
    );
    const extraAssignments = (assignments ?? [])
      .filter((a) => !base.some((node) => node.id === a.departmentId))
      .map((a) => ({
        id: a.departmentId,
        type: 'action',
        title: getDepartmentMeta(a.departmentId)?.name ?? a.departmentId,
      }));
    return [...base, ...extraAssignments];
  }, [plan.nodes, assignments]);

  const details = nodes.find((node) => node.id === active);
  const activeAssignment = assignments?.find((a) => a.departmentId === active);

  const relationships = useMemo(
    () => [
      ...plan.edges,
      ...(assignments ?? []).flatMap((assignment) =>
        assignment.recoveryFrom
          ? [{ source: assignment.recoveryFrom, target: assignment.departmentId, type: 'recovery_alternative' }]
          : [],
      ),
    ],
    [plan.edges, assignments],
  );

  useLayoutEffect(() => {
    const root = canvas.current;
    if (!root || viewMode !== 'graph') return;
    function measure() {
      const bounds = root!.getBoundingClientRect();
      setPaths(
        relationships.flatMap((edge) => {
          const source = buttons.current.get(edge.source)?.getBoundingClientRect();
          const target = buttons.current.get(edge.target)?.getBoundingClientRect();
          if (!source || !target) return [];
          const x1 = source.right - bounds.left + root!.scrollLeft;
          const x2 = target.left - bounds.left + root!.scrollLeft;
          const y1 = source.top + source.height / 2 - bounds.top;
          const y2 = target.top + target.height / 2 - bounds.top;
          const mid = (x1 + x2) / 2;
          const d =
            x2 > x1
              ? `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`
              : `M ${x1} ${y1} C ${x1 + 26} ${y1}, ${x1 + 26} ${y2}, ${target.right - bounds.left + root!.scrollLeft} ${y2}`;
          return [{ ...edge, d }];
        }),
      );
    }
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    buttons.current.forEach((button) => observer.observe(button));
    measure();
    return () => observer.disconnect();
  }, [relationships, viewMode, zoom]);

  const hasMilestones = nodes.some((n) => n.type === 'milestone');
  const groups = hasMilestones
    ? (['student', 'concern', 'milestone', 'action', 'interim_support'] as const)
    : (['student', 'concern', 'action', 'interim_support'] as const);

  const laneTitles: Record<string, string> = {
    student: 'Student',
    concern: 'Confirmed Concerns',
    milestone: 'Prerequisites',
    action: 'Service Actions',
    interim_support: 'While You Wait',
  };

  return (
    <section className="card journey-map" aria-label="My Support Map 2.0">
      <div className="section-heading">
        <h3>
          <GitBranch size={18} color="#15803D" /> My Support Map
        </h3>
        <span>
          {mode === 'active' || assignments
            ? 'Live request tracking'
            : mode === 'review'
              ? 'Privacy review mode'
              : 'Interactive journey graph'}
        </span>
      </div>

      <div className="map-toolbar">
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          Select any node to inspect connections, prerequisites, or workflow status.
        </p>
        <div className="chips">
          <button
            type="button"
            className="btn secondary sm"
            onClick={() => setZoom((z) => Math.max(0.85, Number((z - 0.1).toFixed(2))))}
            aria-label="Zoom out map"
          >
            <ZoomOut size={14} />
          </button>
          <button
            type="button"
            className="btn secondary sm"
            onClick={() => setZoom(1)}
            aria-label="Reset map zoom"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            className="btn secondary sm"
            onClick={() => setZoom((z) => Math.min(1.2, Number((z + 0.1).toFixed(2))))}
            aria-label="Zoom in map"
          >
            <ZoomIn size={14} />
          </button>
          <button
            type="button"
            className="btn secondary sm"
            onClick={() => setViewMode((m) => (m === 'graph' ? 'list' : 'graph'))}
          >
            {viewMode === 'graph' ? (
              <>
                <List size={14} /> List view
              </>
            ) : (
              <>
                <GitBranch size={14} /> Graph view
              </>
            )}
          </button>
        </div>
      </div>

      <div className="map-legend" aria-hidden="true">
        <span>
          <i className="legend-line" /> Addresses concern
        </span>
        <span>
          <i className="legend-line dashed" /> Interim bridge
        </span>
        {hasMilestones && (
          <span>
            <i className="legend-line requires" /> Verified prerequisite
          </span>
        )}
        {assignments?.some((a) => a.recoveryFrom) && (
          <span>
            <i className="legend-line recovery" /> Recovery alternative
          </span>
        )}
      </div>

      {viewMode === 'graph' ? (
        <div className="map-canvas" ref={canvas}>
          <svg className="map-edges" aria-hidden="true">
            {paths.map((edge) => (
              <motion.path
                key={edge.source + ':' + edge.target + ':' + edge.type}
                d={edge.d}
                fill="none"
                data-kind={edge.type}
                data-highlight={active === edge.source || active === edge.target}
                initial={reducedMotion ? false : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.4 }}
              />
            ))}
          </svg>
          <div
            className={`map-layers ${hasMilestones ? 'cols-5' : ''}`}
            style={{ transform: zoom === 1 ? undefined : `scale(${zoom})` }}
          >
            {groups.map((group) => (
              <div key={group} className="map-lane">
                <strong>{laneTitles[group]}</strong>
                {nodes
                  .filter((node) => node.type === group)
                  .map((node) => {
                    const assignment = assignments?.find((a) => a.departmentId === node.id);
                    const hasRecovery = Boolean(
                      assignment?.recoveryState &&
                        !['not_required', 'recovered'].includes(assignment.recoveryState) &&
                        ['Submitted', 'Awaiting review', 'Declined'].includes(assignment.status),
                    );
                    const connected = Boolean(
                      active &&
                        relationships.some(
                          (edge) =>
                            [edge.source, edge.target].includes(active) &&
                            [edge.source, edge.target].includes(node.id),
                        ),
                    );
                    const isParallel = plan.parallelActions?.includes(node.id) && !assignment;
                    return (
                      <button
                        className="map-node"
                        aria-pressed={active === node.id}
                        data-connected={connected}
                        data-type={group}
                        data-recovery={hasRecovery}
                        key={node.id}
                        ref={(element) => {
                          if (element) buttons.current.set(node.id, element);
                          else buttons.current.delete(node.id);
                        }}
                        onClick={() => setActive(active === node.id ? undefined : node.id)}
                      >
                        {group === 'student' && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                            <UserRound size={15} color="#81CF62" />
                            <span style={{ fontSize: 11, color: '#C4EFB6' }}>{user?.name ?? 'Student (Demo)'}</span>
                          </div>
                        )}
                        {node.title}
                        {group === 'student' && (
                          <small>{plan.concerns.length} confirmed concern(s)</small>
                        )}
                        {isParallel && <small style={{ color: '#166534' }}>Can start in parallel</small>}
                        {assignment && (
                          <small>
                            {assignment.status}
                            {hasRecovery ? ' · Recovery available' : ''}
                          </small>
                        )}
                        {!assignment && assignments && group === 'action' && <small>Not requested</small>}
                        {!assignment && group === 'action' && selected && (
                          <small>{selected.includes(node.id) ? 'Selected' : 'Not selected'}</small>
                        )}
                        {group === 'interim_support' && plan.selectedInterim?.includes(node.id) && (
                          <small style={{ color: '#15803D', fontWeight: 700 }}>Saved for later</small>
                        )}
                      </button>
                    );
                  })}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="explain" style={{ marginBottom: 14 }}>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {nodes.map((node) => {
              const assignment = assignments?.find((a) => a.departmentId === node.id);
              return (
                <li key={node.id} style={{ marginBottom: 8 }}>
                  <button
                    type="button"
                    className="btn ghost sm"
                    style={{ height: 'auto', padding: '4px 8px' }}
                    onClick={() => setActive(node.id)}
                  >
                    <strong>{node.title}</strong> ({node.type.replaceAll('_', ' ')})
                    {assignment ? ` — ${assignment.status}` : ''}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {details && (
        <motion.div
          key={details.id}
          initial={reducedMotion ? false : { opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="explain map-detail"
          aria-live="polite"
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <b style={{ fontSize: 15 }}>{details.title}</b>
            {activeAssignment && (
              <StatusBadge status={activeAssignment.status} recoveryState={activeAssignment.recoveryState} />
            )}
          </div>
          {(details.explanation || details.purpose) && (
            <p style={{ margin: '8px 0' }}>{details.explanation ?? details.purpose}</p>
          )}
          {'waitDays' in details && details.waitDays !== undefined && (
            <p style={{ margin: '4px 0', fontSize: 13 }}>
              Simulated wait: {String(details.waitDays)} day(s)
              {details.mode ? ` · Mode: ${details.mode}` : ''}
            </p>
          )}
          {activeAssignment && (
            <p style={{ margin: '8px 0', fontSize: 13, color: '#334155' }}>
              <strong>Approved summary shared:</strong> {activeAssignment.summary}
            </p>
          )}
          <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
            {relationships
              .filter((edge) => edge.source === details.id || edge.target === details.id)
              .map((edge) => {
                const other = nodes.find((node) => node.id === (edge.source === details.id ? edge.target : edge.source));
                return (
                  <li key={edge.source + edge.target + edge.type} style={{ fontSize: 12 }}>
                    {edge.type.replaceAll('_', ' ')} → {other?.title}
                  </li>
                );
              })}
          </ul>
        </motion.div>
      )}

      <details style={{ marginTop: 10 }}>
        <summary style={{ cursor: 'pointer', fontSize: 13, color: '#475569' }}>
          Accessible relationship list
        </summary>
        <ul style={{ fontSize: 13 }}>
          {relationships.map((edge) => (
            <li key={edge.source + edge.target + edge.type}>
              {nodes.find((node) => node.id === edge.source)?.title} →{' '}
              {nodes.find((node) => node.id === edge.target)?.title} ({edge.type.replaceAll('_', ' ')})
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

const strategies: Record<Strategy, string> = {
  balanced: 'Balanced',
  earliest: 'Earliest available',
  online: 'Online-first',
  fewer: 'Fewer referrals',
};

export function JourneyPlanner() {
  const { concerns, preference, feeDeadline, relationships, plan, setPlan, setSelected, selected } = useApp();
  const [strategy, setStrategy] = useState<Strategy>('balanced');
  const [preview, setPreview] = useState<Plan>();
  const [allPathways, setAllPathways] = useState<Plan[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const reducedMotion = useReducedMotion();
  const user = useApp((s) => s.user);

  useEffect(() => {
    if (!concerns.length) return;
    const existing = useApp.getState().plan;
    if (
      existing &&
      existing.preference === preference &&
      existing.feeDeadlineDays === feeDeadline &&
      existing.concerns.length === concerns.length &&
      concerns.every((intent) => existing.concerns.includes(intent))
    ) {
      setStrategy(existing.strategy);
      return;
    }
    const abort = new AbortController();
    setPreview(undefined);
    setAllPathways(null);
    setPlan(null);
    setError('');
    void requestApi<Plan>(
      '/journeys/generate',
      'POST',
      { concerns, preference, fee_deadline_days: feeDeadline, relationships },
      undefined,
      abort.signal,
    )
      .then((value) => {
        if (!abort.signal.aborted) setPlan(value);
      })
      .catch(() => {
        if (!abort.signal.aborted) {
          setError('Personalized journey unavailable. You can still use the service recommendations below.');
        }
      });
    return () => abort.abort();
  }, [concerns, preference, feeDeadline, relationships, setPlan, reload]);

  async function changePathway(apply: boolean, targetStrategy = strategy) {
    if (!plan || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await requestApi<Plan>(
        `/journeys/${plan.id}/${apply ? 'select-pathway' : 'simulate'}`,
        'POST',
        { version: plan.version, strategy: targetStrategy },
      );
      if (apply) {
        setPlan(result);
        setSelected(result.actions.map((action) => action.id));
        setPreview(undefined);
        setStrategy(result.strategy);
      } else {
        setPreview(result);
      }
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function compareAllStrategies() {
    if (!plan || busy) return;
    if (allPathways) {
      setAllPathways(null);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const data = await requestApi<{ pathways: Plan[] }>(`/journeys/${plan.id}/pathways`, 'GET');
      setAllPathways(data.pathways);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!plan) {
    return (
      <section className="card journey-section" aria-live="polite">
        <h3>Your personalized support journey</h3>
        <p>{error || 'Preparing your personalized DAG journey…'}</p>
        {error && (
          <button className="btn secondary" onClick={() => setReload((value) => value + 1)}>
            Retry planner
          </button>
        )}
      </section>
    );
  }

  const shown = preview ?? plan;

  async function toggleInterim(resourceId: string) {
    if (!plan || busy || preview) return;
    setBusy(true);
    setError('');
    try {
      setPlan(
        await requestApi<Plan>(`/journeys/${plan.id}/interim-support/select`, 'POST', {
          version: plan.version,
          resource_id: resourceId,
          selected: !plan.selectedInterim?.includes(resourceId),
        }),
      );
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="card journey-section">
        <div className="section-heading">
          <h3>
            <Route size={18} color="#15803D" /> Your personalized support journey
          </h3>
          <span>{strategies[plan.strategy]}</span>
        </div>

        <p style={{ margin: '6px 0 12px' }}>
          {plan.parallelActions.length > 1
            ? `${plan.parallelActions.length} services can begin in parallel—you do not need to wait on one department to contact another.`
            : 'Review your recommended next action.'}
        </p>

        {!!plan.uncovered.length && (
          <div className="journey-warning" style={{ marginBottom: 12 }}>
            <AlertTriangle size={15} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
            Unsupported concerns requiring human coordination: {plan.uncovered.join(', ')}.
          </div>
        )}

        {!!shown.limitations?.length && (
          <div className="notice" style={{ borderRadius: 10, marginBottom: 14 }}>
            <strong>Note:</strong> {shown.limitations.join(' ')}
          </div>
        )}

        <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: 14, marginTop: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h4 style={{ fontSize: 15 }}>What-If Support Simulator</h4>
              <p className="muted" style={{ fontSize: 13, margin: '2px 0 0' }}>
                Compare alternative routing priorities without submitting requests yet.
              </p>
            </div>
            <button type="button" className="btn secondary sm" disabled={busy} onClick={() => void compareAllStrategies()}>
              <Columns3 size={14} /> {allPathways ? 'Hide comparison table' : 'Compare all 4 strategies'}
            </button>
          </div>

          <div className="strategy-grid" role="group" aria-label="Simulation strategies">
            {(Object.keys(STRATEGY_META) as Strategy[]).map((key) => {
              const meta = STRATEGY_META[key];
              const Icon = meta.Icon;
              const isSelected = strategy === key;
              return (
                <button
                  key={key}
                  type="button"
                  className="strategy-card"
                  data-active={isSelected}
                  onClick={() => {
                    setStrategy(key);
                    setPreview(undefined);
                  }}
                >
                  <strong>
                    <Icon size={15} color="#15803D" /> {meta.label}
                  </strong>
                  <span>{meta.desc}</span>
                  {plan.strategy === key && (
                    <span style={{ color: '#166534', fontWeight: 700, fontSize: 11 }}>Active plan</span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="chips">
            <select
              aria-label="Pathway strategy"
              className="search"
              style={{ minWidth: 190, height: 42 }}
              value={strategy}
              onChange={(event) => {
                setStrategy(event.target.value as Strategy);
                setPreview(undefined);
              }}
            >
              {Object.entries(strategies).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
            <button className="btn secondary sm" disabled={busy} onClick={() => void changePathway(false)}>
              Compare pathway
            </button>
            {preview && (
              <button className="btn primary sm" disabled={busy} onClick={() => void changePathway(true)}>
                Use this pathway
              </button>
            )}
          </div>

          {allPathways && (
            <div className="pathway-comparison" style={{ marginTop: 14 }}>
              <strong style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <Sparkles size={15} color="#15803D" /> Dynamic Side-by-Side Pathway Comparison
              </strong>
              <div className="privacy-matrix">
                <table>
                  <thead>
                    <tr>
                      <th>Metric</th>
                      {allPathways.map((p) => (
                        <th key={p.strategy}>{strategies[p.strategy]}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th>Concerns covered</th>
                      {allPathways.map((p) => (
                        <td key={p.strategy}>
                          {p.coverage}/{p.concerns.length}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th>Departments</th>
                      {allPathways.map((p) => (
                        <td key={p.strategy}>{p.actions.length}</td>
                      ))}
                    </tr>
                    <tr>
                      <th>First simulated contact</th>
                      {allPathways.map((p) => (
                        <td key={p.strategy}>{p.firstSupportDays ?? '—'} day(s)</td>
                      ))}
                    </tr>
                    <tr>
                      <th>Modes</th>
                      {allPathways.map((p) => (
                        <td key={p.strategy}>{[...new Set(p.actions.map((a) => a.mode))].join(' / ')}</td>
                      ))}
                    </tr>
                    <tr>
                      <th>Action</th>
                      {allPathways.map((p) => (
                        <td key={p.strategy}>
                          {p.strategy === plan.strategy ? (
                            <span className="tag">
                              <CheckCircle2 size={12} /> Active
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="btn secondary sm"
                              disabled={busy}
                              onClick={() => void changePathway(true, p.strategy)}
                            >
                              Apply
                            </button>
                          )}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {preview && (
            <motion.div
              className="pathway-comparison"
              aria-live="polite"
              initial={reducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
            >
              <b>
                Current ({strategies[plan.strategy]}) vs. {strategies[preview.strategy]}
              </b>
              <dl>
                {[
                  ['Coverage', plan.coverage, preview.coverage],
                  ['Referrals', plan.actions.length, preview.actions.length],
                  ['First simulated wait', `${plan.firstSupportDays ?? '—'} days`, `${preview.firstSupportDays ?? '—'} days`],
                ].map(([label, before, after]) => (
                  <div key={String(label)}>
                    <dt>{label}</dt>
                    <dd>
                      {before}
                      <ArrowRight size={14} />
                      {after}
                    </dd>
                  </div>
                ))}
              </dl>
              <ul>
                {preview.actions.map((action) => {
                  const current = plan.actions.find((item) => item.id === action.id);
                  return (
                    <li key={action.id}>
                      {action.title} · {current && current.mode !== action.mode ? `${current.mode} → ` : ''}
                      {action.mode} (simulated {action.waitDays}d)
                    </li>
                  );
                })}
              </ul>
            </motion.div>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      </section>

      <SupportMap plan={shown} selected={preview ? preview.actions.map((action) => action.id) : selected} mode="planning" />

      <WaitingTimeBridge plan={shown} editable={!preview} busy={busy} onToggleInterim={(id) => void toggleInterim(id)} />
    </>
  );
}
