/**
 * Product › Environments — what runs on Production and on Development, what waits to go live, publishing it, and the
 * deploys of each with their logs.
 *
 *   GET  /api/customer-apps/:app/hosting                                 both environments and their last deploy
 *   GET  /api/customer-apps/:app/hosting/pending-promote                 what is on Development and not live yet
 *   POST /api/customer-apps/:app/hosting/promote                         { confirm: true }: publish it
 *   GET|PUT /api/customer-apps/:app/pipeline/gates                       { auto_promote_green }: publish by itself
 *   POST /api/customer-apps/:app/hosting/provision                       set the environments up
 *   POST /api/customer-apps/:app/hosting/environments/:env/deploy        deploy the newest code of its branch
 *   POST /api/customer-apps/:app/hosting/environments/dev/reset-from-prod
 *   and the routes of one environment: _environment.jsx
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import {
  Badge,
  Columns,
  Copy,
  Empty,
  Facts,
  Icon,
  Load,
  Out,
  Page,
  Panel,
  Rows,
  Tabs,
  Toggle,
  fmt,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import { DeployBadge, addressOf, appPath, bare, commitTitle, envWords, isMoving, withApp } from './_parts.jsx';
import { DeployDetail, Deploys, PauseButton } from './_environment.jsx';

const LABEL = { prod: 'Production', dev: 'Development' };

function EnvironmentCard({ app, env, label, name, onDone, onOpen, mayAct }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const words = envWords(env, label);
  const url = addressOf(env);
  const last = env?.current_deployment;
  const moving = isMoving(last?.status) || isMoving(env?.active_deployment?.status);

  const deploy = async () => {
    const yes = await confirm({
      title: `Deploy ${label} again?`,
      body: `The newest code of its branch is built and put on ${label}.`,
      yes: 'Deploy',
    });
    if (yes && (await run(() => api.post(`${appPath(app)}/hosting/environments/${name}/deploy`), 'The deploy started.'))) onDone();
  };
  const reset = async () => {
    const yes = await confirm({
      title: 'Make Development a copy of Production?',
      body: 'Development gets the version that is live and a copy of its database. What is in the Development database now is replaced and cannot be brought back.',
      yes: 'Replace Development',
      danger: true,
    });
    if (yes && (await run(() => api.post(`${appPath(app)}/hosting/environments/dev/reset-from-prod`), 'Development is being replaced.')))
      onDone();
  };

  return (
    <Panel
      title={label}
      hint={name === 'prod' ? 'What visitors see.' : 'Where new work lands first.'}
      actions={env && <Badge tone={words.tone}>{fmt.words(env.status)}</Badge>}
    >
      {asking}
      <div className="pd-env">
        <div>
          <strong>{words.title}</strong>
          {words.text && <p className="muted">{words.text}</p>}
          {env?.status === 'paused' && env.paused_reason && <p className="muted">{env.paused_reason}</p>}
        </div>
        {url && (
          <div className="pd-bar">
            <Out href={url}>{bare(url)}</Out>
            <Copy text={url} label="Copy" />
          </div>
        )}
        <Facts
          items={[
            [
              'Runs now',
              last && (
                <button type="button" className="ok-out" onClick={() => onOpen(last)}>
                  {commitTitle(last)}
                </button>
              ),
            ],
            ['Last deploy', last && <DeployBadge status={last.status} />],
            ['When', last && fmt.ago(last.finished_at || last.started_at || last.created_at)],
            ['Branch', env?.branch && <span className="mono">{env.branch}</span>],
            // (a newer deploy on its way is named apart, and only while it moves: the version above is what runs)
            [
              'Next version',
              isMoving(env?.active_deployment?.status) && env.active_deployment.id !== last?.id && (
                <span>
                  <span className="mono">{(env.active_deployment.commit_short || env.active_deployment.commit_sha || '').slice(0, 7)}</span>{' '}
                  <span className="muted">{fmt.words(env.active_deployment.status)}</span>
                </span>
              ),
            ],
          ]}
        />
        {mayAct && env && (
          <div className="pd-bar">
            {env.status !== 'paused' && (
              <button type="button" className="btn btn-sm" disabled={busy || moving} onClick={deploy}>
                <Icon name="rotate-cw" /> {moving ? 'Deploying…' : 'Deploy again'}
              </button>
            )}
            <PauseButton app={app} env={env} label={label} onDone={onDone} />
            {name === 'dev' && (
              <button type="button" className="btn btn-sm" disabled={busy} onClick={reset}>
                <Icon name="copy" /> Copy from Production
              </button>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}

/** What is finished on Development and not live yet, and the button that publishes it. */
function Waiting({ app, pending, onDone, mayAct }) {
  const { go } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const gates = useLoad(() => api.get(`${appPath(app)}/pipeline/gates`).then(itemOf), [app.id]);
  const p = pending.data;
  if (!p) return pending.error ? <Load state={pending}>{() => null}</Load> : null;
  const total = Number(p.total ?? p.count) || 0;
  const flying = p.in_flight;
  const things = `${total} ${total === 1 ? 'change' : 'changes'}`;

  const publish = async () => {
    const yes = await confirm({
      title: `Publish ${things}${p.prod_url ? ` to ${bare(p.prod_url)}` : ''}?`,
      body: 'Visitors get them in a few minutes. It costs no credits, and you can go back to the version before from the deploys of Production.',
      yes: 'Publish now',
    });
    if (!yes) return;
    const out = await run(() => api.post(`${appPath(app)}/hosting/promote`, { confirm: true }).then(itemOf), 'Publishing started.');
    if (out) onDone();
  };
  const rows = [
    ...(p.tasks || []).map((t) => ({
      id: `t${t.id}`,
      task: Number(t.id),
      icon: 'circle-check',
      title: t.title,
      sub: `Task #${t.id}${t.test_live_at ? ` · on Development since ${fmt.time(t.test_live_at)}` : ''}`,
    })),
    ...(p.edits || []).map((e, i) => ({ id: `e${i}`, icon: 'pencil', title: commitTitle(e), sub: 'Edited by a person' })),
    ...(p.platform_updates || []).map((u, i) => ({
      id: `u${i}`,
      icon: 'package',
      title: u.title || commitTitle(u),
      sub: 'An update by Orkosi',
    })),
  ];
  return (
    <Panel
      title="Waiting to go live"
      hint={p.line}
      flush={rows.length > 0}
      actions={
        mayAct &&
        total > 0 && (
          <button type="button" className="btn btn-sm btn-primary" disabled={busy || Boolean(flying)} onClick={publish}>
            <Icon name="rocket" /> {flying ? 'Publishing…' : `Publish ${things}`}
          </button>
        )
      }
    >
      {asking}
      {rows.length > 0 && <Rows items={rows} onOpen={(row) => (row.task ? go('tasks', { task: row.task }) : go('code'))} />}
      <div className={rows.length ? 'pd-foot' : 'ok-stack'}>
        {p.checks?.line && <p className="muted">{p.checks.line}</p>}
        {p.not_built?.line && <p className="muted">{p.not_built.line}</p>}
        {!rows.length && <p>Production and Development run the same version.</p>}
        {gates.data?.gates && (
          <Toggle
            checked={gates.data.gates.auto_promote_green}
            disabled={busy || !mayAct}
            label="Publish finished changes by themselves"
            hint="A change whose checks passed on Development goes live without you pressing Publish."
            onChange={async (on) => {
              const saved = await run(() => api.put(`${appPath(app)}/pipeline/gates`, { auto_promote_green: on }).then(itemOf), 'Saved.');
              if (saved) gates.setData(saved);
            }}
          />
        )}
      </div>
    </Panel>
  );
}

function Environments({ app }) {
  const { product, role } = useOrkosi();
  const { run, busy } = useAct();
  const [tab, setTab] = useState('prod');
  const [opened, setOpened] = useState(null);
  const hosting = useLoad(() => api.get(`${appPath(app)}/hosting`).then(itemOf), [app.id], { every: 15000 });
  const pending = useLoad(() => api.get(`${appPath(app)}/hosting/pending-promote`).then(itemOf), [app.id], { every: 20000 });
  const mayAct = role !== 'viewer';
  const reload = () => {
    hosting.reload(true);
    pending.reload(true);
  };
  if (opened)
    return (
      <DeployDetail
        app={app}
        id={opened.id}
        env={opened.env}
        label={LABEL[opened.env]}
        onBack={() => {
          setOpened(null);
          reload();
        }}
      />
    );
  return (
    <Page>
      <Load
        state={hosting}
        isEmpty={(d) => !d?.environments?.length}
        empty={
          <Empty
            icon="layers"
            title={`${product.name} has no environment yet`}
            action={
              mayAct &&
              hosting.data?.entitlement?.allowed !== false && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={busy}
                  onClick={async () =>
                    (await run(() => api.post(`${appPath(app)}/hosting/provision`), 'Your environments are being set up.')) && reload()
                  }
                >
                  Set them up
                </button>
              )
            }
          >
            {hosting.data?.entitlement?.reason || 'Production is what visitors see; Development is where new work lands first.'}
          </Empty>
        }
      >
        {(data) => {
          const of = (name) => data.environments.find((e) => e.env === name);
          return (
            <>
              <Waiting app={app} pending={pending} onDone={reload} mayAct={mayAct} />
              <Columns>
                {['prod', 'dev'].map((name) => (
                  <EnvironmentCard
                    key={name}
                    app={app}
                    name={name}
                    label={LABEL[name]}
                    env={of(name)}
                    mayAct={mayAct}
                    onDone={reload}
                    onOpen={(d) => setOpened({ id: d.id, env: name })}
                  />
                ))}
              </Columns>
              <Panel
                title="Deploys"
                flush
                actions={
                  <Tabs
                    label="Deploys of"
                    value={tab}
                    onChange={setTab}
                    items={[
                      { id: 'prod', label: 'Production' },
                      { id: 'dev', label: 'Development' },
                    ]}
                  />
                }
              >
                <Deploys app={app} env={tab} onOpen={(d) => setOpened({ id: d.id, env: tab })} />
              </Panel>
            </>
          );
        }}
      </Load>
    </Page>
  );
}

export default withApp(Environments);
