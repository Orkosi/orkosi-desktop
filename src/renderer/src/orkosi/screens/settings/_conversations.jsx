import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Page, Panel, Rows, SearchBox, Tabs, fmt, useLoad } from '../../kit.jsx';
import { Talk } from '../account/_talk.jsx';
import '../account/account.css';
import { destinations, historyQuery, isAssistant, scopeName, startOnce } from './_conversations.js';

const path = '/messaging/conversations';
const spaces = [
  { id: 'all', label: 'All' },
  { id: 'business', label: 'Business' },
  { id: 'personal', label: 'Personal' },
];

export function Conversations({ initialId, back }) {
  const { products } = useOrkosi();
  const [reading, read] = useState(initialId ? { id: initialId } : null);
  const [space, choose] = useState('all');
  const [search, find] = useState('');
  const [target, setTarget] = useState('business');
  const options = destinations(products);
  const destination = options.find((p) => (p.appId || p.space) === target);
  const list = useLoad(
    async () => {
      const data = itemOf(await api.get(path, historyQuery(space, search)));
      return data.conversations.filter(isAssistant);
    },
    [space, search],
    { skip: Boolean(reading), every: 20000, live: 'message' },
  );

  if (reading) {
    return <Thread key={reading.id || 'new'} reading={reading} back={() => read(null)} onBegun={(id, asked) => read({ id, asked })} />;
  }

  return (
    <Page
      narrow
      title="Orkosi chat"
      hint="Pick up a conversation from web or mobile, or start a new one."
      back={{ label: 'Assistant settings', onClick: back }}
    >
      <Panel
        title="Conversations"
        actions={
          <>
            <select className="select" aria-label="New chat about" value={target} onChange={(e) => setTarget(e.target.value)}>
              {options.map((place) => (
                <option key={place.appId || place.space} value={place.appId || place.space}>
                  {place.name}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-primary" disabled={!destination} onClick={() => read({ destination })}>
              <Icon name="message-square-plus" /> New chat
            </button>
          </>
        }
      >
        <div className="ok-actions">
          <Tabs
            items={spaces}
            label="Chat history"
            value={space}
            onChange={(value) => {
              choose(value);
              setTarget(value === 'personal' ? 'personal' : 'business');
            }}
          />
          <SearchBox value={search} onChange={find} placeholder="Search conversations" />
          <button
            type="button"
            className="btn btn-sm"
            aria-label="Refresh conversations"
            disabled={list.loading}
            onClick={() => list.reload()}
          >
            <Icon name="rotate-cw" />
          </button>
        </div>
        <Load state={list}>
          {(rows) => (
            <Rows
              items={rows.map((row) => ({
                id: row.id,
                row,
                icon: row.pinned_at ? 'star' : 'message-circle',
                title: row.title || row.last_message_preview || 'Untitled conversation',
                sub: [scopeName(row, products), row.folder, row.status === 'closed' && 'Closed', row.title && row.last_message_preview]
                  .filter(Boolean)
                  .join(' · '),
                right:
                  row.unread_user_count > 0 ? (
                    <Badge tone="ok">{row.unread_user_count} unread</Badge>
                  ) : (
                    fmt.ago(row.last_message_at || row.created_at)
                  ),
              }))}
              onOpen={({ row }) => read({ id: row.id, row })}
              empty={search ? 'No conversations match this search.' : 'No conversations yet. Choose New chat to begin.'}
            />
          )}
        </Load>
      </Panel>
    </Page>
  );
}

function Thread({ reading, onBegun, back }) {
  const { products } = useOrkosi();
  const { id, row, destination } = reading;
  const [begin] = useState(() => startOnce(destination, async (body) => itemOf(await api.post(path, body)).conversation));
  // A notification can name a conversation outside the first page. Check its kind and ownership before opening it.
  const detail = useLoad(
    async () => {
      const answer = itemOf(await api.get(path + '/' + seg(id)));
      return isAssistant(answer.conversation) && answer.conversation.id === id ? answer.conversation : null;
    },
    [id],
    { skip: !id || Boolean(row) },
  );
  const conversation = row || detail.data;
  const [sent, markSent] = useState(false);
  const scope = destination?.name || (conversation && scopeName(conversation, products));
  return (
    <Page narrow back={{ label: 'Conversations', onClick: back }} title="Orkosi chat" hint={scope || ''}>
      {conversation || destination ? (
        <section className="ac-chat ac-talk" aria-label="Conversation">
          <Talk
            id={conversation?.id}
            begin={begin}
            onBegun={onBegun}
            asked={reading.asked}
            onSent={() => markSent(true)}
            head={
              <header className="ac-talk-head">
                <h2>{conversation?.title || 'New conversation'}</h2>
                {!sent && conversation?.status === 'closed' && <span className="muted">Sending a message reopens this conversation.</span>}
                {(conversation?.ai_paused || ['assigned', 'escalated'].includes(conversation?.status)) && <Badge>With the team</Badge>}
              </header>
            }
            empty={
              destination ? (
                <p className="muted">Your first message starts a new chat for {scope}. The previous chat stays in history.</p>
              ) : null
            }
          />
        </section>
      ) : (
        <Load state={detail}>{() => <Empty title="This conversation is unavailable here" />}</Load>
      )}
    </Page>
  );
}
