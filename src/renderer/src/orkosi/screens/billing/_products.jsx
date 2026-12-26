/**
 * _products.jsx — Billing › Products: each product has a subscription of its own. The plan of one is changed here,
 * after the server has said what is charged today; one is cancelled, or kept when it was set to end.
 * Routes: GET /billing/products, /billing/cancel-options, /billing/tiers, /billing/products/:id/preview;
 * PATCH /billing/products/:id; POST /billing/products/:id/resume.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Facts, Failed, Load, Loading, Modal, Panel, Table, fmt, useAct, useLoad } from '../../kit.jsx';
import { pickBlocker, pickButton, pickDone, pickRows, pickTitle } from './_change-words.js';
import { Note, Pick } from './_parts.jsx';
import { count, plural, usd, usedWords } from './_words.js';

async function read() {
  const [lines, options, tiers, balance] = await Promise.all([
    api.get('/billing/products'),
    api.get('/billing/cancel-options').catch(() => null),
    api.get('/billing/tiers').catch(() => null),
    api.get('/credits/balance').catch(() => null),
  ]);
  const cancel = itemOf(options) || {};
  return {
    ...(itemOf(lines) || {}),
    states: Object.fromEntries((cancel.products || []).map((p) => [String(p.customer_app_id), p])),
    mayCancel: cancel.can_manage !== false,
    tiers: listOf(tiers).filter((t) => (t.status ? t.status === 'published' : true)),
    perDollar: itemOf(balance)?.credits_per_dollar ?? null,
  };
}

const days = (n) => (Number(n) > 0 ? `${count(n)} ${Number(n) === 1 ? 'day' : 'days'} left` : 'ends today');

/** Where the subscription of one product stands, in a word. */
function stateOf(line, state, paid) {
  if (state?.state === 'cancelled') return ['Cancelled', 'muted'];
  if (state?.state === 'ending') return [fmt.date(state.ends_at) ? `Ends ${fmt.date(state.ends_at)}` : 'Ends at the period end', 'warn'];
  if (line.paused) {
    const since = fmt.date(line.paused.at || line.paused.since);
    return [since ? `Paused since ${since}` : 'Paused', 'warn'];
  }
  if (line.card_trial?.ends_at) return [`Free until ${fmt.date(line.card_trial.ends_at)}`, 'info'];
  if (line.trial) return [`Trial, ${days(line.trial_days_left)}`, 'info'];
  if (line.trial_expired) return ['Trial ended, paused', 'bad'];
  if (line.paid_pending) return ['Paid, being put on your subscription', 'ok'];
  if (line.extra && !line.billed) return ['Not billed yet', 'warn'];
  if (Number(line.monthly_cents) > 0) return ['Subscribed', 'ok'];
  return [paid && line.included ? 'No charge of its own' : 'No paid plan', 'muted'];
}

export function Products({ onChanged, onCancel, managed = false }) {
  const { run, busy } = useAct();
  const [pick, setPick] = useState(null); // { line, tier } being looked at
  const state = useLoad(read, []);
  const keep = async (line) => {
    if (await run(() => api.post(`/billing/products/${seg(line.customer_app_id)}/resume`, {}), `${line.name} stays on its plan.`))
      onChanged();
  };
  return (
    <Load
      state={state}
      isEmpty={(d) => !d.lines?.length}
      empty={
        <Empty icon="layers" title="No products yet">
          A product you make has its own plan and its own line here.
        </Empty>
      }
    >
      {(data) => {
        const paid = Number(data.plan_price_cents) > 0;
        const billed = data.lines.filter((l) => Number(l.monthly_cents) > 0).length;
        return (
          <Panel
            flush
            title="Products on this account"
            hint={`One subscription per product, on its own plan and at that plan's price. Usage is the credits each product spent${
              fmt.date(data.period_start) ? ` since ${fmt.date(data.period_start)}` : ''
            }.`}
          >
            <Table
              label="Products on this account"
              rows={data.lines}
              keyOf={(l) => l.customer_app_id}
              cols={[
                {
                  key: 'name',
                  label: 'Product',
                  render: (l) => (
                    <span className="bl-two">
                      <strong>{l.name}</strong>
                      {l.brand?.name && l.brand.name !== l.name && <span className="muted">{l.brand.name}</span>}
                    </span>
                  ),
                },
                {
                  key: 'tier',
                  label: 'Plan',
                  render: (l) =>
                    !managed && data.mayCancel && data.tiers.length ? (
                      <Pick
                        label={`Plan of ${l.name}`}
                        value={l.tier || ''}
                        onChange={(tier) => tier !== l.tier && setPick({ line: l, tier })}
                        options={[
                          ...(data.tiers.some((t) => t.slug === l.tier) ? [] : [[l.tier || '', l.tier_name || 'No plan']]),
                          ...data.tiers.map((t) => [
                            t.slug,
                            Number(t.price_cents) > 0 ? `${t.name}, ${usd(t.price_cents)} a month` : t.name,
                          ]),
                        ]}
                      />
                    ) : (
                      l.tier_name
                    ),
                },
                {
                  key: 'state',
                  label: 'Subscription',
                  render: (l) => {
                    const s = data.states[String(l.customer_app_id)];
                    const [words, tone] = stateOf(l, s, paid);
                    return (
                      <span className="row">
                        <Badge tone={tone}>{words}</Badge>
                        {l.extra && !l.billed && !l.acknowledged && !managed && data.mayCancel && Number(l.pending_price_cents) > 0 && (
                          <button type="button" className="btn btn-sm" onClick={() => setPick({ line: l, tier: l.tier })}>
                            Start it
                          </button>
                        )}
                        {!managed && data.mayCancel && s?.state === 'ending' && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={busy}
                            aria-label={`Keep ${l.name}`}
                            onClick={() => keep(l)}
                          >
                            Keep
                          </button>
                        )}
                        {!managed && data.mayCancel && s?.state === 'active' && s.cancellable && (
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            aria-label={`Cancel the subscription of ${l.name}`}
                            onClick={() => onCancel(l.customer_app_id)}
                          >
                            Cancel
                          </button>
                        )}
                      </span>
                    );
                  },
                },
                {
                  key: 'monthly',
                  label: 'Monthly',
                  align: 'right',
                  render: (l) =>
                    l.extra && !l.billed && !l.paid_pending ? (
                      <span className="muted">{usd(l.pending_price_cents)} not billed yet</span>
                    ) : (
                      usd(l.monthly_cents) || usd(0)
                    ),
                },
                { key: 'used', label: 'Used this period', align: 'right', render: (l) => usedWords(l.used_cents || 0, data.perDollar) },
              ]}
            />
            <div className="bl-total">
              <span className="muted">{plural(billed, 'product subscription')}</span>
              <strong>{usd(data.monthly_total_cents)} a month</strong>
            </div>
            {(Number(data.plan_unattached_cents) > 0 ||
              Number(data.pending_lines_cents) > 0 ||
              Number(data.unattributed_used_cents) > 0) && (
              <div className="bl-small muted">
                {Number(data.plan_unattached_cents) > 0 && (
                  <p>
                    The total includes a {data.plan_name} subscription of {usd(data.plan_unattached_cents)} a month that no product uses
                    right now. The next product you add uses it.
                  </p>
                )}
                {Number(data.pending_lines_cents) > 0 && (
                  <p>{usd(data.pending_lines_cents)} a month of product subscriptions is not billed yet: it is not in the total above.</p>
                )}
                {Number(data.unattributed_used_cents) > 0 && (
                  <p>
                    {usedWords(data.unattributed_used_cents, data.perDollar)} of this period&apos;s usage is of the account (chat, media)
                    and not of one product.
                  </p>
                )}
              </div>
            )}
            {pick && (
              <Change
                {...pick}
                onClose={() => setPick(null)}
                onDone={() => {
                  setPick(null);
                  onChanged();
                }}
              />
            )}
          </Panel>
        );
      }}
    </Load>
  );
}

/** What putting one product on a plan does and costs; the yes carries the price that was shown. */
function Change({ line, tier, onClose, onDone }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const path = `/billing/products/${seg(line.customer_app_id)}`;
  const state = useLoad(() => api.get(`${path}/preview`, { tier }), []);
  const pick = itemOf(state.data);
  const blocker = pick ? pickBlocker(pick) : null;
  const go = async () => {
    const out = itemOf(await run(() => api.patch(path, { tier, ...(pick.ack ? { price_ack_cents: pick.ack.amount_cents } : {}) })));
    if (!out) return state.reload(); // the price may have moved: it is asked again before the next yes
    toast(pickDone(line.name, pick.to?.tier_name || line.tier_name, out.charge), 'ok');
    return onDone();
  };
  return (
    <Modal
      title={pick ? pickTitle(pick) : `Change ${line.name}?`}
      onClose={onClose}
      onSubmit={go}
      yes={pick ? pickButton(pick) : 'Confirm'}
      busy={busy}
      disabled={!pick || Boolean(blocker)}
    >
      {state.error ? (
        <Failed error={state.error} onRetry={state.reload} />
      ) : !pick ? (
        <Loading words="Working out what this costs…" />
      ) : null}
      {pick && <Facts items={pickRows(pick)} />}
      {blocker && <Note tone="warn">{blocker}</Note>}
    </Modal>
  );
}
