/**
 * _r2-integ-pay-dash.jsx — the dashboard over the money of the product's own customers, above the five lists: six
 * figures with their state (problems, what came in, what went back, subscriptions, links, codes) and the bars of
 * what came in per day, week or month of the chosen period. Every figure comes from the lists the server answers
 * (_r2-integ-pay-dash.js); a list the server refused says "Not read", never 0.
 *
 *   GET …/seller-payments/payments?days=   …/subscriptions   …/links?limit=20   …/promo-codes?limit=20
 */
import { useEffect, useRef, useState } from 'react';
import { api, listOf } from '../../api.js';
import { Chart, Icon, Meter, Skeleton, Stats, fmt, useLoad } from '../../kit.jsx';
import { PAYMENT_DAYS } from './_pay-model.js';
import * as F from './_r2-integ-pay-dash.js';
import { Choice } from './_app.jsx';
import './r2-integ.css';

/** The period buttons: the server's day counts with short words (a visible choice, not a hidden option list). */
const PERIOD_WORDS = { 30: '30 days', 90: '90 days', 365: 'A year' };
const PERIODS = PAYMENT_DAYS.map((d) => ({ id: d.value, label: PERIOD_WORDS[d.value] || d.label }));

const NOT_READ = { value: 'Not read', hint: 'Stripe did not answer', tone: 'warn' };
const plural = (n, one, many = `${one}s`) => `${fmt.num(n)} ${n === 1 ? one : many}`;

/** One tile: the figure of a list that arrived, "Not read" for one that was refused. */
const tile = (label, state, make) => ({ label, ...(state.error ? NOT_READ : make(state.data)) });

function figures({ watch, paid, subs, links, promos, money }) {
  return [
    tile('Money problems', watch, (body) => {
      const f = F.problemsFigure(body);
      return { value: fmt.num(f.total), hint: f.hint, tone: f.urgent ? 'bad' : f.unread.length ? 'warn' : 'ok' };
    }),
    tile('Came in', paid, (body) => {
      const f = F.paymentsFigure(body);
      const sum = F.sumText(f.sums, money);
      if (!f.count) return { value: 'None', hint: 'no payment in this period' };
      return {
        value: sum && F.oneCurrency(f.sums) ? sum : plural(f.count, 'payment'),
        hint: [sum && !F.oneCurrency(f.sums) ? sum : plural(f.count, 'payment'), f.truncated && 'more in Stripe']
          .filter(Boolean)
          .join(', '),
      };
    }),
    tile('Went back', paid, (body) => {
      const f = F.refundedFigure(body);
      if (!f.count) return { value: 'None', hint: 'no refund in this period' };
      return { value: F.sumText(f.sums, money) || plural(f.count, 'refund'), hint: `${plural(f.count, 'payment')} refunded` };
    }),
    tile('Subscriptions', subs, (body) => {
      const f = F.subscriptionsFigure(body);
      const notes = [f.late && `${f.late} late`, f.ending && `${f.ending} ending`, f.truncated && 'more in Stripe'].filter(Boolean);
      return {
        value: fmt.num(f.count),
        hint: notes.length ? notes.join(', ') : f.count ? 'all running' : 'none yet',
        tone: f.late ? 'warn' : undefined,
      };
    }),
    tile('Payment links on', links, (body) => {
      const f = F.linksFigure(body);
      return {
        value: F.ofText(f.on, f.read, f.more),
        hint: f.paid ? `paid ${fmt.num(f.paid)}${f.paidCapped ? ' or more' : ''} times` : 'not paid yet',
      };
    }),
    tile('Promo codes on', promos, (body) => {
      const f = F.promosFigure(body);
      return { value: F.ofText(f.on, f.read, f.more), hint: f.used ? `used ${fmt.num(f.used)} times` : 'not used yet' };
    }),
  ];
}

function CameIn({ paid, days, money }) {
  if (paid.error) return <p className="ok-none muted">The payments could not be read, so there is nothing to draw.</p>;
  if (paid.data === undefined) return <Skeleton height={180} />;
  const rows = listOf(paid.data);
  const drawn = F.paymentsByPeriod(rows, Number(days));
  if (!rows.length) return <p className="ok-none muted">No payment in this period. Choose a longer period to look further back.</p>;
  if (!drawn) return <p className="ok-none muted">Payments in more than one currency cannot be drawn on one scale.</p>;
  const cur = drawn.currency;
  return (
    <>
      <Chart
        kind="bars"
        height={180}
        label={`What came in per ${drawn.bucket}`}
        series={[{ label: `Per ${drawn.bucket}`, points: drawn.points }]}
        format={(v) => money(Math.round(v), cur)}
      />
      {paid.data.meta?.truncated && (
        <p className="muted r2i-small">
          The list this is drawn from was cut: there are more payments in this period, in your Stripe dashboard.
        </p>
      )}
    </>
  );
}

/** The Connect rail's limit as a meter: what was sold through it against the plan's cap, and what is left. */
export function RailMeter({ rail }) {
  const f = F.railFigure(rail);
  if (!f) return null;
  const usd = (cents) => fmt.money(cents, 'USD');
  return (
    <div className="r2i-meter" data-testid="rail-meter">
      <div className="r2i-meter-words">
        <span>
          <strong>{usd(f.sold)}</strong> <span className="muted">sold through Orkosi&apos;s payment rail</span>
        </span>
        <span className={f.capped ? 'is-bad' : 'muted'}>{f.capped ? 'Limit reached' : `${usd(f.left)} left of ${usd(f.cap)}`}</span>
      </div>
      <Meter value={f.sold} of={f.cap} tone={f.capped ? 'bad' : undefined} />
      <p className="muted r2i-small">
        {f.capped
          ? 'The checkout is paused and renewals are not charged until you switch to your own Stripe keys, which have no limit.'
          : 'Past the limit the checkout pauses. Your own Stripe keys have no limit.'}
      </p>
    </div>
  );
}

/**
 * @param {{ seller: { base: string, money: Function }, watch: ReturnType<typeof useLoad>, version: number }} props
 *   `version` goes up when a list below changed (a refund, a link made): the figures are read again, quietly.
 */
export function Dashboard({ seller, watch, version }) {
  const { base, money } = seller;
  const [days, setDays] = useState(PAYMENT_DAYS[1].value);
  const paid = useLoad(() => api.get(`${base}/payments`, { days }), [base, days]);
  const subs = useLoad(() => api.get(`${base}/subscriptions`), [base]);
  const links = useLoad(() => api.get(`${base}/links`, { limit: 20 }), [base]);
  const promos = useLoad(() => api.get(`${base}/promo-codes`, { limit: 20 }), [base]);
  const again = useRef(null);
  again.current = () => [paid, subs, links, promos].forEach((s) => s.reload(true));
  const first = useRef(version);
  useEffect(() => {
    if (version !== first.current) again.current();
  }, [version]);
  const all = [watch, paid, subs, links, promos];
  const reading = all.some((s) => s.data === undefined && !s.error);
  return (
    <div className="r2i-dash" data-state={reading ? 'loading' : 'data'}>
      <div className="r2i-dash-head">
        <span className="muted">
          <Icon name="chart-column" size={14} /> The figures of the lists below, read from Stripe.
        </span>
        <Choice label="Period" items={PERIODS} value={days} onChange={setDays} />
      </div>
      {reading ? <Skeleton tiles={6} /> : <Stats items={figures({ watch, paid, subs, links, promos, money })} />}
      <div className="r2i-chart">
        <h3>What came in</h3>
        <CameIn paid={paid} days={days} money={money} />
      </div>
    </div>
  );
}
