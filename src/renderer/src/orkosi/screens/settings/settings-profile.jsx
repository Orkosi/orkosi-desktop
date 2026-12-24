/**
 * Settings › Profile: the person's picture, the name their team sees, their e-mail (changed with the password and a
 * link sent to the new address) and their GitHub name, with which they are let into the code of their products.
 * Routes: GET/PATCH /profile, POST/DELETE /profile/avatar, POST /profile/email, GET /profile/github,
 * POST /profile/github/connect.
 */
import { useEffect, useRef, useState } from 'react';
import { call } from '../../../desktop.js';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Field, Icon, Load, Meter, Modal, Page, Panel, Picture, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { reposMeter } from './r2-acct-settings.js';
import '../billing/r2-acct.css';
import { Note, Password, Setting, count } from './_parts.jsx';

const NAME_MAX = 60;
const PICTURE_MOST = 5 * 1024 * 1024;

export default function Profile() {
  const state = useLoad(() => api.get('/profile'), []);
  return (
    <Page narrow>
      <Load state={state}>{(body) => <Person me={itemOf(body) || {}} reload={() => state.reload(true)} />}</Load>
      <GitHub />
    </Page>
  );
}

function Person({ me, reload }) {
  const { go, reloadMe, toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [name, setName] = useState(me.display_name || me.name || '');
  const [mail, setMail] = useState(false);
  const input = useRef(null);
  // (what the screen shows and what the account menu says come from two reads: both are asked again)
  const changed = () => Promise.all([reload(), reloadMe()]);
  const plain = name.trim();
  const same = plain === (me.display_name || me.name || '');

  const picture = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // the same file may be chosen again after a refusal
    if (!file) return;
    if (file.size > PICTURE_MOST) return void toast('A picture can be up to 5 MB.');
    if (await run(() => api.upload('/profile/avatar', [{ field: 'file', file }]), 'Your picture is changed.')) await changed();
  };
  const removePicture = async () => {
    if (!(await confirm({ title: 'Remove your picture?', body: 'Your initials are shown instead.', yes: 'Remove', danger: true }))) return;
    if (await run(() => api.del('/profile/avatar'), 'Your picture is removed.')) await changed();
  };
  const save = async () => {
    if (await run(() => api.patch('/profile', { display_name: plain }), 'Your name is saved.')) await changed();
  };
  return (
    <>
      {asking}
      <Panel title="Picture">
        <div className="st-face">
          <Picture src={me.avatar_url} size={64} alt="Your picture" fallback={<strong>{me.initials || ''}</strong>} />
          <div className="ok-stack">
            <div className="row">
              <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}>
                <Icon name="upload" /> {me.avatar_url ? 'Change picture' : 'Choose a picture'}
              </button>
              {me.avatar_url && (
                <button type="button" className="btn btn-ghost" disabled={busy} onClick={removePicture}>
                  Remove
                </button>
              )}
            </div>
            <span className="muted">PNG, JPG, WebP or GIF, up to 5 MB.</span>
            <input
              ref={input}
              className="st-file"
              type="file"
              tabIndex={-1}
              aria-label="Picture file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={picture}
            />
          </div>
        </div>
      </Panel>
      <Panel title="About you">
        <form
          className="ok-form"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <Field label="Display name" hint="The name your team sees." error={plain ? '' : 'Write a name.'}>
            <input className="input" name="display_name" value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} />
          </Field>
          <div className="row end">
            <button type="submit" className="btn btn-primary" disabled={busy || !plain || same}>
              Save name
            </button>
          </div>
        </form>
      </Panel>
      <Panel title="Account">
        <Setting label="E-mail" hint={me.email}>
          {me.email_verified_at ? <Badge tone="ok">Verified</Badge> : <Badge tone="warn">Not verified</Badge>}
          <button type="button" className="btn btn-sm" onClick={() => setMail(true)}>
            Change e-mail
          </button>
        </Setting>
        {me.pending_email && (
          <Note tone="info" title={`Waiting for ${me.pending_email}.`}>
            Open the link we sent there. Until then your e-mail stays as it is.
          </Note>
        )}
        <Setting label="User name" hint={me.username} />
        <Setting label="Your role in this workspace" hint={fmt.words(me.workspace_role)}>
          <button type="button" className="btn btn-sm" onClick={() => go('team')}>
            See the team
          </button>
        </Setting>
        <Setting label="Password and two-step verification" hint="How your account is protected, and where it is signed in.">
          <button type="button" className="btn btn-sm" onClick={() => go('settings:security')}>
            Open Security
          </button>
        </Setting>
      </Panel>
      {mail && (
        <NewEmail
          now={me.email}
          onClose={() => setMail(false)}
          onDone={() => {
            setMail(false);
            changed();
          }}
        />
      )}
    </>
  );
}

function NewEmail({ now, onClose, onDone }) {
  const { run, busy } = useAct();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const next = email.trim().toLowerCase();
  const good = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next) && next !== String(now || '').toLowerCase();
  const send = async () => {
    const secret = password;
    setPassword(''); // it goes with this one request and is not kept, whatever the answer
    if (await run(() => api.post('/profile/email', { email: next, current_password: secret }), `Open the link we sent to ${next}.`))
      onDone();
  };
  return (
    <Modal
      title="Change your e-mail"
      hint="Type the new address and your current password. It takes effect once you open the link we send there."
      onClose={onClose}
      onSubmit={send}
      yes="Send the link"
      busy={busy}
      disabled={!good || !password}
    >
      <Field label="New e-mail">
        <input className="input" type="email" name="new_email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="Current password">
        <Password name="current_password" value={password} onChange={setPassword} label="Current password" />
      </Field>
    </Modal>
  );
}

function GitHub() {
  const { origin, toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [opened, setOpened] = useState(false);
  const [name, setName] = useState('');
  const state = useLoad(() => api.get('/profile/github'), []);
  const data = itemOf(state.data);
  useEffect(() => setName(data?.username || ''), [data?.username]);

  const connect = async () => {
    const out = itemOf(await run(() => api.post('/profile/github/connect', {})));
    if (!out) return;
    // (the answer is a door on Orkosi's own address, good once and for two minutes: nothing else is opened)
    if (!String(out.url || '').startsWith('/api/auth/oauth/initiate?')) return void toast('Orkosi gave no page to open. Try again.');
    await call('open:external', `${origin}${out.url}`).catch((err) => toast(err.message));
    setOpened(true);
  };
  const save = async (username) => {
    if (
      await run(
        () => api.patch('/profile', { github_username: username }),
        username ? 'Your GitHub name is saved.' : 'GitHub is disconnected.',
      )
    )
      state.reload(true);
  };
  const disconnect = async () => {
    const yes = await confirm({
      title: 'Disconnect GitHub?',
      body: 'Your access to the code of your products on GitHub is taken away.',
      yes: 'Disconnect',
      danger: true,
    });
    if (yes) save(null);
  };
  return (
    <Panel title="GitHub" hint="Connect your GitHub account to be let into the code of your products.">
      {asking}
      <Load state={state}>
        {() => (
          <div className="ok-stack">
            {data.username ? (
              <Setting
                label={data.username}
                hint={
                  data.repos?.total
                    ? `${count(data.repos.open)} of ${count(data.repos.total)} repositories open to you${data.repos.failed ? `, ${count(data.repos.failed)} could not be opened` : ''}`
                    : 'No repository to open yet'
                }
              >
                {reposMeter(data.repos).share !== null && (
                  <span className="ra-repos" data-testid="github-repos" title={reposMeter(data.repos).words}>
                    <Meter
                      value={reposMeter(data.repos).open}
                      of={reposMeter(data.repos).total}
                      tone={reposMeter(data.repos).failed ? 'warn' : 'ok'}
                    />
                  </span>
                )}
                <button type="button" className="btn btn-sm" disabled={busy} onClick={disconnect}>
                  Disconnect
                </button>
              </Setting>
            ) : data.connect === 'account' ? (
              <Setting label="Not connected" hint="GitHub asks you to agree on its own page.">
                <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={connect}>
                  Connect in the browser <Icon name="external-link" size={12} />
                </button>
              </Setting>
            ) : (
              <form
                className="ok-form-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  save(name.trim());
                }}
              >
                <Field label="Your GitHub user name">
                  <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
                </Field>
                <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
                  Save
                </button>
              </form>
            )}
            {opened && !data.username && (
              <Note
                title="GitHub is open in your browser."
                action={
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => state.reload(true)}>
                    I am done, look again
                  </button>
                }
              >
                Agree there, then come back here.
              </Note>
            )}
          </div>
        )}
      </Load>
    </Panel>
  );
}
