/**
 * _social-post.jsx: one post: what it says, where it goes, who approves it and what it did.
 * Routes (`/marketing/social`): GET /posts/:id, /posts/:id/metrics, POST /posts/:id/publish, /cancel, /duplicate, /reschedule,
 * /metrics/sync, /approval and /repeat/cancel, DELETE /posts/:id, GET/POST/DELETE /posts/:id/approval-links,
 * GET /posts/:id/approval-comments, GET /tags, PUT /posts/:id/tags.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Copy, Facts, Icon, Load, Modal, Out, Page, Panel, Picture, Rows, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { FormModal } from './_parts.jsx';
import { channelName } from './_channels.js';
import { SOCIAL } from './_social-compose.jsx';
import { DECISION, lineOf, StatusOf } from './_social-posts.jsx';

const TARGET = { pending: 'Waiting', publishing: 'Publishing', published: 'Published', failed: 'Not published', skipped: 'Skipped' };
function Approval({ post, onChanged }) {
  const base = `${SOCIAL}/posts/${post.id}`;
  const links = useLoad(() => api.get(`${base}/approval-links`, { limit: 50 }), [base]);
  const said = useLoad(() => api.get(`${base}/approval-comments`, { limit: 100 }), [base]);
  const [url, setUrl] = useState('');
  const [ask, setAsk] = useState(false);
  const { run, busy } = useAct();
  const decide = async (body, done) => {
    if (await run(() => api.post(`${base}/approval`, body), done)) {
      said.reload(true);
      onChanged();
    }
  };
  return (
    <Panel
      title="Approval"
      hint="Send a link to somebody outside your team: they read the post, approve it or ask for changes."
      actions={
        <>
          {post.needs_approval && post.approval_status !== 'approved' && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={busy}
              onClick={() => decide({ decision: 'approved' }, 'Approved.')}
            >
              Approve
            </button>
          )}
          {post.needs_approval && (
            <button type="button" className="btn btn-sm" onClick={() => setAsk(true)}>
              Ask for changes
            </button>
          )}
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
            New review link
          </button>
        </>
      }
    >
      <Rows
        empty="No review link yet."
        items={listOf(links.data).map((l) => ({
          id: l.id,
          icon: 'link',
          title: l.state === 'active' ? `Works until ${fmt.date(l.expires_at)}` : l.state === 'revoked' ? 'Stopped' : 'Expired',
          sub: `Opened ${fmt.num(l.view_count || 0)} times`,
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
      <Rows
        empty="Nobody said anything yet."
        items={listOf(said.data).map((c, n) => ({
          id: n,
          title: `${c.author || 'Somebody'}: ${DECISION[c.kind] || ''}`,
          sub: c.body,
          right: fmt.ago(c.at),
        }))}
      />
      {url && (
        <Modal title="The review link" hint="Copy it now: it is shown once." onClose={() => setUrl('')}>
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

export function PostPage({ id, onBack, onEdit, onOpen }) {
  const { product } = useOrkosi();
  const base = `${SOCIAL}/posts/${id}`;
  const one = useLoad(() => api.get(base), [base]);
  const numbers = useLoad(() => api.get(`${base}/metrics`), [base]);
  const tags = useLoad(() => api.get(`${SOCIAL}/tags`, { product: product.slug }), [product.slug]);
  const [move, setMove] = useState(false);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const p = itemOf(one.data);
  const back = { label: 'Social', onClick: onBack };
  if (!p)
    return (
      <Page back={back} title="Post">
        <Load state={one}>{() => null}</Load>
      </Page>
    );
  const act = async (question, work, done) => {
    if (question && !(await confirm(question))) return undefined;
    const out = await run(work, done);
    if (out) one.reload(true);
    return out;
  };
  const waits = p.status === 'scheduled';
  const open = p.status === 'draft' || waits || p.status === 'failed' || p.status === 'cancelled';
  const names = (p.platforms || []).map(channelName).join(', ');
  const mine = (p.tags || []).map((t) => t.id);
  const sum = (key) => Number(itemOf(numbers.data)?.totals?.[key] || 0);
  return (
    <Page
      back={back}
      title={lineOf(p)}
      hint={names}
      actions={
        <>
          {open && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={busy}
              onClick={() =>
                act(
                  { title: 'Publish it now?', body: `It goes to ${names} right away, for everyone to see.`, yes: 'Publish now' },
                  () => api.post(`${base}/publish`),
                  'Published.',
                )
              }
            >
              Publish now
            </button>
          )}
          {open && (
            <button type="button" className="btn btn-sm" onClick={() => onEdit(p)}>
              Edit
            </button>
          )}
          {waits && (
            <>
              <button type="button" className="btn btn-sm" onClick={() => setMove(true)}>
                Move
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={() => act(null, () => api.post(`${base}/cancel`), 'It will not go out.')}
              >
                Cancel it
              </button>
            </>
          )}
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            onClick={async () => {
              const copy = itemOf(await run(() => api.post(`${base}/duplicate`), 'Copied as a draft.'));
              if (copy?.id) onOpen(copy);
            }}
          >
            Duplicate
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            onClick={async () => {
              const yes = await confirm({
                title: 'Delete this post?',
                body: p.published_at ? 'It leaves this list. What is already on the networks stays there.' : 'It is gone for good.',
                yes: 'Delete',
                danger: true,
              });
              if (yes && (await run(() => api.del(base), 'Deleted.'))) onBack();
            }}
          >
            Delete
          </button>
        </>
      }
    >
      {asking}
      <Panel title="The post" actions={<StatusOf post={p} />}>
        <div className="ok-stack">
          <p className="cm-text">{p.content}</p>
          {p.media?.length > 0 && (
            <div className="cm-media">
              {p.media.map((m) =>
                m.type === 'video' ? (
                  <Out key={m.url} href={m.url}>
                    Video
                  </Out>
                ) : (
                  <Picture key={m.url} src={m.url} size={140} alt={m.alt || 'A picture of the post'} />
                ),
              )}
            </div>
          )}
          {p.error && <p className="cm-note is-bad">{p.error}</p>}
          <Facts
            items={[
              ['Goes out', waits ? fmt.time(p.scheduled_at) : null],
              ['Published', fmt.time(p.published_at)],
              ['Link', p.link_url],
              ['Hashtags', (p.hashtags || []).map((h) => `#${h}`).join(' ')],
              ['First comment', p.first_comment],
              ['Repeats', p.repeat_every_days ? `Every ${p.repeat_every_days} days` : null],
            ]}
          />
          {p.repeat_every_days > 0 && (
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() => act(null, () => api.post(`${base}/repeat/cancel`), 'It no longer repeats.')}
            >
              Stop repeating
            </button>
          )}
          {listOf(tags.data).length > 0 && (
            <div className="cm-checks">
              {listOf(tags.data).map((t) => (
                <label key={t.id}>
                  <input
                    type="checkbox"
                    checked={mine.includes(t.id)}
                    disabled={busy}
                    onChange={(e) =>
                      act(null, () =>
                        api.put(`${base}/tags`, { tag_ids: e.target.checked ? [...mine, t.id] : mine.filter((x) => x !== t.id) }),
                      )
                    }
                  />
                  {t.name}
                </label>
              ))}
            </div>
          )}
        </div>
      </Panel>
      <Panel flush title="Where it goes">
        <Rows
          empty="No account is chosen yet."
          items={(p.targets || []).map((t) => ({
            id: t.id,
            icon: 'at-sign',
            title: `${channelName(t.platform)}${t.account_name || t.account_handle ? `: ${t.account_name || t.account_handle}` : ''}`,
            sub: t.error,
            right: (
              <>
                <Badge tone={t.status === 'published' ? 'ok' : t.status === 'failed' ? 'bad' : 'muted'}>
                  {TARGET[t.status] || fmt.words(t.status)}
                </Badge>
                {t.permalink && <Out href={t.permalink}>See it</Out>}
              </>
            ),
          }))}
        />
      </Panel>
      {p.published_at && (
        <Panel
          title="What it did"
          actions={
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={async () =>
                (await run(() => api.post(`${base}/metrics/sync`), 'Read again from the networks.')) && numbers.reload(true)
              }
            >
              <Icon name="refresh-cw" /> Read again
            </button>
          }
        >
          <Facts
            items={[
              ['Seen', fmt.num(sum('impressions'))],
              ['Likes', fmt.num(sum('likes'))],
              ['Comments', fmt.num(sum('comments'))],
              ['Shares', fmt.num(sum('shares'))],
              ['Clicks', fmt.num(sum('clicks'))],
            ]}
          />
        </Panel>
      )}
      <Approval post={p} onChanged={() => one.reload(true)} />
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
