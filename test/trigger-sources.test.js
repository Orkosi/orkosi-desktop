'use strict';

/**
 * trigger-sources.test.js — what each trigger looks at: the open pull requests of the folder's repository as events
 * that change with their head, the failing checks of the branch's pull request, the tasks of Orkosi that are not
 * over, the files of a place inside the folder; and the words a person gets when a source cannot be read.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { createTriggerSources, NO_SERVICE } = require('../src/main/trigger-sources');

const setUp = (answers = {}) => {
  const asked = [];
  const sources = createTriggerSources({
    workspaces: {
      byId: (id) =>
        ({
          site: { id: 'site', dir: '/w/site' },
          cafe: { id: 'cafe', dir: '/w/cafe', product: 'harbor-cafe' },
          far: { id: 'far', dir: '/w/far', remote: { host: 'box' } },
        })[id] || null,
    },
    openPullsOf: async (ws) => answers.pulls?.(ws) ?? { available: false, pulls: [] },
    pullOf: async (id) => answers.pull?.(id) ?? { available: false, found: false },
    connected: () => Boolean(answers.connected),
    listTasks: async (query) => {
      asked.push(query);
      return answers.tasks || [];
    },
    place: (id, rel) => {
      if (rel.includes('..')) throw new Error('That file is outside the workspace.');
      return { full: `/w/${id}/${rel}`, rel };
    },
    filesOf: (full, rel) => [{ key: `${rel || 'README.md'}@1:2`, words: `${full} read` }],
  });
  return { sources, asked };
};

test('pull requests: one event per pull request and its head; a service that cannot be read is said', async () => {
  const { sources } = setUp({
    pulls: () => ({
      available: true,
      host: 'Gitea',
      pulls: [
        { number: 7, title: 'A new footer', sha: 'a'.repeat(40), url: 'http://g/ana/site/pulls/7' },
        { number: 8, title: 'Opening   hours', sha: null, url: null },
      ],
    }),
  });
  assert.deepEqual(await sources.pull('site'), [
    { key: `7@${'a'.repeat(40)}`, words: 'Pull request #7 (A new footer) was opened or updated on Gitea: http://g/ana/site/pulls/7.' },
    { key: '8@Opening hours', words: 'Pull request #8 (Opening hours) was opened or updated on Gitea.' },
  ]);
  await assert.rejects(setUp().sources.pull('site'), new RegExp(NO_SERVICE.slice(0, 40)));
  await assert.rejects(
    setUp({ pulls: () => ({ available: true, why: 'signed-out', pulls: [] }) }).sources.pull('site'),
    /gh is not signed in to GitHub/,
  );
  await assert.rejects(
    setUp({ pulls: () => ({ available: true, gitlab: true, why: 'signed-out', pulls: [] }) }).sources.pull('site'),
    /glab is not signed in to GitLab/,
  );
  await assert.rejects(
    setUp({ pulls: () => ({ available: true, why: 'Gitea answered: rate limit', pulls: [] }) }).sources.pull('site'),
    /rate limit/,
  );
  await assert.rejects(setUp().sources.pull('far'), /another computer/);
  await assert.rejects(setUp().sources.pull('gone'), /no longer on this computer/);
});

test('checks: one event per failing check of the branch’s pull request, none when it is green or there is none', async () => {
  const { sources } = setUp({
    pull: () => ({ available: true, found: true, number: 12, url: 'https://github.com/o/r/pull/12', failing: ['lint', 'unit tests'] }),
  });
  assert.deepEqual(await sources.checks('site'), [
    { key: '12:lint', words: 'The check lint failed on pull request #12 of this branch: https://github.com/o/r/pull/12.' },
    { key: '12:unit tests', words: 'The check unit tests failed on pull request #12 of this branch: https://github.com/o/r/pull/12.' },
  ]);
  assert.deepEqual(await setUp({ pull: () => ({ available: true, found: true, number: 12, failing: [] }) }).sources.checks('site'), []);
  assert.deepEqual(await setUp({ pull: () => ({ available: true, found: false, why: 'none' }) }).sources.checks('site'), []);
  assert.deepEqual(
    await setUp({ pull: () => ({ available: true, found: true, gitlab: true, number: 3, failing: ['the pipeline'] }) }).sources.checks(
      'site',
    ),
    [{ key: '3:the pipeline', words: 'The check the pipeline failed on merge request !3 of this branch.' }],
  );
  await assert.rejects(setUp().sources.checks('site'), /no service the app can read/);
  await assert.rejects(
    setUp({ pull: () => ({ available: true, found: false, why: 'signed-out' }) }).sources.checks('site'),
    /gh is not signed in/,
  );
});

test('tasks: the ones that are not over, of the folder’s product when it has one; needs the connection', async () => {
  const tasks = [
    { id: '501', title: 'Add opening hours', status: 'backlog', product_slug: 'harbor-cafe' },
    { id: '502', title: 'Menu page', status: 'in_progress', product_slug: 'harbor-cafe' },
    { id: '503', title: 'Contact form', status: 'done', product_slug: 'harbor-cafe' },
    { id: 'x', title: 'no id', status: 'todo' },
    { id: '600', title: '', status: 'cancelled' },
  ];
  const { sources, asked } = setUp({ connected: true, tasks });
  assert.deepEqual(await sources.task('cafe'), [
    { key: '501', words: 'Task 501 (Add opening hours) was assigned in Orkosi, in harbor-cafe.' },
    { key: '502', words: 'Task 502 (Menu page) was assigned in Orkosi, in harbor-cafe.' },
  ]);
  assert.deepEqual(asked, [{ product: 'harbor-cafe', limit: 100 }]);
  await sources.task('site');
  assert.deepEqual(asked[1], { limit: 100 }, 'a plain folder: the tasks of every product');
  await assert.rejects(setUp({ connected: false }).sources.task('site'), /Connect this computer to Orkosi first/);
});

test('files: the place inside the folder, never outside it', async () => {
  const { sources } = setUp();
  assert.deepEqual(await sources.file('site', { kind: 'file' }), [{ key: 'README.md@1:2', words: '/w/site/ read' }]);
  assert.deepEqual(await sources.file('site', { kind: 'file', path: 'src' }), [{ key: 'src@1:2', words: '/w/site/src read' }]);
  await assert.rejects(sources.file('site', { kind: 'file', path: '../other' }), /outside the workspace/);
});
