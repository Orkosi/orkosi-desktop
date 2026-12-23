/**
 * _mailbox-thread.jsx: one conversation, and one message of the site's contact form. A message is shown as its
 * words: its HTML is never put into the page.
 * Routes (under /apps/:id/mailbox): GET/PATCH /threads/:id,
 * GET /threads/:id/messages/:messageId/attachments/:index, POST /drafts, GET/PATCH /leads/:id.
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Copy, Facts, Icon, Load, Page, Panel, Skeleton, fmt, useAct, useLoad } from '../../kit.jsx';
import { Note, Pick, PlainText, htmlToText } from './_parts.jsx';
import { ACTION_LABELS, CHANGES, changeNotice, comingTime, threadActions } from './_mailbox-words.js';
import { When } from './_mailbox-when.jsx';

const person = (p) => (p ? (p.name ? `${p.name} <${p.address}>` : p.address || String(p)) : '');
const people = (list) => (Array.isArray(list) ? list : list ? [list] : []).map(person).filter(Boolean).join(', ');

/** Whether a message opens unfolded: every one of a short conversation, else the last, the unread and the failed. */
const startsOpen = (m, n, all) => all.length <= 3 || n === all.length - 1 || m.read === false || m.status === 'failed';

export function Thread({ base, id, labels, onBack, onWrite, onDelete, onUndoable, asking }) {
  const { run, busy } = useAct();
  const path = `${base}/threads/${seg(id)}`;
  // (reading a conversation marks it read at the server)
  const state = useLoad(() => api.get(path), [path]);
  const data = itemOf(state.data);
  const thread = data?.thread || data;
  const messages = data?.messages || [];
  const last = messages[messages.length - 1];
  // (an answer from the Trash or Spam would go out from there: the website moves it out first, and so does this)
  const canWrite = thread && !thread.trashed && !thread.spam;

  const change = async (body) => {
    const notice = changeNotice(body, 1);
    const said = notice?.text;
    // (a change that can be taken back is said by the Mailbox with its Undo, once this page is left)
    const out = await run(() => api.patch(path, body), notice?.undo ? undefined : said ? `${said}.` : 'Saved.');
    if (!out) return;
    if (notice?.undo) onUndoable?.({ ...notice, ids: [thread.id] });
    if (said || body.read === false) onBack();
    else state.reload(true);
  };
  const write = async (mode) => {
    const draft = itemOf(
      await run(() => api.post(`${base}/drafts`, { mode, thread_id: thread.id, ...(last ? { reply_to_message_id: last.id } : {}) })),
    );
    if (draft) onWrite(draft);
  };
  const mine = labels.filter((l) => (thread?.label_ids || []).includes(l.id));
  const others = labels.filter((l) => !(thread?.label_ids || []).includes(l.id));

  return (
    <Page
      title={thread?.subject || (thread ? 'No subject' : 'Conversation')}
      hint={people(thread?.counterpart)}
      back={{ label: 'Mailbox', onClick: onBack }}
      actions={
        thread && !canWrite ? (
          <span className="r2-no-reply">{thread.trashed ? 'Restore it from the Trash to answer.' : 'Move it out of Spam to answer.'}</span>
        ) : (
          thread && (
            <>
              <button type="button" className="btn" disabled={busy} onClick={() => write('forward')}>
                <Icon name="forward" /> Forward
              </button>
              <button type="button" className="btn" disabled={busy} onClick={() => write('reply_all')}>
                <Icon name="reply-all" /> Reply to all
              </button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => write('reply')}>
                <Icon name="reply" /> Reply
              </button>
            </>
          )
        )
      }
    >
      {asking}
      <Load state={state} skeleton={<Skeleton lines={8} />}>
        {() => (
          <div className="ok-stack">
            <div className="em-bar" role="toolbar" aria-label="This conversation">
              {threadActions({ ...thread, unread: false }).map((action) => {
                if (action === 'snooze')
                  return <When key={action} kind="snooze" disabled={busy} onPick={(at) => change({ snoozed_until: at })} />;
                if (action === 'label')
                  return others.length ? (
                    <Pick
                      key={action}
                      name="Label"
                      value=""
                      disabled={busy}
                      onChange={(v) => v && change({ add_labels: [Number(v)] })}
                      options={[['', 'Add a label'], ...others.map((l) => [l.id, l.name])]}
                    />
                  ) : null;
                return (
                  <button
                    key={action}
                    type="button"
                    className={`btn btn-sm ${action === 'delete' ? 'btn-danger' : ''}`}
                    disabled={busy}
                    onClick={() => (action === 'delete' ? onDelete(thread.id) : change(CHANGES[action]))}
                  >
                    {ACTION_LABELS[action]}
                  </button>
                );
              })}
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => change({ starred: !thread.starred })}>
                <Icon name="star" /> {thread.starred ? 'Remove star' : 'Star'}
              </button>
              {mine.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  title="Take this label off"
                  onClick={() => change({ remove_labels: [l.id] })}
                >
                  <i className={`em-dot is-${l.color}`} /> {l.name} <Icon name="x" size={11} />
                </button>
              ))}
            </div>
            {thread.snoozed && <Note tone="info">This conversation comes back to the Inbox {comingTime(thread.snoozed_until)}.</Note>}
            {messages.map((m, n) => (
              <Message key={m.id} m={m} path={path} open={startsOpen(m, n, messages)} />
            ))}
          </div>
        )}
      </Load>
    </Page>
  );
}

function Message({ m, path, open: start }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [open, setOpen] = useState(start);
  const keep = async (a) => {
    const out = await run(() => api.save(`${path}/messages/${seg(m.id)}/attachments/${seg(a.index)}`, undefined, a.filename));
    if (out?.saved) toast('The file is saved.', 'ok');
  };
  const words = String(m.text || '').trim() || htmlToText(m.html);
  return (
    <article className="em-message" aria-label={`Message from ${people(m.from)}`}>
      <header>
        <span className="em-cell">
          <strong>{people(m.from) || (m.direction === 'out' ? 'You' : 'Unknown')}</strong>
          <span className="muted">
            To {people(m.to)}
            {people(m.cc) ? `, copy to ${people(m.cc)}` : ''}
          </span>
        </span>
        <span className="em-badges">
          {m.automatic && <Badge>Automatic</Badge>}
          {m.status === 'failed' && <Badge tone="bad">Not sent</Badge>}
          <span className="muted">{fmt.time(m.received_at || m.sent_at || m.created_at)}</span>
          <button
            type="button"
            className="icon-btn"
            aria-label={open ? 'Fold this message' : 'Unfold this message'}
            onClick={() => setOpen(!open)}
          >
            <Icon name={open ? 'chevron-up' : 'chevron-down'} />
          </button>
        </span>
      </header>
      {open && (
        <div className="em-inside">
          {m.warning && (
            <Note tone="warn" title="This message may not come from who it says.">
              {typeof m.warning === 'string' ? m.warning : 'Be careful with its links and with what it asks for.'}
            </Note>
          )}
          {m.error && <Note tone="bad">{m.error}</Note>}
          {words ? <PlainText text={words} /> : <p className="muted">This message has no words in it.</p>}
          {m.attachments?.length > 0 && (
            <div className="em-ticks">
              {m.attachments.map((a) => (
                <button
                  key={a.index}
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  title="Keep it on this computer"
                  onClick={() => keep(a)}
                >
                  <Icon name="paperclip" size={12} /> {a.filename} ({fmt.bytes(a.size)})
                </button>
              ))}
            </div>
          )}
          {m.written_by?.name && <p className="muted">Written by {m.written_by.name}.</p>}
        </div>
      )}
    </article>
  );
}

export function Lead({ base, id, onBack, onAnswer }) {
  const { run, busy } = useAct();
  const path = `${base}/leads/${seg(id)}`;
  const state = useLoad(async () => {
    const body = await api.get(path);
    // opened is read, as in the Inbox
    if (itemOf(body)?.unread) await api.patch(path, { read: true }).catch(() => {});
    return body;
  }, [path]);
  const lead = itemOf(state.data);
  const change = async (body, said) => {
    if (await run(() => api.patch(path, body), said)) onBack();
  };
  const answer = async () => {
    const start = lead.thread?.id ? { mode: 'reply', thread_id: lead.thread.id } : { mode: 'new', lead_id: Number(lead.id) };
    const draft = itemOf(await run(() => api.post(`${base}/drafts`, start)));
    if (draft) onAnswer(draft);
  };
  return (
    <Page
      title={lead?.subject || 'Contact form message'}
      hint={people(lead?.counterpart)}
      back={{ label: 'Mailbox', onClick: onBack }}
      actions={
        lead && (
          <>
            <button type="button" className="btn" disabled={busy} onClick={() => change({ read: false }, 'Marked as unread.')}>
              Mark as unread
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => change({ archived: !lead.archived }, lead.archived ? 'Moved back.' : 'Archived.')}
            >
              {lead.archived ? 'Move back' : 'Archive'}
            </button>
            {lead.can_reply && (
              <button type="button" className="btn btn-primary" disabled={busy} onClick={answer}>
                <Icon name="reply" /> Reply
              </button>
            )}
          </>
        )
      }
    >
      <Load state={state}>
        {() => (
          <div className="ok-stack">
            <Panel title="Who wrote" actions={lead.phone && <Copy text={lead.phone} label="Copy the number" />}>
              <Facts
                items={[
                  ['Name', lead.counterpart?.name],
                  ['E-mail', lead.counterpart?.address],
                  ['Phone', lead.phone],
                  ['Page', lead.source_path],
                  ['When', fmt.time(lead.last_message_at)],
                ]}
              />
            </Panel>
            {lead.replied && <Note tone="ok">This message was answered.</Note>}
            <Panel title="Their message">
              <PlainText text={lead.message} />
            </Panel>
          </div>
        )}
      </Load>
    </Page>
  );
}
