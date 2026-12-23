/**
 * _task-views.jsx — the filters of the task list kept under a name, for the person or the whole team.
 *
 *   GET /api/customer/tasks/views { data: [{ id, name, params, is_shared, … }] }, POST { name, params, is_shared },
 *   DELETE /api/customer/tasks/views/:id
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { Field, Icon, Modal, Toggle, useAct, useConfirm } from '../../kit.jsx';

/** The names the website keeps its filters under, so a view saved here opens the same list there, and back. */
const NAMES = { state: 'user_state', q: 'q', type: 'type', who: 'assignee', from: 'from', to: 'to' };
const kept = (filters) =>
  Object.fromEntries(Object.entries(NAMES).flatMap(([mine, name]) => (filters[mine] ? [[name, filters[mine]]] : [])));
const read = (params = {}) => Object.fromEntries(Object.entries(NAMES).map(([mine, name]) => [mine, String(params[name] || '')]));

export function Views({ state, filters, start, onPick }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const list = listOf(state.data, 'views');
  if (!list.length) return null;
  const now = JSON.stringify(kept(filters));
  const remove = async (view) => {
    if (
      !(await confirm({ title: `Remove "${view.name}"?`, body: 'The tasks stay; only the saved filters go.', yes: 'Remove', danger: true }))
    )
      return;
    if (await run(() => api.del(`/customer/tasks/views/${view.id}`), 'Removed.')) state.reload(true);
  };
  return (
    <div className="hm-views" aria-label="Saved filters">
      {asking}
      {list.map((view) => {
        const on = JSON.stringify(kept(read(view.params))) === now;
        return (
          <span key={view.id} className={`hm-view ${on ? 'is-on' : ''}`}>
            <button type="button" aria-pressed={on} onClick={() => onPick(on ? start : read(view.params))}>
              <Icon name={view.is_shared ? 'users' : 'bookmark'} size={12} /> {view.name}
            </button>
            <button type="button" aria-label={`Remove ${view.name}`} disabled={busy} onClick={() => remove(view)}>
              <Icon name="x" size={11} />
            </button>
          </span>
        );
      })}
    </div>
  );
}

export function SaveView({ filters, onClose, onSaved }) {
  const { run, busy } = useAct();
  const [name, setName] = useState('');
  const [shared, setShared] = useState(false);
  const save = async () => {
    const body = { name: name.trim(), params: kept(filters), is_shared: shared };
    if (await run(() => api.post('/customer/tasks/views', body), 'The filters are saved.')) onSaved();
  };
  return (
    <Modal title="Save these filters" onClose={onClose} onSubmit={save} busy={busy} disabled={!name.trim()}>
      <Field label="Name">
        <input
          className="input"
          autoFocus
          maxLength={60}
          placeholder="Mine this week"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Toggle checked={shared} onChange={setShared} label="For the whole team" hint="Everyone in the workspace sees it above their list." />
    </Modal>
  );
}
