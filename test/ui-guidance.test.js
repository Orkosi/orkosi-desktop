'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { launchOf, FIRST_MESSAGE } = require('../src/main/agents');
const { briefFiles, BRIEF_FILE } = require('../src/main/brief');
const { createTerminals } = require('../src/main/terminals');
const { defaults, providerMessage } = require('../src/main/ui-guidance');

const current = defaults();
const { selectLessons, parseContext } = require('../src/main/design-lessons.cjs');
function expected(query, context) {
  const selected = selectLessons({ ...context, query });
  const extra = require('../src/main/automatic-guidance.cjs').automaticGuidance(query, selected);
  return [query, current, selected.brief + (extra ? '\n\n' + extra : '')].join('\n\n');
}
const surfaceTasks = [
  'Build a website for a dog walker',
  'Build a checkout for a store',
  'Add a dashboard for the dispatch team',
  'Let parents book a visit',
  'Add the returns section',
  'Show a list of unpaid invoices',
  'Build a booking system for a bike rental',
  'Add a filter to the order history',
  'Show a list of invoices with row actions',
  'Add a form to change the address',
  'Open the order in a drawer',
  'Add a date picker',
  'Show a chart of daily sales',
  'Add an empty state',
  'Put account settings in the menu',
  'Add a gallery for our new range',
  'Keep the artwork when switching categories',
  'Let visitors reschedule a booking',
  'Make it smaller',
  'Allow guests to check out',
  'Cria uma página para reservas',
];

test('plain folder tasks reach Codex and Claude argv, preserving owner directions and resume semantics', () => {
  for (const agent of ['codex', 'claude']) {
    for (const message of [...surfaceTasks, 'Change the page title only. Keep the existing type and colours.']) {
      const prompt = launchOf(agent, { file: agent, message }).args.at(-1);
      assert.equal(prompt, expected(message));
      assert.equal(providerMessage(agent, prompt), prompt);
    }
    assert.ok(!launchOf(agent, { file: agent, resume: true, message: surfaceTasks[0] }).args.join(' ').includes(current));
    assert.equal(launchOf(agent, { file: agent }).args.at(-1), FIRST_MESSAGE);
    assert.ok(FIRST_MESSAGE.includes(BRIEF_FILE));
  }
});

test('the task file read on connected launches carries one whole current directive before optional context', () => {
  for (const body of [null, '', '## UI defaults v0\nOld rules', '## UI defaults v1\nTruncated', current]) {
    const sections = [{ id: 'product_facts', body: 'Optional context' }];
    if (body !== null) sections.push({ id: 'ui_defaults', body }, { id: 'ui_defaults', body: 'Duplicate' });
    const files = briefFiles({ task: { title: 'Update orders', description: 'Let managers review shipments' }, brief: { sections } });
    assert.equal(files[0].path, BRIEF_FILE);
    const text = files.map((f) => f.text).join('\n');
    assert.equal(text.split(current).length, 2);
    assert.ok(text.indexOf(current) < text.indexOf('Optional context'));
    assert.doesNotMatch(text, /Old rules|Truncated|Duplicate/);
  }
  assert.ok(
    briefFiles({ task: { title: 'Do this too' }, brief: { sections: [{ id: 'ui_defaults', body: current }] } })[0].text.includes(current),
  );
});

test('terminal pastes cover initial work and follow-ups for both tools, isolated from other conversations', () => {
  for (const agent of ['codex', 'claude']) {
    const writes = [];
    const pty = () => ({ spawn: () => ({ onData() {}, onExit() {}, write: (s) => writes.push(s) }) });
    const terminals = createTerminals({ pty, emit() {} });
    const start = (uiWork = false) =>
      terminals.start({ workspaceId: 'w', cwd: '/', title: agent, kind: 'agent', file: agent, agent, uiWork }).id;
    const id = start();
    let context;
    for (const text of ['Build the product gallery', 'Move it below the total']) {
      terminals.say(id, text);
      const prompt = expected(text, context);
      assert.equal(writes.pop(), '\x1b[200~' + prompt + '\x1b[201~');
      context = parseContext(selectLessons({ ...context, query: text }).brief);
    }
    terminals.say(start(), 'Move it below the total');
    assert.equal(writes.pop(), 'Move it below the total');
    terminals.say(start(true), 'Move it below the total');
    assert.ok(writes.pop().includes(current));
  }
  assert.match(current, /artwork proportions/);
  assert.match(current, /accessible touch targets/);
  assert.match(current, /row actions reachable/);
});

test('no UI prompt for unrelated changes, slash commands, shells or other tools', () => {
  for (const message of [
    'Add a database index',
    'Update a SQL view',
    'Fix API pagination',
    '/review dashboard',
    'Fix a webhook for checkout',
    'git checkout main',
    'Update the build script',
    'Backend only: process form data',
    'Add a users API endpoint',
  ]) {
    for (const agent of ['codex', 'claude']) assert.equal(providerMessage(agent, message), message);
    assert.ok(!briefFiles({ task: { title: message } })[0].text.includes(current));
  }
  for (const id of [null, 'gemini']) assert.equal(providerMessage(id, surfaceTasks[0]), surfaceTasks[0]);
});

test('a missing or altered local copy is caught on UI work, without blocking backend or verified connected work', (t) => {
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'orkosi-ui-defaults-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'ui-guidance.js');
  fs.copyFileSync(require.resolve('../src/main/ui-guidance'), file);
  const isolated = require(file);
  assert.equal(isolated.providerMessage('codex', 'Create a database index'), 'Create a database index');
  assert.equal(isolated.taskGuidance({}, [{ id: 'ui-defaults', body: current }]), current);
  assert.throws(() => isolated.providerMessage('codex', 'Add a form'), /ENOENT|missing/);
  fs.writeFileSync(path.join(dir, 'ui-defaults.md'), current.slice(0, -10));
  assert.throws(() => isolated.providerMessage('claude', 'Add a form'), /out of date/);
});

test('plain product requests and technical operations match the worker corpus', () => {
  const cases = require('./plain-briefs.json');
  for (const [kind, messages] of Object.entries(cases)) {
    for (const message of messages) {
      const prompt = kind === 'visible' ? expected(message) : message;
      for (const agent of ['codex', 'claude']) {
        assert.equal(providerMessage(agent, message, {}), prompt, message);
        assert.equal(launchOf(agent, { file: agent, first: true, message }).args.at(-1), prompt, message);
      }
      assert.equal(briefFiles({ task: { title: message } })[0].text.includes(current), kind === 'visible', message);
    }
  }
});

test('direct interactions generalize beyond the corpus while documents and maintenance stay separate', () => {
  for (const message of [
    'Please create an editor for recording field notes.',
    'Update our portfolio viewer to browse two-page spreads.',
    'Make a hotel catalogue for comparing available rooms.',
    'Build a hotel catalog screen to compare amenities with a PDF export.',
    'Add a product catalog',
  ])
    assert.equal(providerMessage('codex', message), expected(message));
  for (const message of [
    'Explain how to build a viewer for spreads',
    'Create a hotel catalogue to compare rooms as a printable brochure',
    'Edit the field editor permissions',
    'Update the portfolio viewer for spreads test fixtures',
  ])
    assert.equal(providerMessage('claude', message), message);
});
