/**
 * user-chats.jsx: Chats. Every message the people using the product sent through its chat bubble or Help button: the
 * list at the left, the conversation and the reply box in the middle, who is writing at the right.
 * Routes (`/customer-apps/:app/user-chats`): GET list (read again every 30 seconds, as the website does), the
 * thread and its changes in `_chat.jsx`, saved replies in `_chat-saved.jsx`; GET /customer-apps/:app/team.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Page, Rows, SearchBox, Tabs, fmt, useLoad } from '../../kit.jsx';
import { Chat } from './_chat.jsx';
import { SavedReplies } from './_chat-saved.jsx';
import { More, Pick, usePages, visitorName, withApp } from './_parts.jsx';

const EMPTY = {
  open: 'No open chats',
  snoozed: 'No snoozed chats',
  closed: 'No closed chats',
  all: 'No chats yet',
};

function UserChats({ app }) {
  const { me, params } = useOrkosi();
  const [status, setStatus] = useState('open');
  const [assignee, setAssignee] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(params?.chat || params?.c || null);
  const [saved, setSaved] = useState(false);
  const base = `/customer-apps/${app}/user-chats`;
  const list = usePages(
    (page) => api.get(base, { ...page, status: status === 'all' ? undefined : status, q: q || undefined, assignee: assignee || undefined }),
    [base, status, assignee, q],
    { every: 30000 },
  );
  const team = useLoad(() => api.get(`/customer-apps/${app}/team`), [app]);
  const canned = useLoad(() => api.get(`${base}/canned`), [base]);
  const help = useLoad(() => api.get(`${base}/help`), [base]);
  const counts = list.meta.counts || {};
  const myName = me?.display_name || me?.username || 'Me';

  return (
    <Page
      actions={
        <button type="button" className="btn btn-sm" onClick={() => setSaved(true)}>
          <Icon name="message-square-text" /> Saved replies
        </button>
      }
    >
      <div className="cm-filters">
        <Tabs
          label="Chats"
          value={status}
          onChange={(id) => {
            setStatus(id);
            setOpen(null);
          }}
          items={[
            { id: 'open', label: 'Open', count: counts.open },
            { id: 'snoozed', label: 'Snoozed', count: counts.snoozed },
            { id: 'closed', label: 'Closed', count: counts.closed },
            { id: 'all', label: 'All' },
          ]}
        />
        <Pick
          label="Assigned to"
          value={assignee}
          onChange={setAssignee}
          options={[
            { id: '', label: 'Everyone' },
            { id: 'me', label: myName },
            { id: 'unassigned', label: 'Unassigned' },
          ]}
        />
        <SearchBox value={q} onChange={setQ} placeholder="Search the chats" />
      </div>
      <Load
        state={list}
        isEmpty={() => !list.rows.length && !open}
        empty={
          <Empty icon="message-square" title={q ? 'No chat matches these words' : EMPTY[status]}>
            {q ? 'Try other words.' : "Your site's chat bubble and Help button send every message here."}
          </Empty>
        }
      >
        {() => (
          <div className={`cm-split ${open ? 'has-side' : ''}`}>
            <div className="cm-list">
              <Rows
                current={open}
                onOpen={(row) => setOpen(row.id)}
                empty={EMPTY[status]}
                items={list.rows.map((c) => ({
                  id: c.id,
                  title: (
                    <>
                      {c.unread_count > 0 && <span className="cm-dot" role="img" aria-label="Not read" />} {visitorName(c)}
                      {c.visitor_online && <span className="muted"> · on your site now</span>}
                    </>
                  ),
                  sub: c.visitor_typing
                    ? 'Writing now…'
                    : `${c.last_author && c.last_author !== 'visitor' ? 'You: ' : ''}${c.last_body || c.subject || ''}`,
                  right: (
                    <>
                      {c.handled_by === 'ai' && <Badge tone="info">AI</Badge>}
                      {fmt.ago(c.last_message_at)}
                    </>
                  ),
                }))}
              />
              <More list={list} />
            </div>
            {open ? (
              <Chat
                key={open}
                id={open}
                app={app}
                team={listOf(team.data)}
                canned={listOf(canned.data)}
                articles={(itemOf(help.data)?.articles || []).filter((a) => a.published)}
                onChanged={() => list.reload(true)}
              />
            ) : (
              <Empty icon="message-square" title="Pick a conversation to read it and reply." />
            )}
          </div>
        )}
      </Load>
      {saved && <SavedReplies base={base} state={canned} onClose={() => setSaved(false)} />}
    </Page>
  );
}

export default withApp(UserChats);
