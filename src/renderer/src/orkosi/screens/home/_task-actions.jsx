/**
 * _task-actions.jsx — what can be done with a task from its state: build it on this computer, pause, go on, start it
 * over, ask for a checkpoint, copy it, change its words, undo it, cancel it, delete it.
 *
 *   POST   /api/customer/tasks/:id/pause | /resume | /checkpoint | /duplicate
 *   POST   /api/customer/tasks/:id/retry { confirm_pause? }      409 PAUSE_CONFIRM_REQUIRED: asked again with a yes
 *   POST   /api/tasks/:id/cancel                                 the credits it did not use go back
 *   PATCH  /api/customer/tasks/:id/properties                    title, description or owner_note, priority, due day, labels
 *   GET    /api/customer/tasks/people, POST /api/customer/tasks/:id/assign { assignee_id }
 *   GET    /api/tasks/:id/revert-preview, POST /api/tasks/:id/revert      a new task that undoes a finished one
 *   DELETE /api/tasks/:id
 */
import { call } from '../../../desktop.js';
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Icon, Modal, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Menu } from './_parts.jsx';
import { PRIORITIES, creditsFigure, quoteWords } from './_words.js';

export function TaskActions({ task, may, credits, onChanged, onOpen, onBack }) {
  const { buildHere, role, toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const draft = useLoad(() => call('draft:available'), [task.id]);
  const localDraft = async () => {
    if (
      !(await confirm({
        title: 'Save a local draft?',
        body: 'Desktop sends the title and details to the configured Qwen server on this computer. Review the saved file before use. The original task continues separately and can still use credits.',
        yes: 'Create draft',
      }))
    )
      return;
    const out = await run(() => call('draft:save', Number(task.id)));
    if (out?.saved) toast('Draft saved on this computer.', 'ok');
  };
  async function documentAction(action) {
    const held = task.status === 'on_hold';
    const [yes, body] = {
      reserve: [
        held ? 'Save again' : 'Reserve and save',
        'Desktop puts this task on hold and sends the title and details to Qwen on this computer. If saving fails, retry here or return the task to the queue.',
      ],
      submit: ['Submit file', 'Upload the unchanged file you saved to ' + task.product_slug + ' for review? This does not send an email.'],
      release: ['Return to queue', 'Resume normal processing, which may use credits? Your local file stays on this computer.'],
    }[action];
    if (!(await confirm({ title: yes + '?', body, yes }))) return;
    const out = await run(() => call('draft:' + action, Number(task.id)));
    if (out?.saved) toast('Draft saved. Check it before submitting.', 'ok');
    if (out?.outputId) toast('File submitted for review.', 'ok');
    await onChanged();
  }
  const [editing, setEditing] = useState(false);
  const base = `/customer/tasks/${task.id}`;
  const cost = itemOf(credits.data) || {};
  const does = async (act, done) => {
    const out = await run(act, done);
    if (out) await onChanged();
    return out;
  };

  const pause = async () => {
    const out = await does(() => api.post(`${base}/pause`));
    if (!out) return;
    toast(itemOf(out)?.paused ? 'Task paused.' : 'Pausing: the agent stops within about a minute and saves the work so far.', 'ok');
  };
  const spend = [...(cost.restart_spend?.lines || []), !cost.restart_spend && quoteWords(cost.estimated)].filter(Boolean).join('. ');
  const resume = async () => {
    if (!(await confirm({ title: 'Resume this task?', body: `The agent goes on from the work it saved. ${spend}`, yes: 'Resume' }))) return;
    does(() => api.post(`${base}/resume`), 'Task resumed: the agent is back on it.');
  };
  const retry = async () => {
    const words = task.status === 'waiting_for_user' ? 'Start over' : 'Retry';
    if (!(await confirm({ title: `${words}?`, body: `The task goes back in the queue and is built again. ${spend}`, yes: words }))) return;
    const out = await run(async () => {
      try {
        return await api.post(`${base}/retry`);
      } catch (err) {
        // it is being paused: the server asks for a second yes before it lets go of what is running
        if (err.code !== 'PAUSE_CONFIRM_REQUIRED') throw err;
        if (!(await confirm({ title: `${words} anyway?`, body: err.message, yes: words }))) return null;
        return api.post(`${base}/retry`, { confirm_pause: true });
      }
    });
    if (!out) return;
    toast('The task is back in the queue.', 'ok');
    onChanged();
  };
  const cancel = async () => {
    const yes = await confirm({
      title: 'Cancel this task?',
      body: 'The work stops here and is not published. Credits it did not use go back to your balance.',
      yes: 'Cancel task',
      danger: true,
    });
    if (!yes) return;
    const out = await does(() => api.post(`/tasks/${task.id}/cancel`));
    if (!out) return;
    // (`refunded` says whether, the task's own price says how much)
    const back = itemOf(out)?.refunded
      ? task.credits_cost > 0
        ? `, ${creditsFigure(task.credits_cost)} refunded`
        : ', credits refunded'
      : '';
    toast(`Task #${task.id} cancelled${back}.`, 'ok');
  };
  const duplicate = async () => {
    if (
      !(await confirm({
        title: 'Duplicate this task?',
        body: 'A copy is made and built like any new task, charged as usual.',
        yes: 'Duplicate',
      }))
    )
      return;
    const out = itemOf(await run(() => api.post(`${base}/duplicate`), 'The copy is in your task list.'));
    const made = out?.id || out?.task_id || out?.task?.id;
    if (made) onOpen(Number(made));
  };
  const revert = async () => {
    const seen = itemOf(await run(() => api.get(`/tasks/${task.id}/revert-preview`)));
    if (!seen) return;
    if (seen.eligible === false || seen.ok === false) return void toast(seen.reason || 'This task cannot be undone.');
    const body = [
      'A new task takes back what this one changed.',
      seen.conflicts?.length ? `Done since on the same product: ${seen.conflicts.map((c) => c.title).join(', ')}.` : '',
      quoteWords(seen.estimate),
    ];
    if (!(await confirm({ title: 'Undo this task?', body: body.filter(Boolean).join(' '), yes: 'Undo it' }))) return;
    const out = itemOf(await run(() => api.post(`/tasks/${task.id}/revert`), 'The task that undoes it is in your list.'));
    if (out?.revert_task?.id) onOpen(Number(out.revert_task.id));
  };
  const remove = async () => {
    const yes = await confirm({
      title: 'Delete this task?',
      body: 'It leaves the list for good and cannot be brought back.',
      yes: 'Delete',
      danger: true,
    });
    if (yes && (await run(() => api.del(`/tasks/${task.id}`), 'The task is deleted.'))) onBack();
  };

  const admin = role === 'owner' || role === 'admin';
  const more = [
    may.checkpoint && {
      label: 'Ask for a checkpoint',
      icon: 'flag',
      do: () => does(() => api.post(`${base}/checkpoint`), 'Checkpoint asked: the agent answers in the comments within a minute.'),
    },
    may.edit && { label: 'Edit', icon: 'pencil', do: () => setEditing(true) },
    { label: 'Duplicate', icon: 'copy', do: duplicate },
    admin && ['done', 'merged'].includes(task.status) && { label: 'Undo this task', icon: 'undo-2', do: revert },
    may.cancel && { label: 'Cancel task', icon: 'ban', do: cancel, danger: true },
    { label: 'Delete', icon: 'trash-2', do: remove, danger: true },
  ];
  return (
    <>
      {asking}
      {draft.data === true && ['report', 'pdf', 'email', 'text', 'data'].includes(task.output_type) && (
        <>
          {['todo', 'on_hold'].includes(task.status) && (
            <button type="button" className="btn" disabled={busy} onClick={() => documentAction('reserve')}>
              {task.status === 'todo' ? 'Work locally' : 'Save fresh draft'}
            </button>
          )}
          {task.status === 'on_hold' && (
            <>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => documentAction('submit')}>
                Submit for review
              </button>
              <button type="button" className="btn" disabled={busy} onClick={() => documentAction('release')}>
                Release reservation
              </button>
            </>
          )}
          {task.status !== 'on_hold' && (
            <button type="button" className="btn" disabled={busy} onClick={localDraft}>
              Save local draft
            </button>
          )}
        </>
      )}
      {may.build && (
        <button type="button" className="btn btn-primary" onClick={() => buildHere(Number(task.id))}>
          <Icon name="monitor" /> Build it on this computer
        </button>
      )}
      {may.pause && (
        <button type="button" className="btn" disabled={busy} onClick={pause}>
          <Icon name="pause" /> Pause
        </button>
      )}
      {may.resume && (
        <button type="button" className="btn" disabled={busy} onClick={resume}>
          <Icon name="play" /> Resume
        </button>
      )}
      {may.retry && (
        <button type="button" className="btn" disabled={busy} onClick={retry}>
          <Icon name="rotate-cw" /> {task.status === 'waiting_for_user' ? 'Start over' : 'Retry'}
        </button>
      )}
      <Menu label="More" items={more.filter(Boolean)} disabled={busy} />
      {editing && (
        <Edit
          task={task}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            onChanged();
          }}
        />
      )}
    </>
  );
}

function Edit({ task, onClose, onSaved }) {
  const { run, busy } = useAct();
  const people = useLoad(() => api.get('/customer/tasks/people'), []);
  // Mirror the web editor. A platform brief belongs to Orkosi, even when only the
  // hold decision says so. Older first tasks lack the author flag.
  const note =
    task.hold_decision?.request_by === 'platform' ||
    task.request_by === 'platform' ||
    (task.request_by !== 'owner' && task.is_starter === true);
  const field = note ? 'owner_note' : 'description';
  const before = {
    title: task.title || '',
    [field]: task[field] || '',
    priority: task.priority || 'medium',
    due_at: String(task.due_at || '').slice(0, 10),
    labels: String(task.labels || ''),
  };
  const held = String(task.assigned_user_id || (task.assignee_kind === 'none' ? '' : 'ai'));
  const [form, setForm] = useState(before);
  const [who, setWho] = useState(held);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const save = async () => {
    const changed = {};
    if (form.title.trim() !== before.title) changed.title = form.title.trim();
    if (form[field].trim() !== before[field].trim()) changed[field] = form[field].trim();
    if (form.priority !== before.priority) changed.priority = form.priority;
    if (form.due_at !== before.due_at) changed.due_at = form.due_at || null;
    if (form.labels !== before.labels) changed.labels = form.labels.split(',').map((l) => l.trim()).filter(Boolean); // prettier-ignore
    const ok = await run(async () => {
      if (Object.keys(changed).length) await api.patch(`/customer/tasks/${task.id}/properties`, changed);
      if (who !== held) await api.post(`/customer/tasks/${task.id}/assign`, { assignee_id: who || null });
    }, 'The task is saved.');
    if (ok) onSaved();
  };
  return (
    <Modal title="Edit the task" onClose={onClose} onSubmit={save} busy={busy} disabled={form.title.trim().length < 3}>
      <Field label="Title">
        <input className="input" maxLength={200} autoFocus value={form.title} onChange={set('title')} />
      </Field>
      <Field
        label={note ? 'Note for the builder' : 'Details'}
        hint={note ? 'Add what the builder should know or change. The original request stays as written.' : undefined}
      >
        <textarea className="input" rows={6} maxLength={note ? 5000 : undefined} value={form[field]} onChange={set(field)} />
      </Field>
      <div className="ok-form-row">
        <Field label="Priority">
          <select className="input select" value={form.priority} onChange={set('priority')}>
            {PRIORITIES.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Due">
          <input className="input" type="date" value={form.due_at} onChange={set('due_at')} />
        </Field>
      </div>
      <Field label="Who does it" hint="Given to Orkosi AI, a task that stands still starts again.">
        <select className="input select" value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="ai">Orkosi AI</option>
          <option value="">Nobody yet</option>
          {listOf(people.data, 'people')
            .filter((p) => p.kind !== 'agent')
            .map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.name || p.email}
              </option>
            ))}
        </select>
      </Field>
      <Field label="Labels" hint="Separated by commas.">
        <input className="input" value={form.labels} onChange={set('labels')} />
      </Field>
    </Modal>
  );
}
