'use strict';

/**
 * speech.test.js — dictation in the main process (speech.js): where the helper is looked for and when there is none,
 * what the computer is said to be able to do, the helper's lines turned into events for one control of the window,
 * the microphone's permission asked once in the system's own way, one session at a time, and a clean stop.
 * The helper is a stand-in: a fake child process whose lines the test writes.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');

const { createSpeech, helperPath, lineReader, WORDS } = require('../src/main/speech');

/** A fake child process: what was written to it, the lines it speaks, and whether it was killed. */
function fakeChild() {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.written = '';
  child.stdin = { write: (s) => (child.written += s), end: () => (child.ended = true) };
  child.killed = false;
  child.kill = () => {
    child.killed = true;
  };
  child.says = (obj) => child.stdout.write(`${typeof obj === 'string' ? obj : JSON.stringify(obj)}\n`);
  child.closes = (code = 0) => child.emit('close', code);
  return child;
}
/** A spawn that hands out fake children and remembers each start. */
function fakeSpawn(onSpawn) {
  const spawned = [];
  const spawn = (cmd, args, opts) => {
    const child = fakeChild();
    spawned.push({ cmd, args, opts, child });
    onSpawn?.(child, args);
    return child;
  };
  return { spawn, spawned };
}
const tick = () => new Promise((r) => setImmediate(r));

test('helperPath: the environment first, then the packaged resources, then the checkout; none off a Mac', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-speech-'));
  const built = path.join(dir, 'native', 'speech-mac', 'out', 'orkosi-speech');
  fs.mkdirSync(path.dirname(built), { recursive: true });
  fs.writeFileSync(built, '');
  const resources = path.join(dir, 'Resources');
  fs.mkdirSync(path.join(resources, 'speech'), { recursive: true });
  fs.writeFileSync(path.join(resources, 'speech', 'orkosi-speech'), '');
  try {
    assert.equal(helperPath({ platform: 'darwin', env: {}, root: dir }), built);
    assert.equal(
      helperPath({ platform: 'darwin', env: {}, root: dir, resourcesPath: resources }),
      path.join(resources, 'speech', 'orkosi-speech'),
    );
    assert.equal(helperPath({ platform: 'darwin', env: {}, root: path.join(dir, 'nowhere') }), null, 'not built: no recogniser');
    assert.equal(helperPath({ platform: 'win32', env: {}, root: dir }), null, 'Windows: none yet');
    assert.equal(helperPath({ platform: 'linux', env: {}, root: dir }), null, 'Linux: none yet');
    assert.equal(helperPath({ platform: 'linux', env: { ORKOSI_DESKTOP_SPEECH_HELPER: built }, root: dir }), built, 'a stand-in, anywhere');
    assert.equal(helperPath({ platform: 'darwin', env: { ORKOSI_DESKTOP_SPEECH_HELPER: 'off' }, root: dir }), null, 'off: none');
    assert.equal(helperPath({ platform: 'darwin', env: { ORKOSI_DESKTOP_SPEECH_HELPER: path.join(dir, 'gone') }, root: dir }), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('lineReader: one JSON object per line, across chunks; other lines are passed over', () => {
  const seen = [];
  const read = lineReader((line) => seen.push(line));
  read('{"type":"ready"}\n{"type":"lev');
  read('el","value":0.5}\nnot json\n\n{"no":"type"}\n{"type":"end"}\n');
  assert.deepEqual(seen, [{ type: 'ready' }, { type: 'level', value: 0.5 }, { type: 'end' }]);
});

test('available: no helper means no microphone; with one, what the helper answers for the language, else the computer’s own', async () => {
  const sent = [];
  const none = createSpeech({ helper: null, send: (c, p) => sent.push([c, p]) });
  assert.deepEqual(await none.available('en-GB'), {
    available: false,
    why: WORDS['no-helper'],
    mic: 'not-determined',
    lang: null,
    onDevice: false,
  });

  const { spawn, spawned } = fakeSpawn((child, args) => {
    const lang = args.includes('--lang') ? args[args.indexOf('--lang') + 1] : null;
    setImmediate(() => {
      if (lang === 'xx-ZZ') child.says({ type: 'check', available: false, onDevice: false, locale: lang });
      else
        child.says({
          type: 'check',
          available: true,
          onDevice: lang === 'pt-PT' ? false : true,
          locale: lang || 'en-PT',
          microphone: 'not-determined',
        });
      child.closes(0);
    });
  });
  const speech = createSpeech({ helper: '/bin/helper', spawn, send: () => {} });
  assert.deepEqual(await speech.available('en-GB'), { available: true, lang: 'en-GB', onDevice: true, why: '', mic: 'not-determined' });
  assert.deepEqual(spawned[0].args, ['--check', '--lang', 'en-GB']);
  // a language the recogniser has but not on the computer itself: shown, and says why when pressed
  const pt = await speech.available('pt-PT');
  assert.equal(pt.available, true);
  assert.equal(pt.onDevice, false);
  assert.equal(pt.why, WORDS['on-device-not-supported']);
  // a language it does not have at all: the computer's own language is asked for instead
  const own = await speech.available('xx-ZZ');
  assert.deepEqual([own.available, own.lang], [true, 'en-PT']);
  assert.deepEqual(spawned.at(-1).args, ['--check']);
});

test('a session: the helper’s lines become events of one control; level clamped; words of a refusal; end clears it', async () => {
  const sent = [];
  const { spawn, spawned } = fakeSpawn();
  const speech = createSpeech({ helper: '/bin/helper', spawn, send: (c, p) => sent.push(p) });
  assert.deepEqual(await speech.start({ id: 'box-1', lang: 'en-GB' }), { id: 'box-1', lang: 'en-GB' });
  assert.deepEqual(spawned[0].args, ['--lang', 'en-GB']);
  assert.equal(speech.listening(), 'box-1');
  const child = spawned[0].child;
  child.says({ type: 'ready' });
  child.says({ type: 'level', value: 1.7 });
  child.says({ type: 'level', value: -2 });
  child.says('the helper logging something');
  child.says({ type: 'partial', text: 'Add the' });
  child.says({ type: 'final', text: 'Add the opening hours' });
  child.says({ type: 'error', code: 'recognition-failed', message: 'x' });
  child.says({ type: 'end' });
  await tick();
  assert.deepEqual(sent, [
    { id: 'box-1', type: 'ready' },
    { id: 'box-1', type: 'level', value: 1 },
    { id: 'box-1', type: 'level', value: 0 },
    { id: 'box-1', type: 'partial', text: 'Add the' },
    { id: 'box-1', type: 'final', text: 'Add the opening hours' },
    { id: 'box-1', type: 'error', code: 'recognition-failed', message: WORDS['recognition-failed'] },
    { id: 'box-1', type: 'end' },
  ]);
  assert.equal(speech.listening(), null);
  child.closes(0);
  await tick();
  assert.equal(sent.length, 7, 'the close after the end says nothing more');
});

test('a helper that dies without a word ends the session with a refusal; one that said its error does not repeat it', async () => {
  const sent = [];
  const { spawn, spawned } = fakeSpawn();
  const speech = createSpeech({ helper: '/bin/helper', spawn, send: (c, p) => sent.push(p) });
  await speech.start({ id: 'a' });
  assert.deepEqual(spawned[0].args, [], 'no language asked for: the computer’s own');
  spawned[0].child.closes(1);
  await tick();
  assert.deepEqual(sent, [
    { id: 'a', type: 'error', code: 'helper-failed', message: WORDS['helper-failed'] },
    { id: 'a', type: 'end' },
  ]);
  sent.length = 0;
  await speech.start({ id: 'b' });
  spawned[1].child.says({ type: 'error', code: 'no-microphone', message: 'none' });
  spawned[1].child.closes(1);
  await tick();
  assert.deepEqual(sent, [
    { id: 'b', type: 'error', code: 'no-microphone', message: WORDS['no-microphone'] },
    { id: 'b', type: 'end' },
  ]);
});

test('one microphone: a second start stops the first; stop tells the helper and ends its input', async () => {
  const sent = [];
  const { spawn, spawned } = fakeSpawn();
  const speech = createSpeech({ helper: '/bin/helper', spawn, send: (c, p) => sent.push(p) });
  await speech.start({ id: 'title' });
  await speech.start({ id: 'details' });
  const first = spawned[0].child;
  assert.equal(first.written, 'stop\n');
  assert.equal(first.ended, true);
  assert.equal(speech.listening(), 'details');
  first.says({ type: 'final', text: 'late words' });
  first.says({ type: 'end' });
  await tick();
  assert.deepEqual(sent, [
    { id: 'title', type: 'final', text: 'late words' },
    { id: 'title', type: 'end' },
  ]);
  assert.equal(speech.listening(), 'details', 'the first one’s end does not end the second');
  assert.equal(await speech.stop({ id: 'title' }), false, 'a stop for a control that no longer listens does nothing');
  assert.equal(await speech.stop({ id: 'details' }), true);
  assert.equal(spawned[1].child.written, 'stop\n');
  spawned[1].child.says({ type: 'end' });
  await tick();
  assert.equal(speech.listening(), null);
  assert.equal(await speech.stop(), false);
  // dispose: whatever listens is ended
  await speech.start({ id: 'again' });
  speech.dispose();
  assert.equal(spawned[2].child.killed, true);
  assert.equal(speech.listening(), null);
});

test('the microphone’s permission: the helper’s own, read from its check; a refusal is words, not a session', async () => {
  let microphone = 'not-determined';
  const { spawn, spawned } = fakeSpawn((child, args) => {
    if (!args.includes('--check')) return;
    setImmediate(() => {
      child.says({ type: 'check', available: true, onDevice: true, locale: 'en-GB', microphone });
      child.closes(0);
    });
  });
  const speech = createSpeech({ helper: '/bin/helper', spawn, send: () => {} });
  assert.equal((await speech.available('en-GB')).mic, 'not-determined');
  // not asked yet: the helper is started, and the system asks for the microphone as it first listens
  await speech.start({ id: 'x' });
  const sessions = () => spawned.filter((s) => !s.args.includes('--check'));
  assert.equal(sessions().length, 1);
  sessions()[0].child.says({ type: 'end' });
  await tick();
  // the system refused it: said in words, nothing started
  microphone = 'denied';
  assert.equal((await speech.available('en-GB')).mic, 'denied');
  await assert.rejects(speech.start({ id: 'x' }), (err) => err.code === 'mic-denied' && err.message === WORDS['mic-denied']);
  assert.equal(sessions().length, 1, 'nothing was started');
  microphone = 'granted';
  assert.equal((await speech.available('en-GB')).mic, 'granted');
  await speech.start({ id: 'x' });
  assert.equal(sessions().length, 2);
  // a stand-in helper (the tests): the environment plays the microphone's state
  const standIn = createSpeech({
    helper: '/bin/helper',
    spawn,
    send: () => {},
    standIn: true,
    env: { ORKOSI_DESKTOP_SPEECH_MIC: 'denied' },
  });
  assert.equal((await standIn.available('en-GB')).mic, 'denied');
  await assert.rejects(standIn.start({ id: 'y' }), (err) => err.code === 'mic-denied');
  const asksFirst = createSpeech({
    helper: '/bin/helper',
    spawn,
    send: () => {},
    standIn: true,
    env: { ORKOSI_DESKTOP_SPEECH_MIC: 'not-determined' },
  });
  assert.equal((await asksFirst.available('en-GB')).mic, 'not-determined');
  await asksFirst.start({ id: 'z' });
  assert.equal(sessions().length, 3, 'started: the stand-in has no system to ask');
  // no helper: start is refused in words
  await assert.rejects(createSpeech({ helper: null, send: () => {} }).start({ id: 'n' }), (err) => err.code === 'no-helper');
});
