'use strict';

/**
 * tool-places.test.js — a coding tool that is not on the PATH is looked for in the places its installers use
 * (main/tool-places.js), on a file system invented for the test: Codex inside the ChatGPT app on a Mac, a global
 * npm install under nvm, a Windows `.cmd`; never a file that cannot run, never one in a folder everyone can write
 * to. The path found is the one detectAgents answers, so the tool is started and asked for its models from it.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { findKnown, knownPlaces, startable } = require('../src/main/tool-places');
const { detectAgents } = require('../src/main/agents');

/** A file system of a few entries: { '/a/b': { dir: true, mode }, '/a/b/c': { mode } }. */
function fakeFs(entries) {
  const stat = (p) => {
    const e = entries[p];
    if (!e) {
      const err = new Error(`ENOENT: ${p}`);
      err.code = 'ENOENT';
      throw err;
    }
    return { isFile: () => !e.dir, isDirectory: () => Boolean(e.dir), mode: e.mode ?? (e.dir ? 0o755 : 0o755) };
  };
  return {
    statSync: stat,
    accessSync: (p, how) => {
      const e = stat(p);
      if (how && (e.mode & 0o111) === 0) throw new Error(`EACCES: ${p}`);
    },
    readdirSync: (p) => {
      if (!entries[p]?.dir) throw new Error(`ENOENT: ${p}`);
      const prefix = `${p}/`;
      return Object.keys(entries)
        .filter((k) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/'))
        .map((k) => k.slice(prefix.length));
    },
  };
}

const HOME = '/Users/me';
const CHATGPT = '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin';

test('Codex that is only inside the ChatGPT app is found there on a Mac, and nowhere else', () => {
  const fs = fakeFs({
    [CHATGPT]: { dir: true },
    [`${CHATGPT}/codex`]: { mode: 0o755 },
  });
  assert.equal(findKnown({ bin: 'codex', id: 'codex', platform: 'darwin', home: HOME, env: {}, fs }), `${CHATGPT}/codex`);
  // the same copy in the person's own Applications folder
  const own = `${HOME}/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin`;
  const mine = fakeFs({ [own]: { dir: true }, [`${own}/codex`]: { mode: 0o755 } });
  assert.equal(findKnown({ bin: 'codex', id: 'codex', platform: 'darwin', home: HOME, env: {}, fs: mine }), `${own}/codex`);
  // the ChatGPT app is a Mac thing: on Linux the same folder is not even looked at
  assert.equal(findKnown({ bin: 'codex', id: 'codex', platform: 'linux', home: HOME, env: {}, fs }), null);
  assert.ok(!knownPlaces('codex', { platform: 'linux', home: HOME, env: {}, fs }).some((d) => d.includes('ChatGPT')));
  // another tool is not looked for inside the ChatGPT app
  assert.ok(!knownPlaces('claude', { platform: 'darwin', home: HOME, env: {}, fs }).some((d) => d.includes('ChatGPT')));
});

test('the usual install folders: npm, Homebrew, bun, pnpm, nvm (newest node first), per platform', () => {
  const fs = fakeFs({
    [`${HOME}/.nvm/versions/node`]: { dir: true },
    [`${HOME}/.nvm/versions/node/v22.1.0`]: { dir: true },
    [`${HOME}/.nvm/versions/node/v24.22.3`]: { dir: true },
    [`${HOME}/.nvm/versions/node/v24.22.3/bin`]: { dir: true },
    [`${HOME}/.nvm/versions/node/v24.22.3/bin/gemini`]: { mode: 0o755 },
  });
  const mac = knownPlaces('gemini', { platform: 'darwin', home: HOME, env: {}, fs });
  assert.deepEqual(mac.slice(0, 6), [
    `${HOME}/.local/bin`,
    `${HOME}/.npm-global/bin`,
    `${HOME}/.bun/bin`,
    `${HOME}/Library/pnpm`,
    '/opt/homebrew/bin',
    '/usr/local/bin',
  ]);
  assert.deepEqual(mac.slice(-2), [`${HOME}/.nvm/versions/node/v24.22.3/bin`, `${HOME}/.nvm/versions/node/v22.1.0/bin`]);
  assert.equal(
    findKnown({ bin: 'gemini', id: 'gemini', platform: 'darwin', home: HOME, env: {}, fs }),
    `${HOME}/.nvm/versions/node/v24.22.3/bin/gemini`,
  );
  const linux = knownPlaces('gemini', { platform: 'linux', home: HOME, env: {}, fs });
  assert.ok(linux.includes('/home/linuxbrew/.linuxbrew/bin') && linux.includes('/snap/bin') && !linux.includes('/opt/homebrew/bin'));
  // Windows: npm's folder under AppData, and the program is a .cmd or .exe
  const win = fakeFs({
    'C:\\Users\\me\\AppData\\Roaming\\npm': { dir: true },
    'C:\\Users\\me\\AppData\\Roaming\\npm\\codex.cmd': { mode: 0o644 },
  });
  const env = { APPDATA: 'C:\\Users\\me\\AppData\\Roaming' };
  const got = knownPlaces('codex', { platform: 'win32', home: 'C:\\Users\\me', env, fs: win });
  assert.equal(got[0], 'C:\\Users\\me\\AppData\\Roaming\\npm');
  assert.equal(
    findKnown({ bin: 'codex', id: 'codex', platform: 'win32', home: 'C:\\Users\\me', env, fs: win }),
    'C:\\Users\\me\\AppData\\Roaming\\npm\\codex.cmd',
    'a .cmd counts, and its mode is not read',
  );
});

test('never a file that cannot run, never one in a folder everyone can write to, never a folder itself', () => {
  const dir = '/opt/homebrew/bin';
  const notExecutable = fakeFs({ [dir]: { dir: true }, [`${dir}/opencode`]: { mode: 0o644 } });
  assert.equal(startable(`${dir}/opencode`, { platform: 'darwin', fs: notExecutable }), false);
  assert.equal(findKnown({ bin: 'opencode', id: 'opencode', platform: 'darwin', home: HOME, env: {}, fs: notExecutable }), null);
  const openFolder = fakeFs({ [dir]: { dir: true, mode: 0o777 }, [`${dir}/opencode`]: { mode: 0o755 } });
  assert.equal(findKnown({ bin: 'opencode', id: 'opencode', platform: 'darwin', home: HOME, env: {}, fs: openFolder }), null);
  const openFile = fakeFs({ [dir]: { dir: true }, [`${dir}/opencode`]: { mode: 0o777 } });
  assert.equal(findKnown({ bin: 'opencode', id: 'opencode', platform: 'darwin', home: HOME, env: {}, fs: openFile }), null);
  const aFolder = fakeFs({ [dir]: { dir: true }, [`${dir}/opencode`]: { dir: true } });
  assert.equal(findKnown({ bin: 'opencode', id: 'opencode', platform: 'darwin', home: HOME, env: {}, fs: aFolder }), null);
  // the sticky world-writable folders (/tmp) are refused like any other
  const tmp = fakeFs({ '/usr/local/bin': { dir: true, mode: 0o1777 }, '/usr/local/bin/opencode': { mode: 0o755 } });
  assert.equal(findKnown({ bin: 'opencode', id: 'opencode', platform: 'darwin', home: HOME, env: {}, fs: tmp }), null);
  const fine = fakeFs({ [dir]: { dir: true }, [`${dir}/opencode`]: { mode: 0o755 } });
  assert.equal(findKnown({ bin: 'opencode', id: 'opencode', platform: 'darwin', home: HOME, env: {}, fs: fine }), `${dir}/opencode`);
});

test('detectAgents: a tool off the PATH is still found in its known place, and that path is the one it is started from', async () => {
  const fs = fakeFs({ [CHATGPT]: { dir: true }, [`${CHATGPT}/codex`]: { mode: 0o755 } });
  // (the version is asked of the program: the path does not exist on this computer, so none comes back)
  const found = await detectAgents({ searchPath: '/nowhere', env: { PATH: '/nowhere' }, platform: 'darwin', home: HOME, files: fs });
  const codex = found.find((a) => a.id === 'codex');
  assert.equal(codex.installed, true);
  assert.equal(codex.path, `${CHATGPT}/codex`);
  assert.equal(found.find((a) => a.id === 'claude').installed, false, 'nothing else was invented');
  // on the PATH, the PATH wins and the known places are not looked at
  const none = fakeFs({});
  const off = await detectAgents({ searchPath: '/nowhere', env: { PATH: '/nowhere' }, platform: 'darwin', home: HOME, files: none });
  assert.equal(off.find((a) => a.id === 'codex').installed, false);
});
