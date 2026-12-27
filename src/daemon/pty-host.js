'use strict';

/**
 * pty-host.js — the terminals' own process. The app starts it detached (Electron's binary run as plain Node) and
 * talks to it over a socket only this user can open; the terminals belong to it, so a coding tool keeps working
 * while the app is closed and its terminal is back, screen and all, when the app opens again.
 *
 *   node pty-host.js --dir <the app's data folder>
 *
 * One line of JSON per message. From the app: hello, spawn, write, resize, kill, meta, snapshot, list, shutdown.
 * To the app: ready, spawned, failed, data, exit, snapshot, list.
 *
 * It ends by itself when no app is connected and no terminal is alive, so nothing is left behind.
 * The idea (a detached host that owns the terminals and replays their screen) is Orca's; see NOTICE.md.
 */

const net = require('node:net');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const PROTOCOL = 1;
const KEEP_BYTES = 400 * 1024;
const MAX_SESSIONS = 64;
const GRACE_MS = 3000;

const stateFile = (dir) => path.join(dir, 'pty-host.json');

/** Where the host listens for one data folder: a pipe on Windows, a socket in the user's own temp folder elsewhere. */
function endpointOf(dir) {
  const name = `orkosi-pty-${crypto.createHash('sha1').update(path.resolve(dir)).digest('hex').slice(0, 16)}`;
  return process.platform === 'win32' ? `\\\\.\\pipe\\${name}` : path.join(os.tmpdir(), `${name}.sock`);
}

/** What the screen of a terminal looks like now: a headless xterm when it loads, else the last output as it came. */
function makeScreen(cols, rows) {
  try {
    const { Terminal } = require('@xterm/headless');
    const { SerializeAddon } = require('@xterm/addon-serialize');
    const term = new Terminal({ cols, rows, scrollback: 5000, allowProposedApi: true });
    const addon = new SerializeAddon();
    term.loadAddon(addon);
    return {
      write: (data) => term.write(data),
      resize: (c, r) => term.resize(c, r),
      // an empty write is answered once everything before it is on the screen
      snapshot: () => new Promise((resolve) => term.write('', () => resolve(addon.serialize({ scrollback: 2000 })))),
      dispose: () => term.dispose(),
    };
  } catch {
    let kept = '';
    return {
      write: (data) => {
        kept = (kept + data).slice(-KEEP_BYTES);
      },
      resize: () => {},
      snapshot: async () => kept,
      dispose: () => {},
    };
  }
}

/**
 * @param {{ dir: string, version?: string, pty?: () => any, onIdle?: () => void, graceMs?: number }} opts
 */
function createHost({ dir, version = '0', pty = () => require('@lydell/node-pty'), onIdle = () => {}, graceMs = GRACE_MS }) {
  const token = crypto.randomBytes(24).toString('hex');
  /** @type {Map<string, any>} */
  const sessions = new Map();
  /** @type {Set<import('node:net').Socket>} */
  const clients = new Set();
  let idleTimer = null;
  let closed = false;

  const describe = (s) => ({ id: s.id, meta: s.meta, cols: s.cols, rows: s.rows, alive: s.alive, exitCode: s.exitCode, pid: s.pid });
  const send = (socket, msg) => {
    if (!socket.destroyed) socket.write(`${JSON.stringify(msg)}\n`);
  };
  const broadcast = (msg) => {
    for (const c of clients) send(c, msg);
  };

  function forget(id) {
    const s = sessions.get(id);
    if (!s) return;
    if (s.alive) {
      try {
        s.proc.kill();
      } catch {
        /* already gone */
      }
    }
    s.screen.dispose();
    sessions.delete(id);
  }

  /** Nobody is connected: ended terminals have no reader, and with none alive there is nothing to keep. */
  function settle() {
    clearTimeout(idleTimer);
    if (closed || clients.size > 0) return;
    idleTimer = setTimeout(() => {
      if (clients.size > 0) return;
      for (const s of [...sessions.values()]) if (!s.alive) forget(s.id);
      if (sessions.size === 0) onIdle();
    }, graceMs);
  }

  function spawn(socket, msg) {
    const id = String(msg.id || '');
    if (!/^[\w-]{8,64}$/.test(id) || sessions.has(id)) return send(socket, { t: 'failed', id, message: 'That terminal id is not usable.' });
    if (sessions.size >= MAX_SESSIONS) return send(socket, { t: 'failed', id, message: 'Too many terminals are open.' });
    const cols = Math.max(20, msg.cols | 0 || 100);
    const rows = Math.max(5, msg.rows | 0 || 30);
    let proc;
    try {
      proc = pty().spawn(String(msg.file), Array.isArray(msg.args) ? msg.args.map(String) : [], {
        name: 'xterm-256color',
        cols,
        rows,
        cwd: msg.cwd ? String(msg.cwd) : undefined,
        env: msg.env && typeof msg.env === 'object' ? msg.env : process.env,
      });
    } catch (err) {
      return send(socket, { t: 'failed', id, message: err.message });
    }
    // `n` counts the pieces of output: a screen copy says which piece it ends with, so no reader shows one twice
    const s = {
      id,
      proc,
      // ConPTY sets the child pid asynchronously when its pipes are connected.
      get pid() {
        return proc.pid;
      },
      meta: msg.meta || {},
      cols,
      rows,
      alive: true,
      exitCode: null,
      n: 0,
      screen: makeScreen(cols, rows),
    };
    sessions.set(id, s);
    proc.onData((data) => {
      s.n += 1;
      s.screen.write(data);
      broadcast({ t: 'data', id, data, n: s.n });
    });
    proc.onExit(({ exitCode }) => {
      s.alive = false;
      s.exitCode = exitCode ?? null;
      broadcast({ t: 'exit', id, exitCode: s.exitCode });
      settle();
    });
    return send(socket, { t: 'spawned', id, pid: proc.pid });
  }

  function handle(socket, msg) {
    const s = msg.id ? sessions.get(String(msg.id)) : null;
    switch (msg.t) {
      case 'spawn':
        return spawn(socket, msg);
      case 'write':
        if (s?.alive) s.proc.write(String(msg.data));
        return undefined;
      case 'resize': {
        if (!s?.alive) return undefined;
        s.cols = Math.max(20, msg.cols | 0);
        s.rows = Math.max(5, msg.rows | 0);
        try {
          s.proc.resize(s.cols, s.rows);
          s.screen.resize(s.cols, s.rows);
        } catch {
          /* the process ended between the check and the call */
        }
        return undefined;
      }
      case 'kill':
        return forget(String(msg.id));
      case 'meta':
        if (s && msg.meta && typeof msg.meta === 'object') s.meta = { ...s.meta, ...msg.meta };
        return undefined;
      case 'snapshot':
        if (!s) return send(socket, { t: 'snapshot', rid: msg.rid, id: msg.id, data: '', n: 0 });
        return ((n) => s.screen.snapshot().then((data) => send(socket, { t: 'snapshot', rid: msg.rid, id: s.id, data, n })))(s.n);
      case 'list':
        return send(socket, { t: 'list', rid: msg.rid, sessions: [...sessions.values()].map(describe) });
      case 'shutdown':
        for (const id of [...sessions.keys()]) forget(id);
        send(socket, { t: 'bye', rid: msg.rid });
        return setImmediate(onIdle);
      default:
        return undefined;
    }
  }

  const server = net.createServer((socket) => {
    let known = false;
    let rest = '';
    socket.setEncoding('utf8');
    socket.on('data', (chunk) => {
      rest += chunk;
      let at;
      while ((at = rest.indexOf('\n')) >= 0) {
        const line = rest.slice(0, at);
        rest = rest.slice(at + 1);
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          return socket.destroy();
        }
        if (!known) {
          // the first line proves the caller could read this user's own file
          const given = Buffer.from(String(msg.token || ''));
          if (msg.t !== 'hello' || given.length !== token.length || !crypto.timingSafeEqual(given, Buffer.from(token))) {
            return socket.destroy();
          }
          known = true;
          clients.add(socket);
          clearTimeout(idleTimer);
          send(socket, { t: 'ready', protocol: PROTOCOL, version, pid: process.pid, sessions: [...sessions.values()].map(describe) });
        } else {
          handle(socket, msg);
        }
      }
      if (rest.length > 8 * 1024 * 1024) socket.destroy(); // a line that never ends
      return undefined;
    });
    const gone = () => {
      if (clients.delete(socket)) settle();
    };
    socket.on('close', gone);
    socket.on('error', gone);
  });

  return {
    token,
    sessions,
    /** Listens, then writes where and with which word the app finds it. */
    listen() {
      const endpoint = endpointOf(dir);
      if (process.platform !== 'win32') fs.rmSync(endpoint, { force: true });
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(endpoint, () => {
          if (process.platform !== 'win32') fs.chmodSync(endpoint, 0o600);
          fs.mkdirSync(dir, { recursive: true });
          const tmp = `${stateFile(dir)}.${process.pid}`;
          fs.writeFileSync(tmp, JSON.stringify({ endpoint, token, pid: process.pid, protocol: PROTOCOL, version }), { mode: 0o600 });
          fs.renameSync(tmp, stateFile(dir));
          settle(); // an app that never connects leaves nothing running
          resolve({ endpoint });
        });
      });
    },
    close() {
      if (closed) return;
      closed = true;
      clearTimeout(idleTimer);
      for (const id of [...sessions.keys()]) forget(id);
      for (const c of clients) c.destroy();
      server.close();
      try {
        const now = JSON.parse(fs.readFileSync(stateFile(dir), 'utf8'));
        if (now.pid === process.pid) fs.rmSync(stateFile(dir), { force: true });
      } catch {
        /* no file: nothing to tidy */
      }
      if (process.platform !== 'win32') fs.rmSync(endpointOf(dir), { force: true });
    },
  };
}

if (require.main === module) {
  const at = process.argv.indexOf('--dir');
  const dir = at > 0 ? process.argv[at + 1] : null;
  if (!dir) {
    process.stderr.write('pty-host: --dir <folder> is required\n');
    process.exit(2);
  }
  const versionAt = process.argv.indexOf('--version-of-app');
  // its own errors, kept beside the app's log in the data folder (the home folder written as ~), for the export
  const { createLogFile } = require('./log-file');
  const home = os.homedir();
  const log = createLogFile({
    dir: path.join(dir, 'logs'),
    name: 'terminals',
    maxBytes: 256 * 1024,
    keep: 2,
    clean: (text) => (home.length > 3 ? text.split(home).join('~') : text),
  });
  const said = (err) => ({
    message: err?.message || String(err),
    stack: typeof err?.stack === 'string' ? err.stack.split('\n').slice(0, 14).join('\n') : null,
  });
  process.on('uncaughtException', (err) => {
    log.write({ level: 'error', source: 'terminals', message: 'The terminals’ process stopped on an error.', detail: said(err) });
    process.stderr.write(`pty-host: ${err?.message || err}\n`);
    process.exit(1);
  });
  process.on('unhandledRejection', (reason) =>
    log.write({ level: 'error', source: 'terminals', message: 'An unanswered error.', detail: said(reason) }),
  );
  log.write({ level: 'info', source: 'terminals', message: 'The terminals’ process started.', detail: { pid: process.pid } });
  function finish() {
    host.close();
    if (process.platform !== 'win32') process.exit(0);
    // ConPTY asks a helper process to end all the programs on the console. Exit naturally
    // after that child and the streams finish. Bound a stuck helper beyond its own 5s deadline.
    setTimeout(() => process.exit(0), 6000).unref();
  }
  const host = createHost({
    dir,
    version: versionAt > 0 ? process.argv[versionAt + 1] : '0',
    onIdle: finish,
  });
  // the app that started it may be gone: its signals are not this process's
  process.on('SIGHUP', () => {});
  process.on('SIGTERM', finish);
  // one host per data folder: when one already answers there, this one has nothing to do
  const probe = net.connect(endpointOf(dir));
  const start = () => {
    probe.destroy();
    host.listen().catch((err) => {
      process.stderr.write(`pty-host: ${err.message}\n`);
      process.exit(1);
    });
  };
  probe.setTimeout(1000, start);
  probe.once('error', start);
  probe.once('connect', () => process.exit(0));
}

module.exports = { createHost, endpointOf, stateFile, PROTOCOL };
