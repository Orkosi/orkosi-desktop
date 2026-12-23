/**
 * _secret.jsx — the secret that proves a result came from Orkosi. It is read only when the person asks to see it and
 * is gone from the screen when hidden; a new one replaces the old one at once.
 *
 *   GET  /api/white-label/signing-secret
 *   POST /api/white-label/signing-secret/rotate
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { Copy, Icon, Panel, useAct, useConfirm } from '../../kit.jsx';

export function Secret() {
  const [secret, setSecret] = useState(null);
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const show = async () => {
    const out = await run(() => api.get('/white-label/signing-secret'));
    if (out) setSecret(out.signing_secret);
  };
  const rotate = async () => {
    const yes = await confirm({
      title: 'Make a new signing secret',
      body: 'The old secret stops working at once. Until your server has the new one, it cannot check the results people come back with.',
      yes: 'Make a new secret',
      danger: true,
    });
    if (!yes) return;
    const out = await run(() => api.post('/white-label/signing-secret/rotate'), 'The old secret no longer works.');
    if (out) setSecret(out.signing_secret);
  };
  return (
    <Panel
      title="Signing secret"
      hint="When a person goes back to your site, the address carries the result (link id, your reference, the state and the account id) with a signature. Your server checks that signature with this secret before it trusts the result. Keep it on your server, never in a page or an app."
    >
      <div className="wl-stack">
        {secret && <code className="wl-address">{secret}</code>}
        <div className="row wl-wrap">
          {secret ? (
            <>
              <Copy text={secret} />
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSecret(null)}>
                Hide
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={show}>
              <Icon name="eye" /> Show the secret
            </button>
          )}
          <button type="button" className="btn btn-sm" disabled={busy} onClick={rotate}>
            <Icon name="rotate-ccw" /> Make a new secret
          </button>
        </div>
      </div>
      {asking}
    </Panel>
  );
}
