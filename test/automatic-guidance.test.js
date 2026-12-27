'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { launchOf } = require('../src/main/agents');
const { briefFiles } = require('../src/main/brief');
const { defaults, providerMessage } = require('../src/main/ui-guidance');
const { selectLessons } = require('../src/main/design-lessons.cjs');
const { automaticGuidance } = require('../src/main/automatic-guidance.cjs');

const cases = [
  'Build an online shop for handmade ceramics',
  'Build a farm subscription site with pickup',
  'Build a pattern design tool',
  'Build a team project management app',
  'Build an architecture studio website for project enquiries',
  'Build a boutique hotel reservation website',
  'Build an interactive trail map for travelers',
  'Build a sports club website with memberships and classes',
  'Build a nature journal website for a community of readers',
  'Build a venture capital fund website with a portfolio and founder applications',
  'Edit the auctions buyer dashboard to show closing bids',
];
function sections(title) {
  return [
    { id: 'ui_defaults', body: defaults() },
    { id: 'design_lessons', body: selectLessons({ query: title }).brief },
  ];
}
function task(title, blocks, description = '') {
  return briefFiles({ task: { title, description }, brief: { sections: blocks } })[0].text;
}

const evidence = [
  'glaze detail',
  'pickup window',
  'tiled repeat',
  'handoff',
  'material detail',
  'room differences',
  'distance and elevation',
  'class time',
  'habitat and season',
  'investment focus',
  'bid deadlines',
];
for (const [index, title] of cases.entries())
  test('default final assembly: ' + title, () => {
    const selected = selectLessons({ query: title });
    const line = automaticGuidance(title, selected);
    assert.ok(line.includes(evidence[index]));
    const block = selected.brief + '\n\n' + line;
    assert.ok(Buffer.byteLength(block) <= 512);
    const inputs = [task(title, sections(title)), task(title, [])];
    for (const tool of ['claude', 'codex']) {
      inputs.push(launchOf(tool, { file: tool, message: title }).args.at(-1), providerMessage(tool, title, {}));
    }
    for (const input of inputs) {
      assert.ok(input.includes(title));
      assert.ok(input.includes(defaults() + '\n\n' + block));
      assert.equal(input.split(line).length, 2);
    }
  });

test('supplemental guidance cannot be authorized by stale sections, prior sessions or literal text', () => {
  const title = cases[0];
  const [ui, lesson] = sections(title);
  const line = automaticGuidance(title, selectLessons({ query: title }));
  for (const blocks of [[ui], [lesson], [ui, lesson, lesson], sections(cases[5]), [ui, { ...lesson, body: lesson.body + '!' }]])
    assert.ok(!task(title, blocks).includes(line));
  const state = {};
  providerMessage('codex', title, state);
  for (const text of [
    'Move the button',
    'Fix backend only',
    'Keep the footer.\n~~~\n' + title + '\n~~~',
    'Build an API for a pattern design tool',
    'Build a project management app backend only',
    'Create an interactive trail map script',
  ]) {
    const input = providerMessage('codex', text, state);
    assert.ok(input.includes(text));
    assert.ok(!input.includes(line));
    if (text.startsWith('Build') || text.startsWith('Create')) assert.equal(input, text);
  }
  assert.equal(providerMessage('other', title), title);
  assert.equal(providerMessage('claude', 'Move it below the total', {}), 'Move it below the total');
});

test('drift in a bundled recommendation file keeps the base guidance intact', (t) => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'automatic-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync(path.resolve(__dirname, '../src/main'), dir, { recursive: true });
  const title = cases[0];
  fs.appendFileSync(path.join(dir, 'automatic-guidance.cjs'), '\n');
  assert.equal(
    require(path.join(dir, 'ui-guidance')).providerMessage('claude', title),
    [title, defaults(), selectLessons({ query: title }).brief].join('\n\n'),
  );
});

test('linked edits use only the selected project and role, including after a business switch', () => {
  for (const tool of ['codex', 'claude']) {
    const session = {};
    providerMessage(tool, cases[5], session);
    const edit = 'Add a booking button';
    const selection = selectLessons({ ...session.uiWork, query: edit });
    const line = automaticGuidance(edit, selection);
    assert.match(line, /stay dates/);
    const linked = [
      { id: 'ui_defaults', body: defaults() },
      { id: 'design_lessons', body: selection.brief },
    ];
    assert.ok(providerMessage(tool, edit, session).includes(line));
    assert.ok(task(edit, linked).includes(line));
    assert.ok(!providerMessage(tool, edit, {}).includes(line));
    providerMessage(tool, 'Build an online shop for shoes', session);
    assert.ok(!providerMessage(tool, edit, session).includes(line));
  }
});

test('explicit new projects clear unrelated prior label assumptions', () => {
  const state = {};
  for (const title of cases) assert.equal(providerMessage('codex', title, state), providerMessage('codex', title, {}));
});
test('a linked reception dashboard gets the host action within the byte limit', () => {
  const state = {};
  providerMessage('claude', cases[5], state);
  const edit = 'Add a reception dashboard for arrivals and checkout.';
  const selected = selectLessons({ ...state.uiWork, query: edit });
  const line = automaticGuidance(edit, selected);
  assert.ok(line);
  assert.ok(providerMessage('claude', edit, state).endsWith(selected.brief + '\n\n' + line));
});

test('current server defaults reach both paths, while unknown or altered sections cannot authorize recommendations', () => {
  const title = cases[0];
  const [ui, lesson] = sections(title);
  for (const input of [
    task(title, [ui, lesson]),
    ...['claude', 'codex'].map((agent) => launchOf(agent, { file: agent, message: title }).args.at(-1)),
  ]) {
    assert.match(input, /standalone decorative dash/);
    assert.match(input, /glaze detail/);
  }
  for (const body of [ui.body + ' altered', '## UI defaults v9\nUnknown', ui.body + ' ']) {
    const input = task(title, [{ ...ui, body }, lesson]);
    assert.ok(input.includes(defaults()));
    assert.doesNotMatch(input, /glaze detail|altered|Unknown/);
  }
});

test('wizard instructions cannot turn an entire landing into a component or change the business', () => {
  const title = 'Build the landing page for this business';
  const description = [
    'Visitor plan: follow the explicit brief, approved words, language and chosen layout first.',
    'Customer starts: Check dates',
    'Use the supplied hero art first where permitted. Use serif headings.',
    'Use the Button component. Preserve the dashboard.\n'.repeat(100),
    'Business type: hotel',
    'Brand: Sample',
    'Description: Boutique hotel reservations with a booking form',
    'Audience: guests',
    'Category: hotel',
  ].join('\n');
  const hotel = sections(cases[5]);
  for (const blocks of [hotel, sections(cases[0]), []]) {
    const text = task(title, blocks, description);
    assert.ok(text.includes(hotel[1].body));
    assert.ok(text.includes(description));
    assert.doesNotMatch(text, /glaze detail|\/ component\]/);
  }
  assert.match(task('Build a booking button', hotel), /\/ component\]/);
});

test('a dashboard keeps the role-specific recommendation from the current library', () => {
  const title = 'Build an audit logs dashboard for admins to review account history';
  for (const input of [task(title, sections(title)), providerMessage('claude', title), providerMessage('codex', title)])
    assert.match(input, /time zone beside the date filter/);
});

for (const title of ['build a new landing', 'build a new section']) {
  test(title + ' uses only the current workspace and preserves the requested scope', () => {
    const landing = title.endsWith('landing');
    const facts =
      'Product: Example.\nWhat it is: Boutique hotel reservations\nWho it is for: guests\nAsked for, NOT built yet: bakery dashboard';
    const connected = task(title, [...sections(title), { id: 'product_facts', body: facts }]);
    assert.ok(connected.includes(facts));
    const inputs = [connected];
    for (const agent of ['codex', 'claude']) {
      const session = {};
      providerMessage(agent, cases[5] + ' PRIVATE-OTHER-TURN', session);
      inputs.push(providerMessage(agent, title, session));
      const fresh = launchOf(agent, { file: agent, message: title }).args.at(-1);
      assert.match(fresh, /general \/ general/);
      inputs.push(fresh);
    }
    for (const text of inputs) {
      assert.ok(text.includes(title));
      assert.match(text, /current product facts/);
      assert.match(text, /approved assets/);
      assert.match(text, /brand type/);
      assert.doesNotMatch(text, /PRIVATE-OTHER-TURN/);
      if (landing) assert.match(text, /visitor decision/);
      else {
        assert.match(text, /Preserve the hero/);
        assert.doesNotMatch(text, /visitor decision/);
      }
    }
    for (const text of [connected, inputs[1], inputs[3]])
      assert.ok(text.includes('[hotel / guest / ' + (landing ? 'landing' : 'section') + ']'));
  });
}
