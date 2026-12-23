/**
 * Billing › Credits & usage: the balance and what holds a part of it, buying a pack (the payment provider's page, in
 * the person's browser), the automatic refill, and where the credits went: by day, by kind of work, by model, by
 * product, by task, and every movement of the ledger.
 * Routes: GET /credits/balance, /billing/credits, /billing/subscription, /billing/checkout/verify; the buying,
 * refill and list routes are named in _buy.jsx, _refill.jsx and _credit-lists.jsx.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, Load, Page, Panel, Rows, Skeleton, Stats, Tabs, fmt, useLoad } from '../../kit.jsx';
import { Buy } from './_buy.jsx';
import { History, PerTask, Transactions } from './_credit-lists.jsx';
import { Note, usePayPage } from './_parts.jsx';
import { Refill } from './_refill.jsx';
import { count, creditsOf, usd, usedWords } from './_words.js';
import { AiUsage } from './r2-acct-ai.jsx';
import { Usage } from './r2-acct-usage.jsx';

const TABS = [
  { id: 'usage', label: 'Usage' },
  { id: 'ai', label: 'AI usage' },
  { id: 'history', label: 'Credit history' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'tasks', label: 'Per task' },
];
const LISTS = { usage: Usage, ai: AiUsage, history: History, transactions: Transactions, tasks: PerTask };

async function read() {
  const [balance, buckets, sub] = await Promise.all([
    api.get('/credits/balance'),
    api.get('/billing/credits').catch(() => null),
    api.get('/billing/subscription').catch(() => null),
  ]);
  return { balance: itemOf(balance) || {}, buckets: itemOf(buckets) || {}, buy: itemOf(sub)?.credit_purchase || null };
}

export default function Credits() {
  const { params } = useOrkosi();
  const state = useLoad(read, []);
  const [tab, setTab] = useState(LISTS[params?.tab] ? params.tab : 'usage');
  const [turn, setTurn] = useState(0);
  const pay = usePayPage(async (sessionId) => {
    // (the payment is asked after by its own number, so the credits are there without waiting for the provider's word)
    if (sessionId) await api.get('/billing/checkout/verify', { session_id: sessionId }).catch(() => null);
    await again();
  });
  const again = async () => {
    await state.reload(true);
    setTurn((n) => n + 1);
  };
  const List = LISTS[tab];
  return (
    <Page
      actions={
        <button type="button" className="btn btn-sm" onClick={again}>
          <Icon name="refresh-cw" /> Refresh
        </button>
      }
    >
      {pay.waiting}
      <Load state={state} skeleton={<Skeleton tiles={4} />}>
        {(data) => (
          <>
            <Balance {...data} />
            <Buy key={`b${turn}`} gate={data.buy} pay={pay} />
            <Refill key={`r${turn}`} gate={data.buy} pay={pay} />
            <Tabs items={TABS} value={tab} onChange={setTab} label="Where the credits went" />
            <List key={`${tab}${turn}`} perDollar={data.balance.credits_per_dollar} />
          </>
        )}
      </Load>
    </Page>
  );
}

function Balance({ balance, buckets }) {
  const { go } = useOrkosi();
  const rate = balance.credits_per_dollar;
  const held = Number(balance.reserved?.reserved_cents) || 0;
  const holders = balance.reserved?.reserved_by || [];
  const owed = Number(balance.setup_owed_cents) || 0;
  return (
    <>
      <Stats
        items={[
          {
            label: 'Balance',
            value: count(balance.credits ?? creditsOf(balance.balance_cents, rate)),
            hint: `credits, worth ${usd(balance.balance_cents)}`,
          },
          {
            label: 'Free to use',
            value: count(creditsOf(balance.free_cents ?? balance.balance_cents, rate)),
            hint: held > 0 ? `${usedWords(held, rate)} held by running tasks` : 'nothing is held',
          },
          {
            label: 'Used this period',
            value: count(buckets.usage_this_month),
            hint: fmt.date(buckets.period_start) ? `since ${fmt.date(buckets.period_start)}` : '',
          },
          { label: 'Used per day', value: count(creditsOf(balance.daily_burn_rate_cents, rate)), hint: 'on average' },
        ]}
      />
      <p className="muted bl-line">
        {count(buckets.purchased_remaining)} purchased and {count(buckets.bonus_remaining)} bonus credits left; they do not expire. In all,{' '}
        {usedWords(balance.lifetime_deposited_cents, rate)} added and {usedWords(balance.lifetime_consumed_cents, rate)} used.
      </p>
      {owed > 0 && (
        <Note tone="warn">{`${usedWords(owed, rate)} are owed for the setup of a product and are taken from the next credits added.`}</Note>
      )}
      {Number(balance.held_for_credits) > 0 && (
        <Note
          tone="warn"
          title={`${count(balance.held_for_credits)} ${Number(balance.held_for_credits) === 1 ? 'task waits' : 'tasks wait'} for credits.`}
          action={
            <button type="button" className="btn btn-sm" onClick={() => go('tasks')}>
              See the tasks
            </button>
          }
        >
          They start on their own once there are enough.
        </Note>
      )}
      {holders.length > 0 && (
        <Panel flush title="Held by running tasks" hint="What a task does not use comes back when it ends.">
          <Rows
            onOpen={(row) => go('tasks', { task: row.id })}
            items={holders.map((h) => ({
              id: h.task_id,
              title: h.title || `Task ${h.task_id}`,
              right: usedWords(h.reserved_cents ?? h.cents, rate),
            }))}
          />
        </Panel>
      )}
    </>
  );
}
