/**
 * _environment.jsx — one environment of the product (Production or Development): pausing it, its deploys, and one
 * deploy with its log, going back to it, or stopping it while it runs.
 *
 *   POST /api/customer-apps/:app/hosting/environments/:env/pause|resume
 *   GET  /api/customer-apps/:app/hosting/environments/:env/deployments?limit=…
 *   GET  /api/customer-apps/:app/hosting/deployments/:id                       with `build_log`
 *   POST /api/customer-apps/:app/hosting/environments/:env/deployments/:id/rollback
 *   POST /api/customer-apps/:app/hosting/deployments/:id/cancel
 */
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Copy, Facts, Icon, Load, Page, Panel, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { DeployBadge, appPath, commitTitle, isMoving, lasted, triggerWords } from './_parts.jsx';

export function PauseButton({ app, env, label, onDone }) {
  const { role } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  if (role === 'viewer' || !['running', 'paused'].includes(env.status)) return null;
  const paused = env.status === 'paused';
  const path = `${appPath(app)}/hosting/environments/${seg(env.env)}/${paused ? 'resume' : 'pause'}`;
  const press = async () => {
    const yes =
      paused ||
      (await confirm({
        title: `Pause ${label}?`,
        body: 'Its address stops answering until you resume it. Nothing is deleted.',
        yes: 'Pause',
        danger: true,
      }));
    if (yes && (await run(() => api.post(path), paused ? `${label} is starting again.` : `${label} is paused.`))) onDone();
  };
  return (
    <>
      {asking}
      <button type="button" className="btn btn-sm" disabled={busy} onClick={press}>
        <Icon name={paused ? 'play' : 'pause'} /> {paused ? 'Resume' : 'Pause'}
      </button>
    </>
  );
}

/** The deploys of one environment, newest first. */
export function Deploys({ app, env, onOpen }) {
  const list = useLoad(() => api.get(`${appPath(app)}/hosting/environments/${seg(env)}/deployments`, { limit: 15 }), [app.id, env], {
    every: 15000,
  });
  return (
    <Load state={list}>
      {(body) => (
        <Table
          label="Deploys"
          rows={listOf(body, 'deployments')}
          empty="Nothing was deployed here yet."
          onRow={onOpen}
          cols={[
            { key: 'what', label: 'Change', render: commitTitle },
            { key: 'status', label: 'State', render: (d) => <DeployBadge status={d.status} /> },
            { key: 'trigger', label: 'Started by', render: (d) => d.started_by_name || triggerWords(d.trigger) },
            { key: 'version', label: 'Version', mono: true, render: (d) => (d.commit_short || d.commit_sha || '').slice(0, 7) },
            {
              key: 'took',
              label: 'Took',
              align: 'right',
              render: (d) => (isMoving(d.status) ? 'Under way' : lasted(d.duration_ms) || '—'),
            },
            { key: 'when', label: 'When', align: 'right', render: (d) => fmt.ago(d.started_at || d.created_at) },
          ]}
        />
      )}
    </Load>
  );
}

export function DeployDetail({ app, env, label, id, onBack }) {
  const { role, go } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const deploy = useLoad(() => api.get(`${appPath(app)}/hosting/deployments/${seg(id)}`).then(itemOf), [app.id, id], { every: 5000 });
  const d = deploy.data;

  const goBackTo = async () => {
    const yes = await confirm({
      title: `Go back to this version on ${label}?`,
      body: `${label} is deployed again with "${commitTitle(d)}". What was deployed after it stops being live there; no code is deleted.`,
      yes: 'Go back to it',
      danger: true,
    });
    if (
      yes &&
      (await run(
        () => api.post(`${appPath(app)}/hosting/environments/${seg(env)}/deployments/${seg(id)}/rollback`),
        'Going back to this version.',
      ))
    )
      onBack();
  };
  const stop = async () => {
    const yes = await confirm({ title: 'Stop this deploy?', body: 'What is live now stays live.', yes: 'Stop it', danger: true });
    if (yes && (await run(() => api.post(`${appPath(app)}/hosting/deployments/${seg(id)}/cancel`), 'The deploy is stopping.')))
      deploy.reload();
  };

  return (
    <Page
      title={d ? commitTitle(d) : 'Deploy'}
      hint={`A deploy to ${label}`}
      back={{ label: 'Environments', onClick: onBack }}
      actions={
        d &&
        role !== 'viewer' && (
          <>
            {isMoving(d.status) && (
              <button type="button" className="btn" disabled={busy} onClick={stop}>
                <Icon name="circle-stop" /> Stop it
              </button>
            )}
            {d.redeployable && !isMoving(d.status) && (
              <button type="button" className="btn" disabled={busy} onClick={goBackTo}>
                <Icon name="history" /> Go back to this version
              </button>
            )}
          </>
        )
      }
    >
      {asking}
      <Load state={deploy}>
        {(data) => (
          <>
            {data.error && <p className="pd-note is-warn">{data.error}</p>}
            <Panel title="What happened">
              <Facts
                items={[
                  ['State', <DeployBadge key="s" status={data.status} />],
                  ['Started by', data.started_by_name || triggerWords(data.trigger)],
                  ['Started', fmt.time(data.started_at || data.created_at)],
                  ['Finished', fmt.time(data.finished_at)],
                  ['Took', lasted(data.duration_ms)],
                  ['Branch', data.branch && <span className="mono">{data.branch}</span>],
                  ['Version', data.commit_short && <span className="mono">{data.commit_short.slice(0, 7)}</span>],
                  [
                    'Task',
                    data.task_id && (
                      <button type="button" className="ok-out" onClick={() => go('tasks', { task: Number(data.task_id) })}>
                        {data.task_title || `Task #${data.task_id}`}
                      </button>
                    ),
                  ],
                ]}
              />
            </Panel>
            <Panel title="Deploy log" actions={data.build_log ? <Copy text={data.build_log} label="Copy log" /> : null}>
              {data.build_log ? <pre className="pd-log">{data.build_log}</pre> : <p className="muted">This deploy has no log.</p>}
            </Panel>
          </>
        )}
      </Load>
    </Page>
  );
}
