'use strict';

/** file-tabs.test.js — the tabs of the file pane: one per file, the one in front, closing and reopening, names, what is kept. */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/file-tabs.js');

test('a file opened twice is one tab, and comes to the front with the new place in it', async () => {
  const { noTabs, openTab } = await load();
  let s = openTab(noTabs(), { path: 'a.md', view: 'file' });
  s = openTab(s, { path: 'b.md', view: 'changes', line: 3, asked: 1 });
  assert.deepEqual(
    s.list.map((t) => t.path),
    ['a.md', 'b.md'],
  );
  assert.equal(s.active, 'b.md');
  s = openTab(s, { path: 'a.md', view: 'file', line: 9, asked: 2 });
  assert.equal(s.list.length, 2);
  assert.equal(s.active, 'a.md');
  assert.deepEqual(s.list[0], { path: 'a.md', view: 'file', line: 9, asked: 2, dirty: false, gone: false });
  assert.equal(openTab(s, null), s);
  assert.equal(openTab(s, { path: '' }), s);
});

test('closing: the neighbour to the right comes to the front, else the one to the left; the closed one can be reopened', async () => {
  const { noTabs, openTab, closeTab, reopenTab, MOST_CLOSED } = await load();
  let s = ['a', 'b', 'c', 'd'].reduce((was, p) => openTab(was, { path: p, view: 'file' }), noTabs());
  s = { ...s, active: 'b' };
  s = closeTab(s, 'b');
  assert.deepEqual(
    s.list.map((t) => t.path),
    ['a', 'c', 'd'],
  );
  assert.equal(s.active, 'c');
  s = closeTab(s, 'd');
  assert.equal(s.active, 'c', 'another tab closed: the front one stays');
  s = { ...s, active: 'c' };
  s = closeTab(s, 'c');
  assert.equal(s.active, 'a', 'the last one: its left neighbour');
  s = closeTab(s, 'a');
  assert.deepEqual(s, { list: [], active: null, closed: ['a', 'c', 'd', 'b'] });
  assert.equal(closeTab(s, 'zzz'), s);
  s = reopenTab(s);
  assert.deepEqual([s.active, s.list.map((t) => t.path), s.closed], ['a', ['a'], ['c', 'd', 'b']]);
  s = reopenTab(reopenTab(reopenTab(s)));
  assert.deepEqual([s.list.map((t) => t.path), s.closed], [['a', 'c', 'd', 'b'], []]);
  assert.equal(reopenTab(s), s, 'nothing left to reopen');
  // at most ten are remembered
  let many = Array.from({ length: 15 }, (_, n) => `f${n}`).reduce((was, p) => openTab(was, { path: p, view: 'file' }), noTabs());
  for (let n = 0; n < 15; n += 1) many = closeTab(many, `f${n}`);
  assert.equal(many.closed.length, MOST_CLOSED);
  assert.equal(many.closed[0], 'f14');
  // a file opened again is no longer "closed"
  const back = openTab(many, { path: 'f14', view: 'file' });
  assert.equal(back.closed.includes('f14'), false);
});

test('marks: unsaved edits and a file gone from the disk; a mark that changes nothing is the same state', async () => {
  const { noTabs, openTab, markTab } = await load();
  const s = openTab(noTabs(), { path: 'a', view: 'file' });
  const dirty = markTab(s, 'a', { dirty: true });
  assert.equal(dirty.list[0].dirty, true);
  assert.equal(markTab(dirty, 'a', { dirty: true }), dirty);
  assert.equal(markTab(s, 'nope', { dirty: true }), s);
  assert.equal(markTab(s, 'a', { gone: true }).list[0].gone, true);
});

test('next and previous, around the ends; a renamed file keeps its tab', async () => {
  const { noTabs, openTab, moveTab, renameTab } = await load();
  let s = ['a', 'b', 'c'].reduce((was, p) => openTab(was, { path: p, view: 'file' }), noTabs());
  assert.equal(moveTab(s, 1).active, 'a');
  assert.equal(moveTab(s, -1).active, 'b');
  assert.equal(moveTab(openTab(noTabs(), { path: 'x', view: 'file' }), 1).active, 'x');
  s = renameTab({ ...s, closed: ['docs/old.md'] }, 'b', 'folder/b2');
  assert.deepEqual(
    s.list.map((t) => t.path),
    ['a', 'folder/b2', 'c'],
  );
  s = renameTab(s, 'folder', 'moved');
  assert.equal(s.list[1].path, 'moved/b2');
  assert.equal(s.active, 'c');
  assert.deepEqual(renameTab(s, 'docs', 'texts').closed, ['texts/old.md']);
});

test('too many tabs: the oldest one without edits makes room', async () => {
  const { noTabs, openTab, markTab, MOST_TABS } = await load();
  let s = noTabs();
  for (let n = 0; n < MOST_TABS; n += 1) s = openTab(s, { path: `f${n}`, view: 'file' });
  s = markTab(s, 'f0', { dirty: true });
  s = openTab(s, { path: 'new', view: 'file' });
  assert.equal(s.list.length, MOST_TABS);
  assert.equal(s.list[0].path, 'f0', 'the one with edits stays');
  assert.equal(
    s.list.some((t) => t.path === 'f1'),
    false,
  );
  assert.equal(s.list[s.list.length - 1].path, 'new');
});

test('the names on the tabs: a file by its name, two with the same name by the folder that tells them apart', async () => {
  const { labelsOf } = await load();
  const labels = labelsOf([
    { path: 'README.md' },
    { path: 'pages/about.md' },
    { path: 'texts/about.md' },
    { path: 'a/x/index.js' },
    { path: 'b/x/index.js' },
    { path: 'índice.md' },
  ]);
  assert.deepEqual(
    [...labels.entries()],
    [
      ['README.md', 'README.md'],
      ['pages/about.md', 'pages/about.md'],
      ['texts/about.md', 'texts/about.md'],
      ['a/x/index.js', 'a/x/index.js'],
      ['b/x/index.js', 'b/x/index.js'],
      ['índice.md', 'índice.md'],
    ],
  );
  assert.deepEqual([...labelsOf([{ path: 'x/same.md' }, { path: 'x/same.md' }]).values()], ['x/same.md']);
  assert.equal(labelsOf([]).size, 0);
});

test('what is kept for the next time, and what is read back (also from nothing or rubbish)', async () => {
  const { noTabs, openTab, toSaved, fromSaved } = await load();
  const s = openTab(openTab(noTabs(), { path: 'a', view: 'changes' }), { path: 'b', view: 'file' });
  assert.deepEqual(toSaved(s), { paths: ['a', 'b'], active: 'b' });
  const back = fromSaved(toSaved({ ...s, active: 'a' }));
  assert.deepEqual(back, {
    list: [
      { path: 'a', view: 'file', dirty: false, gone: false },
      { path: 'b', view: 'file', dirty: false, gone: false },
    ],
    active: 'a',
    closed: [],
  });
  assert.deepEqual(fromSaved(null), noTabs());
  assert.deepEqual(fromSaved({ paths: 'x' }), noTabs());
  assert.deepEqual(fromSaved({ paths: ['a', 'a', 7, ''], active: 'zzz' }), {
    list: [{ path: 'a', view: 'file', dirty: false, gone: false }],
    active: 'a',
    closed: [],
  });
});
