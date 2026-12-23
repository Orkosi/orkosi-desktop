'use strict';

/**
 * pty-client.js — the app's side of the terminals' own process (src/daemon/pty-host.js). It finds the host of this
 * data folder or starts one, and gives terminals.js the same four things node-pty gives it (onData, onExit, write,
 * resize, kill), so a terminal does not know whether it lives in the app or in the host.
 *
 * When no host can be reached the app falls back to terminals of its own: they work, they just end with the app.
 */

const net = require('node:net');
const fs = require('node:fs');
const { spawn: spawnProcess } = require('node:child_process');
const { stateFile, PROTOCOL } = require('../daemon/pty-host');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function readState(dir) {
  try {
    const state = JSON.parse(fs.readFileSync(stateFile(dir), 'utf8'));
    return state && typeof state.endpoint === 'string' && typeof state.token === 'string' ? state : null;
  } catch {
    return null;
  }
}

/** One try: the host of `dir` answers `ready`, or null. */
function dial(dir, timeoutMs = 1500) {
  const state = readState(dir);
  if (!state) return Promise.resolve(null);
  return new Promise((resolve) => {
    const socket = net.connect(state.endpoint);
    let rest = '';
    const fail = () => {
      socket.destroy();
      resolve(null);
    };
    const timer = setTimeout(fail, timeoutMs);
    socket.setEncoding('utf8');
    socket.once('error', fail);
    socket.once('connect', () => socket.write(`${JSON.stringify({ t: 'hello', token: state.token })}\n`));
    const first = (chunk) => {
      rest += chunk;
      const at = rest.indexOf('\n');
      if (at < 0) return;
      clearTimeout(timer);
      socket.off('data', first);
      socket.off('error', fail);
      try {
        resolve({ socket, ready: JSON.parse(rest.slice(0, at)), rest: rest.slice(at + 1) });
      } catch {
        fail();
      }
    };
    socket.on('data', first);
    socket.once('close', () => {
      clearTimeout(timer);
      resolve(null);
    });
  });
}

/**
 * @param {{ dir: string, entry: string, execPath?: string, version?: string, waitMs?: number,
 *   launch?: (execPath: string, args: string[], dir: string) => void }} opts
 * @returns {Promise<null | ReturnType<typeof wrap>>} null when no host could be reached or started
 */
async function connectPtyHost({ dir, entry, execPath = process.execPath, version = '0', waitMs = 6000, launch = launchHost }) {
  let link = await dial(dir);
  if (link && link.ready.protocol !== PROTOCOL) {
    // a host of another version of the app speaks other words: it ends (with its terminals) and a new one starts
    link.socket.write(`${JSON.stringify({ t: 'shutdown' })}\n`);
    await sleep(400);
    link.socket.destroy();
    link = null;
  }
  if (!link) {
    try {
      launch(execPath, [entry, '--dir', dir, '--version-of-app', version], dir);
    } catch {
      return null;
    }
    const until = Date.now() + waitMs;
    while (!link && Date.now() < until) {
      await sleep(120);
      link = await dial(dir, 800);
    }
  }
  return link ? wrap(link) : null;
}

/** Electron's own binary run as plain Node, cut loose from the app so it outlives it. */
function launchHost(execPath, args, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const child = spawnProcess(execPath, args, {
    cwd: dir,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  });
  child.unref();
}

function wrap({ socket, ready, rest: left }) {
  /** @type {Map<string, { data: Function[], exit: Function[] }>} */
  const procs = new Map();
  /** @type {Map<number, (msg: any) => void>} */
  const waiting = new Map();
  let rid = 0;
  let open = true;
  const send = (msg) => {
    if (open) socket.write(`${JSON.stringify(msg)}\n`);
  };
  const ask = (msg, timeoutMs = 4000) =>
    new Promise((resolve) => {
      const id = ++rid;
      const timer = setTimeout(() => {
        waiting.delete(id);
        resolve(null);
      }, timeoutMs);
      waiting.set(id, (answer) => {
        clearTimeout(timer);
        resolve(answer);
      });
      send({ ...msg, rid: id });
    });

  function receive(msg) {
    if (msg.rid && waiting.has(msg.rid)) {
      const done = waiting.get(msg.rid);
      waiting.delete(msg.rid);
      return done(msg);
    }
    const p = msg.id ? procs.get(msg.id) : null;
    if (!p) return undefined;
    if (msg.t === 'data') for (const cb of p.data) cb(msg.data, msg.n);
    else if (msg.t === 'exit' || msg.t === 'failed') {
      if (msg.t === 'failed') for (const cb of p.data) cb(`\r\n${msg.message}\r\n`);
      for (const cb of p.exit) cb({ exitCode: msg.t === 'failed' ? 1 : msg.exitCode });
      procs.delete(msg.id);
    } else if (msg.t === 'spawned') p.pid = msg.pid;
    return undefined;
  }

  let rest = '';
  const feed = (chunk) => {
    rest += chunk;
    let at;
    while ((at = rest.indexOf('\n')) >= 0) {
      const line = rest.slice(0, at);
      rest = rest.slice(at + 1);
      try {
        receive(JSON.parse(line));
      } catch {
        /* a broken line: the next one stands on its own */
      }
    }
  };
  socket.on('data', feed);
  if (left) feed(left);
  socket.on('error', () => {});
  socket.on('close', () => {
    open = false;
    // the host is gone, and its terminals with it
    for (const [id, p] of procs) {
      for (const cb of p.exit) cb({ exitCode: null });
      procs.delete(id);
    }
    for (const done of waiting.values()) done(null);
    waiting.clear();
  });

  /** What terminals.js holds for one terminal: node-pty's shape. */
  function handleOf(id) {
    const p = { data: [], exit: [], pid: null };
    procs.set(id, p);
    return {
      get pid() {
        return p.pid;
      },
      onData: (cb) => p.data.push(cb),
      onExit: (cb) => p.exit.push(cb),
      write: (data) => send({ t: 'write', id, data: String(data) }),
      resize: (cols, rows) => send({ t: 'resize', id, cols, rows }),
      kill: () => {
        send({ t: 'kill', id });
        procs.delete(id);
      },
    };
  }

  return {
    pid: ready.pid,
    version: ready.version,
    /** The terminals the host already had when the app connected. */
    sessions: /** @type {any[]} */ (ready.sessions || []),
    connected: () => open,
    /** node-pty's `spawn`: the terminal's id is the one terminals.js chose (`ORKOSI_TERMINAL_ID`). */
    pty: {
      spawn(file, args, opts) {
        const id = String(opts.env?.ORKOSI_TERMINAL_ID || '');
        const handle = handleOf(id);
        send({ t: 'spawn', id, file, args, cwd: opts.cwd, env: opts.env, cols: opts.cols, rows: opts.rows, meta: opts.meta || {} });
        return handle;
      },
    },
    /** A terminal the host kept: the same handle a spawn gives. */
    attach: (id) => handleOf(id),
    /** The screen of a terminal as it is now, and the number of the last piece of output it holds. */
    snapshot: async (id) => {
      const answer = await ask({ t: 'snapshot', id });
      return { data: answer?.data || '', n: answer?.n || 0 };
    },
    list: async () => (await ask({ t: 'list' }))?.sessions || [],
    setMeta: (id, meta) => send({ t: 'meta', id, meta }),
    forget: (id) => send({ t: 'kill', id }),
    /** Ends every terminal and the host. */
    shutdown: async () => {
      await ask({ t: 'shutdown' }, 2000);
      socket.destroy();
    },
    /** Leaves: the terminals go on in the host. */
    close: () => {
      open = false;
      socket.end();
    },
  };
}

module.exports = { connectPtyHost, readState };
