'use strict';

/**
 * ports.js — the ports the programs of a folder listen on: the site a coding tool started, a server a script runs.
 * Each is a place the preview can open, and a program that can be stopped from here.
 *
 * The system is asked which programs listen (`lsof` on macOS, `ss` on Linux, then where each one runs), and a
 * program belongs to the folder it runs in: its working folder is the folder, or inside it. Nothing is asked of
 * the programs themselves and no port is tried. On Windows the system does not say where a program runs without
 * more than the app is allowed, so the list is not offered there.
 * The way of finding them (the listeners first, then the working folder of each, and the folder as the owner)
 * follows Orca's ports panel (stablyai/orca, MIT: NOTICE.md); the code is this app's own.
 */

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

// where a program listens so that this computer reaches it as localhost
const HERE = new Set(['*', '0.0.0.0', '127.0.0.1', 'localhost', '::', '::1', '[::]', '[::1]']);
const MOST = 40;

/** One listener from an address as the system writes it ("*:5173", "127.0.0.1:5173", "[::1]:5173"). */
function placeOf(name) {
  const found = /^(.*):(\d{1,5})$/.exec(String(name).trim());
  if (!found) return null;
  const port = Number(found[2]);
  if (!HERE.has(found[1]) || port < 1 || port > 65535) return null;
  return port;
}

/** What `lsof -nP -iTCP -sTCP:LISTEN -F pcn` says: a program (p, c), then each address it listens on (n). */
function listenersOfLsof(out) {
  const found = [];
  let pid = null;
  let command = '';
  for (const line of String(out || '').split('\n')) {
    const rest = line.slice(1);
    if (line[0] === 'p') {
      pid = /^\d+$/.test(rest) ? Number(rest) : null;
      command = '';
    } else if (line[0] === 'c') command = rest.trim();
    else if (line[0] === 'n' && pid) {
      const port = placeOf(rest.replace(/ \(LISTEN\)$/, ''));
      if (port) found.push({ pid, command, port });
    }
  }
  return found;
}

/** What `lsof -a -p <pids> -d cwd -Fn` says: where each program runs. @returns {Map<number, string>} */
function foldersOfLsof(out) {
  const found = new Map();
  let pid = null;
  for (const line of String(out || '').split('\n')) {
    if (line[0] === 'p') pid = /^\d+$/.test(line.slice(1)) ? Number(line.slice(1)) : null;
    else if (line[0] === 'n' && pid && line[1] === '/') found.set(pid, line.slice(1));
  }
  return found;
}

/** What `ss -H -ltnp` says on Linux: one listener a line, with the program that holds it when it is the person's own. */
function listenersOfSs(out) {
  const found = [];
  for (const line of String(out || '').split('\n')) {
    const fields = line.trim().split(/\s+/);
    if (fields.length < 5) continue;
    const port = placeOf(fields[3].replace(/%[^:\]]+/, ''));
    const who = /users:\(\("([^"]*)",pid=(\d+)/.exec(line);
    if (port && who) found.push({ pid: Number(who[2]), command: who[1], port });
  }
  return found;
}

/**
 * Linux names a listener by its first thread, and Node (23 and later) calls that thread "MainThread": every plain
 * Node server would be listed under a name that says nothing. For such a name the program's own file says it
 * (/proc/<pid>/exe → "node"). A name a program gave itself ("next-server") stays.
 */
const SAYS_NOTHING = new Set(['MainThread']);
/** @param {string} said what ss said @param {string|null|undefined} file the program's file, when it could be read */
const nameOf = (said, file) => {
  if (!SAYS_NOTHING.has(said) || !file) return said;
  return path.posix.basename(String(file).replace(/ \(deleted\)$/, '')) || said;
};

const inside = (dir, folder) => folder === dir || folder.startsWith(dir.endsWith(path.sep) ? dir : dir + path.sep);
const real = (dir) => {
  try {
    return fs.realpathSync(dir);
  } catch {
    return null;
  }
};

/**
 * @param {{ env: () => Promise<NodeJS.ProcessEnv>, platform?: string, run?: typeof execFile, own?: number,
 *   folderOf?: (pid: number) => Promise<string|null>, fileOf?: (pid: number) => Promise<string|null>,
 *   end?: (pid: number) => void }} deps
 *   `own`: the app itself, never listed; `folderOf`: where a program runs, on Linux; `fileOf`: the program's own
 *   file, on Linux (asked only when the name ss gave says nothing); `end`: asks a program to stop
 */
function createPorts({
  env,
  platform = process.platform,
  run = execFile,
  own = process.pid,
  folderOf = (pid) => fs.promises.readlink(`/proc/${pid}/cwd`).catch(() => null),
  fileOf = (pid) => fs.promises.readlink(`/proc/${pid}/exe`).catch(() => null),
  end = (pid) => process.kill(pid, 'SIGTERM'),
}) {
  const supported = platform === 'darwin' || platform === 'linux';
  const shown = new Map(); // folder → Map(port → pid), as the last list of the folder showed it
  let scanning = null;

  /** Runs one of the system's own tools; what it wrote even when it ended with "nothing found". */
  const ask = async (file, args) => {
    const childEnv = { ...(await env()), LC_ALL: 'C' };
    return new Promise((resolve, reject) => {
      run(file, args, { env: childEnv, timeout: 6000, encoding: 'utf8', maxBuffer: 4 << 20 }, (err, stdout) => {
        if (err && (err.code === 'ENOENT' || err.killed)) return reject(err);
        resolve(String(stdout || ''));
      });
    });
  };
  const lsof = () => (fs.existsSync('/usr/sbin/lsof') ? '/usr/sbin/lsof' : 'lsof');

  /** Every program that listens here, with the folder it runs in. */
  async function scanNow() {
    if (platform === 'linux') {
      let listeners;
      try {
        listeners = listenersOfSs(await ask('ss', ['-H', '-ltnp']));
      } catch {
        listeners = null; // a system without ss: lsof says the same, when it is there
      }
      if (listeners) {
        const folders = new Map();
        const files = new Map();
        for (const l of listeners) {
          if (!folders.has(l.pid)) folders.set(l.pid, await folderOf(l.pid));
          if (SAYS_NOTHING.has(l.command) && !files.has(l.pid)) files.set(l.pid, await fileOf(l.pid));
        }
        return listeners.map((l) => ({ ...l, command: nameOf(l.command, files.get(l.pid)), folder: folders.get(l.pid) || null }));
      }
    }
    // -b -w: never wait on a disk that does not answer
    const listeners = listenersOfLsof(await ask(lsof(), ['-b', '-w', '-nP', '-iTCP', '-sTCP:LISTEN', '-F', 'pcn']));
    const pids = [...new Set(listeners.map((l) => l.pid))].filter((pid) => pid !== own);
    if (!pids.length) return [];
    const folders = foldersOfLsof(await ask(lsof(), ['-b', '-w', '-a', '-p', pids.join(','), '-d', 'cwd', '-Fn']));
    return listeners.map((l) => ({ ...l, folder: folders.get(l.pid) || null }));
  }
  const scan = () => {
    scanning ||= scanNow().finally(() => {
      scanning = null;
    });
    return scanning;
  };

  /** The listeners of one folder: not those of a folder inside it that is a place of work of its own. */
  async function listed(dir, others, fresh = false) {
    const at = real(dir);
    if (!at) return [];
    const deeper = others.map(real).filter((o) => o && o !== at && inside(at, o));
    const seen = new Set();
    const out = [];
    // (before a program is stopped the system is asked anew: never the answer of a look that was already on its way)
    for (const l of await (fresh ? scanNow() : scan())) {
      if (l.pid === own || !l.folder || seen.has(l.port)) continue;
      const folder = real(l.folder) || l.folder;
      if (!inside(at, folder) || deeper.some((o) => inside(o, folder))) continue;
      seen.add(l.port);
      out.push({ port: l.port, pid: l.pid, command: l.command.slice(0, 60) });
    }
    return out.sort((a, b) => a.port - b.port).slice(0, MOST);
  }

  return {
    supported,
    /**
     * The ports the programs of a folder listen on.
     * @param {string} dir @param {string[]} [others] the other folders the app knows
     * @returns {Promise<{ supported: boolean, ports: { port: number, pid: number, command: string }[], why?: string }>}
     */
    async of(dir, others = []) {
      if (!supported) return { supported: false, ports: [] };
      try {
        const ports = await listed(dir, others);
        shown.set(dir, new Map(ports.map((p) => [p.port, p.pid])));
        return { supported: true, ports };
      } catch {
        shown.delete(dir);
        return { supported: true, ports: [], why: 'The system did not say which programs listen.' };
      }
    },
    /** Whether the last list of the folder showed that port. */
    has: (dir, port) => Boolean(shown.get(dir)?.has(Number(port))),
    /**
     * Asks the program that listens on a port of the folder to stop: only one the folder's last list showed, and
     * only while it is still the same program, on that port, in that folder.
     */
    async stop(dir, port, others = []) {
      const pid = shown.get(dir)?.get(Number(port));
      if (!pid) throw new Error('That port is not in the list any more: look again.');
      const now = (await listed(dir, others, true)).find((p) => p.port === Number(port));
      if (!now || now.pid !== pid) throw new Error('That program is gone already.');
      end(pid);
      shown.get(dir)?.delete(Number(port));
      return true;
    },
  };
}

module.exports = { createPorts, listenersOfLsof, foldersOfLsof, listenersOfSs, placeOf, nameOf };
