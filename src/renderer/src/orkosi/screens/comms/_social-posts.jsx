/**
 * _social-posts.jsx: the posts of a product as a list, one row each: the networks' marks, the first lines of the text,
 * its picture, when, its state (a post waiting for approval says so), the line of what failed and why, and a menu
 * of what can be done with it. The month, week and day are `_social-calendar.jsx`; one post is `_social-post.jsx`.
 * Routes (`/marketing/social`): GET /posts?status&product&limit&offset (`{ items, total, limit, offset }`),
 * POST /posts/:id/publish, /cancel, /duplicate (201, the copy), DELETE /posts/:id; tags through _social-cal-parts.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Panel, Picture, Skeleton, StatusBadge, fmt, useAct, useConfirm } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import { networkLabel } from '../../network-marks.js';
import { More, Pick, usePages } from './_parts.jsx';
import { SOCIAL } from './_social-compose.jsx';
import { Menu, TagDots, TagFilter, useTags } from './_social-cal-parts.jsx';
import {
  POST_STATUSES,
  failedTargets,
  filterRows,
  networksOf,
  postNetworks,
  rowActions,
  shownTimeOf,
  waitingStatusOf,
} from './_social-cal-list.js';
import './social-cal-list.css';

export { Calendar } from './_social-calendar.jsx';

// (what the post page reads from here: the words of a state and of a decision, kept as they were)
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
export const whenOf = (p) => shownTimeOf(p);
export const StatusOf = ({ post }) => {
  if (post.needs_approval && post.approval_status !== 'approved' && post.status !== 'published')
    return <Badge tone="warn">{DECISION[post.approval_status] || 'Waiting for approval'}</Badge>;
  return <StatusBadge status={post.status} label={POST[post.status]?.[0]} />;
};

const ACTION = {
  publish: { label: 'Publish now', icon: 'send' },
  cancel: { label: 'Cancel', icon: 'circle-x' },
  duplicate: { label: 'Duplicate', icon: 'copy' },
  delete: { label: 'Delete', icon: 'trash-2', danger: true },
};

/** One post as a row: pressing it opens the post; the menu at its right does things to it. */
function PostRow({ post, tagging, onOpen, onAct, busy }) {
  const failed = failedTargets(post);
  const waiting = waitingStatusOf(post);
  const picture = (post.media || []).find((m) => m && (m.type === 'image' || /^image\//.test(m.mime_type || m.type || '')) && m.url);
  const actions = rowActions(post);
  const items = actions.flatMap((id, i) => {
    const item = { id, ...ACTION[id], do: () => onAct(id, post) };
    if (id === 'publish' && post.status === 'partial') item.label = 'Publish the rest now';
    return id === 'delete' && i > 0 ? [null, item] : [item];
  });
  return (
    <li data-post={post.id} data-status={post.status}>
      <button type="button" className="sc-row-open" onClick={() => onOpen(post)}>
        {picture && <Picture src={picture.url} alt={picture.alt || ''} size={48} className="sc-thumb" />}
        <span className="sc-row-body">
          <span className="sc-row-text">{post.content || <span className="muted">A post without text</span>}</span>
          <span className="sc-row-meta">
            <span>{fmt.time(shownTimeOf(post))}</span>
            <TagDots tags={tagging.tagsOf(post.id)} loading={tagging.isPending(post.id)} />
            {postNetworks(post).map((id) => {
              const target = (post.targets || []).find((t) => t.platform === id && t.permalink);
              return (
                <span key={id} className="sc-row-net">
                  <NetworkMark id={id} size={14} />
                  {networkLabel(id)}
                  {target && <Icon name="external-link" size={11} label={`Published on ${networkLabel(id)}`} />}
                </span>
              );
            })}
            {post.repeat_every_days > 0 && (
              <span>
                <Icon name="repeat" size={11} /> every {post.repeat_every_days} days
              </span>
            )}
          </span>
          {failed.length > 0 && (
            <span className="sc-row-failed" title={failed.map((t) => `${networkLabel(t.platform)}: ${t.error}`).join(' · ')}>
              <Icon name="circle-alert" size={12} />
              {failed.map((t) => `${networkLabel(t.platform)}: ${t.error}`).join(' · ')}
            </span>
          )}
        </span>
      </button>
      <span className="sc-row-side">
        {waiting ? (
          <Badge tone="warn" status={post.status}>
            {waiting}
          </Badge>
        ) : (
          <StatusBadge status={post.status} label={POST[post.status]?.[0]} />
        )}
        <Menu label={`What to do with this post`} items={items} busy={busy === post.id} />
      </span>
    </li>
  );
}

/** `onChanged` is told after a post was published, cancelled, copied or deleted here (the host keeps a count). */
export function PostList({ onOpen, onNew, onChanged }) {
  const { product } = useOrkosi();
  const [status, setStatus] = useState('');
  const [network, setNetwork] = useState('');
  const [busy, setBusy] = useState(null); // the id of the post something is being done to
  const [confirm, asking] = useConfirm();
  const { run } = useAct();
  const list = usePages(
    (page) => api.get(`${SOCIAL}/posts`, { ...page, product: product.slug, status: status || undefined }),
    [product.slug, status],
    // (a post on its way out is followed until it has gone; nothing else is read again by itself)
    { every: 0 },
  );
  const tagging = useTags(list.rows);
  const rows = filterRows(list.rows, { network, tagIds: tagging.value, map: tagging.map });
  const filtered = Boolean(network) || tagging.value.length > 0;
  const networks = networksOf(list.rows);
  const act = async (kind, post) => {
    const base = `${SOCIAL}/posts/${post.id}`;
    const question = {
      publish: {
        title: post.status === 'partial' ? 'Publish it where it did not go out?' : 'Publish this post now?',
        body: 'It goes out to its networks right away.',
        yes: 'Publish now',
      },
      cancel: {
        title: 'Cancel this post?',
        body: 'It does not go out. It stays here as cancelled and can be published later.',
        yes: 'Cancel the post',
      },
      delete: { title: 'Delete this post?', body: 'It cannot be brought back.', yes: 'Delete', danger: true },
    }[kind];
    if (question && !(await confirm(question))) return;
    setBusy(post.id);
    const out = await run(
      () =>
        kind === 'publish'
          ? api.post(`${base}/publish`)
          : kind === 'cancel'
            ? api.post(`${base}/cancel`)
            : kind === 'duplicate'
              ? api.post(`${base}/duplicate`)
              : api.del(base),
      { publish: 'Publishing.', cancel: 'Cancelled.', duplicate: 'Copied as a draft.', delete: 'Deleted.' }[kind],
    );
    setBusy(null);
    if (out === undefined) return;
    onChanged?.();
    await list.reload(true);
    const copy = kind === 'duplicate' ? itemOf(out) : null;
    if (copy?.id) onOpen(copy);
  };
  return (
    <Panel
      flush
      title={
        <>
          Posts
          {list.data !== undefined && !list.error && <span className="muted"> ({filtered ? rows.length : list.total})</span>}
        </>
      }
      label="Posts"
      actions={
        <span className="sc-filters">
          <TagFilter tagging={tagging} />
          {networks.length > 1 && (
            <Pick
              label="Network"
              value={network}
              onChange={setNetwork}
              options={[{ id: '', label: 'Every network' }, ...networks.map((id) => ({ id, label: networkLabel(id) }))]}
            />
          )}
          <Pick
            label="Status"
            value={status}
            onChange={setStatus}
            options={[{ id: '', label: 'Every status' }, ...POST_STATUSES.map((id) => ({ id, label: POST[id]?.[0] || fmt.words(id) }))]}
          />
        </span>
      }
    >
      {asking}
      <Load
        state={list}
        skeleton={<Skeleton rows={4} cols={3} />}
        isEmpty={() => !list.rows.length}
        empty={
          <Empty
            icon="list-todo"
            title={status ? `No ${(POST[status]?.[0] || status).toLowerCase()} post` : 'No post yet'}
            action={
              !status && (
                <button type="button" className="btn btn-sm btn-primary" onClick={onNew}>
                  <Icon name="square-pen" /> Write a post
                </button>
              )
            }
          >
            {status ? 'Pick another state, or every state, to see the others.' : 'Write your first post in the Compose tab.'}
          </Empty>
        }
      >
        {() =>
          rows.length === 0 ? (
            <Empty icon="list-todo" title="No post here carries what you picked">
              {tagging.value.length ? 'Pick other tags, or show all posts.' : `No post of these goes to ${networkLabel(network)}.`}
              {list.total > list.rows.length ? ' More posts can be shown below.' : ''}
            </Empty>
          ) : (
            <ul className="sc-list" aria-label="Posts">
              {rows.map((p) => (
                <PostRow key={p.id} post={p} tagging={tagging} onOpen={onOpen} onAct={act} busy={busy} />
              ))}
            </ul>
          )
        }
      </Load>
      <More list={list} />
    </Panel>
  );
}
