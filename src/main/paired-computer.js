'use strict';

// The remote device never supplies a path, executable, arguments or terminal input.
// Only a repository selected on this computer is eligible. An interactive local
// decision is required for every test run, even after connection approval.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { stripVTControlCharacters } = require('node:util');
const { childEnv, which } = require('./shell-env');

const reads = new Map([
  ['status', ['status', '--short', '--branch', '--untracked-files=normal']],
  ['branches', ['branch', '--no-color', '--list']],
  ['history', ['log', '-20', '--no-color', '--format=%h %s']],
  ['changes', ['diff', '--no-ext-diff', '--no-textconv', '--stat', 'HEAD', '--']],
]);

function excerpt(text) {
  return stripVTControlCharacters(String(text))
    .replace(/[\p{Cf}]/gu, '')
    .replace(/(https?:\/\/)[^\s/]+@/gi, '$1[hidden]@')
    .replace(/-----BEGIN [^-\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-\n]*PRIVATE KEY-----|$)/gi, '[hidden]')
    .replace(/^[\s\S]*?-----END [^-\n]*PRIVATE KEY-----/i, '[hidden]')
    .replace(/\bBearer\s+\S+/gi, '[hidden]')
    .replace(/(?:password|authorization|api[_-]?key|secret|token)\s*[:=].*/gi, '[hidden]')
    .replace(/(?:gh[pousr]_|github_pat_|sk-|AKIA)[A-Za-z0-9_-]{12,}/g, '[hidden]')
    .slice(-7900);
}

function stopTest(pair) {
  const child = pair.child;
  pair.child = null;
  if (!child?.pid) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill());
  } else {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      /* The process already exited. */
    }
  }
  pair.output += '\nTests stopped.';
}

async function startTest(pair, valid) {
  if (pair.child) return 'Tests are already running.';
  const source = await childEnv();
  const npm = which('npm', source.PATH);
  if (!npm || !fs.existsSync(path.join(pair.dir, 'package.json'))) return 'This folder needs a package.json and npm to run tests.';
  const env = { CI: 'true', NO_COLOR: '1', npm_config_update_notifier: 'false' };
  for (const key of ['PATH', 'HOME', 'USERPROFILE', 'SystemRoot', 'TEMP', 'TMP', 'TMPDIR', 'APPDATA', 'LOCALAPPDATA', 'PATHEXT', 'LANG']) {
    if (source[key]) env[key] = source[key];
  }
  if (!valid()) return 'Connection closed.';
  const opts = { cwd: pair.dir, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true };
  const child =
    process.platform === 'win32'
      ? spawn(process.env.COMSPEC || 'cmd.exe', ['/d', '/s', '/c', '"' + npm + '" test --ignore-scripts'], opts)
      : spawn(npm, ['test', '--ignore-scripts'], { ...opts, detached: true });
  pair.child = child;
  pair.output = 'Running npm test…\n';
  const collect = (chunk) => {
    if (pair.child === child) pair.output = (pair.output + chunk).slice(-16000);
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  const end = (message) => {
    if (pair.child === child) {
      pair.child = null;
      pair.output += '\n' + message;
    }
  };
  child.once('error', () => end('Could not start npm.'));
  child.once('close', (code) => end(code === 0 ? 'Tests passed.' : 'Tests ended without passing.'));
  return 'Tests started. Choose Test output to read their latest lines.';
}

function createPairHost({ workspaces, session, git, now = Date.now, launch = startTest }) {
  let current = null;
  const who = () => {
    const user = session.user();
    if (!session.signedIn() || !(user?.id ?? user?.userId)) return null;
    return JSON.stringify([user.id ?? user.userId, user.active_tenant_id ?? user.tenant_id]);
  };
  const eligible = (ws) => ws.kind === 'folder' && !ws.remote && ws.repoDir && ws.dir;
  const folders = () =>
    workspaces
      .list()
      .filter(eligible)
      .map(({ id, dir }) => ({ id, dir }));
  const request = async (body) => {
    const response = await session.request({ method: 'POST', path: '/account/paired-computer', body });
    return response.data ?? response;
  };
  const send = (pair, op, extra = {}) => request({ op, token: pair.token, ...extra });
  function valid(pair) {
    if (!pair || current !== pair || !pair.user || who() !== pair.user || now() > pair.until || now() - pair.seen > 15000) return false;
    const ws = workspaces.list().find((row) => row.id === pair.id);
    try {
      return (
        !!ws &&
        eligible(ws) &&
        ws.dir === pair.dir &&
        fs.realpathSync(ws.dir) === pair.root &&
        fs.statSync(ws.dir).ino === pair.ino &&
        fs.statSync(path.join(ws.dir, '.git')).ino === pair.gitIno
      );
    } catch {
      return false;
    }
  }
  const revoke = (pair) => {
    if (pair.token && pair.user === who()) void send(pair, 'disconnect').catch(() => {});
  };
  function close() {
    const pair = current;
    if (!pair) return;
    current = null;
    clearTimeout(pair.guard);
    stopTest(pair);
    revoke(pair);
  }
  function guard(pair) {
    clearTimeout(pair.guard);
    pair.guard = setTimeout(
      () => {
        if (current === pair) close();
      },
      Math.max(1, Math.min(15000, pair.until - now())),
    );
    pair.guard.unref();
  }
  async function begin(id, owner) {
    if (current) throw new Error('Close the existing connection first.');
    const ws = folders().find((row) => row.id === id);
    const user = who();
    if (!ws || !user) throw new Error('Sign in and choose a local Git folder.');
    const pair = {
      id,
      user,
      owner,
      dir: ws.dir,
      root: fs.realpathSync(ws.dir),
      ino: fs.statSync(ws.dir).ino,
      gitIno: fs.statSync(path.join(ws.dir, '.git')).ino,
      seen: now(),
      until: now() + 120000,
      state: 'waiting',
      output: '',
    };
    current = pair;
    guard(pair);
    const root = await git.run(['rev-parse', '--show-toplevel'], { cwd: pair.dir, timeout: 5000 });
    if (!valid(pair) || fs.realpathSync(root.trim()) !== pair.root) throw new Error('Open the root of a Git repository.');
    const joined = await request({ op: 'start', folder: path.basename(pair.dir) });
    pair.token = joined.token;
    pair.code = joined.code;
    pair.until = Date.parse(joined.expiresAt);
    if (!valid(pair)) {
      revoke(pair);
      throw new Error('Pairing ended.');
    }
    return pair;
  }
  async function execute(pair, action, allowed) {
    if (reads.has(action)) {
      const args = reads.get(action);
      const text = await git.run(['--no-pager', '-c', 'core.fsmonitor=false', '-c', 'color.ui=false', ...args], {
        cwd: pair.dir,
        timeout: 8000,
        env: { GIT_OPTIONAL_LOCKS: '0' },
      });
      return text.trimEnd() || 'No changes.';
    }
    if (action === 'test') return allowed ? launch(pair, () => valid(pair)) : 'Test run declined on the computer.';
    if (action === 'stop') {
      if (!pair.child) return 'No test run is active.';
      stopTest(pair);
      return 'Tests stopped.';
    }
    if (action === 'terminal') return pair.output || 'No test output in this session.';
    throw new Error('Unknown action.');
  }
  async function tick(pair, op, decisionId) {
    if (pair.busy) return;
    pair.busy = true;
    try {
      if (op === 'approve' && pair.state === 'pending') {
        await send(pair, 'approve');
        pair.approved = true;
      }
      if (!valid(pair)) return;
      const snapshot = await send(pair, 'poll');
      if (!valid(pair)) return;
      pair.state = snapshot.state;
      pair.device = snapshot.device;
      pair.until = Date.parse(snapshot.expiresAt);
      pair.approval = null;
      if (pair.state === 'connected' && !pair.approved) throw new Error('Connection was not approved here.');
      if (pair.state !== 'connected' || !snapshot.request) return;
      const { id, action } = snapshot.request;
      if (action === 'test' && (pair.prompt !== id || !(op === 'accept' || op === 'decline') || decisionId !== id)) {
        pair.approval = id;
        pair.prompt = id;
        return;
      }
      pair.prompt = null;
      const claim = await send(pair, 'claim', { id });
      if (!valid(pair) || claim.action !== action) return;
      let text;
      try {
        text = await execute(pair, action, op === 'accept');
      } catch {
        text = 'This action could not be completed. Check the folder on your computer.';
      }
      if (!valid(pair)) return;
      await send(pair, 'finish', { id, text: excerpt(text) });
      pair.last = action;
    } finally {
      pair.busy = false;
    }
  }
  const view = (p) => ({
    state: p.state,
    device: p.device,
    dir: p.dir,
    code: p.state === 'waiting' ? p.code : undefined,
    approval: p.approval,
    last: p.last,
    running: !!p.child,
    expiresAt: new Date(p.until).toISOString(),
  });
  async function control({ op, owner, id } = {}) {
    if (op === 'folders') return folders();
    if (!owner || typeof owner !== 'string') throw new Error('Open Security to pair a computer.');
    if (op === 'close') {
      if (current?.owner === owner) close();
      return null;
    }
    if (op === 'start' && current) throw new Error('Close the existing connection first.');
    try {
      if (op === 'start') return view(await begin(id, owner));
      const pair = current;
      if (!pair || pair.owner !== owner || !valid(pair)) throw new Error('Connection ended. Start a new pairing.');
      pair.seen = now();
      guard(pair);
      if (op === 'stop') stopTest(pair);
      else await tick(pair, op, id);
      if (!valid(pair)) throw new Error('Connection ended.');
      return view(pair);
    } catch (error) {
      if (current?.owner === owner) close();
      throw error;
    }
  }
  return { control, close };
}
module.exports = { createPairHost, excerpt };
