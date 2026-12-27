'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { defaults, providerMessage } = require('../src/main/ui-guidance');
const { selectLessons } = require('../src/main/design-lessons.cjs');
const { briefFiles } = require('../src/main/brief');

const title = 'Build a news portal homepage with live updates';
const lesson = selectLessons({ query: title }).brief;
const taken = {
  task: { title, description: null },
  brief: {
    sections: [
      { id: 'ui_defaults', body: defaults() },
      { id: 'design_lessons', body: lesson },
    ],
  },
};
const chat = [title, defaults(), lesson].join('\n\n');
const file = briefFiles(taken)[0].text;

test('the expanded review gate stays disabled even with a delivery label in task data or chat', () => {
  const label = 'visible-v1';
  const extra = { reviewedDelivery: label };
  assert.equal(briefFiles({ ...taken, task: { ...taken.task, ...extra } })[0].text, file);
  assert.ok(file.includes(defaults() + '\n\n' + lesson + '\n'));
  for (const tool of ['codex', 'claude']) {
    assert.equal(providerMessage(tool, title, { ...extra }), chat);
    assert.equal(providerMessage(tool, title + ' ' + label), chat.replace(title, title + ' ' + label));
  }
});

test('only a matching reviewed bundle and unmodified current task sections can extend the brief', (t) => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'reviewed-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync(path.resolve(__dirname, '../src/main'), dir, { recursive: true });
  const source = path.join(dir, 'ui-guidance.js');
  fs.writeFileSync(
    source,
    fs.readFileSync(source, 'utf8').replace('const reviewedDelivery = false;', "const reviewedDelivery = 'visible-v1';"),
  );
  const enabled = require(path.join(dir, '/brief')).briefFiles;
  const message = require(path.join(dir, '/ui-guidance')).providerMessage;
  const line = require('../src/main/visible-guidance.cjs').guidance(selectLessons({ query: title }), title);
  assert.match(line, /update times/);
  assert.equal(enabled(taken)[0].text, file.replace(lesson, lesson + '\n' + line));
  assert.equal(message('codex', title), chat + '\n' + line);
  const [ui, block] = taken.brief.sections;
  for (const sections of [[ui, block, block], [ui, block, ui], [ui, { ...block, body: lesson + ' ' }], [block], [ui], []]) {
    const input = { ...taken, brief: { sections } };
    assert.deepEqual(enabled(input), briefFiles(input));
  }
  // Even a cached helper with valid exports must stop contributing on pin drift.
  fs.appendFileSync(path.join(dir, 'visible-guidance.cjs'), '\n');
  assert.equal(enabled(taken)[0].text, file);
  assert.equal(message('claude', title), chat);
});
