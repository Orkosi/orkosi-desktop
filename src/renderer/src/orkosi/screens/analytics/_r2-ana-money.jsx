/**
 * _r2-ana-money.jsx — Revenue › the money as it moves: the product's latest payments (what was paid, refunded or
 * disputed, by whom) and its subscriptions in three groups — running, new in the last 30 days, ending when the paid
 * period ends — read from the product's own Stripe account. Shown only when an account is connected: the routes
 * refuse otherwise. A list the server cut says so.
 *
 *   GET /api/customer-apps/:appId/seller-payments/payments?days=30
 *   GET /api/customer-apps/:appId/seller-payments/subscriptions
 */
import { api, listOf } from '../../api.js';
import { Badge, Load, Panel, Skeleton, StatusBadge, Table, fmt, useLoad } from '../../kit.jsx';
import { Note } from './_parts.jsx';
import { plural } from './_words.js';
import { paymentsFacts, subscriptionGroups } from './r2-ana-model.js';
import './r2-ana.css';

const DAYS = 30;

/** The customer of a payment or a subscription: their name over their e-mail, or "the customer". */
const Who = ({ customer }) => {
  const name = customer?.name || customer?.email || 'The customer';
  return (
    <span className="r2a-who">
      <strong>{name}</strong>
      {customer?.name && customer?.email && <span className="muted">{customer.email}</span>}
    </span>
  );
};

function Payments({ appId }) {
  const read = useLoad(() => api.get(`/customer-apps/${appId}/seller-payments/payments`, { days: DAYS }), [appId]);
  return (
    <Panel title="Latest payments" hint={`What was paid in the last ${DAYS} days, newest first`} flush>
      <Load state={read} skeleton={<Skeleton rows={4} cols={4} />}>
        {(body) => {
          const rows = listOf(body);
          const sums = paymentsFacts(rows);
          return (
            <>
              <Table
                label="Latest payments"
                rows={rows.slice(0, 10)}
                keyOf={(p) => p.id}
                empty={`No payment in the last ${DAYS} days. Payments appear here the moment a customer pays.`}
                cols={[
                  { key: 'paid_at', label: 'When', render: (p) => fmt.time(p.paid_at) },
                  { key: 'customer', label: 'Customer', render: (p) => <Who customer={p.customer} /> },
                  { key: 'description', label: 'For', render: (p) => p.description || <span className="muted">No description</span> },
                  {
                    key: 'amount',
                    label: 'Amount',
                    align: 'right',
                    render: (p) => (
                      <>
                        {fmt.money(p.amount, p.currency)}
                        {p.disputed && <Badge tone="bad">Disputed</Badge>}
                        {Number(p.amount_refunded) > 0 && (
                          <Badge tone="warn">
                            {Number(p.amount_refunded) >= Number(p.amount)
                              ? 'Refunded'
                              : `${fmt.money(p.amount_refunded, p.currency)} back`}
                          </Badge>
                        )}
                      </>
                    ),
                  },
                ]}
              />
              {sums.length > 0 && (
                <p className="r2a-foot muted an-pager">
                  {sums
                    .map(
                      (s) =>
                        `${plural(s.count, 'payment')}, ${fmt.money(s.gross, s.currency)}${s.refunded ? ` (${fmt.money(s.refunded, s.currency)} refunded)` : ''}`,
                    )
                    .join(' · ')}
                  {body?.meta?.truncated && ' · The oldest payments of the window are not in this list.'}
                </p>
              )}
            </>
          );
        }}
      </Load>
    </Panel>
  );
}

const SUB_WORDS = { active: 'Running', trialing: 'On trial', past_due: 'Payment late', unpaid: 'Unpaid', paused: 'Paused' };

function Subscriptions({ appId }) {
  const read = useLoad(() => api.get(`/customer-apps/${appId}/seller-payments/subscriptions`), [appId]);
  return (
    <Panel title="Subscriptions" hint="Running now, begun in the last 30 days, and ending when the paid period ends">
      <Load state={read} skeleton={<Skeleton rows={4} cols={4} />}>
        {(body) => {
          const rows = listOf(body);
          const g = subscriptionGroups(rows, { days: DAYS });
          if (!rows.length)
            return (
              <p className="ok-none muted">
                No subscription yet. Recurring plans your customers take appear here, with their next renewal.
              </p>
            );
          const group = (label, n, hint) => (
            <div className="r2a-group">
              <span className="muted">{label}</span>
              <strong>{fmt.num(n)}</strong>
              <span className="muted">{hint}</span>
            </div>
          );
          return (
            <div className="an-stack">
              <div className="r2a-groups">
                {group('Running', g.running.length, 'Charging on schedule')}
                {group(
                  'New',
                  g.fresh.length,
                  g.unknownStart ? `In ${DAYS} days; ${plural(g.unknownStart, 'start')} unknown` : `Begun in the last ${DAYS} days`,
                )}
                {group('Ending', g.ending.length, 'Lost when the paid period ends')}
              </div>
              <Table
                label="Subscriptions"
                rows={rows.slice(0, 10)}
                keyOf={(s) => s.id}
                cols={[
                  { key: 'customer', label: 'Customer', render: (s) => <Who customer={s.customer} /> },
                  { key: 'plan', label: 'Plan', render: (s) => s.plan || <span className="muted">No plan name</span> },
                  {
                    key: 'amount',
                    label: 'Amount',
                    align: 'right',
                    render: (s) =>
                      s.amount === null || s.amount === undefined ? (
                        <span className="muted">Several prices</span>
                      ) : (
                        `${fmt.money(s.amount, s.currency)}${s.interval ? ` a ${s.interval}` : ''}`
                      ),
                  },
                  {
                    key: 'status',
                    label: 'State',
                    render: (s) =>
                      s.cancel_at_period_end ? (
                        <Badge tone="warn">Ends {fmt.date(s.current_period_end)}</Badge>
                      ) : (
                        <StatusBadge status={s.status} label={SUB_WORDS[s.status]} />
                      ),
                  },
                  {
                    key: 'current_period_end',
                    label: 'Renews',
                    render: (s) => (s.cancel_at_period_end ? <span className="muted">Not again</span> : fmt.date(s.current_period_end)),
                  },
                ]}
              />
              {body?.meta?.truncated && (
                <Note>The account holds more subscriptions than one read covers. The oldest are not in this list.</Note>
              )}
            </div>
          );
        }}
      </Load>
    </Panel>
  );
}

/** Both panels, each as wide as the page (their tables need the room); `appId` is the app whose Stripe account answers. */
export function MoneyMoves({ appId }) {
  return (
    <>
      <Payments appId={appId} />
      <Subscriptions appId={appId} />
    </>
  );
}
