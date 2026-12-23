/**
 * The Revenue widget of Home › Widgets, as the website's MoneySection and RevenueRailMeter: the recurring revenue
 * first (or what stands in its way), the income of the month and the customers, the sales by month, the steps to
 * the first money with their bar, and what went through Orkosi's Stripe rail against its limit.
 *
 *   GET …/insights/revenue   stripe, payments, income, steps, mrr_cents
 *   GET …/stripe/status      rail (drawn only for an account opened from Orkosi)
 */
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Chart, Facts, Icon, Load, Meter, Panel, fmt, useLoad } from '../../kit.jsx';
import { pageOf } from './_words.js';
import { railMeter, revenueFigure, stepsProgress } from './r2-home-revenue.js';

/** What the product took through Orkosi's rail, against the plan's lifetime limit. */
function Rail({ base }) {
  const { go } = useOrkosi();
  const read = useLoad(() => api.get(`${base}/stripe/status`), [base]);
  const rail = railMeter(itemOf(read.data));
  if (!rail) return null;
  const usd = (cents) => fmt.money(cents, 'USD');
  return (
    <div className="ok-stack" data-testid="r2-rail" data-capped={rail.capped ? 'true' : 'false'}>
      <strong className="r2-small">Payments through Orkosi</strong>
      {!rail.allowed ? (
        <p className="muted r2-small">
          <Icon name="lock" size={11} /> Taking payments through Orkosi's Stripe rail is included in every paid plan.{' '}
          <button type="button" className="hm-link" onClick={() => go('plan')}>
            See paid plans
          </button>
        </p>
      ) : rail.unlimited ? (
        <p className="muted r2-small">{usd(rail.used)} taken so far. No limit on this account.</p>
      ) : (
        <>
          <div className="row between r2-small">
            <span>Revenue</span>
            <span className="muted">
              {usd(rail.used)} of {usd(rail.cap)}
            </span>
          </div>
          <Meter value={rail.used} of={rail.cap} />
          {rail.held > 0 && <p className="muted r2-small">{usd(rail.held)} held by open checkouts.</p>}
          <p className="muted r2-small">
            {rail.capped
              ? 'The limit is reached: checkout is paused until you connect your own Stripe keys.'
              : `${usd(rail.left)} left before the limit. Connect your own Stripe keys and there is none.`}
          </p>
        </>
      )}
    </div>
  );
}

/** @param {{ base: string }} props */
export function Revenue({ base }) {
  const { go } = useOrkosi();
  // (the first read of a large account takes longer than the server waits: it says "reading", and is asked again)
  const read = useLoad(() => api.get(`${base}/insights/revenue`), [base], { every: 30000 });
  return (
    <Panel
      title="Revenue & first money"
      actions={
        <button type="button" className="btn btn-sm" onClick={() => go('analytics-revenue')}>
          Details
        </button>
      }
    >
      <Load state={read}>
        {(body) => {
          const r = itemOf(body) || {};
          const income = r.income || {};
          const figure = revenueFigure(r);
          const steps = r.steps || [];
          const progress = stepsProgress(steps);
          const amount = (cents) => (cents === null || cents === undefined ? null : fmt.money(cents, income.currency));
          return (
            <div className="ok-stack">
              <div data-testid="r2-revenue" data-connected={figure.connected ? 'true' : 'false'} data-state={figure.state}>
                <p className="hm-big">{figure.mrr !== null ? fmt.money(figure.mrr, figure.currency) : '—'}</p>
                <p className="muted r2-small">{figure.caption}</p>
                {!figure.connected && (
                  <div className="row r2-links">
                    {figure.sentence && <span className="muted r2-small">{figure.sentence}</span>}
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => go('payments')}>
                      {figure.cta}
                    </button>
                  </div>
                )}
              </div>
              {income.status === 'ok' ? (
                <Facts
                  items={[
                    ['Sales this month', amount(income.month_cents)],
                    ['Paying customers', income.paying_customers === null ? null : fmt.num(income.paying_customers)],
                  ]}
                />
              ) : (
                income.status === 'reading' && <p className="muted">Your payment account is being read. The figures come in a moment.</p>
              )}
              {income.monthly_12m?.length > 0 && (
                <Chart
                  label="Sales by month"
                  height={140}
                  kind="bars"
                  format={(v) => fmt.money(v, income.currency)}
                  series={[{ label: 'Sales', points: income.monthly_12m.map((m) => ({ x: `${m.month}-01`, y: m.cents })) }]}
                />
              )}
              {steps.length > 0 && (
                <div className="ok-stack" data-testid="r2-money-steps" data-done={progress.done} data-total={progress.total}>
                  <div className="row between r2-small">
                    <strong>Steps to your first money</strong>
                    <span className="muted">
                      {progress.complete ? 'Everything is in place: your product is earning' : `${progress.done} of ${progress.total} done`}
                    </span>
                  </div>
                  <Meter value={progress.done} of={progress.total} tone="ok" />
                  <ul className="hm-points r2-money-steps">
                    {steps.map((step) => (
                      <li key={step.key}>
                        <Icon name={step.done === true ? 'circle-check' : step.done === null ? 'loader-circle' : 'circle'} size={13} />
                        <span>
                          {step.label}
                          {!step.done && step.hint && <span className="muted hm-small"> {step.hint}</span>}
                        </span>
                        {!step.done && step.cta && pageOf(step.section) && (
                          <button type="button" className="hm-link" onClick={() => go(pageOf(step.section))}>
                            {step.cta}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <Rail base={base} />
            </div>
          );
        }}
      </Load>
    </Panel>
  );
}
