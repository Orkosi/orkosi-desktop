/**
 * _automations.jsx — automations: another system calls an address with a key of its own, and one task opens on the
 * product with the person's prompt and the event it received.
 *
 *   GET    /api/customer/inbound-automations?product_slug=       { data: [{ id, name, prompt, enabled, run_count … }] }
 *   POST   /api/customer/inbound-automations                     { product_slug, name, prompt } → { token, endpoint, curl }, once
 *   PATCH  …/:id { enabled }      POST …/:id/rotate      DELETE …/:id
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Field, Icon, Load, Modal, Panel, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Note, Snippet } from './_app.jsx';

const BASE = '/customer/inbound-automations';

function Shown({ made, onDone }) {
  return (
    <div className="ok-stack">
      <Note tone="warn" icon="key-round">
        The key for {made.name} is shown once. Store it in the system that will call the address; it opens tasks on this product and nothing
        else.
      </Note>
      <Snippet title="Key" text={made.token} label="Copy the key" />
      <Snippet title="Address" text={made.endpoint} label="Copy the address" />
      {made.curl && <Snippet title="Example" text={made.curl} label="Copy the example" />}
      <div className="row">
        <button type="button" className="btn btn-sm" onClick={onDone}>
          I stored the key
        </button>
      </div>
    </div>
  );
}

function NewAutomation({ busy, onClose, onSave }) {
  const [form, setForm] = useState({ name: '', prompt: '' });
  const ready = form.name.trim() && form.prompt.trim();
  return (
    <Modal
      title="New automation"
      yes="Create automation"
      busy={busy}
      disabled={!ready}
      onClose={onClose}
      onSubmit={() => onSave({ name: form.name.trim(), prompt: form.prompt.trim() })}
    >
      <Field label="Name">
        <input
          className="input"
          name="automation-name"
          maxLength={120}
          placeholder="Deploy failed"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
      </Field>
      <Field label="What the agent should do with each event">
        <textarea
          className="input in-area"
          name="automation-prompt"
          maxLength={10000}
          placeholder="Find the cause, fix it and open a pull request."
          value={form.prompt}
          onChange={(e) => setForm({ ...form, prompt: e.target.value })}
        />
      </Field>
    </Modal>
  );
}

function One({ of: a, busy, onTurn, onRotate, onDelete }) {
  return (
    <div className="in-line ok-stack">
      <div className="in-split">
        <div className="row">
          <strong>{a.name}</strong>
          <Badge tone={a.enabled ? 'ok' : 'muted'}>{a.enabled ? 'On' : 'Paused'}</Badge>
          {a.key_display && <span className="mono muted">{a.key_display}</span>}
        </div>
        <div className="row">
          <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={onTurn}>
            {a.enabled ? 'Pause' : 'Resume'}
          </button>
          <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={onRotate}>
            New key
          </button>
          <button type="button" className="btn btn-sm btn-ghost" aria-label={`Delete ${a.name}`} disabled={busy} onClick={onDelete}>
            Delete
          </button>
        </div>
      </div>
      <span>{a.prompt}</span>
      <span className="muted">
        {fmt.num(Number(a.run_count) || 0)} {Number(a.run_count) === 1 ? 'task' : 'tasks'} opened
        {a.last_triggered_at && `, last ${fmt.ago(a.last_triggered_at)}`}. <span className="mono">{a.endpoint}</span>
      </span>
    </div>
  );
}

export function Automations() {
  const { product } = useOrkosi();
  const state = useLoad(() => api.get(BASE, { product_slug: product.slug }), [product.slug]);
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [adding, setAdding] = useState(false);
  const [made, setMade] = useState(null);
  const create = async (form) => {
    const out = itemOf(await run(() => api.post(BASE, { product_slug: product.slug, ...form }), `Automation "${form.name}" created.`));
    if (!out) return;
    setAdding(false);
    setMade({ name: form.name, ...out });
    state.reload(true);
  };
  const turn = async (a) => {
    if (await run(() => api.patch(`${BASE}/${seg(a.id)}`, { enabled: !a.enabled }))) state.reload(true);
  };
  const rotate = async (a) => {
    const yes = await confirm({
      title: `Make a new key for ${a.name}?`,
      body: 'The old key stops working at once. Put the new one in the system that calls this automation.',
      yes: 'Make a new key',
      danger: true,
    });
    const out = yes && itemOf(await run(() => api.post(`${BASE}/${seg(a.id)}/rotate`), 'New key made; the old one no longer works.'));
    if (!out) return;
    setMade({ ...out, name: a.name });
    state.reload(true);
  };
  const remove = async (a) => {
    const yes = await confirm({
      title: `Delete ${a.name}?`,
      body: 'Calls to its address are refused from then on. The tasks it opened stay.',
      yes: 'Delete',
      danger: true,
    });
    if (yes && (await run(() => api.del(`${BASE}/${seg(a.id)}`), `Automation "${a.name}" deleted.`))) state.reload(true);
  };
  return (
    <Panel
      title="Automations"
      hint={`Let another system open a task on ${product.name}. When it calls the address with the automation's key, one task opens with your prompt and the event it received. The same event delivered again never opens a second task.`}
      actions={
        <button type="button" className="btn btn-sm" onClick={() => setAdding(true)}>
          <Icon name="plus" /> New automation
        </button>
      }
    >
      {asking}
      {adding && <NewAutomation busy={busy} onClose={() => setAdding(false)} onSave={create} />}
      {made && <Shown made={made} onDone={() => setMade(null)} />}
      <Load
        state={state}
        isEmpty={(body) => !listOf(body).length}
        empty={
          <Empty icon="webhook" title="No automations yet">
            Create one to let a deploy, an alert or a form open tasks here.
          </Empty>
        }
      >
        {(body) =>
          listOf(body).map((a) => (
            <One key={a.id} of={a} busy={busy} onTurn={() => turn(a)} onRotate={() => rotate(a)} onDelete={() => remove(a)} />
          ))
        }
      </Load>
    </Panel>
  );
}
