/**
 * _pay-customers.jsx — the money of the product's own customers, on the product's own Stripe account: problems first,
 * then payment links and promo codes (_pay-selling.jsx), what was paid with its refunds, and subscriptions.
 *
 *   GET  /api/customer-apps/:appId/seller-payments/watch            { data: [problem], meta: { read, checked_at } }
 *   GET  …/seller-payments/payments?days=     POST …/payments/:id/refund
 *   GET  …/seller-payments/subscriptions      POST …/subscriptions/:id/cancel   { when, customer }
 */
import { useMemo, useState } from 'react';
import { api, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Copy, Empty, Field, Load, Modal, Out, Panel, Table, Tabs, fmt, useAct, useLoad } from '../../kit.jsx';
import { Choice, Note } from './_app.jsx';
import { Dispute } from './_pay-dispute.jsx';
import * as M from './_pay-model.js';
import { Links, Promos } from './_pay-selling.jsx';
import { Dashboard } from './_r2-integ-pay-dash.jsx';

const Who = ({ of, under }) => (
  <>
    {M.customerText(of)}
    {under && <div className="muted">{under}</div>}
  </>
);

function Problems({ seller, watch, onTab }) {
  const [answering, setAnswering] = useState(null);
  return (
    <Load state={watch}>
      {({ data, meta }) => {
        const unread = M.watchUnreadText(meta);
        return (
          <>
            <div className="in-split">
              <span className="muted">
                {meta?.checked_at && `Read from Stripe ${fmt.time(meta.checked_at)}.`}
                {meta?.express && ' Open Stripe from the card above to fix a bank account.'}
              </span>
              <button type="button" className="btn btn-sm" onClick={() => watch.reload()}>
                Read again
              </button>
            </div>
            {unread && (
              <Note tone="warn" icon="triangle-alert">
                {unread}
              </Note>
            )}
            {!data.length && (
              <Empty icon="circle-check" title={unread ? 'Nothing found in what was read' : 'No money problems'}>
                {M.watchClearText(meta)}
              </Empty>
            )}
            {data.map((p) => (
              <article key={`${p.kind}-${p.id}`} className="in-card">
                <div className="row">
                  <Badge tone={p.urgent ? 'bad' : 'muted'}>{M.PROBLEM_KINDS[p.kind] || 'Problem'}</Badge>
                  <strong>{seller.money(p.amount, p.currency)}</strong>
                  {(p.customer?.email || p.customer?.name) && <span className="muted">{M.customerText(p.customer)}</span>}
                </div>
                <p>{p.what_happened}</p>
                <p className="muted">{p.what_to_do}</p>
                {M.deadlineText(p) && <p className="is-warn">{M.deadlineText(p)}</p>}
                <div className="row">
                  {p.kind === 'dispute_open' && (
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => setAnswering(p.id)}>
                      {p.needs_answer ? 'Open the draft answer' : 'See the answer'}
                    </button>
                  )}
                  {p.pay_url && <Copy text={p.pay_url} label="Copy the payment page of this invoice" />}
                  {p.kind === 'invoice_past_due' && p.subscription_id && (
                    <button type="button" className="btn btn-sm" onClick={() => onTab('subscriptions')}>
                      Go to subscriptions
                    </button>
                  )}
                  {p.stripe_url && <Out href={p.stripe_url}>Open in Stripe</Out>}
                </div>
              </article>
            ))}
            {answering && <Dispute seller={seller} id={answering} onClose={() => setAnswering(null)} onSent={() => watch.reload(true)} />}
          </>
        );
      }}
    </Load>
  );
}

function Refund({ seller, payment, onClose, onDone }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const { money, units } = seller;
  const [text, setText] = useState(M.mainUnitText(payment.refundable, payment.currency, units));
  const [reason, setReason] = useState(M.NO_REASON);
  const read = M.refundAmount(payment, text, units);
  const left = money(payment.refundable, payment.currency);
  const refund = async () => {
    const out = await run(() => api.post(`${seller.base}/payments/${seg(payment.id)}/refund`, M.refundBody(payment, read.amount, reason)));
    if (!out) return;
    toast(out.data?.words || 'The refund is on its way.', 'ok');
    onDone();
  };
  return (
    <Modal
      title={`Refund ${M.customerText(payment.customer)}`}
      hint={`Paid ${money(payment.amount, payment.currency)}. ${left} is left to refund.`}
      yes={read.amount ? `Refund ${money(read.amount, payment.currency)}` : 'Refund'}
      danger
      busy={busy}
      disabled={!read.amount}
      onClose={onClose}
      onSubmit={refund}
    >
      <Field
        label={`Amount to refund (${String(payment.currency || '').toUpperCase()})`}
        hint={`All of it is ${left}. Type less to refund a part.`}
        error={text.trim() && read.problem}
      >
        <input className="input" name="refund" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <Field label="Reason" hint="Stripe keeps it with the refund. The customer does not see it.">
        <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
          {M.REFUND_REASONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </Field>
      {read.amount && <p>{M.refundSentence(payment, read.amount, money, seller.product)}</p>}
    </Modal>
  );
}

function Paid({ seller }) {
  const { money } = seller;
  const [days, setDays] = useState('90');
  const [refunding, setRefunding] = useState(null);
  const state = useLoad(() => api.get(`${seller.base}/payments`, { days }), [seller.base, days]);
  return (
    <>
      <div className="in-split">
        <span className="muted">
          What {seller.product} was paid. A refund goes back to the customer out of this product&apos;s own Stripe balance.
        </span>
        <select className="input in-short" aria-label="Period" value={days} onChange={(e) => setDays(e.target.value)}>
          {M.PAYMENT_DAYS.map((d) => (
            <option key={d.value} value={d.value}>
              {d.label}
            </option>
          ))}
        </select>
      </div>
      <Load state={state}>
        {(body) => (
          <>
            <Table
              label="Payments"
              empty="No payment in this period. Choose a longer period to look further back."
              rows={listOf(body)}
              cols={[
                { key: 'paid_at', label: 'Paid on', render: (p) => fmt.date(p.paid_at) || M.UNKNOWN },
                { key: 'customer', label: 'Customer', render: (p) => <Who of={p.customer} under={p.description} /> },
                {
                  key: 'amount',
                  label: 'Amount',
                  align: 'right',
                  render: (p) => (
                    <>
                      {money(p.amount, p.currency)}
                      {p.refundable !== 0 && M.refundedText(p, money) && <div className="muted">{M.refundedText(p, money)}</div>}
                    </>
                  ),
                },
                {
                  key: 'do',
                  label: '',
                  align: 'right',
                  render: (p) =>
                    M.refundBlocked(p) ? (
                      <span className="muted">{M.refundBlocked(p)}</span>
                    ) : (
                      <button type="button" className="btn btn-sm" onClick={() => setRefunding(p)}>
                        Refund
                      </button>
                    ),
                },
              ]}
            />
            {body.meta?.truncated && (
              <p className="muted">There are more payments in this period than this list reads. The rest are in your Stripe dashboard.</p>
            )}
          </>
        )}
      </Load>
      {refunding && (
        <Refund
          seller={seller}
          payment={refunding}
          onClose={() => setRefunding(null)}
          onDone={() => {
            setRefunding(null);
            state.reload(true);
            seller.changed?.();
          }}
        />
      )}
    </>
  );
}

function EndSubscription({ seller, subscription, onClose, onDone }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [when, setWhen] = useState('period_end');
  const end = async () => {
    const out = await run(() => api.post(`${seller.base}/subscriptions/${seg(subscription.id)}/cancel`, M.cancelBody(subscription, when)));
    if (!out) return;
    toast(out.data?.words || 'The subscription is ended.', 'ok');
    onDone();
  };
  return (
    <Modal
      title="End this subscription?"
      hint={[subscription.plan, M.subscriptionPriceText(subscription, seller.money)].filter(Boolean).join(', ')}
      yes="End the subscription"
      danger
      busy={busy}
      onClose={onClose}
      onSubmit={end}
    >
      <Choice label="When it ends" value={when} onChange={setWhen} items={M.CANCEL_WHEN.map((w) => ({ id: w.value, label: w.label }))} />
      <p>{M.cancelSentence(subscription, when)}</p>
    </Modal>
  );
}

function Subscriptions({ seller }) {
  const [ending, setEnding] = useState(null);
  const state = useLoad(() => api.get(`${seller.base}/subscriptions`), [seller.base]);
  return (
    <>
      <span className="muted">
        The customers who pay {seller.product} again and again. Ending a subscription stops the next charges and moves no money; to give
        money back, refund a payment.
      </span>
      <Load state={state}>
        {(body) => (
          <>
            <Table
              label="Subscriptions"
              empty="No subscriptions yet. A customer who buys a plan charged every week, month or year shows here."
              rows={listOf(body)}
              cols={[
                { key: 'customer', label: 'Customer', render: (s) => <Who of={s.customer} under={s.plan} /> },
                { key: 'price', label: 'Price', render: (s) => M.subscriptionPriceText(s, seller.money) },
                { key: 'until', label: 'Paid until', render: (s) => fmt.date(s.current_period_end) || M.UNKNOWN },
                { key: 'state', label: 'State', render: (s) => M.subscriptionStateText(s) },
                {
                  key: 'do',
                  label: '',
                  align: 'right',
                  render: (s) => (
                    <button type="button" className="btn btn-sm" onClick={() => setEnding(s)}>
                      End
                    </button>
                  ),
                },
              ]}
            />
            {body.meta?.truncated && (
              <p className="muted">
                This Stripe account has more subscriptions than this list reads. The rest are in your Stripe dashboard.
              </p>
            )}
          </>
        )}
      </Load>
      {ending && (
        <EndSubscription
          seller={seller}
          subscription={ending}
          onClose={() => setEnding(null)}
          onDone={() => {
            setEnding(null);
            state.reload(true);
            seller.changed?.();
          }}
        />
      )}
    </>
  );
}

const TABS = [
  ['problems', 'Problems'],
  ['links', 'Payment links'],
  ['promos', 'Promo codes'],
  ['payments', 'Payments'],
  ['subscriptions', 'Subscriptions'],
];

export function Customers({ base: app, overview }) {
  const base = `${app}/seller-payments`;
  const [tab, setTab] = useState('problems');
  const [version, setVersion] = useState(0); // goes up when a list changed: the dashboard reads again
  const watch = useLoad(() => api.get(`${base}/watch`), [base]);
  const units = overview.money_units;
  const money = useMemo(() => M.moneyOf(units), [units]);
  const seller = {
    base,
    units,
    money,
    product: overview.product,
    limited: overview.revenue_limit_applies === true,
    changed: () => setVersion((v) => v + 1),
  };
  const urgent = M.urgentCount(listOf(watch.data));
  return (
    <Panel title="Your customers' payments" hint={overview.whose_money}>
      <Dashboard seller={seller} watch={watch} version={version} />
      <Tabs
        label="Payments of your customers"
        value={tab}
        onChange={setTab}
        items={TABS.map(([id, label]) => ({ id, label, count: id === 'problems' && urgent ? urgent : undefined }))}
      />
      {tab === 'problems' && <Problems seller={seller} watch={watch} onTab={setTab} />}
      {tab === 'links' && <Links seller={seller} />}
      {tab === 'promos' && <Promos seller={seller} />}
      {tab === 'payments' && <Paid seller={seller} />}
      {tab === 'subscriptions' && <Subscriptions seller={seller} />}
    </Panel>
  );
}
