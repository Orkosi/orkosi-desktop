/**
 * _rules.jsx — the rules that watch the campaigns and act on their own (pause, raise or lower a budget, tell). A
 * rule is kept switched off; switching it on says the whole rule in a sentence, and that sentence is what is agreed.
 *
 *   GET    /api/marketing/ads/rules | rules/options | rules/tactics?product   (tactics: ready-made rules, from the numbers)
 *   POST   /api/marketing/ads/rules                  DELETE /api/marketing/ads/rules/:id
 *   POST   /api/marketing/ads/rules/:id/enable       `{ confirm_summary }`, word for word; POST …/disable
 *   POST   /api/marketing/ads/rules/:id/dry-run      what it would do now; changes nothing
 *   GET    /api/marketing/ads/rules/:id/runs         what it did
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Field, Icon, Load, Modal, Panel, Rows, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Amount, RowButton, toCents } from './_parts.jsx';

const ACTIONS = {
  pause: 'Pause the campaign',
  raise_budget: 'Raise the daily budget',
  lower_budget: 'Lower the daily budget',
  notify: 'Tell me',
  resume: 'Resume the campaign',
};
const EMPTY = {
  name: '',
  campaign: '',
  metric: 'cpa',
  comparator: 'gt',
  threshold: '',
  window: 'last_7d',
  spend: '',
  action: 'pause',
  pct: '10',
  max: '',
};

function NewRule({ options, campaigns, onClose, onMade }) {
  const [form, setForm] = useState(EMPTY);
  const { run, busy } = useAct();
  const put = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const unit = (options.metrics || []).find((m) => m.id === form.metric)?.unit;
  const budget = form.action === 'raise_budget' || form.action === 'lower_budget';
  // (an amount of money is kept in cents, everything else as it is typed)
  const threshold = unit === 'money' ? toCents(form.threshold) : form.threshold === '' ? null : Number(form.threshold);
  const ready = form.name.trim() && threshold !== null && threshold >= 0 && (form.action !== 'raise_budget' || toCents(form.max) > 0);
  const make = async () => {
    const body = {
      name: form.name.trim(),
      scope_type: form.campaign ? 'campaign' : 'all',
      campaign_id: form.campaign ? Number(form.campaign) : null,
      metric: form.metric,
      comparator: form.comparator,
      threshold,
      time_window: form.window,
      min_spend_cents: toCents(form.spend),
      action: form.action,
      change_pct: budget ? Number(form.pct) : null,
      max_daily_budget_cents: form.action === 'raise_budget' ? toCents(form.max) : null,
    };
    if (!(await run(() => api.post('/marketing/ads/rules', body), 'The rule is kept, switched off. Read it, then switch it on.'))) return;
    onMade();
    onClose();
  };
  const pick = (key, label, list) => (
    <Field label={label}>
      <select className="input select" value={form[key]} onChange={put(key)}>
        {list.map(([id, words]) => (
          <option key={id} value={id}>
            {words}
          </option>
        ))}
      </select>
    </Field>
  );
  const named = (list) => (list || []).map((o) => [o.id, fmt.words(o.label)]);
  return (
    <Modal
      title="New rule"
      hint="It stays off until you switch it on."
      onClose={onClose}
      onSubmit={make}
      yes="Keep it"
      busy={busy}
      disabled={!ready}
      wide
    >
      <div className="ok-form-row">
        <Field label="Name">
          <input className="input" autoFocus value={form.name} onChange={put('name')} placeholder="Stop what costs too much" />
        </Field>
        {pick('campaign', 'Watches', [['', 'Every campaign'], ...campaigns.map((c) => [c.id, c.name])])}
      </div>
      <div className="ok-form-row">
        {pick('metric', 'When', named(options.metrics))}
        {pick('comparator', 'Is', named(options.comparators))}
        <Field label={unit === 'money' ? 'Amount' : unit === 'percent' ? 'Percent' : 'Number'}>
          <input className="input" type="number" min={0} step="any" value={form.threshold} onChange={put('threshold')} />
        </Field>
        {pick('window', 'Counted', named(options.windows))}
      </div>
      <div className="ok-form-row">
        {pick(
          'action',
          'Then',
          (options.actions || []).map((a) => [a, ACTIONS[a] || fmt.words(a)]),
        )}
        {budget && (
          <Field label="By this percent">
            <input className="input" type="number" min={1} max={100} value={form.pct} onChange={put('pct')} />
          </Field>
        )}
        {form.action === 'raise_budget' && (
          <Field label="Never above, each day">
            <Amount value={form.max} currency="" label="Never above, each day" onChange={(v) => setForm({ ...form, max: v })} />
          </Field>
        )}
        <Field label="Only once it spent" hint="Optional.">
          <Amount value={form.spend} currency="" label="Only once it spent" onChange={(v) => setForm({ ...form, spend: v })} />
        </Field>
      </div>
    </Modal>
  );
}

const WOULD = { ...ACTIONS, nothing: 'Nothing' };

/** What a rule did so far, and what it would do now. */
function RuleRuns({ rule, onClose }) {
  const read = useLoad(() => api.get(`/marketing/ads/rules/${rule.id}/runs`, { limit: 20 }), [rule.id]);
  const [would, setWould] = useState(null);
  const { run, busy } = useAct();
  const tryIt = async () => {
    const out = itemOf(await run(() => api.post(`/marketing/ads/rules/${rule.id}/dry-run`, {})));
    if (out) setWould(out);
  };
  return (
    <Modal title={rule.name} hint={rule.summary} onClose={onClose} wide>
      <div className="ad-inline">
        <button type="button" className="btn btn-sm" disabled={busy} onClick={tryIt}>
          <Icon name="flask-conical" /> What would it do now?
        </button>
        {would && (
          <span className="muted">
            {would.would_act ? `It would act on ${would.would_act}.` : 'It would do nothing.'} Nothing was changed.
          </span>
        )}
      </div>
      {would?.results?.length > 0 && (
        <Table
          label="What it would do"
          rows={would.results}
          keyOf={(r, n) => r.campaign_id ?? n}
          cols={[
            { key: 'campaign_name', label: 'Campaign', render: (r) => r.campaign_name || 'A campaign' },
            { key: 'would', label: 'It would', render: (r) => WOULD[r.would] || fmt.words(r.would) },
            { key: 'why', label: 'Why', render: (r) => r.why || '' },
          ]}
        />
      )}
      <Load state={read}>
        {(body) => (
          <Table
            label="What it did"
            rows={listOf(body)}
            empty="It has done nothing yet."
            cols={[
              { key: 'created_at', label: 'When', render: (r) => fmt.time(r.created_at) },
              { key: 'action', label: 'Did', render: (r) => ACTIONS[r.action] || fmt.words(r.action) },
              { key: 'outcome', label: 'How it went', render: (r) => fmt.words(r.outcome) },
            ]}
          />
        )}
      </Load>
    </Modal>
  );
}

export default function Rules({ campaigns }) {
  const { product } = useOrkosi();
  const [making, setMaking] = useState(false);
  const [open, setOpen] = useState(null);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const rules = useLoad(() => api.get('/marketing/ads/rules', { limit: 100 }), []);
  const options = useLoad(() => api.get('/marketing/ads/rules/options'), []);
  const tactics = useLoad(() => api.get('/marketing/ads/rules/tactics', { product: product.slug }), [product.slug]);
  const ready = (itemOf(tactics.data)?.tactics || []).filter((t) => t.available && !t.rules);

  const turn = async (rule, on) => {
    const base = `/marketing/ads/rules/${rule.id}`;
    if (on) {
      const body = `${rule.summary} It acts on its own, without asking again.`;
      if (!(await confirm({ title: `Switch on "${rule.name}"?`, body, yes: 'Switch it on' }))) return;
    }
    const send = () => (on ? api.post(`${base}/enable`, { confirm_summary: rule.summary }) : api.post(`${base}/disable`, {}));
    await run(send, on ? 'The rule is on.' : 'The rule is off.');
    rules.reload(true);
  };
  const remove = async (rule) => {
    if (!(await confirm({ title: `Delete "${rule.name}"?`, body: 'It stops watching.', yes: 'Delete', danger: true }))) return;
    if (await run(() => api.del(`/marketing/ads/rules/${rule.id}`), 'Rule deleted.')) rules.reload(true);
  };
  const use = async (t) => {
    if (!(await run(() => api.post('/marketing/ads/rules', t.rule), 'The rule is kept, switched off. Read it, then switch it on.'))) return;
    rules.reload(true);
    tactics.reload(true);
  };
  return (
    <>
      {asking}
      {making && (
        <NewRule
          options={itemOf(options.data) || {}}
          campaigns={campaigns}
          onClose={() => setMaking(false)}
          onMade={() => rules.reload(true)}
        />
      )}
      {open && <RuleRuns rule={open} onClose={() => setOpen(null)} />}
      <Panel
        title="Rules"
        hint="They watch the campaigns of the whole workspace and act on their own."
        flush
        actions={
          <button type="button" className="btn btn-sm btn-primary" disabled={!options.data} onClick={() => setMaking(true)}>
            <Icon name="plus" /> New rule
          </button>
        }
      >
        <Load state={rules}>
          {(body) => (
            <Table
              label="Rules"
              rows={listOf(body)}
              onRow={setOpen}
              empty="No rule yet."
              cols={[
                {
                  key: 'name',
                  label: 'Rule',
                  render: (r) => (
                    <span className="ad-two">
                      <span>{r.name}</span>
                      <span className="muted ad-wrap">{r.summary}</span>
                    </span>
                  ),
                },
                {
                  key: 'enabled',
                  label: 'State',
                  render: (r) => <Badge tone={r.enabled ? 'ok' : 'muted'}>{r.enabled ? 'On' : 'Off'}</Badge>,
                },
                {
                  key: 'x',
                  label: '',
                  align: 'right',
                  render: (r) => (
                    <>
                      <RowButton
                        icon={r.enabled ? 'pause' : 'play'}
                        label={`Switch ${r.enabled ? 'off' : 'on'} ${r.name}`}
                        disabled={busy}
                        onClick={() => turn(r, !r.enabled)}
                      />
                      <RowButton icon="trash-2" label={`Delete ${r.name}`} disabled={busy} onClick={() => remove(r)} />
                    </>
                  ),
                },
              ]}
            />
          )}
        </Load>
      </Panel>
      {ready.length > 0 && (
        <Panel title="Ready-made rules" hint="Set from what your ads usually cost." flush>
          <Rows
            items={ready.map((t) => ({
              id: t.key,
              title: t.title,
              sub: t.what,
              icon: 'zap',
              right: (
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => use(t)}>
                  Use it
                </button>
              ),
            }))}
          />
        </Panel>
      )}
    </>
  );
}
