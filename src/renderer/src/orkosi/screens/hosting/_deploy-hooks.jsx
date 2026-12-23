/**
 * _deploy-hooks.jsx — a secret address per environment that starts a deploy when another service calls it.
 *
 *   GET    /api/customer-apps/:appId/hosting/deploy-hooks
 *   POST   /api/customer-apps/:appId/hosting/deploy-hooks/:env   a new address, answered once in `url`
 *   DELETE /api/customer-apps/:appId/hosting/deploy-hooks/:env
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Copy, Load, Modal, Panel, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Btn } from './_parts.jsx';
import { envWord } from './_words.js';

const DOES = {
  dev: 'Deploys the newest changes to the test copy (Development).',
  prod: 'Rebuilds Production from what is already published. New changes still reach Production through Promote to live.',
};

export function DeployHooks({ app }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [made, setMade] = useState(null);
  const state = useLoad(async () => itemOf(await api.get(`${app.hub}/hosting/deploy-hooks`)), [app.id]);
  const make = async (hook) => {
    if (
      !(await confirm({
        title: hook.active ? 'Make a new address?' : `Make a deploy address for ${envWord(hook.env)}?`,
        body: hook.active
          ? 'The current address stops working at once. Every service that calls it needs the new one.'
          : `${DOES[hook.env]} Anyone who has the address can start it.`,
        yes: 'Make the address',
        danger: hook.active,
      }))
    )
      return;
    const out = await run(() => api.post(`${app.hub}/hosting/deploy-hooks/${hook.env}`));
    if (!out) return;
    setMade({ env: hook.env, url: itemOf(out).url });
    state.reload(true);
  };
  const remove = async (hook) => {
    if (
      !(await confirm({
        title: 'Delete this address?',
        body: 'The address stops working at once. A service that calls it can no longer start a deploy.',
        yes: 'Delete',
        danger: true,
      }))
    )
      return;
    if (await run(() => api.del(`${app.hub}/hosting/deploy-hooks/${hook.env}`), 'The address is deleted.')) state.reload(true);
  };
  return (
    <Panel title="Deploy hooks" hint="An address another service can call to start a deploy." flush>
      {asking}
      {made && (
        <Modal title="Copy the address now" hint="It is shown only this once. Keep it like a password." onClose={() => setMade(null)}>
          <div className="row">
            <code className="mono ho-value">{made.url}</code>
            <Copy text={made.url} />
          </div>
        </Modal>
      )}
      <Load state={state}>
        {(data) => (
          <Table
            label="Deploy hooks"
            rows={data.environments}
            keyOf={(h) => h.env}
            cols={[
              {
                key: 'env',
                label: 'Environment',
                render: (h) => (
                  <span className="ho-cell">
                    <span>{envWord(h.env)}</span>
                    <span className="muted">{DOES[h.env]}</span>
                  </span>
                ),
              },
              {
                key: 'active',
                label: 'Address',
                render: (h) => <Badge tone={h.active ? 'ok' : 'muted'}>{h.active ? 'On' : 'None'}</Badge>,
              },
              {
                key: 'used',
                label: 'Used',
                render: (h) => (h.active ? (h.use_count ? `${fmt.num(h.use_count)} times, last ${fmt.ago(h.last_used_at)}` : 'Never') : ''),
              },
              {
                key: 'acts',
                label: '',
                align: 'right',
                render: (h) =>
                  data.can_manage && (
                    <span className="ho-acts">
                      <Btn busy={busy} onClick={() => make(h)}>
                        {h.active ? 'New address' : 'Make an address'}
                      </Btn>
                      {h.active && (
                        <Btn
                          icon="trash-2"
                          kind="btn-ghost"
                          busy={busy}
                          aria-label={`Delete the ${envWord(h.env)} address`}
                          onClick={() => remove(h)}
                        />
                      )}
                    </span>
                  ),
              },
            ]}
          />
        )}
      </Load>
    </Panel>
  );
}
