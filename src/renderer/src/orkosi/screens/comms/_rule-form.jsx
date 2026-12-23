/**
 * _rule-form.jsx: writing a rule of the inbox: what starts it, what it does step by step, and its limits. A rule that
 * would write to many people at once is refused once with the server's words; saving again says yes to it.
 * Routes (`/marketing/inbox`): POST /automations, PATCH /automations/:id, GET
 * /automations/apps/:provider/actions/:action (what an action of a connected app asks for), GET /threads?kind=comment
 * (the posts somebody commented on).
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Icon, Load, Modal, Toggle, useLoad } from '../../kit.jsx';
import { Checks, Pick, wordsOf } from './_parts.jsx';
import { INBOX, channelName } from './_threads.jsx';
import { COMPARE, MATCH, emptyStep, eventOf, stepWords, triggerWords } from './_rule-words.js';

function AppAction({ step, set, options }) {
  const apps = options.business?.apps || [];
  const app = apps.find((a) => a.provider === step.provider);
  const asks = useLoad(
    () => api.get(`${INBOX}/automations/apps/${seg(step.provider)}/actions/${seg(step.action)}`),
    [step.provider, step.action],
    { skip: !step.provider || !step.action },
  );
  if (!apps.length) return <p className="muted">Connect an app under Connections first.</p>;
  return (
    <>
      <Pick
        label="App"
        value={step.provider}
        onChange={(v) => set({ provider: v, action: '', input: {} })}
        options={[{ id: '', label: 'Pick an app' }, ...apps.map((a) => ({ id: a.provider, label: a.name }))]}
      />
      {app && (
        <Pick
          label="Action"
          value={step.action}
          onChange={(v) => set({ action: v, input: {} })}
          options={[{ id: '', label: 'Pick what it does' }, ...app.actions.map((a) => ({ id: a.name, label: a.label }))]}
        />
      )}
      {step.action && (
        <Load state={asks}>
          {(body) =>
            (itemOf(body)?.inputs || []).map((f) => (
              <Field key={f.name} label={`${f.label || f.name}${f.required ? '' : ' (if you want)'}`} hint={f.hint}>
                <input
                  className="input"
                  required={f.required}
                  value={step.input?.[f.name] || ''}
                  onChange={(e) => set({ input: { ...step.input, [f.name]: e.target.value } })}
                />
              </Field>
            ))
          }
        </Load>
      )}
    </>
  );
}

function Step({ step, n, last, trigger, options, set, move, remove }) {
  const area = (key, label, hint) => (
    <Field label={label} hint={hint}>
      <textarea
        className="textarea input"
        rows={2}
        maxLength={options.limits?.text}
        value={step[key] || ''}
        required={key !== 'text' || step.type !== 'notify'}
        onChange={(e) => set({ [key]: e.target.value })}
      />
    </Field>
  );
  const blank = 'You can write {{first_name|there}} for their first name.';
  return (
    <div className="cm-note ok-stack">
      <div className="row between">
        <strong>
          {n + 1}. {stepWords(step.type, trigger)}
        </strong>
        <span className="cm-actions">
          <button type="button" className="icon-btn" aria-label={`Move step ${n + 1} up`} disabled={n === 0} onClick={() => move(-1)}>
            <Icon name="arrow-up" />
          </button>
          <button type="button" className="icon-btn" aria-label={`Move step ${n + 1} down`} disabled={last} onClick={() => move(1)}>
            <Icon name="arrow-down" />
          </button>
          <button type="button" className="icon-btn" aria-label={`Remove step ${n + 1}`} onClick={remove}>
            <Icon name="trash-2" />
          </button>
        </span>
      </div>
      {(step.type === 'reply' || step.type === 'dm') && area('text', 'Message', blank)}
      {step.type === 'notify' && area('text', 'What to tell you', 'Left empty, you are told what happened.')}
      {(step.type === 'email' || step.type === 'task') && (
        <Field label={step.type === 'email' ? 'Subject' : 'Title of the task'}>
          <input
            className="input"
            required
            value={step[step.type === 'email' ? 'subject' : 'title'] || ''}
            onChange={(e) => set({ [step.type === 'email' ? 'subject' : 'title']: e.target.value })}
          />
        </Field>
      )}
      {step.type === 'email' && area('text', 'Message', blank)}
      {step.type === 'task' && area('text', 'What the task should do')}
      {step.type === 'label' && (
        <Field label="Label">
          <input
            className="input"
            required
            maxLength={options.limits?.label}
            value={step.label || ''}
            onChange={(e) => set({ label: e.target.value })}
          />
        </Field>
      )}
      {step.type === 'wait' && (
        <Field label="Minutes to wait" hint="60 is an hour, 1440 a day.">
          <input
            className="input"
            type="number"
            min={1}
            max={options.limits?.waitMinutes}
            value={step.minutes || ''}
            onChange={(e) => set({ minutes: Number(e.target.value) })}
          />
        </Field>
      )}
      {step.type === 'app_action' && <AppAction step={step} set={set} options={options} />}
    </div>
  );
}

function Trigger({ config, set, trigger, options, channels }) {
  const { product } = useOrkosi();
  const posts = useLoad(() => api.get(`${INBOX}/threads`, { product_slug: product.slug, kind: 'comment', limit: 50 }), [product.slug], {
    skip: trigger !== 'comment_keyword',
  });
  const event = eventOf(options, trigger);
  const caps = (id) => (options.channels || []).find((c) => c.id === id)?.capabilities || {};
  const wants = { comment_keyword: 'comments', review_received: 'reviews', dm_keyword: 'dm', dm_first_message: 'dm' }[trigger];
  const accounts = (channels?.accounts || []).filter((a) => wants && caps(a.platform)[wants]);
  if (event) {
    const fields = (event.fields || []).filter((f) => f.condition);
    const c = config.condition || {};
    const field = fields.find((f) => f.name === c.field);
    const ways = options.business.operators?.[field?.type] || [];
    return (
      <>
        <p className="muted">
          {event.description} {event.timing}
        </p>
        {fields.length > 0 && (
          <Field label="Only when">
            <span className="cm-filters">
              <Pick
                label="Only when"
                value={c.field}
                onChange={(v) =>
                  set({
                    condition: v
                      ? { field: v, op: options.business.operators[fields.find((f) => f.name === v).type]?.[0], value: '' }
                      : undefined,
                  })
                }
                options={[{ id: '', label: 'Every time' }, ...fields.map((f) => ({ id: f.name, label: f.label }))]}
              />
              {field && (
                <Pick
                  label="How"
                  value={c.op}
                  onChange={(op) => set({ condition: { ...c, op } })}
                  options={ways.map((w) => ({ id: w, label: COMPARE[w] || w }))}
                />
              )}
              {field && !(options.business.valueless_operators || []).includes(c.op) && (
                <input
                  className="input cm-label"
                  aria-label="Value"
                  required
                  value={c.value || ''}
                  onChange={(e) => set({ condition: { ...c, value: e.target.value } })}
                />
              )}
            </span>
          </Field>
        )}
      </>
    );
  }
  return (
    <>
      {(trigger === 'comment_keyword' || trigger === 'dm_keyword') && (
        <>
          <Field label={trigger === 'comment_keyword' ? 'The comment' : 'The message'}>
            <Pick
              label="Match"
              value={config.match}
              onChange={(match) => set({ match })}
              options={(options.match_modes || []).map((m) => ({ id: m, label: MATCH[m] || m }))}
            />
          </Field>
          {config.match !== 'any' && (
            <Field label="Words" hint="Separated by commas.">
              <input className="input" required value={config.keywords_text} onChange={(e) => set({ keywords_text: e.target.value })} />
            </Field>
          )}
        </>
      )}
      {trigger === 'review_received' && (
        <div className="ok-form-row">
          {[
            ['min_rating', 'At least'],
            ['max_rating', 'At most'],
          ].map(([key, label]) => (
            <Field key={key} label={label}>
              <Pick
                label={label}
                value={String(config[key] || '')}
                onChange={(v) => set({ [key]: v ? Number(v) : undefined })}
                options={[
                  { id: '', label: 'Any rating' },
                  ...[1, 2, 3, 4, 5].map((n) => ({ id: String(n), label: `${n} star${n > 1 ? 's' : ''}` })),
                ]}
              />
            </Field>
          ))}
        </div>
      )}
      {accounts.length > 1 && (
        <Field label="On these accounts" hint="None ticked is all of them.">
          <Checks
            options={accounts.map((a) => ({ id: Number(a.id), label: `${channelName(a.platform)}: ${a.display_name || a.handle}` }))}
            value={config.account_ids || []}
            onChange={(account_ids) => set({ account_ids })}
          />
        </Field>
      )}
      {trigger === 'comment_keyword' && listOf(posts.data).length > 0 && (
        <Field label="Under these posts" hint="None ticked is any post. A post shows up here once someone has commented on it.">
          <Checks
            options={listOf(posts.data).map((t) => ({
              id: String(t.external_id),
              label: String(t.context?.excerpt || t.title || 'A post').slice(0, 60),
            }))}
            value={config.post_external_ids || []}
            onChange={(post_external_ids) => set({ post_external_ids })}
          />
        </Field>
      )}
    </>
  );
}

const clean = (config) => {
  const { keywords_text: said, ...rest } = config;
  const out = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)));
  if (out.match) out.keywords = out.match === 'any' ? [] : wordsOf(said);
  if (out.condition && !out.condition.field) delete out.condition;
  return out;
};

export function RuleForm({ rule, options, channels, onClose, onDone }) {
  const { product } = useOrkosi();
  const [name, setName] = useState(rule.name || '');
  const [trigger, setTrigger] = useState(rule.trigger_type || 'comment_keyword');
  const [config, setConfig] = useState(() => ({
    match: 'word',
    ...rule.trigger_config,
    keywords_text: (rule.trigger_config?.keywords || []).join(', '),
  }));
  const [steps, setSteps] = useState(rule.steps || [emptyStep('reply')]);
  const [limits, setLimits] = useState({
    once_per_contact: true,
    stop_on_reply: true,
    max_per_hour: options.limits?.defaultPerHour,
    ...rule.limits,
  });
  const [error, setError] = useState('');
  const [wide, setWide] = useState(false);
  const [busy, setBusy] = useState(false);
  const event = eventOf(options, trigger);
  const allowed = (options.steps_for?.[trigger] || []).filter((t) => t !== 'email' || options.business?.email_reply_enabled);
  const setStep = (n, more) => setSteps(steps.map((s, i) => (i === n ? { ...s, ...more } : s)));
  const save = async () => {
    if (steps.at(-1)?.type === 'wait') return setError('A rule cannot end with a wait.');
    setBusy(true);
    setError('');
    const body = {
      name: name.trim(),
      trigger_config: clean(
        event
          ? { condition: config.condition, plain_filter: config.plain_filter }
          : { ...config, match: /keyword/.test(trigger) ? config.match : undefined },
      ),
      steps: steps.map((s) => (s.type === 'notify' && !s.text?.trim() ? { type: 'notify' } : s)),
      limits: event ? { ...limits, once_per_contact: false, stop_on_reply: false } : limits,
      ...(wide ? { site_wide_ok: true } : {}),
    };
    try {
      await (rule.id
        ? api.patch(`${INBOX}/automations/${rule.id}`, body)
        : api.post(`${INBOX}/automations`, { ...body, trigger_type: trigger, enabled: Boolean(rule.enabled), product_slug: product.slug }));
      onDone();
      onClose();
    } catch (err) {
      setError(err.message);
      if (err.code === 'SITE_WIDE_STEP') setWide(true);
    } finally {
      setBusy(false);
    }
    return undefined;
  };
  return (
    <Modal
      wide
      title={rule.id ? 'Change the rule' : 'New rule'}
      yes={wide ? 'I have read it, save' : 'Save rule'}
      busy={busy}
      disabled={!name.trim() || !steps.length}
      onClose={onClose}
      onSubmit={save}
    >
      <Field label="Name">
        <input className="input" required maxLength={options.limits?.name} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="When">
        <Pick
          label="When"
          value={trigger}
          disabled={Boolean(rule.id)}
          onChange={(t) => {
            setTrigger(t);
            setConfig({ match: 'word', keywords_text: '' });
            setSteps([emptyStep(options.steps_for[t][0])]);
          }}
          options={(options.triggers || []).map((t) => ({ id: t, label: triggerWords(options, t) }))}
        />
      </Field>
      <Trigger
        key={trigger}
        config={config}
        set={(more) => setConfig({ ...config, ...more })}
        trigger={trigger}
        options={options}
        channels={channels}
      />
      {(options.plain_filter?.enabled || config.plain_filter) && (
        <Field
          label="Only when this is true (in your own words)"
          hint="AI reads it each time, for a small part of a credit. Leave it empty to run every time."
        >
          <input
            className="input"
            maxLength={options.plain_filter?.max_chars}
            value={config.plain_filter || ''}
            onChange={(e) => setConfig({ ...config, plain_filter: e.target.value })}
          />
        </Field>
      )}
      <span className="ok-field-label">Then</span>
      {steps.map((s, n) => (
        <Step
          key={n}
          step={s}
          n={n}
          last={n === steps.length - 1}
          trigger={trigger}
          options={options}
          set={(more) => setStep(n, more)}
          move={(by) => {
            const next = [...steps];
            [next[n], next[n + by]] = [next[n + by], next[n]];
            setSteps(next);
          }}
          remove={() => setSteps(steps.filter((_, i) => i !== n))}
        />
      ))}
      {steps.length < (options.limits?.steps || 10) && (
        <Pick
          label="Add a step"
          value=""
          onChange={(t) => t && setSteps([...steps, emptyStep(t)])}
          options={[{ id: '', label: 'Add a step' }, ...allowed.map((t) => ({ id: t, label: stepWords(t, trigger) }))]}
        />
      )}
      {!event && (
        <>
          <Toggle
            checked={limits.once_per_contact}
            label="Only once for each person"
            onChange={(v) => setLimits({ ...limits, once_per_contact: v })}
          />
          <Toggle
            checked={limits.stop_on_reply}
            label="Stop when they answer"
            onChange={(v) => setLimits({ ...limits, stop_on_reply: v })}
          />
        </>
      )}
      <Field label="At most, each hour">
        <input
          className="input"
          type="number"
          min={1}
          max={options.limits?.maxPerHour}
          value={limits.max_per_hour || ''}
          onChange={(e) => setLimits({ ...limits, max_per_hour: Number(e.target.value) })}
        />
      </Field>
      {error && (
        <p className={`cm-note ${wide ? 'is-warn' : 'is-bad'}`} role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
