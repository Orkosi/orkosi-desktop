/**
 * SignIn.jsx — signing in to Orkosi on a screen of the app: e-mail and password, the code of an authenticator app
 * when the account asks for one, a new account, a forgotten password, or Google / GitHub through the person's own
 * browser (a provider signs nobody in inside an app's window). What is typed here goes to Orkosi only; the app
 * keeps the session, never the password.
 */
import { useEffect, useRef, useState } from 'react';
import { Icon, Mark } from '../icons.jsx';
import { call, desktop } from '../desktop.js';

const PROVIDERS = [
  { id: 'google', label: 'Continue with Google' },
  { id: 'github', label: 'Continue with GitHub', icon: 'github' },
];

/** @param {{ stage: { id: string, label: string }, onSignedIn: (who: any) => void, onWithout: () => void }} props */
export default function SignIn({ stage, onSignedIn, onWithout }) {
  const [view, setView] = useState('sign-in'); // sign-in | code | code-setup | new | forgot | sent | browser
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState(null); // the second step a password asked for
  const [setup, setSetup] = useState(null); // the secret of a second factor being added
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const done = useRef(onSignedIn);
  done.current = onSignedIn;

  // the browser came back from Google / GitHub (the app is told by its own address)
  useEffect(() => {
    const offDone = desktop.on('session:changed', (who) => who?.signedIn && done.current(who));
    const offFail = desktop.on('session:provider-failed', ({ message }) => {
      setBusy(false);
      setView('sign-in');
      setError(message);
    });
    return () => {
      offDone();
      offFail();
    };
  }, []);

  const attempt = async (act) => {
    setBusy(true);
    setError('');
    try {
      const out = await act();
      if (out?.signedIn) done.current(out);
      else if (out?.step === 'mfa') {
        setChallenge(out.mfaToken);
        setCode('');
        setView('code');
      } else if (out?.step === 'mfa_setup') {
        setChallenge(out.mfaToken);
        setCode('');
        setSetup(await call('session:second-factor-setup', { mfaToken: out.mfaToken }));
        setView('code-setup');
      }
      return out;
    } catch (err) {
      setError(err.message);
      // (a challenge that ran out starts again from the password)
      if (String(err.code || '').startsWith('MFA_TOKEN')) setView('sign-in');
      return null;
    } finally {
      setBusy(false);
    }
  };
  const submit = (event) => {
    event.preventDefault();
    if (view === 'sign-in') attempt(() => call('session:sign-in', { email, password }));
    else if (view === 'new') attempt(() => call('session:register', { email, password }));
    else if (view === 'code') attempt(() => call('session:code', { mfaToken: challenge, code }));
    else if (view === 'code-setup') attempt(() => call('session:second-factor-verify', { mfaToken: challenge, code }));
    else if (view === 'forgot') attempt(() => call('session:forgot-password', email)).then((ok) => ok && setView('sent'));
  };
  const viaBrowser = (provider) => {
    setError('');
    call('session:provider', provider).then(
      () => setView('browser'),
      (err) => setError(err.message),
    );
  };
  const to = (next) => {
    setError('');
    setCode('');
    if (view === 'browser') call('session:provider-cancel').catch(() => {});
    setView(next);
  };

  const mail = (
    <label className="ok-field">
      <span className="ok-field-label">E-mail</span>
      <input
        className="input"
        type="email"
        name="email"
        autoComplete="username"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        autoFocus
        required
      />
    </label>
  );
  return (
    <div className="signin">
      <div className="signin-drag drag" />
      <div className="signin-box">
        <div className="signin-head">
          <Mark size={40} />
          <h1>
            {view === 'new'
              ? 'Create your Orkosi account'
              : view === 'forgot' || view === 'sent'
                ? 'Choose a new password'
                : view === 'code' || view === 'code-setup'
                  ? 'One more step'
                  : 'Sign in to Orkosi'}
          </h1>
          {(view === 'sign-in' || view === 'new') && (
            <p className="muted signin-line">Your products and their tasks, built on this computer by the coding tool you already use.</p>
          )}
          {stage.id !== 'production' && <span className="chip chip-warn">{stage.label}</span>}
        </div>
        {error && (
          <div className="signin-error" role="alert">
            {error}
          </div>
        )}

        {view === 'browser' ? (
          <>
            <p className="center">Finish signing in in your browser. This window continues by itself when you come back.</p>
            <button type="button" className="btn" onClick={() => to('sign-in')}>
              Cancel
            </button>
          </>
        ) : view === 'sent' ? (
          <>
            <p className="center">
              If <strong>{email}</strong> has an Orkosi account, an e-mail is on its way with a link to choose a new password. Open the
              link, then sign in here.
            </p>
            <button type="button" className="btn btn-primary" onClick={() => to('sign-in')}>
              Back to sign in
            </button>
          </>
        ) : view === 'code' || view === 'code-setup' ? (
          <form onSubmit={submit}>
            {view === 'code-setup' && setup && (
              <>
                <p className="muted center">
                  This account asks for a second step at sign-in. Add it to an authenticator app: scan the picture, or type the secret.
                </p>
                {setup.qr && (
                  <img className="signin-qr" src={setup.qr} alt="The code to scan with an authenticator app" width={168} height={168} />
                )}
                <p className="mono center signin-text">{setup.secret}</p>
                {setup.backupCodes.length > 0 && (
                  <p className="muted center signin-text">
                    Keep these backup codes somewhere safe, each works once: <span className="mono">{setup.backupCodes.join('  ')}</span>
                  </p>
                )}
              </>
            )}
            <label className="ok-field">
              <span className="ok-field-label">
                {view === 'code' ? 'The code of your authenticator app, or a backup code' : 'The six digits the app shows now'}
              </span>
              <input
                className="input signin-code mono"
                inputMode="numeric"
                autoComplete="one-time-code"
                aria-label="Code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                autoFocus
                required
              />
            </label>
            <button type="submit" className="btn btn-primary" disabled={busy || !code.trim()}>
              {busy && <Icon name="loader-circle" className="spin" />} Sign in
            </button>
            <button type="button" className="link" onClick={() => to('sign-in')}>
              Start again
            </button>
          </form>
        ) : (
          <>
            <form onSubmit={submit}>
              {mail}
              {view !== 'forgot' && (
                <label className="ok-field">
                  <span className="ok-field-label">Password</span>
                  <input
                    className="input"
                    type="password"
                    name="password"
                    autoComplete={view === 'new' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  {view === 'new' && (
                    <span className="muted">At least 12 characters, with a capital letter, a small one, a digit and a symbol.</span>
                  )}
                </label>
              )}
              <button type="submit" className="btn btn-primary" disabled={busy || !email.trim() || (view !== 'forgot' && !password)}>
                {busy && <Icon name="loader-circle" className="spin" />}{' '}
                {view === 'new' ? 'Create account' : view === 'forgot' ? 'Send me the e-mail' : 'Sign in'}
              </button>
            </form>
            {view === 'new' && (
              <p className="muted center">Creating an account accepts Orkosi&apos;s terms of service and privacy policy.</p>
            )}
            {view !== 'forgot' && (
              <>
                <div className="signin-or">or</div>
                {PROVIDERS.map((p) => (
                  <button key={p.id} type="button" className="btn" onClick={() => viaBrowser(p.id)} disabled={busy}>
                    {p.icon && <Icon name={p.icon} />} {p.label}
                  </button>
                ))}
              </>
            )}
            <div className="signin-foot">
              {view === 'sign-in' ? (
                <>
                  <button type="button" className="link" onClick={() => to('forgot')}>
                    Forgot your password?
                  </button>
                  <button type="button" className="link" onClick={() => to('new')}>
                    New to Orkosi? Create an account
                  </button>
                </>
              ) : (
                <button type="button" className="link" onClick={() => to('sign-in')}>
                  I have an account: sign in
                </button>
              )}
              <button type="button" className="link" onClick={onWithout}>
                Work in a folder without an account
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
