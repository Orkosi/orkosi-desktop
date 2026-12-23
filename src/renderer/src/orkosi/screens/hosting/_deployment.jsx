/**
 * _deployment.jsx — one version of the site on its way (or there already): what it is, how it went, the log of its
 * build, and going back to it or cancelling it.
 *
 *   GET  /api/customer-apps/:appId/hosting/deployments/:id          { …deployment, build_log }
 *   GET  /api/customer-apps/:appId/hosting/deployments/:id/events   { events } what the build writes while it runs
 *   POST /api/customer-apps/:appId/hosting/deployments/:id/cancel
 *   POST /api/customer-apps/:appId/hosting/environments/:env/deployments/:id/rollback
 */
import { useMemo } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Facts, Load, Panel, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Btn, LogBox, Note, useAgain } from './_parts.jsx';
import { CONFIRM, DEPLOY_STATES, TRIGGERS, isMoving, readLine, startedBy, took, versionName } from './_words.js';
import { errorLine, queueWaitWords, rollbackHint } from './r2-host-deploy.js';
import { Steps } from './r2-host-deploy.jsx';

export function DeployBadge({ status }) {
  const [word, tone] = DEPLOY_STATES[status] || [fmt.words(status), 'muted'];
  return <Badge tone={tone}>{word}</Badge>;
}

/** Rolling back and cancelling, asked first; `onDone` after the server took it. */
export function useDeploymentActs(app, onDone) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  return {
    busy,
    asking,
    async rollback(d, env) {
      if (!(await confirm(CONFIRM.rollback(d, env)))) return;
      if (await run(() => api.post(`${app.hub}/hosting/environments/${env.env}/deployments/${seg(d.id)}/rollback`), 'Rolling back.'))
        onDone();
    },
    async cancel(d) {
      if (!(await confirm(CONFIRM.cancel(d)))) return;
      if (await run(() => api.post(`${app.hub}/hosting/deployments/${seg(d.id)}/cancel`), 'The deployment is cancelled.')) onDone();
    },
  };
}

/** May this version be put back: it was built, its build is kept, and it is not the one running. */
export const canGoBack = (d, env) =>
  Boolean(d.redeployable && d.image_digest && !isMoving(d) && d.status !== 'failed' && env?.current_deployment?.id !== d.id);

function BuildLog({ app, id, kept, moving }) {
  const live = useLoad(async () => itemOf(await api.get(`${app.hub}/hosting/deployments/${seg(id)}/events`)), [id], {
    skip: Boolean(kept) && !moving,
  });
  useAgain(live.reload, 5000, moving);
  const lines = useMemo(() => {
    const events = live.data?.events?.length
      ? live.data.events
      : String(kept || '')
          .split('\n')
          .filter(Boolean)
          .map((message) => ({ message }));
    return events.slice(-3000).map(readLine);
  }, [live.data, kept]);
  return (
    <LogBox
      tall
      lines={lines}
      label="Build log"
      empty={moving ? 'The build has not written anything yet.' : 'No log was kept for this deployment.'}
    />
  );
}

export function Deployment({ app, id, environments, onChange }) {
  const { go } = useOrkosi();
  const state = useLoad(async () => itemOf(await api.get(`${app.hub}/hosting/deployments/${seg(id)}`)), [app.id, id]);
  useAgain(state.reload, 5000, isMoving(state.data));
  const acts = useDeploymentActs(app, () => {
    state.reload(true);
    onChange();
  });
  return (
    <Load state={state}>
      {(d) => {
        const env = environments.find((e) => e.id === d.environment_id);
        return (
          <>
            {acts.asking}
            <Panel
              title={versionName(d)}
              actions={
                <>
                  <DeployBadge status={d.status} />
                  {d.status === 'queued' && (
                    <Btn busy={acts.busy} onClick={() => acts.cancel(d)}>
                      Cancel the deployment
                    </Btn>
                  )}
                  {env && canGoBack(d, env) && (
                    <Btn
                      icon={d.instant_rollback ? 'zap' : 'undo-2'}
                      busy={acts.busy}
                      title={rollbackHint(d)}
                      onClick={() => acts.rollback(d, env)}
                    >
                      Roll back to this
                    </Btn>
                  )}
                </>
              }
            >
              <div className="ok-stack">
                <Steps d={d} />
                {d.status === 'queued' && queueWaitWords(d.queue) && <Note icon="clock">{queueWaitWords(d.queue)}</Note>}
                {d.error && (
                  <Note tone="bad">
                    <p>
                      <strong>{errorLine(d.error)}</strong>
                    </p>
                    {errorLine(d.error) !== String(d.error).trim() && <p className="ho-value muted">{d.error}</p>}
                  </Note>
                )}
                {isMoving(d) && d.status !== 'queued' && (
                  <Note>
                    Only a deployment that is still waiting can be cancelled. One that has already started will finish, and you can roll
                    back afterwards.
                  </Note>
                )}
                <Facts
                  items={[
                    ['Environment', env?.label],
                    ['How it started', TRIGGERS[d.trigger] || fmt.words(d.trigger)],
                    ['By', startedBy(d)],
                    ['Started', fmt.time(d.started_at || d.created_at)],
                    ['Finished', fmt.time(d.finished_at)],
                    ['Took', took(d.duration_ms)],
                    ['Branch', d.branch],
                    ['Commit', d.commit_short && <span className="mono">{d.commit_short}</span>],
                    [
                      'Task',
                      d.task_id && (
                        <button type="button" className="ok-out" onClick={() => go('tasks', { task: d.task_id })}>
                          #{d.task_id}
                        </button>
                      ),
                    ],
                  ]}
                />
              </div>
            </Panel>
            <Panel title="Build log" hint="What was written while this version was built and put online.">
              <BuildLog app={app} id={id} kept={d.build_log} moving={isMoving(d)} />
            </Panel>
          </>
        );
      }}
    </Load>
  );
}
