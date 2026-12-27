'use strict';

/**
 * visual-editor.test.js — the page editor without Electron: the bridge's console lines read as events and a text
 * change taken only in the shape the bridge sends (visual-bridge.js); a page held, its console followed, the bridge
 * put in after each load and the tool kept (visual-editor.js); and what the screen says and sends
 * (renderer visual-words.js): the bodies of the website's routes, the refusals in words, the address shown.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { bridgeScript, eventOf, textChangeOf, MARK } = require('../src/main/visual-bridge');
const { createVisualEditor, siteOf } = require('../src/main/visual-editor');

const words = () => import('../src/renderer/src/orkosi/screens/product/visual-words.js');

test('the bridge is a plain script that speaks through the console', () => {
  const script = bridgeScript();
  assert.doesNotMatch(script, /\b(import|export)\b/);
  assert.match(script, /console\.log\(MARK \+ JSON\.stringify/);
  assert.ok(script.includes(JSON.stringify(MARK)));
  assert.match(script, /contenteditable/);
  // parses as plain JavaScript (what executeJavaScript is given)
  assert.doesNotThrow(() => new Function(script));
});

test('a console line of the page is an event only in the bridge’s own shape', () => {
  assert.equal(eventOf('hello'), null);
  assert.equal(eventOf(`${MARK}not json`), null);
  assert.equal(eventOf(`${MARK}{"no":"type"}`), null);
  assert.equal(eventOf(42), null);
  assert.deepEqual(eventOf(`${MARK}{"type":"ready","page":"/","url":"http://x/","title":"Harbor"}`), {
    type: 'ready',
    page: '/',
    url: 'http://x/',
    title: 'Harbor',
  });
});

test('a text change is taken in the bridge’s shape, cut to size, never when nothing changed', () => {
  const locator = { src: null, path: 'body > h1', text: 'Hello', tag: 'H1' };
  assert.deepEqual(textChangeOf({ type: 'text', locator, old: 'Hello', new: 'Hi' }), {
    kind: 'text',
    locator: { src: null, path: 'body > h1', text: 'Hello', tag: 'h1' },
    old: 'Hello',
    new: 'Hi',
  });
  assert.equal(textChangeOf({ type: 'text', locator, old: 'Same', new: 'Same' }), null);
  assert.equal(textChangeOf({ type: 'text', old: 'a', new: 'b' }), null);
  assert.equal(textChangeOf({ type: 'select', locator, old: 'a', new: 'b' }), null);
  assert.equal(textChangeOf({ type: 'text', locator, old: 'a', new: 'x'.repeat(3000) }).new.length, 2000);
});

/** A page of the pane as the editor sees it: its web contents, with what was asked of it written down. */
function fakePane() {
  const pages = new Map();
  const make = (id, loading = false) => {
    const contents = new EventEmitter();
    contents.ran = [];
    contents.destroyed = false;
    contents.isDestroyed = () => contents.destroyed;
    contents.isLoading = () => loading;
    contents.executeJavaScript = async (code) => {
      contents.ran.push(code);
      // the bridge is there once its script ran
      if (/Boolean\(window\.__orkosiVisual\)/.test(code)) return contents.ran.some((c) => c.includes('__orkosiVisual = {'));
      if (/\.apply\(/.test(code)) return true;
      return undefined;
    };
    pages.set(id, { id, contents, url: 'http://127.0.0.1:1/' });
    return pages.get(id);
  };
  return {
    pages,
    make,
    open: (workspaceId, url) => {
      const p = pages.get('page1') || make('page1');
      p.workspaceId = workspaceId;
      p.url = url;
      return { id: p.id, workspaceId, url };
    },
    contentsOf: (id) => pages.get(id).contents,
    close: (id) => pages.delete(id),
  };
}

test('the editor opens a product’s page under a folder of its own and puts the bridge in', async () => {
  const pane = fakePane();
  const told = [];
  const editor = createVisualEditor({ pane, emit: (channel, payload) => told.push([channel, payload]) });
  assert.throws(() => editor.open('not a valid id!', 'http://127.0.0.1:1/'), /no page to edit/);
  const page = editor.open('0a1b2c3d-0000-4000-8000-000000000101', 'http://127.0.0.1:1/');
  assert.equal(page.workspaceId, siteOf('0a1b2c3d-0000-4000-8000-000000000101'));
  assert.deepEqual(editor.held(), ['page1']);
  await new Promise((r) => setImmediate(r));
  const { contents } = pane.pages.get('page1');
  assert.equal(contents.ran.length, 1, 'the bridge went in once the page was there');
  assert.match(contents.ran[0], /__orkosiVisual = \{/);
  // opening it again holds it once
  editor.open('0a1b2c3d-0000-4000-8000-000000000101', 'http://127.0.0.1:1/');
  assert.deepEqual(editor.held(), ['page1']);
});

test('the page’s console lines become events of the window; its own logging does not', async () => {
  const pane = fakePane();
  const told = [];
  const editor = createVisualEditor({ pane, emit: (channel, payload) => told.push([channel, payload]) });
  editor.open('app-1', 'http://127.0.0.1:1/');
  const { contents } = pane.pages.get('page1');
  // the new shape of the event (details on the event) and the old one (positional) are both read
  contents.emit('console-message', { message: `${MARK}{"type":"select","element":{"tag":"h1"}}`, preventDefault() {} });
  contents.emit('console-message', {}, 1, `${MARK}{"type":"escape"}`);
  contents.emit('console-message', {}, 1, 'Harbor Cafe loaded');
  assert.deepEqual(told, [
    ['visual:event', { id: 'page1', event: { type: 'select', element: { tag: 'h1' } } }],
    ['visual:event', { id: 'page1', event: { type: 'escape' } }],
  ]);
});

test('the tool is set on the page, kept across a load, and a change can be put back or taken back', async () => {
  const pane = fakePane();
  const editor = createVisualEditor({ pane, emit: () => {} });
  editor.open('app-1', 'http://127.0.0.1:1/');
  const { contents } = pane.pages.get('page1');
  await new Promise((r) => setImmediate(r));
  assert.equal(await editor.tool('page1', 'text'), 'text');
  assert.equal(await editor.tool('page1', 'nonsense'), 'off');
  assert.ok(contents.ran.some((c) => c.includes('setTool("text")')));
  await editor.tool('page1', 'text');
  contents.ran.length = 0;
  contents.emit('did-finish-load');
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.match(contents.ran[0], /__orkosiVisual = \{/, 'the bridge goes in again after a load');
  assert.ok(
    contents.ran.some((c) => c.includes('setTool("text")')),
    'with the tool as it was',
  );
  const change = { kind: 'text', locator: { path: 'body > h1' }, old: 'A', new: 'B' };
  assert.equal(await editor.apply('page1', change), true);
  assert.equal(await editor.apply('page1', change, true), true);
  assert.match(contents.ran[contents.ran.length - 1], /\.apply\(\{"kind":"text".*\}, true\)/);
  assert.equal(await editor.apply('page1', { kind: 'move' }), false);
  await assert.rejects(editor.tool('page9', 'text'), /closed/);
  editor.close('page1');
  assert.deepEqual(editor.held(), []);
});

test('the words of the screen: refusals, the bodies of the routes, the address shown', async () => {
  const w = await words();
  assert.equal(w.refusalWords('EXPRESSION'), 'These words come from code, not from a text of the page.');
  assert.equal(w.refusalWords('UNKNOWN', 'The server said this'), 'The server said this');
  assert.ok(w.REFUSED.has('AMBIGUOUS') && !w.REFUSED.has('FORBIDDEN'));

  const change = { kind: 'text', locator: { src: null, path: 'body > h1', text: 'Hello', tag: 'h1' }, old: 'Hello', new: 'Hi' };
  assert.deepEqual(w.editBody(change, { page: '/', path: 'src/Home.jsx' }), {
    old: 'Hello',
    new: 'Hi',
    tag: 'h1',
    page: '/',
    path: 'src/Home.jsx',
  });
  assert.deepEqual(w.editBody({ ...change, locator: { ...change.locator, src: 'src/A.jsx:3' } }, { path: 'src/Home.jsx' }), {
    old: 'Hello',
    new: 'Hi',
    src: 'src/A.jsx:3',
    tag: 'h1',
  });
  assert.deepEqual(w.taskBody([{ change, page: '/menu' }, { change }], { page: '/', url: 'http://x/' }), {
    page: '/',
    url: 'http://x/',
    branch: undefined,
    changes: [
      { page: '/menu', ...change },
      { page: '/', ...change },
    ],
  });
  assert.equal(w.changeWords(change), 'the heading: "Hello" to "Hi"');
  assert.equal(
    w.changeWords({ kind: 'text', locator: { tag: 'p' }, old: 'x'.repeat(60), new: 'y' }),
    `the paragraph: "${'x'.repeat(47)}…" to "y"`,
  );
  assert.equal(w.elementName('button'), 'the button');
  assert.equal(w.elementName('aside'), 'the aside');

  assert.equal(w.assistPrompt('Bigger', null), 'Bigger');
  assert.equal(
    w.assistPrompt(' Bigger ', { tag: 'h1', text: 'Hello', locator: { path: 'body > h1' } }, '/'),
    'Bigger\n\nAbout this element of the page /:\n- <h1> at body > h1: "Hello"',
  );

  assert.deepEqual(w.proposalWords({ status: 'pending', stage: 'queued' }), { tone: 'muted', words: 'Working…', offer: null });
  assert.deepEqual(w.proposalWords({ status: 'pending', stage: 'reading_files' }), {
    tone: 'muted',
    words: 'Working: reading files',
    offer: null,
  });
  assert.equal(
    w.proposalWords({ status: 'proposed', summary: 'Bigger heading.', files: [{}, {}], branch: 'dev' }).words,
    'Bigger heading. 2 files would change. Accept it to save it to dev.',
  );
  assert.deepEqual(w.proposalWords({ status: 'accepted', task_id: 9, summary: 'Big work.' }), {
    tone: 'ok',
    words: 'Big work. It is task #9.',
    offer: 'task',
  });
  assert.deepEqual(w.proposalWords({ status: 'accepted', mode: 'answer', summary: 'Line 12.' }), {
    tone: 'ok',
    words: 'Line 12.',
    offer: null,
  });
  assert.deepEqual(w.proposalWords({ status: 'failed', error: 'No credits' }), { tone: 'bad', words: 'No credits', offer: 'retry' });

  assert.deepEqual(w.rowWords({ state: 'saved', commit: { branch: 'dev' }, file: { path: 'src/Home.jsx' } }), {
    tone: 'ok',
    words: 'Saved to dev in src/Home.jsx.',
  });
  assert.deepEqual(w.rowWords({ state: 'refused', reason: 'why' }), { tone: 'warn', words: 'Not saved in place: why' });
  assert.deepEqual(w.rowWords({ state: 'sent', task: { id: 507 } }), { tone: 'ok', words: 'Sent as task #507.' });

  const dev = { env: 'dev', status: 'running', url: 'https://d' };
  const prod = { env: 'prod', status: 'running', url: 'https://p' };
  assert.deepEqual(w.siteOf({ environments: [prod, dev] }), { url: 'https://d', env: 'dev', note: null });
  assert.equal(w.siteOf({ environments: [prod, { ...dev, status: 'paused' }] }).env, 'prod');
  assert.match(w.siteOf({ environments: [prod] }).note, /Development is not running/);
  assert.deepEqual(w.siteOf(undefined), { url: null, env: null, note: null });
});
