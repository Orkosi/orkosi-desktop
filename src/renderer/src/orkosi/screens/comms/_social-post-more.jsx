/**
 * _social-post-more.jsx: the smaller panels of one post's page: the clicks of its short links, the plugs written
 * for it and what they did, what it asks of each network, the approval of a reviewer or the owner, and the person's
 * approval of an upload to YouTube.
 *
 *   GET  /marketing/social/links/clicks ?post_ids=      LIST [{ post_id, clicks, links: [{ code, short_url, original_url, clicks, last_clicked_at }] }]
 *   GET  /marketing/social/plugs ?post_id= · /plugs/runs ?post_id= · /plugs/options · DELETE /plugs/:id
 *   GET  /marketing/social/network-options ?account_id=  → { networks: [{ platform, label, options }] }
 *   GET/POST/DELETE /posts/:id/approval-links · GET /posts/:id/approval-comments · POST /posts/:id/approval
 *   GET  /posts/:id/youtube/approval → { waiting, targets: [{ state, late, approved_at }] } · POST /posts/:id/youtube/approve
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { Copy, Facts, Icon, Modal, Out, Panel, Rows, Skeleton, StatusBadge, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import { networkLabel } from '../../network-marks.js';
import { FormModal } from './_parts.jsx';
import { SOCIAL } from './_social-compose.jsx';
import { DECISION } from './_social-posts.jsx';
import {
  actionsOf,
  awaitsApproval,
  describeOptions,
  hasShortLink,
  optionsFromPost,
  plugSentence,
  runOutcome,
  youtubeView,
} from './_social-post-rules.js';

/** A small read that failed: calm words and a retry, inside a panel. */
const Refused = ({ error, onRetry }) => (
  <p className="cm-note is-bad" role="alert">
    This could not be read.{' '}
    <button type="button" className="sa-link" onClick={onRetry}>
      Try again
    </button>
    {error?.message ? ` (${error.message})` : ''}
  </p>
);

/** How often the short links of the post were clicked. Shown only for a post that carries one. */
export function LinkClicks({ post }) {
  const has = hasShortLink(post);
  const clicks = useLoad(() => api.get(`${SOCIAL}/links/clicks`, { post_ids: String(post.id) }), [post.id], { skip: !has });
  if (!has) return null;
  const entry = listOf(clicks.data).find((row) => Number(row.post_id) === Number(post.id));
  if (clicks.data !== undefined && !clicks.error && !entry) return null; // the link looks short but is not one of ours
  return (
    <Panel title="Link clicks" hint="Bots and the networks' own link previews are not counted.">
      {clicks.loading && clicks.data === undefined && <Skeleton lines={2} />}
      {clicks.error && <Refused error={clicks.error} onRetry={clicks.reload} />}
      {entry && (
        <div className="ok-stack">
          <strong>{fmt.num(entry.clicks)} clicks</strong>
          {entry.links.map((link) => (
            <div key={link.code} className="sp-link-row">
              <span className="sp-words">
                {link.short_url}
                <br />
                <span className="muted">goes to {link.original_url}</span>
              </span>
              <span className="sp-count">
                {fmt.num(link.clicks)} {link.clicks === 1 ? 'click' : 'clicks'}
                {link.last_clicked_at ? <span className="muted">, last {fmt.ago(link.last_clicked_at)}</span> : null}
              </span>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

/** The plugs written for this post, and what plugs did on it so far. */
export function Plugs({ post }) {
  const dep = [post.id];
  const options = useLoad(() => api.get(`${SOCIAL}/plugs/options`).then(itemOf), []);
  const plugs = useLoad(() => api.get(`${SOCIAL}/plugs`, { post_id: post.id }), dep);
  const runs = useLoad(() => api.get(`${SOCIAL}/plugs/runs`, { post_id: post.id }), dep);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const metrics = options.data?.metrics || [];
  const rows = listOf(plugs.data);
  const log = listOf(runs.data);
  const loading = (plugs.loading && plugs.data === undefined) || (runs.loading && runs.data === undefined);
  const error = plugs.error || runs.error;
  const nameOf = (plug) =>
    plug.repost_account_handle ? `@${String(plug.repost_account_handle).replace(/^@/, '')}` : plug.repost_account_name || '';
  return (
    <Panel title="Plugs" hint="A plug adds a comment or a repost by itself once the post does well. Plugs are written under Automations.">
      {asking}
      {loading && <Skeleton lines={2} />}
      {error && (
        <Refused
          error={error}
          onRetry={() => {
            plugs.reload();
            runs.reload();
          }}
        />
      )}
      {!loading && !error && !rows.length && !log.length && <p className="muted sp-quiet">None on this post.</p>}
      {rows.length > 0 && (
        <Rows
          items={rows.map((plug) => ({
            id: plug.id,
            icon: 'plug',
            title: (
              <>
                <NetworkMark id={plug.platform} size={14} /> {networkLabel(plug.platform)}
                {plug.status === 'paused' && (
                  <>
                    {' '}
                    <StatusBadge status="paused" />
                  </>
                )}
              </>
            ),
            sub: plugSentence(plug, { metrics, repostName: nameOf(plug) }, fmt.num),
            right: (
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove the ${networkLabel(plug.platform)} plug`}
                title="Remove this plug"
                disabled={busy}
                onClick={async () =>
                  (await confirm({ title: 'Remove this plug from the post?', yes: 'Remove', danger: true })) &&
                  (await run(() => api.del(`${SOCIAL}/plugs/${seg(plug.id)}`), 'Removed.')) &&
                  plugs.reload(true)
                }
              >
                <Icon name="trash-2" />
              </button>
            ),
          }))}
        />
      )}
      {log.length > 0 && (
        <Rows
          items={log.map((r) => {
            const out = runOutcome(r);
            return {
              id: r.id,
              title: r.plug_name,
              sub: `${fmt.time(r.created_at)} on ${networkLabel(r.platform)}${
                r.metric_value !== null && r.metric_value !== undefined
                  ? `. ${fmt.num(r.metric_value)} ${metrics.find((m) => m.id === r.metric)?.label || r.metric}${r.threshold ? ` of ${fmt.num(r.threshold)} needed` : ''}`
                  : ''
              }${r.detail ? `. ${r.detail}` : ''}`,
              right: (
                <>
                  <StatusBadge status={out.status} label={out.label} />
                  {r.permalink && <Out href={r.permalink}>{r.action === 'repost' ? 'The repost' : 'The comment'}</Out>}
                </>
              ),
            };
          })}
        />
      )}
    </Panel>
  );
}

/** What the post asks of each of its networks ("YouTube: Title: Launch day"). Nothing when it asks nothing. */
export function NetworkOptions({ post }) {
  const stored = optionsFromPost(post);
  const platforms = [
    ...new Set(
      ((post.targets || []).map((t) => t.platform).filter(Boolean).length
        ? post.targets.map((t) => t.platform)
        : post.platforms || []
      ).filter(Boolean),
    ),
  ];
  const asks = platforms.some((id) => stored[id]);
  const tiktok = (post.targets || []).find((t) => t.platform === 'tiktok')?.account_id ?? null;
  const table = useLoad(() => api.get(`${SOCIAL}/network-options`, tiktok ? { account_id: tiktok } : undefined).then(itemOf), [tiktok], {
    skip: !asks,
  });
  if (!asks) return null;
  const networks = Object.fromEntries((table.data?.networks || []).map((n) => [n.platform, n]));
  const lines = platforms
    .filter((id) => networks[id] && stored[id])
    .map((id) => ({ id, label: networks[id].label || networkLabel(id), rows: describeOptions(networks[id], stored[id]) }))
    .filter((line) => line.rows.length);
  return (
    <Panel title="Network options" hint="What this post asks of each network. Changing them means editing the post.">
      {table.loading && table.data === undefined && <Skeleton lines={1} />}
      {table.error && <Refused error={table.error} onRetry={table.reload} />}
      {table.data && !lines.length && <p className="muted sp-quiet">Nothing set. Each network gets the post in its usual form.</p>}
      {lines.length > 0 && (
        <Facts
          items={lines.map((line) => [
            line.label,
            line.rows.map((row) => `${row.label}: ${row.type === 'datetime' ? fmt.time(row.value) : row.value}`).join(', '),
          ])}
        />
      )}
    </Panel>
  );
}

/** Nothing goes to YouTube until a signed-in person approved that very post. */
export function YouTubeApproval({ post, onChanged }) {
  const shown =
    (post.platforms || []).includes('youtube') && ['scheduled', 'publishing', 'failed', 'partial'].includes(String(post.status));
  const status = useLoad(() => api.get(`${SOCIAL}/posts/${post.id}/youtube/approval`).then(itemOf), [post.id, post.updated_at], {
    skip: !shown,
  });
  const { run, busy } = useAct();
  if (!shown) return null;
  const view = youtubeView(status.data);
  if (!view.state && !status.error) return null;
  return (
    <Panel
      title="YouTube"
      actions={
        view.state === 'waiting' && (
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={busy}
            onClick={async () => {
              if (
                await run(
                  () => api.post(`${SOCIAL}/posts/${post.id}/youtube/approve`),
                  view.late ? 'Approved: it is uploaded now.' : 'Approved for YouTube.',
                )
              ) {
                status.reload(true);
                onChanged();
              }
            }}
          >
            <Icon name="check" /> {view.late ? 'Approve and upload now' : 'Approve for YouTube'}
          </button>
        )
      }
    >
      {status.error && <Refused error={status.error} onRetry={status.reload} />}
      {view.state && (
        <div className="ok-stack">
          <StatusBadge
            status={view.state === 'approved' ? 'done' : 'warning'}
            label={view.state === 'approved' ? `Approved${view.at ? ` ${fmt.time(view.at)}` : ''}` : 'Waits for your approval'}
          />
          <p className="muted sp-quiet">
            {view.state === 'approved'
              ? 'It goes to YouTube exactly as it is now. If the post changes, it waits for your approval again.'
              : view.late
                ? 'The time of this post passed while it waited for you, so nothing was uploaded. Read the post above: when you approve it, the video is uploaded to YouTube now.'
                : 'This video is not uploaded until you approve it. Read the post above, then approve it as it is. Changing it afterwards asks for your approval again.'}
          </p>
        </div>
      )}
    </Panel>
  );
}

/** A review link for somebody outside the team, and the owner's own approval. */
export function Approval({ post, onChanged }) {
  const base = `${SOCIAL}/posts/${post.id}`;
  const can = actionsOf(post);
  const links = useLoad(() => api.get(`${base}/approval-links`, { limit: 50 }), [base]);
  const said = useLoad(() => api.get(`${base}/approval-comments`, { limit: 100 }), [base]);
  const [url, setUrl] = useState('');
  const [ask, setAsk] = useState(false);
  const { run, busy } = useAct();
  const list = listOf(links.data);
  // nothing to say about a published post that never had a review
  if (!can.review && !post.needs_approval && !post.approval_status && links.data !== undefined && !list.length) return null;
  const decide = async (body, done) => {
    if (await run(() => api.post(`${base}/approval`, body), done)) {
      said.reload(true);
      onChanged();
    }
  };
  return (
    <Panel
      title="Approval"
      hint={
        post.needs_approval
          ? post.approval_status === 'approved'
            ? 'Approved: it goes out at its time.'
            : 'This post is not published until it is approved. Approve it yourself here, or send a review link to someone whose word you want first.'
          : 'Send a review link to get comments. This post does not wait for the answer.'
      }
      actions={
        <>
          {post.needs_approval && (
            <StatusBadge
              status={post.approval_status === 'approved' ? 'done' : post.approval_status === 'changes_requested' ? 'warning' : 'pending'}
              label={DECISION[post.approval_status] || DECISION.pending}
            />
          )}
          {can.review && awaitsApproval(post) && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={busy}
              onClick={() => decide({ decision: 'approved' }, 'Approved.')}
            >
              Approve
            </button>
          )}
          {can.review && post.needs_approval && (
            <button type="button" className="btn btn-sm" onClick={() => setAsk(true)}>
              Ask for changes
            </button>
          )}
          {can.review && (
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={async () => {
                const out = itemOf(await run(() => api.post(`${base}/approval-links`)));
                if (out?.url) setUrl(out.url);
                links.reload(true);
              }}
            >
              <Icon name="link" /> Make a review link
            </button>
          )}
        </>
      }
    >
      {links.loading && links.data === undefined ? (
        <Skeleton rows={1} cols={2} />
      ) : (
        <Rows
          empty={can.review ? 'No review link yet.' : 'No review link was made for this post.'}
          items={list.map((l) => ({
            id: l.id,
            icon: 'link',
            title: l.state === 'active' ? `Works until ${fmt.time(l.expires_at)}` : l.state === 'revoked' ? 'Stopped' : 'Expired',
            sub: `Made ${fmt.time(l.created_at)} · opened ${fmt.num(l.view_count || 0)} ${l.view_count === 1 ? 'time' : 'times'}`,
            right: l.state === 'active' && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={async () =>
                  (await run(() => api.del(`${base}/approval-links/${l.id}`), 'The link no longer works.')) && links.reload(true)
                }
              >
                Stop it
              </button>
            ),
          }))}
        />
      )}
      {listOf(said.data).length > 0 && (
        <Rows
          items={listOf(said.data).map((c, n) => ({
            id: n,
            title: `${c.author || 'A reviewer'}: ${DECISION[c.kind] || 'Comment'}`,
            sub: c.body,
            right: fmt.ago(c.at),
          }))}
        />
      )}
      {url && (
        <Modal
          title="The review link"
          hint="Copy it now: for safety it is shown only this once. Anyone who has it can see this post, comment and approve it, without signing in."
          onClose={() => setUrl('')}
        >
          <p className="cm-note">{url}</p>
          <Copy text={url} label="Copy the link" />
        </Modal>
      )}
      {ask && (
        <FormModal
          title="Ask for changes"
          yes="Ask"
          fields={[{ key: 'comment', label: 'What to change', type: 'area', required: true }]}
          onClose={() => setAsk(false)}
          onSave={(v) => decide({ decision: 'changes_requested', ...v }, 'Asked.')}
        />
      )}
    </Panel>
  );
}
