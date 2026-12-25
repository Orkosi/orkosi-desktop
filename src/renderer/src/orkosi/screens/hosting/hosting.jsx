/**
 * hosting.jsx — the test copy and the live site of the product: what runs on each, its size, who may open it, the
 * copies kept close to visitors and how much it is used.
 *
 *   GET  /api/customer-apps/:appId/hosting                              the two environments
 *   POST …/hosting/environments/:env/pause · /resume                    take one offline, bring it back
 *   POST …/hosting/environments/dev/reset-from-prod                     the test copy starts again from the live site
 * and the parts of _hosting-size, _hosting-access, _hosting-cache and _hosting-usage.
 */
import { api } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Columns, Facts, Out, Page, Panel, fmt, useAct, useConfirm } from '../../kit.jsx';
import { Btn, EnvTabs, HostingGate, Note, SiteBadge, WithApp, useCanManage, useEnv, useHosting } from './_parts.jsx';
import { CONFIRM, envWord, versionName } from './_words.js';
import { limitOf } from '../../plan-limits.js';
import { usePlanLimits } from '../../use-plan-limits.js';
import { Size } from './_hosting-size.jsx';
import { Access } from './_hosting-access.jsx';
import { CachedCopies } from './_hosting-cache.jsx';
import { Usage } from './_hosting-usage.jsx';

function Environment({ app, env, onChange }) {
  const { go, openWall } = useOrkosi();
  const can = useCanManage();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const paused = env.status === 'paused';
  // (the live site paused at the month's requests of the plan: the wall of that limit, from the limits answer)
  const requests = limitOf(usePlanLimits().answer, 'hosting_requests');
  const atCap = paused && env.env !== 'dev' && Boolean(requests?.reached && requests.refusal?.message);
  const act = async (verb, question, done) => {
    if (!(await confirm(question))) return;
    if (await run(() => api.post(`${app.hub}/hosting/environments/${env.env}/${verb}`), done)) onChange();
  };
  const now = env.current_deployment;
  return (
    <Panel
      title={env.label || envWord(env.env)}
      hint={env.env === 'dev' ? 'The test copy: finished changes come here first.' : 'The live site your visitors open.'}
      actions={<SiteBadge env={env} />}
    >
      {asking}
      <div className="ok-stack">
        {paused && (
          <Note tone="warn">
            {env.paused_reason || (atCap ? requests.refusal.message : 'This environment is paused: its address does not answer.')}
            {atCap && (
              <>
                {' '}
                <button type="button" className="btn btn-sm" onClick={() => openWall?.(requests)} data-testid="hosting-cap-wall">
                  What to do
                </button>
              </>
            )}
          </Note>
        )}
        {env.hostname_error && <Note tone="bad">{env.hostname_error}</Note>}
        <Facts
          items={[
            [
              'Address',
              env.public_url || env.url ? <Out href={env.public_url || env.url}>{env.custom_domain || env.hostname}</Out> : env.hostname,
            ],
            ['Running now', now ? versionName(now) : 'Nothing published yet'],
            ['Since', now ? fmt.time(now.finished_at || now.created_at) : ''],
            ['Built from', env.branch ? `the ${env.branch} branch` : ''],
            [
              'Copies of the site',
              env.max_instances > env.min_instances ? `${env.min_instances} to ${env.max_instances}` : env.min_instances,
            ],
          ]}
        />
        {can && (
          <div className="ho-bar">
            {paused ? (
              <Btn
                icon="play"
                kind="btn-primary"
                busy={busy}
                onClick={() => act('resume', CONFIRM.resume(env), 'It is coming back online.')}
              >
                Resume
              </Btn>
            ) : (
              <Btn icon="pause" busy={busy || env.status !== 'running'} onClick={() => act('pause', CONFIRM.pause(env), 'Paused.')}>
                Pause
              </Btn>
            )}
            {env.env === 'dev' && (
              <Btn
                icon="refresh-cw"
                busy={busy}
                onClick={() => act('reset-from-prod', CONFIRM.reset(env), 'Development is being reset from Production.')}
              >
                Reset from Production
              </Btn>
            )}
            <Btn icon="rocket" onClick={() => go('deploys', { env: env.env })}>
              Deploys
            </Btn>
            <Btn icon="file-text" onClick={() => go('logs', { env: env.env })}>
              Logs
            </Btn>
          </div>
        )}
      </div>
    </Panel>
  );
}

function Hosting({ app }) {
  const state = useHosting(app);
  const [which, setWhich] = useEnv();
  const again = () => state.reload(true);
  const plan = state.data?.entitlement?.tier;
  return (
    <Page actions={plan?.name || plan?.slug ? <Badge>{plan.name || fmt.words(plan.slug)} plan</Badge> : null}>
      <HostingGate app={app} state={state}>
        {({ environments, not_by_itself: held }) => {
          const env = environments.find((e) => e.env === which) || environments[0];
          return (
            <>
              {held?.line && <Note tone="warn">{held.line}</Note>}
              <Columns>
                {[...environments]
                  .sort((a) => (a.env === 'prod' ? -1 : 1))
                  .map((e) => (
                    <Environment key={e.id} app={app} env={e} onChange={again} />
                  ))}
              </Columns>
              <EnvTabs value={env.env} onChange={setWhich} />
              <div className="ok-stack" key={env.env}>
                <Usage app={app} env={env.env} />
                <Size env={env} />
                <Access app={app} env={env.env} />
                <CachedCopies app={app} env={env.env} />
              </div>
            </>
          );
        }}
      </HostingGate>
    </Page>
  );
}

export default function HostingScreen() {
  return <WithApp>{(app) => <Hosting key={app.id} app={app} />}</WithApp>;
}
