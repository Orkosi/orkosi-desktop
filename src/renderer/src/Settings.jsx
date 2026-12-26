/**
 * Settings.jsx — which Orkosi this app talks to, the connection of this computer, where task folders are kept and
 * the coding tools found here (with the command that installs each missing one).
 */
import { useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { ToolIcon } from './ToolIcon.jsx';
import { call } from './desktop.js';
import Shortcuts from './Shortcuts.jsx';
import Accounts from './Accounts.jsx';
import Updates from './Updates.jsx';
import Diagnostics from './Diagnostics.jsx';
import Customize from './Customize.jsx';
import { onCustomizeAsk, takeCustomizeAsk } from './customize-open.js';
import { systemName } from './system-words.js';
import { Setting, Switch } from './SettingRow.jsx';

/** @param {{ state: any, onState: (s: any) => void, toast: (words: string, kind?: string) => void, folder?: string|null }} props */
export default function Settings({ state, onState, toast, folder = null }) {
  // the person's coding tool's setup (Customize.jsx) takes the place of the cards while it is open
  const [customize, setCustomize] = useState(() => takeCustomizeAsk());
  useEffect(() => onCustomizeAsk(() => setCustomize(true)), []);
  // where the system keeps such an item, by its own name
  const where = state.platform === 'darwin' ? 'menu bar' : 'notification area';
  // where a key or a token is kept, in words that are true of this computer
  const kept = state.keychain
    ? 'kept on this computer, encrypted by its keychain'
    : 'kept in a file on this computer that only you can read, not encrypted: there is no keychain here the app can use';
  const [tools, setTools] = useState(null);
  const [custom, setCustom] = useState(state.customOrigin || '');
  // Linear: connected with a key of the person's own, kept by the system's keychain (main/linear.js)
  const [linear, setLinear] = useState(null);
  const [linearKey, setLinearKey] = useState('');
  const [linearBusy, setLinearBusy] = useState(false);
  useEffect(() => {
    call('linear:state')
      .then(setLinear)
      .catch(() => setLinear({ connected: false }));
  }, []);
  // Jira: connected with an address, an e-mail and a token of the person's own (main/jira.js)
  const [jira, setJira] = useState(null);
  const [jiraAt, setJiraAt] = useState({ site: '', email: '', token: '' });
  const [jiraBusy, setJiraBusy] = useState(false);
  useEffect(() => {
    call('jira:state')
      .then(setJira)
      .catch(() => setJira({ connected: false }));
  }, []);
  const connectJira = async (event) => {
    event.preventDefault();
    setJiraBusy(true);
    try {
      setJira(await call('jira:connect', jiraAt));
      setJiraAt({ site: '', email: '', token: '' });
    } catch (err) {
      toast(err.message);
    } finally {
      setJiraBusy(false);
    }
  };
  // Gitea (Forgejo, Codeberg): connected with an address and a token of the person's own (main/gitea.js)
  const [gitea, setGitea] = useState(null);
  const [giteaAt, setGiteaAt] = useState({ site: '', token: '' });
  const [giteaBusy, setGiteaBusy] = useState(false);
  useEffect(() => {
    call('gitea:state')
      .then(setGitea)
      .catch(() => setGitea({ connected: false }));
  }, []);
  const connectGitea = async (event) => {
    event.preventDefault();
    setGiteaBusy(true);
    try {
      setGitea(await call('gitea:connect', giteaAt));
      setGiteaAt({ site: '', token: '' });
    } catch (err) {
      toast(err.message);
    } finally {
      setGiteaBusy(false);
    }
  };
  // Bitbucket: connected with the e-mail, an API token and the workspace of the person's own (main/bitbucket.js)
  const [bitbucket, setBitbucket] = useState(null);
  const [bitbucketAt, setBitbucketAt] = useState({ email: '', token: '', workspace: '' });
  const [bitbucketBusy, setBitbucketBusy] = useState(false);
  useEffect(() => {
    call('bitbucket:state')
      .then(setBitbucket)
      .catch(() => setBitbucket({ connected: false }));
  }, []);
  const connectBitbucket = async (event) => {
    event.preventDefault();
    setBitbucketBusy(true);
    try {
      setBitbucket(await call('bitbucket:connect', bitbucketAt));
      setBitbucketAt({ email: '', token: '', workspace: '' });
    } catch (err) {
      toast(err.message);
    } finally {
      setBitbucketBusy(false);
    }
  };
  // Azure DevOps: connected with an organization and a personal access token of the person's own (main/azure.js)
  const [azure, setAzure] = useState(null);
  const [azureAt, setAzureAt] = useState({ organization: '', token: '' });
  const [azureBusy, setAzureBusy] = useState(false);
  useEffect(() => {
    call('azure:state')
      .then(setAzure)
      .catch(() => setAzure({ connected: false }));
  }, []);
  const connectAzure = async (event) => {
    event.preventDefault();
    setAzureBusy(true);
    try {
      setAzure(await call('azure:connect', azureAt));
      setAzureAt({ organization: '', token: '' });
    } catch (err) {
      toast(err.message);
    } finally {
      setAzureBusy(false);
    }
  };
  const connectLinear = async (event) => {
    event.preventDefault();
    setLinearBusy(true);
    try {
      setLinear(await call('linear:connect', linearKey));
      setLinearKey('');
    } catch (err) {
      toast(err.message);
    } finally {
      setLinearBusy(false);
    }
  };

  useEffect(() => {
    call('tools:detect')
      .then(setTools)
      .catch(() => setTools({ agents: [], git: null }));
  }, []);

  const set = (patch) =>
    call('settings:set', patch)
      .then(onState)
      .catch((err) => toast(err.message));
  const stage = state.environment.id;

  if (customize)
    return (
      <section className="pane">
        <header className="bar drag">
          <div className="bar-title">Settings</div>
        </header>
        <div className="settings">
          <Customize folder={folder} toast={toast} onBack={() => setCustomize(false)} />
        </div>
      </section>
    );
  return (
    <section className="pane">
      <header className="bar drag">
        <div className="bar-title">Settings</div>
      </header>
      <div className="settings">
        <div className="card">
          <h2>Orkosi</h2>
          <div className="choices" role="radiogroup" aria-label="Which Orkosi">
            {state.environments.map((e) => (
              <label key={e.id} className={`choice ${stage === e.id ? 'is-active' : ''}`}>
                <input type="radio" name="stage" checked={stage === e.id} onChange={() => set({ environment: e.id })} />
                <span>
                  <strong>{e.label}</strong>
                  <span className="muted mono">{e.origin.replace('https://', '')}</span>
                </span>
              </label>
            ))}
            <label className={`choice ${stage === 'custom' ? 'is-active' : ''}`}>
              <input
                type="radio"
                name="stage"
                checked={stage === 'custom'}
                onChange={() => custom && set({ environment: 'custom', customOrigin: custom })}
              />
              <span>
                <strong>Another address</strong>
                <input
                  className="input mono"
                  placeholder="http://localhost:3000"
                  value={custom}
                  onChange={(e) => setCustom(e.target.value)}
                  onBlur={() => stage === 'custom' && custom && set({ environment: 'custom', customOrigin: custom })}
                  aria-label="Address"
                />
              </span>
            </label>
          </div>
          <p className="muted">Each one has its own sign-in and its own connection of this computer.</p>
        </div>

        <div className="card">
          <h2>This computer</h2>
          <div className="row between">
            <p>
              {state.connected ? (
                <>
                  <Icon name="circle-check" className="ok" /> Connected to {state.environment.label}. Its key is {kept}.
                </>
              ) : (
                <>Not connected yet. Open Build to connect it.</>
              )}
            </p>
            {state.connected && (
              <button type="button" className="btn btn-sm" onClick={() => call('connect:disconnect').then(onState)}>
                Disconnect
              </button>
            )}
          </div>
          <Setting name="Light or dark">
            <select
              className="input select select-sm"
              aria-label="Light or dark"
              value={state.appearance || 'system'}
              onChange={(e) => call('settings:set', { appearance: e.target.value }).then(onState)}
            >
              <option value="system">As the system</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </Setting>
          <Setting
            name="A coding tool may start others"
            help={
              <>
                Each in a branch and folder of its own, with the <span className="mono">orkosi-desktop</span> command in its terminal.
              </>
            }
          >
            <Switch
              label="A coding tool may start others"
              checked={state.orchestrate !== false}
              onChange={(on) => call('settings:set', { orchestrate: on }).then(onState)}
            />
          </Setting>
          <Setting name="Text size in the terminals">
            <select
              className="input select select-sm"
              aria-label="Text size in the terminals"
              value={state.terminalSize || 13}
              onChange={(e) => call('settings:set', { terminalSize: Number(e.target.value) }).then(onState)}
            >
              {[10, 11, 12, 13, 14, 15, 16, 18, 20, 22].map((n) => (
                <option key={n} value={n}>
                  {n === 13 ? '13 (standard)' : n}
                </option>
              ))}
            </select>
          </Setting>
          <Setting name="Notices of the system" help="When a coding tool waits or has finished, and when a task moves or waits for you.">
            <Switch
              label="Notices of the system"
              checked={state.notices !== false}
              onChange={(on) => call('settings:set', { notices: on }).then(onState)}
            />
          </Setting>
          <Setting name="How a notice arrives" help="A folder can be muted from its own menu.">
            <select
              className="input select select-sm"
              aria-label="How a notice arrives"
              value={state.noticeSound === false ? 'silent' : 'sound'}
              disabled={state.notices === false}
              onChange={(e) => call('settings:set', { noticeSound: e.target.value === 'sound' }).then(onState)}
            >
              <option value="sound">With a sound</option>
              <option value="silent">Silently</option>
            </select>
          </Setting>
          <Setting
            name="How Claude Code opens"
            help="As a chat of this app (its terminal stays one press away), or in its own terminal. Either way it is the Claude Code installed on this computer, with its own sign-in."
          >
            <select
              className="input select select-sm"
              aria-label="How Claude Code opens"
              value={state.toolOpens === 'terminal' ? 'terminal' : 'chat'}
              onChange={(e) => call('settings:set', { toolOpens: e.target.value }).then(onState)}
            >
              <option value="chat">As a chat</option>
              <option value="terminal">In its terminal</option>
            </select>
          </Setting>
          <Setting name="Keep this computer awake while a task is being built" help="The screen may still turn off.">
            <Switch
              label="Keep this computer awake while a task is being built"
              checked={state.keepAwakeTasks !== false}
              onChange={(on) => call('settings:set', { keepAwakeTasks: on }).then(onState)}
            />
          </Setting>
          <Setting name="Also while a coding tool works in any other folder">
            <Switch
              label="Keep the computer awake while a coding tool works"
              checked={state.keepAwake === true}
              onChange={(on) => call('settings:set', { keepAwake: on }).then(onState)}
            />
          </Setting>
          <Setting
            name="Run the product's checks when the tool is done"
            help="What fails is given to it, up to two rounds. Tasks of Orkosi only."
          >
            <Switch
              label="Run the product's checks when the tool is done, and give it what fails"
              checked={state.ownFixRounds !== false}
              onChange={(on) => call('settings:set', { ownFixRounds: on }).then(onState)}
            />
          </Setting>
          <Setting name={`Orkosi in the ${where}`} help="With the coding tools that wait for you.">
            <Switch
              label={`Orkosi in the ${where}`}
              checked={state.menuBar !== false}
              onChange={(on) => call('settings:set', { menuBar: on }).then(onState)}
            />
          </Setting>
          <Setting name="Task folders" help={<span className="mono">{state.workspaceRoot}</span>}>
            <button type="button" className="btn btn-sm" onClick={() => call('settings:choose-root').then(onState)}>
              <Icon name="folder-open" /> Change
            </button>
          </Setting>
        </div>

        <div className="card">
          <h2>Coding tools on this computer</h2>
          <p className="muted">
            A tool runs in a terminal of this app as your own program, with your own sign-in. Orkosi never sees that sign-in. The one you
            pick here starts first on a new task.
          </p>
          {!tools ? (
            <p className="muted">Looking…</p>
          ) : (
            <ul className="tools">
              <li className="tool">
                <Icon name="git-branch" />
                <span className="tool-name">
                  <strong>git</strong>
                  <span className="muted">{tools.git || 'Not installed. Building here needs it: https://git-scm.com/downloads'}</span>
                </span>
                {tools.git ? <span className="chip chip-ok">Found</span> : <span className="chip chip-warn">Missing</span>}
              </li>
              <li className="tool">
                <Icon name="git-pull-request" />
                <span className="tool-name">
                  <strong>GitHub (gh)</strong>
                  <span className="muted">
                    {!tools.github?.installed
                      ? 'Not installed. Issues and pull requests are read with it: https://cli.github.com'
                      : tools.github.signedIn
                        ? 'Signed in: issues, pull requests and their reviews are read with it'
                        : 'Not signed in. In a terminal: gh auth login'}
                  </span>
                </span>
                {tools.github?.installed && tools.github.signedIn ? (
                  <span className="chip chip-ok">Ready</span>
                ) : tools.github?.installed ? (
                  <span className="chip chip-warn">Signed out</span>
                ) : (
                  <span className="chip">Optional</span>
                )}
              </li>
              <li className="tool" aria-label="GitLab">
                <Icon name="git-pull-request" />
                <span className="tool-name">
                  <strong>GitLab (glab)</strong>
                  <span className="muted">
                    {!tools.gitlab?.installed
                      ? 'Not installed. Issues and merge requests of GitLab are read with it: https://gitlab.com/gitlab-org/cli'
                      : tools.gitlab.hosts?.length
                        ? `Signed in to ${tools.gitlab.hosts.join(', ')}: issues, merge requests and their pipeline are read with it`
                        : 'Not signed in. In a terminal: glab auth login'}
                  </span>
                </span>
                {tools.gitlab?.installed && tools.gitlab.hosts?.length ? (
                  <span className="chip chip-ok">Ready</span>
                ) : tools.gitlab?.installed ? (
                  <span className="chip chip-warn">Signed out</span>
                ) : (
                  <span className="chip">Optional</span>
                )}
              </li>
              <li className="tool" aria-label="Linear">
                <Icon name="list-todo" />
                <span className="tool-name">
                  <strong>Linear</strong>
                  <span className="muted">
                    {linear?.connected
                      ? `Connected as ${linear.name || 'your account'}: the issues assigned to you are offered when you start a branch`
                      : `The issues assigned to you, to start a branch from. Read with a key of your own, ${kept}.`}
                  </span>
                </span>
                {linear?.connected ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() =>
                      call('linear:disconnect')
                        .then(setLinear)
                        .catch((err) => toast(err.message))
                    }
                  >
                    Disconnect
                  </button>
                ) : (
                  <form className="row linear-form" onSubmit={connectLinear}>
                    <input
                      className="input mono"
                      type="password"
                      autoComplete="off"
                      placeholder="lin_api_…"
                      aria-label="Linear key"
                      value={linearKey}
                      onChange={(event) => setLinearKey(event.target.value)}
                    />
                    <button type="submit" className="btn btn-sm" disabled={linearBusy || linearKey.trim().length < 20}>
                      Connect
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => call('open:external', 'https://linear.app/settings/account/security')}
                    >
                      Make a key
                    </button>
                  </form>
                )}
              </li>
              <li className="tool" aria-label="Jira">
                <Icon name="list-todo" />
                <span className="tool-name">
                  <strong>Jira</strong>
                  <span className="muted">
                    {jira?.connected
                      ? `Connected as ${jira.name || 'your account'} to ${jira.site}: the issues assigned to you are offered when you start a branch`
                      : `The issues assigned to you, to start a branch from. Read with a token of your own, ${kept}.`}
                  </span>
                </span>
                {jira?.connected ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() =>
                      call('jira:disconnect')
                        .then(setJira)
                        .catch((err) => toast(err.message))
                    }
                  >
                    Disconnect
                  </button>
                ) : (
                  <form className="jira-form" onSubmit={connectJira}>
                    <input
                      className="input"
                      autoComplete="off"
                      placeholder="your-team.atlassian.net"
                      aria-label="Jira address"
                      value={jiraAt.site}
                      onChange={(event) => setJiraAt({ ...jiraAt, site: event.target.value })}
                    />
                    <input
                      className="input"
                      autoComplete="off"
                      placeholder="Your e-mail there"
                      aria-label="Jira e-mail"
                      value={jiraAt.email}
                      onChange={(event) => setJiraAt({ ...jiraAt, email: event.target.value })}
                    />
                    <input
                      className="input mono"
                      type="password"
                      autoComplete="off"
                      placeholder="API token"
                      aria-label="Jira token"
                      value={jiraAt.token}
                      onChange={(event) => setJiraAt({ ...jiraAt, token: event.target.value })}
                    />
                    <span className="row">
                      <button
                        type="submit"
                        className="btn btn-sm"
                        disabled={jiraBusy || !jiraAt.site.trim() || jiraAt.token.trim().length < 8}
                      >
                        Connect
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => call('open:external', 'https://id.atlassian.com/manage-profile/security/api-tokens')}
                      >
                        Make a token
                      </button>
                    </span>
                  </form>
                )}
              </li>
              <li className="tool" aria-label="Gitea">
                <Icon name="list-todo" />
                <span className="tool-name">
                  <strong>Gitea, Forgejo, Codeberg</strong>
                  <span className="muted">
                    {gitea?.connected
                      ? `Connected as ${gitea.name || 'your account'} to ${gitea.site}: the issues assigned to you are offered when you start a branch, and a folder whose repository is there shows its pull request and checks`
                      : `The open issues assigned to you, to start a branch from, and the pull requests of your repositories there with their checks. Read with a token of your own, sent to that Gitea only and ${kept}.`}
                  </span>
                </span>
                {gitea?.connected ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() =>
                      call('gitea:disconnect')
                        .then(setGitea)
                        .catch((err) => toast(err.message))
                    }
                  >
                    Disconnect
                  </button>
                ) : (
                  <form className="jira-form" onSubmit={connectGitea}>
                    <input
                      className="input"
                      autoComplete="off"
                      placeholder="codeberg.org"
                      aria-label="Gitea address"
                      value={giteaAt.site}
                      onChange={(event) => setGiteaAt({ ...giteaAt, site: event.target.value })}
                    />
                    <input
                      className="input mono"
                      type="password"
                      autoComplete="off"
                      placeholder="Access token"
                      aria-label="Gitea token"
                      value={giteaAt.token}
                      onChange={(event) => setGiteaAt({ ...giteaAt, token: event.target.value })}
                    />
                    <span className="row">
                      <button
                        type="submit"
                        className="btn btn-sm"
                        disabled={giteaBusy || !giteaAt.site.trim() || giteaAt.token.trim().length < 8}
                      >
                        Connect
                      </button>
                    </span>
                  </form>
                )}
              </li>
              <li className="tool" aria-label="Bitbucket">
                <Icon name="git-pull-request" />
                <span className="tool-name">
                  <strong>Bitbucket</strong>
                  <span className="muted">
                    {bitbucket?.connected
                      ? `Connected as ${bitbucket.name || 'your account'}, workspace ${bitbucket.workspace}: a folder whose repository is on bitbucket.org shows its pull request and checks, and its open pull requests are offered when you start a branch`
                      : `The pull requests of your repositories on bitbucket.org, with their checks. Read with an API token of your own (Bitbucket has no issues any more: they live in Jira), sent to Bitbucket only and ${kept}.`}
                  </span>
                </span>
                {bitbucket?.connected ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() =>
                      call('bitbucket:disconnect')
                        .then(setBitbucket)
                        .catch((err) => toast(err.message))
                    }
                  >
                    Disconnect
                  </button>
                ) : (
                  <form className="jira-form" onSubmit={connectBitbucket}>
                    <input
                      className="input"
                      autoComplete="off"
                      placeholder="The e-mail of your Atlassian account"
                      aria-label="Bitbucket e-mail"
                      value={bitbucketAt.email}
                      onChange={(event) => setBitbucketAt({ ...bitbucketAt, email: event.target.value })}
                    />
                    <input
                      className="input mono"
                      type="password"
                      autoComplete="off"
                      placeholder="API token"
                      aria-label="Bitbucket token"
                      value={bitbucketAt.token}
                      onChange={(event) => setBitbucketAt({ ...bitbucketAt, token: event.target.value })}
                    />
                    <input
                      className="input"
                      autoComplete="off"
                      placeholder="Workspace, as in bitbucket.org/your-workspace"
                      aria-label="Bitbucket workspace"
                      value={bitbucketAt.workspace}
                      onChange={(event) => setBitbucketAt({ ...bitbucketAt, workspace: event.target.value })}
                    />
                    <span className="row">
                      <button
                        type="submit"
                        className="btn btn-sm"
                        disabled={
                          bitbucketBusy || !bitbucketAt.email.trim() || !bitbucketAt.workspace.trim() || bitbucketAt.token.trim().length < 8
                        }
                      >
                        Connect
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => call('open:external', 'https://id.atlassian.com/manage-profile/security/api-tokens')}
                      >
                        Make a token
                      </button>
                    </span>
                  </form>
                )}
              </li>
              <li className="tool" aria-label="Azure DevOps">
                <Icon name="list-todo" />
                <span className="tool-name">
                  <strong>Azure DevOps</strong>
                  <span className="muted">
                    {azure?.connected
                      ? `Connected as ${azure.name || 'your account'} to ${azure.site}: the work items assigned to you are offered when you start a branch, and a folder whose repository is there shows its pull request and checks`
                      : `The work items assigned to you, to start a branch from, and the pull requests of your repositories there with their checks. Read with a personal access token of your own, sent to Azure DevOps only and ${kept}.`}
                  </span>
                </span>
                {azure?.connected ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() =>
                      call('azure:disconnect')
                        .then(setAzure)
                        .catch((err) => toast(err.message))
                    }
                  >
                    Disconnect
                  </button>
                ) : (
                  <form className="jira-form" onSubmit={connectAzure}>
                    <input
                      className="input"
                      autoComplete="off"
                      placeholder="Organization, as acme or dev.azure.com/acme"
                      aria-label="Azure DevOps organization"
                      value={azureAt.organization}
                      onChange={(event) => setAzureAt({ ...azureAt, organization: event.target.value })}
                    />
                    <input
                      className="input mono"
                      type="password"
                      autoComplete="off"
                      placeholder="Personal access token"
                      aria-label="Azure DevOps token"
                      value={azureAt.token}
                      onChange={(event) => setAzureAt({ ...azureAt, token: event.target.value })}
                    />
                    <span className="row">
                      <button
                        type="submit"
                        className="btn btn-sm"
                        disabled={azureBusy || !azureAt.organization.trim() || azureAt.token.trim().length < 8}
                      >
                        Connect
                      </button>
                    </span>
                  </form>
                )}
              </li>
              {tools.agents
                .filter((a) => a.installed || !a.more)
                .map((a) => (
                  <li key={a.id} className="tool">
                    <ToolIcon tool={a.id} name="" size={18} plain={!a.installed} />
                    <span className="tool-name">
                      <strong>{a.name}</strong>
                      <span className="muted">
                        {a.installed ? (
                          a.version || a.path
                        ) : a.install ? (
                          <span className="mono">{a.install}</span>
                        ) : (
                          'Not available for this system'
                        )}
                      </span>
                    </span>
                    {a.installed ? (
                      <label className="row">
                        <input
                          type="radio"
                          name="default-tool"
                          checked={(state.defaultAgent || tools.agents.find((x) => x.installed)?.id) === a.id}
                          onChange={() => set({ defaultAgent: a.id })}
                        />
                        <span>Start first</span>
                      </label>
                    ) : (
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => call('open:external', a.docs)}>
                        How to install
                      </button>
                    )}
                  </li>
                ))}
            </ul>
          )}
          {tools && tools.agents.some((a) => a.more && !a.installed) && (
            <p className="muted more-tools" aria-label="Other coding tools">
              Also started from here once they are on this computer:{' '}
              {tools.agents
                .filter((a) => a.more && !a.installed)
                .map((a, n) => (
                  <span key={a.id}>
                    {n > 0 && ', '}
                    <button type="button" className="link" onClick={() => call('open:external', a.docs)}>
                      {a.name}
                    </button>
                  </span>
                ))}
              . Their first message is typed into their terminal, and their state is read from their screen.
            </p>
          )}
        </div>

        <div className="card">
          <h2>Your coding tool’s setup</h2>
          <div className="row between">
            <p className="muted">
              The instruction files, commands, skills, hooks, servers and permissions that shape how your coding tool works, in the folder
              in front and for your account, each with the file that holds it. Your own setup; what Orkosi hands the tool for a task is
              marked.
            </p>
            <button type="button" className="btn btn-sm" onClick={() => setCustomize(true)}>
              <Icon name="pencil" /> Open
            </button>
          </div>
        </div>

        <Accounts toast={toast} />
        <Updates state={state} onState={onState} toast={toast} />
        <Diagnostics state={state} onState={onState} toast={toast} />
        <Shortcuts toast={toast} />

        <p className="muted center">
          Orkosi for desktop {state.version} · {systemName(state.platform)}
        </p>
      </div>
    </section>
  );
}
