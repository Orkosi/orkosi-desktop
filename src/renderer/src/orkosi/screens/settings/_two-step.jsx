/**
 * _two-step.jsx — two-step verification: on or off and since when, turning it on (the picture to scan, the same key
 * in letters, the backup codes, the first code) and turning it off with a code.
 * Routes: GET /auth/2fa/status, POST /auth/2fa/setup, POST /auth/2fa/verify, POST /auth/2fa/disable.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Copy, Field, Load, Modal, Panel, fmt, useAct, useLoad } from '../../kit.jsx';
import { Setting, plural } from './_parts.jsx';

const clean = (code) => code.replace(/\s+/g, '');

function lineOf(s) {
  if (!s.totp_enabled)
    return 'Signing in asks for a 6-digit code from an app on your phone after your password, so a stolen password alone opens nothing.';
  const left = s.backup_codes_left;
  return [
    fmt.date(s.enabled_at) && `On since ${fmt.date(s.enabled_at)}.`,
    'Signing in asks for a code from your authenticator app.',
    left === 0
      ? 'No backup codes left: turn it off and on again to get new ones.'
      : Number.isInteger(left)
        ? `${plural(left, 'backup code')} left.`
        : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export function TwoStep() {
  const state = useLoad(() => api.get('/auth/2fa/status'), []);
  const [open, setOpen] = useState(null); // 'on' | 'off'
  const done = () => {
    setOpen(null);
    state.reload(true);
  };
  return (
    <Panel title="Two-step verification">
      <Load state={state}>
        {(body) => {
          const s = itemOf(body) || {};
          return (
            <Setting label="Authenticator app" hint={lineOf(s)}>
              <Badge tone={s.totp_enabled ? 'ok' : 'muted'}>{s.totp_enabled ? 'On' : 'Off'}</Badge>
              <button
                type="button"
                className={`btn btn-sm ${s.totp_enabled ? '' : 'btn-primary'}`}
                onClick={() => setOpen(s.totp_enabled ? 'off' : 'on')}
              >
                {s.totp_enabled ? 'Turn off' : 'Turn on'}
              </button>
            </Setting>
          );
        }}
      </Load>
      {open === 'on' && <TurnOn onClose={() => setOpen(null)} onDone={done} />}
      {open === 'off' && <TurnOff onClose={() => setOpen(null)} onDone={done} />}
    </Panel>
  );
}

function TurnOn({ onClose, onDone }) {
  const { run, busy } = useAct();
  const [code, setCode] = useState('');
  const [saved, setSaved] = useState(false);
  const state = useLoad(() => api.post('/auth/2fa/setup', {}), []); // a new key each time the window opens
  const confirm = async () => {
    if (await run(() => api.post('/auth/2fa/verify', { code: clean(code) }), 'Two-step verification is on.')) onDone();
    else setCode('');
  };
  return (
    <Modal
      title="Turn on two-step verification"
      hint="Scan the code with an authenticator app, save the backup codes, then enter the 6-digit code the app shows."
      onClose={onClose}
      onSubmit={confirm}
      yes="Turn on"
      busy={busy}
      disabled={!saved || !/^\d{6}$/.test(clean(code))}
    >
      <Load state={state}>
        {(body) => {
          const s = itemOf(body) || {};
          const codes = s.backup_codes || [];
          return (
            <div className="ok-stack">
              {String(s.qr_code || '').startsWith('data:image/') && (
                <img className="signin-qr" src={s.qr_code} alt="Code to scan" width={168} height={168} />
              )}
              <Field label="Or type this key in the app">
                <span className="st-secret">
                  <code>{s.secret}</code>
                  <Copy text={s.secret} label="Copy key" />
                </span>
              </Field>
              {codes.length > 0 && (
                <>
                  <div className="row between">
                    <span>Backup codes: each signs you in once without your phone.</span>
                    <Copy text={codes.join('\n')} label="Copy codes" />
                  </div>
                  <div className="st-codes">
                    {codes.map((c) => (
                      <span key={c}>{c}</span>
                    ))}
                  </div>
                </>
              )}
              <label className="st-check">
                <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
                <span>I saved the backup codes. They are not shown again.</span>
              </label>
              <Field label="Verification code" hint="The 6-digit code shown in your authenticator app.">
                <input
                  className="input"
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={9}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </Field>
            </div>
          );
        }}
      </Load>
    </Modal>
  );
}

function TurnOff({ onClose, onDone }) {
  const { run, busy } = useAct();
  const [code, setCode] = useState('');
  const good = /^\d{6}$/.test(clean(code)) || /^[0-9a-f]{8}$/i.test(clean(code));
  const off = async () => {
    if (await run(() => api.post('/auth/2fa/disable', { code: clean(code) }), 'Two-step verification is off.')) onDone();
    else setCode('');
  };
  return (
    <Modal
      title="Turn off two-step verification?"
      hint="Signing in will ask for your password only, and your backup codes stop working. Enter a code to confirm it is you."
      onClose={onClose}
      onSubmit={off}
      yes="Turn off"
      danger
      busy={busy}
      disabled={!good}
    >
      <Field label="Code" hint="The 6-digit code from your authenticator app, or one of your backup codes.">
        <input
          className="input"
          name="code"
          autoComplete="one-time-code"
          maxLength={9}
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      </Field>
    </Modal>
  );
}
