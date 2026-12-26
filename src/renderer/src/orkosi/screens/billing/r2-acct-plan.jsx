/**
 * r2-acct-plan.jsx — the Plan overview as the website's Billing overview: four tiles (the credit balance with its
 * worth and what was received, what the current window used and since when, the plan built from every product's
 * own line, the card that pays) and what the plan allows (products on a paid plan, agent tasks open against the
 * plan's number, as a meter). Every figure is the server's; r2-acct-plan.js works out the words.
 * Routes: GET /credits/balance, /billing/dashboard/balance, /billing/products, /billing/plan-summary,
 * /billing/payment-method (read by plan.jsx, handed in).
 */
import { Icon, Meter, Panel, Stats, fmt } from '../../kit.jsx';
import { count, creditsOf, credits, usd } from './_words.js';
import { balanceFigures, openTasksRow, periodUsedCents, planTile, productsRow, usedWindow } from './r2-acct-plan.js';
import { storeOf } from './plan-offers.js';
import './r2-acct.css';

/** When the window began: the minute a plan's period began, in the reader's time; the first of the month in UTC. */
function since(from, kind) {
  if (kind === 'subscription') return fmt.time(from);
  const d = new Date(from);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

const tone = (t) => (t === 'muted' ? undefined : t);

/** The four tiles of the overview. */
export function Overview({ sub, summary, card, balance, lines, creditBalance, live, ending }) {
  const bal = balanceFigures(creditBalance);
  const used = usedWindow(balance, since);
  const usedCents = periodUsedCents(balance);
  const usedCredits = creditsOf(usedCents, bal.perDollar);
  const store = storeOf(sub);
  const plan = store
    ? { value: sub.tier_name || fmt.words(sub.tier || sub.plan), hint: store.name }
    : planTile(sub, lines, { live, ending }, { date: fmt.date, money: usd });
  const pm = card?.payment_method;
  const unknown = { value: '—', hint: 'The server did not say' };
  const items = [
    bal.balanceCents === null
      ? { label: 'Credit balance', ...unknown }
      : {
          label: 'Credit balance',
          value: bal.balanceCredits === null ? usd(bal.balanceCents) : count(bal.balanceCredits),
          hint:
            [
              bal.balanceCredits === null ? null : `Worth ${usd(bal.balanceCents)}`,
              bal.receivedCredits === null ? null : `${credits(bal.receivedCredits)} received to date`,
            ]
              .filter(Boolean)
              .join(' · ') || 'One pool for the whole company',
        },
    usedCents === null
      ? { label: used.label, ...unknown }
      : { label: used.label, value: usedCredits === null ? usd(usedCents) : count(usedCredits), hint: used.hint },
    { label: 'Plan', value: plan.value, hint: plan.hint, tone: tone(plan.tone) },
    store
      ? { label: 'Plan billing', value: store.name, hint: ending ? 'Ends at period end' : fmt.words(sub.status) }
      : pm
        ? {
            label: 'Payment method',
            value: `${fmt.words(pm.brand || pm.card_brand) || 'Card'} ···· ${pm.last4 || pm.card_last4 || ''}`,
            hint: pm.exp_month && pm.exp_year ? `Expires ${String(pm.exp_month).padStart(2, '0')}/${pm.exp_year}` : '',
          }
        : {
            label: 'Payment method',
            value: card?.owners_card ? 'Handled by the workspace owner' : 'No card on file',
            hint: card?.owners_card
              ? 'An owner or admin pays for plans and credits'
              : 'Added when you pick a plan, or when you save your card during a top-up',
          },
  ];
  return (
    <div className="ok-stack" data-testid="plan-overview">
      <Stats items={items} />
      <Allowed summary={summary} allowance={sub?.credit_allowance} />
    </div>
  );
}

/** What the plan allows: the products, and the agent tasks open against the plan's number. */
function Allowed({ summary, allowance }) {
  const products = productsRow(summary, allowance);
  const tasks = openTasksRow(summary?.usage?.open_tasks);
  if (!summary?.usage) return null;
  return (
    <Panel title="What your plan allows" hint="The numbers are your plan's. Credits pay for the work itself." label="What your plan allows">
      <div className="ra-rows">
        <Row icon="building-2" label="Products" figure={products.current === null ? '—' : count(products.current)} testid="plan-products">
          <p>One product per subscription: each product has its own, at the price of its own plan. They are listed under Products.</p>
          {products.lines.map((l) => (
            <p key={l}>{l}</p>
          ))}
        </Row>
        <Row
          icon="list-todo"
          label="Agent tasks open"
          figure={
            tasks.limit === null
              ? count(tasks.open)
              : tasks.open > tasks.limit
                ? `${count(tasks.open)} open, limit ${count(tasks.limit)}`
                : `${count(tasks.open)} / ${count(tasks.limit)}`
          }
          share={tasks.share}
          testid="plan-open-tasks"
        >
          {tasks.lines.map((l) => (
            <p key={l}>{l}</p>
          ))}
        </Row>
      </div>
    </Panel>
  );
}

function Row({ icon, label, figure, share = null, testid, children }) {
  return (
    <div className="ra-row" data-testid={testid}>
      <div className="ra-row-head">
        <span className="ra-row-label">
          <Icon name={icon} size={14} /> {label}
        </span>
        <strong>{figure}</strong>
      </div>
      {share !== null && <Meter value={share} of={1} />}
      <div className="ra-row-words muted">{children}</div>
    </div>
  );
}
