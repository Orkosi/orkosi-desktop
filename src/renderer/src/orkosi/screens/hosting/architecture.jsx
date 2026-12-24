/**
 * architecture.jsx — what the product is made of, drawn as boxes: the address visitors open, the parts that answer
 * them, and where the data lives; the services it uses, its repositories, and what runs on it now.
 *
 *   GET /api/customer-apps/:appId/hosting/architecture   environments, components, repositories, databases, machines
 *   GET /api/customer-apps/:appId/integrations           the connected services (the map is drawn without them too)
 *   and the routes of _architecture-part and _architecture-add
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Facts, Icon, Load, Out, Page, Panel, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Btn, EnvTabs, HostingGate, Note, WithApp, useCanManage, useEnv, useHosting } from './_parts.jsx';
import { DeployBadge } from './_deployment.jsx';
import { envWord, versionName } from './_words.js';
import { AddWindow } from './_architecture-add.jsx';
import { DataStore, KINDS, Part, STORES, engineOf, placementWords, storageWords } from './_architecture-part.jsx';
import { Usage } from './_hosting-usage.jsx';
import { Diagram } from './r2-host-architecture.jsx';

const HTTPS = { active: ['HTTPS on', 'ok'], pending: ['HTTPS being set up', 'info'], failed: ['HTTPS needs attention', 'bad'] };
const DOMAIN = { active: 'ok', failed: 'bad', removing: 'muted' };

function Box({ icon, title, right, onOpen, children, label }) {
  const inside = (
    <>
      <span className="ho-box-head">
        <Icon name={icon} />
        <span>{title}</span>
        {right}
      </span>
      {children}
    </>
  );
  return onOpen ? (
    <button type="button" className="ho-box" aria-label={label} onClick={onOpen}>
      {inside}
    </button>
  ) : (
    <div className="ho-box">{inside}</div>
  );
}

/** Visitors → parts → data, for one environment. */
function Picture({ data, env, onOpen }) {
  const at = data.environments.find((e) => e.env === env);
  const net = at?.network;
  const https = HTTPS[net?.https_status] || ['Not published yet', 'muted'];
  const parts = data.components.filter((c) => !['database', 'cache'].includes(c.kind));
  const stores = data.databases.filter((d) => d.env === env);
  return (
    <div className="ho-map">
      <div className="ho-map-col">
        <h3>Your visitors open</h3>
        <Box icon="globe" title={net?.hostname || 'No address yet'} right={<Badge tone={https[1]}>{https[0]}</Badge>}>
          {net?.https_error && <small>{net.https_error}</small>}
          {(net?.routes || []).map((r) => (
            <small key={`${r.prefix}-${r.component}`}>
              {r.prefix} goes to {r.component}
            </small>
          ))}
        </Box>
        {(net?.domains || []).map((d) => (
          <Box
            key={d.id}
            icon="link"
            title={d.domain}
            right={<Badge tone={DOMAIN[d.status] || 'info'}>{d.status === 'active' ? 'Live' : fmt.words(d.status)}</Badge>}
          />
        ))}
      </div>
      <div className="ho-map-col">
        <h3>The parts that answer them</h3>
        {parts.length ? (
          parts.map((c) => {
            const p = c.placements?.[env];
            return (
              <Box
                key={c.id}
                icon={KINDS[c.kind]?.icon || 'boxes'}
                title={c.name}
                label={`Open ${c.name}`}
                right={
                  p?.status ? (
                    <Badge tone={p.health === 'unhealthy' ? 'bad' : p.status === 'running' ? 'ok' : 'warn'}>
                      {p.health === 'unhealthy' ? 'Not answering' : fmt.words(p.status)}
                    </Badge>
                  ) : (
                    <Badge>Not placed yet</Badge>
                  )
                }
                onOpen={() => onOpen({ part: c.id })}
              >
                <small>
                  {KINDS[c.kind]?.label || fmt.words(c.kind)}, {placementWords(p)}
                </small>
                {c.depends_on?.length > 0 && <small>Uses {c.depends_on.join(', ')}</small>}
                {p?.current_deployment && <small>Runs {versionName(p.current_deployment)}</small>}
              </Box>
            );
          })
        ) : (
          <p className="muted">No part was found yet.</p>
        )}
      </div>
      <div className="ho-map-col">
        <h3>Where the data lives</h3>
        {stores.map((d) => {
          const tied = data.components.find((c) => String(c.id) === String(d.component_id));
          return (
            <Box
              key={d.id}
              icon="database"
              title={engineOf(d)}
              label={`Open the database ${d.id}`}
              right={<Badge tone="ok">{STORES[d.kind] || fmt.words(d.kind)}</Badge>}
              onOpen={() => onOpen({ store: d.id })}
            >
              {storageWords(d.storage) && <small>{storageWords(d.storage)}</small>}
              <small>{tied ? `Used by ${tied.name}` : 'Not tied to a part'}</small>
            </Box>
          );
        })}
        {!stores.length && <p className="muted">No database of its own is listed for {envWord(env)}.</p>}
        {data.machines.map((m) => (
          <Box
            key={m.id}
            icon="hard-drive"
            title={m.name}
            right={<Badge tone={m.status === 'running' ? 'ok' : 'warn'}>{fmt.words(m.status)}</Badge>}
          >
            <small>Rented machine</small>
          </Box>
        ))}
      </div>
    </div>
  );
}

function Services({ app }) {
  const { go } = useOrkosi();
  const state = useLoad(async () => listOf(await api.get(`${app.hub}/integrations`), 'integrations'), [app.id]);
  return (
    <Panel
      title="Connected services"
      hint="What your product uses that runs somewhere else."
      flush
      actions={<Btn onClick={() => go('integrations')}>All connections</Btn>}
    >
      <Load state={state}>
        {(rows) => (
          <Table
            label="Connected services"
            rows={rows}
            keyOf={(s) => s.id}
            empty="No service is connected."
            cols={[
              { key: 'label', label: 'Service', render: (s) => s.label || s.name || fmt.words(s.id) },
              { key: 'on', label: 'State', render: (s) => <Badge tone={s.on ? 'ok' : 'warn'}>{s.on ? 'On' : 'Needs setup'}</Badge> },
              { key: 'summary', label: 'What it does here', render: (s) => s.summary || '' },
            ]}
          />
        )}
      </Load>
    </Panel>
  );
}

function Repositories({ app, rows, onAdd, onChange }) {
  const can = useCanManage();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const remove = async (r) => {
    if (
      !(await confirm({
        title: `Disconnect ${r.full_name}?`,
        body: 'New code in it no longer reaches your product. Nothing in the repository is changed, and the parts built from it keep running.',
        yes: 'Disconnect',
        danger: true,
      }))
    )
      return;
    if (await run(() => api.del(`${app.hub}/hosting/repositories/${r.id}`), 'The repository is disconnected.')) onChange();
  };
  return (
    <Panel
      title="Repositories"
      hint="Where the code of your product is kept."
      flush
      actions={
        can && (
          <Btn icon="plus" onClick={onAdd}>
            Add a repository
          </Btn>
        )
      }
    >
      {asking}
      <Table
        label="Repositories"
        rows={rows}
        empty="No repository is listed."
        cols={[
          { key: 'full_name', label: 'Repository', render: (r) => <Out href={`https://github.com/${r.full_name}`}>{r.full_name}</Out> },
          {
            key: 'branches',
            label: 'Branches',
            render: (r) =>
              [r.dev_branch && `${r.dev_branch} for the test copy`, r.production_branch && `${r.production_branch} for production`]
                .filter(Boolean)
                .join(', '),
          },
          {
            key: 'acts',
            label: '',
            align: 'right',
            render: (r) =>
              r.is_primary ? (
                <Badge>Main</Badge>
              ) : can ? (
                <Btn busy={busy} onClick={() => remove(r)}>
                  Disconnect
                </Btn>
              ) : null,
          },
        ]}
      />
    </Panel>
  );
}

function Architecture({ app }) {
  const { go } = useOrkosi();
  const can = useCanManage();
  const hosting = useHosting(app);
  const [env, setEnv] = useEnv();
  const [open, setOpen] = useState(null); // { part } or { store }
  const [adding, setAdding] = useState(null); // 'component' | 'database' | 'repository'
  const state = useLoad(async () => itemOf(await api.get(`${app.hub}/hosting/architecture`)), [app.id]);
  const again = () => state.reload(true);
  const data = state.data;
  const part = open?.part && data?.components.find((c) => c.id === open.part);
  const store = open?.store && data?.databases.find((d) => d.id === open.store);
  if (part || store)
    return (
      <Page
        title={part ? part.name : engineOf(store)}
        hint={part ? `${KINDS[part.kind]?.label || fmt.words(part.kind)} of your product` : `A database of ${envWord(store.env)}`}
        back={{ label: 'The whole product', onClick: () => setOpen(null) }}
      >
        {part ? (
          <Part app={app} part={part} data={data} onChange={again} />
        ) : (
          <DataStore app={app} store={store} data={data} onChange={again} />
        )}
      </Page>
    );
  return (
    <Page
      hint="What your product is made of, and where each part runs."
      actions={
        can &&
        data && (
          <>
            <Btn icon="plus" onClick={() => setAdding('component')}>
              Add a part
            </Btn>
            <Btn icon="database" onClick={() => setAdding('database')}>
              Add a database
            </Btn>
          </>
        )
      }
    >
      <HostingGate app={app} state={hosting}>
        {() => (
          <Load state={state}>
            {() => {
              const at = data.environments.find((e) => e.env === env);
              const now = at?.current_deployment;
              return (
                <>
                  {adding && <AddWindow app={app} what={adding} onClose={() => setAdding(null)} onDone={again} data={data} />}
                  <EnvTabs value={env} onChange={setEnv} />
                  {at?.status === 'paused' && (
                    <Note tone="warn">{envWord(env)} is paused: its address does not answer until it is resumed.</Note>
                  )}
                  <Diagram data={data} env={env} onOpen={setOpen} />
                  <Picture data={data} env={env} onOpen={setOpen} />
                  {now && (
                    <Panel
                      title="Running now"
                      actions={<Btn onClick={() => go('deploys', { env, deployment: now.id })}>Open the deployment</Btn>}
                    >
                      <Facts
                        items={[
                          ['Version', versionName(now)],
                          ['State', <DeployBadge key="state" status={now.status} />],
                          ['Since', fmt.time(now.finished_at || now.created_at)],
                          ['Branch', at.branch],
                        ]}
                      />
                    </Panel>
                  )}
                  <Usage key={env} app={app} env={env} />
                  <Services app={app} />
                  <Repositories app={app} rows={data.repositories} onAdd={() => setAdding('repository')} onChange={again} />
                </>
              );
            }}
          </Load>
        )}
      </HostingGate>
    </Page>
  );
}

export default function ArchitectureScreen() {
  return <WithApp>{(app) => <Architecture key={app.id} app={app} />}</WithApp>;
}
