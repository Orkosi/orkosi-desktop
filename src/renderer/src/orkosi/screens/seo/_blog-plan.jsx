/**
 * _blog-plan.jsx — the Autopilot: Orkosi chooses a topic from the SEO data, writes the article and schedules it,
 * at a pace, until a limit. It spends credits without a click, so the price of an article and the most a month can
 * come to stand right above the button, and turning it on asks first.
 *
 *   GET|PUT /api/marketing/blog/autopilot   its settings, the plan, this month's use, the price, the cadence floor
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Failed, Field, Icon, Panel, Skeleton, StatusBadge, Toggle, useAct, useConfirm, useLoad } from '../../kit.jsx';
import {
  AUTOPILOT_BADGE,
  UNLIMITED,
  articleCents,
  articlePriceLine,
  bodyOf,
  costLine,
  formOf,
  hourOptions,
  monthlyMost,
  ownLimitProblem,
  paceOptions,
  statusOf,
  toggled,
} from './_blog-autopilot.js';
import { useCreditWords } from './_blog-credits.js';

const longDay = (at) => {
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
};

function Ticks({ legend, hint, options, value, onChange, disabled, counts = {}, problem }) {
  return (
    <fieldset className="se-fields">
      <legend>{legend}</legend>
      {hint && <p className="muted bl-generate-note">{hint}</p>}
      {(options || []).map((o) => (
        <label key={o.id} className="se-inline">
          <input
            type="checkbox"
            checked={value.includes(o.id)}
            disabled={disabled}
            onChange={(e) => onChange(toggled(value, o.id, e.target.checked))}
          />
          <span>
            {o.label}
            {counts[o.id] !== undefined && <span className="muted"> · {counts[o.id]}</span>}
          </span>
        </label>
      ))}
      {problem && <p className="ok-field-error">{problem}</p>}
    </fieldset>
  );
}

function AutopilotForm({ state, onSaved }) {
  const { product, go } = useOrkosi();
  const credits = useCreditWords();
  const [form, setForm] = useState(() => formOf(state));
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const planLimit = state.plan?.monthly_limit ?? UNLIMITED;
  const included = state.plan?.included !== false;
  const limitProblem = ownLimitProblem(form.monthly_limit, planLimit);
  const noSource = form.topic_sources.length === 0;
  const noType = form.article_types.length === 0;
  const most = monthlyMost({
    intervalDays: form.interval_days,
    planLimit,
    ownLimit: limitProblem ? null : form.monthly_limit,
    priceCents: articleCents(state), // the article's whole price (the draft and its writing), never the draft alone
  });
  const turningOn = form.enabled && !state.settings?.enabled;
  const status = statusOf(state, { say: credits.say, day: longDay });
  const badge = AUTOPILOT_BADGE[status.key];
  const topics = state.topics || {};
  const counts = {
    ...(topics.keywords !== undefined ? { keywords: `${topics.keywords} followed` } : {}),
    ...(topics.questions !== undefined ? { questions: `${topics.questions} watched`, prompts: `${topics.questions} watched` } : {}),
    ...(topics.competitors !== undefined ? { competitors: `${topics.competitors} saved` } : {}),
  };
  const cost = form.enabled
    ? costLine(most, credits.say, { exact: Boolean(state.all_in) })
    : 'Autopilot is off: nothing is written and nothing is charged.';

  const save = async () => {
    if (turningOn) {
      const yes = await confirm({
        title: 'Turn autopilot on?',
        body: `Orkosi writes and schedules articles on its own, without asking each time. ${cost} ${articlePriceLine(state, credits.say)}`,
        yes: 'Turn it on',
      });
      if (!yes) return;
    }
    const out = await run(
      () => api.put('/marketing/blog/autopilot', bodyOf(product.slug, form)),
      turningOn ? 'Autopilot is on.' : 'Saved.',
    );
    if (out) onSaved(itemOf(out));
  };

  return (
    <form
      className="ok-stack"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {asking}
      <Panel title={status.title} hint={status.detail} actions={<StatusBadge status={badge.status} label={badge.label} />}>
        {state.paused?.message && (
          <p className="se-banner is-bad">
            <Icon name="circle-alert" /> {state.paused.message}
          </p>
        )}
        {!included && (
          <p className="se-note" role="status">
            {state.plan?.plan_active === false
              ? 'Your plan has ended: pick a plan that includes Autopilot.'
              : `Autopilot is not part of the ${state.plan?.tier_name || 'current'} plan.`}{' '}
            <button type="button" className="btn btn-sm" onClick={() => go('billing')}>
              See the plans
            </button>
          </p>
        )}
        <Toggle
          checked={form.enabled}
          disabled={!included || busy}
          label="Write and schedule articles for me"
          hint={articlePriceLine(state, credits.say)}
          onChange={(on) => set('enabled', on)}
        />
      </Panel>
      <Panel title="The pace and the topics">
        <div className="ok-form-row">
          <Field label="How often">
            <select
              className="input select"
              value={form.interval_days}
              disabled={busy}
              onChange={(e) => set('interval_days', e.target.value)}
            >
              {paceOptions(form.interval_days, state.cadence?.min_days).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Published at" hint="In your own time.">
            <select
              className="input select"
              value={form.publish_hour_utc}
              disabled={busy}
              onChange={(e) => set('publish_hour_utc', e.target.value)}
            >
              {hourOptions().map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {state.cadence?.message && <p className="muted bl-generate-note">{state.cadence.message}</p>}
        <Field
          label="My own monthly limit"
          error={limitProblem}
          hint={
            planLimit === UNLIMITED
              ? 'Optional. Left empty, the pace alone decides.'
              : `Optional. Your plan allows ${planLimit} articles a month; set a lower number to spend less.`
          }
        >
          <input
            className="input"
            inputMode="numeric"
            value={form.monthly_limit}
            placeholder={planLimit === UNLIMITED ? 'No limit' : String(planLimit)}
            disabled={busy}
            onChange={(e) => set('monthly_limit', e.target.value)}
          />
        </Field>
        <Ticks
          legend="What it writes about"
          hint={
            topics.remaining !== undefined
              ? `${topics.remaining} article${topics.remaining === 1 ? '' : 's'} left to write from what you follow today.`
              : undefined
          }
          options={state.options?.sources}
          value={form.topic_sources}
          onChange={(v) => set('topic_sources', v)}
          counts={counts}
          disabled={busy}
          problem={noSource ? 'Tick at least one source of topics.' : null}
        />
        {topics.has_site === false && (
          <p className="se-note" role="status">
            Autopilot has nothing to write about yet. Add this product's site on the SEO page and follow a few keywords.
          </p>
        )}
        <Ticks
          legend="Kinds of article"
          options={state.options?.types}
          value={form.article_types}
          onChange={(v) => set('article_types', v)}
          disabled={busy}
          problem={noType ? 'Tick at least one kind of article.' : null}
        />
        <Field
          label="Tone"
          hint="Optional. Left empty, it writes in the tone of How they are written. For example: friendly and practical, no jargon."
        >
          <input className="input" value={form.tone} maxLength={200} disabled={busy} onChange={(e) => set('tone', e.target.value)} />
        </Field>
        <p className="bl-cost" role="status">
          <Icon name="coins" /> {cost}
        </p>
        <div>
          <button type="submit" className="btn btn-primary" disabled={busy || Boolean(limitProblem) || noSource || noType || !included}>
            {turningOn ? 'Turn on autopilot' : 'Save autopilot'}
          </button>
        </div>
      </Panel>
    </form>
  );
}

export function AutopilotTab() {
  const { product } = useOrkosi();
  const read = useLoad(() => api.get('/marketing/blog/autopilot', { product_slug: product.slug }), [product.slug]);
  if (read.error) return <Failed error={read.error} onRetry={read.reload} />;
  const state = read.data === undefined ? null : itemOf(read.data);
  if (!state) return <Skeleton card height={260} />;
  return <AutopilotForm key={state.settings?.updated_at || 'form'} state={state} onSaved={() => read.reload(true)} />;
}
