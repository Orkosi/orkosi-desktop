/**
 * _social-posts.jsx: the posts of a product as a list and as a month. One post is `_social-post.jsx`.
 * Routes (`/marketing/social`): GET /posts and /calendar.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Panel, Table, fmt, useLoad } from '../../kit.jsx';
import { More, Pick, Write, addDays, dayOf, usePages } from './_parts.jsx';
import { channelName } from './_channels.js';
import { SOCIAL } from './_social-compose.jsx';

export const POST = {
  draft: ['Draft', 'muted'],
  scheduled: ['Scheduled', 'info'],
  publishing: ['Publishing', 'info'],
  published: ['Published', 'ok'],
  partial: ['Published in part', 'warn'],
  failed: ['Not published', 'bad'],
  cancelled: ['Cancelled', 'muted'],
};
export const DECISION = {
  approved: 'Approved',
  changes_requested: 'Changes asked for',
  comment: 'Comment',
  pending: 'Waiting for approval',
};
export const lineOf = (p) =>
  String(p.content || '')
    .split('\n')[0]
    .slice(0, 90) || 'A post without text';
export const whenOf = (p) => p.published_at || p.scheduled_at || p.created_at;
export const StatusOf = ({ post }) => {
  if (post.needs_approval && post.approval_status !== 'approved' && post.status !== 'published')
    return <Badge tone="warn">{DECISION[post.approval_status] || 'Waiting for approval'}</Badge>;
  return <Badge tone={POST[post.status]?.[1]}>{POST[post.status]?.[0] || fmt.words(post.status)}</Badge>;
};

export function PostList({ onOpen, onNew }) {
  const { product } = useOrkosi();
  const [status, setStatus] = useState('');
  const list = usePages(
    (page) => api.get(`${SOCIAL}/posts`, { ...page, product: product.slug, status: status || undefined }),
    [product.slug, status],
  );
  return (
    <Panel
      flush
      title="Posts"
      actions={
        <Pick
          label="Status"
          value={status}
          onChange={setStatus}
          options={[{ id: '', label: 'Every status' }, ...Object.entries(POST).map(([id, [label]]) => ({ id, label }))]}
        />
      }
    >
      <Load
        state={list}
        isEmpty={() => !list.rows.length}
        empty={
          <Empty
            icon="square-pen"
            title={status ? 'No post in this state' : 'No post yet'}
            action={
              <button type="button" className="btn btn-sm btn-primary" onClick={onNew}>
                Write a post
              </button>
            }
          />
        }
      >
        {() => (
          <>
            <Table
              label="Posts"
              rows={list.rows}
              onRow={onOpen}
              cols={[
                { key: 'content', label: 'Post', render: (p) => <span className="cm-line">{lineOf(p)}</span> },
                { key: 'platforms', label: 'On', render: (p) => (p.platforms || []).map(channelName).join(', ') },
                { key: 'status', label: 'State', render: (p) => <StatusOf post={p} /> },
                { key: 'when', label: 'When', align: 'right', render: (p) => fmt.time(whenOf(p)) },
              ]}
            />
            <More list={list} />
          </>
        )}
      </Load>
    </Panel>
  );
}

export function Calendar({ onOpen, onNew }) {
  const { product } = useOrkosi();
  const [month, setMonth] = useState(dayOf().slice(0, 7));
  const first = `${month}-01`;
  // (a week starts on Monday; six weeks hold any month)
  const start = addDays(first, -((new Date(`${first}T12:00:00`).getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, n) => addDays(start, n));
  const cal = useLoad(
    () =>
      api.get(`${SOCIAL}/calendar`, {
        from: new Date(`${start}T00:00:00`).toISOString(),
        to: new Date(`${addDays(start, 42)}T00:00:00`).toISOString(),
      }),
    [start],
  );
  const step = (by) => {
    const d = new Date(`${first}T12:00:00`);
    d.setMonth(d.getMonth() + by);
    setMonth(dayOf(d).slice(0, 7));
  };
  const posts = (itemOf(cal.data)?.days || [])
    .flatMap((d) => d.posts || [])
    .filter((p) => !p.product_slug || p.product_slug === product.slug);
  return (
    <Panel
      title={new Date(`${first}T12:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
      actions={
        <>
          <button type="button" className="icon-btn" aria-label="The month before" onClick={() => step(-1)}>
            <Icon name="chevron-left" />
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setMonth(dayOf().slice(0, 7))}>
            Today
          </button>
          <button type="button" className="icon-btn" aria-label="The month after" onClick={() => step(1)}>
            <Icon name="chevron-right" />
          </button>
        </>
      }
    >
      <Load state={cal}>
        {() => (
          <div className="cm-days">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d} className="cm-day-head">
                {d}
              </div>
            ))}
            {days.map((day) => (
              <div key={day} className={`cm-day ${day.startsWith(month) ? '' : 'is-out'} ${day === dayOf() ? 'is-today' : ''}`}>
                <button
                  type="button"
                  className="cm-link cm-day-name"
                  aria-label={`Write a post for ${fmt.date(`${day}T12:00:00`)}`}
                  onClick={() => onNew(day)}
                >
                  {Number(day.slice(8))}
                </button>
                {posts
                  .filter((p) => whenOf(p) && dayOf(whenOf(p)) === day)
                  .map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`cm-event is-${POST[p.status]?.[1]}`}
                      title={p.content}
                      onClick={() => onOpen(p)}
                    >
                      {new Date(whenOf(p)).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })} {lineOf(p)}
                    </button>
                  ))}
              </div>
            ))}
          </div>
        )}
      </Load>
    </Panel>
  );
}
