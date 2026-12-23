/**
 * _saved-keys.jsx — the keys the person gave Orkosi for this product, and giving a new value or deleting one.
 * Replacing opens the same secure box an agent's request uses; the value goes there once and is never read back.
 *
 *   GET    /api/customer-apps/:appId/hosting/saved-keys
 *   POST   /api/customer-apps/:appId/hosting/saved-keys/:key/replace   { card } the box
 *   POST   /api/secret-requests/:id/save                               { value }
 *   POST   /api/secret-requests/:id/cancel
 *   DELETE /api/customer-apps/:appId/hosting/saved-keys/:key
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { Field, Load, Modal, Panel, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Btn, useCanManage } from './_parts.jsx';

const WHO = { server: 'The server of your site. Visitors never see it.', public: 'The server of your site. No page reads it yet.' };
const WHERE = { both: 'Development and Production', dev: 'Development only', prod: 'Production only' };

export function SavedKeys({ app }) {
  const can = useCanManage();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [box, setBox] = useState(null); // { id, key }
  const [value, setValue] = useState('');
  const state = useLoad(() => api.get(`${app.hub}/hosting/saved-keys`), [app.id]);
  const replace = async (row) => {
    const out = itemOf(await run(() => api.post(`${app.hub}/hosting/saved-keys/${seg(row.key)}/replace`)));
    if (out?.card) {
      setValue('');
      setBox({ id: out.card.id, key: row.key });
    }
  };
  const save = async () => {
    if (
      await run(
        () => api.post(`/secret-requests/${seg(box.id)}/save`, { value }),
        `${box.key} is replaced. Your site restarts with the new value.`,
      )
    ) {
      setValue('');
      setBox(null);
      state.reload(true);
    }
  };
  // (a box closed without a value is closed at Orkosi too, so it does not wait in the chat)
  const close = () => {
    const { id } = box;
    setBox(null);
    setValue('');
    run(() => api.post(`/secret-requests/${seg(id)}/cancel`));
  };
  const remove = async (row) => {
    if (
      !(await confirm({
        title: `Delete the key ${row.key}?`,
        body: `It is removed from ${WHERE[row.scope] || 'your site'} and your site restarts without it. The parts of your product that use it stop working until you save a new one.`,
        yes: 'Delete the key',
        danger: true,
      }))
    )
      return;
    if (await run(() => api.del(`${app.hub}/hosting/saved-keys/${seg(row.key)}`), `${row.key} is deleted.`)) state.reload(true);
  };
  return (
    <Panel title="Saved keys" hint="Keys of other services you gave Orkosi for this product. Their values are never shown." flush>
      {asking}
      {box && (
        <Modal
          title={`A new value for ${box.key}`}
          hint="It is encrypted when it arrives, replaces the old one, and is not shown again. Your site restarts with it."
          onClose={close}
          onSubmit={save}
          yes="Save securely"
          busy={busy}
          disabled={!value.trim()}
        >
          <Field label="New value">
            <input
              className="input mono"
              type="password"
              autoComplete="off"
              value={value}
              autoFocus
              onChange={(e) => setValue(e.target.value)}
            />
          </Field>
        </Modal>
      )}
      <Load state={state}>
        {(body) => (
          <Table
            label="Saved keys"
            rows={listOf(body)}
            keyOf={(k) => k.key}
            empty="No key was saved for this product yet. Orkosi asks for one when a task needs it."
            cols={[
              {
                key: 'key',
                label: 'Key',
                render: (k) => (
                  <span className="ho-cell">
                    <span className="mono">{k.key}</span>
                    <span className="muted">{WHO[k.kind]}</span>
                  </span>
                ),
              },
              { key: 'scope', label: 'Used in', render: (k) => WHERE[k.scope] || '' },
              { key: 'saved', label: 'Saved', render: (k) => fmt.ago(k.saved_at) },
              {
                key: 'acts',
                label: '',
                align: 'right',
                render: (k) =>
                  can && (
                    <span className="ho-acts">
                      <Btn busy={busy} onClick={() => replace(k)}>
                        Replace
                      </Btn>
                      <Btn icon="trash-2" kind="btn-ghost" busy={busy} aria-label={`Delete the key ${k.key}`} onClick={() => remove(k)} />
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
