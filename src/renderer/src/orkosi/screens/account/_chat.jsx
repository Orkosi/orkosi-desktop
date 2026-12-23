/**
 * _chat.jsx — the conversations with Orkosi's assistant: the list at the left, the one in front at the right.
 *
 *   GET    /api/messaging/conversations         ?limit&q&kind    { data: { conversations } }
 *   POST   /api/messaging/conversations         { channel, kind, fresh, title }   a new chat ends the one that is open
 *   PATCH  /api/messaging/conversations/:id     { title } | { pinned }
 *   DELETE /api/messaging/conversations/:id
 *   POST   /api/messaging/conversations/:id/escalate | /escalate/cancel   ask for a person of Orkosi, take it back
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Empty, Field, Icon, Load, Modal, Rows, SearchBox, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Talk } from './_talk.jsx';

const path = (id) => `/messaging/conversations/${id}`;

export function Chat() {
  const [find, setFind] = useState('');
  const [picked, setPicked] = useState(null);
  const [fresh, setFresh] = useState(false);
  const [begun, setBegun] = useState(null); // a new chat whose first answer is on its way: `{ id, when }`
  const { run, busy } = useAct();
  const list = useLoad(() => api.get('/messaging/conversations', { limit: 50, q: find.trim() || undefined }), [find], { every: 30000 });
  // (threads of the persona agents have their own page; a person's support thread is part of this list)
  const all = listOf(list.data, 'conversations');
  const current = fresh ? null : all.find((c) => c.id === picked) || (find ? null : all[0]) || null;

  /** The thread a first message goes to: made when it is sent, so an unused "New chat" leaves nothing behind. */
  const begin = async () => {
    const body = await api.post('/messaging/conversations', { channel: 'in_app', kind: 'assistant', fresh: true });
    return itemOf(body).conversation.id;
  };
  return (
    <div className="ac-chat">
      <aside className="ac-chat-list" aria-label="Conversations">
        <div className="ac-chat-find ac-stack">
          <button type="button" className="btn btn-sm btn-primary" onClick={() => (setFind(''), setFresh(true))} disabled={busy}>
            <Icon name="message-square-plus" /> New chat
          </button>
          <SearchBox value={find} onChange={setFind} placeholder="Search your chats" />
        </div>
        <div>
          <Load state={list}>
            {() => (
              <Rows
                current={current?.id}
                empty={find ? 'No chat has these words.' : 'Your chats show here.'}
                items={all.map((c) => ({
                  id: c.id,
                  icon: c.pinned_at ? 'bookmark' : c.kind === 'human' ? 'headset' : 'message-square',
                  title: c.title || c.last_message_preview || 'New chat',
                  sub: fmt.ago(c.last_message_at || c.created_at),
                }))}
                onOpen={(c) => {
                  setFresh(false);
                  setPicked(c.id);
                }}
              />
            )}
          </Load>
        </div>
      </aside>
      <section className="ac-talk" aria-label="Conversation">
        {current ? (
          <Talk
            key={current.id}
            id={current.id}
            asked={begun?.id === current.id ? begun.when : null}
            head={<Head chat={current} run={run} busy={busy} reload={() => list.reload(true)} onGone={() => setPicked(null)} />}
            onSaid={() => list.reload(true)}
          />
        ) : (
          <Talk
            key="fresh"
            begin={begin}
            head={
              <header className="ac-talk-head">
                <h2>New chat</h2>
              </header>
            }
            empty={
              <Empty icon="sparkles" title="Ask Orkosi">
                Say what you want built, changed or explained. Before anything is started or paid for, it asks you.
              </Empty>
            }
            onBegun={async (id, when) => {
              setPicked(id);
              setBegun({ id, when });
              await list.reload(true);
              setFresh(false);
            }}
          />
        )}
      </section>
    </div>
  );
}

function Head({ chat, run, busy, reload, onGone }) {
  const [name, setName] = useState(null);
  const [confirm, asking] = useConfirm();
  const waits = ['escalated', 'assigned'].includes(chat.status);
  const act = async (what, done) => {
    const out = await run(what, done);
    if (out) await reload();
    return out;
  };
  const person = async () => {
    if (waits) return act(() => api.post(`${path(chat.id)}/escalate/cancel`), 'The assistant answers again.');
    const yes = await confirm({
      title: 'Talk to a person?',
      body: 'Someone from Orkosi reads this conversation and answers here. The assistant waits until then.',
      yes: 'Ask for a person',
    });
    return (
      yes && act(() => api.post(`${path(chat.id)}/escalate`, { reason: 'Asked from the desktop app' }), 'A person was asked to answer.')
    );
  };
  const remove = async () => {
    const yes = await confirm({ title: 'Delete this chat?', body: 'It leaves your list on every device.', yes: 'Delete', danger: true });
    if (yes && (await act(() => api.del(path(chat.id)), 'Deleted.'))) onGone();
  };
  return (
    <header className="ac-talk-head">
      {asking}
      <h2>{chat.title || 'Chat with Orkosi'}</h2>
      <div className="row">
        {waits && <Badge tone="warn">A person was asked</Badge>}
        {chat.kind !== 'human' && (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={person}>
            {waits ? 'Back to the assistant' : 'Talk to a person'}
          </button>
        )}
        <button
          type="button"
          className="btn btn-sm"
          disabled={busy}
          onClick={() => act(() => api.patch(path(chat.id), { pinned: !chat.pinned_at }))}
        >
          {chat.pinned_at ? 'Unpin' : 'Pin'}
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setName(chat.title || '')}>
          Rename
        </button>
        <button type="button" className="btn btn-sm" aria-label="Delete this chat" disabled={busy} onClick={remove}>
          <Icon name="trash-2" />
        </button>
      </div>
      {name !== null && (
        <Modal
          title="Rename this chat"
          onClose={() => setName(null)}
          disabled={!name.trim()}
          busy={busy}
          onSubmit={async () => (await act(() => api.patch(path(chat.id), { title: name.trim() }), 'Saved.')) && setName(null)}
        >
          <Field label="Name">
            <input className="input" autoFocus maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        </Modal>
      )}
    </header>
  );
}
