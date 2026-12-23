/**
 * _social-autopilot.jsx: the social autopilot of the product at a glance, above the tabs of Social: on or off, how posts
 * go out, posts a day in force, today and this month against their limits, when the next post is due; why it waits
 * and what clears it; "Run now" with what it did; and the dialog that sets it. The rules are `_social-autopilot.js`.
 *
 *   GET  /marketing/social/autopilot ?product_slug=   → { settings, platform_enabled, limits, plan, usage, accounts, next_post, paused, prices, dry_run, turned_on_by }
 *   PUT  /marketing/social/autopilot                  { product_slug, enabled, mode, posts_per_day, account_ids } → the same
 *   POST /marketing/social/autopilot/run-now          { product_slug } → { result: { created, drawing, paused, message, network, scheduled_at, needs_approval }, autopilot }
 * The server charges nothing for the press itself: a post that is written costs what every post of the autopilot
 * costs (the prices the state answers), said before the press. A `drawing` answer is followed by reads every ten
 * seconds until the post is there or the autopilot says why not, then no more.
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, Modal, Skeleton, StatusBadge, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Checks, Pick } from './_parts.jsx';
import { SOCIAL } from './_social-compose.jsx';
import { networkLabel } from '../../network-marks.js';
import {
  BADGE,
  MODES,
  afterDrawing,
  bodyOf,
  factsOf,
  formOf,
  formProblem,
  heldTo,
  outcomeOf,
  pausedOf,
  perDayOptions,
  priceLine,
  saveProblemOf,
  statusOf,
} from './_social-autopilot.js';
import './social-acct.css';

const DRAWING_POLL_MS = 10_000;
const DRAWING_POLLS = 30;

/** The actions of a notice: each kind becomes a place of the app or something of this page. */
function Actions({ actions = [], onOpenSettings, onOpenPosts, onConnect }) {
  const { go } = useOrkosi();
  const target = {
    plans: () => go('plan'),
    credits: () => go('credits'),
    connections: onConnect,
    blog: () => go('blog'),
    facts: () => go('brand'),
    support: null,
    settings: onOpenSettings,
    posts: onOpenPosts,
  };
  const shown = actions.filter((a) => target[a.kind]);
  if (!shown.length) return null;
  return (
    <span className="cm-actions">
      {shown.map((a) => (
        <button key={a.kind} type="button" className="btn btn-sm" onClick={target[a.kind]} data-autopilot-action={a.kind}>
          {a.label}
        </button>
      ))}
    </span>
  );
}

const Note = ({ tone, title, children, actions, role = 'status', ...rest }) => (
  <div className={`sa-note is-${tone}`} role={role} {...rest}>
    <strong>{title}</strong>
    {children && <p>{children}</p>}
    {actions}
  </div>
);

function AutopilotDialog({ state, onClose, onSaved, onStale }) {
  const { product } = useOrkosi();
  const [form, setForm] = useState(() => formOf(state));
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const [refused, setRefused] = useState(null);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  useEffect(() => setForm((f) => heldTo(f, state)), [state]);
  const included = state.plan?.included !== false;
  const problem = formProblem(form, state);
  const turningOn = form.enabled && !state.settings?.enabled;
  const accounts = state.accounts || [];
  const save = async () => {
    if (
      form.enabled &&
      form.mode === 'publish' &&
      (turningOn || state.settings?.mode !== 'publish') &&
      !(await confirm({
        title: 'Publish without asking you?',
        body: 'Its posts go out by themselves, for everyone to see, and use credits.',
        yes: 'Publish by itself',
      }))
    )
      return;
    setRefused(null);
    try {
      const saved = itemOf(await api.put(`${SOCIAL}/autopilot`, bodyOf(product.slug, form, state)));
      onSaved(saved);
    } catch (err) {
      const known = saveProblemOf(err);
      setRefused(known || { kind: 'other', message: err.message });
      if (known?.limit) setForm((f) => ({ ...f, posts_per_day: String(Math.min(known.limit, Number(f.posts_per_day))) }));
      if (known) onStale();
    }
  };
  return (
    <Modal
      title="Social autopilot"
      hint="The autopilot writes posts from the facts of your product, its articles and its pages, and schedules them on the accounts you choose. Nothing is invented, and you can edit or remove any post before it goes out."
      onClose={onClose}
      onSubmit={() => run(save)}
      yes={turningOn ? 'Turn on autopilot' : 'Save autopilot'}
      busy={busy}
      disabled={Boolean(problem)}
      wide
    >
      {asking}
      <div className="ok-stack">
        {!included && (
          <Note
            tone="info"
            title={
              state.plan?.plan_active === false
                ? 'Your plan has ended.'
                : `The social autopilot is not part of the ${state.plan?.tier_name || 'current'} plan.`
            }
            actions={<Actions actions={[{ kind: 'plans', label: 'See the plans that include it' }]} />}
          />
        )}
        {state.platform_enabled === false && (
          <Note tone="info" title="Switched off for the whole platform right now.">
            Your settings are kept and nothing is posted until it is back.
          </Note>
        )}
        {state.dry_run === true && (
          <Note tone="info" title="Dry run is on">
            This is a test setting. Posts are written, planned and marked as published, but none is sent to a network and publishing is not
            charged.
          </Note>
        )}
        <Toggle
          checked={form.enabled}
          disabled={(!included && !form.enabled) || busy}
          label="Write and schedule social posts for me"
          hint={priceLine(state, fmt)}
          onChange={(on) => set('enabled', on)}
        />
        <fieldset className="ok-field">
          <span className="ok-field-label">How posts go out</span>
          <div className="sa-modes" role="radiogroup" aria-label="How posts go out">
            {MODES.map((m) => (
              <label key={m.value} className={`sa-mode ${form.mode === m.value ? 'is-on' : ''}`}>
                <input
                  type="radio"
                  name="sa-mode"
                  value={m.value}
                  checked={form.mode === m.value}
                  disabled={busy}
                  onChange={() => set('mode', m.value)}
                />
                <span className="sa-words">
                  <span>{m.label}</span>
                  <span className="muted">{m.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="ok-field">
          <span className="ok-field-label">Posts a day</span>
          <Pick
            label="Posts a day"
            value={form.posts_per_day}
            disabled={busy}
            onChange={(v) => set('posts_per_day', v)}
            options={perDayOptions(state)}
          />
          <span className="muted">
            At most {fmt.num(state.limits?.max_posts_per_day || 1)} a day for one product. The autopilot never posts more than this,
            whatever else it finds to say.
          </span>
        </label>
        {accounts.length > 0 && (
          <fieldset className="ok-field">
            <span className="ok-field-label">Posts to</span>
            <Checks
              options={accounts.map((a) => ({
                id: Number(a.id),
                label: `${networkLabel(a.network || a.platform)} ${a.handle ? `@${String(a.handle).replace(/^@/, '')}` : a.name || ''}${a.left_out ? ` (${a.left_out})` : ''}`,
                disabled: busy || Boolean(a.left_out),
              }))}
              value={form.account_ids}
              onChange={(ids) => set('account_ids', ids)}
            />
            {problem && <span className="ok-field-error">{problem}</span>}
          </fieldset>
        )}
        {!accounts.length && <p className="muted">No account of this product is connected yet. Connect one under Accounts.</p>}
        {refused && (
          <Note
            tone={refused.kind === 'plan' ? 'info' : 'warn'}
            title={
              refused.kind === 'ceiling'
                ? 'Too many posts a day'
                : refused.kind === 'accounts'
                  ? 'The accounts changed'
                  : refused.kind === 'plan'
                    ? 'Not part of your plan'
                    : 'It could not be saved'
            }
            role="alert"
            data-refused={refused.kind}
            actions={refused.kind === 'plan' ? <Actions actions={[{ kind: 'plans', label: 'See the plans that include it' }]} /> : null}
          >
            {refused.message}
          </Note>
        )}
      </div>
    </Modal>
  );
}

/** The strip. `onOpenPosts` shows the Posts tab, `onConnect` the Accounts tab. */
export function AutopilotStrip({ onOpenPosts, onConnect }) {
  const { product } = useOrkosi();
  const autopilot = useLoad(() => api.get(`${SOCIAL}/autopilot`, { product_slug: product.slug }).then(itemOf), [product.slug]);
  const [open, setOpen] = useState(false);
  const [ran, setRan] = useState(null); // what the last "Run now" answered
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  useEffect(() => setRan(null), [product.slug]);
  // "Run now" answered `drawing`: the post is written after the answer, so the strip reads again until it is there
  const drawing = Boolean(ran?.drawing);
  const live = useRef({ autopilot, ran });
  live.current = { autopilot, ran };
  useEffect(() => {
    if (!drawing) return undefined;
    const before = live.current.autopilot.data;
    let polls = 0;
    const timer = setInterval(async () => {
      polls += 1;
      const after = await api
        .get(`${SOCIAL}/autopilot`, { product_slug: product.slug })
        .then(itemOf)
        .catch(() => null);
      const { settled, result } = afterDrawing(before, after, live.current.ran);
      if (!settled && polls < DRAWING_POLLS) return;
      clearInterval(timer);
      if (after) live.current.autopilot.setData(after);
      setRan(settled ? result : null);
    }, DRAWING_POLL_MS);
    return () => clearInterval(timer);
  }, [drawing, product.slug]);
  const state = autopilot.data;
  if (autopilot.error)
    return (
      <section className="sa-strip" aria-label="Social autopilot">
        <Note
          tone="warn"
          title="The autopilot could not be read."
          role="alert"
          actions={
            <span className="cm-actions">
              <button type="button" className="btn btn-sm" onClick={() => autopilot.reload()}>
                Try again
              </button>
            </span>
          }
        >
          {autopilot.error.status === 402 ? 'It is not in your plan.' : autopilot.error.message}
        </Note>
      </section>
    );
  if (!state) return <Skeleton card height={72} />;
  const status = statusOf(state, fmt);
  const badge = BADGE[status.key];
  const enabled = status.key === 'on' || status.key === 'paused';
  const outcome = outcomeOf(ran, { dryRun: state.dry_run }, fmt);
  const paused = enabled ? pausedOf(state.paused) : null;
  const facts = factsOf(state, fmt);
  const runNow = async () => {
    const yes = await confirm({
      title: 'Write the next post now?',
      body: `${priceLine(state, fmt)} It counts as one of today's ${fmt.num(state.limits?.posts_per_day || 1)}.`,
      yes: 'Write it',
    });
    if (!yes) return;
    const answer = itemOf(
      await run(() => api.post(`${SOCIAL}/autopilot/run-now`, { product_slug: product.slug }, undefined, { slow: true })),
    );
    if (!answer) return;
    if (answer.autopilot) autopilot.setData(answer.autopilot);
    setRan(answer.result || null);
  };
  const actions = { onOpenSettings: () => setOpen(true), onOpenPosts, onConnect };
  return (
    <section className="sa-strip" aria-label="Social autopilot" data-autopilot={status.key}>
      {asking}
      <div className="sa-strip-head">
        <Icon name="bot" size={18} />
        <div className="sa-words">
          <h2>
            {status.title} <StatusBadge status={badge.status} label={badge.label} />
          </h2>
          <p className="muted">{status.detail}</p>
          <Actions actions={status.actions} {...actions} />
        </div>
        <div className="ok-actions">
          {enabled && (
            <button type="button" className="btn btn-sm" disabled={busy || drawing} onClick={runNow}>
              {busy ? <Icon name="loader-circle" className="spin" /> : <Icon name="play" />} Run now
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>
            <Icon name="cog" /> Autopilot settings
          </button>
        </div>
      </div>
      {facts.length > 0 && (
        <dl className="sa-facts">
          {facts.map((f) => (
            <div key={f.id}>
              <dt>{f.label}</dt>
              <dd data-fact={f.id}>{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {enabled && state.turned_on_by === 'autonomous_mode' && (
        <p className="muted sp-quiet">
          Autonomous mode switched this on and sets its posts a day. Save your own settings here and the autopilot is yours again.
        </p>
      )}
      {state.dry_run === true && (
        <Note tone="info" title="Dry run is on">
          Posts are written, planned and marked as published, but none is sent to a network and publishing is not charged.
        </Note>
      )}
      {paused && outcome?.key !== 'paused' && (
        <Note tone="warn" title={paused.title} data-reason={paused.reason} actions={<Actions actions={paused.actions} {...actions} />}>
          {paused.message}
        </Note>
      )}
      {outcome && (
        <Note
          tone={outcome.tone}
          title={outcome.title}
          data-outcome={outcome.key}
          actions={<Actions actions={outcome.actions} {...actions} />}
        >
          {outcome.detail}
        </Note>
      )}
      {open && (
        <AutopilotDialog
          state={state}
          onClose={() => setOpen(false)}
          onStale={() => autopilot.reload(true)}
          onSaved={(saved) => {
            if (saved?.settings) autopilot.setData(saved);
            else autopilot.reload(true);
            setRan(null);
            setOpen(false);
          }}
        />
      )}
    </section>
  );
}
