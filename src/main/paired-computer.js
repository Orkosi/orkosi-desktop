'use strict';

// The remote device never supplies a path, executable, arguments or terminal input.
// Only a repository selected on this computer is eligible. An interactive local
// decision is required for every test run, even after connection approval. The one
// text a device may send is an answer into a conversation of the coding tool that
// waits for one, and only while the person allows it here (paired-chats.js).
const fs = require('node:fs');
const path = require('node:path');
const { stripVTControlCharacters } = require('node:util');
const { startTest, stopTest, stopWarning } = require('./paired-run');
const { createPairedChats, isChatAction } = require('./paired-chats');

// Porcelain includes staged, unstaged and untracked paths, even before the
// first commit. Neither view depends on HEAD or sends any file content.
const changedFiles = ['status', '--porcelain=v1', '--untracked-files=all'];
const reads = new Map([
  ['status', [...changedFiles, '--branch']],
  ['branches', ['branch', '--no-color', '--list']],
  ['history', ['log', '-20', '--no-color', '--format=%h %s']],
  ['changes', changedFiles],
]);

function excerpt(text) {
  const clean = stripVTControlCharacters(String(text))
    .replace(/[\p{Cf}]/gu, '')
    .replace(/(https?:\/\/)[^\s/]+@/gi, '$1[hidden]@')
    .replace(/-----BEGIN [^-\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-\n]*PRIVATE KEY-----|$)/gi, '[hidden]')
    .replace(/^[\s\S]*?-----END [^-\n]*PRIVATE KEY-----/i, '[hidden]')
    .replace(/\bBearer\s+\S+/gi, '[hidden]')
    .replace(/(?:password|authorization|api[_-]?key|secret|token)\s*[:=].*/gi, '[hidden]')
    .replace(/(?:gh[pousr]_|github_pat_|sk-|AKIA)[A-Za-z0-9_-]{12,}/g, '[hidden]');
  const limit = 7900;
  if (clean.length <= limit) return clean;
  const notice = '[Earlier output omitted]\n';
  const tail = clean.slice(notice.length - limit);
  const nextLine = tail.indexOf('\n') + 1;
  return notice + (nextLine && nextLine < tail.length ? tail.slice(nextLine) : tail);
}

function createPairHost({ workspaces, session, git, now = Date.now, launch = startTest, chats = null }) {
  let current = null;
  const paired = chats ? createPairedChats(chats) : null;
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
    if (
      !pair ||
      current !== pair ||
      !pair.user ||
      who() !== pair.user ||
      !Number.isFinite(pair.until) ||
      now() >= pair.until ||
      now() - pair.seen >= 15000
    )
      return false;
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
  // The host stops locally at once. The service can still hold its slot until
  // heartbeat expiry. Only disconnect is safe to retry, bound to this old token.
  async function revoke(pair) {
    if (!pair.token) return true;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (pair.user !== who()) return false;
      let timer;
      try {
        const response = await Promise.race([
          send(pair, 'disconnect'),
          new Promise((resolve) => {
            timer = setTimeout(() => resolve(null), 1500);
          }),
        ]);
        if (response?.ok === true) return true;
      } catch (error) {
        if (error.status === 404) return true;
        if (error.status && error.status < 500) return false;
      } finally {
        clearTimeout(timer);
      }
    }
    return false;
  }
  async function close() {
    const pair = current;
    if (!pair) return;
    current = null;
    clearTimeout(pair.guard);
    const [stopped, ended] = await Promise.all([stopTest(pair), revoke(pair)]);
    if (!stopped) return stopWarning;
    if (!ended) return 'Sharing stopped here. Could not confirm disconnection with Orkosi. Wait a minute before pairing again.';
    return null;
  }
  function guard(pair) {
    clearTimeout(pair.guard);
    pair.guard = setTimeout(
      () => {
        if (current === pair) close();
      },
      Math.max(1, Math.min(pair.seen + 15000, pair.until) - now()),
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
  async function execute(pair, action, allowed, more = {}) {
    if (isChatAction(action)) {
      if (!paired) throw new Error('Unknown action.');
      return paired.run(pair.id, action, { chat: more.chat, text: more.text, device: pair.device });
    }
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
      return (await stopTest(pair)) ? 'Tests stopped.' : stopWarning;
    }
    if (action === 'terminal') return pair.output || 'No test output in this session.';
    throw new Error('Unknown action.');
  }
  async function tick(pair, op, decisionId) {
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
    guard(pair);
    pair.approval = null;
    if (pair.state === 'connected' && !pair.approved) throw new Error('Connection was not approved here.');
    if (pair.state !== 'connected' || !snapshot.request) return;
    const { id, action } = snapshot.request;
    const alreadyRunning = action === 'test' && !!pair.child;
    if (action === 'test' && !alreadyRunning && (pair.prompt !== id || !(op === 'accept' || op === 'decline') || decisionId !== id)) {
      pair.approval = id;
      pair.prompt = id;
      return;
    }
    pair.prompt = null;
    const claim = await send(pair, 'claim', { id });
    if (!valid(pair) || claim.action !== action) return;
    pair.commandId = id;
    async function complete() {
      // (the claim is the one word on what was asked: the conversation and the answer come from it, never from a poll)
      let result;
      try {
        result = alreadyRunning
          ? 'Tests are already running.'
          : await execute(pair, action, op === 'accept', { chat: claim.chat, text: claim.text });
      } catch {
        result = 'This action could not be completed. Check the folder on your computer.';
      }
      if (!valid(pair) || pair.commandId !== id) return;
      const out = typeof result === 'string' ? { text: result } : result;
      const rows = Array.isArray(out.chats)
        ? out.chats.map((row) => ({ ...row, title: excerpt(row.title).slice(0, 120), question: excerpt(row.question).slice(0, 500) }))
        : null;
      const receipt = await send(pair, 'finish', { id, text: excerpt(out.text), ...(rows ? { chats: rows } : {}) });
      if (pair.commandId === id && !receipt.interrupted) pair.last = action;
    }
    // Leave the next poll free to receive Stop during a slow Git read.
    // The relay serializes claims. A replaced read may never publish over Stop.
    if (pair.child && reads.has(action)) {
      void complete().catch(() => {
        if (current === pair && pair.commandId === id) return close();
      });
      return;
    }
    await complete();
  }
  const view = (p) => ({
    state: p.state,
    device: p.device,
    dir: p.dir,
    code: p.state === 'waiting' ? p.code : undefined,
    approval: p.approval,
    last: p.last,
    warning: p.warning,
    running: !!p.child,
    expiresAt: new Date(p.until).toISOString(),
  });
  async function control({ op, owner, id } = {}) {
    if (op === 'folders') return folders();
    if (!owner || typeof owner !== 'string') throw new Error('Open Security to pair a computer.');
    if (op === 'close') {
      return current?.owner === owner ? close() : null;
    }
    if (op === 'start' && current) throw new Error('Close the existing connection first.');
    const starting = op === 'start' ? begin(id, owner) : null;
    // A reply from a closed session must not close a new session on the same page.
    const pair = current;
    try {
      if (starting) return view(await starting);
      if (!pair || pair.owner !== owner || !valid(pair)) throw new Error('Connection ended. Start a new pairing.');
      pair.seen = now();
      guard(pair);
      // Stop controls a local process. It must not wait behind network activity.
      // Other clicks received during a poll are applied once the fresh state is
      // known. tick rechecks the exact request id before acting on a decision.
      if (op === 'stop') await stopTest(pair);
      else {
        while (pair.busy) await pair.busy;
        if (!valid(pair)) throw new Error('Connection ended.');
        pair.busy = tick(pair, op, id);
        try {
          await pair.busy;
        } finally {
          pair.busy = null;
        }
      }
      if (!valid(pair)) throw new Error('Connection ended.');
      return view(pair);
    } catch (error) {
      if (current === pair && pair?.owner === owner) {
        const warning = await close();
        if (warning) throw new Error(warning, { cause: error });
      }
      throw error;
    }
  }
  return { control, close };
}
module.exports = { createPairHost, excerpt };
