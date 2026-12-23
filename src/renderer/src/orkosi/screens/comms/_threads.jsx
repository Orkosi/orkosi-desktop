/**
 * _threads.jsx: the conversations of the social inbox: the list at the left, one of them at the right (`_thread.jsx`).
 * The Inbox shows all of them, Phone numbers only the texts (`channel="sms"`).
 * Routes (`/marketing/inbox`): GET /threads (every 15 seconds), /summary, POST /conversations.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { NetworkMark } from '../../NetworkMark.jsx';
import { Badge, Empty, Icon, Load, Modal, Rows, SearchBox, Skeleton, Tabs, fmt, useLoad } from '../../kit.jsx';
import { FormModal, More, Pick, pressKey, usePages } from './_parts.jsx';
import { INBOX, channelName } from './_channels.js';
import { Thread } from './_thread.jsx';
import { ChannelBar, Pill } from './r2-inbox-bar.jsx';
import { audienceUnread, channelAfterAudience, channelEntries, connectTarget, sendersOf, threadTitle } from './r2-inbox-model.js';
export { INBOX, channelName } from './_channels.js';

function NewConversation({ channels, catalogue, contact, onClose, onDone }) {
  const senders = channels.filter((c) => c.status === 'active' && catalogue.find((k) => k.id === c.kind)?.capabilities?.start_conversation);
  if (!senders.length)
    return (
      <Modal title="New message" onClose={onClose}>
        <p>To write first you need a texting, WhatsApp or iMessage number that is connected and active.</p>
      </Modal>
    );
  return <NewConversationForm key={senders.length} senders={senders} contact={contact} onClose={onClose} onDone={onDone} />;
}

function NewConversationForm({ senders, contact, onClose, onDone }) {
  const [key] = useState(pressKey);
  return (
    <FormModal
      title="New message"
      hint="A text or a WhatsApp message uses credits. It goes out as soon as you send it."
      yes="Send"
      fields={[
        {
          key: 'channel_id',
          label: 'From',
          type: 'select',
          number: true,
          options: senders.map((s) => ({ id: s.id, label: `${channelName(s.kind)}: ${s.display_name || s.address}` })),
        },
        !contact && { key: 'to', label: 'To (a phone number)', required: true, placeholder: '+351 912 000 000' },
        { key: 'body', label: 'Message', type: 'area', required: true },
      ]}
      onClose={onClose}
      onSave={async (v) =>
        onDone(
          itemOf(
            await api.post(`${INBOX}/conversations`, { ...v, ...(contact ? { contact_id: contact.id } : {}), client_message_id: key }),
          ),
        )
      }
    />
  );
}

/** The list of conversations and the one that is open. */
export function Conversations({ channel, channels, writeTo, onContact, onChanged, empty }) {
  const { product, params, go } = useOrkosi();
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('open');
  const [where, setWhere] = useState(channel || '');
  const [audience, setAudience] = useState('all');
  const [unread, setUnread] = useState(false);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(params?.thread || null);
  const [writing, setWriting] = useState(Boolean(writeTo));
  const summary = useLoad(() => api.get(`${INBOX}/summary`, { product_slug: product.slug }), [product.slug], {
    every: 30000,
    skip: Boolean(channel),
  });
  const overview = useLoad(() => api.get(`${INBOX}/overview`, { product_slug: product.slug }), [product.slug], {
    every: 30000,
    skip: Boolean(channel),
  });
  const list = usePages(
    (page) =>
      api.get(`${INBOX}/threads`, {
        ...page,
        product_slug: product.slug,
        kind: kind || undefined,
        channel: where || undefined,
        audience: audience === 'all' ? undefined : audience,
        status: status || undefined,
        unread: unread ? 'true' : undefined,
        q: q || undefined,
      }),
    [product.slug, kind, where, audience, status, unread, q],
    { every: 15000 },
  );
  const counts = itemOf(summary.data) || {};
  const catalogue = channels?.catalogue || [];
  const seen = itemOf(overview.data);
  const entries = channelEntries({ catalogue, senders: sendersOf(channels), overview: seen, nameOf: channelName });
  const teamOf = new Set(entries.filter((e) => e.audience === 'team').map((e) => e.id));
  const reload = () => {
    list.reload(true);
    if (!channel) {
      summary.reload(true);
      overview.reload(true);
    }
    onChanged?.();
  };
  const plain = !kind && !unread && !q && !where && audience === 'all' && status === 'open';
  return (
    <>
      {!channel && (
        <ChannelBar
          entries={entries}
          audience={audience}
          onAudience={(a) => {
            setAudience(a);
            setWhere(channelAfterAudience(entries, a, where));
          }}
          unread={audienceUnread(seen)}
          channel={where}
          onChannel={setWhere}
          onConnect={(e) => {
            const to = connectTarget(e);
            go(to.page, to.params);
          }}
        />
      )}
      <div className="cm-filters">
        {!channel && (
          <Tabs
            label="Kind"
            value={kind}
            onChange={setKind}
            items={[
              { id: '', label: 'All' },
              { id: 'dm', label: 'Messages', count: counts.dm?.unread_threads || null },
              { id: 'comment', label: 'Comments', count: counts.comment?.unread_threads || null },
              { id: 'review', label: 'Reviews', count: counts.review?.unread_threads || null },
            ]}
          />
        )}
        <Pick
          label="Status"
          value={status}
          onChange={setStatus}
          options={[
            { id: 'open', label: 'Open' },
            { id: 'closed', label: 'Closed' },
            { id: 'spam', label: 'Spam' },
            { id: '', label: 'Every status' },
          ]}
        />
        <Pick
          label="Read or not"
          value={unread ? 'unread' : ''}
          onChange={(v) => setUnread(v === 'unread')}
          options={[
            { id: '', label: 'Read or not' },
            { id: 'unread', label: 'Not read' },
          ]}
        />
        <SearchBox value={q} onChange={setQ} placeholder="Search" />
        <button type="button" className="btn btn-sm btn-primary" onClick={() => setWriting(true)}>
          <Icon name="message-square-plus" /> New message
        </button>
      </div>
      <Load
        state={list}
        skeleton={<Skeleton rows={6} cols={3} />}
        isEmpty={() => !list.rows.length && !open}
        empty={
          (plain && empty) || (
            <Empty icon="inbox" title={plain ? 'No open conversation' : 'Nothing matches'}>
              {plain
                ? 'When somebody writes to you, comments or leaves a review, it is here.'
                : 'Choose another status, channel or other words.'}
            </Empty>
          )
        }
      >
        {() => (
          <div className={`cm-split ${channel ? '' : 'has-bar'}`}>
            <div className="cm-list">
              <Rows
                current={open}
                empty="Nothing matches."
                onOpen={(row) => setOpen(row.id)}
                items={list.rows.map((t) => {
                  const fresh = Number(t.unread_count) > 0;
                  const name = threadTitle(t, channelName);
                  return {
                    id: t.id,
                    title: (
                      <>
                        <NetworkMark id={t.channel} size={14} className="r2i-mark" />
                        {fresh ? <strong>{name}</strong> : name}
                      </>
                    ),
                    sub: `${t.last_direction === 'outbound' ? 'You: ' : ''}${t.last_message_preview || { comment: 'A comment', review: 'A review' }[t.kind] || 'A message'}`,
                    right: (
                      <>
                        {t.agent_draft && <Badge tone="info">Draft</Badge>}
                        {teamOf.has(t.channel) && <Badge tone="muted">Team</Badge>}
                        {t.status === 'closed' && <Badge tone="muted">Closed</Badge>}
                        {t.status === 'spam' && <Badge tone="bad">Spam</Badge>}
                        <Pill n={t.unread_count} />
                        {fmt.ago(t.last_message_at)}
                      </>
                    ),
                  };
                })}
              />
              <More list={list} />
            </div>
            {open ? (
              <Thread key={open} id={open} catalogue={catalogue} senders={sendersOf(channels)} onChanged={reload} onContact={onContact} />
            ) : (
              <Empty icon="messages-square" title="Pick a conversation to read it and reply." />
            )}
          </div>
        )}
      </Load>
      {writing && (
        <NewConversation
          channels={(channels?.channels || []).filter((c) => !channel || c.kind === channel)}
          catalogue={catalogue}
          contact={writeTo}
          onClose={() => setWriting(false)}
          onDone={(out) => {
            reload();
            if (out?.thread?.id) setOpen(out.thread.id);
          }}
        />
      )}
    </>
  );
}
