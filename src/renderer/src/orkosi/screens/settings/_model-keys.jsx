/**
 * _model-keys.jsx — the keys of the person's own AI provider. A key goes with its request and is wiped from the screen.
 * Routes: POST /settings/models/keys, PATCH and DELETE /settings/models/keys/:provider.
 */
import { useState } from 'react';
import { api, seg } from '../../api.js';
import { Badge, Facts, Field, Panel, fmt, useConfirm } from '../../kit.jsx';
import { keyState } from './_models.js';
import { Note, Password, plural } from './_parts.jsx';

export function Keys({ doc, query, write, busy }) {
  const { providers = [], fee_pct: fee } = doc.keys || {};
  if (!providers.length) return null;
  const hint = `Bring your own key and the provider bills you directly.${fee === null || fee === undefined ? '' : ` Orkosi then charges a ${fee}% fee on what the provider charged you, instead of the usual price.`}`;
  return (
    <Panel title="Your own keys" hint={hint}>
      {providers.map((p) => (
        <Provider key={p.id} provider={p} doc={doc} query={query} write={write} busy={busy} />
      ))}
    </Panel>
  );
}

function Provider({ provider, doc, query, write, busy }) {
  const [confirm, asking] = useConfirm();
  const [typed, setTyped] = useState('');
  const [replacing, setReplacing] = useState(false);
  const { id, name, key } = provider;
  const path = `/settings/models/keys/${seg(id)}`;
  const used = (provider.use_cases || []).map((u) => doc.use_cases.find((x) => x.id === u)?.label).filter(Boolean);
  const save = async () => {
    const body = { provider: id, api_key: typed.trim() };
    setTyped('');
    if (await write(() => api.post('/settings/models/keys', body, query), `Your ${name} key works and is in use.`)) setReplacing(false);
  };
  const remove = async () => {
    const yes = await confirm({
      title: `Remove your ${name} key?`,
      body: `Orkosi deletes the key and every request goes back to Orkosi's models at the usual price. The key itself keeps working at ${name} until you revoke it there.`,
      yes: 'Remove key',
      danger: true,
    });
    if (yes) write(() => api.del(path, query), `Your ${name} key is removed.`);
  };
  const [words, tone] = key ? keyState(key) : [];
  return (
    <section className="ok-stack">
      {asking}
      <div className="row between">
        <div className="st-words">
          <strong>{name}</strong>
          <span className="muted">{provider.summary}</span>
        </div>
        {key && <Badge tone={tone}>{words}</Badge>}
      </div>
      {key && (
        <>
          <Facts
            items={[
              ['Key', key.hint ? `Ends in ${String(key.hint).replace(/^\W+/, '')}` : 'Saved'],
              ['Checked', key.verified_at ? fmt.time(key.verified_at) : 'Not yet'],
              [
                'Used',
                key.usage?.calls
                  ? `${plural(key.usage.calls, 'call')}, ${fmt.money(key.usage.provider_cost_usd * 100)} at ${name}, ${fmt.money(key.usage.fee_usd * 100)} fee`
                  : 'No calls yet',
              ],
            ]}
          />
          {key.last_error && (
            <Note tone={key.status === 'invalid' ? 'bad' : 'warn'} title={`What ${name} answered last`}>
              {key.last_error}
            </Note>
          )}
        </>
      )}
      {(!key || replacing) && (
        <form
          className="ok-form"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <Field
            label={`${name} key`}
            hint={`It looks like ${provider.key_example}. It is checked with ${name} first${used.length ? `, then used for: ${used.join(', ')}` : ''}.`}
          >
            <Password name={`key-${id}`} label={`${name} key`} fresh value={typed} onChange={setTyped} />
          </Field>
          <div className="row end">
            {replacing && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setTyped('');
                  setReplacing(false);
                }}
              >
                Cancel
              </button>
            )}
            <button type="submit" className="btn btn-primary" disabled={busy || !typed.trim()}>
              {key ? 'Check and replace' : 'Check and save'}
            </button>
          </div>
        </form>
      )}
      {key && !replacing && (
        <div className="row">
          {key.status !== 'invalid' && (
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() =>
                write(
                  () => api.patch(path, { paused: key.status !== 'paused' }, query),
                  key.status === 'paused' ? 'Your key is in use again.' : 'Your key is paused.',
                )
              }
            >
              {key.status === 'paused' ? 'Use this key again' : 'Pause this key'}
            </button>
          )}
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setReplacing(true)}>
            Replace key
          </button>
          <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={remove}>
            Remove key
          </button>
        </div>
      )}
    </section>
  );
}
