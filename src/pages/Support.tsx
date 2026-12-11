import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bot,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  GitBranch,
  LockKeyhole,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { getDepartmentMeta, PageTitle, UrgentPanel } from '../components';
import { concernLabels, Intent } from '../data';
import type { Plan } from '../Journey';
import { offlineChat } from '../offlineChat';
import { requestApi } from '../requestApi';
import { rankServices } from '../routing';
import { useApp } from '../store';
import type { Request } from '../store';

const starters = [
  "I'm struggling academically.",
  'I need financial help.',
  "I'm feeling overwhelmed.",
  'I have accommodation concerns.',
  'Schedule support for my fees and studies.',
];

const RAHUL_PROMPT =
  "My father recently lost his job, and I am worried about paying my university fees. The payment deadline is in five days. I cannot concentrate on my studies, and I have been feeling overwhelmed. I don't know which department can help me.";

type ChatReply = {
  assistant_message: string;
  source: 'gemini' | 'fallback';
  fee_deadline_days?: number | null;
  detected_intents: { intent: string }[];
  requires_clarification?: boolean;
  clarification_question?: string | null;
  quick_replies?: string[];
  relationships?: { source_intent: string; target_intent: string; note: string }[];
  immediate_human_support: boolean;
  wants_to_schedule?: boolean;
};

type ScheduleDraft = {
  plan: Plan;
  summaries: Record<string, string>;
  includeDeadline: boolean;
  consent: boolean;
  submitting: boolean;
  error: string;
};

export default function Support() {
  const nav = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const s = useApp();
  const [text, setText] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [quickReplies, setQuickReplies] = useState<string[]>([]);
  const [sourceTag, setSourceTag] = useState<'gemini' | 'fallback' | null>(null);
  const [scheduleDraft, setScheduleDraft] = useState<ScheduleDraft | null>(null);
  const [scheduledRequest, setScheduledRequest] = useState<Request | null>(null);
  const sending = useRef(false);
  const session = useRef<string | null>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const controller = useRef<AbortController | null>(null);
  const [suggestedDeadline, setSuggestedDeadline] = useState<number | null>(null);
  const [optionalWellbeing, setOptionalWellbeing] = useState(false);
  const demoTriggered = useRef(false);

  const canRecommend = !busy && !urgent && s.concerns.length > 0;
  const matches = rankServices(s.concerns, s.preference);
  const canReview =
    canRecommend &&
    s.selected.length > 0 &&
    s.selected.every((id) => matches.some((service) => service.id === id)) &&
    s.concerns.every((intent) => matches.some((service) => s.selected.includes(service.id) && service.intents.includes(intent)));

  async function openChatScheduler(overrideConcerns?: Intent[], deadlineDays?: number | null) {
    const activeConcerns = overrideConcerns?.length ? overrideConcerns : useApp.getState().concerns;
    if (!activeConcerns.length) return;
    setScheduledRequest(null);
    const activeDeadline = deadlineDays !== undefined ? deadlineDays : useApp.getState().feeDeadline;
    try {
      const plan = await requestApi<Plan>('/journeys/generate', 'POST', {
        concerns: activeConcerns,
        preference: useApp.getState().preference,
        fee_deadline_days: activeDeadline,
        relationships: useApp.getState().relationships,
      });
      useApp.getState().setPlan(plan);
      useApp.getState().setSelected(plan.actions.map((a) => a.id));
      const includeDeadline = Boolean(activeDeadline);
      const previews = await Promise.all(
        plan.actions.map(async (action) => {
          const prev = await requestApi<{ summary: string }>('/privacy/preview', 'POST', {
            department_id: action.id,
            journey_id: plan.id,
            include_deadline: includeDeadline,
          });
          return [action.id, prev.summary] as const;
        }),
      );
      setScheduleDraft({
        plan,
        summaries: Object.fromEntries(previews),
        includeDeadline,
        consent: false,
        submitting: false,
        error: '',
      });
    } catch (cause) {
      toast.error((cause as Error).message);
    }
  }

  async function confirmChatSchedule() {
    if (!scheduleDraft || !scheduleDraft.consent || scheduleDraft.submitting) return;
    setScheduleDraft((d) => (d ? { ...d, submitting: true, error: '' } : d));
    try {
      const deptIds = scheduleDraft.plan.actions.map((a) => a.id);
      const approvals = Object.fromEntries(
        await Promise.all(
          deptIds.map(async (id) => [
            id,
            (
              await requestApi<{ approvalId: string }>('/privacy/approve', 'POST', {
                department_id: id,
                journey_id: scheduleDraft.plan.id,
                include_deadline: scheduleDraft.includeDeadline,
                summary: scheduleDraft.summaries[id],
                consent: true,
              })
            ).approvalId,
          ]),
        ),
      );
      const created = await requestApi<Request>('/requests', 'POST', {
        idempotency_key: crypto.randomUUID(),
        consent: true,
        journey_id: scheduleDraft.plan.id,
        journey_version: scheduleDraft.plan.version,
        summaries: scheduleDraft.summaries,
        approvals,
      });
      useApp.getState().addRequest(created);
      setScheduleDraft(null);
      setScheduledRequest(created);
      s.addMessage({
        role: 'assistant',
        text: `Your support request ${created.id} has been scheduled and added to My Requests. You can track every department update below.`,
      });
      toast.success(`Request ${created.id} scheduled! View it in My Requests.`);
    } catch (cause) {
      setScheduleDraft((d) => (d ? { ...d, submitting: false, error: (cause as Error).message } : d));
    }
  }

  function applyReply(
    reply: string,
    intents: Intent[],
    needsHumanSupport: boolean,
    replies: string[] = [],
    rels: { source_intent: string; target_intent: string; note: string }[] = [],
  ): Intent[] {
    let nextConcerns = useApp.getState().concerns;
    if (needsHumanSupport) {
      setUrgent(true);
      setQuickReplies([]);
    } else {
      if (intents.length) {
        const current = useApp.getState().concerns;
        const optional = intents.length > 1 && intents.includes('mental_wellbeing') && !current.includes('mental_wellbeing');
        if (optional) setOptionalWellbeing(true);
        nextConcerns = [...new Set([...current, ...intents.filter((intent) => !optional || intent !== 'mental_wellbeing')])];
        useApp.getState().setConcerns(nextConcerns);
      }
      if (rels.length) {
        useApp.getState().setRelationships(rels);
      }
      setQuickReplies(replies);
    }
    s.addMessage({ role: 'assistant', text: reply });
    return nextConcerns;
  }

  async function submit(value = text) {
    const message = value.trim();
    if (!message || sending.current || urgent) return;

    if (message === 'Schedule & track request') {
      s.addMessage({ role: 'student', text: message });
      setQuickReplies([]);
      await openChatScheduler();
      return;
    }
    if (message === 'Yes, support for all') {
      if (optionalWellbeing && !s.concerns.includes('mental_wellbeing')) {
        s.toggleConcern('mental_wellbeing');
      }
      s.addMessage({ role: 'student', text: message });
      s.addMessage({
        role: 'assistant',
        text: 'Confirmed — I have included all relevant support areas. You can schedule your request right here or explore the full Support Map.',
      });
      setQuickReplies(['Schedule & track request']);
      return;
    }
    if (message === 'Online support preferred' || message === 'In-person preferred') {
      const pref = message.startsWith('Online') ? 'Online' : 'In person';
      s.setPreference(pref);
      s.addMessage({ role: 'student', text: message });
      s.addMessage({
        role: 'assistant',
        text: `Got it — I've set your support preference to ${pref}. Click "Schedule & track request" or "Find my support" to continue.`,
      });
      setQuickReplies(['Schedule & track request']);
      return;
    }

    sending.current = true;
    setBusy(true);
    setQuickReplies([]);
    s.addMessage({ role: 'student', text: message });
    setText('');

    const local = offlineChat(message);
    let detectedDeadline: number | null = null;
    const deadline = message.match(/(?:deadline|due).{0,25}?\b(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten)\s+days?\b/i);
    if (deadline && /fees?|payment|financial/i.test(message)) {
      const words = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
      const days = Number(deadline[1]) || words.indexOf(deadline[1].toLowerCase()) + 1;
      if (days > 0 && days <= 365) {
        detectedDeadline = days;
        setSuggestedDeadline(days);
      }
    }

    if (local.urgent) {
      setSourceTag('fallback');
      applyReply(local.reply, local.intents, true);
      sending.current = false;
      setBusy(false);
      return;
    }

    const request = new AbortController();
    controller.current = request;
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(18000)]);
    try {
      if (!session.current) {
        const created = await requestApi<{ session_id: string }>('/chat/session', 'POST', undefined, undefined, signal);
        session.current = created.session_id;
      }
      const reply = await requestApi<ChatReply>('/chat/message', 'POST', { session_id: session.current, message }, undefined, signal);
      const intents = reply.detected_intents
        .map((item) => item.intent)
        .filter((intent): intent is Intent => Object.hasOwn(concernLabels, intent));
      if (request.signal.aborted) return;
      setSourceTag(reply.source);
      if (reply.fee_deadline_days) {
        detectedDeadline = reply.fee_deadline_days;
        setSuggestedDeadline(reply.fee_deadline_days);
      }
      let nextConcerns: Intent[];
      if (reply.source === 'fallback' && !reply.immediate_human_support) {
        nextConcerns = applyReply(
          reply.wants_to_schedule ? reply.assistant_message : local.reply,
          [...new Set([...intents, ...local.intents])],
          false,
          reply.quick_replies ?? [],
          reply.relationships ?? [],
        );
      } else {
        nextConcerns = applyReply(
          reply.assistant_message,
          intents,
          reply.immediate_human_support,
          reply.quick_replies ?? [],
          reply.relationships ?? [],
        );
      }
      if (reply.wants_to_schedule && nextConcerns.length > 0 && !reply.immediate_human_support) {
        if (detectedDeadline) s.setFeeDeadline(detectedDeadline);
        await openChatScheduler(nextConcerns, detectedDeadline);
      }
    } catch {
      if (!request.signal.aborted) {
        session.current = null;
        setSourceTag('fallback');
        const nextConcerns = applyReply(local.reply, local.intents, false, local.intents.length ? ['Schedule & track request'] : []);
        if (/\b(?:schedule|book|submit|appointment)\b/i.test(message) && nextConcerns.length > 0) {
          await openChatScheduler(nextConcerns, detectedDeadline);
        }
      }
    } finally {
      if (controller.current === request) {
        controller.current = null;
        sending.current = false;
        setBusy(false);
      }
    }
  }

  useEffect(() => {
    if (searchParams.get('demo') === 'rahul' && !demoTriggered.current && s.messages.length === 1) {
      demoTriggered.current = true;
      setSearchParams({}, { replace: true });
      void submit(RAHUL_PROMPT);
    }
  }, [searchParams]);

  function resetJourney() {
    controller.current?.abort();
    controller.current = null;
    sending.current = false;
    setBusy(false);
    if (session.current) {
      void fetch((import.meta.env.VITE_API_BASE_URL || '/api/v1') + '/chat/session?session_id=' + encodeURIComponent(session.current), {
        method: 'DELETE',
      }).catch(() => {});
    }
    session.current = null;
    setUrgent(false);
    setSuggestedDeadline(null);
    setOptionalWellbeing(false);
    setQuickReplies([]);
    setSourceTag(null);
    setScheduleDraft(null);
    setScheduledRequest(null);
    setText('');
    s.reset();
  }

  return (
    <main className="page supportpage">
      <div className="container">
        <PageTitle
          title="Let's find the right support"
          subtitle="Share only what you're comfortable with—or ask the assistant to schedule & track a request right here."
        />
        <div className="supportgrid">
          <aside className="card side">
            <button className="btn primary" style={{ width: '100%' }} onClick={resetJourney}>
              <Plus size={17} /> New journey
            </button>
            <h4>Journey progress</h4>
            <nav aria-label="Journey progress">
              <button className="sideitem active" aria-current="step" onClick={() => composer.current?.focus()}>
                1 Understand
              </button>
              <button className="sideitem" disabled={!canRecommend} onClick={() => nav('/recommendations')}>
                2 Recommend
              </button>
              <button className="sideitem" disabled={!canReview} onClick={() => nav('/review')}>
                3 Review
              </button>
              <button className="sideitem" disabled={!canReview} onClick={() => nav('/review#submit-request')}>
                4 Submit
              </button>
            </nav>
            <p className="muted journey-hint">
              {urgent
                ? 'Use the human support options to continue.'
                : !s.concerns.length
                  ? 'Describe a concern or add one to unlock recommendations.'
                  : !canReview
                    ? 'Select services in Recommend or quick-schedule in chat.'
                    : 'Review your summaries and give consent before submitting.'}
            </p>
            <hr style={{ borderColor: '#E2E8F0', margin: '16px 0' }} />
            <Link className="sideitem" to="/services">
              Browse services directly
            </Link>
            <Link className="sideitem" to="/requests">
              Track My Requests
            </Link>
            <Link className="sideitem" to="/resources">
              <ShieldCheck size={17} /> Human support
            </Link>
          </aside>

          <section className="card chat">
            <div className="chathead">
              <div>
                <b>CareBridge Assistant</b>
                <div className="muted" style={{ fontSize: 13 }}>
                  Your university support navigator
                </div>
              </div>
              {sourceTag && (
                <span className="tag" title={sourceTag === 'gemini' ? 'Live Gemini structured understanding' : 'Offline resilient fallback'}>
                  {sourceTag === 'gemini' ? 'Gemini AI active' : 'Resilient fallback'}
                </span>
              )}
            </div>
            <div className="notice">
              Write in English, Hindi, or Hinglish. Ask to schedule anytime to create a trackable request in My Requests.
            </div>
            <div className="messages" aria-live="polite">
              {s.messages.map((m, i) => (
                <div key={i} className={`msg ${m.role === 'student' ? 'studentmsg' : ''}`}>
                  <span className="avatar" aria-hidden="true">
                    {m.role === 'assistant' ? (
                      <Bot size={18} />
                    ) : (
                      <span>
                        {s.user
                          ? s.user.name
                              .split(/\s+/)
                              .map((part) => part[0])
                              .join('')
                              .slice(0, 2)
                              .toUpperCase()
                          : 'ST'}
                      </span>
                    )}
                  </span>
                  <div className="bubblemsg">{m.text}</div>
                </div>
              ))}

              {s.messages.length === 1 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="chips">
                    <button className="chip demo-chip" onClick={() => void submit(RAHUL_PROMPT)}>
                      <Sparkles size={14} />{' '}
                      {s.user && s.user.email !== 'rahul.sharma@example.edu' ? 'Try Guided Example' : "Try Rahul's Demo Scenario"}
                    </button>
                    {starters.map((x) => (
                      <button className="chip" key={x} onClick={() => void submit(x)}>
                        {x}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {scheduleDraft && (
                <div className="explain" style={{ background: '#FAFEFA', border: '1.5px solid #86EFAC', padding: 18 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                    <strong style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 15 }}>
                      <CalendarCheck2 size={18} color="#15803D" /> Quick-Schedule &amp; Track Request
                    </strong>
                    <span className="tag">Consent-gated</span>
                  </div>
                  <p className="muted" style={{ fontSize: 13, margin: '0 0 12px' }}>
                    Review the minimum-necessary summary for each matched service before sending to My Requests:
                  </p>

                  {scheduleDraft.plan.actions.map((action) => (
                    <div key={action.id} style={{ marginBottom: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
                        <span>{getDepartmentMeta(action.id)?.name ?? action.title}</span>
                        <span className="muted">Simulated wait: {action.waitDays}d · {action.mode}</span>
                      </div>
                      <textarea
                        className="textarea"
                        style={{ minHeight: 68, fontSize: 13 }}
                        maxLength={400}
                        value={scheduleDraft.summaries[action.id] ?? ''}
                        disabled={scheduleDraft.submitting}
                        onChange={(e) =>
                          setScheduleDraft((d) =>
                            d
                              ? {
                                  ...d,
                                  consent: false,
                                  summaries: { ...d.summaries, [action.id]: e.target.value },
                                }
                              : d,
                          )
                        }
                      />
                    </div>
                  ))}

                  <label className="check" style={{ marginBottom: 12 }}>
                    <input
                      type="checkbox"
                      checked={scheduleDraft.consent}
                      disabled={scheduleDraft.submitting}
                      onChange={(e) => setScheduleDraft((d) => (d ? { ...d, consent: e.target.checked } : d))}
                    />
                    <span>I agree to share these approved summaries with the selected services.</span>
                  </label>

                  {scheduleDraft.error && (
                    <p role="alert" style={{ color: '#B91C1C', fontSize: 13 }}>
                      {scheduleDraft.error}
                    </p>
                  )}

                  <div className="chips">
                    <button
                      type="button"
                      className="btn primary sm"
                      disabled={!scheduleDraft.consent || scheduleDraft.submitting}
                      onClick={() => void confirmChatSchedule()}
                    >
                      <LockKeyhole size={14} /> {scheduleDraft.submitting ? 'Scheduling…' : 'Schedule & Track Request'}
                    </button>
                    <button
                      type="button"
                      className="btn secondary sm"
                      disabled={scheduleDraft.submitting}
                      onClick={() => nav('/recommendations')}
                    >
                      Open Support Map instead
                    </button>
                  </div>
                </div>
              )}

              {scheduledRequest && (
                <div className="explain" style={{ background: '#DCFCE7', borderColor: '#86EFAC', padding: 16 }}>
                  <strong style={{ display: 'flex', alignItems: 'center', gap: 7, color: '#166534' }}>
                    <CheckCircle2 size={18} /> Scheduled in Track Section: {scheduledRequest.id}
                  </strong>
                  <p style={{ margin: '6px 0 12px', fontSize: 13, color: '#14532D' }}>
                    Services: {scheduledRequest.assignments.map((a) => getDepartmentMeta(a.departmentId)?.name ?? a.departmentId).join(', ')}.
                  </p>
                  <div className="chips">
                    <Link className="btn primary sm" to={`/requests/${scheduledRequest.id}`}>
                      Track Live Status
                    </Link>
                    <Link className="btn secondary sm" to="/requests">
                      View All My Requests
                    </Link>
                  </div>
                </div>
              )}

              {!!quickReplies.length && !busy && !urgent && (
                <div className="chips" role="group" aria-label="Suggested replies">
                  {quickReplies.map((q) => (
                    <button className="chip" key={q} onClick={() => void submit(q)}>
                      {q}
                    </button>
                  ))}
                </div>
              )}

              {busy && (
                <div className="typing-dots" role="status" aria-live="polite">
                  <i />
                  <i />
                  <i />
                  <span>CareBridge is understanding your message…</span>
                </div>
              )}
              {urgent && <UrgentPanel />}
            </div>

            <div className="composer">
              <textarea
                ref={composer}
                value={text}
                maxLength={1000}
                aria-label="Tell us what is happening"
                placeholder="Tell us what's on your mind, or say 'Schedule my support request'…"
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void submit();
                  }
                }}
              />
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                <button
                  className="btn primary"
                  aria-label="Send message"
                  onClick={() => void submit()}
                  disabled={!text.trim() || busy || urgent}
                >
                  <Send size={18} />
                </button>
                <span className="muted" style={{ fontSize: 11 }}>
                  {text.length}/1000
                </span>
              </div>
            </div>
          </section>

          <aside className="card intelligence">
            <h3>What we&apos;ve understood</h3>
            <p className="muted" style={{ fontSize: 13, marginTop: 4 }}>
              You are in control. Add or remove anything before routing.
            </p>

            {s.concerns.length ? (
              s.concerns.map((c) => (
                <div className="concern" key={c}>
                  <span>
                    <CheckIcon /> {concernLabels[c]}
                  </span>
                  <button
                    aria-label={`Remove ${concernLabels[c]}`}
                    style={{ border: 0, background: 'none', cursor: 'pointer', color: '#64748B' }}
                    onClick={() => s.toggleConcern(c)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))
            ) : (
              <p className="muted" style={{ fontSize: 13, margin: '12px 0' }}>
                Concerns will appear here as you talk, or add them below.
              </p>
            )}

            {!!s.relationships.length && (
              <div className="explain" style={{ marginTop: 10 }}>
                <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                  <GitBranch size={14} color="#7C3AED" /> Reported concern link
                </strong>
                {s.relationships.map((rel, idx) => (
                  <p key={idx} className="muted" style={{ margin: '4px 0 0', fontSize: 12 }}>
                    {rel.note}
                  </p>
                ))}
              </div>
            )}

            <details style={{ margin: '14px 0' }}>
              <summary className="cardlink" style={{ cursor: 'pointer' }}>
                Add a concern
              </summary>
              <div className="chips" style={{ marginTop: 10 }}>
                {(Object.keys(concernLabels) as Intent[])
                  .filter((x) => !s.concerns.includes(x))
                  .map((c) => (
                    <button className="chip" key={c} onClick={() => s.toggleConcern(c)}>
                      + {concernLabels[c]}
                    </button>
                  ))}
              </div>
            </details>

            {suggestedDeadline !== null && (
              <div className="notice" style={{ borderRadius: 10, marginBottom: 12 }}>
                <label className="check" style={{ fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={s.feeDeadline === suggestedDeadline}
                    onChange={(event) => s.setFeeDeadline(event.target.checked ? suggestedDeadline : null)}
                  />
                  <span>
                    <CalendarClock size={14} style={{ verticalAlign: 'text-bottom', marginRight: 4 }} />
                    Use my reported fee deadline of {suggestedDeadline} days in the plan
                  </span>
                </label>
              </div>
            )}

            {optionalWellbeing && (
              <div
                className="notice"
                style={{ borderRadius: 10, marginBottom: 12, background: '#F5F3FF', color: '#5B21B6', borderColor: '#DDD6FE' }}
              >
                <label className="check" style={{ fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={s.concerns.includes('mental_wellbeing')}
                    onChange={() => s.toggleConcern('mental_wellbeing')}
                  />
                  Would you also like to explore wellbeing support?
                </label>
              </div>
            )}

            <h4 style={{ marginTop: 14, marginBottom: 8, fontSize: 14 }}>Support preference</h4>
            <div className="radio">
              {['No preference', 'Online', 'In person'].map((x) => (
                <label key={x}>
                  <input type="radio" checked={s.preference === x} onChange={() => s.setPreference(x)} /> {x}
                </label>
              ))}
            </div>

            <div className="notice" style={{ marginTop: 16, borderRadius: 10, fontSize: 12 }}>
              Privacy Firewall: your full chat is never sent to departments.
            </div>
            <button
              className="btn primary"
              style={{ width: '100%', marginTop: 14 }}
              disabled={!canRecommend}
              onClick={() => nav('/recommendations')}
            >
              Find my support <ChevronRight size={17} />
            </button>
            {canRecommend && (
              <button
                type="button"
                className="btn secondary"
                style={{ width: '100%', marginTop: 8 }}
                onClick={() => void openChatScheduler()}
              >
                <CalendarCheck2 size={16} /> Quick-schedule in chat
              </button>
            )}
          </aside>
        </div>
      </div>
    </main>
  );
}

function CheckIcon() {
  return <span style={{ color: '#15803D', marginRight: 4 }}>●</span>;
}
