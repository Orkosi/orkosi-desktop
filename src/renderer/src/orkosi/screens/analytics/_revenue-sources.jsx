/**
 * _revenue-sources.jsx — Revenue › By source: which visits the visitors and the paying customers came from, and how a
 * payment is shared between the visits before it. What cannot be matched is said, with the reason; a source is
 * never guessed.
 *
 *   GET /api/customer-apps/:appId/insights/analytics/revenue-sources?range=&by=&model=
 *   GET /api/customer-apps/:appId/insights/analytics/revenue-sources/export.csv    (the same table as a file)
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Load, Panel, Table, Tabs, fmt, useLoad } from '../../kit.jsx';
import { Choose, Note, RangeSelect, SaveCsv } from './_parts.jsx';
import { SOURCE_GROUPS, plural, rangeWords } from './_words.js';

const VIEWS = [
  { id: 'source', label: 'Source' },
  { id: 'medium', label: 'Medium' },
  { id: 'campaign', label: 'Campaign' },
  { id: 'landing', label: 'Landing page' },
  { id: 'referrer_kind', label: 'Referrer kind' },
];
const MODELS = [
  ['first_touch', 'First visit', "All of a payment's revenue goes to the source of the customer's first recorded visit."],
  [
    'last_touch',
    'Last visit before paying',
    "All of a payment's revenue goes to the source of the customer's last visit before they paid.",
  ],
  ['linear', 'Every visit equally', "A payment's revenue is shared equally between every visit the customer made before they paid."],
  [
    'position',
    'First and last visit most',
    "The customer's first visit and their last visit before paying get 40% of a payment each. The visits between share the other 20%.",
  ],
  ['time_decay', 'Recent visits most', 'The closer a visit is to the payment, the more of its revenue it gets.'],
];

function rowWords(by, key) {
  if (key === '(other)') return 'Other first visits';
  if (key === '(direct)') return 'Direct or unknown';
  if (key === '(none)') return { medium: 'No medium tag', campaign: 'No campaign tag' }[by] || 'None';
  if (by !== 'referrer_kind') return key;
  return key === 'direct' ? 'Direct or unknown' : SOURCE_GROUPS[key]?.label || key;
}

/** Everything the table leaves out or shares, one sentence each. */
function sentencesOf(data, model) {
  const { not_attributed: missing, period = {}, payments = {}, other_currencies: others = [] } = data;
  const why = missing?.reasons || {};
  const parts = [
    why.no_reference > 0 && `${plural(why.no_reference, 'payment')} carried no user id or email to match to a visitor`,
    why.no_visit > 0 && `${plural(why.no_visit, 'payment')} came from a payer with no visit on record`,
    why.visit_after_payment > 0 &&
      `${plural(why.visit_after_payment, 'payment')} ${why.visit_after_payment === 1 ? 'was' : 'were'} made before the payer's first recorded visit`,
  ].filter(Boolean);
  const refused = Number(data.visitors?.refused) || 0;
  const first = model === 'first_touch';
  return [
    payments.status === 'no_account' && 'No payment account is connected, so this table shows visitors only.',
    payments.status === 'error' && 'Your payment account did not answer. Visitors are shown; revenue will be back on the next refresh.',
    !first &&
      'A paying customer who visited from more than one place appears on each of those rows, so the Paying customers column can add up to more than your number of customers. Revenue is shared between the rows and never counted twice.',
    parts.length > 0 && `Not attributed: ${parts.join('; ')}. A source is never guessed.`,
    (why.no_reference > 0 || why.no_visit > 0) &&
      "To match more, your product has to tell Orkosi who is signed in (the analytics identify call, with the user's email) and send the same user id with each checkout.",
    payments.truncated && 'This period holds more payments than one read covers. The oldest ones are left out.',
    others.length > 0 &&
      `Payments in another currency are not in this table: ${others.map((o) => `${fmt.money(o.cents, o.currency)} in ${plural(o.payments || 0, 'payment')}`).join(', ')}.`,
    !data.signups?.visible && 'Sign-ups are not shown: your product does not tell Orkosi who signed in yet.',
    refused > 0 && `${plural(refused, 'visitor')} who refused analytics ${refused === 1 ? 'is' : 'are'} left out.`,
    first
      ? `A customer's source is their earliest recorded visit, looked for up to ${period.lookback_days} days before the period. Visitors are counted once a day on their first page.`
      : `A customer's visits are the ones recorded while they were signed in, looked for up to ${period.lookback_days} days before the period. Sign-ups always count on the first visit. Visitors are counted once a day on their first page.`,
  ].filter(Boolean);
}

function Sources({ data, by }) {
  const paid = data.payments?.status === 'ok' && Boolean(data.currency);
  const money = (cents) => (paid && cents !== null && cents !== undefined ? fmt.money(cents, data.currency) : '');
  const missing = data.not_attributed || {};
  const rows = [...(data.rows || [])];
  if (missing.payments > 0 || missing.signups > 0) rows.push({ ...missing, key: '(not attributed)', lost: true });
  const spend = by === 'campaign' && rows.some((r) => r.spend_cents !== null && r.spend_cents !== undefined);
  const num = (key, label, render) => ({ key, label, align: 'right', render });
  return (
    <Table
      label="Revenue by source"
      rows={rows}
      keyOf={(r) => r.key}
      empty="No visitors in this period. Sources appear as soon as a person visits a page of your product."
      cols={[
        {
          key: 'key',
          label: VIEWS.find((v) => v.id === by).label,
          render: (r) => (r.lost ? <span className="muted">Not attributed</span> : rowWords(by, r.key)),
        },
        num('visitors', 'Visitors', (r) => (r.lost ? '' : fmt.num(r.visitors))),
        data.signups?.visible && num('signups', 'Sign-ups', (r) => fmt.num(r.signups ?? 0)),
        paid && num('customers', 'Paying customers', (r) => fmt.num(r.customers)),
        paid && num('revenue', 'Revenue', (r) => money(r.revenue_cents)),
        paid && num('each', 'Per visitor', (r) => money(r.revenue_per_visitor_cents)),
        spend &&
          num('spend', 'Ad spend', (r) =>
            r.spend_cents === null || r.spend_cents === undefined ? '' : fmt.money(r.spend_cents, r.spend_currency),
          ),
        spend &&
          num('return', 'Return', (r) =>
            r.return_ratio === null || r.return_ratio === undefined ? '' : `${Number(r.return_ratio).toFixed(2)}x`,
          ),
      ].filter(Boolean)}
    />
  );
}

export function BySource({ base }) {
  const [range, setRange] = useState('30d');
  const [by, setBy] = useState('source');
  const [model, setModel] = useState('first_touch');
  const path = `${base}/analytics/revenue-sources`;
  const query = { range, by, model };
  const read = useLoad(() => api.get(path, query), [path, range, by, model]);
  // (what is on screen is named after the question it answered, not the one still on its way)
  const answered = itemOf(read.data);
  const shown = MODELS.find(([id]) => id === (answered?.model || model)) || MODELS[0];
  const half = shown[0] === 'time_decay' && Number(answered?.period?.half_life_days);
  const unmatched = answered?.ads?.unmatched || [];
  return (
    <Panel
      title="By source"
      hint={`Where the visitors and paying customers of the ${rangeWords(range)} ${shown[0] === 'first_touch' ? 'first came' : 'came'} from`}
      actions={
        <>
          <RangeSelect value={range} onChange={setRange} />
          <SaveCsv path={`${path}/export.csv`} query={query} name={`revenue-by-${by}.csv`} />
        </>
      }
    >
      <div className="an-stack">
        <div className="an-bar">
          <Tabs items={VIEWS} value={by} onChange={setBy} label="Group visits by" />
          <span className="an-push muted">Credit goes to</span>
          <Choose label="Credit goes to" value={model} options={MODELS} onChange={setModel} />
        </div>
        <Note>
          {shown[2]}
          {half > 0 && ` A visit ${plural(half, 'day')} before the payment counts half as much as one on the day itself.`}
        </Note>
        <Load state={read}>
          {(body) => (
            <>
              <Sources data={itemOf(body)} by={itemOf(body).by || by} />
              {unmatched.length > 0 && (
                <section className="an-sub" aria-label="Ad spend with no matching visit">
                  <h3>Ad spend with no matching visit</h3>
                  <ul>
                    {unmatched.map((c) => (
                      <li key={c.id}>
                        {c.name}: {fmt.money(c.spend_cents, c.currency)}
                      </li>
                    ))}
                  </ul>
                  <p className="muted">
                    No visitor arrived with a campaign tag equal to these names. Add utm_campaign with the campaign name to the ad&apos;s
                    link and its revenue and return appear on the Campaign view.
                  </p>
                </section>
              )}
              <div className="an-small muted">
                {sentencesOf(itemOf(body), shown[0]).map((words) => (
                  <p key={words}>{words}</p>
                ))}
              </div>
            </>
          )}
        </Load>
      </div>
    </Panel>
  );
}
