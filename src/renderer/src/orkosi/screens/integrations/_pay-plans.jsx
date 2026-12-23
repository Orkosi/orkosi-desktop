/**
 * _pay-plans.jsx — Plans & products: what the product sells. A plan saved here becomes a product and a price on the
 * product's Stripe account; each row says whether Stripe has it and whether a client can buy it.
 *
 *   GET  /api/customer-apps/:appId/stripe/plans            { plans: [plan], meta: { pricing_page } }
 *   POST /api/customer-apps/:appId/stripe/plans            PUT | DELETE …/plans/:id      POST …/plans/:id/sync
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Field, Icon, Load, Modal, Panel, Table, Toggle, fmt, useAct, useConfirm } from '../../kit.jsx';
import { BILLING, CURRENCIES, planSync } from './_pay-words.js';

const about = (page) =>
  page === true
    ? 'What your app sells. Each plan becomes a Stripe product and price on your account; your app shows it on its pricing page.'
    : page === false
      ? 'What you sell. Each plan becomes a Stripe product and price on your account. Your website has no pricing page, so plans are not shown on your site.'
      : 'What your app sells. Each plan becomes a Stripe product and price on your account.';

/** A new plan starts in the currency most of the others are in. */
function usualCurrency(plans) {
  const counts = {};
  for (const { currency } of plans) if (currency) counts[currency] = (counts[currency] || 0) + 1;
  return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || 'eur';
}

function PlanForm({ plan, currency, hint, busy, onClose, onSave }) {
  const [form, setForm] = useState({
    name: plan?.name || '',
    description: plan?.description || '',
    amount: plan ? (Number(plan.amount_cents || 0) / 100).toFixed(2) : '',
    currency: plan?.currency || currency,
    interval: plan ? plan.interval || 'one_off' : 'month',
    features: (plan?.features || []).join('\n'),
    active: plan?.active !== false,
  });
  const set = (name) => (e) => setForm({ ...form, [name]: e.target.value });
  const amount = Number(form.amount.replace(',', '.'));
  const good = form.name.trim() && form.amount.trim() && amount >= 0;
  const save = () =>
    onSave({
      name: form.name.trim(),
      description: form.description.trim() || null,
      amount_cents: Math.round(amount * 100),
      currency: form.currency,
      interval: form.interval === 'one_off' ? null : form.interval,
      features: form.features
        .split('\n')
        .map((f) => f.trim())
        .filter(Boolean)
        .slice(0, 20),
      active: form.active,
    });
  return (
    <Modal
      title={plan ? 'Edit plan' : 'Add plan'}
      hint={hint}
      yes="Save plan"
      busy={busy}
      disabled={!good}
      onClose={onClose}
      onSubmit={save}
    >
      <Field label="Name">
        <input className="input" name="name" maxLength={80} value={form.name} onChange={set('name')} />
      </Field>
      <Field label="Description">
        <textarea className="input in-area" name="description" maxLength={500} value={form.description} onChange={set('description')} />
      </Field>
      <div className="ok-form-row">
        <Field label="Price">
          <input className="input" name="amount" inputMode="decimal" placeholder="29.00" value={form.amount} onChange={set('amount')} />
        </Field>
        <Field label="Currency">
          <select className="input" name="currency" value={form.currency} onChange={set('currency')}>
            {!CURRENCIES[form.currency] && <option value={form.currency}>{form.currency.toUpperCase()}</option>}
            {Object.entries(CURRENCIES).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Billing">
          <select className="input" name="interval" value={form.interval} onChange={set('interval')}>
            {Object.entries(BILLING).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Features (one per line)">
        <textarea className="input in-area" name="features" value={form.features} onChange={set('features')} />
      </Field>
      <Toggle label="Active" checked={form.active} onChange={(active) => setForm({ ...form, active })} />
    </Modal>
  );
}

export function Plans({ base, state, status, readonly, onChanged }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [editing, setEditing] = useState(null); // {} a new plan, a plan being changed, null closed
  const page = state.data?.meta?.pricing_page;
  const path = `${base}/stripe/plans`;

  const save = async (body) => {
    const act = () => (editing.id ? api.put(`${path}/${seg(editing.id)}`, body) : api.post(path, body));
    if (!(await run(act, 'Plan saved.'))) return;
    setEditing(null);
    onChanged();
  };
  const remove = async (plan) => {
    const yes = await confirm({
      title: `Delete ${plan.name}?`,
      body: `Buyers already on it keep their subscription${page === true ? '; it leaves your pricing page' : ''}.`,
      yes: 'Delete',
      danger: true,
    });
    if (yes && (await run(() => api.del(`${path}/${seg(plan.id)}`), 'Plan deleted.'))) onChanged();
  };
  const send = async (plan) => {
    const out = itemOf(await run(() => api.post(`${path}/${seg(plan.id)}/sync`)));
    if (!out) return;
    if (out.stripe_sync_error) toast('The plan did not reach Stripe this time either.');
    else toast('Plan sent to Stripe.', 'ok');
    onChanged();
  };
  const cols = [
    {
      key: 'name',
      label: 'Name',
      render: (p) => (
        <>
          <strong>{p.name}</strong>
          {p.description && <div className="muted">{p.description}</div>}
        </>
      ),
    },
    { key: 'price', label: 'Price', render: (p) => fmt.money(p.amount_cents, p.currency) },
    { key: 'billing', label: 'Billing', render: (p) => BILLING[p.interval || 'one_off'] || p.interval },
    {
      key: 'status',
      label: 'Status',
      render: (p) => {
        const sync = planSync(p, status);
        return (
          <div className="in-plan-state">
            <div className="row">
              <Badge tone={p.active ? 'ok' : 'muted'}>{p.active ? 'Active' : 'Inactive'}</Badge>
              <Badge tone={sync.tone}>{sync.label}</Badge>
              {sync.again && !readonly && (
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => send(p)}>
                  {sync.again}
                </button>
              )}
            </div>
            {sync.words && <span className="muted">{sync.words}</span>}
          </div>
        );
      },
    },
    !readonly && {
      key: 'do',
      label: '',
      align: 'right',
      render: (p) => (
        <span className="row end">
          <button type="button" className="btn btn-sm" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p)}>
            Edit
          </button>
          <button type="button" className="btn btn-sm btn-ghost" aria-label={`Delete ${p.name}`} disabled={busy} onClick={() => remove(p)}>
            <Icon name="trash-2" />
          </button>
        </span>
      ),
    },
  ].filter(Boolean);
  return (
    <Panel
      flush
      title="Plans & products"
      hint={about(page)}
      actions={
        !readonly && (
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setEditing({})}>
            <Icon name="plus" /> Add plan
          </button>
        )
      }
    >
      {asking}
      <Load state={state}>
        {(body) => (
          <Table
            label="Plans"
            cols={cols}
            rows={listOf(body, 'plans')}
            empty={
              page === true
                ? 'No plan yet. Add the first one and it appears on your pricing page.'
                : page === false
                  ? 'No plan yet. A plan you add is kept here and in Stripe. Your website has no pricing page to show it.'
                  : 'No plan yet. Add the first one.'
            }
          />
        )}
      </Load>
      {editing && (
        <PlanForm
          plan={editing.id ? editing : null}
          currency={usualCurrency(listOf(state.data, 'plans'))}
          hint={about(page)}
          busy={busy}
          onClose={() => setEditing(null)}
          onSave={save}
        />
      )}
    </Panel>
  );
}
