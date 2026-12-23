/**
 * marketing-inbox.jsx: Inbox. Messages, comments and reviews from the product's social accounts and numbers in one
 * list, the people behind them, rules that answer by themselves, the comment guard, broadcasts and the channels.
 * Routes: GET /marketing/inbox/channels and /overview here; each section names its own (`_threads.jsx`,
 * `_inbox-contacts.jsx`, `_inbox-rules.jsx`, `_inbox-guard.jsx`, `_inbox-broadcasts.jsx`).
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { NetworkMark } from '../../NetworkMark.jsx';
import { Badge, Empty, Load, Page, Panel, Skeleton, Table, Tabs, fmt, toneOf, useLoad } from '../../kit.jsx';
import { Conversations, INBOX, channelName } from './_threads.jsx';
import { unreadTotal } from './r2-inbox-model.js';
import { Contacts } from './_inbox-contacts.jsx';
import { Rules } from './_inbox-rules.jsx';
import { Guard } from './_inbox-guard.jsx';
import { Broadcasts } from './_inbox-broadcasts.jsx';

const PAGE_OF = { whatsapp: 'marketing-whatsapp', imessage: 'marketing-imessage', sms: 'marketing-phone' };

function Channels({ channels }) {
  const { product, go } = useOrkosi();
  const overview = useLoad(() => api.get(`${INBOX}/overview`, { product_slug: product.slug }), [product.slug]);
  const seen = itemOf(overview.data)?.channels || [];
  const rows = [
    ...(channels.accounts || []).map((a) => ({
      id: `a${a.id}`,
      kind: a.platform,
      name: a.display_name || a.handle,
      status: a.status,
      error: a.inbox_error,
    })),
    ...(channels.channels || []).map((c) => ({
      id: `c${c.id}`,
      kind: c.kind,
      name: c.display_name || c.address,
      status: c.status,
      error: c.last_error,
    })),
  ];
  const of = (id) => channels.catalogue.find((c) => c.id === id)?.capabilities || {};
  return (
    <>
      <Panel flush title="Connected" hint="Where people can write to you.">
        <Table
          label="Channels"
          empty="Nothing is connected yet. Connect a social account or a number below."
          rows={rows}
          cols={[
            {
              key: 'kind',
              label: 'Channel',
              render: (r) => (
                <>
                  <NetworkMark id={r.kind} size={14} className="r2i-mark" />
                  {channelName(r.kind)}
                </>
              ),
            },
            { key: 'name', label: 'Account' },
            {
              key: 'status',
              label: 'State',
              render: (r) => <Badge tone={r.error ? 'bad' : toneOf(r.status)}>{r.error || fmt.words(r.status)}</Badge>,
            },
            {
              key: 'open',
              label: 'Open conversations',
              align: 'right',
              render: (r) => fmt.num(seen.find((s) => s.channel === r.kind)?.open_threads || 0),
            },
            {
              key: 'do',
              label: '',
              align: 'right',
              render: (r) => (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => go(PAGE_OF[r.kind] || 'social', PAGE_OF[r.kind] ? undefined : { tab: 'accounts' })}
                >
                  Manage
                </button>
              ),
            },
          ]}
        />
      </Panel>
      <Panel flush title="What each channel brings here">
        <Table
          label="What each channel does"
          rows={channels.catalogue}
          cols={[
            {
              key: 'id',
              label: 'Channel',
              render: (c) => (
                <>
                  <NetworkMark id={c.id} size={14} className="r2i-mark" />
                  {channelName(c.id)}
                </>
              ),
            },
            {
              key: 'what',
              label: 'Brings',
              render: (c) =>
                [of(c.id).dm && 'messages', of(c.id).comments && 'comments', of(c.id).reviews && 'reviews'].filter(Boolean).join(', ') ||
                'nothing yet',
            },
            {
              key: 'window',
              label: 'You can answer',
              render: (c) => (of(c.id).window_hours ? `for ${of(c.id).window_hours} hours after they write` : 'at any time'),
            },
            { key: 'paid', label: 'Cost', render: (c) => (c.paid ? 'Uses credits' : 'Free') },
            {
              key: 'do',
              label: '',
              align: 'right',
              render: (c) => (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => go(PAGE_OF[c.id] || 'social', PAGE_OF[c.id] ? undefined : { tab: 'accounts' })}
                >
                  Connect
                </button>
              ),
            },
          ]}
        />
      </Panel>
    </>
  );
}

export default function MarketingInbox() {
  const { product, params, go } = useOrkosi();
  const [tab, setTab] = useState(params?.tab || 'conversations');
  const [writeTo, setWriteTo] = useState(null);
  const [contact, setContact] = useState(null);
  const channels = useLoad(() => api.get(`${INBOX}/channels`, { product_slug: product.slug }), [product.slug]);
  // (the pill on the tab: how many conversations have something unread, read again every minute as the website does)
  const summary = useLoad(() => api.get(`${INBOX}/summary`, { product_slug: product.slug }), [product.slug], { every: 60000 });
  const waiting = unreadTotal(itemOf(summary.data));
  return (
    <Page>
      <Tabs
        label="Inbox"
        value={tab}
        onChange={(id) => {
          setTab(id);
          setWriteTo(null);
          setContact(null);
        }}
        items={[
          { id: 'conversations', label: 'Conversations', count: waiting || null },
          { id: 'contacts', label: 'Contacts' },
          { id: 'rules', label: 'Rules' },
          { id: 'guard', label: 'Comment guard' },
          { id: 'broadcasts', label: 'Broadcasts' },
          { id: 'channels', label: 'Channels' },
        ]}
      />
      <Load state={channels} skeleton={<Skeleton rows={6} cols={3} />}>
        {(body) => {
          const ch = itemOf(body);
          const connected = listOf(ch.accounts).length + listOf(ch.channels).length;
          return (
            <>
              {tab === 'conversations' && (
                <Conversations
                  key={writeTo?.id || 'all'}
                  channels={ch}
                  writeTo={writeTo}
                  onChanged={() => summary.reload(true)}
                  onContact={(c) => {
                    setContact(c);
                    setTab('contacts');
                  }}
                  empty={
                    connected ? null : (
                      <Empty
                        icon="inbox"
                        title="Connect an account first"
                        action={
                          <button type="button" className="btn btn-sm btn-primary" onClick={() => go('social', { tab: 'accounts' })}>
                            Connect a social account
                          </button>
                        }
                      >
                        Messages, comments and reviews of the accounts you connect arrive here, and you answer them here.
                      </Empty>
                    )
                  }
                />
              )}
              {tab === 'contacts' && (
                <Contacts
                  start={contact}
                  onWrite={(c) => {
                    setWriteTo(c);
                    setTab('conversations');
                  }}
                />
              )}
              {tab === 'rules' && <Rules />}
              {tab === 'guard' && <Guard />}
              {tab === 'broadcasts' && <Broadcasts channels={ch} />}
              {tab === 'channels' && <Channels channels={ch} />}
            </>
          );
        }}
      </Load>
    </Page>
  );
}
