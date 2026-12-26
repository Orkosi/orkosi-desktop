/**
 * _talk.jsx — one conversation: what was said, the box to write in, files, and the cards a reply asks a yes on. The
 * assistant's chats and the agents' threads are the same thing at Orkosi, so both pages use it.
 *
 *   GET  /api/messaging/conversations/:id/messages      ?before&limit     { data: { messages, has_more } }
 *   POST /api/messaging/conversations/:id/messages      { content, attachments, client_message_id }
 *   POST /api/messaging/conversations/:id/attachments   a file, as `file`  → { data: { url } }
 *   POST /api/messaging/conversations/:id/stop | /read
 *
 * The app reads whole answers, not a live line of words: a message is sent without waiting (a reply can take longer
 * than a request may), and the thread is read again every moment until the reply is complete.
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Failed, Icon, Loading, Picture, Prose, fmt, useAct, useLoad } from '../../kit.jsx';
import { Cards } from './_talk-cards.jsx';
import { Face } from './_face.jsx';

const WAIT_MOST = 5 * 60 * 1000;
const path = (id) => `/messaging/conversations/${id}`;
const isPicture = (a) => /^image\//.test(a.content_type || '') || a.kind === 'image';

/**
 * `begin` makes the thread a first message goes to; `onBegun(id, when)` then shows it, and `asked` says there since
 * when its first answer is waited for.
 * @param {{ id?: string, begin?: () => Promise<string>, onBegun?: (id: string, when: number|null) => any, asked?: number|null, head: any, empty?: any, onSaid?: () => any, onSent?: () => any, send?: (id: string, said: any) => Promise<any> }} props
 */
export function Talk({ id, begin, onBegun, asked = null, head, empty = null, onSaid, onSent, send }) {
  const { toast, wall } = useOrkosi();
  const { run } = useAct();
  const [words, setWords] = useState('');
  const [files, setFiles] = useState([]);
  const [mine, setMine] = useState(null); // the message on its way
  const [since, setSince] = useState(asked); // when the reply that is waited for was asked
  const [older, setOlder] = useState({ rows: [], more: null });
  const end = useRef(null);
  const retry = useRef(null);
  const sending = useRef(false);
  const thread = useLoad(async () => itemOf(await api.get(`${path(id)}/messages`, { limit: 50 })), [id, since], {
    skip: !id,
    every: 20000,
    live: 'message',
  });
  const said = [...older.rows, ...(thread.data?.messages || [])];
  const last = said[said.length - 1];
  const writing = said.some((m) => m.status === 'streaming');
  const answered = since && last && last.sender_type !== 'user' && !writing && Date.parse(last.created_at) >= since - 5000;
  const waits = Boolean(mine) || (Boolean(since) && !answered);

  useEffect(() => {
    if (!since) return undefined;
    if (answered) {
      setSince(null);
      onSaid?.();
      return undefined;
    }
    const again = setInterval(() => thread.reload(true), 1500);
    const timer = setTimeout(() => setSince(null), Math.max(0, since + WAIT_MOST - Date.now()));
    return () => {
      clearInterval(again);
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the others are new at every drawing of the page
  }, [since, answered]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [last?.id, last?.content, mine]);
  useEffect(() => {
    // (seen is a courtesy to the other devices: a refusal changes nothing here)
    if (id && last?.id) api.post(`${path(id)}/read`).catch(() => {});
  }, [id, last?.id]);

  const say = async () => {
    const content = words.trim();
    if (sending.current || waits || (!content && !files.length)) return;
    sending.current = true;
    const when = Date.now();
    setMine({ content, files });
    setWords('');
    setFiles([]);
    try {
      const to = id || (await begin());
      const attachments = [];
      for (const file of files) attachments.push(itemOf(await api.upload(`${path(to)}/attachments`, [{ field: 'file', file }])).url);
      // A retry after a lost response must not charge twice for the same composed message.
      const same = retry.current?.content === content && retry.current.files === files;
      const clientId = same ? retry.current.clientId : crypto.randomUUID();
      retry.current = { content, files, clientId };
      const message = { content, client_message_id: clientId, ...(attachments.length ? { attachments } : {}) };
      const result = itemOf(await (send ? send(to, message) : api.post(`${path(to)}/messages`, message)));
      retry.current = null;
      const pending = result?.human_handling || result?.assistant_message ? null : when;
      onSent?.();
      if (!id) return void (await onBegun(to, pending));
      setSince(pending);
      await thread.reload(true);
    } catch (err) {
      if (!wall?.(err)) toast(err.message);
      setWords(content); // what was written is not lost when it could not be sent
      setFiles(files);
    } finally {
      sending.current = false;
      setMine(null);
    }
  };
  const readOlder = () =>
    run(async () => {
      const page = itemOf(await api.get(`${path(id)}/messages`, { before: said[0].id, limit: 50 }));
      setOlder({ rows: [...page.messages, ...older.rows], more: page.has_more });
    });
  const stop = async () => {
    await run(() => api.post(`${path(id)}/stop`));
    setSince(null);
    thread.reload(true);
  };
  return (
    <>
      {head}
      <div className="ac-said" aria-live="polite">
        {id && (older.more ?? thread.data?.has_more) && (
          <button type="button" className="btn btn-sm" onClick={readOlder}>
            Show earlier messages
          </button>
        )}
        {thread.error ? (
          <Failed error={thread.error} onRetry={thread.reload} />
        ) : id && !thread.data ? (
          <Loading />
        ) : (
          said.map((m) => <Message key={m.id} message={m} chat={id} reload={() => thread.reload(true)} />)
        )}
        {!said.length && !mine && (!id || thread.data) && (empty || <p className="muted">Nothing was said here yet.</p>)}
        {mine && (
          <div className="ac-msg is-mine">
            <div className="ac-msg-body">{mine.content || mine.files.map((f) => f.name).join(', ')}</div>
            <span className="ac-msg-foot">Sending</span>
          </div>
        )}
        {waits && !mine && !writing && (
          <p className="muted" role="status">
            <Icon name="loader-circle" className="spin" /> Writing the answer
          </p>
        )}
        <span ref={end} />
      </div>
      {files.length > 0 && (
        <div className="ac-line ac-files">
          {files.map((f, n) => (
            <span key={`${f.name}${n}`} className="chip">
              {f.name}
              <button
                type="button"
                className="btn-ghost"
                aria-label={`Leave ${f.name} out`}
                onClick={() => setFiles(files.filter((x) => x !== f))}
              >
                <Icon name="x" size={11} />
              </button>
            </span>
          ))}
        </div>
      )}
      <form
        className="ac-write"
        onSubmit={(e) => {
          e.preventDefault();
          say();
        }}
      >
        <label className="btn" title="Attach files">
          <Icon name="paperclip" />
          <input
            className="sr"
            type="file"
            disabled={Boolean(mine)}
            multiple
            aria-label="Attach files"
            onChange={(e) => {
              setFiles([...files, ...e.target.files].slice(0, 5));
              e.target.value = '';
            }}
          />
        </label>
        <textarea
          className="input"
          rows={1}
          aria-label="Message"
          placeholder="Write a message"
          value={words}
          disabled={Boolean(mine)}
          onChange={(e) => setWords(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            say();
          }}
        />
        {since && !answered && id ? (
          <button type="button" className="btn" onClick={stop}>
            Stop
          </button>
        ) : (
          <button type="submit" className="btn btn-primary" disabled={waits || (!words.trim() && !files.length)}>
            Send
          </button>
        )}
      </form>
    </>
  );
}

function Message({ message: m, chat, reload }) {
  const mine = m.sender_type === 'user';
  const persona = m.metadata?.persona;
  const files = m.metadata?.attachments || [];
  const who = mine ? '' : persona?.name || { admin: 'A person at Orkosi', system: 'Orkosi' }[m.sender_type] || 'Orkosi';
  if (!m.content && !files.length && !m.actions?.length && m.status !== 'failed') return null;
  return (
    <div className={`ac-msg ${mine ? 'is-mine' : ''}`}>
      {persona && (
        <div className="row">
          <Face agent={{ id: persona.agent_id, face_key: persona.face_key, face_url: persona.face_url }} size={20} />
          <strong>{persona.name}</strong> <span className="muted">{persona.role}</span>
        </div>
      )}
      {m.content && <div className="ac-msg-body">{mine ? m.content : <Prose text={m.content} />}</div>}
      {files.length > 0 && (
        <div className="ac-files">
          {files.map((a, n) =>
            isPicture(a) ? (
              <Picture key={n} src={a.url} alt={a.filename || 'Picture'} size={96} />
            ) : (
              <button
                key={n}
                type="button"
                className="chip"
                onClick={() => api.save(a.url.replace(/^\/api/, ''), undefined, a.filename || 'file').catch(() => {})}
              >
                <Icon name="download" size={12} /> {a.filename || 'File'}
              </button>
            ),
          )}
        </div>
      )}
      {!mine && <Cards message={m} chat={chat} reload={reload} />}
      <span className="ac-msg-foot">
        {m.status === 'failed'
          ? 'This answer could not be written. Send your message again.'
          : [who, fmt.time(m.created_at)].filter(Boolean).join(', ')}
      </span>
    </div>
  );
}
