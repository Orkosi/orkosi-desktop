/**
 * _social-post.jsx: one post as a page: what it says, where it went and what it did there (`_social-post-targets.jsx`),
 * its link clicks, plugs, network options, approval and YouTube approval (`_social-post-more.jsx`), and only the
 * actions its state allows (`_social-post-rules.js`).
 * Routes (`/marketing/social`): GET /posts/:id, POST /posts/:id/publish, /cancel, /duplicate, /reschedule and
 * /repeat/cancel, DELETE /posts/:id, GET /tags, GET /post-tags?post_ids=, PUT /posts/:id/tags.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Facts, Icon, Load, Menu, Out, Page, Panel, Picture, Skeleton, StatusBadge, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { FormModal } from './_parts.jsx';
import { SOCIAL } from './_social-compose.jsx';
import { lineOf, StatusOf } from './_social-posts.jsx';
import { Targets } from './_social-post-targets.jsx';
import { Approval, LinkClicks, NetworkOptions, Plugs, YouTubeApproval } from './_social-post-more.jsx';
import { actionsOf, delayLabel, partDelayOf, threadParts } from './_social-post-rules.js';
import { networkLabel } from '../../network-marks.js';
import './social-acct.css';

/** The tags of the post, ticked and unticked here. They live in GET /post-tags, not on the post itself. */
function Tags({ post, busy, onChange }) {
  const { product } = useOrkosi();
  const all = useLoad(() => api.get(`${SOCIAL}/tags`, { product: product.slug }), [product.slug]);
  const mine = useLoad(() => api.get(`${SOCIAL}/post-tags`, { post_ids: String(post.id) }).then(itemOf), [post.id]);
  const tags = listOf(all.data);
  if (all.loading && all.data === undefined) return <Skeleton lines={1} />;
  if (!tags.length) return null;
  const ids = (mine.data?.[post.id] || mine.data?.[String(post.id)] || []).map(Number);
  return (
    <div className="cm-checks" aria-label="Tags">
      {tags.map((t) => (
        <label key={t.id}>
          <input
            type="checkbox"
            checked={ids.includes(Number(t.id))}
            disabled={busy || mine.loading}
            onChange={async (e) => {
              const next = e.target.checked ? [...ids, Number(t.id)] : ids.filter((x) => x !== Number(t.id));
              if (await onChange(next)) mine.setData({ [post.id]: next });
            }}
          />
          {t.name}
        </label>
      ))}
    </div>
  );
}

/** The first comment and the thread parts as written, each with its wait. */
function Thread({ post }) {
  const parts = threadParts(post);
  if (!post.first_comment && !parts.length) return null;
  const wait = (minutes, after) => (minutes > 0 ? ` (${delayLabel(minutes)} after ${after})` : '');
  return (
    <Panel
      title={parts.length ? `Thread: ${parts.length + 1} parts` : 'First comment'}
      hint={parts.length ? 'The caption is part 1.' : undefined}
    >
      <div className="ok-stack">
        {parts.length > 0 && (
          <ol className="sp-thread" start={2}>
            {parts.map((part, i) => (
              <li key={i}>
                {part.text}
                {(part.media || []).length > 0 && (
                  <span className="muted">
                    {' '}
                    + {part.media.length} media file{part.media.length === 1 ? '' : 's'}
                  </span>
                )}
                {partDelayOf(post, i) > 0 && (
                  <span className="muted">{wait(partDelayOf(post, i), i === 0 ? 'the post' : `part ${i + 1}`)}</span>
                )}
              </li>
            ))}
          </ol>
        )}
        {post.first_comment && (
          <p className="cm-text">
            {/* (the panel is already titled "First comment" when there is no thread: only the wait is said then) */}
            {(parts.length > 0 || Number(post.first_comment_delay_minutes) > 0) && (
              <span className="muted">
                {parts.length ? 'First comment' : 'Goes out'}
                {wait(Number(post.first_comment_delay_minutes), 'the post')}:{' '}
              </span>
            )}
            {post.first_comment}
          </p>
        )}
      </div>
    </Panel>
  );
}

export function PostPage({ id, onBack, onEdit, onOpen }) {
  const base = `${SOCIAL}/posts/${id}`;
  const one = useLoad(() => api.get(base), [base]);
  const [move, setMove] = useState(false);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const p = itemOf(one.data);
  const back = { label: 'Social', onClick: onBack };
  if (!p)
    return (
      <Page back={back} title="Post">
        <Load state={one} skeleton={<Skeleton card height={220} />}>
          {() => null}
        </Load>
      </Page>
    );
  const act = async (question, work, done) => {
    if (question && !(await confirm(question))) return undefined;
    const out = await run(work, done);
    if (out) one.reload(true);
    return out;
  };
  const can = actionsOf(p);
  const names = [
    ...new Set((p.targets || []).map((t) => t.platform).filter(Boolean).length ? p.targets.map((t) => t.platform) : p.platforms || []),
  ]
    .map(networkLabel)
    .join(', ');
  const every = Number(p.repeat_every_days);
  return (
    <Page
      back={back}
      title={lineOf(p)}
      hint={names}
      actions={
        <>
          {can.publish && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={busy || can.publishHeld}
              title={can.publishHeld ? 'This post waits for approval before it can be published' : undefined}
              onClick={() =>
                act(
                  {
                    title: p.status === 'partial' ? 'Publish it where it is missing?' : 'Publish it now?',
                    body: `It goes to ${names} right away, for everyone to see.`,
                    yes: 'Publish now',
                  },
                  () => api.post(`${base}/publish`),
                  'Publishing.',
                )
              }
            >
              Publish now
            </button>
          )}
          {can.edit && (
            <button type="button" className="btn btn-sm" onClick={() => onEdit(p)}>
              Edit
            </button>
          )}
          {can.move && (
            <button type="button" className="btn btn-sm" onClick={() => setMove(true)}>
              Move
            </button>
          )}
          {can.cancel && (
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() => act(null, () => api.post(`${base}/cancel`), 'It will not go out.')}
            >
              Cancel it
            </button>
          )}
          {/* what is done seldom sits under More: the head keeps the next real action and what the state allows */}
          <Menu
            label="More"
            disabled={busy}
            items={[
              {
                label: 'Duplicate',
                icon: 'copy',
                do: async () => {
                  const copy = itemOf(await run(() => api.post(`${base}/duplicate`), 'Copied as a draft.'));
                  if (copy?.id) onOpen(copy);
                },
              },
              {
                label: 'Delete',
                icon: 'trash-2',
                danger: true,
                do: async () => {
                  const yes = await confirm({
                    title: 'Delete this post?',
                    body: p.published_at ? 'It leaves this list. What is already on the networks stays there.' : 'It is gone for good.',
                    yes: 'Delete',
                    danger: true,
                  });
                  if (yes && (await run(() => api.del(base), 'Deleted.'))) onBack();
                },
              },
            ]}
          />
        </>
      }
    >
      {asking}
      <Panel
        title="The post"
        actions={
          <>
            <StatusOf post={p} />
            {p.stalled && <StatusBadge status="warning" label="Stalled" />}
          </>
        }
      >
        <div className="ok-stack">
          {p.stalled && (
            <p className="cm-note is-warn">
              The publisher was interrupted while this post was going out. What was in flight may already be on the networks: check the
              accounts before publishing again.
            </p>
          )}
          {String(p.content || '').trim() && <p className="cm-text">{p.content}</p>}
          {p.media?.length > 0 && (
            <div className="cm-media">
              {p.media.map((m, i) => {
                const url = typeof m === 'string' ? m : m.url;
                if (!url) return null;
                return m.type === 'video' || /\.(mp4|mov|webm)(\?|$)/i.test(url) ? (
                  <Out key={`${url}-${i}`} href={url}>
                    Video
                  </Out>
                ) : (
                  <Picture key={`${url}-${i}`} src={url} size={96} alt={m.alt || 'A picture of the post'} />
                );
              })}
            </div>
          )}
          {p.error && !p.stalled && <p className="cm-note is-bad">{p.error}</p>}
          <Facts
            items={[
              ['Goes out', p.status === 'scheduled' ? fmt.time(p.scheduled_at) : null],
              ['Published', fmt.time(p.published_at)],
              ['Created', !p.published_at && p.status !== 'scheduled' ? fmt.time(p.created_at) : null],
              ['Link', p.link_url ? <Out href={p.link_url}>{p.link_url}</Out> : null],
              ['Hashtags', (p.hashtags || []).map((h) => (String(h).startsWith('#') ? h : `#${h}`)).join(' ')],
              [
                'Repeats',
                every
                  ? `Every ${every === 1 ? 'day' : `${every} days`}${p.repeat_until ? ` until ${fmt.time(p.repeat_until)}` : ', with no end date'}`
                  : null,
              ],
            ]}
          />
          {every > 0 && (
            <span>
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={() => act(null, () => api.post(`${base}/repeat/cancel`), 'It no longer repeats.')}
              >
                Stop repeating
              </button>
            </span>
          )}
          <Tags post={p} busy={busy} onChange={(tag_ids) => run(() => api.put(`${base}/tags`, { tag_ids }))} />
        </div>
      </Panel>
      <Thread post={p} />
      <NetworkOptions post={p} />
      <Targets key={p.updated_at || p.status} post={p} />
      <LinkClicks post={p} />
      <Plugs post={p} />
      <Approval post={p} onChanged={() => one.reload(true)} />
      <YouTubeApproval post={p} onChanged={() => one.reload(true)} />
      {move && (
        <FormModal
          title="Move the post"
          yes="Move"
          start={{ scheduled_at: p.scheduled_at }}
          fields={[{ key: 'scheduled_at', label: 'Day and time', type: 'datetime', required: true }]}
          onClose={() => setMove(false)}
          onSave={async (v) => {
            await api.post(`${base}/reschedule`, v);
            one.reload(true);
          }}
        />
      )}
    </Page>
  );
}
