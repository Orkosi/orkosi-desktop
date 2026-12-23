'use strict';

/**
 * shell-env.js — the PATH the person's own terminal has. An app opened from the Dock or a launcher starts with the
 * system's short PATH, where `claude`, `codex` or `git` installed by Homebrew, npm or an installer are not found.
 * The PATH is read once from the person's login shell and merged with the usual install folders.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');

const MARK = '__ORKOSI_PATH__';
const isWindows = process.platform === 'win32';

/** Folders tools install themselves into, added after the shell's own. */
function usualFolders(home = os.homedir()) {
  if (isWindows) {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    return [path.join(appData, 'npm'), path.join(home, '.local', 'bin'), path.join(local, 'Programs', 'Git', 'cmd')];
  }
  return [
    path.join(home, '.local', 'bin'),
    path.join(home, '.npm-global', 'bin'),
    path.join(home, '.bun', 'bin'),
    path.join(home, '.cargo', 'bin'),
    path.join(home, '.opencode', 'bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    '/usr/bin',
    '/bin',
  ];
}

/** One PATH out of several, first mention wins. */
function mergePaths(...lists) {
  const seen = new Set();
  const out = [];
  for (const list of lists) {
    for (const dir of String(list || '').split(path.delimiter)) {
      if (dir && !seen.has(dir)) {
        seen.add(dir);
        out.push(dir);
      }
    }
  }
  return out.join(path.delimiter);
}

/** The PATH of the person's login shell; '' when it cannot be read (the usual folders still apply). */
function readShellPath({ shell = process.env.SHELL, timeout = 6000 } = {}) {
  if (isWindows || !shell) return Promise.resolve('');
  return new Promise((resolve) => {
    execFile(shell, ['-ilc', `printf '${MARK}%s${MARK}' "$PATH"`], { timeout, encoding: 'utf8' }, (_err, stdout) => {
      const match = new RegExp(`${MARK}(.*?)${MARK}`, 's').exec(String(stdout || ''));
      resolve(match ? match[1].trim() : '');
    });
  });
}

let cached = null;
/** @returns {Promise<string>} */
function resolvePath() {
  // a test run names the folders its stand-in tools live in, and nothing of the person's own PATH is read
  if (process.env.ORKOSI_DESKTOP_TOOL_PATH) return Promise.resolve(process.env.ORKOSI_DESKTOP_TOOL_PATH);
  if (!cached) {
    cached = readShellPath().then((fromShell) => mergePaths(fromShell, process.env.PATH, usualFolders().join(path.delimiter)));
  }
  return cached;
}

/**
 * The full path of a command on a PATH, or null.
 * @param {string} bin @param {string} searchPath
 */
function which(bin, searchPath) {
  const exts = isWindows ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : [''];
  for (const dir of String(searchPath || '').split(path.delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const file = path.join(dir, bin + ext.toLowerCase());
      try {
        fs.accessSync(file, isWindows ? fs.constants.F_OK : fs.constants.X_OK);
        if (fs.statSync(file).isFile()) return file;
      } catch {
        /* not here */
      }
    }
  }
  return null;
}

// what every child process also gets, as the app is set up now (the account of a coding tool: accounts.js)
let always = () => ({});
/** @param {() => Record<string, string>} more asked each time a child process is given its environment */
function alwaysIn(more) {
  always = more;
}

/** The environment a child process of this app gets: the person's PATH, and no Electron leftovers. */
async function childEnv(extra = {}) {
  const env = { ...process.env, PATH: await resolvePath(), ...always(), ...extra };
  for (const name of Object.keys(env)) {
    if (/^(ELECTRON_|ORIGINAL_XDG_|CHROME_)/.test(name) || name === 'NODE_OPTIONS') delete env[name];
  }
  return env;
}

module.exports = { resolvePath, which, childEnv, alwaysIn, mergePaths, usualFolders, readShellPath };
