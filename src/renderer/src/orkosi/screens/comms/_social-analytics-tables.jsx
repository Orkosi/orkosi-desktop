/**
 * _social-analytics-tables.jsx: the two tables under the charts of Analytics. The posts that did best in the period
 * (from GET /analytics `posts`), and the best times to post (GET /best-times, RAW `{ source, note, platforms }`: an
 * industry heuristic until the accounts' own numbers can rank real slots, and said so).
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { NetworkMark } from '../../NetworkMark.jsx';
import { networkLabel } from '../../network-marks.js';
import { Empty, Load, Out, Panel, Picture, Skeleton, Table, fmt, useLoad } from '../../kit.jsx';
import { Pick } from './_parts.jsx';
import { SOCIAL } from './_social-compose.jsx';
import { bestTimeRows } from './_social-planning.js';

const num = (v) => (v === null || v === undefined ? <span className="muted">—</span> : fmt.num(v));

export function TopPosts({ posts }) {
  return (
    <Panel
      flush
      title="Top posts"
      hint="The latest numbers of each published post in the period, ranked by likes, comments, shares and saves."
    >
      {!posts?.length ? (
        <Empty icon="trophy" title="No post numbers yet">
          They appear about an hour after a post is published, or when you refresh the numbers of a post.
        </Empty>
      ) : (
        <Table
          label="Top posts"
          keyOf={(p) => p.target_id}
          rows={posts}
          cols={[
            {
              key: 'post',
              label: 'Post',
              render: (p) => (
                <span className="sa-post">
                  {p.media?.[0]?.url && p.media[0].type !== 'video' && <Picture className="sa-thumb" src={p.media[0].url} size={32} />}
                  <span className="ok-row-words">
                    <span className="ok-row-title">{p.content || `Post ${p.post_id}`}</span>
                    <span className="muted">
                      {fmt.date(p.published_at)}
                      {p.handle ? ` · @${String(p.handle).replace(/^@/, '')}` : ''}
                    </span>
                  </span>
                </span>
              ),
            },
            {
              key: 'platform',
              label: 'Network',
              render: (p) => (
                <span className="sa-who">
                  <NetworkMark id={p.platform} size={14} /> {networkLabel(p.platform)}
                  {p.permalink && <Out href={p.permalink}>Open</Out>}
                </span>
              ),
            },
            { key: 'impressions', label: 'Seen', align: 'right', render: (p) => num(p.metrics?.impressions) },
            { key: 'engagement', label: 'Engagement', align: 'right', render: (p) => num(p.metrics?.engagement) },
            {
              key: 'rate',
              label: 'Rate',
              align: 'right',
              render: (p) =>
                p.metrics?.engagement_rate === null || p.metrics?.engagement_rate === undefined ? (
                  <span className="muted">—</span>
                ) : (
                  fmt.pct(p.metrics.engagement_rate)
                ),
            },
            { key: 'clicks', label: 'Clicks', align: 'right', render: (p) => num(p.metrics?.clicks) },
          ]}
        />
      )}
    </Panel>
  );
}

export function BestTimes({ accounts = [] }) {
  const state = useLoad(() => api.get(`${SOCIAL}/best-times`), []);
  const [platform, setPlatform] = useState('all');
  const connected = [...new Set(accounts.map((a) => a.platform))];
  const all = bestTimeRows(state.data);
  const rows = all.filter((r) =>
    platform === 'all' ? (connected.length ? connected.includes(r.platform) : true) : r.platform === platform,
  );
  const heuristic = !state.data || state.data.source === 'heuristic' || state.data.source === undefined;
  return (
    <Panel
      flush
      title="Best times to post"
      hint={
        heuristic
          ? 'What works for most businesses, in the local time of your audience. Not measured from these accounts yet.'
          : state.data?.note || 'Measured from the numbers of your accounts.'
      }
      actions={
        <Pick
          label="Network for the best times"
          value={platform}
          onChange={setPlatform}
          options={[
            { id: 'all', label: connected.length ? 'Your networks' : 'All networks' },
            ...[...new Set(all.map((r) => r.platform))].map((p) => ({ id: p, label: networkLabel(p) })),
          ]}
        />
      }
    >
      <Load state={state} skeleton={<Skeleton rows={4} cols={3} />}>
        {() =>
          rows.length === 0 ? (
            <Empty icon="clock" title="No suggestion for this choice">
              {connected.length
                ? 'Pick a network above to see the windows of the others.'
                : 'Connect an account and its windows are listed here.'}
            </Empty>
          ) : (
            <>
              <Table
                label="Best times to post"
                keyOf={(r, n) => `${r.platform}-${r.day}-${n}`}
                rows={rows}
                cols={[
                  {
                    key: 'platform',
                    label: 'Network',
                    render: (r) => (
                      <span className="sa-who">
                        <NetworkMark id={r.platform} size={14} /> {networkLabel(r.platform)}
                      </span>
                    ),
                  },
                  { key: 'day', label: 'Day' },
                  { key: 'times', label: 'Times', render: (r) => <span className="sa-times-cell">{r.times.join(' · ')}</span> },
                ]}
              />
              {heuristic && <p className="cm-more muted">These become measured once enough of your own posts have numbers.</p>}
            </>
          )
        }
      </Load>
    </Panel>
  );
}
