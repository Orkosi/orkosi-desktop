/**
 * _payments.jsx — the payments made and asking for one back. The server decides what comes back at once (the
 * money-back guarantee, a payment inside the automatic limit) and what the team looks at first; the amount and what a
 * refund does to the plan and the credits are its words.
 * Routes: GET /billing/payments, POST /billing/refunds.
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Load, Out, Panel, Table, fmt, useConfirm, useLoad } from '../../kit.jsx';
import { Note } from './_parts.jsx';
import { count } from './_words.js';

/** Refusals with nothing left to ask for. */
const FINAL = ['NOT_PAID', 'ALREADY_REFUNDED', 'INVALID_AMOUNT', 'AMOUNT_TOO_HIGH', 'REFUND_UNDERWAY'];

function actionOf(p) {
  if (!p.refund || !['paid', 'partly_refunded'].includes(p.status)) return null;
  if (p.refund.eligible) return p.refund.code === 'GUARANTEE' ? 'guarantee' : 'refund';
  return FINAL.includes(p.refund.code) ? null : 'request';
}
const LABELS = { guarantee: 'Refund in full', refund: 'Refund', request: 'Ask for a refund' };

function stateOf(p) {
  if (p.status === 'paid') return p.refund?.code === 'REFUND_UNDERWAY' ? ['Refund on its way', 'info'] : ['Paid', 'ok'];
  if (p.status === 'refunded') return ['Refunded', 'muted'];
  if (p.status === 'partly_refunded') return [`Partly refunded: ${fmt.money(p.refunded_cents, p.currency)}`, 'warn'];
  return p.status === 'disputed' ? ['Disputed', 'warn'] : ['Not paid', 'bad'];
}

/** What is asked before the money goes back. */
function question(p) {
  const action = actionOf(p);
  const amount = fmt.money(p.refund.amount_cents, p.currency);
  if (action === 'request')
    return {
      title: `Ask for a refund of ${amount}?`,
      body: `${p.refund.message ? `${p.refund.message} ` : ''}Your request goes to the team, who answer within a working day. Nothing is sent yet.`,
      yes: 'Send the request',
    };
  const ends = typeof p.refund.plan_ends === 'boolean' ? p.refund.plan_ends : action === 'guarantee';
  const back = Number(p.refund.credits_back) || 0;
  const words = [
    `${amount} of the payment of ${fmt.date(p.paid_at)} goes back to the card that paid. Banks usually show it within 5 to 10 business days.`,
    ends
      ? 'This is the money-back guarantee: your plan ends now and nothing more is charged.'
      : p.kind === 'subscription'
        ? 'Your plan stays active. Cancelling it is a separate step.'
        : '',
    back > 0
      ? `The ${count(back)} credits this payment added are taken back.`
      : p.kind === 'credits'
        ? 'The credits this payment bought are taken back.'
        : '',
  ];
  return { title: `Refund ${amount}?`, body: words.filter(Boolean).join(' '), yes: `Refund ${amount}`, danger: true };
}

export function Payments({ onChanged }) {
  const { toast } = useOrkosi();
  const [confirm, asking] = useConfirm();
  const [busy, setBusy] = useState(false);
  const state = useLoad(() => api.get('/billing/payments', { limit: 24 }), []);
  const data = itemOf(state.data);
  // the list is answered at once from what is kept while a newer one is read: asked again a few times until it is there
  const asked = useRef(0);
  const { reload } = state;
  useEffect(() => {
    if (!(data?.pending || data?.refreshing) || asked.current >= (data.pending ? 10 : 5)) return undefined;
    const timer = setTimeout(() => {
      asked.current += 1;
      reload(true);
    }, 2000);
    return () => clearTimeout(timer);
  }, [data, reload]);

  const refund = async (p) => {
    if (!(await confirm(question(p)))) return;
    setBusy(true);
    try {
      await api.post('/billing/refunds', { charge_id: p.id, amount_cents: p.refund.amount_cents });
      toast(`${fmt.money(p.refund.amount_cents, p.currency)} is on its way back to your card.`, 'ok');
    } catch (err) {
      // (asked for: the team looks at it. That is an answer, not a failure)
      toast(err.message, err.code === 'REFUND_NEEDS_REVIEW' ? 'ok' : 'error');
    }
    setBusy(false);
    reload(true);
    onChanged();
  };
  const until = data?.guarantee?.open ? fmt.date(data.guarantee.until) : '';
  return (
    <Panel flush title="Payments and refunds">
      {asking}
      {until && (
        <div className="bl-inset">
          <Note tone="ok" title={`Money-back guarantee until ${until}`}>
            A plan payment comes back in full, no questions asked. Press Refund in full on it; your plan ends with the refund.
          </Note>
        </div>
      )}
      <Load state={state}>
        {() => (
          <Table
            label="Payments"
            rows={data?.payments || []}
            empty={data?.pending ? 'Reading your payments…' : 'No payments yet.'}
            cols={[
              { key: 'date', label: 'Date', render: (p) => fmt.date(p.paid_at) },
              {
                key: 'what',
                label: 'Payment',
                render: (p) => (
                  <span className="bl-two">
                    <strong>{p.label || 'Payment'}</strong>
                    {p.product?.name && <span className="muted">{p.product.name}</span>}
                  </span>
                ),
              },
              {
                key: 'state',
                label: 'Status',
                render: (p) => {
                  const [words, tone] = stateOf(p);
                  return <Badge tone={tone}>{words}</Badge>;
                },
              },
              { key: 'amount', label: 'Amount', align: 'right', render: (p) => fmt.money(p.amount_cents, p.currency) },
              {
                key: 'receipt',
                label: 'Receipt',
                render: (p) => (p.receipt_url || p.invoice_url ? <Out href={p.receipt_url || p.invoice_url}>Receipt</Out> : ''),
              },
              {
                key: 'act',
                label: '',
                align: 'right',
                render: (p) =>
                  actionOf(p) && (
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={() => refund(p)}>
                      {LABELS[actionOf(p)]}
                    </button>
                  ),
              },
            ]}
          />
        )}
      </Load>
    </Panel>
  );
}
