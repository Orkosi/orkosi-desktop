/**
 * _hosting-cache.jsx — the copies of the site's files kept close to visitors, and throwing them away.
 *
 *   GET  /api/customer-apps/:appId/hosting/edge-cache?env=
 *   POST /api/customer-apps/:appId/hosting/edge-cache/clear   { env }
 */
import { api, itemOf } from '../../api.js';
import { Facts, Load, Panel, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Btn } from './_parts.jsx';
import { envWord } from './_words.js';

const WHY_NOT = {
  switched_off: 'Clearing the copies is switched off at the moment.',
  no_edge_hostname: 'No address of this environment keeps copies.',
};

export function CachedCopies({ app, env }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const state = useLoad(async () => itemOf(await api.get(`${app.hub}/hosting/edge-cache`, { env })), [app.id, env]);
  const clear = async (hosts) => {
    if (
      !(await confirm({
        title: 'Clear the cached copies?',
        body: `Every cached file of ${hosts.join(', ') || envWord(env)} is fetched from your product again on its next request. Visitors are not interrupted; the first load of each file is slower once.`,
        yes: 'Clear the copies',
      }))
    )
      return;
    if (await run(() => api.post(`${app.hub}/hosting/edge-cache/clear`, { env }), 'The cached copies are being cleared.')) state.reload();
  };
  return (
    <Panel
      title="Cached copies"
      hint="Files that do not change are kept close to your visitors, so they load without asking your product again."
    >
      {asking}
      <Load state={state}>
        {(data) => (
          <div className="ok-stack">
            <Facts
              items={[
                ['Kept for', data.cached_hostnames?.length ? data.cached_hostnames.join(', ') : 'No address yet'],
                ['Always asked again', data.kept?.never_kept_path ? `Everything under ${data.kept.never_kept_path.replace('*', '')}` : ''],
                [
                  'After a deploy',
                  data.publish_needs_clear ? 'Clear the copies to show the new version' : 'Visitors get the new version by themselves',
                ],
                ['Last cleared', fmt.ago(data.clear?.last_cleared_at) || 'Never'],
              ]}
            />
            {data.can_manage && (
              <div className="row">
                <Btn icon="refresh-cw" busy={busy || !data.clear?.available} onClick={() => clear(data.cached_hostnames || [])}>
                  Clear the copies
                </Btn>
                <span className="muted">
                  {data.clear?.available
                    ? `${data.clear.remaining} of ${data.clear.per_hour} left this hour`
                    : data.clear?.next_allowed_at
                      ? `Possible again ${fmt.time(data.clear.next_allowed_at)}`
                      : WHY_NOT[data.clear?.reason] || 'The copies cannot be cleared right now.'}
                </span>
              </div>
            )}
          </div>
        )}
      </Load>
    </Panel>
  );
}
