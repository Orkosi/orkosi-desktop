/**
 * _mailbox-settings.jsx: the mailbox's own settings: a copy to another address, the signature, the time to take a
 * message back, the labels, and the product's addresses (its own domain, and one for an agent).
 * Routes (under /apps/:id/mailbox): GET/PUT /settings, GET/POST /labels, PATCH/DELETE /labels/:id, GET/POST /addresses,
 * POST /addresses/agent-handle, GET /addresses/:id/dns, POST /addresses/:id/check, PATCH/DELETE /addresses/:id.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Icon, Load, Modal, Page, Panel, Toggle, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { DnsTable, Note, Pick, Text } from './_parts.jsx';
import { LABEL_COLORS } from './_mailbox-words.js';

export default function MailboxSettings({ base, onBack }) {
  const settings = useLoad(() => api.get(`${base}/settings`), [base]);
  return (
    <Page title="Mailbox settings" hint="" narrow back={{ label: 'Mailbox', onClick: onBack }}>
      <Load state={settings}>{(body) => <General base={base} box={itemOf(body) || {}} />}</Load>
      <Addresses base={base} />
      <Labels base={base} />
    </Page>
  );
}

function General({ base, box }) {
  const { run, busy } = useAct();
  const [kept, setKept] = useState(box);
  const [form, setForm] = useState({
    forward_enabled: Boolean(box.forward_enabled),
    forward_to: box.forward_to || '',
    signature: box.signature || '',
    undo_send_seconds: String(box.undo_send_seconds ?? 0),
  });
  const set = (key) => (value) => setForm((was) => ({ ...was, [key]: value }));
  const mayChange = box.can_manage !== false;
  const save = async () => {
    const out = itemOf(
      await run(
        () =>
          api.put(`${base}/settings`, {
            forward_enabled: form.forward_enabled,
            forward_to: form.forward_to || null,
            signature: form.signature,
            undo_send_seconds: Number(form.undo_send_seconds) || 0,
          }),
        'Saved.',
      ),
    );
    if (out) setKept({ ...kept, ...out });
  };
  // a copy goes only to a person of the workspace: the server names who that can be
  const targets = (box.targets || []).map((t) => [t.email, t.name ? `${t.name} (${t.email})` : t.email]);
  return (
    <Panel
      title="Reading and answering"
      hint={kept.address ? `The address of this mailbox is ${kept.address}.` : ''}
      actions={
        <button type="button" className="btn btn-sm btn-primary" disabled={busy || !mayChange} onClick={save}>
          Save
        </button>
      }
    >
      <div className="ok-form">
        {!mayChange && <Note tone="info">Only an owner or an admin can change these.</Note>}
        <Toggle
          label="Send a copy of what arrives to my own mailbox"
          checked={form.forward_enabled}
          disabled={!mayChange}
          onChange={set('forward_enabled')}
        />
        {form.forward_enabled && (
          <Pick
            label="Who gets the copy"
            value={form.forward_to}
            onChange={set('forward_to')}
            disabled={!mayChange}
            options={[
              ['', kept.forward_effective ? `The usual one (${kept.forward_effective})` : 'The owner of the workspace'],
              ...targets,
            ]}
          />
        )}
        <Text
          label="Signature"
          hint="Added under every message you send from here."
          rows={4}
          maxLength={2000}
          value={form.signature}
          onChange={set('signature')}
          disabled={!mayChange}
        />
        <Pick
          label="Time to take a message back"
          value={form.undo_send_seconds}
          onChange={set('undo_send_seconds')}
          disabled={!mayChange}
          options={[...new Set(['0', '5', '10', '20', '30', form.undo_send_seconds])]
            .sort((a, b) => a - b)
            .map((s) => [s, s === '0' ? 'None: it leaves at once' : `${s} seconds`])}
        />
      </div>
    </Panel>
  );
}

function Labels({ base }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const state = useLoad(() => api.get(`${base}/labels`), [base]);
  const [editing, setEditing] = useState(null);
  const save = async () => {
    const body = { name: editing.name.trim(), color: editing.color };
    const out = await run(
      () => (editing.id ? api.patch(`${base}/labels/${seg(editing.id)}`, body) : api.post(`${base}/labels`, body)),
      editing.id ? 'Saved.' : 'Label made.',
    );
    if (!out) return;
    setEditing(null);
    state.reload(true);
  };
  const remove = async (label) => {
    const yes = await confirm({
      title: `Delete the label ${label.name}?`,
      body: 'It is taken off every conversation. The conversations stay.',
      yes: 'Delete label',
      danger: true,
    });
    if (yes && (await run(() => api.del(`${base}/labels/${seg(label.id)}`), 'Label deleted.'))) state.reload(true);
  };
  return (
    <Panel
      title="Labels"
      flush
      actions={
        <button type="button" className="btn btn-sm" onClick={() => setEditing({ name: '', color: 'blue' })}>
          <Icon name="plus" /> New label
        </button>
      }
    >
      {asking}
      {editing && (
        <Modal
          title={editing.id ? 'Change the label' : 'New label'}
          onClose={() => setEditing(null)}
          onSubmit={save}
          busy={busy}
          disabled={!editing.name.trim()}
        >
          <div className="ok-form">
            <Text label="Name" value={editing.name} maxLength={40} onChange={(name) => setEditing({ ...editing, name })} autoFocus />
            <Pick label="Colour" value={editing.color} onChange={(color) => setEditing({ ...editing, color })} options={LABEL_COLORS} />
          </div>
        </Modal>
      )}
      <Load state={state} isEmpty={(b) => !listOf(b).length} empty={<p className="ok-none muted">No label yet.</p>}>
        {(body) => (
          <ul className="ok-rows">
            {listOf(body).map((label) => (
              <li key={label.id}>
                <div className="ok-row">
                  <i className={`em-dot is-${label.color}`} />
                  <span className="ok-row-words">
                    <span className="ok-row-title">{label.name}</span>
                  </span>
                  <button type="button" className="icon-btn" aria-label={`Change ${label.name}`} onClick={() => setEditing(label)}>
                    <Icon name="pencil" />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Delete ${label.name}`}
                    disabled={busy}
                    onClick={() => remove(label)}
                  >
                    <Icon name="trash-2" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Load>
    </Panel>
  );
}

function Addresses({ base }) {
  const { go } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const state = useLoad(() => api.get(`${base}/addresses`), [base]);
  const [adding, setAdding] = useState(null);
  const [records, setRecords] = useState(null);
  const data = itemOf(state.data) || {};
  const own = data.own_domain || {};
  const held = new Set((data.addresses || []).map((a) => a.agent?.id).filter(Boolean));
  const free = (data.agents || []).filter((a) => !held.has(a.id));
  const again = () => state.reload(true);

  const add = async () => {
    const out = itemOf(
      await run(() =>
        adding.agent
          ? api.post(`${base}/addresses/agent-handle`, { agent_id: adding.agent, handle: adding.value.trim() })
          : api.post(`${base}/addresses`, { address: adding.value.trim() }),
      ),
    );
    if (!out) return;
    setAdding(null);
    again();
    if (out.dns?.length) setRecords(out);
  };
  const look = async (a, fresh) => {
    const path = `${base}/addresses/${seg(a.id)}`;
    const out = itemOf(await run(() => (fresh ? api.post(`${path}/check`) : api.get(`${path}/dns`))));
    if (!out) return;
    setRecords(out);
    again();
  };
  const main = async (a) => {
    if (await run(() => api.patch(`${base}/addresses/${seg(a.id)}`, { main: !a.main }), 'Saved.')) again();
  };
  const remove = async (a) => {
    const yes = await confirm({
      title: `Remove ${a.address}?`,
      body: 'It stops receiving and sending mail. Its conversations stay in this mailbox.',
      yes: 'Remove address',
      danger: true,
    });
    if (yes && (await run(() => api.del(`${base}/addresses/${seg(a.id)}`), 'Address removed.'))) again();
  };
  // why no mailbox can be added on an own domain, in the server's words when it has them
  const stopped = !own.enabled
    ? own.off_reason
    : own.can_add === false
      ? own.limit
        ? 'Every mailbox of your plan is in use.'
        : 'Mailboxes on your own domain are not part of your plan.'
      : null;

  return (
    <Panel
      title="Addresses"
      hint="They all arrive in this one mailbox."
      flush
      actions={
        data.can_manage && (
          <>
            {free.length > 0 && (
              <button type="button" className="btn btn-sm" onClick={() => setAdding({ agent: free[0].id, value: '' })}>
                For an agent
              </button>
            )}
            <button type="button" className="btn btn-sm" disabled={Boolean(stopped)} onClick={() => setAdding({ value: '' })}>
              <Icon name="plus" /> On your own domain
            </button>
          </>
        )
      }
    >
      {asking}
      {adding && (
        <Modal
          title={adding.agent ? 'An address for an agent' : 'A mailbox on your own domain'}
          hint={
            adding.agent
              ? 'It works at once.'
              : 'After you add it, the DNS records to add at your domain provider are listed. It starts working when they answer.'
          }
          onClose={() => setAdding(null)}
          onSubmit={add}
          yes="Add"
          busy={busy}
          disabled={!adding.value.trim()}
        >
          <div className="ok-form">
            {adding.agent && (
              <Pick
                label="Agent"
                value={adding.agent}
                onChange={(agent) => setAdding({ ...adding, agent })}
                options={free.map((a) => [a.id, a.name])}
              />
            )}
            <Text
              label={adding.agent ? 'Handle' : 'Address'}
              placeholder={adding.agent ? 'support' : 'hello@yourdomain.com'}
              value={adding.value}
              onChange={(value) => setAdding({ ...adding, value })}
              autoFocus
            />
          </div>
        </Modal>
      )}
      {records && (
        <Modal title={`Records of ${records.address?.address}`} wide onClose={() => setRecords(null)}>
          {(records.missing || []).map((line) => (
            <Note key={line} tone="warn">
              {line}
            </Note>
          ))}
          {records.address?.active && <Note tone="ok">This address is working.</Note>}
          {(records.dns || []).map((g) => (
            <section key={g.key} className="em-cell">
              <strong>{g.title}</strong>
              {g.summary && <span className="muted">{g.summary}</span>}
              {g.records?.length > 0 && <DnsTable records={g.records} />}
              {g.note && <span className="muted">{g.note}</span>}
            </section>
          ))}
        </Modal>
      )}
      <Load state={state}>
        {() => (
          <ul className="ok-rows">
            <li>
              <div className="ok-row">
                <span className="ok-row-words">
                  <span className="ok-row-title">{data.primary}</span>
                  <span className="muted">The address of this product</span>
                </span>
                <Badge tone="ok">Working</Badge>
              </div>
            </li>
            {(data.addresses || []).map((a) => (
              <li key={a.id}>
                <div className="ok-row">
                  <span className="ok-row-words">
                    <span className="ok-row-title">{a.address}</span>
                    <span className="muted">
                      {a.agent ? `The address of ${a.agent.name}` : a.main ? 'Your main address' : 'On your own domain'}
                    </span>
                  </span>
                  <Badge tone={a.active ? 'ok' : 'warn'}>{a.active ? 'Working' : 'Waiting for DNS records'}</Badge>
                  {data.can_manage && (
                    <>
                      {a.kind === 'own_domain' && (
                        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => look(a, !a.active)}>
                          {a.active ? 'Records' : 'Check again'}
                        </button>
                      )}
                      {a.kind === 'own_domain' && a.active && !a.agent && (
                        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => main(a)}>
                          {a.main ? 'Not the main one' : 'Make it the main one'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Remove ${a.address}`}
                        disabled={busy}
                        onClick={() => remove(a)}
                      >
                        <Icon name="trash-2" />
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Load>
      {stopped && (
        <p className="ok-none muted">
          {stopped}{' '}
          {own.enabled && (
            <button type="button" className="btn btn-sm" onClick={() => go('plan')}>
              See the plans
            </button>
          )}
        </p>
      )}
    </Panel>
  );
}
