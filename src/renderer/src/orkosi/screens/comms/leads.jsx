/**
 * leads.jsx: Leads. The messages visitors sent through the contact form of the product's site. Opening one marks it
 * read; answering goes through the person's own mail program and marks it replied, as on the website.
 * Routes (`/customer-apps/:app/leads`): GET list, PATCH /:id { read | status }, DELETE /:id, GET /export.
 */
import { useState } from 'react';
import { call } from '../../../desktop.js';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Facts, Icon, Load, Page, Panel, Skeleton, Table, Tabs, fmt, useAct, useConfirm } from '../../kit.jsx';
import { More, Pick, usePages, useSave, withApp } from './_parts.jsx';
import { PersonButton } from './_person.jsx';

const STATUS = { new: 'New', read: 'Read', replied: 'Replied', archived: 'Archived' };
const TONE = { new: 'info', read: 'muted', replied: 'ok', archived: 'muted' };
const nameOf = (l) => l.name?.trim() || l.email?.trim() || 'Unknown sender';
const lineOf = (l) =>
  l.subject?.trim() ||
  String(l.message || '')
    .replace(/\s+/g, ' ')
    .trim() ||
  'No message text';
const canMail = (email) => /^[^\s@<>,;:"'?&]+@[^\s@<>,;:"'?&]+\.[^\s@<>,;:"'?&]+$/.test(String(email || '').trim());
const mailTo = (l) =>
  `mailto:${encodeURIComponent(l.email.trim()).replace(/%40/g, '@')}?subject=${encodeURIComponent(`Re: ${l.subject?.trim() || 'your message'}`)}`;

/** Why there is nothing to show, and what changes that (the server says which it is in `meta.state`). */
function why(meta, filtered) {
  const by = {
    setting_up: [
      'Your site is still being set up',
      'The contact form starts keeping its messages when set-up has finished. From then on every message shows here.',
    ],
    no_database: [
      'No leads yet',
      'Your product is not deployed yet, so its contact form has not received anything. Deploy it once and the messages show here.',
    ],
    no_table: [
      'Your site does not save contact messages yet',
      'This product was built before the contact form kept its messages. Update the template in Settings and deploy: from then on every message shows here.',
    ],
    outdated_table: [
      'Your contact form needs an update',
      'This product keeps its contact messages in an older format this inbox cannot read. Update the template in Settings and deploy to read them here.',
    ],
  };
  if (by[meta.state]) return by[meta.state];
  if (filtered) return ['No leads match this filter', 'Choose another status, or show all of them.', 'all'];
  if (meta.form_refuses)
    return [
      'Your contact form is not keeping messages',
      'A visitor who sends a message on your site gets an error right now, so nothing arrives here. If Settings shows a template update, install it and deploy.',
    ];
  if (meta.source === 'tag')
    return [
      'No leads yet',
      'Switch on the contact form under Connections and place it on a page of your website. Every message a visitor sends lands here and you get a notification.',
      'form',
    ];
  return [
    'No leads yet',
    'When a visitor sends a message through the contact form of your site, it lands here and you get a notification.',
  ];
}

function Leads({ app }) {
  const { product, go } = useOrkosi();
  const [status, setStatus] = useState('');
  const [unread, setUnread] = useState('all');
  const [open, setOpen] = useState(null);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const save = useSave();
  const base = `/customer-apps/${app}/leads`;
  const query = { status: status || undefined, unread: unread === 'unread' ? true : undefined };
  const list = usePages((page) => api.get(base, { ...query, ...page }), [base, status, unread], { size: 25 });

  const change = async (lead, body, done) => {
    const out = await run(() => api.patch(`${base}/${lead.id}`, body), done);
    if (!out) return;
    setOpen((now) => (now?.id === lead.id ? { ...now, ...itemOf(out) } : now));
    list.reload(true);
  };
  const show = (lead) => {
    setOpen(lead);
    if (lead.unread) change(lead, { read: true });
  };
  const remove = async (lead) => {
    const yes = await confirm({
      title: 'Delete this lead?',
      body: "The message and the sender's details are erased from your product for good. This cannot be undone.",
      yes: 'Delete',
      danger: true,
    });
    if (yes && (await run(() => api.del(`${base}/${lead.id}`), 'Lead deleted.'))) {
      setOpen(null);
      list.reload(true);
    }
  };
  if (open)
    return (
      <Page
        title={nameOf(open)}
        hint={lineOf(open)}
        back={{ label: 'Leads', onClick: () => setOpen(null) }}
        actions={
          <>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={busy || !canMail(open.email)}
              title={canMail(open.email) ? undefined : 'This visitor left no e-mail address that can be written to.'}
              onClick={() => {
                call('open:external', mailTo(open)).catch(() => {});
                if (open.status !== 'replied') change(open, { status: 'replied' });
              }}
            >
              <Icon name="reply" /> Reply by e-mail
            </button>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => change(open, { read: Boolean(open.unread) })}>
              {open.unread ? 'Mark as read' : 'Mark as unread'}
            </button>
            {open.status !== 'replied' && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={() => change(open, { status: 'replied' }, 'Marked as replied.')}
              >
                Mark as replied
              </button>
            )}
            {open.status !== 'archived' && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={() => change(open, { status: 'archived' }, 'Lead archived. It is under Archived now.')}
              >
                <Icon name="archive" /> Archive
              </button>
            )}
            {list.meta.can_delete && (
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => remove(open)}>
                <Icon name="trash-2" /> Delete
              </button>
            )}
          </>
        }
      >
        {asking}
        <Panel title="Message">
          <p className="cm-text">{open.message || 'This message has no text that can be shown.'}</p>
          {!canMail(open.email) && (
            <p className="cm-note">This lead has no e-mail address that can be written to, so it cannot be answered by e-mail.</p>
          )}
          {open.unreadable?.length > 0 && (
            <p className="cm-note is-warn">
              Some of what this visitor sent could not be read: {open.unreadable.map(fmt.words).join(', ')}.
            </p>
          )}
        </Panel>
        <Panel title="Who wrote" actions={<PersonButton app={app} email={open.email} />}>
          <Facts
            items={[
              ['Name', open.name],
              ['E-mail', open.email],
              ['Phone', open.phone],
              [
                'Status',
                <Badge key="s" tone={TONE[open.status]}>
                  {STATUS[open.status] || fmt.words(open.status)}
                </Badge>,
              ],
              ['Sent from', open.source_path],
              ['Received', fmt.time(open.created_at)],
              ['Read', fmt.time(open.read_at)],
            ]}
          />
        </Panel>
      </Page>
    );

  const [title, words, next] = why(list.meta, Boolean(status) || unread === 'unread');
  const nextAction =
    next === 'all' ? (
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => {
          setStatus('');
          setUnread('all');
        }}
      >
        Show all leads
      </button>
    ) : next === 'form' ? (
      <button type="button" className="btn btn-sm btn-primary" onClick={() => go('marketing-connections')}>
        Set up the contact form
      </button>
    ) : null;
  return (
    <Page
      actions={
        <button
          type="button"
          className="btn btn-sm"
          disabled={!list.rows.length}
          onClick={() => save(`${base}/export`, query, `leads-${product.slug}.csv`)}
        >
          <Icon name="download" /> Export
        </button>
      }
    >
      <div className="cm-filters">
        <Tabs
          label="Read status of leads"
          value={unread}
          onChange={setUnread}
          items={[
            { id: 'all', label: 'All' },
            { id: 'unread', label: 'Unread', count: list.meta.unread },
          ]}
        />
        <Pick
          label="Status"
          value={status}
          onChange={setStatus}
          options={[{ id: '', label: 'Not archived' }, ...Object.entries(STATUS).map(([id, label]) => ({ id, label }))]}
        />
      </div>
      <Load
        state={list}
        skeleton={<Skeleton rows={3} cols={4} />}
        isEmpty={() => !list.rows.length}
        empty={
          <Empty icon="contact" title={title} action={nextAction}>
            {words}
          </Empty>
        }
      >
        {() => (
          <Panel flush label="Leads">
            <Table
              label="Leads"
              onRow={show}
              rows={list.rows}
              cols={[
                {
                  key: 'name',
                  label: 'Who',
                  render: (l) => (
                    <>
                      {l.unread && <span className="cm-dot" role="img" aria-label="Not read" />}{' '}
                      {l.unread ? <strong>{nameOf(l)}</strong> : nameOf(l)}
                    </>
                  ),
                },
                { key: 'message', label: 'Message', render: (l) => <span className="cm-line">{lineOf(l)}</span> },
                {
                  key: 'status',
                  label: 'Status',
                  // (as on the website: a badge only once something was done with it)
                  render: (l) =>
                    l.status === 'replied' || l.status === 'archived' ? (
                      <Badge tone={TONE[l.status]}>{STATUS[l.status]}</Badge>
                    ) : l.status === 'new' || l.status === 'read' ? null : (
                      <Badge tone="muted">{fmt.words(l.status)}</Badge>
                    ),
                },
                { key: 'created_at', label: 'Received', align: 'right', render: (l) => fmt.ago(l.created_at) },
              ]}
            />
            <More list={list} />
          </Panel>
        )}
      </Load>
    </Page>
  );
}

export default withApp(Leads);
