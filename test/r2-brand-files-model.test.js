'use strict';

/**
 * r2-brand-files-model.test.js — the Files page's words and filters: kinds with their counts, the rows a kind and
 * typed words leave, the extension label, the footer's words, the page, and the studio of a generated folder.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/files/r2-brand-files-model.js');
const files = [
  { key: 'a/menu.pdf', name: 'menu.pdf', type: 'document', ext: '.pdf' },
  { key: 'a/terrace.png', name: 'terrace.png', type: 'image', ext: 'png' },
  { key: 'a/day.mp4', name: 'day.mp4', type: 'video', ext: 'mp4', url: 'https://x/day.mp4' },
  { key: 'a/visits.csv', name: 'visits.csv', type: 'data', ext: 'csv' },
  { key: 'a/thing.bin', name: 'thing.bin', type: 'other', ext: 'bin' },
  { key: 'a/noext', name: 'noext', type: 'weird' },
];

test('the kinds present, counted, All first and Other files last; a kind with no file is not offered', async () => {
  const { kindCounts, kindOf, iconOf } = await load();
  assert.deepEqual(kindCounts(files), [
    { id: 'all', label: 'All', count: 6 },
    { id: 'image', label: 'Pictures', count: 1 },
    { id: 'video', label: 'Clips', count: 1 },
    { id: 'document', label: 'Documents', count: 1 },
    { id: 'data', label: 'Data', count: 1 },
    { id: 'other', label: 'Other files', count: 2 },
  ]);
  assert.deepEqual(kindCounts([]), [{ id: 'all', label: 'All', count: 0 }]);
  assert.equal(kindOf({ type: 'weird' }), 'other');
  assert.equal(iconOf({ type: 'video' }), 'film');
  assert.equal(iconOf({ type: 'nothing' }), 'file');
});

test('a kind and typed words narrow the files; the order stays', async () => {
  const { filterFiles } = await load();
  assert.deepEqual(
    filterFiles(files, 'all').map((f) => f.name),
    files.map((f) => f.name),
  );
  assert.deepEqual(
    filterFiles(files, 'other').map((f) => f.name),
    ['thing.bin', 'noext'],
  );
  assert.deepEqual(
    filterFiles(files, 'all', '  Men').map((f) => f.name),
    ['menu.pdf'],
  );
  assert.deepEqual(filterFiles(files, 'image', 'menu'), []);
  assert.deepEqual(filterFiles(null, 'all'), []);
});

test('the extension label, with or without a dot, else from the name', async () => {
  const { extLabel, isVisual, viewFor } = await load();
  assert.equal(extLabel({ ext: '.pdf' }), 'PDF');
  assert.equal(extLabel({ ext: 'png' }), 'PNG');
  assert.equal(extLabel({ name: 'archive.tar.gz' }), 'GZ');
  assert.equal(extLabel({ name: 'noext' }), '');
  assert.equal(isVisual(files[1]), true);
  assert.equal(isVisual(files[0]), false);
  assert.equal(viewFor(files), 'list', 'the list until the person chooses');
  assert.equal(viewFor(files, 'grid'), 'grid', 'tiles when chosen and there is a picture or a clip to show');
  assert.equal(viewFor([files[0]], 'grid'), 'list', 'no tiles for a level of documents alone');
  assert.equal(viewFor(files, 'list'), 'list');
});

test("the footer's words: folders alone send the reader in; files are counted at this level", async () => {
  const { footerWords, pageOf } = await load();
  assert.equal(footerWords({ folders: 1, files: 0, total: 0 }), '1 folder. Open it to see the files inside.');
  assert.equal(footerWords({ folders: 4, files: 0, total: 0 }), '4 folders. Open one to see the files inside.');
  assert.equal(footerWords({ folders: 2, files: 3, total: 31 }), '2 folders, 3 of 31 files at this level');
  assert.equal(footerWords({ folders: 0, files: 1, total: 1 }), '1 file at this level');
  assert.equal(footerWords({ folders: 1, files: 5, total: 5 }), '1 folder, 5 files at this level');
  assert.equal(footerWords({}), '0 files at this level');
  assert.deepEqual(pageOf({ total: 250, limit: 100, offset: 100 }), { page: 2, pages: 3, limit: 100, offset: 100, total: 250 });
  assert.deepEqual(pageOf(null), { page: 1, pages: 1, limit: 100, offset: 0, total: 0 });
});

test("the studio of a generated folder, only this product's", async () => {
  const { studioOfPrefix, storageDown } = await load();
  assert.equal(studioOfPrefix('generated/harbor-cafe/generated', 'harbor-cafe'), 'image');
  assert.equal(studioOfPrefix('generated/harbor-cafe/generated_video/x', 'harbor-cafe'), 'video');
  assert.equal(studioOfPrefix('generated/harbor-cafe', 'harbor-cafe'), null);
  assert.equal(studioOfPrefix('generated/other-shop/generated', 'harbor-cafe'), null);
  assert.equal(studioOfPrefix('harbor-cafe/reports', 'harbor-cafe'), null);
  assert.equal(studioOfPrefix('', ''), null);
  assert.equal(storageDown({ status: 503 }), true);
  assert.equal(storageDown({ status: 500 }), false);
  assert.equal(storageDown(null), false);
});
