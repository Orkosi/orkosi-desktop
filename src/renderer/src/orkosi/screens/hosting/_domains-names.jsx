/**
 * _domains-names.jsx — the free Orkosi addresses of the product, and picking another name for them.
 *
 *   GET    /api/apps/:appId/domains/names           per environment: { env, primary, slug_address, names }
 *   POST   /api/apps/:appId/domains/names           { name }
 *   DELETE /api/apps/:appId/domains/names/:name
 */
import { useState } from 'react';
import { api, listOf, seg } from '../../api.js';
import { Badge, Field, Load, Modal, Out, Panel, Table, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Btn, useCanManage } from './_parts.jsx';
import { envWord } from './_words.js';

export function Names({ app, onChange }) {
  const can = useCanManage();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [name, setName] = useState(null);
  const state = useLoad(() => api.get(`${app.own}/domains/names`), [app.id]);
  const after = () => {
    state.reload(true);
    onChange();
  };
  const add = async () => {
    if (await run(() => api.post(`${app.own}/domains/names`, { name }), 'The new address works now.')) {
      setName(null);
      after();
    }
  };
  const remove = async (row) => {
    if (
      !(await confirm({
        title: `Remove ${row.hostname}?`,
        body: 'Links to this address stop opening your product, on the live site and on the test copy.',
        yes: 'Remove',
        danger: true,
      }))
    )
      return;
    if (await run(() => api.del(`${app.own}/domains/names/${seg(row.hostname.split('.')[0])}`), 'The address is removed.')) after();
  };
  return (
    <Panel
      title="Orkosi addresses"
      hint="Free, and they always work, with or without a domain of your own."
      flush
      actions={
        can && (
          <Btn icon="plus" onClick={() => setName('')}>
            Pick a name
          </Btn>
        )
      }
    >
      {asking}
      {name !== null && (
        <Modal
          title="Pick a name"
          hint="Your product also answers at this name. The addresses it has now keep working."
          onClose={() => setName(null)}
          onSubmit={add}
          yes="Use this name"
          busy={busy}
          disabled={name.length < 3}
        >
          <Field label="Name" hint={`${name || 'my-name'}.orkosi.app. Small letters, numbers and dashes.`}>
            <input
              className="input"
              autoFocus
              value={name}
              maxLength={63}
              placeholder="my-name"
              onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
            />
          </Field>
        </Modal>
      )}
      <Load state={state}>
        {(body) => {
          const rows = listOf(body).flatMap((e) => [
            { hostname: e.slug_address, env: e.env, main: e.primary === e.slug_address },
            ...e.names
              .filter((n) => n.hostname !== e.slug_address)
              .map((n) => ({ hostname: n.hostname, env: e.env, main: e.primary === n.hostname, own: n.kind === 'owner' })),
          ]);
          return (
            <Table
              label="Orkosi addresses"
              rows={rows}
              keyOf={(r) => r.hostname}
              empty="There is no address yet. The first comes with the first version."
              cols={[
                { key: 'hostname', label: 'Address', render: (r) => <Out href={`https://${r.hostname}`}>{r.hostname}</Out> },
                { key: 'env', label: 'Opens', render: (r) => envWord(r.env) },
                { key: 'main', label: '', render: (r) => r.main && <Badge tone="info">Shown in Orkosi</Badge> },
                {
                  key: 'acts',
                  label: '',
                  align: 'right',
                  render: (r) =>
                    can &&
                    r.own &&
                    r.env === 'prod' && (
                      <Btn icon="trash-2" kind="btn-ghost" busy={busy} aria-label={`Remove ${r.hostname}`} onClick={() => remove(r)} />
                    ),
                },
              ]}
            />
          );
        }}
      </Load>
    </Panel>
  );
}
