/**
 * _chat.jsx: one conversation of Chats. Reading it marks it read, as on the website; it is read again every 4 seconds.
 * Routes (`/customer-apps/:app/user-chats/:id`): GET, PATCH (status, who it is assigned to, until when it is snoozed),
 * POST reply, note, draft, typing, upload; GET …/user-chats/files/:id for a file somebody sent.
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Icon, Load, Out, Skeleton, fmt, toneOf, useAct, useLoad } from '../../kit.jsx';
import { FileButton, Pick, Said, SentFile, Write, visitorName } from './_parts.jsx';
import { ChatSide } from './_chat-side.jsx';
import { chatHandling, sourcesLine } from './r2-inbox-model.js';

const NO_DRAFT = {
  no_articles: 'Publish a help article first: drafts are written from your Help center.',
  not_covered: 'Your help articles do not cover this question, so there is no draft. Write the reply yourself.',
  no_credits: 'There are not enough credits for an AI draft.',
  no_question: 'The user has not asked anything yet.',
};
const MB10 = 10 * 1024 * 1024;

/** When a snoozed chat comes back. */
function until(id) {
  if (id !== 'tomorrow') return new Date(Date.now() + { '1h': 1, '4h': 4, week: 7 * 24 }[id] * 3600e3).toISOString();
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d.toISOString();
}

const readFile = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error('This file could not be read.'));
    reader.readAsDataURL(file);
  });

export function Chat({ id, app, team, canned, articles, onChanged }) {
  const { toast } = useOrkosi();
  const base = `/customer-apps/${app}/user-chats/${id}`;
  const chat = useLoad(() => api.get(base), [base], { every: 4000 });
  const [text, setText] = useState('');
  const [note, setNote] = useState(false);
  const [files, setFiles] = useState([]);
  const { run, busy } = useAct();
  const typed = useRef(0);
  const tell = useRef(onChanged);
  tell.current = onChanged;
  // (opening it marked it read: the list says so too)
  const read = chat.data !== undefined;
  useEffect(() => {
    if (read) tell.current();
  }, [read]);

  const again = async () => {
    await chat.reload(true);
    onChanged();
  };
  const change = async (body, done) => (await run(() => api.patch(base, body), done)) && again();
  const write = (value) => {
    setText(value);
    if (!note && value && Date.now() - typed.current > 3000) {
      typed.current = Date.now();
      api.post(`${base}/typing`).catch(() => {});
    }
  };
  const send = async () => {
    const body = note ? { body: text.trim() } : { body: text.trim(), attachments: files.map((f) => f.id) };
    if (!note && !files.length) delete body.attachments;
    if (!(await run(() => api.post(`${base}/${note ? 'note' : 'reply'}`, body), note ? 'Note added.' : 'Sent.'))) return;
    setText('');
    setFiles([]);
    again();
  };
  const draft = async () => {
    const out = itemOf(await run(() => api.post(`${base}/draft`)));
    if (!out) return;
    if (out.draft) {
      setNote(false);
      setText(out.draft);
      toast(
        out.sources?.length
          ? `Written from: ${out.sources.map((s) => s.title).join(', ')}. Read it before you send it.`
          : 'Read it before you send it.',
        'ok',
      );
    } else toast(NO_DRAFT[out.reason] || 'There is no draft for this question.');
  };
  const attach = async (picked) => {
    for (const file of picked.slice(0, 5 - files.length)) {
      if (file.size > MB10) {
        toast(`${file.name} is larger than 10 MB.`);
        continue;
      }
      const up = await run(async () =>
        api.post(`${base}/upload`, { name: file.name, type: file.type || 'application/octet-stream', data: await readFile(file) }),
      );
      if (up) setFiles((old) => [...old, itemOf(up)]);
    }
  };
  // "/" and a few letters: a saved reply or a published help article
  const slash = !note && /^\/([\w-]*)$/.exec(text);
  const offers = slash
    ? [
        ...canned.map((c) => ({ id: `c${c.id}`, words: `${c.shortcut || ''} ${c.title}`, title: c.title, put: c.body })),
        ...articles.map((a) => ({ id: `a${a.id}`, words: a.title, title: `Article: ${a.title}`, put: a.body_md })),
      ]
        .filter((o) => o.words.toLowerCase().includes(slash[1].toLowerCase()))
        .slice(0, 6)
    : [];

  return (
    <Load state={chat} skeleton={<Skeleton lines={5} />}>
      {(body) => {
        const { conversation: c, messages = [] } = itemOf(body);
        const lastOut = messages.findLast((m) => m.author === 'owner' || m.author === 'ai');
        const seen = lastOut && c.visitor_read_at && new Date(c.visitor_read_at) >= new Date(lastOut.sent_at);
        return (
          <>
            <section className="cm-talk" aria-label={`Conversation with ${visitorName(c)}`}>
              <header className="cm-talk-head">
                <div>
                  <h2>{c.subject || visitorName(c)}</h2>
                  <span className="muted">
                    Started {fmt.time(c.created_at)}
                    {c.page_url ? (
                      <>
                        {' '}
                        · from <Out href={c.page_url}>{c.page_title || c.page_url}</Out>
                      </>
                    ) : null}
                  </span>{' '}
                  <Badge tone={toneOf(c.status)}>{fmt.words(c.status)}</Badge>{' '}
                  {c.status === 'snoozed' && c.snoozed_until && <span className="muted">until {fmt.time(c.snoozed_until)} </span>}
                  {c.visitor_online && <Badge tone="ok">On your site now</Badge>}{' '}
                  <Badge tone={chatHandling(c).tone}>{chatHandling(c).label}</Badge>
                </div>
                <div className="cm-actions">
                  <Pick
                    label="Assign to"
                    disabled={busy}
                    value={c.assignee_user_id ? String(c.assignee_user_id) : ''}
                    onChange={(v) => change({ assignee_user_id: v ? Number(v) : null }, v ? 'Assigned.' : 'Assigned to nobody.')}
                    options={[{ id: '', label: 'Nobody' }, ...team.map((p) => ({ id: String(p.user_id), label: p.name || p.email }))]}
                  />
                  {c.status === 'open' && (
                    <Pick
                      label="Snooze"
                      disabled={busy}
                      value=""
                      onChange={(v) => v && change({ status: 'snoozed', snoozed_until: until(v) }, 'Snoozed.')}
                      options={[
                        { id: '', label: 'Snooze' },
                        { id: '1h', label: '1 hour' },
                        { id: '4h', label: '4 hours' },
                        { id: 'tomorrow', label: 'Tomorrow 9:00' },
                        { id: 'week', label: 'Next week' },
                      ]}
                    />
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() =>
                      c.status === 'closed' ? change({ status: 'open' }, 'Reopened.') : change({ status: 'closed' }, 'Closed.')
                    }
                  >
                    {c.status === 'closed' ? 'Reopen' : 'Close'}
                  </button>
                </div>
              </header>
              <Said
                items={messages.map((m) => ({
                  id: m.id,
                  side: m.author === 'visitor' ? 'in' : m.author === 'note' ? 'note' : 'out',
                  body: m.body,
                  more: (m.attachments || []).map((a) => (
                    <SentFile
                      key={a.id}
                      path={`/customer-apps/${app}/user-chats/files/${a.id}`}
                      name={a.name}
                      type={a.type}
                      size={a.size}
                    />
                  )),
                  foot: (
                    <>
                      {m.author === 'note' && <strong>Private note</strong>}
                      <span>{m.author === 'visitor' ? visitorName(c) : m.author === 'ai' ? 'AI assistant' : m.author_name || 'You'}</span>
                      {m.channel === 'email' && <span>by e-mail</span>}
                      <span>{fmt.time(m.sent_at)}</span>
                      {m === lastOut && seen && <span>Seen {fmt.ago(c.visitor_read_at)}</span>}
                      {sourcesLine(m.citations) && <span className="r2i-sources">{sourcesLine(m.citations)}</span>}
                    </>
                  ),
                }))}
              />
              <Write
                value={text}
                onChange={write}
                onSend={send}
                busy={busy}
                yes={note ? 'Add note' : 'Send'}
                label={note ? 'Private note' : 'Your reply'}
                placeholder={note ? 'Only your team sees this note' : 'Write a reply, or / for a saved one'}
                ready={Boolean(text.trim()) || (!note && files.length > 0)}
                tools={
                  <>
                    <button
                      type="button"
                      className={`btn btn-sm ${note ? 'btn-primary' : ''}`}
                      aria-pressed={note}
                      onClick={() => setNote(!note)}
                    >
                      <Icon name="sticky-note" /> Note
                    </button>
                    {!note && (
                      <>
                        <FileButton label="Attach" icon="paperclip" multiple disabled={busy || files.length >= 5} onFiles={attach} />
                        <button type="button" className="btn btn-sm" disabled={busy} onClick={draft}>
                          <Icon name="sparkles" /> Draft with AI
                        </button>
                      </>
                    )}
                  </>
                }
              >
                {c.visitor_typing && <span className="muted">{visitorName(c)} is writing…</span>}
                {offers.length > 0 && (
                  <div className="cm-checks">
                    {offers.map((o) => (
                      <button key={o.id} type="button" className="btn btn-sm" onClick={() => setText(o.put)}>
                        {o.title}
                      </button>
                    ))}
                  </div>
                )}
                {files.length > 0 && (
                  <div className="cm-checks">
                    {files.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        className="chip"
                        aria-label={`Take ${f.name} off`}
                        onClick={() => setFiles(files.filter((x) => x.id !== f.id))}
                      >
                        {f.name} <Icon name="x" size={11} />
                      </button>
                    ))}
                  </div>
                )}
              </Write>
            </section>
            <ChatSide app={app} base={base} c={c} />
          </>
        );
      }}
    </Load>
  );
}
