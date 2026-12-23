/**
 * _social-numbers.jsx: how the accounts grow, and who talks about the business elsewhere.
 * Routes (`/marketing/social`): GET /analytics, POST /analytics/sync, GET /mentions, POST /mentions/scan, PATCH
 * /mentions/:id { is_read }.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Chart, Empty, Icon, Load, Out, Panel, Stats, Table, Tabs, fmt, useAct, useLoad } from '../../kit.jsx';
import { More, Pick, addDays, dayOf, usePages } from './_parts.jsx';
import { channelName } from './_threads.jsx';
import { SOCIAL } from './_social-compose.jsx';

export function Analytics({ onConnect }) {
  const { product } = useOrkosi();
  const [days, setDays] = useState('30');
  const state = useLoad(
    () => api.get(`${SOCIAL}/analytics`, { product_slug: product.slug, from: addDays(dayOf(), -Number(days)), to: dayOf() }),
    [product.slug, days],
  );
  const { run, busy } = useAct();
  const sum = (rows, key) => rows.reduce((n, a) => n + (Number(a.latest?.[key]) || 0), 0);
  return (
    <>
      <div className="cm-filters">
        <Pick label="Period" value={days} onChange={setDays} options={['7', '30', '90'].map((d) => ({ id: d, label: `Last ${d} days` }))} />
        <button
          type="button"
          className="btn btn-sm"
          disabled={busy}
          onClick={async () =>
            (await run(() => api.post(`${SOCIAL}/analytics/sync`, { product_slug: product.slug }), 'Read again from the networks.')) &&
            state.reload(true)
          }
        >
          <Icon name="refresh-cw" /> Read again
        </button>
      </div>
      <Load
        state={state}
        isEmpty={(b) => !itemOf(b).accounts?.length}
        empty={
          <Empty
            icon="chart-line"
            title="No numbers yet"
            action={
              <button type="button" className="btn btn-sm btn-primary" onClick={onConnect}>
                Connect an account
              </button>
            }
          >
            Followers and views are read from the accounts you connect.
          </Empty>
        }
      >
        {(body) => {
          const rows = itemOf(body).accounts;
          return (
            <>
              <Stats
                items={[
                  { label: 'Followers', value: fmt.num(sum(rows, 'followers')) },
                  {
                    label: 'New followers',
                    value: fmt.num(rows.reduce((n, a) => n + (Number(a.followers_delta) || 0), 0)),
                    hint: `Last ${days} days`,
                  },
                  { label: 'Seen', value: fmt.num(sum(rows, 'impressions'), true) },
                  { label: 'Engagement', value: fmt.num(sum(rows, 'engagement'), true) },
                ]}
              />
              <Panel title="Followers">
                <Chart
                  label="Followers"
                  series={rows.map((a) => ({
                    label: `${channelName(a.account.platform)}: ${a.account.display_name || a.account.handle}`,
                    points: (a.series || []).map((s) => ({ x: s.date, y: s.followers })),
                  }))}
                />
              </Panel>
              <Panel flush title="Accounts">
                <Table
                  label="Accounts"
                  keyOf={(a) => a.account.id}
                  rows={rows}
                  cols={[
                    {
                      key: 'account',
                      label: 'Account',
                      render: (a) => `${channelName(a.account.platform)}: ${a.account.display_name || a.account.handle}`,
                    },
                    ...['followers', 'impressions', 'engagement'].map((k) => ({
                      key: k,
                      label: { followers: 'Followers', impressions: 'Seen', engagement: 'Engagement' }[k],
                      align: 'right',
                      render: (a) => fmt.num(a.latest?.[k]),
                    })),
                  ]}
                />
              </Panel>
            </>
          );
        }}
      </Load>
    </>
  );
}

const MOOD = { positive: ['Positive', 'ok'], negative: ['Negative', 'bad'], neutral: ['Neutral', 'muted'] };

export function Mentions() {
  const { product } = useOrkosi();
  const [show, setShow] = useState('all');
  const list = usePages(
    (page) =>
      api.get(`${SOCIAL}/mentions`, { ...page, unread: show === 'unread' ? true : undefined, sentiment: MOOD[show] ? show : undefined }),
    [show],
  );
  const { run, busy } = useAct();
  return (
    <Panel
      flush
      title="Mentions"
      hint="Public posts and comments that name your business."
      actions={
        <button
          type="button"
          className="btn btn-sm"
          disabled={busy}
          onClick={async () =>
            (await run(() => api.post(`${SOCIAL}/mentions/scan`, { product_slug: product.slug }), 'Looked again.')) && list.reload(true)
          }
        >
          <Icon name="search" /> Look for new ones
        </button>
      }
    >
      <div className="cm-more">
        <Tabs
          value={show}
          onChange={setShow}
          items={[
            { id: 'all', label: 'All', count: list.first?.total },
            { id: 'unread', label: 'Not read', count: list.first?.unread },
            { id: 'positive', label: 'Positive', count: list.first?.positive },
            { id: 'negative', label: 'Negative', count: list.first?.negative },
          ]}
        />
      </div>
      <Load state={list}>
        {() => (
          <>
            <Table
              label="Mentions"
              empty="No mention yet."
              rows={list.rows}
              cols={[
                {
                  key: 'who',
                  label: 'Who',
                  render: (m) => `${m.author_name || m.author_handle || 'Someone'} on ${channelName(m.platform)}`,
                },
                {
                  key: 'text',
                  label: 'What they said',
                  render: (m) => (m.is_read ? m.content || m.text : <strong>{m.content || m.text}</strong>),
                },
                {
                  key: 'sentiment',
                  label: 'Mood',
                  render: (m) => MOOD[m.sentiment] && <Badge tone={MOOD[m.sentiment][1]}>{MOOD[m.sentiment][0]}</Badge>,
                },
                { key: 'at', label: 'When', render: (m) => fmt.ago(m.posted_at || m.created_at) },
                {
                  key: 'do',
                  label: '',
                  align: 'right',
                  render: (m) => (
                    <span className="cm-actions">
                      {(m.permalink || m.url) && <Out href={m.permalink || m.url}>See it</Out>}
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy}
                        onClick={async () =>
                          (await run(() => api.patch(`${SOCIAL}/mentions/${m.id}`, { is_read: !m.is_read }))) && list.reload(true)
                        }
                      >
                        {m.is_read ? 'Mark as not read' : 'Mark as read'}
                      </button>
                    </span>
                  ),
                },
              ]}
            />
            <More list={list} />
          </>
        )}
      </Load>
    </Panel>
  );
}
