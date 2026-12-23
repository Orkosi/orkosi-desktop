/**
 * _inbox-contacts.jsx: the people behind the conversations of the inbox.
 * Routes (`/marketing/inbox/contacts`): GET list, GET/PATCH/DELETE /:id, POST, POST /:id/opt-out.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, Load, Modal, Panel, SearchBox, Table, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { FormModal, More, usePages, wordsOf } from './_parts.jsx';
import { INBOX, channelName } from './_threads.jsx';

const FIELDS = [
  { key: 'display_name', label: 'Name', max: 200, required: true },
  { key: 'phone', label: 'Phone', max: 40 },
  { key: 'email', label: 'E-mail', type: 'email' },
  { key: 'labels', label: 'Labels', hint: 'Separated by commas. A broadcast can go to a label.' },
  { key: 'notes', label: 'Notes', type: 'area' },
];
const WRITES = ['sms', 'whatsapp', 'imessage', 'email'];

function Contact({ contact, onClose, onChanged, onEdit, onWrite }) {
  const path = `${INBOX}/contacts/${contact.id}`;
  const one = useLoad(() => api.get(path), [path]);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  if (asking) return asking;
  const remove = async () => {
    const yes = await confirm({
      title: `Delete ${contact.display_name || 'this contact'}?`,
      body: 'Their details leave your contacts for good. The conversations stay.',
      yes: 'Delete',
      danger: true,
    });
    if (yes && (await run(() => api.del(path), 'Deleted.'))) {
      onChanged();
      onClose();
    }
  };
  return (
    <Modal
      title={contact.display_name || 'Contact'}
      onClose={onClose}
      footer={
        <div className="row end">
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={remove}>
            Delete
          </button>
          <button type="button" className="btn" onClick={() => onEdit(itemOf(one.data) || contact)}>
            Edit
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onWrite(contact)}>
            Write to them
          </button>
        </div>
      }
    >
      <Load state={one}>
        {(body) => {
          const c = itemOf(body);
          const out = c.opted_out_channels || [];
          return (
            <>
              <p>{[c.phone, c.email].filter(Boolean).join(' · ') || 'No phone number or e-mail address yet.'}</p>
              {c.labels?.length > 0 && <p className="muted">{c.labels.join(', ')}</p>}
              {c.notes && <p className="cm-text">{c.notes}</p>}
              {c.identities?.length > 0 && (
                <p className="muted">
                  Known on: {c.identities.map((i) => `${channelName(i.channel)}${i.handle ? ` (${i.handle})` : ''}`).join(', ')}
                </p>
              )}
              {WRITES.map((ch) => (
                <Toggle
                  key={ch}
                  label={`May be written to: ${channelName(ch)}`}
                  checked={!out.includes(ch)}
                  disabled={busy}
                  onChange={async (on) => {
                    const done = await run(
                      () => api.post(`${path}/opt-out`, { channel: ch, opted_out: !on }),
                      on ? 'You can write to them here again.' : 'You will not write to them here.',
                    );
                    if (done) one.reload(true);
                  }}
                />
              ))}
            </>
          );
        }}
      </Load>
    </Modal>
  );
}

export function Contacts({ start, onWrite }) {
  const { product } = useOrkosi();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(start || null);
  const [form, setForm] = useState(null);
  const list = usePages(
    (page) => api.get(`${INBOX}/contacts`, { ...page, product_slug: product.slug, q: q || undefined }),
    [product.slug, q],
  );
  return (
    <Panel
      flush
      title="Contacts"
      actions={
        <>
          <SearchBox value={q} onChange={setQ} placeholder="Search the contacts" />
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setForm({})}>
            <Icon name="plus" /> New contact
          </button>
        </>
      }
    >
      <Load state={list}>
        {() => (
          <>
            <Table
              label="Contacts"
              rows={list.rows}
              onRow={setOpen}
              empty={q ? 'Nobody matches.' : 'Nobody yet. Everyone who writes to you is added here.'}
              cols={[
                { key: 'display_name', label: 'Name', render: (c) => c.display_name || 'No name' },
                { key: 'phone', label: 'Phone', render: (c) => c.phone || '' },
                { key: 'email', label: 'E-mail', render: (c) => c.email || '' },
                { key: 'labels', label: 'Labels', render: (c) => (c.labels || []).join(', ') },
                { key: 'updated_at', label: 'Changed', align: 'right', render: (c) => fmt.ago(c.updated_at || c.created_at) },
              ]}
            />
            <More list={list} />
          </>
        )}
      </Load>
      {open && !form && (
        <Contact
          contact={open}
          onClose={() => setOpen(null)}
          onChanged={() => list.reload(true)}
          onEdit={(c) => setForm(c)}
          onWrite={onWrite}
        />
      )}
      {form && (
        <FormModal
          title={form.id ? 'Change the contact' : 'New contact'}
          start={{ ...form, labels: (form.labels || []).join(', ') }}
          fields={FIELDS}
          onClose={() => setForm(null)}
          onSave={async (v) => {
            const body = { ...v, labels: wordsOf(v.labels) };
            await (form.id
              ? api.patch(`${INBOX}/contacts/${form.id}`, body)
              : api.post(`${INBOX}/contacts`, { ...body, product_slug: product.slug }));
            list.reload(true);
          }}
        />
      )}
    </Panel>
  );
}
