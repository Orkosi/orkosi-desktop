'use strict';

/**
 * ports.test.js — the ports the programs of a folder listen on, without Electron: what the system's own tools
 * say is read rightly, and a real program started in a folder is found there, in no other folder, and stopped.
 * And the note a person keeps on a folder.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

const { createPorts, listenersOfLsof, foldersOfLsof, listenersOfSs, placeOf, nameOf } = require('../src/main/ports');
const { createStore } = require('../src/main/store');
const { createGit } = require('../src/main/git');
const { createWorkspaces } = require('../src/main/workspaces');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-ports-')));

test('a note on a folder: one line of the person’s own, kept with the folder, taken away when emptied', async () => {
  const dir = tmp();
  const repo = path.join(dir, 'my-site');
  fs.mkdirSync(repo);
  const store = createStore({ dir: path.join(dir, 'profile') });
  store.set({ workspaceRoot: path.join(dir, 'workspaces') });
  const workspaces = createWorkspaces({ api: {}, git: createGit({ env: async () => process.env }), store, envId: () => 'dev' });
  const folder = await workspaces.addFolder(repo);
  assert.equal(workspaces.setNote(folder.id, '  waits for\n the new logo\x07  ').note, 'waits for the new logo');
  assert.equal(workspaces.byId(folder.id).note, 'waits for the new logo');
  assert.equal(workspaces.byId(folder.id).dir, folder.dir, 'nothing else of the folder changes');
  assert.equal(workspaces.setNote(folder.id, 'x'.repeat(900)).note.length, 300);
  assert.equal('note' in workspaces.setNote(folder.id, '   '), false);
  assert.throws(() => workspaces.setNote('no-such', 'hm'), /no longer in the list/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('what the system says of listeners is read: lsof on macOS, ss on Linux', () => {
  assert.equal(placeOf('*:5173'), 5173);
  assert.equal(placeOf('127.0.0.1:3000'), 3000);
  assert.equal(placeOf('[::1]:8080'), 8080);
  assert.equal(placeOf('[::]:8080'), 8080);
  assert.equal(placeOf('192.168.1.20:8080'), null, 'an address of the network only is not reached as localhost');
  assert.equal(placeOf('*:0'), null);
  assert.equal(placeOf('*:99999'), null);
  assert.equal(placeOf('nothing'), null);

  const lsof = [
    'p637',
    'crapportd',
    'f12',
    'n*:49152',
    'p4242',
    'cnode',
    'f23',
    'n127.0.0.1:5173',
    'f24',
    'n[::1]:5173',
    'px',
    'cbad',
    'n*:1',
    '',
  ];
  assert.deepEqual(listenersOfLsof(lsof.join('\n')), [
    { pid: 637, command: 'rapportd', port: 49152 },
    { pid: 4242, command: 'node', port: 5173 },
    { pid: 4242, command: 'node', port: 5173 },
  ]);
  assert.deepEqual([...foldersOfLsof('p4242\nfcwd\nn/Users/me/my site\np7\nfcwd\nnnot a path\n')], [[4242, '/Users/me/my site']]);

  const ss = [
    'LISTEN 0      511        127.0.0.1:5173       0.0.0.0:*    users:(("node",pid=4242,fd=23))',
    'LISTEN 0      4096           [::]:8080          [::]:*    users:(("python3",pid=77,fd=3))',
    'LISTEN 0      128          0.0.0.0:22         0.0.0.0:*',
    'LISTEN 0      128   127.0.0.53%lo:53         0.0.0.0:*    users:(("systemd-resolve",pid=9,fd=14))',
  ];
  assert.deepEqual(listenersOfSs(ss.join('\n')), [
    { pid: 4242, command: 'node', port: 5173 },
    { pid: 77, command: 'python3', port: 8080 },
  ]);
});

test('a program belongs to the folder it runs in: never to another, and not to a folder that holds a place of work', async () => {
  const dir = tmp();
  const site = path.join(dir, 'my-site');
  const inner = path.join(site, 'worktrees', 'feat');
  const other = path.join(dir, 'my-site-2');
  for (const d of [inner, other, path.join(site, 'web')]) fs.mkdirSync(d, { recursive: true });
  const folders = { 10: path.join(site, 'web'), 11: inner, 12: other, 13: null, 99: site };
  const said = Object.keys(folders)
    .map((pid) => `LISTEN 0 1 127.0.0.1:${3000 + Number(pid)} 0.0.0.0:* users:(("node",pid=${pid},fd=3))`)
    .join('\n');
  const ended = [];
  const ports = createPorts({
    env: async () => process.env,
    platform: 'linux',
    run: (file, args, options, done) => done(null, file === 'ss' ? said : '', ''),
    own: 99,
    folderOf: async (pid) => folders[pid],
    end: (pid) => ended.push(pid),
  });
  assert.deepEqual(await ports.of(site, [inner, other]), { supported: true, ports: [{ port: 3010, pid: 10, command: 'node' }] });
  assert.deepEqual((await ports.of(inner, [site, other])).ports, [{ port: 3011, pid: 11, command: 'node' }]);
  assert.deepEqual((await ports.of(other, [site, inner])).ports, [{ port: 3012, pid: 12, command: 'node' }]);
  // only a port the folder's own list showed is opened or stopped
  assert.equal(ports.has(site, 3010), true);
  assert.equal(ports.has(site, 3012), false);
  await assert.rejects(ports.stop(site, 3012, [inner, other]), /not in the list any more/);
  await ports.stop(site, 3010, [inner, other]);
  assert.deepEqual(ended, [10]);
  // a program that went and another that took its port since is not the one that was shown
  await ports.of(other, [site, inner]);
  folders[12] = site;
  await assert.rejects(ports.stop(other, 3012, [site, inner]), /gone already/);
  assert.deepEqual(ended, [10]);
  // a system that does not say: not offered
  const windows = createPorts({ env: async () => process.env, platform: 'win32' });
  assert.deepEqual(await windows.of(site), { supported: false, ports: [] });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Linux: a listener the system only calls "MainThread" is named by its own program file', async () => {
  // (Node 23 and later name their first thread so, and ss reads the name of that thread)
  assert.equal(nameOf('MainThread', '/usr/bin/node'), 'node');
  assert.equal(nameOf('MainThread', '/home/ana/.nvm/versions/node/v24.11.1/bin/node (deleted)'), 'node');
  assert.equal(nameOf('MainThread', null), 'MainThread', 'a file that cannot be read: what the system said');
  assert.equal(nameOf('next-server', '/usr/bin/node'), 'next-server', 'a name a program gave itself stays');
  assert.equal(nameOf('python3', '/usr/bin/python3.12'), 'python3');
  const dir = tmp();
  const said = [
    'LISTEN 0 511 127.0.0.1:3000 0.0.0.0:* users:(("MainThread",pid=10,fd=20))',
    'LISTEN 0 511 127.0.0.1:3001 0.0.0.0:* users:(("next-server",pid=11,fd=21))',
    'LISTEN 0 511 127.0.0.1:3002 0.0.0.0:* users:(("MainThread",pid=12,fd=22))',
  ].join('\n');
  const asked = [];
  const ports = createPorts({
    env: async () => process.env,
    platform: 'linux',
    run: (file, args, options, done) => done(null, file === 'ss' ? said : '', ''),
    own: 99,
    folderOf: async () => dir,
    fileOf: async (pid) => {
      asked.push(pid);
      return pid === 10 ? '/usr/local/bin/node' : null;
    },
  });
  assert.deepEqual((await ports.of(dir, [])).ports, [
    { port: 3000, pid: 10, command: 'node' },
    { port: 3001, pid: 11, command: 'next-server' },
    { port: 3002, pid: 12, command: 'MainThread' },
  ]);
  assert.deepEqual(asked, [10, 12], 'the file is read only for a name that says nothing');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('before a program is stopped the system is asked anew: never the answer of a look already on its way', async () => {
  const dir = tmp();
  const line = (pid) => `LISTEN 0 1 127.0.0.1:3000 0.0.0.0:* users:(("node",pid=${pid},fd=3))`;
  let said = line(10);
  let hold = false;
  const waiting = [];
  const ended = [];
  const ports = createPorts({
    env: async () => process.env,
    platform: 'linux',
    run: (file, args, options, done) => {
      const answer = file === 'ss' ? said : '';
      if (hold) waiting.push(() => done(null, answer, ''));
      else done(null, answer, '');
    },
    own: 99,
    folderOf: async () => dir,
    end: (pid) => ended.push(pid),
  });
  assert.deepEqual((await ports.of(dir, [])).ports, [{ port: 3000, pid: 10, command: 'node' }]);
  // a look is on its way and still holds what was true before; meanwhile another program took the port
  hold = true;
  const slow = ports.of(dir, []);
  while (!waiting.length) await new Promise((r) => setTimeout(r, 5));
  hold = false;
  said = line(11);
  await assert.rejects(ports.stop(dir, 3000, []), /gone already/);
  assert.deepEqual(ended, []);
  for (const answer of waiting) answer();
  await slow;
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a real program that listens in a folder is found there and stopped from there', { skip: process.platform === 'win32' }, async () => {
  const dir = tmp();
  const site = path.join(dir, 'my site');
  const other = path.join(dir, 'other');
  fs.mkdirSync(site);
  fs.mkdirSync(other);
  const child = spawn(
    process.execPath,
    ['-e', "const s=require('http').createServer((q,r)=>r.end('hi'));s.listen(0,'127.0.0.1',()=>console.log(s.address().port))"],
    { cwd: site, stdio: ['ignore', 'pipe', 'inherit'] },
  );
  try {
    const [first] = await once(child.stdout, 'data');
    const port = Number(String(first).trim());
    const ports = createPorts({ env: async () => process.env });
    const found = await ports.of(site, [other]);
    assert.equal(found.supported, true);
    assert.deepEqual(
      found.ports.map((p) => [p.port, p.pid]),
      [[port, child.pid]],
    );
    assert.match(found.ports[0].command, /node/i);
    assert.deepEqual((await ports.of(other, [site])).ports, []);
    const gone = once(child, 'exit');
    await ports.stop(site, port, [other]);
    await gone;
    assert.deepEqual((await ports.of(site, [other])).ports, []);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
