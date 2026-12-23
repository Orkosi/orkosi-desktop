/**
 * _rules-form.jsx — build or change one ad rule (POST /ads/rules, PATCH /ads/rules/:id).
 *
 * The form reads top to bottom like the rule itself: what it watches, when it acts, what it does. Under it the
 * server's own sentence of the rule is shown as the person types (POST /ads/rules/preview, after a short pause), so
 * what is saved is what was read; the same call says why a rule could never act. Saving never switches a rule on.
 * Opened from a ready-made rule (`tactic`) the same form starts filled in with the numbers worked out from the
 * workspace's own results, says where they come from, and leaves every one of them to change.
 */
import { useEffect, useMemo, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Field, Modal, Skeleton, Toggle, useAct } from '../../kit.jsx';
import { Amount, networkWords } from './_parts.jsx';
import {
  ACTION_LABELS,
  BUDGET_ACTIONS,
  COMPARATOR_LABELS,
  COOLDOWN_CHOICES,
  DEFAULT_LIMITS,
  METRIC_LABELS,
  METRIC_UNITS,
  WINDOW_LABELS,
  actionsFor,
  emptyForm,
  formFromRule,
  hoursAsSpan,
  sharedCurrency,
  toBody,
} from './_rules-model.js';

const PREVIEW_DELAY_MS = 400;

/** The server's sentence of the rule as it is typed, or why the rule cannot be saved. */
function useRuleSentence(body) {
  const key = body ? JSON.stringify(body) : '';
  const [state, setState] = useState({ text: '', error: null, loading: false });
  useEffect(() => {
    if (!key) {
      setState({ text: '', error: null, loading: false });
      return undefined;
    }
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    const timer = setTimeout(async () => {
      try {
        const out = itemOf(await api.post('/marketing/ads/rules/preview', JSON.parse(key)));
        if (live) setState({ text: out?.summary || '', error: null, loading: false });
      } catch (err) {
        if (live) setState({ text: '', error: err, loading: false });
      }
    }, PREVIEW_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key]);
  return state;
}

function Pick({ label, value, onChange, choices, hint }) {
  return (
    <Field label={label} hint={hint}>
      <select className="input select" value={value} onChange={(e) => onChange(e.target.value)}>
        {choices.map(([v, words]) => (
          <option key={v} value={v}>
            {words}
          </option>
        ))}
      </select>
    </Field>
  );
}

function Typed({ label, value, onChange, error, hint, placeholder, mode = 'decimal' }) {
  return (
    <Field label={label} error={error} hint={hint}>
      <input className="input" inputMode={mode} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

export default function RuleForm({ rule = null, tactic = null, campaigns: listed = [], options = null, onClose, onSaved }) {
  // (a rule may watch a campaign of another product, which is kept as a choice)
  const campaigns =
    rule?.campaign_id && !listed.some((c) => String(c.id) === String(rule.campaign_id))
      ? [{ id: rule.campaign_id, name: rule.campaign_name || `Campaign ${rule.campaign_id}`, provider: rule.campaign_network, currency: rule.currency }, ...listed] // prettier-ignore
      : listed;
  const limits = useMemo(() => ({ ...DEFAULT_LIMITS, ...(options?.limits || {}) }), [options]);
  const [form, setForm] = useState(() =>
    rule ? formFromRule(rule) : tactic?.rule ? formFromRule(tactic.rule) : emptyForm({ cooldownHours: limits.default_cooldown_hours }),
  );
  const [showErrors, setShowErrors] = useState(false);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const { run, busy } = useAct();

  const one = form.scope_type === 'campaign';
  const campaign = campaigns.find((c) => String(c.id) === form.campaign_id) || null;
  const watched = one ? (campaign ? campaign.provider || 'meta' : null) : form.network;
  const allowed = actionsFor(options, watched);
  const notifyOnly = allowed.length === 1 && allowed[0] === 'notify';
  const allowedKey = allowed.join(',');
  useEffect(() => {
    if (!allowedKey.split(',').includes(form.action)) setForm((f) => ({ ...f, action: 'notify' }));
  }, [allowedKey, form.action]);

  const { body, errors } = useMemo(() => toBody(form, limits), [form, limits]);
  const sentence = useRuleSentence(body);
  const shown = showErrors ? errors : {};
  const refused = sentence.error && sentence.error.status >= 400 && sentence.error.status < 500;

  const unit = METRIC_UNITS[form.metric];
  // (money is in the watched campaign's currency; for every campaign, the one they share, else each its own)
  const currency = one ? campaign?.currency || sharedCurrency(campaigns) : sharedCurrency(campaigns);
  const moneyNote = currency ? `in ${currency}` : "in each campaign's own currency";
  const lineLabel =
    unit === 'money' ? `Amount (${moneyNote})` : unit === 'percent' ? 'Percent' : unit === 'ratio' ? 'Times the spend' : 'Number';
  const actionNote = notifyOnly
    ? `Orkosi can read the numbers of ${networkWords(watched)} campaigns but cannot pause them or change their budgets, so a rule there can only tell you.`
    : form.action === 'resume'
      ? `Only a campaign that a rule paused, never one you paused yourself. It rests at least ${hoursAsSpan(limits.min_rest_hours)} first, is restarted at most once every ${hoursAsSpan(limits.restart_spacing_hours)}, and never on the Orkosi ad account.`
      : undefined;
  const changesBudget = BUDGET_ACTIONS.includes(form.action);
  const cooldowns = COOLDOWN_CHOICES.some((c) => String(c.hours) === form.cooldown_hours)
    ? COOLDOWN_CHOICES
    : [...COOLDOWN_CHOICES, { hours: Number(form.cooldown_hours), label: `Every ${form.cooldown_hours} hours` }];
  const networks = [['all', 'Every network'], ...(options?.networks || [{ id: 'meta', label: 'Meta' }]).map((n) => [n.id, n.label])];

  const save = async () => {
    setShowErrors(true);
    if (!body || refused) return;
    const send = () => (rule ? api.patch(`/marketing/ads/rules/${rule.id}`, body) : api.post('/marketing/ads/rules', body));
    const out = await run(send, null);
    if (!out) return;
    const saved = itemOf(out) || out;
    const needs = rule ? saved?.needs_confirmation === true : true;
    onSaved(saved, needs);
  };

  return (
    <Modal
      title={rule ? 'Change rule' : tactic ? `New rule: ${tactic.title}` : 'New rule'}
      hint={`Orkosi checks a rule every ${limits.check_every_minutes} minutes against the numbers of your campaigns. A rule is saved switched off: you read it once more, then switch it on.`}
      onClose={onClose}
      onSubmit={save}
      yes={rule ? 'Save changes' : 'Save and review'}
      busy={busy}
      wide
    >
      <div className="ok-stack">
        {rule?.enabled && (
          <p className="ad-banner">This rule is on. Changing anything but its name switches it off until you confirm it again.</p>
        )}
        {!rule && tactic?.basis && (
          <p className="adb-sentence">{tactic.basis} The form below is filled in from that. Change any number before you save.</p>
        )}
        <Field label="Name" error={shown.name}>
          <input
            className="input"
            autoFocus
            value={form.name}
            onChange={(e) => set('name')(e.target.value)}
            placeholder="Stop expensive campaigns"
            maxLength={120}
          />
        </Field>

        <h4 className="adb-section">What it watches</h4>
        <div className="ok-form-row">
          <Pick
            label="Campaigns"
            value={form.scope_type}
            onChange={set('scope_type')}
            choices={[
              ['all', 'All campaigns of this workspace'],
              ['campaign', 'One campaign'],
            ]}
          />
          {one ? (
            <Pick
              label="Campaign"
              value={form.campaign_id}
              onChange={set('campaign_id')}
              hint={
                shown.campaign_id || (campaign && !campaign.external_id ? 'The rule starts once this campaign is published.' : undefined)
              }
              choices={[['', campaigns.length ? 'Choose a campaign' : 'No campaign yet'], ...campaigns.map((c) => [String(c.id), `${c.name} (${networkWords(c.provider || 'meta')})`])]} // prettier-ignore
            />
          ) : (
            <Pick label="Network" value={form.network} onChange={set('network')} choices={networks} />
          )}
        </div>
        {!one && (
          <Toggle
            checked={form.results_only}
            onChange={set('results_only')}
            label="Only campaigns meant to get results"
            hint="Leaves alone campaigns built for traffic or awareness, which are not expected to bring sales or leads."
          />
        )}

        <h4 className="adb-section">When it acts</h4>
        <div className="ok-form-row">
          <Pick
            label="Number to watch"
            value={form.metric}
            onChange={(v) => setForm((f) => ({ ...f, metric: v, threshold: '' }))}
            choices={(options?.metrics?.map((m) => m.id) || Object.keys(METRIC_LABELS)).map((id) => [id, METRIC_LABELS[id] || id])}
          />
          <Pick label="Counted over" value={form.time_window} onChange={set('time_window')} choices={Object.entries(WINDOW_LABELS)} />
        </div>
        <div className="ok-form-row">
          <Pick label="Acts when it" value={form.comparator} onChange={set('comparator')} choices={Object.entries(COMPARATOR_LABELS)} />
          {unit === 'money' ? (
            <Field label={lineLabel} error={shown.threshold}>
              <Amount value={form.threshold} currency={currency || ''} label={lineLabel} placeholder="12.00" onChange={set('threshold')} />
            </Field>
          ) : (
            <Typed
              label={lineLabel}
              value={form.threshold}
              onChange={set('threshold')}
              error={shown.threshold}
              hint={unit === 'ratio' ? '2 means the purchases were worth twice what the ads cost.' : undefined}
              placeholder={unit === 'percent' ? '1.5' : unit === 'ratio' ? '2.5' : '1000'}
            />
          )}
        </div>
        <div className="ok-form-row">
          <Field
            label="Only after this much was spent (optional)"
            error={shown.min_spend}
            hint="Keeps the rule from acting on a campaign that has barely started."
          >
            <Amount
              value={form.min_spend}
              currency={currency || ''}
              label="Only after this much was spent (optional)"
              placeholder="20.00"
              onChange={set('min_spend')}
            />
          </Field>
          <Typed
            label="Only after this many impressions (optional)"
            value={form.min_impressions}
            onChange={set('min_impressions')}
            error={shown.min_impressions}
            placeholder="1000"
            mode="numeric"
          />
        </div>

        <h4 className="adb-section">What it does</h4>
        <div className="ok-form-row">
          <Pick
            label="Action"
            value={form.action}
            onChange={set('action')}
            choices={allowed.map((a) => [a, ACTION_LABELS[a]])}
            hint={actionNote}
          />
          <Pick
            label="At most, for each campaign"
            value={form.cooldown_hours}
            onChange={set('cooldown_hours')}
            choices={cooldowns.map((c) => [String(c.hours), c.label])}
          />
        </div>
        {(changesBudget || form.action === 'raise_budget' || form.action === 'lower_budget') && (
          <div className="ok-form-row">
            {changesBudget && (
              <Typed
                label="By how many percent"
                value={form.change_pct}
                onChange={set('change_pct')}
                error={shown.change_pct}
                hint={
                  form.action === 'raise_budget'
                    ? `At most ${limits.max_raise_pct} percent at a time, and one raise a day for each campaign.`
                    : undefined
                }
                mode="numeric"
              />
            )}
            {form.action === 'raise_budget' && (
              <Field
                label={`Never above this daily budget (${moneyNote})`}
                error={shown.max_daily_budget}
                hint="Required. The rule stops raising when the daily budget reaches it."
              >
                <Amount
                  value={form.max_daily_budget}
                  currency={currency || ''}
                  label={`Never above this daily budget (${moneyNote})`}
                  placeholder="50.00"
                  onChange={set('max_daily_budget')}
                />
              </Field>
            )}
            {form.action === 'lower_budget' && (
              <Field label={`Never below this daily budget (${moneyNote}, optional)`} error={shown.min_daily_budget}>
                <Amount
                  value={form.min_daily_budget}
                  currency={currency || ''}
                  label={`Never below this daily budget (${moneyNote}, optional)`}
                  placeholder="5.00"
                  onChange={set('min_daily_budget')}
                />
              </Field>
            )}
          </div>
        )}

        <h4 className="adb-section">In plain words</h4>
        <div className={`adb-sentence ${sentence.error ? 'is-bad' : ''}`} aria-live="polite">
          {sentence.error ? (
            <span>{sentence.error.message || 'The sentence could not be read.'}</span>
          ) : sentence.text ? (
            <span>{sentence.text}</span>
          ) : sentence.loading ? (
            <Skeleton lines={1} />
          ) : (
            <span className="muted">Fill in the rule and its sentence shows here.</span>
          )}
        </div>
      </div>
    </Modal>
  );
}
