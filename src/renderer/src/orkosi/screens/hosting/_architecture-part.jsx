/**
 * _architecture-part.jsx — one part of the product, or one of its databases: what it is, where it runs, and
 * changing that.
 *
 *   PATCH /api/customer-apps/:appId/hosting/architecture/components/:id/placement   { env, placement, target_id, … }
 *   POST  /api/customer-apps/:appId/hosting/architecture/components/:id/deploy      { env: 'dev' }
 *   PATCH /api/customer-apps/:appId/hosting/databases/:id                           { component_id }
 *   POST  /api/customer-apps/:appId/hosting/databases/:id/import                    { source: 'connection_string', url }
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { Badge, Facts, Field, Modal, Panel, fmt, useAct, useConfirm } from '../../kit.jsx';
import { Btn, Note, Pick, useCanManage } from './_parts.jsx';
import { envWord, versionName } from './_words.js';

/** `placed`: the person chooses where it runs; `added`: it can be added by hand and deployed on its own. */
export const KINDS = {
  frontend: { label: 'Frontend', icon: 'globe', added: true },
  backend: { label: 'Backend', icon: 'server', added: true, placed: true },
  worker: { label: 'Background job', icon: 'cog', added: true, placed: true },
  cron: { label: 'Scheduled job', icon: 'clock', added: true, placed: true },
  static: { label: 'Static site', icon: 'globe', added: true },
  database: { label: 'Database', icon: 'database' },
  cache: { label: 'Cache', icon: 'boxes' },
  custom: { label: 'Custom', icon: 'layers', added: true, placed: true },
};
const PLACES = {
  orkosi_shared: 'Orkosi shared',
  rented_machine: 'Rented machine',
  rented_database: 'Rented database',
  external: 'External',
};
export const STORES = { orkosi_cell: 'Orkosi', rented_database: 'Rented database', external: 'External' };

export function placementWords(p) {
  if (!p) return 'not placed yet';
  const where = PLACES[p.placement] || fmt.words(p.placement);
  return p.placement === 'external' && p.external_endpoint ? `${where}, ${p.external_endpoint}` : where;
}
export const engineOf = (d) => {
  const engine = d.rented?.engine || d.engine || 'postgres';
  return fmt.words(d.version && !/\d/.test(engine) ? `${engine} ${d.version}` : engine);
};
export function storageWords(s) {
  if (!s || !Number.isFinite(Number(s.used_gb))) return '';
  const gb = (n) => `${Number(n) >= 10 ? Math.round(n) : Number(Number(n).toFixed(2))} GB`;
  return Number(s.included_gb) > 0 ? `${gb(s.used_gb)} of ${gb(s.included_gb)}` : gb(s.used_gb);
}

function Place({ app, part, env, machines, onClose, onDone }) {
  const now = part.placements?.[env];
  const [form, setForm] = useState({
    placement: now?.placement || part.recommendation?.placement || 'orkosi_shared',
    target_id: now?.target_id || machines[0]?.id || '',
    external_endpoint: now?.external_endpoint || '',
    path_prefix: now?.path_prefix || '',
  });
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const set = (more) => setForm({ ...form, ...more });
  const save = async () => {
    if (
      !(await confirm({
        title: `Move ${part.name} in ${envWord(env)}?`,
        body: `From its next deploy ${part.name} runs on: ${PLACES[form.placement]}. ${env === 'prod' ? 'This is the live site.' : 'Your live site is not touched.'}`,
        yes: 'Move it',
      }))
    )
      return;
    const body = {
      env,
      placement: form.placement,
      ...(form.placement === 'rented_machine' ? { target_id: String(form.target_id) } : {}),
      ...(form.placement === 'external' ? { external_endpoint: form.external_endpoint.trim() } : {}),
      ...(form.path_prefix.trim() ? { path_prefix: form.path_prefix.trim() } : {}),
    };
    if (await run(() => api.patch(`${app.hub}/hosting/architecture/components/${part.id}/placement`, body), 'Saved.')) {
      onDone();
      onClose();
    }
  };
  const missing =
    (form.placement === 'rented_machine' && !form.target_id) || (form.placement === 'external' && !form.external_endpoint.trim());
  return (
    asking || (
      <Modal
        title={`Where does ${part.name} run in ${envWord(env)}?`}
        onClose={onClose}
        onSubmit={save}
        busy={busy}
        disabled={missing}
        yes="Continue"
      >
        {part.recommendation?.reason && (
          <Note>
            Advised: {PLACES[part.recommendation.placement] || part.recommendation.label}. {fmt.words(part.recommendation.reason)}.
          </Note>
        )}
        <Field label="Where">
          <Pick
            value={form.placement}
            onChange={(placement) => set({ placement })}
            items={[
              ['orkosi_shared', 'Orkosi shared (no fixed cost)'],
              ['rented_machine', 'Rented machine (always on)'],
              ['external', 'External (it runs somewhere else)'],
            ]}
          />
        </Field>
        {form.placement === 'rented_machine' && (
          <Field label="Machine" hint={machines.length ? '' : 'You have no machine yet. Rent one on the Machines & databases page.'}>
            <Pick value={form.target_id} onChange={(target_id) => set({ target_id })} items={machines.map((m) => [String(m.id), m.name])} />
          </Field>
        )}
        {form.placement === 'external' && (
          <Field label="Its address">
            <input
              className="input"
              value={form.external_endpoint}
              placeholder="https://api.example.com"
              onChange={(e) => set({ external_endpoint: e.target.value })}
            />
          </Field>
        )}
        <Field label="Path" hint="Which addresses of your site go to this part.">
          <input
            className="input mono"
            value={form.path_prefix}
            placeholder="/api"
            onChange={(e) => set({ path_prefix: e.target.value })}
          />
        </Field>
      </Modal>
    )
  );
}

export function Part({ app, part, data, onChange }) {
  const can = useCanManage();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [moving, setMoving] = useState(null);
  const kind = KINDS[part.kind] || {};
  const deploy = async () => {
    if (
      !(await confirm({
        title: `Deploy ${part.name} to Development?`,
        body: 'Builds the newest code of this part and puts it on the test copy. Your live site is not touched.',
        yes: 'Deploy to Development',
      }))
    )
      return;
    if (
      await run(() => api.post(`${app.hub}/hosting/architecture/components/${part.id}/deploy`, { env: 'dev' }), 'The deploy has started.')
    )
      onChange();
  };
  return (
    <>
      {asking}
      {moving && <Place app={app} part={part} env={moving} machines={data.machines} onClose={() => setMoving(null)} onDone={onChange} />}
      <Panel
        title="What it is"
        actions={
          can &&
          kind.added && (
            <Btn icon="rocket" busy={busy} onClick={deploy}>
              Deploy to Development
            </Btn>
          )
        }
      >
        <Facts
          items={[
            ['Kind', kind.label || fmt.words(part.kind)],
            ['Folder', part.root_dir === '.' ? 'The whole repository' : part.root_dir],
            ['Repository', part.repo_full_name],
            ['Start command', part.start_command && <span className="mono">{part.start_command}</span>],
            ['Port', part.port],
            ['Health check', part.health_path && <span className="mono">{part.health_path}</span>],
            ['Schedule', part.schedule],
            ['Uses', part.depends_on?.join(', ')],
          ]}
        />
      </Panel>
      {['prod', 'dev'].map((env) => {
        const p = part.placements?.[env];
        return (
          <Panel
            key={env}
            title={envWord(env)}
            actions={
              <>
                {p?.status && <Badge tone={p.status === 'running' ? 'ok' : 'warn'}>{fmt.words(p.status)}</Badge>}
                {can && kind.placed && <Btn onClick={() => setMoving(env)}>Change where it runs</Btn>}
              </>
            }
          >
            <Facts
              items={[
                ['Runs on', fmt.words(placementWords(p))],
                ['Path', p?.path_prefix && <span className="mono">{p.path_prefix}</span>],
                ['Health', p?.health ? { healthy: 'Answering', unhealthy: 'Not answering' }[p.health] || 'Not known' : ''],
                ['Last asked', fmt.ago(p?.last_health_at)],
                ['Version', p?.current_deployment && versionName(p.current_deployment)],
              ]}
            />
          </Panel>
        );
      })}
    </>
  );
}

const IMPORTS = { running: 'Importing', done: 'Imported', failed: 'The import failed' };
export function DataStore({ app, store, data, onChange }) {
  const can = useCanManage();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [url, setUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const tie = async (id) => {
    if (await run(() => api.patch(`${app.hub}/hosting/databases/${store.id}`, { component_id: id ? Number(id) : null }), 'Saved.'))
      onChange();
  };
  const bring = async () => {
    if (
      !(await confirm({
        title: 'Import into this database?',
        body: `The data at that address is copied into the database of ${envWord(store.env)}. What is there under the same names is replaced. The database it is read from is not changed.`,
        yes: 'Import',
        danger: true,
      }))
    )
      return;
    if (
      await run(
        () => api.post(`${app.hub}/hosting/databases/${store.id}/import`, { source: 'connection_string', url: url.trim() }),
        'The import has started.',
      )
    ) {
      setImporting(false);
      setUrl('');
      onChange();
    }
  };
  return (
    <>
      {asking ||
        (importing && (
          <Modal
            title="Import data"
            hint="From a Postgres database that can be reached from the internet."
            onClose={() => setImporting(false)}
            onSubmit={bring}
            yes="Continue"
            busy={busy}
            disabled={!/^postgres(ql)?:\/\/.+/.test(url.trim())}
          >
            <Field label="Connection string" hint="It holds a password: it is used for this import only and never shown.">
              <input
                className="input mono"
                type="password"
                autoComplete="off"
                value={url}
                placeholder="postgres://user:password@host:5432/database"
                onChange={(e) => setUrl(e.target.value)}
              />
            </Field>
          </Modal>
        ))}
      <Panel title="What it is" actions={can && store.kind !== 'external' && <Btn onClick={() => setImporting(true)}>Import data</Btn>}>
        <div className="ok-stack">
          <Facts
            items={[
              ['Environment', envWord(store.env)],
              ['Engine', engineOf(store)],
              ['Lives on', store.rented?.region || STORES[store.kind]],
              ['Storage', storageWords(store.storage)],
              ['Migrations', store.migration_tool !== 'none' && store.migration_tool],
              ['Last import', IMPORTS[store.last_import_status]],
            ]}
          />
          {can && (
            <Field label="Used by">
              <Pick
                disabled={busy}
                value={String(store.component_id || '')}
                onChange={tie}
                items={[['', 'No part yet'], ...data.components.filter((c) => c.kind !== 'database').map((c) => [String(c.id), c.name])]}
              />
            </Field>
          )}
        </div>
      </Panel>
    </>
  );
}
