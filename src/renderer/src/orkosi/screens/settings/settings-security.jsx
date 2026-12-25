/**
 * Settings › Security: changing the password, two-step verification, and the devices signed in to the account.
 * A password goes with its request and is wiped from the screen at once. Changing it ends every session of the
 * account, so the app goes back to its sign-in, which asks for the new one.
 * Routes: POST /auth/change-password, GET /account/sessions, DELETE /account/sessions/:id; the second step's own
 * routes are named in _two-step.jsx.
 */
import { useState } from 'react';
import { api, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Field, Load, Page, Panel, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { whereWords } from './r2-acct-settings.js';
import { Password, Setting, leaveSession, plural } from './_parts.jsx';
import { PairComputer } from './_pair.jsx';
import { TwoStep } from './_two-step.jsx';

export default function Security() {
  return (
    <Page narrow>
      <NewPassword />
      <TwoStep />
      <PairComputer />
      <Devices />
    </Page>
  );
}

/** What a new password still lacks, or nothing (the server's own rule, said before it is sent). */
function lacks(password) {
  if (password.length < 12) return 'At least 12 characters.';
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password)) return 'A small and a capital letter.';
  if (!/\d/.test(password)) return 'A number.';
  return /[^A-Za-z0-9]/.test(password) ? '' : 'A symbol, like ! or ?.';
}

function NewPassword() {
  const { toast } = useOrkosi();
  const [confirm, asking] = useConfirm();
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [wrong, setWrong] = useState(''); // the server's word about the current password, at its field
  const missing = next ? lacks(next) : '';
  const change = async () => {
    const yes = await confirm({
      title: 'Change your password?',
      body: 'Every device signed in to your account is signed out, this app too: you sign in again with the new password.',
      yes: 'Change password',
    });
    if (!yes) return;
    const body = { current_password: now, new_password: next };
    setNow('');
    setWrong('');
    setBusy(true);
    try {
      await api.post('/auth/change-password', body);
      setNext('');
      setAgain('');
      toast('Your password is changed. Sign in with the new one.', 'ok');
      await leaveSession();
    } catch (err) {
      if (err.code === 'CURRENT_PASSWORD_INCORRECT') setWrong(err.message);
      else {
        setNext('');
        setAgain('');
        toast(err.message);
      }
    }
    setBusy(false);
  };
  return (
    <Panel title="Password" hint="Changing it signs you out everywhere, here too.">
      {asking}
      <form
        className="ok-form"
        onSubmit={(e) => {
          e.preventDefault();
          change();
        }}
      >
        <Field label="Current password" error={wrong}>
          <Password name="current" label="Current password" value={now} onChange={setNow} />
        </Field>
        <div className="ok-form-row">
          <Field
            label="New password"
            hint="12 characters or more, with a small and a capital letter, a number and a symbol."
            error={missing && `Still needed: ${missing}`}
          >
            <Password name="new" label="New password" fresh value={next} onChange={setNext} />
          </Field>
          <Field label="New password again" error={again && again !== next ? 'The two are not the same.' : ''}>
            <Password name="again" label="New password again" fresh value={again} onChange={setAgain} />
          </Field>
        </div>
        <div className="row end">
          <button type="submit" className="btn btn-primary" disabled={busy || !now || !next || Boolean(missing) || next !== again}>
            Change password
          </button>
        </div>
      </form>
    </Panel>
  );
}

const place = (code) => {
  try {
    return code ? new Intl.DisplayNames(undefined, { type: 'region' }).of(code) : '';
  } catch {
    return '';
  }
};

function Devices() {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const state = useLoad(() => api.get('/account/sessions'), []);
  const signOut = async (row) => {
    const yes = await confirm({
      title: `Sign out ${row.device || 'this device'}?`,
      body: 'Whoever uses it has to sign in again.',
      yes: 'Sign out',
      danger: true,
    });
    if (yes && (await run(() => api.del(`/account/sessions/${seg(row.id)}`), `${row.device || 'That device'} was signed out.`)))
      state.reload(true);
  };
  // (there is no "all but this one" to ask for: each device is ended on its own)
  const signOutOthers = async (others) => {
    const yes = await confirm({
      title: 'Sign out all other devices?',
      body: `${plural(others.length, 'device')} will have to sign in again. This app stays signed in.`,
      yes: 'Sign out the others',
      danger: true,
    });
    if (!yes) return;
    const done = await run(() => Promise.allSettled(others.map((r) => api.del(`/account/sessions/${seg(r.id)}`))));
    const failed = done.filter((d) => d.status === 'rejected');
    if (failed.length) toast(`${plural(failed.length, 'device')} could not be signed out: ${failed[0].reason.message}`);
    else toast(`${plural(others.length, 'device was', 'devices were')} signed out.`, 'ok');
    state.reload(true);
  };
  const rows = listOf(state.data);
  const others = rows.filter((r) => !r.current);
  return (
    <Panel
      title="Signed-in devices"
      hint="Where your account is signed in. End one you do not know, then change your password."
      actions={
        others.length > 0 && (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => signOutOthers(others)}>
            Sign out all other devices
          </button>
        )
      }
    >
      {asking}
      <Load state={state}>
        {() =>
          rows.length ? (
            rows.map((r) => (
              <Setting
                key={r.id}
                label={r.current ? `${r.device || 'Unknown device'} (this app)` : r.device || 'Unknown device'}
                hint={[
                  whereWords(r, place),
                  r.ip && `address ${r.ip}`,
                  `active ${fmt.ago(r.last_active_at)}`,
                  `signed in ${fmt.date(r.signed_in_at || r.created_at)}`,
                ]
                  .filter(Boolean)
                  .join(', ')}
              >
                {r.impersonated && <Badge tone="warn">Orkosi support</Badge>}
                {r.current ? (
                  <Badge tone="info">This device</Badge>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    aria-label={`Sign out ${r.device || 'device'}`}
                    onClick={() => signOut(r)}
                  >
                    Sign out
                  </button>
                )}
              </Setting>
            ))
          ) : (
            <p className="muted">No device is listed.</p>
          )
        }
      </Load>
    </Panel>
  );
}
