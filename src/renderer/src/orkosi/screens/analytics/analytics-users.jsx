/**
 * Analytics › Users — everyone who signed up on the product: visitors, sessions and new users of today, a week or a
 * month, where the sign-ups of the period came from, then each user with their plan (and why they cancelled),
 * country, first and last visit, and where they came from. A user opens their sessions, page by page. The switch at
 * the top is the owner's own: off, the site sends nothing.
 *
 *   GET   /api/customer-apps/:appId/insights/users?range=&sort=&limit=&offset=
 *   GET   /api/customer-apps/:appId/insights/traffic?range=        the sign-ups each source brought (acquisition)
 *   GET   /api/customer-apps/:appId/insights/users/settings     PATCH { analytics_enabled }
 *   GET   /api/customer-apps/:appId/insights/users/:externalId/sessions      (_user-sessions.jsx)
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Columns, Empty, Load, Page, Panel, Skeleton, Stats, Table, Tabs, Toggle, fmt, useAct, useLoad } from '../../kit.jsx';
import { Choose, Note, Pager, RangeSelect, Ranked, withApp } from './_parts.jsx';
import { UserSessions } from './_user-sessions.jsx';
import { countryName, planOf, plural, rangeWords, short, sourceWords, userName } from './_words.js';
import { signupSources } from './r2-ana-model.js';
import './r2-ana.css';

const KINDS = { utm: 'Campaign' };

const PAGE = 50;
const WINDOWS = [
  { id: 'today', label: 'Today' },
  { id: 'd7', label: '7 days' },
  { id: 'd30', label: '30 days' },
];
const SORTS = [
  ['last_seen', 'Last seen'],
  ['first_seen', 'First seen'],
  ['sessions', 'Most sessions'],
  ['name', 'Name'],
];

/** The plan the product reported, where it stands, and after a cancellation the reason the client gave. */
function Plan({ user }) {
  const plan = planOf(user);
  if (!plan) return <span className="muted">No plan</span>;
  return (
    <div className="an-plan">
      <span className="row">
        {plan.name} <Badge tone={plan.tone}>{plan.words}</Badge>
      </span>
      {plan.reason && <span className="muted">Reason: {plan.reason}</span>}
      {plan.comment && <span className="muted">“{plan.comment}”</span>}
    </div>
  );
}

const Person = ({ user }) => (
  <span className="an-person">
    <span className="an-letter" aria-hidden="true">
      {userName(user).slice(0, 1).toUpperCase()}
    </span>
    <span>
      <strong>{userName(user)}</strong>
      {user.name && user.email && <span className="muted">{user.email}</span>}
    </span>
  </span>
);

/** The country as the website writes it: its code, then its name. */
const Country = ({ code }) =>
  countryName(code) ? (
    <span>
      <Badge>{String(code).toUpperCase()}</Badge> {countryName(code)}
    </span>
  ) : (
    <span className="muted">Unknown</span>
  );

const COLS = [
  { key: 'user', label: 'User', render: (u) => <Person user={u} /> },
  { key: 'plan', label: 'Plan', render: (u) => <Plan user={u} /> },
  { key: 'country', label: 'Country', render: (u) => <Country code={u.country} /> },
  { key: 'first', label: 'First seen', render: (u) => fmt.date(u.first_seen_at) },
  { key: 'last', label: 'Last seen', render: (u) => fmt.ago(u.last_seen_at) },
  { key: 'sessions', label: 'Sessions', align: 'right', render: (u) => fmt.num(u.sessions_count || 0) },
  { key: 'referrer', label: 'First referrer', render: (u) => sourceWords(u.first_referrer) },
  { key: 'source', label: 'Signup source', render: (u) => sourceWords(u.signup_source) },
];

/** Where the sign-ups of the period came from, most first: the sources of the visits that brought one. */
function SignupSources({ base, range }) {
  const read = useLoad(() => api.get(`${base}/traffic`, { range }), [base, range]);
  return (
    <Panel title="Where sign-ups came from" hint={`Sources of the visits that signed up, ${rangeWords(range)}`}>
      <Load state={read} skeleton={<Skeleton rows={4} cols={2} />}>
        {(body) => {
          const traffic = itemOf(body);
          const rows = signupSources(traffic.acquisition);
          const all = Number(traffic.signups) || 0;
          return (
            <Ranked
              label="Where sign-ups came from"
              empty={
                all > 0
                  ? 'The sign-ups of this period came from visits with no source on record.'
                  : 'No sign-up in this period. The source of each one shows here once someone signs up.'
              }
              items={rows.map((r) => ({
                key: `${r.kind}:${r.source}`,
                label: sourceWords(r.source),
                sub: r.kind === 'utm' ? KINDS.utm.toLowerCase() : null,
                value: r.signups,
                words: (
                  <>
                    {plural(r.signups, 'sign-up')} <span className="muted">of {short(r.visits)} visits</span>
                  </>
                ),
              }))}
            />
          );
        }}
      </Load>
    </Panel>
  );
}

function Users({ base }) {
  const [range, setRange] = useState('30d');
  const [sort, setSort] = useState('last_seen');
  const [window_, setWindow] = useState('d30');
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState(null);
  const list = useLoad(() => api.get(`${base}/users`, { range, sort, limit: PAGE, offset }), [base, range, sort, offset]);
  const settings = useLoad(() => api.get(`${base}/users/settings`), [base]);
  const { run, busy } = useAct();
  if (open) return <UserSessions base={base} user={open} range={range} onRange={setRange} onBack={() => setOpen(null)} />;

  const collect = itemOf(settings.data);
  const collecting = collect?.analytics_enabled !== false;
  const change = async (analytics_enabled) => {
    const out = await run(
      () => api.patch(`${base}/users/settings`, { analytics_enabled }),
      analytics_enabled ? 'Your site counts visits again.' : 'Collection is off.',
    );
    if (out) settings.reload(true);
  };
  const from = (setter) => (value) => {
    setter(value);
    setOffset(0);
  };
  const words = WINDOWS.find((w) => w.id === window_).label.toLowerCase();
  return (
    <Page
      actions={
        <>
          {collect && (
            <Toggle
              checked={collecting}
              onChange={change}
              disabled={busy || collect.editable === false}
              label="Collect visitor analytics"
            />
          )}
          <RangeSelect value={range} onChange={from(setRange)} />
        </>
      }
    >
      <Note icon="shield-check">First-party, cookieless. IPs are never stored. Data kept 13 months.</Note>
      {collect && !collecting && (
        <Note>
          Collection is off. Your site counts no visits; the visitor figures below stop at the moment you switched it off. Your clients,
          their plans and their cancellations are still listed.
        </Note>
      )}
      <Load
        state={list}
        skeleton={
          <div className="ok-stack" data-state="loading">
            <Skeleton tiles={3} />
            <Skeleton rows={5} cols={5} />
          </div>
        }
      >
        {(body) => {
          const data = itemOf(body);
          const of = (what) => (data.totals ? short(data.totals[what]?.[window_] ?? 0) : 'Not counted');
          return (
            <>
              <Tabs items={WINDOWS} value={window_} onChange={setWindow} label="Overview window" />
              <Stats
                items={[
                  { label: 'Visitors', value: of('visitors'), hint: `Unique visitors, ${words}` },
                  { label: 'Sessions', value: of('sessions'), hint: `Visits, ${words}` },
                  { label: 'New users', value: of('users'), hint: `Signed up, ${words}` },
                ]}
              />
              <Columns>
                <Panel title="New users" hint="Signed up today, in the last 7 days and in the last 30 days">
                  <Ranked
                    label="New users by window"
                    items={WINDOWS.map((w) => ({
                      key: w.id,
                      label: w.label,
                      value: data.totals?.users?.[w.id] ?? 0,
                      words: data.totals ? plural(data.totals.users?.[w.id] ?? 0, 'user') : 'Not counted',
                    }))}
                  />
                </Panel>
                <SignupSources base={base} range={range} />
              </Columns>
              <Panel
                title="All users"
                hint={`${plural(data.total || 0, 'user')} seen, ${rangeWords(range)}`}
                flush
                actions={<Choose label="Sort users" value={sort} options={SORTS} onChange={from(setSort)} />}
              >
                {data.users?.length ? (
                  <>
                    <Table label="All users" rows={data.users} keyOf={(u) => u.external_user_id} cols={COLS} onRow={setOpen} />
                    <Pager offset={offset} limit={PAGE} total={data.total} shown={data.users.length} onOffset={setOffset} thing="user" />
                  </>
                ) : (
                  <Empty icon="users" title="No users yet">
                    Users appear here when someone signs up, logs in or pays on your product. Your site reports them by itself.
                  </Empty>
                )}
              </Panel>
            </>
          );
        }}
      </Load>
    </Page>
  );
}

export default withApp(Users);
