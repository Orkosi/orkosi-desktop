'use strict';

/**
 * tool-places.js — where a coding tool is looked for when it is not on the PATH: the folders the usual installers
 * write to (npm, Homebrew, bun, pnpm, nvm's node versions, ~/.local/bin) and, for Codex, the copy the ChatGPT app
 * carries. Tried only after the PATH said no (shell-env.js which). A place counts only when it is an executable
 * regular file in a folder nobody else can write to: a program in a world-writable folder is never started.
 *
 * Known on this Mac (26 Dec 2026): ChatGPT.app ships `Contents/Resources/codex-cli/bin/codex`, a wrapper that
 * runs its CodexCLI.app; it is on nobody's PATH.
 */

const os = require('node:os');
const path = require('node:path');
const realFs = require('node:fs');

/** The paths of the platform looked at (a test on a Mac can ask about Windows). */
const pathOf = (platform) => (platform === 'win32' ? path.win32 : path.posix);

/** The folders every tool may have been installed into, most likely first. */
function usualBins({ platform, home, env }) {
  const p = pathOf(platform);
  if (platform === 'win32') {
    const appData = env.APPDATA || p.join(home, 'AppData', 'Roaming');
    const local = env.LOCALAPPDATA || p.join(home, 'AppData', 'Local');
    return [
      p.join(appData, 'npm'),
      p.join(local, 'pnpm'),
      p.join(home, '.bun', 'bin'),
      p.join(home, '.local', 'bin'),
      p.join(local, 'Programs', 'bin'),
    ];
  }
  const mac = platform === 'darwin';
  return [
    p.join(home, '.local', 'bin'),
    p.join(home, '.npm-global', 'bin'),
    p.join(home, '.bun', 'bin'),
    mac ? p.join(home, 'Library', 'pnpm') : p.join(home, '.local', 'share', 'pnpm'),
    ...(mac ? ['/opt/homebrew/bin'] : ['/home/linuxbrew/.linuxbrew/bin', p.join(home, '.linuxbrew', 'bin')]),
    '/usr/local/bin',
    ...(mac ? [] : ['/snap/bin']),
  ];
}

/** The `bin` of every node nvm keeps, newest first (a global npm install lands in the version in use). */
function nvmBins({ platform, home, fs }) {
  const p = pathOf(platform);
  const versions = p.join(home, '.nvm', 'versions', 'node');
  try {
    return fs
      .readdirSync(versions)
      .filter((v) => /^v\d+\.\d+\.\d+$/.test(v))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
      .map((v) => p.join(versions, v, 'bin'));
  } catch {
    return [];
  }
}

/** Folders one tool alone may be in, tried before the usual ones. */
function ownBins(id, { platform, home }) {
  if (id === 'codex' && platform === 'darwin') {
    const inside = ['Contents', 'Resources', 'codex-cli', 'bin'];
    return [path.posix.join('/Applications', 'ChatGPT.app', ...inside), path.posix.join(home, 'Applications', 'ChatGPT.app', ...inside)];
  }
  return [];
}

/**
 * The folders to look in for `id`, in order.
 * @param {string} id the tool (agents.js AGENTS)
 * @param {{ platform: string, home: string, env: NodeJS.ProcessEnv, fs?: typeof realFs }} o
 */
function knownPlaces(id, { platform, home, env, fs = realFs }) {
  const seen = new Set();
  return [...ownBins(id, { platform, home }), ...usualBins({ platform, home, env }), ...nvmBins({ platform, home, fs })].filter((dir) => {
    if (seen.has(dir)) return false;
    seen.add(dir);
    return true;
  });
}

const worldWritable = (stat) => (stat.mode & 0o002) !== 0;

/**
 * Whether `file` may be started from here: a regular file, executable by this user, and neither it nor its folder
 * writable by everyone. On Windows a file's mode says nothing: the folder's own place does.
 */
function startable(file, { platform, fs }) {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile()) return false;
    const dir = fs.statSync(pathOf(platform).dirname(file));
    if (!dir.isDirectory()) return false;
    if (platform === 'win32') return true;
    if (worldWritable(stat) || worldWritable(dir)) return false;
    fs.accessSync(file, realFs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * The program of a tool in one of its known places, when it is not on the PATH; null when it is nowhere.
 * @param {{ bin: string, id: string, platform?: string, home?: string, env?: NodeJS.ProcessEnv, fs?: typeof realFs }} o
 * @returns {string|null}
 */
function findKnown({ bin, id, platform = process.platform, home = os.homedir(), env = process.env, fs = realFs }) {
  const p = pathOf(platform);
  const names = platform === 'win32' ? ['.exe', '.cmd', '.bat'].map((ext) => bin + ext) : [bin];
  for (const dir of knownPlaces(id, { platform, home, env, fs })) {
    for (const name of names) {
      const file = p.join(dir, name);
      if (startable(file, { platform, fs })) return file;
    }
  }
  return null;
}

module.exports = { findKnown, knownPlaces, startable };
