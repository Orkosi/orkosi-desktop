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

const descriptions = [
  'We sell replacement saxophone reeds.',
  'Our tool plays a sound sample.',
  'Visitors check astronomy class dates.',
  'We take translation enquiries by contact form.',
];
const product = (description) => ({
  id: 'product_facts',
  body: '## ADDITIONAL CONTEXT (auto-generated product facts: what Example has today)\nProduct: Example.\nWhat it is: ' + description,
});
for (const surface of ['landing', 'section']) {
  test('connected ' + surface + ' uses the same visitor direction once across server versions', () => {
    const { visitorIntent } = require('../src/main/visitor-intent.cjs');
    const title = 'build a new ' + surface;
    const normalized = new Set();
    for (const description of descriptions) {
      const match = visitorIntent(description, surface);
      assert.ok(match);
      const { typeId, role, direction } = match;
      const { brief } = selectLessons({ query: title, typeId, role, surface });
      const [ui, generic] = sections(title);
      const facts = product(description);
      const legacy = task(title, [ui, generic, facts]);
      const current = task(title, [ui, { ...generic, body: brief }, facts, { id: 'design_procedure', body: direction }]);
      for (const input of [legacy, current]) {
        assert.ok(input.includes(facts.body));
        assert.ok(input.includes(brief));
        assert.equal(input.split(direction).length, 2);
      }
      normalized.add(legacy.replaceAll(description, ''));
    }
    assert.equal(normalized.size, descriptions.length);
  });
}

test('ambiguous product facts and unverified guidance cannot authorize a visitor direction', () => {
  const title = 'build a new landing';
  const [ui, lesson] = sections(title);
  const facts = product(descriptions[0]);
  const { direction } = require('../src/main/visitor-intent.cjs').visitorIntent(descriptions[0], 'landing');
  for (const blocks of [
    [ui, lesson, facts, facts],
    [ui, lesson, facts, { ...facts, id: 'product-facts' }],
    [ui, lesson, { ...facts, id: 'product-facts' }],
    [ui, lesson, { ...facts, body: facts.body + '\nWhat it is: ' + descriptions[1] }],
    [ui, lesson, { ...facts, body: 'Asked for, NOT built yet: ' + descriptions[0] }],
    [ui, { ...lesson, body: lesson.body + '!' }, facts],
    [{ ...ui, body: ui.body + '!' }, lesson, facts],
    [ui, lesson, lesson, facts],
    [ui, facts],
  ])
    assert.ok(!task(title, blocks).includes(direction));
  assert.ok(!providerMessage('codex', title).includes(direction));
});

test('a bundled visitor selector change leaves the verified base lesson intact', (t) => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'visitor-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync(path.resolve(__dirname, '../src/main'), dir, { recursive: true });
  const title = 'build a new section';
  const taken = { task: { title }, brief: { sections: [...sections(title), product(descriptions[0])] } };
  const reader = require(path.join(dir, 'brief')).briefFiles;
  assert.ok(reader(taken)[0].text.includes('[ecommerce / shopper / section]'));
  fs.appendFileSync(path.join(dir, 'visitor-intent.cjs'), '\n');
  assert.ok(reader(taken)[0].text.includes(selectLessons({ query: title }).brief));
});

test('a long design procedure supplies the direction once across the complete file set', () => {
  const title = 'build a new landing';
  const { direction } = require('../src/main/visitor-intent.cjs').visitorIntent(descriptions[0], 'landing');
  const procedure = { id: 'design_procedure', body: direction + '\n\n' + 'Review the page.\n'.repeat(50) };
  const files = briefFiles({ task: { title }, brief: { sections: [...sections(title), product(descriptions[0]), procedure] } });
  assert.ok(files.length > 1);
  assert.equal(
    files
      .map((file) => file.text)
      .join('\n')
      .split(direction).length,
    2,
  );
});

test('repeating the request in the description keeps the original words and the correct visitor workflow', () => {
  for (const [description, detail] of [
    ['Visitors listen to a short pronunciation clip.', 'play and pause'],
    ['We let visitors crop photos without signing up.', 'guest tool'],
    ['We stock hand-dyed yarn for weavers.', 'yarn / shopper'],
  ]) {
    for (const title of ['build a new landing', 'build a new section']) {
      const input = task(title, [...sections(title), product(description)], title);
      assert.ok(input.includes(description));
      assert.ok(input.includes('## What to build\n\n' + title));
      assert.ok(input.includes(detail));
    }
  }
});

test('fresh local work checks permitted project content and working routes before choosing an action', () => {
  for (const title of ['build a new landing', 'build a new section']) {
    for (const agent of ['claude', 'codex']) {
      const session = { product_facts: product(descriptions[0]), workspace: { name: descriptions[1] } };
      const fresh = providerMessage(agent, title, session);
      assert.equal(fresh, launchOf(agent, { file: agent, message: title }).args.at(-1));
      assert.ok(fresh.includes('[general / general / ' + title.split(' ').at(-1) + ']'));
      assert.match(fresh, /Before choosing an action, check .*permitted page content.*working routes in this workspace/);
      assert.ok(!descriptions.some((description) => fresh.includes(description)));
    }
  }
});

test('verified access and channel constraints precede broad catalogue matches', () => {
  for (const title of ['build a new landing', 'build a new section']) {
    for (const [description, constraint] of [
      ['Only staff members with an account can view their payslips.', 'Never expose private records or offer registration'],
      ['We list guest cabins and accept reservation requests by phone only.', 'Use only the stated channel'],
      ['We publish a catalogue of rare books. Nothing is for sale.', 'Omit sales controls'],
      ['Our volunteer group lists weekend workshops and also sells handmade scarves.', '[general / general /'],
    ]) {
      const input = task(title, [...sections(title), product(description)], title);
      assert.ok(input.includes(constraint));
      assert.doesNotMatch(input, /working guest action|\[(?:community|booking|ecommerce) \//);
    }
  }
});

test('wizard template labels cannot override current access requirements', () => {
  const title = 'Build the landing page for this business';
  for (const template of ['shopify', 'saas', 'informational']) {
    const prefix = 'Business type: ' + template + '\nBrand: Sample\nDescription: ';
    const suffix = '\nCategory: ' + template;
    const restricted = task(title, sections(title), prefix + 'Only staff members with an account can view their payslips.' + suffix);
    assert.ok(restricted.includes('[information / reader / landing]'));
    const mixed = task(
      title,
      sections(title),
      prefix + 'Our volunteer group lists weekend workshops and also sells handmade scarves.' + suffix,
    );
    assert.ok(mixed.includes('[general / general / landing]'));
  }
});

test('a changed workflow helper cannot authorize visitor advice through a cached selector', (t) => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'visitor-steps-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync(path.resolve(__dirname, '../src/main'), dir, { recursive: true });
  const title = 'build a new landing';
  const taken = { task: { title }, brief: { sections: [...sections(title), product(descriptions[0])] } };
  const reader = require(path.join(dir, 'brief')).briefFiles;
  assert.ok(reader(taken)[0].text.includes('[ecommerce / shopper / landing]'));
  fs.appendFileSync(path.join(dir, 'visitor-steps.cjs'), '\n');
  assert.ok(reader(taken)[0].text.includes(selectLessons({ query: title }).brief));
});
