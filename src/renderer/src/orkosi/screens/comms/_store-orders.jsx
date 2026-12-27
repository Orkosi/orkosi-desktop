/**
 * _store-orders.jsx: what buyers paid for: the orders, one open on its lines and its buyer, marked fulfilled once
 * it is sent, refunded whole or in part (the button that does it names the amount).
 * Routes (`/customer-apps/:app/store`): GET /orders?status, GET /orders/:id, POST /orders/:id/fulfil
 * { tracking, note }, POST /orders/:id/refund { amount_cents? }.
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Field, Load, Modal, Panel, Table, fmt, useLoad } from '../../kit.jsx';
import { Btn, FormModal, More, Pick, Two, usePages } from './_parts.jsx';
import {
  ORDER_FILTERS,
  addressLines,
  amountInput,
  canFulfil,
  canRefund,
  confirmationWords,
  errorWords,
  itemCount,
  orderBadge,
  orderFacts,
  orderTitle,
  refundBody,
  refundLeft,
} from './store-model.js';

const State = ({ order }) => {
  const badge = orderBadge(order);
  return (
    <Badge tone={badge.tone} status={order.status}>
      {badge.label}
    </Badge>
  );
};

/** The money of an order going back to the buyer: the amount written, the button names it. */
function Refund({ base, order, onDone, onClose }) {
  const { toast } = useOrkosi();
  const left = refundLeft(order);
  const [amount, setAmount] = useState(amountInput(left));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const read = refundBody(amount, left);
  const words = read.cents ? fmt.money(read.cents, order.currency) : '';
  const send = async () => {
    if (read.error === 'too much') return setError(`Only ${fmt.money(left, order.currency)} of this order is left to refund.`);
    if (read.error) return setError(read.error);
    setBusy(true);
    setError('');
    try {
      const out = itemOf(await api.post(`${base}/orders/${seg(order.id)}/refund`, read.body));
      toast(out?.refund?.words || `${words} goes back to the buyer`, 'ok');
      onDone();
      onClose();
    } catch (err) {
      setError(err?.code ? errorWords(err) : 'The refund could not be made. Nothing was changed.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={`Refund order #${order.number}`}
      yes={words ? `Refund ${words}` : 'Refund'}
      danger
      busy={busy}
      disabled={!read.cents}
      onClose={onClose}
      onSubmit={send}
    >
      <div className="st-amount">
        <p className="muted">
          The money goes back to the buyer from your own Stripe balance; banks take 5 to 10 days to show it.{' '}
          {fmt.money(left, order.currency)} is left to refund.
          {order.status === 'paid' && ' Refunding everything on an order not yet sent cancels it.'}
        </p>
        <Field label={`Amount (${order.currency})`} error={error}>
          <input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

/** One order: its history, its lines, the buyer, how it was sent, and what can be done with it. */
function Order({ base, id, canEdit, onChanged, onClose }) {
  const { toast } = useOrkosi();
  const state = useLoad(() => api.get(`${base}/orders/${seg(id)}`), [base, id]);
  const [mode, setMode] = useState(null); // 'fulfil' | 'refund'
  const order = itemOf(state.data);
  const money = (cents) => fmt.money(cents, order?.currency);
  const after = () => {
    state.reload(true);
    onChanged();
  };
  const history = order
    ? [
        order.placed_at && `Paid ${fmt.time(order.placed_at)}`,
        order.fulfilled_at && `Fulfilled ${fmt.time(order.fulfilled_at)}`,
        order.refunded_at && `Refunded ${money(order.refunded_cents)} ${fmt.time(order.refunded_at)}`,
        order.cancelled_at && `Cancelled ${fmt.time(order.cancelled_at)}`,
      ].filter(Boolean)
    : [];
  const actions =
    canEdit && order ? (
      <>
        {canRefund(order) && (
          <Btn danger onClick={() => setMode('refund')}>
            Refund
          </Btn>
        )}
        {canFulfil(order) && (
          <Btn primary icon="truck" onClick={() => setMode('fulfil')}>
            Mark as fulfilled
          </Btn>
        )}
      </>
    ) : null;
  return (
    <>
      <Modal title={order ? orderTitle(order) : 'Order'} onClose={onClose} actions={actions}>
        <Load state={state}>
          {() => (
            <>
              <p className="st-history">
                <State order={order} /> {history.length ? history.join(' · ') : 'This order was not paid.'}
              </p>
              <div className="st-block">
                <h3>{`${itemCount(order)} item${itemCount(order) === 1 ? '' : 's'}`}</h3>
                <table className="st-lines">
                  <tbody>
                    {(order.lines || []).map((l, i) => (
                      <tr key={i}>
                        <td>
                          {l.quantity} × {l.name}
                        </td>
                        <td>{money(l.total_cents)}</td>
                      </tr>
                    ))}
                    {Number(order.shipping_cents) > 0 && (
                      <tr>
                        <td>Shipping</td>
                        <td>{money(order.shipping_cents)}</td>
                      </tr>
                    )}
                    {Number(order.tax_cents) > 0 && (
                      <tr>
                        <td>Tax</td>
                        <td>{money(order.tax_cents)}</td>
                      </tr>
                    )}
                    {Number(order.refunded_cents) > 0 && (
                      <tr>
                        <td>Refunded</td>
                        <td>−{money(order.refunded_cents)}</td>
                      </tr>
                    )}
                    <tr className="is-total">
                      <td>Total paid</td>
                      <td>{money(order.total_cents)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="st-block">
                <h3>Buyer</h3>
                <p>{order.buyer_name || 'No name given'}</p>
                <p>{order.buyer_email || 'No e-mail address given.'}</p>
                {addressLines(order.shipping_address).map((line) => (
                  <p key={line}>{line}</p>
                ))}
                <p className="muted">{confirmationWords(order)}</p>
              </div>
              {(order.tracking || order.notes) && (
                <div className="st-block">
                  <h3>Fulfilment</h3>
                  {order.tracking && (
                    <p>
                      {[order.tracking.carrier, order.tracking.number, order.tracking.url && 'Follow the parcel']
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                  {order.notes && <p className="muted">{order.notes}</p>}
                </div>
              )}
            </>
          )}
        </Load>
      </Modal>
      {mode === 'fulfil' && order && (
        <FormModal
          title="Mark as fulfilled"
          hint="The order was sent or handed over. Tracking is optional and is kept on the order."
          yes="Mark as fulfilled"
          start={{}}
          fields={[
            { key: 'carrier', label: 'Carrier', max: 80 },
            { key: 'number', label: 'Tracking number', max: 120 },
            { key: 'url', label: 'Tracking link', max: 2000, placeholder: 'https://' },
            { key: 'note', label: 'Note for your team', type: 'area', rows: 2, max: 5000 },
          ]}
          onClose={() => setMode(null)}
          onSave={async (v) => {
            if (v.url && !/^https?:\/\//.test(v.url)) throw new Error('The tracking link must start with https://');
            const tracking = v.carrier || v.number || v.url ? { carrier: v.carrier, number: v.number, url: v.url } : null;
            try {
              await api.post(`${base}/orders/${seg(order.id)}/fulfil`, { tracking, note: v.note });
            } catch (err) {
              throw new Error(err?.code ? errorWords(err) : 'The order could not be changed. Try again.', { cause: err });
            }
            toast(`Order #${order.number} is marked fulfilled`, 'ok');
            after();
          }}
        />
      )}
      {mode === 'refund' && order && <Refund base={base} order={order} onDone={after} onClose={() => setMode(null)} />}
    </>
  );
}

export function Orders({ base, canEdit }) {
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState(null);
  const list = usePages((page) => api.get(`${base}/orders`, { ...page, ...(status ? { status } : {}) }), [base, status]);
  const filterWords = ORDER_FILTERS.find(([id]) => id === status)?.[1] || 'All orders';
  return (
    <Panel
      flush
      title="Orders"
      hint="What buyers paid for on your site. Open an order to mark it fulfilled once it is sent, or to refund it."
      actions={<Pick label="Show" value={status} onChange={setStatus} options={ORDER_FILTERS.map(([id, label]) => ({ id, label }))} />}
    >
      <Load
        state={list}
        isEmpty={() => !list.rows.length}
        empty={
          status ? (
            <Empty icon="receipt" title={`No orders under "${filterWords}"`}>
              Choose "All orders" to see every paid order.
            </Empty>
          ) : (
            <Empty icon="receipt" title="No orders yet">
              When a buyer pays on your site, the order appears here, you get a notice and the buyer a confirmation e-mail.
            </Empty>
          )
        }
      >
        {() => (
          <>
            <Table
              label="Orders"
              rows={list.rows}
              onRow={(o) => setOpen(o.id)}
              cols={[
                { key: 'who', label: 'Order', render: (o) => <Two title={orderTitle(o)} sub={orderFacts(o, fmt.money)} /> },
                { key: 'state', label: 'State', render: (o) => <State order={o} /> },
                { key: 'when', label: 'Placed', align: 'right', render: (o) => fmt.time(o.placed_at) },
              ]}
            />
            <More list={list} />
          </>
        )}
      </Load>
      {open && <Order base={base} id={open} canEdit={canEdit} onChanged={() => list.reload(true)} onClose={() => setOpen(null)} />}
    </Panel>
  );
}
