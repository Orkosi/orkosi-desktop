'use strict';

/**
 * chat-marks.test.js — what the app keeps about its chats (main/chat-marks.js) and how a conversation is continued
 * as a new one (chats-ipc.js, direct-chat.js, agents.js), without Electron: the pins and their order, the names,
 * the forks and the id the tool chooses for one, the shortcuts of the three actions.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

const { createChatMarks, cleanName, forkName, sessionKey, rowKey, taskKey, MOST_PINS } = require('../src/main/chat-marks');
const { registerChatsIpc } = require('../src/main/chats-ipc');
const { argsOf, createDirectChats } = require('../src/main/direct-chat');
const { launchOf } = require('../src/main/agents');
const { ACTIONS, cleanKeys } = require('../src/main/keys');

const marksOf = (exists) => {
  let kept;
  const marks = createChatMarks({ get: () => kept, set: (next) => (kept = next), exists, now: () => '2026-12-25T10:00:00.000Z' });
  return { marks, kept: () => kept };
};

test('pins: at the end of the pinned ones, once, unpinned again, and placed where the person says', () => {
  const { marks, kept } = marksOf();
  assert.deepEqual(marks.all(), { pins: [], names: {}, forks: {} });
  marks.pin('w1');
  marks.pin('t501');
  marks.pin('w1'); // pinned again: still once, at the end
  assert.deepEqual(marks.all().pins, ['t501', 'w1']);
  assert.deepEqual(kept().pins, ['t501', 'w1'], 'kept where the settings are, so a restart finds them');
  marks.pin('w2');
  marks.placePin('w2', 't501'); // before the first
  assert.deepEqual(marks.all().pins, ['w2', 't501', 'w1']);
  marks.placePin('w2', null); // last
  assert.deepEqual(marks.all().pins, ['t501', 'w1', 'w2']);
  marks.placePin('w1', 'w1'); // before itself: nothing
  marks.placePin('nope', 'w1'); // not pinned: nothing
  marks.placePin('w2', 'nope'); // before one that is not pinned: last
  assert.deepEqual(marks.all().pins, ['t501', 'w1', 'w2']);
  marks.pin('w1', false);
  assert.deepEqual(marks.all().pins, ['t501', 'w2']);
  assert.throws(() => marks.pin('nonsense key'), /can be pinned/);
  assert.throws(() => marks.pin(''), /can be pinned/);
  for (let i = 0; i < MOST_PINS + 10; i += 1) marks.pin(`w${i}`);
  assert.equal(marks.all().pins.length, MOST_PINS, 'the oldest pins give way');
});

test('a pinned folder that is gone leaves no ghost: its pin and name go with it', () => {
  const here = new Set(['w1', 'w2']);
  const { marks } = marksOf((key) => !key.startsWith('w') || here.has(key));
  marks.pin('w1');
  marks.pin('w2');
  marks.pin('t7');
  marks.setName('w2', 'Shop work');
  here.delete('w2');
  assert.deepEqual(marks.all().pins, ['w1', 't7']);
  assert.deepEqual(marks.all().names, {});
  // a name alone (no pin) of something gone is left to `forget`
  marks.setName('w9', 'Old');
  assert.equal(marks.nameOf('w9'), 'Old');
  marks.forget('w9');
  assert.equal(marks.nameOf('w9'), null);
});

test('names: one line, cut, unicode kept; an empty name brings the automatic one back; found by their words', () => {
  const { marks } = marksOf();
  marks.setName('w1', '  Café\n do\tZé \u0007 ');
  assert.equal(marks.nameOf('w1'), 'Café do Zé');
  marks.setName(sessionKey('claude', '0f2a9c1e-5b7d-4e3a-9f10-aa11bb22cc33'), 'x'.repeat(300));
  assert.equal(marks.nameOf('s:claude:0f2a9c1e-5b7d-4e3a-9f10-aa11bb22cc33').length, 120);
  marks.setName('w1', '   ');
  assert.equal(marks.nameOf('w1'), null);
  marks.setName('w1', 'Shop work');
  marks.setName(taskKey(501), 'Big launch');
  assert.deepEqual(marks.findNamed('shop WORK'), [{ key: 'w1', name: 'Shop work' }]);
  assert.deepEqual(marks.findNamed('LAUNCH big'), [{ key: 't501', name: 'Big launch' }]);
  assert.deepEqual(marks.findNamed('  '), []);
  assert.deepEqual(marks.findNamed(''), []);
  assert.deepEqual(marks.findNamed('nothing here'), []);
  assert.throws(() => marks.setName('bad key', 'x'), /can be named/);
  assert.equal(rowKey('folder:/a'), 'wfolder:/a');
  assert.equal(cleanName(undefined), '');
  assert.equal(forkName('Opening hours'), 'Opening hours · fork');
  assert.equal(forkName(''), 'A conversation · fork');
});

test('a fork is recorded under the id the tool chooses, with the words its source went by', () => {
  const { marks, kept } = marksOf();
  const from = sessionKey('claude', 'aaaaaaaa-0000-4000-8000-000000000001');
  marks.setName(from, 'Opening hours');
  marks.expectFork('chat-1', { from, fromName: 'Opening hours' });
  // the tool resumed instead of forking: the same id, nothing recorded
  assert.equal(marks.heard({ id: 'chat-1', agent: 'claude', session: 'aaaaaaaa-0000-4000-8000-000000000001' }), null);
  assert.deepEqual(marks.all().forks, {});
  marks.expectFork('chat-1', { from, fromName: 'Opening hours' });
  assert.equal(
    marks.heard({ id: 'other', agent: 'claude', session: 'bbbbbbbb-0000-4000-8000-000000000002' }),
    null,
    'not the one waited for',
  );
  const key = marks.heard({ id: 'chat-1', agent: 'claude', sessionId: 'bbbbbbbb-0000-4000-8000-000000000002' });
  assert.equal(key, 's:claude:bbbbbbbb-0000-4000-8000-000000000002');
  assert.deepEqual(marks.forkOf(key), { from, fromName: 'Opening hours', at: '2026-12-25T10:00:00.000Z' });
  assert.equal(marks.heard({ id: 'chat-1', agent: 'claude', sessionId: 'cccccccc-0000-4000-8000-000000000003' }), null, 'heard once');
  assert.deepEqual(Object.keys(kept().forks), [key]);
  // a record changed by hand says things that are not keys: passed over
  kept().forks.junk = { from: 'x' };
  kept().pins = ['w1', 12, null, 'bad key'];
  kept().names = { w1: '', 'bad key': 'x', w2: 'Kept' };
  assert.deepEqual(marks.all(), { pins: ['w1'], names: { w2: 'Kept' }, forks: { [key]: marks.forkOf(key) } });
});

test('the tool is asked to fork only with a resume, and only a tool that can', () => {
  assert.deepEqual(argsOf({ sessionId: 'abc', resume: true, fork: true }).slice(-3), ['--fork-session', '--resume', 'abc']);
  assert.deepEqual(argsOf({ sessionId: 'abc', resume: true }).slice(-2), ['--resume', 'abc']);
  assert.ok(!argsOf({ sessionId: 'abc', fork: true }).includes('--fork-session'), 'a new conversation has nothing to fork');
  const claude = launchOf('claude', { file: '/bin/claude', resume: true, sessionId: 'abc', fork: true });
  assert.deepEqual(claude.args.slice(-3), ['--fork-session', '--resume', 'abc']);
  assert.deepEqual(launchOf('claude', { file: '/bin/claude', resume: true, sessionId: 'abc' }).args.slice(-2), ['--resume', 'abc']);
  assert.ok(
    !launchOf('claude', { file: '/bin/claude', resume: true, fork: true }).args.includes('--fork-session'),
    'no id: --continue, no fork',
  );
  const codex = launchOf('codex', { file: '/bin/codex', resume: true, chosen: 'abc', fork: true });
  assert.ok(!codex.args.some((a) => /fork/.test(a)), 'Codex has no fork: never given a flag it does not know');
});

test('the Build menu has the three actions, with shortcuts that are shortcuts', () => {
  const by = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));
  assert.equal(by.pin.label, 'Pin or unpin this chat');
  assert.equal(cleanKeys(by.pin.keys), 'CmdOrCtrl+Alt+P');
  assert.equal(by.rename.label, 'Rename this chat');
  assert.equal(cleanKeys(by.rename.keys), 'F2');
  assert.equal(by.fork.label, 'Continue in a new chat from here…');
  assert.equal(by.fork.keys, null, 'no shortcut of Cursor or Orca for it: none standard');
});

/** A stand-in for the tool's process (as direct-chat.test.js has it). */
function standIn() {
  const started = [];
  const spawn = (file, args, options) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stdout.setEncoding = () => {};
    child.stderr = new EventEmitter();
    child.stderr.setEncoding = () => {};
    child.written = [];
    child.stdin = new EventEmitter();
    child.stdin.write = (text) =>
      child.written.push(
        ...text
          .trim()
          .split('\n')
          .map((l) => JSON.parse(l)),
      );
    child.stdin.end = () => child.emit('exit', 0);
    child.kill = () => child.emit('exit', null);
    child.says = (...lines) => child.stdout.emit('data', lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
    started.push({ file, args, options, child });
    return child;
  };
  const told = [];
  let n = 0;
  const chats = createDirectChats({ emit: (channel, payload) => told.push([channel, payload]), spawn, newId: () => `id-${(n += 1)}` });
  return { chats, started, of: (channel) => told.filter(([c]) => c === channel).map(([, p]) => p) };
}
const START = { workspaceId: 'w1', cwd: '/work/site', file: '/bin/claude', env: { PATH: '/bin' }, agent: 'claude', title: 'Claude Code' };
const OLD = 'aaaaaaaa-0000-4000-8000-000000000001';
const NEW = 'bbbbbbbb-0000-4000-8000-000000000002';

test('a chat started as a fork goes on under the id the tool chooses, and says so once', () => {
  const { chats, started, of } = standIn();
  const made = chats.start({ ...START, sessionId: OLD, resume: true, fork: true, topic: 'Opening hours · fork' });
  assert.equal(made.session, OLD, 'until the tool speaks, the source is what is known');
  assert.equal(made.topic, 'Opening hours · fork');
  assert.deepEqual(started[0].args.slice(-3), ['--fork-session', '--resume', OLD]);
  started[0].child.says({ type: 'system', subtype: 'init', session_id: NEW, model: 'm' });
  assert.equal(chats.get(made.id).session, NEW);
  assert.deepEqual(of('chat:session'), [{ id: made.id, workspaceId: 'w1', agent: 'claude', session: NEW }]);
  // said again (a later turn): nothing more; a resume after the program ended continues the NEW conversation
  started[0].child.says({ type: 'system', subtype: 'init', session_id: NEW });
  assert.equal(of('chat:session').length, 1);
  started[0].child.emit('exit', 0);
  chats.say(made.id, 'And the footer');
  assert.deepEqual(started[1].args.slice(-2), ['--resume', NEW]);
  assert.ok(!started[1].args.includes('--fork-session'), 'forked once, then its own');
  // a resume that is no fork keeps its id whatever the tool says
  const plain = chats.start({ ...START, sessionId: OLD, resume: true });
  started[2].child.says({ type: 'system', subtype: 'init', session_id: NEW });
  assert.equal(chats.get(plain.id).session, OLD);
  assert.equal(of('chat:session').length, 1);
  // an id that is not one is not taken
  const odd = chats.start({ ...START, sessionId: OLD, resume: true, fork: true });
  started[3].child.says({ type: 'system', subtype: 'init', session_id: 'x; rm -rf' });
  assert.equal(chats.get(odd.id).session, OLD);
});

test('chats:fork: into the same folder or a branch of its own, named after its source, refused for a tool that cannot', async () => {
  const handlers = {};
  const sent = [];
  let kept;
  const added = [];
  const startedDirect = [];
  const startedTerminal = [];
  const ctx = {};
  const ws = { 'folder:/site': { id: 'folder:/site', dir: '/site', repoDir: '/site' } };
  registerChatsIpc({
    handle: (channel, fn) => (handlers[channel] = fn),
    store: { get: () => kept, set: (patch) => (kept = patch.chatMarks) },
    workspaces: {
      byId: (id) => ws[id] || null,
      list: () => Object.values(ws),
      addWorktree: async ({ fromId, branch }) => {
        added.push({ fromId, branch });
        ws[`folder:/site-${branch}`] = { id: `folder:/site-${branch}`, dir: `/site-${branch}` };
        return ws[`folder:/site-${branch}`];
      },
    },
    main: { send: (channel, payload) => sent.push([channel, payload]) },
    startDirect: async (input) => (startedDirect.push(input), { id: `chat-${startedDirect.length}` }),
    startTerminal: async (input) => (startedTerminal.push(input), { id: `term-${startedTerminal.length}` }),
    pastFile: (workspaceId, agent, id) => (workspaceId === 'folder:/site' && id === OLD ? `${__dirname}/fixtures/none.jsonl` : null),
    ctx,
  });
  assert.equal(ctx.chatMarks.all().pins.length, 0);
  // the same folder: a chat of the app, named after the source with the mark of a fork
  const here = await handlers['chats:fork']({ workspaceId: 'folder:/site', agent: 'claude', session: OLD });
  assert.deepEqual(here, { workspaceId: 'folder:/site', terminalId: 'chat-1', folder: false });
  assert.equal(startedDirect[0].fork, true);
  assert.equal(startedDirect[0].session, OLD);
  assert.equal(startedDirect[0].fromWorkspaceId, 'folder:/site');
  assert.equal(startedDirect[0].topic, 'A conversation · fork', 'no record to read: the plain words');
  assert.deepEqual(
    sent.map(([c]) => c),
    ['terminal:started', 'workspace:show'],
  );
  // the tool says the new id: the fork is recorded under it
  ctx.chatMarks.heard({ id: 'chat-1', agent: 'claude', session: NEW });
  assert.equal(ctx.chatMarks.forkOf(sessionKey('claude', NEW)).from, sessionKey('claude', OLD));
  // a branch and folder of its own: made from the folder of the conversation, the chat started there
  const own = await handlers['chats:fork']({ workspaceId: 'folder:/site', agent: 'claude', session: OLD, branch: 'fork/hours-1225' });
  assert.deepEqual(added, [{ fromId: 'folder:/site', branch: 'fork/hours-1225' }]);
  assert.deepEqual(own, { workspaceId: 'folder:/site-fork/hours-1225', terminalId: 'chat-2', folder: true });
  assert.equal(startedDirect[1].workspaceId, 'folder:/site-fork/hours-1225');
  assert.equal(startedDirect[1].fromWorkspaceId, 'folder:/site');
  // in the tool's own terminal when asked
  await handlers['chats:fork']({ workspaceId: 'folder:/site', agent: 'claude', session: OLD, inTerminal: true });
  assert.equal(startedTerminal.length, 1);
  assert.equal(startedTerminal[0].kind, 'agent');
  assert.equal(startedTerminal[0].fork, true);
  // refused: a tool that cannot fork, a conversation that is not of this folder
  await assert.rejects(
    handlers['chats:fork']({ workspaceId: 'folder:/site', agent: 'codex', session: OLD }),
    /cannot continue a conversation/,
  );
  await assert.rejects(
    handlers['chats:fork']({ workspaceId: 'folder:/site', agent: 'claude', session: NEW }),
    /no longer on this computer/,
  );
  await assert.rejects(handlers['chats:fork']({ workspaceId: 'folder:/site', agent: 'nope', session: OLD }), /Choose a coding tool/);
  // the rest of the window's requests
  await handlers['chats:pin']({ key: 'wfolder:/site' });
  assert.deepEqual((await handlers['chats:marks']()).pins, ['wfolder:/site']);
  await handlers['chats:name']({ key: 'wfolder:/site', name: 'The site' });
  assert.deepEqual(await handlers['chats:find']('site', ['folder:/other']), []);
  assert.deepEqual(await handlers['chats:find']('site', ['folder:/site']), [
    { key: 'wfolder:/site', name: 'The site', workspaceId: 'folder:/site', agent: null, id: null },
  ]);
  assert.deepEqual(await handlers['chats:find']('nothing'), []);
  assert.equal(sent.filter(([c]) => c === 'chats:changed').length, 2);
});
