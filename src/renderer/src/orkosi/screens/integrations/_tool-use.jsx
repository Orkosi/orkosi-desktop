/**
 * _tool-use.jsx — what the connected apps are for: whether tasks may act in them (the workspace's own setting), and
 * the triggers that open a task when something happens in one.
 *
 *   GET | PUT /api/connectors/task-policy    { enabled, allow_providers, source, plan }
 *   GET /api/connectors/triggers             { triggers: [{ id, provider, event, prompt, run_count }] }
 *   POST /api/connectors/triggers            { provider, event, prompt, product_slug }       DELETE …/triggers/:id
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Field, Icon, Load, Modal, Panel, Rows, Toggle, useAct, useConfirm, useLoad } from '../../kit.jsx';

export function TaskPolicy({ tools }) {
  const state = useLoad(() => api.get('/connectors/task-policy'), []);
  const { run, busy } = useAct();
  const connected = tools.filter((c) => c.connected);
  return (
    <Panel title="Tasks" hint="For the whole workspace.">
      <Load state={state}>
        {(body) => {
          const policy = itemOf(body);
          const allow = policy.allow_providers || [];
          const change = async (next) => {
            const saved = await run(() =>
              api.put('/connectors/task-policy', { enabled: Boolean(policy.enabled), allow_providers: allow, ...next }),
            );
            if (saved) state.setData(saved);
          };
          return (
            <>
              <Toggle
                label="Tasks may use connected apps"
                hint={`A task whose brief asks for it acts in the apps connected above (send an email, add a Notion page, post to Slack) and shows the result in its checklist.${
                  policy.source !== 'plan'
                    ? ''
                    : policy.enabled
                      ? ' On by your plan until you choose.'
                      : ' Off without a paid plan until you choose.'
                }`}
                checked={policy.enabled}
                disabled={busy}
                onChange={(enabled) => change({ enabled })}
              />
              {policy.enabled && (
                <div className="ok-stack">
                  <strong>Which apps</strong>
                  <span className="muted">
                    {!connected.length
                      ? 'Connect an app above to pick which ones tasks may use.'
                      : allow.length
                        ? `Only the ${allow.length} chosen.`
                        : 'Every connected app. Choose apps to allow only those.'}
                  </span>
                  <div className="in-choice" role="group" aria-label="Which apps">
                    {connected.map((c) => (
                      <button
                        key={c.slug}
                        type="button"
                        aria-pressed={allow.includes(c.slug)}
                        className={allow.includes(c.slug) ? 'is-on' : ''}
                        disabled={busy}
                        onClick={() =>
                          change({ allow_providers: allow.includes(c.slug) ? allow.filter((s) => s !== c.slug) : [...allow, c.slug] })
                        }
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          );
        }}
      </Load>
    </Panel>
  );
}

/** The events a tool tells about, each name once. */
function eventsOf(tool) {
  const all = [...(tool?.events || []), ...(tool?.piece_triggers || [])];
  return all.filter((e, n) => all.findIndex((o) => o.name === e.name) === n);
}
const plain = (name) => String(name || '').replace(/[_-]/g, ' ');

function TriggerForm({ tools, busy, onClose, onSave }) {
  const [draft, setDraft] = useState({ provider: tools[0]?.slug || '', event: '', prompt: '' });
  const events = eventsOf(tools.find((c) => c.slug === draft.provider));
  return (
    <Modal
      title="New trigger"
      hint="When something happens in a connected app, a task is created from your prompt."
      yes="Create trigger"
      busy={busy}
      disabled={!draft.event || draft.prompt.trim().length < 3}
      onClose={onClose}
      onSubmit={() => onSave({ ...draft, prompt: draft.prompt.trim() })}
    >
      <Field label="App">
        <select
          className="input"
          name="provider"
          value={draft.provider}
          onChange={(e) => setDraft({ ...draft, provider: e.target.value, event: '' })}
        >
          {tools.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Event" hint={events.length ? undefined : 'This app tells about no event. Pick another one.'}>
        <select className="input" name="event" value={draft.event} onChange={(e) => setDraft({ ...draft, event: e.target.value })}>
          <option value="">Choose what happens</option>
          {events.map((e) => (
            <option key={e.name} value={e.name}>
              {e.description || plain(e.name)}
            </option>
          ))}
        </select>
      </Field>
      <Field label="What the task should do" hint="The event is quoted under it as data the task reads.">
        <textarea
          className="input in-area"
          name="prompt"
          maxLength={4000}
          value={draft.prompt}
          onChange={(e) => setDraft({ ...draft, prompt: e.target.value })}
        />
      </Field>
    </Modal>
  );
}

export function Triggers({ tools }) {
  const { product } = useOrkosi();
  const state = useLoad(() => api.get('/connectors/triggers'), []);
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [adding, setAdding] = useState(false);
  const connected = tools.filter((c) => c.connected);
  const nameOf = (slug) => tools.find((c) => c.slug === slug)?.name || slug;
  const eventOf = (t) => eventsOf(tools.find((c) => c.slug === t.provider)).find((e) => e.name === t.event)?.description || plain(t.event);
  const add = async (draft) => {
    if (!(await run(() => api.post('/connectors/triggers', { ...draft, product_slug: product.slug }), 'The trigger is on.'))) return;
    setAdding(false);
    state.reload(true);
  };
  const remove = async (trigger) => {
    const yes = await confirm({
      title: 'Remove this trigger?',
      body: `${nameOf(trigger.provider)}: ${eventOf(trigger)}. It opens no more tasks; the tasks it opened stay.`,
      yes: 'Remove',
      danger: true,
    });
    if (yes && (await run(() => api.del(`/connectors/triggers/${seg(trigger.id)}`), 'The trigger is removed.'))) state.reload(true);
  };
  return (
    <Panel
      title="Triggers"
      hint="When something happens in a connected app, a task is created from your prompt."
      actions={
        <button type="button" className="btn btn-sm" disabled={!connected.length} onClick={() => setAdding(true)}>
          <Icon name="plus" /> New trigger
        </button>
      }
    >
      {asking}
      {adding && <TriggerForm tools={connected} busy={busy} onClose={() => setAdding(false)} onSave={add} />}
      <Load
        state={state}
        isEmpty={(body) => !listOf(body, 'triggers').length}
        empty={
          <Empty icon="zap" title="No trigger yet">
            {connected.length ? 'Make one to have a task opened for you.' : 'Connect an app above first.'}
          </Empty>
        }
      >
        {(body) => (
          <Rows
            items={listOf(body, 'triggers').map((t) => ({
              id: t.id,
              icon: 'zap',
              title: `${nameOf(t.provider)}: ${eventOf(t)}`,
              sub: `${t.prompt} (${Number(t.run_count) || 0} ${Number(t.run_count) === 1 ? 'task' : 'tasks'} opened)`,
              right: (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  disabled={busy}
                  aria-label={`Remove the trigger of ${nameOf(t.provider)}`}
                  onClick={() => remove(t)}
                >
                  Remove
                </button>
              ),
            }))}
          />
        )}
      </Load>
    </Panel>
  );
}
