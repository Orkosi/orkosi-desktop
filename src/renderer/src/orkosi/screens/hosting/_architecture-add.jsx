/**
 * _architecture-add.jsx — adding a part, a database or a repository to the product.
 *
 *   POST /api/customer-apps/:appId/hosting/architecture/components   { name, kind, root_dir, port, health_path, start_command }
 *   POST /api/customer-apps/:appId/hosting/architecture/databases    { env, kind, component_id, target_id, engine }
 *   POST /api/customer-apps/:appId/hosting/repositories              { repo, dev_branch, production_branch }
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { Field, Modal, useAct } from '../../kit.jsx';
import { Pick } from './_parts.jsx';
import { KINDS } from './_architecture-part.jsx';

const START = {
  component: { name: '', kind: 'backend', root_dir: '.', port: '', health_path: '', start_command: '' },
  database: { env: 'dev', kind: 'orkosi_cell', component_id: '', target_id: '' },
  repository: { repo: '', dev_branch: 'dev', production_branch: 'main' },
};
const TITLE = { component: 'Add a part', database: 'Add a database', repository: 'Add a repository' };
const PATH = { component: 'architecture/components', database: 'architecture/databases', repository: 'repositories' };
const ready = {
  component: (f) =>
    /^[a-z][a-z0-9-]{0,39}$/.test(f.name) && (!f.port || /^\d+$/.test(f.port)) && (!f.health_path || f.health_path.startsWith('/')),
  database: (f) => f.kind === 'orkosi_cell' || Boolean(f.target_id.trim()),
  repository: (f) => /^[\w.-]+\/[\w.-]+$/.test(f.repo.trim()),
};
/** Only what was filled in is sent. */
const filled = (f) =>
  Object.fromEntries(
    Object.entries(f)
      .map(([k, v]) => [k, v.trim()])
      .filter(([, v]) => v),
  );

export function AddWindow({ app, what, data, onClose, onDone }) {
  const [form, setForm] = useState(START[what]);
  const { run, busy } = useAct();
  const text = (key, more) => (
    <input className="input" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...more} />
  );
  const pick = (key, items) => <Pick value={form[key]} onChange={(v) => setForm({ ...form, [key]: v })} items={items} />;
  const save = async () => {
    const body = filled(form);
    if (what === 'database') body.engine = 'postgres';
    if (await run(() => api.post(`${app.hub}/hosting/${PATH[what]}`, body), 'Added.')) {
      onDone();
      onClose();
    }
  };
  return (
    <Modal title={TITLE[what]} onClose={onClose} onSubmit={save} yes="Add" busy={busy} disabled={!ready[what](form)}>
      {what === 'component' && (
        <>
          <Field label="Name" hint="Small letters, numbers and dashes.">
            {text('name', {
              placeholder: 'api',
              onChange: (e) => setForm({ ...form, name: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') }),
            })}
          </Field>
          <Field label="Kind">
            {pick(
              'kind',
              Object.entries(KINDS)
                .filter(([, k]) => k.added)
                .map(([id, k]) => [id, k.label]),
            )}
          </Field>
          <div className="ok-form-row">
            <Field label="Folder">{text('root_dir', { placeholder: 'apps/api' })}</Field>
            <Field label="Port">{text('port', { placeholder: '8000', inputMode: 'numeric' })}</Field>
          </div>
          <Field label="Health check" hint="An address that answers when the part is well.">
            {text('health_path', { placeholder: '/healthz' })}
          </Field>
          <Field label="Start command">{text('start_command', { placeholder: 'node server.js' })}</Field>
        </>
      )}
      {what === 'database' && (
        <>
          <Field label="Environment">
            {pick('env', [
              ['dev', 'Development'],
              ['prod', 'Production'],
            ])}
          </Field>
          <Field label="Where">
            {pick('kind', [
              ['orkosi_cell', 'New, kept by Orkosi'],
              ['rented_database', 'A database you rent'],
              ['external', 'External (it runs somewhere else)'],
            ])}
          </Field>
          <Field label="Used by">
            {pick('component_id', [['', 'No part yet'], ...data.components.map((c) => [String(c.id), c.name])])}
          </Field>
          {form.kind !== 'orkosi_cell' && (
            <Field
              label={form.kind === 'external' ? 'Its address' : 'The ID of the rented database'}
              hint={form.kind === 'external' ? '' : 'On the Machines & databases page, in the details of the database.'}
            >
              {text('target_id')}
            </Field>
          )}
        </>
      )}
      {what === 'repository' && (
        <>
          <Field label="Repository" hint="Owner and name. The Orkosi app must be installed on it.">
            {text('repo', { placeholder: 'owner/name' })}
          </Field>
          <div className="ok-form-row">
            <Field label="Branch for Development">{text('dev_branch')}</Field>
            <Field label="Branch for Production">{text('production_branch')}</Field>
          </div>
        </>
      )}
    </Modal>
  );
}
