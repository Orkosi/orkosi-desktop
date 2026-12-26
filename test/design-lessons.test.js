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
