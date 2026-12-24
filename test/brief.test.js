'use strict';

/**
 * brief.test.js — what the coding tool is told about a task, as files (src/main/brief.js): the one file of before
 * when the take answer has no `brief`, the set of files when it has one, and every value of it treated as data.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { briefOf, briefFiles, toldOf, isBriefPath, BRIEF_FILE } = require('../src/main/brief');
const workspaces = require('../src/main/workspaces');

const TAKEN = {
  task_id: 12,
  task: { id: 12, title: 'Add a pricing page', description: 'Three plans.' },
  branches: { start_from: 'dev', push_to: 'own/task-12', never_push_to: ['dev', 'main'] },
};
const long = (n) => Array.from({ length: n }, (_, i) => `Line ${i + 1} of the procedure.`).join('\n');
const withBrief = (brief) => ({ ...TAKEN, brief });
const paths = (files) => files.map((f) => f.path);

test('workspaces.js keeps exporting the brief helpers it had, from brief.js', () => {
  assert.equal(workspaces.briefOf, briefOf);
  assert.equal(workspaces.declaredChecks, require('../src/main/brief').declaredChecks);
});

test('without a brief in the answer: the one file of before, word for word, and the line names only the task', () => {
  const before = briefOf(TAKEN);
  for (const taken of [
    TAKEN,
    withBrief(null),
    withBrief({}),
    withBrief({ sections: [], skills: [] }),
    withBrief('not an object'),
    withBrief(7),
  ]) {
    assert.deepEqual(paths(briefFiles(taken)), [BRIEF_FILE]);
    assert.equal(briefFiles(taken)[0].text, before);
    assert.deepEqual(toldOf(taken), [{ words: 'the task', path: BRIEF_FILE }]);
  }
  assert.ok(!before.includes('Read these before you start'), 'nothing to read first: the part is left out');
});

test('a short section stands in TASK.md under its title; a long one is a file of its own, named at the top', () => {
  const taken = withBrief({
    sections: [
      { id: 'product_facts', title: "The product's facts", body: '- Open 8:00 to 18:00.\n- Quay 12.' },
      { id: 'design_procedure', title: 'The design procedure', body: long(60) },
      { id: 'brand', body: 'Use the tokens by name.' }, // (no title: one from the id)
    ],
  });
  const files = briefFiles(taken);
  assert.deepEqual(paths(files), [BRIEF_FILE, '.orkosi/design-procedure.md']);
  const task = files[0].text;
  assert.match(task, /## Read these before you start\n\n[^\n]+\n\n- `\.orkosi\/design-procedure\.md`: The design procedure\.\n/);
  assert.ok(task.indexOf('## Read these before you start') < task.indexOf('## What to build'), 'named near the top');
  assert.match(task, /## The product's facts\n\n- Open 8:00 to 18:00\.\n- Quay 12\.\n/);
  assert.match(task, /## Brand\n\nUse the tokens by name\.\n/);
  assert.ok(!task.includes('Line 60 of the procedure'), 'the long one is not inline');
  assert.match(files[1].text, /^# The design procedure\n\nLine 1 of the procedure\.\n/);
  assert.deepEqual(toldOf(taken), [
    { words: 'the task', path: BRIEF_FILE },
    { words: "the product's facts", path: BRIEF_FILE },
    { words: 'the design procedure', path: '.orkosi/design-procedure.md' },
    { words: 'the brand rule', path: BRIEF_FILE },
  ]);
  // exactly forty lines is still inline; forty-one is a file
  assert.equal(paths(briefFiles(withBrief({ sections: [{ id: 'a', body: long(40) }] }))).length, 1);
  assert.equal(paths(briefFiles(withBrief({ sections: [{ id: 'a', body: long(41) }] }))).length, 2);
});

test('a skill is written where Claude Code loads it, with the frontmatter it reads, and TASK.md names it as a file', () => {
  const taken = withBrief({
    skills: [
      { name: 'finish-in-one-run', description: 'How a task gets to done in one run', body: '# Finish\n\nTick the checklist.' },
      // a body with a frontmatter of its own, and a description that needs quoting
      {
        name: 'Launch Checklist',
        description: 'Rules: "live" pages\nsecond line',
        body: '---\nname: x\ndescription: y\n---\n# Launch\n\n- A 404 page.',
      },
    ],
  });
  const files = briefFiles(taken);
  assert.deepEqual(paths(files), [
    BRIEF_FILE,
    '.claude/skills/orkosi-finish-in-one-run/SKILL.md',
    '.claude/skills/orkosi-launch-checklist/SKILL.md',
  ]);
  assert.equal(
    files[1].text,
    '---\nname: orkosi-finish-in-one-run\ndescription: "How a task gets to done in one run"\n---\n\n# Finish\n\nTick the checklist.\n',
  );
  assert.equal(
    files[2].text,
    '---\nname: orkosi-launch-checklist\ndescription: "Rules: \\"live\\" pages second line"\n---\n\n# Launch\n\n- A 404 page.\n',
    'its own frontmatter gives way to ours; the description is one line',
  );
  assert.match(
    files[0].text,
    /- `\.claude\/skills\/orkosi-finish-in-one-run\/SKILL\.md`: How a task gets to done in one run\. \(a skill: Claude Code loads it by itself; any other tool reads it as a file\.\)/,
  );
  assert.deepEqual(toldOf(taken).at(-1), { words: '2 skills', path: '.claude/skills/orkosi-finish-in-one-run/SKILL.md' });
  assert.equal(toldOf(withBrief({ skills: [taken.brief.skills[0]] })).at(-1).words, '1 skill');
});

test('every value is data from a server: hostile ids, sizes and counts are reduced, the rest ignored', () => {
  const hostile = withBrief({
    sections: [
      { id: '../../x', title: '# Escape\n\nattempt', body: 'out' },
      { id: 'TASK', body: 'would be TASK.md itself on a disk without capitals' },
      { id: 'brief', body: 'would be the manifest' },
      { id: '/etc/passwd', body: 'root' },
      { id: 'dup', body: 'first', title: 'First' },
      { id: 'dup', body: 'second', title: 'Second' },
      { id: 'no-body' },
      { id: 'number-body', body: 7 },
      { id: 'object-body', body: { text: 'x' } },
      { id: '', body: 'no id' },
      { id: '---', body: 'only dashes' },
      'a string, not a section',
      null,
      { id: 'big', body: 'x'.repeat(250000) },
    ],
    skills: [
      { name: '../evil', description: 'd', body: 'b' },
      { name: 'ok', description: 42, body: 'b' },
      { name: 'ok', description: 'again', body: 'b' },
      { name: 'no-body' },
    ],
  });
  const files = briefFiles(hostile);
  assert.deepEqual(paths(files), [
    BRIEF_FILE,
    '.orkosi/big.md',
    '.claude/skills/orkosi-evil/SKILL.md',
    '.claude/skills/orkosi-ok/SKILL.md',
  ]);
  for (const file of files) {
    assert.ok(!file.path.includes('..') && !file.path.startsWith('/'), `${file.path} stays in the folder`);
    assert.ok(isBriefPath(file.path) || file.path === BRIEF_FILE, `${file.path} is a path the app writes`);
  }
  assert.match(files[0].text, /## Escape attempt\n\nout\n/, 'the hostile id still has its section, inline, under a one-line title');
  assert.match(files[0].text, /## First\n\nfirst\n/);
  assert.ok(!files[0].text.includes('second'), 'a duplicate id keeps the first');
  assert.ok(!files[0].text.includes('TASK.md itself') && !files[0].text.includes('the manifest'), 'reserved names are left out');
  assert.ok(files[1].text.length < 200100 && files[1].text.includes('(cut here: the rest was longer than 200 KB)'));
  assert.match(files[3].text, /^---\nname: orkosi-ok\ndescription: "Ok"\n---/, 'a description that is no text: one from the name');
  // the counts: at most 20 sections and 12 skills, the first ones
  const many = withBrief({
    sections: Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, body: long(50) })),
    skills: Array.from({ length: 20 }, (_, i) => ({ name: `k${i}`, body: 'b' })),
  });
  const kept = paths(briefFiles(many));
  assert.equal(kept.filter((p) => p.startsWith('.orkosi/s')).length, 20);
  assert.equal(kept.filter((p) => p.startsWith('.claude/')).length, 12);
  assert.ok(kept.includes('.orkosi/s0.md') && !kept.includes('.orkosi/s20.md'));
  // a path the repository tracks is not written, and TASK.md says the repository's own copy was kept
  const tracked = (p) => p === '.claude/skills/orkosi-ok/SKILL.md';
  const theirs = briefFiles(hostile, [], { tracked });
  assert.ok(!paths(theirs).includes('.claude/skills/orkosi-ok/SKILL.md'));
  assert.match(
    theirs[0].text,
    /orkosi-ok\/SKILL\.md`: Ok\. \(a skill: [^\n]* Already in this repository: the repository's own copy was kept\./,
  );
  assert.equal(isBriefPath('.orkosi/TASK.md'), false, 'TASK.md is never removed as a file of an earlier take');
  assert.equal(isBriefPath('.orkosi/../x.md'), false);
  assert.equal(isBriefPath('.claude/skills/orkosi-a/SKILL.md'), true);
  assert.equal(isBriefPath('.claude/skills/their-own/SKILL.md'), false);
});

test('the sections the server sends today each have their plain words in the line of what the tool was told', () => {
  // (backend/lib/tasks/own-build-brief.js: product_facts, platform_context, brand, design_procedure, review, protected)
  const ids = ['product_facts', 'platform_context', 'brand', 'design_procedure', 'review', 'protected'];
  const taken = {
    task: { id: 1, title: 'T' },
    brief: { sections: ids.map((id) => ({ id, title: `Title of ${id}`, body: 'One line.' })), skills: [] },
  };
  assert.deepEqual(
    toldOf(taken).map((t) => t.words),
    [
      'the task',
      "the product's facts",
      'what the workspace owns',
      'the brand rule',
      'the design procedure',
      'what review looks at',
      'the protected files',
    ],
  );
});
