/**
 * SignIn.jsx — signing in to Orkosi on a screen of the app: e-mail and password, the code of an authenticator app
 * when the account asks for one, a new account, a forgotten password, or Google / GitHub through the person's own
 * browser (a provider signs nobody in inside an app's window). What is typed here goes to Orkosi only; the app
 * keeps the session, never the password.
 */
import { useEffect, useRef, useState } from 'react';
import { Icon, Mark } from '../icons.jsx';
import { ToolIcon } from '../ToolIcon.jsx';
import { call, desktop } from '../desktop.js';
import { freeOffer } from './plan-limits.js';

const PROVIDERS = [
  { id: 'google', label: 'Continue with Google' },
  { id: 'github', label: 'Continue with GitHub' },
];

/** What the app is for, said once beside the form: the same three reasons the website gives for it. */
const REASONS = [
  {
    icon: 'terminal',
    title: 'Your own coding tool does the work',
    line: 'Claude Code, Codex or another tool you have installed runs on this computer, signed in as you. Orkosi never sees that sign-in.',
  },
  {
    icon: 'list-checks',
    title: 'Your tasks beside the code',
    line: 'The tasks of your products and your agents stand on the left. The conversation, the files and the changes are in front.',
  },
  {
    icon: 'cloud-upload',
    title: 'Reviewed and shipped by Orkosi',
    line: 'Hand the branch back and it goes through the same checks, review and deploy as every task Orkosi builds.',
  },
];
/** The coding tools most people arrive with, by their own marks (the app finds any of its list on the computer). */
const TOOLS = [
  { id: 'claude', name: 'Claude Code' },
  { id: 'codex', name: 'Codex' },
  { id: 'cursor', name: 'Cursor Agent' },
  { id: 'gemini', name: 'Gemini' },
  { id: 'opencode', name: 'OpenCode' },
];

/** The mark of a sign-in provider, as its owner draws it: it only names the button. */
function ProviderMark({ id }) {
  if (id === 'google')
    return (
      <svg className="signin-provider" width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
      </svg>
    );
  return (
    <svg className="signin-provider" width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

/** @param {{ stage: { id: string, label: string }, onSignedIn: (who: any) => void, onWithout: () => void }} props */
export default function SignIn({ stage, onSignedIn, onWithout }) {
  const [providerName, setProviderName] = useState(null);
  const [view, setView] = useState('sign-in'); // sign-in | code | code-setup | new | forgot | sent | browser
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState(null); // the second step a password asked for
  const [setup, setSetup] = useState(null); // the secret of a second factor being added
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // what a new account gets for nothing, in the price list's own words (GET /pricing, read without a session);
  // nothing is said while the list is not read, and nothing when it says the plan is not open to a new person
  const [offer, setOffer] = useState(null);
  const done = useRef(onSignedIn);
  done.current = onSignedIn;

  useEffect(() => {
    if (view !== 'new') return undefined;
    let live = true;
    call('session:public', { path: '/pricing' }).then(
      (body) => live && setOffer(freeOffer(body)),
      () => live && setOffer(null),
    );
    return () => {
      live = false;
    };
  }, [view]);

  // the browser came back from Google / GitHub (the app is told by its own address)
  useEffect(() => {
    let current = true;
    const offStep = desktop.on('session:provider-step', (out) => {
      current = false;
      setView('sign-in');
      attempt(async () => out);
    });
    const offDone = desktop.on('session:changed', (who) => who?.signedIn && done.current(who));
    const offFail = desktop.on('session:provider-failed', ({ message }) => {
      current = false;
      setBusy(false);
      setView('sign-in');
      setError(message);
    });
    call('session:provider-ready')
      .then((name) => {
        if (current && name) {
          setProviderName(name);
          setView('browser');
        }
      })
      .catch((err) => setError(err.message));
    return () => {
      current = false;
      offStep();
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
    setProviderName(provider);
    // Show one attempt immediately, even when the OS is slow to open the browser.
    setView('browser');
    call('session:provider', provider).catch((err) => {
      setView('sign-in');
      setError(err.message);
    });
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
      <aside className="signin-side" aria-label="What Orkosi for desktop does">
        <div className="signin-lockup">
          <Mark size={28} />
          <span>Orkosi</span>
        </div>
        <div className="signin-pitch">
          <h2>Orkosi on your computer, with the coding tool you already use.</h2>
          <ul className="signin-reasons">
            {REASONS.map((r) => (
              <li key={r.title}>
                <span className="signin-reason-icon">
                  <Icon name={r.icon} size={16} />
                </span>
                <span>
                  <strong>{r.title}</strong>
                  <span className="muted">{r.line}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="signin-tools">
          <span className="muted">Works with the tool you have</span>
          <span className="signin-tool-row">
            {TOOLS.map((t) => (
              <span key={t.id} className="signin-tool" title={t.name}>
                <ToolIcon tool={t.id} name={t.name} size={16} />
              </span>
            ))}
            <span className="muted">and more</span>
          </span>
        </div>
      </aside>
      <div className="signin-main">
        <div className="signin-box">
          <div className="signin-head">
            <span className="signin-head-mark">
              <Mark size={40} />
            </span>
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
              <p className="muted signin-line">
                {view === 'new' ? 'One account for the website and this app.' : 'With the account you use on orkosi.com.'}
              </p>
            )}
            {stage.id !== 'production' && <span className="chip chip-warn">{stage.label}</span>}
          </div>
          {view === 'new' && offer && (
            <div className="signin-free" role="note" data-testid="free-start">
              <span className="signin-reason-icon">
                <Icon name="sparkles" size={16} />
              </span>
              <span>
                <strong>Start free, with no card.</strong>
                <span className="muted">
                  {[
                    `The ${offer.name} plan${offer.credits_label ? ` gives you ${offer.credits_label}` : ''}`,
                    ...offer.features.slice(0, 4),
                  ]
                    .map((line) =>
                      String(line)
                        .trim()
                        .replace(/[.\s]+$/, ''),
                    )
                    .filter(Boolean)
                    .join('. ') + '.'}
                </span>
              </span>
            </div>
          )}
          {error && (
            <div className="signin-error" role="alert">
              {error}
            </div>
          )}

          {view === 'browser' ? (
            <>
              <p className="center">Finish signing in in your browser. This window continues by itself when you come back.</p>
              <p className="muted center">
                Your browser should ask to open Orkosi. If it names another app, cancel there and try again here.
              </p>
              <button type="button" className="btn btn-primary" onClick={() => viaBrowser(providerName)}>
                Try again in the browser
              </button>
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
                      <ProviderMark id={p.id} /> {p.label}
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
    </div>
  );
}
