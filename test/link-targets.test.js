'use strict';

/** link-targets.test.js — where a path printed in a terminal leads, and which paths are files of the workspace. */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { relativeTarget, targetsOf, MOST_PATHS } = require('../src/main/link-targets');

const root = path.resolve('/work/site');
const cwd = path.resolve('/work/site/packages/web');

test('a path from the terminal’s folder, from the root, or absolute inside the root', () => {
  assert.equal(relativeTarget('src/app.js', { cwd, root }), 'packages/web/src/app.js');
  assert.equal(relativeTarget('./src/app.js', { cwd, root }), 'packages/web/src/app.js');
  assert.equal(relativeTarget('../api/index.js', { cwd, root }), 'packages/api/index.js');
  assert.equal(relativeTarget('/work/site/README.md', { cwd, root }), 'README.md');
  assert.equal(relativeTarget('README.md', { cwd: null, root }), 'README.md', 'no folder known: the root');
  assert.equal(relativeTarget('my notes/todo today.md', { cwd: root, root }), 'my notes/todo today.md');
  assert.equal(relativeTarget('ação/relatório.md', { cwd: root, root }), 'ação/relatório.md');
});

test('a path that leaves the folder leads nowhere', () => {
  assert.equal(relativeTarget('../../../etc/passwd', { cwd, root }), null);
  assert.equal(relativeTarget('../../etc/passwd', { cwd, root }), 'etc/passwd', 'two up from packages/web is still the root');
  assert.equal(relativeTarget('/etc/passwd', { cwd, root }), null);
  assert.equal(relativeTarget('~/.ssh/id_rsa', { cwd, root }), null);
  assert.equal(relativeTarget('/work/site-other/x.js', { cwd, root }), null, 'a sibling whose name starts the same');
  assert.equal(relativeTarget('', { cwd, root }), null);
  assert.equal(relativeTarget('.', { cwd: root, root }), null, 'the folder itself is not a file');
  assert.equal(relativeTarget('a\0b', { cwd, root }), null);
  assert.equal(relativeTarget('x/'.repeat(600), { cwd, root }), null, 'absurdly long');
});

test('the answers for a list of paths: in order, only files of the workspace that are there, the place kept', () => {
  const files = new Set([path.join(root, 'packages/web/src/app.js'), path.join(root, 'README.md')]);
  const locate = (rel) => {
    if (rel.split('/').includes('.git')) throw new Error('outside');
    return path.join(root, rel);
  };
  const exists = (full) => files.has(full);
  const answers = targetsOf(
    [
      { path: 'src/app.js', line: 12, column: 5 },
      { path: 'gone.js', line: 1 },
      { path: '../../README.md', line: '3' },
      { path: '/etc/passwd' },
      { path: '.git/config' },
      { path: 'src/app.js', line: 0, column: -1 },
      { path: 'src/app.js', line: 1e9, column: 2.5 },
      null,
    ],
    { cwd, root, locate, exists },
  );
  assert.deepEqual(answers, [
    { exists: true, rel: 'packages/web/src/app.js', line: 12, column: 5 },
    { exists: false },
    { exists: true, rel: 'README.md', line: 3, column: null },
    { exists: false },
    { exists: false },
    { exists: true, rel: 'packages/web/src/app.js', line: null, column: null },
    { exists: true, rel: 'packages/web/src/app.js', line: null, column: null },
    { exists: false },
  ]);
  assert.deepEqual(targetsOf('not a list', { cwd, root, locate, exists }), []);
  assert.equal(
    targetsOf(
      Array.from({ length: 100 }, () => ({ path: 'README.md' })),
      { cwd, root, locate, exists },
    ).length,
    MOST_PATHS,
  );
});
