/**
 * _wa-groups.jsx: WhatsApp groups made from a number of the business: who is in, who asks to come in, the link that
 * invites, writing to everyone.
 * Routes (`/marketing/whatsapp/groups`): GET /eligibility, GET/POST list, POST /sync, GET/PATCH/DELETE /:id,
 * POST /:id/refresh, GET /:id/invite-link, POST /:id/invite-link/reset, GET /:id/events, GET/POST /:id/join-requests,
 * DELETE /:id/participants/:number, POST /:id/messages.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Copy, Empty, Load, Modal, Panel, Rows, Table, fmt, toneOf, useAct, useLoad } from '../../kit.jsx';
import { Btn, FormModal, More, Two, Write, pressKey, useDo, usePages } from './_parts.jsx';
import { WHATSAPP } from './_wa-senders.jsx';

const BASE = `${WHATSAPP}/groups`;

function Group({ id, onClose, onDone }) {
  const base = `${BASE}/${id}`;
  const one = useLoad(() => api.get(base), [base]);
  const asks = useLoad(() => api.get(`${base}/join-requests`), [base]);
  const events = useLoad(() => api.get(`${base}/events`, { limit: 50 }), [base]);
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState('');
  const { run, busy: sending } = useAct();
  const { act, asking, busy } = useDo(() => {
    one.reload(true);
    asks.reload(true);
    onDone();
  });
  return (
    <Modal title="Group" wide onClose={onClose}>
      {asking}
      <Load state={one}>
        {(body) => {
          const g = itemOf(body);
          const waiting = listOf(asks.data);
          const decide = (action, r) =>
            act(() => api.post(`${base}/join-requests`, { action, request_ids: [r.id] }), action === 'approve' ? 'Let in.' : 'Refused.');
          return (
            <div className="ok-stack">
              <Two title={g.subject} sub={g.description} />
              <div className="cm-line">
                <Badge tone={toneOf(g.status)}>{fmt.words(g.status)}</Badge>
                <span className="muted">
                  {g.join_approval_mode === 'approval_required' ? 'You let each person in' : 'Anyone with the link gets in'}
                </span>
              </div>
              {g.last_error && <p className="cm-note is-bad">{g.last_error}</p>}
              <div className="cm-actions">
                {g.invite_link && <Copy text={g.invite_link} label="Copy the invitation" />}
                {!g.invite_link && g.has_invite_link && (
                  <Btn disabled={busy} onClick={() => act(() => api.get(`${base}/invite-link`))}>
                    Read the invitation
                  </Btn>
                )}
                <Btn
                  disabled={busy}
                  onClick={() =>
                    act(() => api.post(`${base}/invite-link/reset`, {}), 'There is a new link.', {
                      title: 'Make a new invitation?',
                      body: 'The link people have now stops working.',
                      yes: 'Make a new one',
                    })
                  }
                >
                  New invitation
                </Btn>
                <Btn disabled={busy} onClick={() => act(() => api.post(`${base}/refresh`, {}), 'Read again from WhatsApp.')}>
                  Read from WhatsApp
                </Btn>
                <Btn onClick={() => setEdit(true)}>Edit</Btn>
                <Btn
                  danger
                  disabled={busy}
                  onClick={async () =>
                    (await act(() => api.del(base), 'The group is deleted.', {
                      title: `Delete ${g.subject}?`,
                      body: 'Everyone is taken out of the group on WhatsApp. This cannot be undone.',
                      yes: 'Delete the group',
                      danger: true,
                    })) && onClose()
                  }
                >
                  Delete
                </Btn>
              </div>
              {waiting.length > 0 && (
                <Panel flush title="Asking to come in">
                  <Rows
                    items={waiting.map((r) => ({
                      id: r.id,
                      title: r.wa_id || 'Someone',
                      sub: fmt.ago(r.requested_at),
                      right: (
                        <span className="cm-actions">
                          <Btn primary disabled={busy} onClick={() => decide('approve', r)}>
                            Let in
                          </Btn>
                          <Btn disabled={busy} onClick={() => decide('refuse', r)}>
                            Refuse
                          </Btn>
                        </span>
                      ),
                    }))}
                  />
                </Panel>
              )}
              <Panel flush title="People" hint={`${fmt.num(g.participants_count || 0)} in the group`}>
                <Rows
                  empty="Nobody joined yet. Share the invitation."
                  items={(g.participants || []).map((p) => ({
                    id: p.wa_id,
                    title: `+${String(p.wa_id).replace(/^\+/, '')}`,
                    right: (
                      <Btn
                        disabled={busy}
                        onClick={() =>
                          act(() => api.del(`${base}/participants/${p.wa_id}`), 'Taken out.', {
                            title: 'Take this person out?',
                            body: 'They leave the group on WhatsApp.',
                            yes: 'Take them out',
                            danger: true,
                          })
                        }
                      >
                        Take out
                      </Btn>
                    ),
                  }))}
                />
              </Panel>
              {listOf(events.data).length > 0 && (
                <Panel flush title="What happened">
                  <Rows
                    items={listOf(events.data).map((e) => ({
                      id: e.id,
                      title: e.summary || fmt.words(e.type),
                      right: <span className="muted">{fmt.ago(e.occurred_at)}</span>,
                    }))}
                  />
                </Panel>
              )}
              <Write
                label="Message to the group"
                placeholder="Write to everyone in the group"
                value={text}
                onChange={setText}
                busy={sending}
                disabled={g.status !== 'active'}
                onSend={async () => {
                  if (await run(async () => (await api.post(`${base}/messages`, { text: text.trim() })) ?? true, 'Sent to the group.'))
                    setText('');
                }}
              />
              {edit && (
                <FormModal
                  title="Change the group"
                  start={g}
                  fields={[
                    { key: 'subject', label: 'Name', required: true, max: 128 },
                    { key: 'description', label: 'Description', type: 'area', max: 2048, empty: '' },
                  ]}
                  onClose={() => setEdit(false)}
                  onSave={async (v) => {
                    await api.patch(base, v);
                    one.reload(true);
                    onDone();
                  }}
                />
              )}
            </div>
          );
        }}
      </Load>
    </Modal>
  );
}

export function Groups({ sender }) {
  const can = useLoad(() => api.get(`${BASE}/eligibility`, { channel_id: sender.id }), [sender.id]);
  const list = usePages((page) => api.get(BASE, { ...page, channel_id: sender.id }), [sender.id], { every: 30000 });
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState(null);
  const { act, asking, busy } = useDo(() => list.reload(true));
  const e = itemOf(can.data) || {};
  return (
    <Panel
      flush
      title="Groups"
      hint="People join by a link, and you write to all of them at once."
      actions={
        <>
          <Btn
            icon="refresh-cw"
            disabled={busy}
            onClick={() => act(() => api.post(`${BASE}/sync`, { channel_id: Number(sender.id) }), 'Read again from WhatsApp.')}
          >
            Read from WhatsApp
          </Btn>
          <Btn primary icon="plus" disabled={e.eligible === false} onClick={() => setForm(pressKey())}>
            New group
          </Btn>
        </>
      }
    >
      {asking}
      {e.eligible === false && (
        <div className="cm-note is-warn">
          <p>This number cannot have groups yet.</p>
          {(e.missing || []).map((m) => (
            <p key={m}>{m}</p>
          ))}
        </div>
      )}
      {e.eligible !== false && e.note && <p className="cm-note">{e.note}</p>}
      <Load
        state={list}
        isEmpty={() => !list.rows.length}
        empty={
          <Empty icon="users" title="No group yet">
            A group you make here gets its own invitation link.
          </Empty>
        }
      >
        {() => (
          <>
            <Table
              label="Groups"
              rows={list.rows}
              onRow={(g) => setOpen(g.id)}
              cols={[
                { key: 'subject', label: 'Group', render: (g) => <Two title={g.subject} sub={g.last_error || g.description} /> },
                { key: 'people', label: 'People', align: 'right', render: (g) => fmt.num(g.participants_count || 0) },
                { key: 'status', label: 'State', render: (g) => <Badge tone={toneOf(g.status)}>{fmt.words(g.status)}</Badge> },
                { key: 'at', label: 'Made', align: 'right', render: (g) => fmt.date(g.created_at) },
              ]}
            />
            <More list={list} />
          </>
        )}
      </Load>
      {open && <Group id={open} onClose={() => setOpen(null)} onDone={() => list.reload(true)} />}
      {form && (
        <FormModal
          title="New group"
          yes="Make the group"
          fields={[
            { key: 'subject', label: 'Name', required: true, max: 128 },
            { key: 'description', label: 'Description', type: 'area', rows: 3, max: 2048 },
            {
              key: 'join_approval_mode',
              label: 'Who gets in',
              type: 'select',
              options: [
                { id: 'auto_approve', label: 'Anyone with the link' },
                { id: 'approval_required', label: 'People I let in' },
              ],
            },
          ]}
          onClose={() => setForm(null)}
          onSave={async (v) => {
            await api.post(BASE, { ...v, channel_id: Number(sender.id), idempotency_key: form });
            list.reload(true);
          }}
        />
      )}
    </Panel>
  );
}
