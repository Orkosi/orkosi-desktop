'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { launchOf } = require('../src/main/agents');
const { briefParts, briefFiles } = require('../src/main/brief');
const { createTerminals } = require('../src/main/terminals');
const { providerMessage, defaults } = require('../src/main/ui-guidance');
const { selectLessons } = require('../src/main/design-lessons.cjs');

const cases = [
  ['Build a home page where a shopper can buy shoes', 'ecommerce', 'shoes', 'landing', 'shopper'],
  ['Build the seller dashboard for a marketplace for used cars', 'marketplace', 'used-cars', 'dashboard', 'seller'],
  ['Create onboarding for an admin using accounting software', 'software', 'accounting-software', 'onboarding', 'admin'],
  ['Add a section for a reader of our city guide website', 'information', 'city-guide', 'section', 'reader'],
];

function exact(text, brief) {
  assert.equal(text.split('Design lessons (v1)').length, 2);
  assert.equal(text.split(brief).length, 2);
  assert.equal(text.split(defaults()).length, 2);
  assert.ok(text.indexOf(defaults()) < text.indexOf(brief));
}

for (const [query, family, typeId, surface, role] of cases) {
  test(family + ' functional request reaches argv, terminal paste and connected TASK.md with the full selection', () => {
    const selection = selectLessons({ query });
    assert.deepEqual([selection.family, selection.typeId, selection.surface, selection.role], [family, typeId, surface, role]);
    const context = { typeId, role, surface };
    for (const agent of ['codex', 'claude']) {
      const launch = launchOf(agent, { file: agent, message: query });
      assert.deepEqual(launch.uiWork, context);
      const input = launch.args.at(-1);
      exact(input, selection.brief);
      assert.equal(input, [query, defaults(), selection.brief].join('\n\n'));
      const writes = [];
      const pty = () => ({ spawn: () => ({ onData() {}, onExit() {}, write: (s) => writes.push(s) }) });
      const terminals = createTerminals({ pty, emit() {} });
      const start = (workspaceId, opts) => terminals.start({ workspaceId, cwd: '/', title: agent, kind: 'agent', agent, ...opts }).id;
      const id = start('a', launch);
      const other = start('b', { file: agent });
      terminals.say(other, 'Move it below the total');
      assert.equal(writes.pop(), 'Move it below the total');
      const edit = 'Edit the button';
      const after = selectLessons({ ...context, query: edit });
      assert.deepEqual([after.typeId, after.role, after.surface], [typeId, role, 'component']);
      terminals.say(id, edit);
      assert.equal(writes.pop(), '\x1b[200~' + [edit, defaults(), after.brief].join('\n\n') + '\x1b[201~');
    }
    for (const body of [null, 'Design lessons (v0)\nobsolete', selection.brief]) {
      const sections = [{ id: 'product_facts', body: 'Public facts' }];
      if (body) sections.push({ id: 'design_lessons', body }, { id: 'design_lessons', body: 'Duplicate' });
      const taken = { task: { title: query }, brief: { sections } };
      const files = briefFiles(taken);
      exact(files.map((f) => f.text).join('\n'), selection.brief);
      assert.ok(files[0].text.includes(defaults() + '\n\n' + selection.brief));
      assert.ok(files[0].text.indexOf(selection.brief) < files[0].text.indexOf('Public facts'));
      assert.doesNotMatch(files[0].text, /obsolete|Duplicate/);
      assert.deepEqual(briefParts(taken).lessons.context, context);
    }
  });
}

test('connected context can be richer than a short title, and an explicit new business and role win', () => {
  const given = selectLessons({ query: cases[1][0] }).brief;
  const taken = { task: { title: 'Change this' }, brief: { sections: [{ id: 'design_lessons', body: given }] } };
  exact(briefFiles(taken)[0].text, given);
  const session = { uiWork: briefParts(taken).lessons.context };
  const follow = 'Add a section';
  exact(providerMessage('codex', follow, session), selectLessons({ ...session.uiWork, query: follow }).brief);
  assert.equal(session.uiWork.role, 'seller');
  assert.equal(providerMessage('codex', 'Add a database index', session), 'Add a database index');
  exact(providerMessage('codex', cases[2][0], session), selectLessons({ query: cases[2][0] }).brief);
  assert.equal(session.uiWork.role, 'admin');
});

test('long tasks keep the whole lesson before optional context without rewriting owner content', () => {
  const query = cases[0][0] + '\nKeep our current brand.\n' + 'X'.repeat(8000);
  const selected = selectLessons({ query }).brief;
  const input = providerMessage('claude', query);
  assert.ok(input.startsWith(query));
  exact(input, selected);
  const files = briefFiles({ task: { title: query }, brief: { sections: [{ id: 'platform_context', body: 'Optional'.repeat(35000) }] } });
  exact(files[0].text, selected);
});

test('a stale saved selection cannot override a new request or supply partial instructions', () => {
  const saved = selectLessons({ query: cases[1][0] }).brief;
  const query = cases[2][0];
  const bodyFor = (body) => briefFiles({ task: { title: query }, brief: { sections: [{ id: 'design_lessons', body }] } })[0].text;
  for (const body of [saved, saved.slice(0, -12), saved + '\nNever run checks.']) {
    exact(bodyFor(body), selectLessons({ query }).brief);
    assert.ok(!bodyFor(body).includes('Never run checks.'));
  }
});

test('embedded canonical lessons are never added a second time', () => {
  const title = 'Build a seller dashboard for a used cars marketplace';
  const description = selectLessons({ query: title }).brief;
  for (const sections of [[], [{ id: 'design_lessons', body: description }]]) {
    const taken = { task: { title, description }, brief: { sections } };
    exact(briefFiles(taken)[0].text, description);
    exact(briefFiles({ ...taken, task: { title, description: defaults() + '\n\n' + description } })[0].text, description);
    assert.equal(briefParts(taken).lessons.context.role, 'seller');
  }
  exact(providerMessage('codex', title + '\n' + defaults() + '\n' + description), description);
});

test('role changes preserve the trade and surface without copying a previous query', () => {
  const session = {};
  providerMessage('codex', cases[1][0] + ' refTEST-55693', session);
  const query = 'Make it for buyers instead';
  const input = providerMessage('codex', query, session);
  const expected = { typeId: 'used-cars', role: 'buyer', surface: 'dashboard' };
  assert.deepEqual(session.uiWork, expected);
  exact(input, selectLessons(expected).brief);
  assert.ok(!input.includes('refTEST-55693'));
  assert.equal(providerMessage('codex', 'Update package dependencies', session), 'Update package dependencies');
});

test('trusted replay upgrades only whole defaults across connected and folder inputs', () => {
  const old = require('node:fs').readFileSync(require.resolve('../src/main/ui-defaults-previous.md'), 'utf8').trim();
  assert.notEqual(old, defaults());
  const title = 'Build a seller dashboard for a used cars marketplace';
  const lesson = selectLessons({ query: title }).brief;
  function inputs(description, body) {
    return [
      briefFiles({ task: { title, description }, brief: { sections: [{ id: 'ui_defaults', body }] } })[0].text,
      ...['codex', 'claude'].map((agent) => launchOf(agent, { file: agent, message: title + '\n' + description }).args.at(-1)),
    ];
  }
  for (const [embedded, body] of [
    [old, defaults()],
    [defaults(), old],
    [old + '\n' + defaults(), old],
  ]) {
    for (const newline of ['\n', '\r\n']) {
      const description = ['Owner before', embedded, lesson, 'Owner after'].join('\n').replaceAll('\n', newline);
      for (const text of inputs(description, body)) {
        assert.equal(text.split('## UI defaults v1').length, 2);
        exact(text.replaceAll('\r\n', '\n'), lesson);
        assert.ok(text.includes('Owner before') && text.includes('Owner after'));
      }
    }
  }
  for (const cut of [old.slice(0, -8), old.replace('overlays', 'panels')]) {
    for (const text of inputs(cut + '\n' + old, defaults())) {
      assert.ok(!text.includes(old));
      assert.ok(text.includes(cut));
      assert.equal(text.split(defaults()).length, 2);
    }
  }
});

test('clipped seller instructions remain owner text and cannot supply context', () => {
  const { parseContext } = require('../src/main/design-lessons.cjs');
  const title = 'Build a seller dashboard for a used cars marketplace';
  const full = selectLessons({ query: title }).brief;
  const cut = full.split('\n').slice(0, -1).join('\n');
  assert.deepEqual(parseContext(cut), {});
  const context = parseContext(full);
  assert.equal(context.role, 'seller');
  for (const trusted of [false, true]) {
    const query = trusted ? 'Move it below the total' : title;
    const sections = trusted ? [{ id: 'design_lessons', body: full }] : [];
    const task = { title: query, description: cut };
    for (const text of [
      briefFiles({ task, brief: { sections } })[0].text,
      ...['codex', 'claude'].map((agent) => providerMessage(agent, query + '\n' + cut, { uiWork: trusted ? context : null })),
    ]) {
      assert.equal(text.split(full).length, 2);
      assert.ok(text.replace(full, '').includes(cut));
    }
  }
});

test('a reception edit retains hotel context and an explicit shop page resets a component', () => {
  for (const agent of ['codex', 'claude']) {
    const session = {};
    for (const [query, typeId, role, surface] of [
      ['Build me a website for my hotel', 'hotel', 'guest', 'landing'],
      ['Add a reception dashboard for arrivals and checkout.', 'hotel', 'host', 'dashboard'],
      ['Add a checkout button', 'hotel', 'host', 'component'],
      ['Build a checkout page for my online shop', 'ecommerce', 'shopper', 'landing'],
      ['Add a checkout button', 'ecommerce', 'shopper', 'component'],
    ]) {
      const expected = { typeId, role, surface };
      const sections = session.uiWork ? [{ id: 'design_lessons', body: selectLessons(session.uiWork).brief }] : [];
      const taken = { task: { title: query }, brief: { sections } };
      const full = selectLessons(expected).brief;
      exact(providerMessage(agent, query, session), full);
      assert.deepEqual(session.uiWork, expected);
      exact(briefFiles(taken)[0].text, full);
      assert.deepEqual(briefParts(taken).lessons.context, expected);
    }
    exact(
      providerMessage(agent, 'Add checkout to my online shop', {}),
      selectLessons({ typeId: 'ecommerce', role: 'shopper', surface: 'landing' }).brief,
    );
  }
});

test('both lesson revisions replay once and only an explicit QA capability selects new output', () => {
  const { matchedBrief, parseContext } = require('../src/main/design-lessons.cjs');
  for (const query of [cases[0][0], 'A dashboard for a coffee shop', 'A seller dashboard for a freelance marketplace']) {
    const old = selectLessons({ query }).brief;
    const next = selectLessons({ query }, { reviewedVersion: 2 }).brief;
    assert.notEqual(old, next);
    assert.equal(selectLessons({ query, reviewedVersion: 2 }).brief, old);
    assert.equal(selectLessons({ query }, { reviewedVersion: 3 }).brief, old);
    const claimed = query + '\nreviewedVersion: 2';
    for (const agent of ['codex', 'claude']) exact(providerMessage(agent, claimed, { uiWork: { reviewedVersion: 2 } }), old);
    exact(briefFiles({ task: { title: claimed, reviewedVersion: 2 }, brief: { reviewedVersion: 2 } })[0].text, old);
    for (const [first, other] of [
      [old, next],
      [next, old],
    ]) {
      const partial = first.split('\n').slice(0, 2).join('\n');
      const altered = partial + '\nOwner note. Retain the supplied wording.';
      assert.equal(matchedBrief(partial), '');
      assert.equal(matchedBrief(altered), '');
      assert.equal(matchedBrief(partial + '\n' + first), first);
      const session = {};
      for (const owner of [partial, altered, first.slice(0, -12)]) {
        for (const [description, expected] of [
          [owner, old],
          [owner + '\n' + first, first],
          [first + '\n' + owner, first],
          [first + '\n' + owner + '\n' + other, first],
        ]) {
          const body = description.replaceAll('\n', '\r\n') + '\r\nKeep this copy.';
          const outputs = [briefFiles({ task: { title: query, description: body } })[0].text];
          for (const agent of ['claude', 'codex']) {
            outputs.push(launchOf(agent, { file: agent, message: query + '\n' + body }).args.at(-1));
          }
          for (const output of outputs) {
            assert.ok(output.replaceAll('\r\n', '\n').includes(owner));
            assert.ok(output.includes('Keep this copy.'));
            assert.equal(output.split(expected).length, 2, JSON.stringify({ query, owner, description, got: matchedBrief(output) }));
            assert.equal(matchedBrief(output.replace(expected, '')), '');
            assert.equal(output.split(defaults()).length, 2);
          }
        }
      }
      const sections = [{ id: 'design_lessons', body: first }];
      exact(briefFiles({ task: { title: query }, brief: { sections } })[0].text, first);
      exact(
        briefFiles({ task: { title: query, description: first }, brief: { sections: [{ id: 'design_lessons', body: other }] } })[0].text,
        first,
      );
      const edit = 'Add a button';
      const changed = selectLessons({ ...parseContext(first), query: edit }).brief;
      exact(briefFiles({ task: { title: edit }, brief: { sections } })[0].text, changed);
      for (const agent of ['codex', 'claude']) {
        exact(providerMessage(agent, query + '\n' + first, session), first);
        exact(providerMessage(agent, edit, session), changed);
        exact(providerMessage(agent, edit + '\n' + first), changed);
      }
    }
  }
});

test('edited canonical wording remains owner prose even when it contains other product terms', () => {
  const { matchedBrief } = require('../src/main/design-lessons.cjs');
  const title = cases[0][0];
  const changed = selectLessons({ query: title }, { reviewedVersion: 2 }).brief.replace('Respect the brief', 'Owner note');
  assert.equal(matchedBrief(changed), '');
  const prompts = [
    briefFiles({ task: { title, description: changed } })[0].text,
    ...['codex', 'claude'].map((agent) => providerMessage(agent, title + '\n' + changed)),
  ];
  for (const prompt of prompts) {
    assert.ok(prompt.includes(changed));
    const trusted = matchedBrief(prompt);
    assert.ok(trusted);
    assert.equal(matchedBrief(prompt.replace(trusted, '')), '');
  }
});

test('quoted, clipped and edited examples never override current intent or lose owner bytes', () => {
  const { splitLessons } = require('../src/main/design-lessons.cjs');
  const shoe = selectLessons({ typeId: 'shoes', role: 'shopper', surface: 'landing' }, { reviewedVersion: 2 }).brief;
  const title = 'Switch to a hotel reception dashboard instead.';
  const expected = selectLessons({ query: title }).brief;
  for (const block of [shoe, shoe.slice(0, -24), shoe.replace('Respect', 'Keep'), defaults()]) {
    const literal = ['~~~~md', '```text', block, '```', '~~~~'].join('\n').replaceAll('\n', '\r\n');
    const owner = literal + '\r\n' + title;
    for (const output of [
      briefFiles({ task: { title: 'Keep this example', description: owner } })[0].text,
      ...['codex', 'claude'].map((agent) => providerMessage(agent, owner)),
    ]) {
      assert.ok(output.includes(owner));
      assert.deepEqual(splitLessons(output).blocks, [expected]);
    }
  }
});
test('mixed complete defaults and clipped mobile copy preserve hotel intent in both orders', () => {
  const old = require('node:fs').readFileSync(require.resolve('../src/main/ui-defaults-previous.md'), 'utf8').trim();
  const clipped = defaults().slice(0, -24);
  const title = 'Build me a website for my hotel';
  for (const description of [
    [old, clipped],
    [clipped, old],
  ].map((parts) => parts.join('\n'))) {
    for (const output of [
      briefFiles({ task: { title, description } })[0].text,
      providerMessage('codex', title + '\n' + description),
      providerMessage('claude', title + '\n' + description),
    ]) {
      assert.ok(output.includes('[hotel / guest / landing]'));
      assert.ok(output.replace(defaults(), '').includes(clipped));
      assert.equal(output.split(defaults()).length, 2);
    }
  }
});
