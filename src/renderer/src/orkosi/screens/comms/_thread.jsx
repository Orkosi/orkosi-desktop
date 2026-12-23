/**
 * _thread.jsx: one conversation of the social inbox, with its reply box and what an agent drafted.
 * Routes (`/marketing/inbox`): GET /threads/:id, /threads/:id/messages, POST /threads/:id/messages, /read and /draft/send,
 * PATCH /threads/:id, DELETE /threads/:id/draft, POST /messages/:id/retry, /moderate, /react, GET /messages/:id/files/:n,
 * POST /marketing/social/media for a picture to send. The website hears of a new message at once; here the open
 * conversation is read every 5 seconds.
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { NetworkMark } from '../../NetworkMark.jsx';
import { Badge, Icon, Load, Modal, Out, Picture, Skeleton, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { FileButton, More, Pick, Said, SentFile, Write, pressKey, usePages } from './_parts.jsx';
import { INBOX, channelName } from './_channels.js';
import { TemplateFields, useTemplates } from './_template.jsx';
import { Stars } from './r2-inbox-bar.jsx';
import { authorOf, contactReach, groupMembers, kindNoun, ratingOf, replyBoxState, senderOfThread, threadTitle } from './r2-inbox-model.js';

const REACTION = {
  like: 'Like',
  love: 'Love',
  laugh: 'Laugh',
  haha: 'Haha',
  emphasize: 'Emphasize',
  question: 'Question',
  dislike: 'Dislike',
};
const STATE = {
  queued: 'Waiting to send',
  sending: 'Sending',
  sent: 'Sent',
  delivered: 'Delivered',
  read: 'Seen',
  failed: 'Not sent',
};

function Bubble({ m, caps, onAct, onReply, busy, rating }) {
  const comment = m.direction === 'inbound';
  return (
    <>
      <span>{authorOf(m)}</span>
      {comment && <Stars n={rating} />}
      <span>{fmt.time(m.platform_created_at || m.created_at)}</span>
      {m.deleted ? <span>Deleted</span> : m.hidden ? <span>Hidden from everyone else</span> : null}
      {!comment && !m.deleted && <span className={m.status === 'failed' ? 'ok-field-error' : ''}>{STATE[m.status] || ''}</span>}
      {m.status === 'failed' && (
        <>
          <span>{m.error || 'This message could not be sent.'}</span>
          <button type="button" disabled={busy} onClick={() => onAct('retry', m)}>
            Send again
          </button>
        </>
      )}
      {onReply && comment && !m.deleted && (
        <button type="button" onClick={() => onReply(m)}>
          Reply to this
        </button>
      )}
      {caps.like && comment && !m.deleted && (
        <button type="button" disabled={busy} onClick={() => onAct(m.liked ? 'unlike' : 'like', m)}>
          {m.liked ? 'Take the like back' : 'Like'}
        </button>
      )}
      {caps.moderate && comment && !m.deleted && (
        <>
          <button type="button" disabled={busy} onClick={() => onAct(m.hidden ? 'unhide' : 'hide', m)}>
            {m.hidden ? 'Show again' : 'Hide'}
          </button>
          <button type="button" disabled={busy} onClick={() => onAct('delete', m)}>
            Delete
          </button>
        </>
      )}
      {comment && caps.reactions?.length > 0 && (
        <Pick
          label="React"
          value=""
          onChange={(v) => v && onAct('react', m, v)}
          options={[{ id: '', label: 'React' }, ...caps.reactions.map((r) => ({ id: String(r), label: REACTION[r] || String(r) }))]}
        />
      )}
    </>
  );
}

/** A file of a message: one kept behind the business's connection is read through its own route. */
function Attached({ a, message, n }) {
  if (a.private || a.url?.startsWith('/api/'))
    return (
      <SentFile path={`${INBOX}/messages/${message}/files/${n}`} name={a.name} type={a.mime || (a.type === 'image' ? 'image/jpeg' : '')} />
    );
  if (a.type === 'image' && a.url) return <Picture src={a.url} size={180} alt={a.name || 'A picture'} />;
  return a.url ? <Out href={a.url}>{a.name || 'A file'}</Out> : <span className="chip">{a.name || 'A file'}</span>;
}

function Draft({ base, draft, onDone }) {
  const [text, setText] = useState(draft.body || '');
  const { run, busy } = useAct();
  const act = async (work, done) => (await run(work, done)) && onDone();
  return (
    <div className="cm-note">
      <p>
        <strong>{draft.agent_name || 'Your agent'} wrote a reply.</strong> Nothing is sent until you send it.
      </p>
      {draft.asks_owner && <p>It could not answer this from the facts you gave about the business: {draft.asks_owner}</p>}
      <textarea className="textarea input" rows={3} aria-label="The agent's reply" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="cm-actions">
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          disabled={busy}
          onClick={() => act(() => api.del(`${base}/draft`), 'Draft discarded.')}
        >
          Discard
        </button>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={busy || !text.trim()}
          onClick={() => act(() => api.post(`${base}/draft/send`, { body: text.trim() }), 'Sent.')}
        >
          Send this reply
        </button>
      </div>
    </div>
  );
}

function SendTemplate({ channelId, onClose, onSend }) {
  const templates = useTemplates(channelId);
  const [pick, setPick] = useState({ name: '', language: '', variables: [] });
  const { run, busy } = useAct();
  return (
    <Modal
      title="Send a template"
      hint="More than a day has passed since this person wrote, so WhatsApp only takes a message it approved before."
      yes="Send"
      busy={busy}
      disabled={!pick.name}
      onClose={onClose}
      onSubmit={async () => (await run(() => onSend(pick), 'Sent.')) && onClose()}
    >
      <TemplateFields state={templates} value={pick} onChange={setPick} />
    </Modal>
  );
}

export function Thread({ id, catalogue, senders = [], onChanged, onContact }) {
  const { go } = useOrkosi();
  const base = `${INBOX}/threads/${id}`;
  const thread = useLoad(() => api.get(base), [base], { every: 15000 });
  const said = usePages((page) => api.get(`${base}/messages`, page), [base], { every: 5000 });
  const [text, setText] = useState('');
  const [to, setTo] = useState(null);
  const [links, setLinks] = useState([]);
  const [template, setTemplate] = useState(false);
  const [label, setLabel] = useState('');
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const key = useRef(pressKey());
  const changed = useRef(onChanged);
  changed.current = onChanged;
  const t = itemOf(thread.data);
  const unread = Number(t?.unread_count) > 0;
  useEffect(() => {
    if (!unread) return;
    api
      .post(`${base}/read`)
      .then(() => changed.current())
      .catch(() => {});
  }, [base, unread]);

  const again = () => {
    thread.reload(true);
    said.reload(true);
    onChanged();
  };
  const post = (body) => api.post(`${base}/messages`, { ...body, client_message_id: key.current });
  const send = async () => {
    const body = { body: text.trim() };
    if (to) body.reply_to_message_id = Number(to.id);
    if (links.length) body.attachments = links;
    if (!t.window_open && t.human_agent_open) body.template = { name: 'human_agent' };
    if (!(await run(() => post(body), 'Sent.'))) return;
    key.current = pressKey();
    setText('');
    setTo(null);
    setLinks([]);
    again();
  };
  const attach = async ([file]) => {
    const up = itemOf(
      await run(() => api.upload('/marketing/social/media', [{ field: 'file', file }], { product_slug: t.product_slug || '' })),
    );
    if (up?.url) setLinks((old) => [...old, { type: up.type, url: up.url, name: file.name }]);
  };
  const act = async (name, m, value) => {
    if (name === 'delete') {
      const yes = await confirm({
        title: 'Delete this comment?',
        body: `It is deleted on ${channelName(t.channel)}, for everyone and for good.`,
        yes: 'Delete',
        danger: true,
      });
      if (!yes) return;
    }
    const work =
      name === 'retry'
        ? () => api.post(`${INBOX}/messages/${m.id}/retry`)
        : name === 'react'
          ? () => api.post(`${INBOX}/messages/${m.id}/react`, { reaction: value })
          : () => api.post(`${INBOX}/messages/${m.id}/moderate`, { action: name });
    if (await run(work)) again();
  };
  const patch = async (body, done) => (await run(() => api.patch(base, body), done)) && again();

  return (
    <Load state={thread} skeleton={<Skeleton lines={5} />}>
      {() => {
        const caps = catalogue.find((c) => c.id === t.channel)?.capabilities || {};
        // (the page of messages is the newest ones, the oldest of them first; earlier pages go before it)
        const rows = [...said.rows].sort(
          (a, b) => Date.parse(a.platform_created_at || a.created_at) - Date.parse(b.platform_created_at || b.created_at),
        );
        // (the website's rules: a free answer, one written by hand after the window closed, a template only, or nothing)
        const box = replyBoxState({ thread: t, capabilities: caps, sender: senderOfThread(senders, t), nameOf: channelName });
        const closed = box.mode !== 'reply';
        const canTemplate = caps.templates && t.channel_id && box.mode !== 'blocked';
        const isComment = t.kind === 'comment';
        return (
          <section className="cm-talk" aria-label={`Conversation with ${threadTitle(t, channelName)}`}>
            <header className="cm-talk-head">
              <div>
                <h2>
                  <NetworkMark id={t.channel} size={15} className="r2i-mark" />
                  {threadTitle(t, channelName)}
                </h2>
                <span className="muted">
                  {channelName(t.channel)} · {kindNoun(t.kind, t)}
                  {contactReach(t.contact) ? ` · ${contactReach(t.contact)}` : ''}
                  {groupMembers(t)?.length ? ` · With ${groupMembers(t).join(', ')}` : ''}
                </span>{' '}
                {t.kind === 'review' && <Stars n={ratingOf(null, t)} />}{' '}
                {t.status !== 'open' && <Badge tone={t.status === 'spam' ? 'bad' : 'muted'}>{fmt.words(t.status)}</Badge>}
              </div>
              <div className="cm-actions">
                {t.contact && onContact && (
                  <button type="button" className="btn btn-sm" onClick={() => onContact(t.contact)}>
                    Contact
                  </button>
                )}
                {t.status !== 'spam' && (
                  <button type="button" className="btn btn-sm" disabled={busy} onClick={() => patch({ status: 'spam' }, 'Marked as spam.')}>
                    Spam
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => patch({ status: t.status === 'open' ? 'closed' : 'open' }, t.status === 'open' ? 'Closed.' : 'Reopened.')}
                >
                  {t.status === 'open' ? 'Close' : 'Reopen'}
                </button>
              </div>
            </header>
            {asking}
            {t.context?.excerpt && (
              <div className="cm-note">
                {t.context.excerpt}{' '}
                {t.context.url && <Out href={t.context.url}>{t.kind === 'review' ? 'See the review' : 'See the post'}</Out>}
              </div>
            )}
            <Said
              before={said.total > said.rows.length && <More list={said} />}
              empty={said.data ? undefined : 'Reading the messages'}
              items={rows.map((m) => ({
                id: m.id,
                side: m.direction === 'outbound' ? 'out' : 'in',
                body: m.deleted ? 'This message was deleted.' : m.body,
                hidden: m.hidden || m.deleted,
                more: (m.attachments || []).map((a, n) => <Attached key={n} a={a} message={m.id} n={n} />),
                foot: (
                  <Bubble
                    m={m}
                    caps={isComment ? caps : { reactions: caps.reactions }}
                    busy={busy}
                    rating={t.kind === 'review' && m.direction === 'inbound' ? ratingOf(m, t) : null}
                    onAct={act}
                    onReply={isComment ? setTo : null}
                  />
                ),
              }))}
            />
            <Write
              value={text}
              onChange={setText}
              onSend={send}
              busy={busy}
              disabled={closed}
              ready={Boolean(text.trim()) || links.length > 0}
              placeholder={closed ? 'Nothing can be written here now.' : box.placeholder}
              tools={
                <>
                  {caps.attachments && !closed && !isComment && (
                    <FileButton
                      label="Attach"
                      icon="paperclip"
                      disabled={busy}
                      accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime"
                      onFiles={attach}
                    />
                  )}
                  {canTemplate && box.mode !== 'template' && (
                    <button type="button" className="btn btn-sm" onClick={() => setTemplate(true)}>
                      Send a template
                    </button>
                  )}
                  {(t.labels || []).map((l) => (
                    <button
                      key={l}
                      type="button"
                      className="chip"
                      aria-label={`Take the label ${l} off`}
                      disabled={busy}
                      onClick={() => patch({ labels: t.labels.filter((x) => x !== l) })}
                    >
                      {l} <Icon name="x" size={11} />
                    </button>
                  ))}
                </>
              }
            >
              {t.agent_draft && <Draft key={t.agent_draft.id || t.agent_draft.body} base={base} draft={t.agent_draft} onDone={again} />}
              {box.reason && (
                <div className={`cm-note r2i-note-row ${box.mode === 'blocked' ? 'is-warn' : ''}`} role="status">
                  <span>{box.reason}</span>
                  {box.fix === 'reconnect' && (
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => go('social', { tab: 'accounts' })}>
                      Reconnect the account
                    </button>
                  )}
                  {box.fix === 'contact' && t.contact && onContact && (
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => onContact(t.contact)}>
                      Open the contact
                    </button>
                  )}
                  {box.mode === 'template' && canTemplate && (
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => setTemplate(true)}>
                      Send a template
                    </button>
                  )}
                </div>
              )}
              {to && (
                <p className="muted">
                  Replying to {to.author_name || 'a comment'}: {String(to.body || '').slice(0, 80)}{' '}
                  <button type="button" className="cm-link" onClick={() => setTo(null)}>
                    Reply to all of it instead
                  </button>
                </p>
              )}
              {links.map((l) => (
                <button
                  key={l.url}
                  type="button"
                  className="chip"
                  aria-label="Take it off"
                  onClick={() => setLinks(links.filter((x) => x !== l))}
                >
                  {l.name} <Icon name="x" size={11} />
                </button>
              ))}
              <div className="cm-filters">
                <input
                  className="input cm-label"
                  aria-label="Add a label"
                  placeholder="Add a label"
                  maxLength={60}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' || !label.trim()) return;
                    e.preventDefault();
                    patch({ labels: [...new Set([...(t.labels || []), label.trim()])] }, 'Label added.');
                    setLabel('');
                  }}
                />
              </div>
            </Write>
            {template && (
              <SendTemplate
                channelId={t.channel_id}
                onClose={() => setTemplate(false)}
                onSend={async (pick) => {
                  const out = await post({ template: pick });
                  key.current = pressKey();
                  again();
                  return out;
                }}
              />
            )}
          </section>
        );
      }}
    </Load>
  );
}
