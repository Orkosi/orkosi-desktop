/**
 * Analytics › Revenue — what the product sold, read from the person's own Stripe account: this month, what recurs,
 * who pays, the last twelve months, and which visits the paying customers came from. Until money can come in, the
 * steps that are left, each with its door.
 *
 *   GET /api/customer-apps/:appId/insights/revenue
 *   (by source: _revenue-sources.jsx)
 */
import { useEffect, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Loading, Page, Panel, Stats, fmt, useLoad } from '../../kit.jsx';
import { PAGES } from '../../nav.js';
import { withApp } from './_parts.jsx';
import { Plot } from './_plot.jsx';
import { BySource } from './_revenue-sources.jsx';
import { monthWords } from './_words.js';

const NO_ACCOUNT = 'Connect Stripe to see your income, MRR and paying customers here.';
const SILENT = 'Stripe did not answer. The figures will be back on the next refresh.';
/** An account that is there and cannot take a payment, in a few words. */
const WAITING = {
  onboarding: 'Stripe account opened, form not finished',
  in_review: 'Under review by Stripe',
  restricted: 'Payments paused by Stripe',
  reconnect: 'This Stripe account must be connected again',
  keys_pending: 'Stripe keys saved, your product has not received them',
  stopping: 'Payments are stopping, your site is restarting without your Stripe keys',
};
const DOORS = { not_connected: 'Connect Stripe', onboarding: 'Finish in Stripe', reconnect: 'Connect Stripe' };

/** Whether customers can pay, in a word. "Connected" is said only when they can. */
function paymentsOf(stripe = {}, income = {}) {
  const connected = Boolean(stripe?.connected);
  const canPay = typeof stripe?.can_pay === 'boolean' ? stripe.can_pay : connected;
  const state = stripe?.state || (connected ? 'enabled' : 'not_connected');
  const door = canPay ? 'Manage Stripe' : DOORS[state] || 'Manage Stripe';
  if ((connected && !canPay) || state === 'stopping')
    return { words: WAITING[state] || 'Customers cannot pay yet', tone: 'warn', hint: stripe.sentence, door };
  if (!connected) return { words: 'Not connected', hint: stripe?.sentence || NO_ACCOUNT, door };
  if (income?.status === 'error') return { words: 'Connected, not answering', tone: 'warn', hint: SILENT, door };
  return { words: canPay && stripe.test_mode ? 'Test cards only' : 'Connected', tone: 'ok', hint: stripe.account_id, door };
}

const doorOf = (section) => PAGES.find((p) => p.path === section && p.scope === 'product')?.id;

/** What is left before the first payment. A step without a yes or a no waits for the one before it. */
function EarningSteps({ steps }) {
  const { go, page } = useOrkosi();
  return (
    <Panel title="Steps to start earning" hint="Each step reads its saved state. Finish them and this page fills with your money." flush>
      <ul className="ok-rows">
        {steps.map((s) => {
          const to = doorOf(s.section);
          return (
            <li key={s.key}>
              <div className="ok-row">
                <Icon name={s.done ? 'check' : 'circle'} />
                <span className="ok-row-words">
                  <span className={`ok-row-title ${s.done ? 'an-done' : ''}`}>{s.label}</span>
                  <span className="muted">{s.hint}</span>
                </span>
                <span className="ok-row-right">
                  {s.done ? (
                    <Badge tone="ok">Done</Badge>
                  ) : (
                    to &&
                    to !== page?.id && (
                      <button type="button" className="btn btn-sm" onClick={() => go(to)}>
                        {s.cta}
                      </button>
                    )
                  )}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function Income({ income, door }) {
  const months = (income?.monthly_12m || []).map((m) => ({ month: m.month, cents: Number(m.cents) || 0 }));
  const total = months.reduce((n, m) => n + m.cents, 0);
  if (months.some((m) => m.cents))
    return (
      <Panel title="Income" hint={`Net income per month. ${fmt.money(total, income.currency)} in the last 12 months.`}>
        <Plot
          rows={months}
          x="month"
          kind="bars"
          series={[{ key: 'cents', label: 'Income', write: (v) => fmt.money(v, income.currency) }]}
          words={monthWords}
          // (the scale has no room for cents; the month pointed at is told in full)
          write={(v) => fmt.money(v, income.currency).replace(/[.,]00(?=\D*$)/, '')}
          height={240}
          label="Net income per month, last 12 months"
        />
      </Panel>
    );
  const status = income?.status;
  return (
    <Panel title="Income" hint="Net income per month, last 12 months">
      <Empty
        icon="badge-dollar-sign"
        title={status === 'ok' ? 'No income yet' : status === 'error' ? 'Stripe did not answer' : 'Connect Stripe'}
        action={status !== 'ok' && door}
      >
        {status === 'ok'
          ? 'Your payments will be charted here month by month.'
          : status === 'error'
            ? SILENT
            : 'Your income appears once Stripe is connected.'}
      </Empty>
    </Panel>
  );
}

function Money({ data, base }) {
  const { go } = useOrkosi();
  const { income, stripe, steps = [] } = data;
  if (data.payments?.enabled === false)
    return (
      <Panel>
        <Empty
          icon="landmark"
          title="Payments are off for this product"
          action={
            <button type="button" className="btn btn-sm" onClick={() => go('payments')}>
              Payments settings
            </button>
          }
        >
          This product does not take payments, so there is no revenue to show. Turn payments on when you are ready to charge your customers.
        </Empty>
      </Panel>
    );
  const ok = income?.status === 'ok';
  const pay = paymentsOf(stripe, income);
  const figure = (value, hint) =>
    ok ? { value, hint } : income?.status === 'error' ? { value: 'Unavailable', hint: SILENT } : { value: 'No account', hint: NO_ACCOUNT };
  const door = (
    <button type="button" className="btn btn-sm" onClick={() => go('payments')}>
      {pay.door}
    </button>
  );
  const left = steps.filter((s) => s.done !== true);
  return (
    <>
      <Stats
        items={[
          {
            label: 'Income this month',
            ...figure(fmt.money(income?.month_cents, income?.currency), 'Net income this month'),
            tone: ok && Number(income.month_cents) > 0 ? 'ok' : undefined,
          },
          { label: 'Monthly recurring revenue', ...figure(fmt.money(income?.mrr_cents, income?.currency), 'From active subscriptions') },
          { label: 'Paying customers', ...figure(fmt.num(income?.paying_customers), 'Customers with an active subscription') },
        ]}
      />
      <Panel title="Stripe" actions={door}>
        <div className="row">
          <Badge tone={pay.tone}>{pay.words}</Badge> <span className="muted">{pay.hint}</span>
        </div>
      </Panel>
      {left.length > 0 && <EarningSteps steps={steps} />}
      <Income income={income} door={door} />
      <BySource base={base} />
    </>
  );
}

function Revenue({ base }) {
  const read = useLoad(() => api.get(`${base}/revenue`), [base]);
  const [asked, setAsked] = useState(0);
  // the first read of a large Stripe account takes a while: the server says so and is asked again, not blamed
  const reading = itemOf(read.data)?.income?.status === 'reading';
  const { reload } = read;
  useEffect(() => {
    if (!reading) return undefined;
    const timer = setTimeout(() => reload(true).then(() => setAsked((n) => n + 1)), 3000);
    return () => clearTimeout(timer);
  }, [reading, asked, reload]);
  return (
    <Page hint="What this product sold, read from your Stripe account. Other sales on the same account are not counted.">
      {reading ? (
        <Loading words="Reading your Stripe account…" />
      ) : (
        <Load state={read}>{(body) => <Money data={itemOf(body)} base={base} />}</Load>
      )}
    </Page>
  );
}

export default withApp(Revenue);
