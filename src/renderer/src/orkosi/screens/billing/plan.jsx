/**
 * Billing › Plan: the plan in force and what it gives, every limit of the plan with its use (PlanLimits.jsx, from
 * GET /billing/plan-limits), the plans on sale, each product's own subscription, the spending budget and what the
 * plan's allowances have used. Prices, limits and allowances are the server's.
 * Paying is the payment provider's page: it opens in the person's browser and the screen looks again after it.
 * Routes: GET /billing/subscription, /billing/plan-summary, /billing/payment-method, /billing/dashboard/balance,
 * /billing/products, /credits/balance, /pricing, /billing/tiers, /billing/change-plan/preview; POST /billing/change-plan, /billing/resume-subscription, /billing/portal,
 * /billing/payment-method/setup. The tabs' own routes are named in _products.jsx, _budgets.jsx, _meter.jsx, _cancel.jsx.
 */
import { useEffect, useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import {
  Badge,
  Facts,
  Icon,
  Load,
  Loading,
  Modal,
  Out,
  Page,
  Panel,
  Failed,
  Skeleton,
  Tabs,
  fmt,
  toneOf,
  useAct,
  useLoad,
} from '../../kit.jsx';
import { Budgets } from './_budgets.jsx';
import { CancelPlan } from './_cancel.jsx';
import { changeBlocker, changeButton, changeRows } from './_change-words.js';
import { Allowances } from './_meter.jsx';
import { Note, Pick, usePayPage } from './_parts.jsx';
import { Products } from './_products.jsx';
import { cap, cardWords, plural, usd } from './_words.js';
import { Overview } from './r2-acct-plan.jsx';
import { PlanLimits } from '../../PlanLimits.jsx';
import { bumpPlanLimits } from '../../use-plan-limits.js';

import { paidPlan, planOffers, storeOf } from './plan-offers.js';

const TABS = [
  { id: 'plans', label: 'Plans' },
  { id: 'products', label: 'Products' },
  { id: 'budgets', label: 'Budgets' },
  { id: 'meter', label: 'Meter' },
];

async function readPlan() {
  const [sub, summary, card, balance, lines, creditBalance] = await Promise.all([
    api.get('/billing/subscription'),
    api.get('/billing/plan-summary').catch(() => null),
    api.get('/billing/payment-method').catch(() => null),
    api.get('/billing/dashboard/balance').catch(() => null),
    api.get('/billing/products').catch(() => null),
    api.get('/credits/balance').catch(() => null),
  ]);
  return {
    sub: itemOf(sub) || {},
    summary: itemOf(summary),
    card: itemOf(card),
    balance: itemOf(balance),
    lines: itemOf(lines),
    creditBalance: itemOf(creditBalance),
  };
}

export default function Plan() {
  const { params } = useOrkosi();
  const [tab, setTab] = useState(TABS.some((t) => t.id === params?.tab) ? params.tab : 'plans');
  const [turn, setTurn] = useState(0); // counts what makes every tab read again
  const state = useLoad(readPlan, []);
  const [cancel, setCancel] = useState(null); // { product } while "Cancel subscription" is open
  const { run, busy } = useAct();
  const again = async () => {
    await state.reload(true);
    bumpPlanLimits(); // (the plan's limits and their use follow the plan: read again with it)
    setTurn((n) => n + 1);
  };
  const pay = usePayPage(again);
  const sub = state.data?.sub;
  const store = storeOf(sub);
  const live = paidPlan(sub);
  const ending = live && Boolean(sub.cancel_at_period_end);

  // (Danger zone sends here with the question already open)
  useEffect(() => {
    if (params?.cancel) setCancel({ product: null });
  }, [params?.cancel]);

  const keep = async () => {
    if (await run(() => api.post('/billing/resume-subscription', {}), 'Your plan continues.')) again();
  };
  return (
    <Page
      actions={
        <>
          {live && !store && !ending && (
            <button type="button" className="btn btn-sm" onClick={() => setCancel({ product: null })}>
              Cancel subscription
            </button>
          )}
          {ending && !store && (
            <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={keep}>
              Keep my plan
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={again}>
            <Icon name="refresh-cw" /> Refresh
          </button>
        </>
      }
    >
      <Tabs items={TABS} value={tab} onChange={setTab} label="Billing section" />
      {pay.waiting}
      <Load state={state} skeleton={<Skeleton tiles={4} />}>
        {(data) => <Now data={data} ending={ending} live={live} pay={pay} />}
      </Load>
      {tab === 'plans' && sub && !store && <Plans key={`p${turn}`} sub={sub} live={live} pay={pay} onChanged={again} />}
      {tab === 'products' && sub && (
        <Products managed={Boolean(store)} key={`r${turn}`} onChanged={again} onCancel={(id) => setCancel({ product: id })} />
      )}
      {tab === 'budgets' && <Budgets key={`b${turn}`} />}
      {tab === 'meter' && <Allowances key={`m${turn}`} />}
      {cancel && sub && !store && (
        <CancelPlan
          preselect={cancel.product}
          onClose={() => setCancel(null)}
          onDone={() => {
            setCancel(null);
            again();
          }}
        />
      )}
    </Page>
  );
}

/** The plan in force, when it renews, the card that pays. */
function Now({ data, ending, live, pay }) {
  const { sub, summary, card, balance, lines, creditBalance } = data;
  const store = storeOf(sub);
  const ended = !store && !live && sub.paid_ended_at;
  const renews = fmt.date(sub.current_period_end);
  const allowance = sub.credit_allowance;
  const booked = sub.pending_downgrade;
  return (
    <>
      {ending && !store && (
        <Note tone="warn" title={renews ? `Your plan ends on ${renews}.` : 'Your plan ends with this billing period.'}>
          Nothing more is charged. Press Keep my plan to undo it.
        </Note>
      )}
      {ended && (
        <Note tone="warn" title={`Your paid plan ended on ${fmt.date(sub.paid_ended_at)}.`}>
          Pick a plan below to bring your products back.
        </Note>
      )}
      {!store && sub.status === 'past_due' && (
        <Note tone="bad" title="The last payment did not go through.">
          Update your card to keep your plan.
        </Note>
      )}
      {booked && !store && (
        <Note tone="info" title={`A change to ${booked.name || cap(booked.tier || sub.pending_tier)} is booked.`}>
          {`It starts ${fmt.date(booked.effective_at || booked.at) ? `on ${fmt.date(booked.effective_at || booked.at)}` : 'at the end of the billing period'}. Pick your current plan again to keep it.`}
        </Note>
      )}
      {store && (
        <Note tone="info" title={`Manage your plan in ${store.name}`}>
          {store.steps}
        </Note>
      )}
      <Overview
        sub={sub}
        summary={summary}
        card={card}
        balance={balance}
        lines={lines}
        creditBalance={creditBalance}
        live={live}
        ending={ending}
      />
      <PlanLimits />
      <Panel
        title="Subscription"
        actions={
          !store && (
            <>
              <button
                type="button"
                className="btn btn-sm"
                disabled={pay.busy}
                onClick={() => pay.open(() => api.post('/billing/payment-method/setup', { return_to: 'billing' }), 'The card page')}
              >
                {card?.has_payment_method ? 'Change card' : 'Add a card'} in the browser <Icon name="external-link" size={12} />
              </button>
              {sub.stripe_subscription_id && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={pay.busy}
                  onClick={() => pay.open(() => api.post('/billing/portal', {}), 'The billing portal')}
                >
                  Billing portal <Icon name="external-link" size={12} />
                </button>
              )}
            </>
          )
        }
      >
        <Facts
          items={[
            [
              'Status',
              live ? (
                <Badge tone={ending ? 'warn' : toneOf(sub.status)}>{ending ? 'Ends soon' : fmt.words(sub.status)}</Badge>
              ) : (
                'No paid subscription'
              ),
            ],
            ['Billing', live ? ((sub.interval ?? sub.billing_period) === 'year' ? 'Yearly' : 'Monthly') : ''],
            [ending ? 'Ends' : 'Renews', live ? renews : ''],
            store ? ['Managed by', store.name] : ['Card', card?.has_payment_method ? cardWords(card.payment_method) : 'No card on file'],
            [
              'Without a paid plan',
              allowance?.not_on_plan?.length
                ? `${plural(allowance.not_on_plan.length, 'product')}: ${allowance.not_on_plan
                    .slice(0, 4)
                    .map((p) => p.name)
                    .join(', ')}${allowance.not_on_plan.length > 4 ? ' and more' : ''}`
                : '',
            ],
          ]}
        />
      </Panel>
    </>
  );
}

const isCustom = (t) => t.pricing_model === 'custom';

/** The plans on sale. */
function Plans({ sub, live, pay, onChanged }) {
  const { origin } = useOrkosi();
  const current = sub.effective_tier || sub.plan || sub.tier;
  const state = useLoad(async () => {
    const [plans, tiers] = await Promise.all([api.get('/pricing'), api.get('/billing/tiers').catch(() => null)]);
    return planOffers(listOf(plans), plans?.meta, listOf(tiers), current);
  }, [current]);
  const [interval, setPeriod] = useState(sub.interval === 'year' ? 'year' : 'month');
  const [change, setChange] = useState(null); // the plan being looked at
  return (
    <Load state={state}>
      {(plans) => {
        const yearly = plans.some((p) => Number(p.annual_price_cents) > 0);
        const at = plans.findIndex((p) => p.slug === current);
        return (
          <Panel
            title="Available plans"
            hint="Prices are per product. Upgrades apply now, downgrades at period end."
            actions={
              yearly && (
                <Tabs
                  items={[
                    { id: 'month', label: 'Monthly' },
                    { id: 'year', label: 'Yearly' },
                  ]}
                  value={interval}
                  onChange={setPeriod}
                  label="Billing period"
                />
              )
            }
          >
            <div className="bl-plans">
              {plans.map((plan, n) => {
                const isYear = interval === 'year' && Number(plan.annual_price_cents) > 0;
                const mine = plan.slug === current;
                const otherPeriod = mine && live && isYear !== (sub.interval === 'year') && !isCustom(plan);
                return (
                  <article key={plan.slug} className={`bl-plan ${mine ? 'is-mine' : ''}`} aria-label={plan.name}>
                    <header>
                      <h3>{plan.name}</h3>
                      {mine ? <Badge tone="ok">Your plan</Badge> : plan.is_popular ? <Badge tone="info">Popular</Badge> : null}
                    </header>
                    <p className="bl-price">
                      {isYear ? usd(plan.annual_price_cents) : plan.price_label || usd(plan.price_cents)}{' '}
                      {isYear ? (
                        <span className="muted">{plan.sold_by === 'call' ? 'a year' : 'per product a year'}</span>
                      ) : (
                        plan.price_unit_label && <span className="muted">{plan.price_unit_label}</span>
                      )}
                    </p>
                    <p className="muted">
                      {isYear && Number(plan.saves) > 0 ? `Saves ${plan.saves}%. ${plan.credits_label || ''}` : plan.credits_label}
                    </p>
                    <ul>
                      {(plan.features || []).map((f) => (
                        <li key={f}>
                          <Icon name="check" size={12} /> <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                    {plan.sold_by === 'call' ? (
                      <Out href={`${origin}/agency`}>{plan.cta || 'Book a call'}</Out>
                    ) : isCustom(plan) ? (
                      !mine && <Out href={`${origin}/support`}>{plan.cta || 'Contact sales'}</Out>
                    ) : mine && !otherPeriod && !sub.pending_downgrade ? null : Number(plan.price_cents) === 0 ? null : (
                      <button
                        type="button"
                        className={`btn ${plan.is_popular && n > at ? 'btn-primary' : ''}`}
                        onClick={() => setChange({ slug: plan.slug, name: plan.name, interval: isYear ? 'year' : 'month' })}
                      >
                        {mine
                          ? sub.pending_downgrade
                            ? `Keep ${plan.name}`
                            : `Switch to ${isYear ? 'yearly' : 'monthly'} billing`
                          : n > at
                            ? `Choose ${plan.name}`
                            : `Move to ${plan.name}`}
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
            {change && (
              <Change
                change={change}
                pay={pay}
                onClose={() => setChange(null)}
                onChanged={() => {
                  setChange(null);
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

/** What the change does and costs, from the server, before it is pressed. */
function Change({ change, pay, onClose, onChanged }) {
  const { toast } = useOrkosi();
  const state = useLoad(() => api.get('/billing/change-plan/preview', { tier: change.slug, interval: change.interval }), []);
  const [products, setProducts] = useState(null); // asked for only when the server wants to know which product
  const [product, setProduct] = useState('');
  const { run } = useAct();
  const p = itemOf(state.data);
  const blocker = p ? changeBlocker(p) : null;
  const go = async () => {
    const body = { tier: change.slug, interval: change.interval, ...(product ? { customer_app_id: Number(product) } : {}) };
    let which = false;
    const out = await pay.open(
      () =>
        api.post('/billing/change-plan', body).catch((err) => {
          which = err.code === 'PRODUCT_REQUIRED';
          throw err;
        }),
      'The payment page',
    );
    if (which) {
      const lines = await run(() => api.get('/billing/products'));
      if (lines) setProducts(itemOf(lines)?.lines || []);
      return;
    }
    if (!out) return;
    if (out.url) return onClose();
    toast(
      out.effective === 'at_period_end'
        ? `${change.name} is booked for the end of the period.`
        : out.direction === 'undo_downgrade'
          ? `You stay on ${change.name}.`
          : `You are on ${change.name}.`,
      'ok',
    );
    onChanged();
  };
  return (
    <Modal
      title={`Change to ${change.name}?`}
      onClose={onClose}
      onSubmit={go}
      yes={p ? changeButton(p) : 'Confirm'}
      busy={pay.busy}
      disabled={!p || Boolean(blocker) || Boolean(products && !product)}
    >
      {state.error ? (
        <Failed error={state.error} onRetry={state.reload} />
      ) : !p ? (
        <Loading words="Working out what this change means for you…" />
      ) : null}
      {p && (
        <>
          <Facts items={changeRows(p)} />
          {Array.isArray(p.summary) && p.summary.length > 0 && <p className="muted">{p.summary.join(' ')}</p>}
          {blocker && <Note tone="warn">{blocker}</Note>}
          {products && (
            <Pick
              label="Which product is this plan for?"
              value={product}
              onChange={setProduct}
              options={[['', 'Which product is this plan for?'], ...products.map((l) => [String(l.customer_app_id), l.name])]}
            />
          )}
        </>
      )}
    </Modal>
  );
}
