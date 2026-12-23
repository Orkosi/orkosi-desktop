/**
 * deploys.jsx — every version of the site on the test copy and on production: putting the newest one up, promoting
 * what was tested to the live site, going back to an earlier one, and what must be true before a change goes live.
 *
 *   GET  /api/customer-apps/:appId/hosting                               the environments and what runs on them
 *   GET  /api/customer-apps/:appId/hosting/pending-promote               what waits on the test copy
 *   GET  /api/customer-apps/:appId/hosting/environments/:env/deployments the versions of one environment
 *   POST /api/customer-apps/:appId/hosting/environments/:env/deploy
 *   POST /api/customer-apps/:appId/hosting/promote                       { request_key, confirm? }
 * and the parts of _deployment, _deploy-gates and _deploy-hooks.
 */
import { useRef, useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Load, Out, Page, Panel, Rows, Skeleton, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Btn, EnvTabs, HostingGate, Note, SiteBadge, WithApp, useAgain, useEnv, useHosting } from './_parts.jsx';
import { CONFIRM, TRIGGERS, isMoving, startedBy, took, versionName, versionTitle } from './_words.js';
import { DeployBadge, Deployment, canGoBack, useDeploymentActs } from './_deployment.jsx';
import { Gates } from './_deploy-gates.jsx';
import { DeployHooks } from './_deploy-hooks.jsx';
import { recentVersions, rollbackHint } from './r2-host-deploy.js';
import { RecentVersions, RowNote, Steps } from './r2-host-deploy.jsx';

/** The last versions of production, each a press away from being live again. */
function Recent({ app, environments, onChange, turn }) {
  const { role } = useOrkosi();
  const prod = environments.find((e) => e.env === 'prod');
  const state = useLoad(
    async () => (prod ? listOf(await api.get(`${app.hub}/hosting/environments/prod/deployments`, { limit: 30 })) : []),
    [app.id, prod?.id, prod?.current_deployment?.id, turn],
  );
  const acts = useDeploymentActs(app, () => onChange());
  if (!prod) return null;
  return (
    <>
      {acts.asking}
      <Load state={state} skeleton={<Skeleton tiles={5} />}>
        {(rows) => (
          <RecentVersions
            versions={recentVersions(rows, prod.current_deployment?.id)}
            onRollback={(d) => acts.rollback(d, prod)}
            busy={acts.busy}
            held={Boolean(prod.active_deployment)}
            canAct={role !== 'viewer'}
          />
        )}
      </Load>
    </>
  );
}

/** Why the test copy cannot be promoted right now; '' when it can. */
function whyNot(dev, prod) {
  if (!dev?.current_deployment) return 'The test copy has no live version to promote yet.';
  if (!prod) return 'There is no production environment yet.';
  if (prod.status === 'paused') return 'Production is paused: resume it before promoting.';
  if (prod.active_deployment) return 'A version is being published right now.';
  const at = prod.current_deployment;
  if (at?.image_digest && at.image_digest === dev.current_deployment.image_digest)
    return "The live site already runs the test copy's version: there is nothing to promote.";
  return '';
}

function Waiting({ app, environments, onChange }) {
  const { go, role } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const key = useRef(null); // the same key while one press is retried, so nothing is published twice
  const pending = useLoad(async () => itemOf(await api.get(`${app.hub}/hosting/pending-promote`)), [app.id, environments]);
  const dev = environments.find((e) => e.env === 'dev');
  const prod = environments.find((e) => e.env === 'prod');
  const stop = whyNot(dev, prod);
  const promote = async () => {
    if (!(await confirm(CONFIRM.promote(dev, prod)))) return;
    key.current ||= crypto.randomUUID();
    const send = (more) => api.post(`${app.hub}/hosting/promote`, { request_key: key.current, ...more });
    let out = await run(async () => {
      try {
        return await send();
      } catch (err) {
        if (err.code === 'PROMOTION_GATE_CONFIRM') return { ask: err.message };
        throw err;
      }
    });
    if (out?.ask) {
      if (!(await confirm({ title: 'Confirm this promotion', body: out.ask, yes: 'Yes, promote it' }))) return;
      out = await run(() => send({ confirm: true }));
    }
    if (!out) return;
    key.current = null;
    onChange(itemOf(out)?.already_up_to_date ? 'The live site already runs this version.' : 'Your changes are going live.');
  };
  return (
    <Panel
      title="Ready to publish"
      hint="Every finished task goes live on the test copy (Development) first. Promote puts exactly what you tested on Production, and you can go back to any earlier version in one click."
      actions={
        role !== 'viewer' && (
          <Btn icon="rocket" kind="btn-primary" busy={busy || Boolean(stop)} title={stop || undefined} onClick={promote}>
            Promote to live
          </Btn>
        )
      }
    >
      {asking}
      <Load state={pending}>
        {(p) => (
          <div className="ok-stack">
            <p className="ho-sentence">{p.line}</p>
            {stop && p.count > 0 && <Note>{stop}</Note>}
            {p.last_promote?.status === 'failed' && <Note tone="bad">The last promotion did not go through. {p.last_promote.error}</Note>}
            {p.checks?.line && <Note>{p.checks.line}</Note>}
            {waiting(p, go).length > 0 && (
              <div className="ho-flat">
                <Rows items={waiting(p, go)} />
              </div>
            )}
          </div>
        )}
      </Load>
    </Panel>
  );
}

/** What is on the test copy only: the finished tasks, then the edits that came without a task. */
const waiting = (p, go) => [
  ...(p.tasks || []).map((t) => ({
    id: `t${t.id}`,
    title: t.title,
    sub: `Task #${t.id}`,
    icon: 'circle-check',
    actions: <Btn onClick={() => go('tasks', { task: t.id })}>Open the task</Btn>,
  })),
  ...(p.count > 0 ? p.edits || [] : []).slice(0, 5).map((e) => ({
    id: e.sha,
    title: versionTitle({ commit_message: e.message }),
    sub: `Edited ${fmt.ago(e.at)}`,
    icon: 'pencil',
  })),
];

function Versions({ app, env, onOpen, onChange, turn }) {
  const { role } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [limit, setLimit] = useState(20);
  const state = useLoad(
    async () => listOf(await api.get(`${app.hub}/hosting/environments/${env.env}/deployments`, { limit })),
    [app.id, env.env, limit, turn],
  );
  useAgain(state.reload, 10_000, (state.data || []).some(isMoving));
  const acts = useDeploymentActs(app, () => onChange());
  const deploy = async () => {
    if (!(await confirm(CONFIRM.deploy(env)))) return;
    if (await run(() => api.post(`${app.hub}/hosting/environments/${env.env}/deploy`))) onChange('The deploy has started.');
  };
  const stop = (fn) => (e) => {
    e.stopPropagation();
    fn();
  };
  return (
    <Panel
      flush
      label={`Versions of ${env.label}`}
      title={
        <span className="row">
          {env.label} <SiteBadge env={env} />
        </span>
      }
      hint={env.public_url && <Out href={env.public_url}>{env.custom_domain || env.hostname}</Out>}
      actions={
        role !== 'viewer' && (
          <Btn icon="play" busy={busy || env.status === 'paused'} onClick={deploy}>
            Deploy the latest code
          </Btn>
        )
      }
    >
      {asking}
      {acts.asking}
      <Load state={state} isEmpty={(rows) => !rows.length} empty={<p className="ok-none muted">Nothing was deployed here yet.</p>}>
        {(rows) => (
          <>
            <Table
              label="Deployments"
              rows={rows}
              onRow={(d) => onOpen(d.id)}
              cols={[
                {
                  key: 'title',
                  label: 'Version',
                  render: (d) => (
                    <span className="ho-cell">
                      <span>{versionName(d)}</span>
                      <span className="muted">
                        #{d.id} <span className="mono">{d.commit_short?.slice(0, 7)}</span>
                        {d.digest_short && <span className="mono"> @{d.digest_short.slice(0, 7)}</span>}
                        {d.promoted_from && ` · from ${env.env === 'prod' ? 'development' : 'production'} #${d.promoted_from}`}
                        {d.rollback_of && ` · back to #${d.rollback_of}`}
                      </span>
                      <RowNote d={d} />
                    </span>
                  ),
                },
                {
                  key: 'status',
                  label: 'State',
                  render: (d) =>
                    isMoving(d) ? (
                      <Steps d={d} small />
                    ) : (
                      <span className="row">
                        <DeployBadge status={d.status} />
                        {d.id === env.current_deployment?.id && <Badge>Current</Badge>}
                      </span>
                    ),
                },
                {
                  key: 'trigger',
                  label: 'Started by',
                  render: (d) => (
                    <span className="ho-cell">
                      <span>{TRIGGERS[d.trigger] || fmt.words(d.trigger)}</span>
                      <span className="muted">{startedBy(d)}</span>
                    </span>
                  ),
                },
                { key: 'when', label: 'When', render: (d) => <span title={fmt.time(d.created_at)}>{fmt.ago(d.created_at)}</span> },
                { key: 'took', label: 'Took', align: 'right', render: (d) => took(d.duration_ms) },
                {
                  key: 'acts',
                  label: '',
                  align: 'right',
                  render: (d) =>
                    role === 'viewer' ? null : d.status === 'queued' ? (
                      <Btn busy={acts.busy} onClick={stop(() => acts.cancel(d))}>
                        Cancel
                      </Btn>
                    ) : canGoBack(d, env) ? (
                      <Btn
                        icon={d.instant_rollback ? 'zap' : 'undo-2'}
                        busy={acts.busy}
                        title={rollbackHint(d)}
                        onClick={stop(() => acts.rollback(d, env))}
                      >
                        Roll back
                      </Btn>
                    ) : null,
                },
              ]}
            />
            {rows.length >= limit && limit < 100 && (
              <div className="ho-pager">
                <Btn onClick={() => setLimit(Math.min(100, limit + 40))}>Show more</Btn>
              </div>
            )}
          </>
        )}
      </Load>
    </Panel>
  );
}

function Deploys({ app }) {
  const { params, toast } = useOrkosi();
  const state = useHosting(app);
  const [which, setWhich] = useEnv();
  const [open, setOpen] = useState(params?.deployment || null);
  const [turn, setTurn] = useState(0);
  const again = (said) => {
    if (typeof said === 'string') toast(said, 'ok');
    state.reload(true);
    setTurn((n) => n + 1);
  };
  return (
    <Page back={open ? { label: 'All deploys', onClick: () => setOpen(null) } : undefined} title={open ? `Deployment #${open}` : undefined}>
      <HostingGate app={app} state={state}>
        {({ environments }) => {
          if (open) return <Deployment key={open} app={app} id={open} environments={environments} onChange={again} />;
          const env = environments.find((e) => e.env === which) || environments[0];
          return (
            <>
              <Waiting app={app} environments={environments} onChange={again} />
              <Recent app={app} environments={environments} onChange={again} turn={turn} />
              <EnvTabs value={env.env} onChange={setWhich} />
              <Versions key={env.env} app={app} env={env} onOpen={setOpen} onChange={again} turn={turn} />
              <Gates app={app} />
              <DeployHooks app={app} />
            </>
          );
        }}
      </HostingGate>
    </Page>
  );
}

export default function DeploysScreen() {
  return <WithApp>{(app) => <Deploys key={app.id} app={app} />}</WithApp>;
}
