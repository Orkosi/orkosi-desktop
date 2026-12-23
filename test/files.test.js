'use strict';

/**
 * files.test.js — what is done to the files of a folder from the list of files (made, renamed, deleted, always
 * inside the folder), a picture read as bytes, and the pure parts of the previews: CSV, Markdown, the tree.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createFiles, MAX_PICTURE } = require('../src/main/files');
const { createFileChanges, nameOf } = require('../src/main/file-changes');
const { createGit } = require('../src/main/git');

const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

/** A folder with a file, a folder and a place outside; `trash` keeps what was given to it. */
function setup(t, { repo = false, remote = null } = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-test-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'site');
  fs.mkdirSync(path.join(root, 'pages'), { recursive: true });
  fs.writeFileSync(path.join(root, 'README.md'), '# Site\n');
  fs.writeFileSync(path.join(root, 'pages', 'a.md'), 'a\n');
  fs.writeFileSync(path.join(dir, 'secret.txt'), 'outside\n');
  if (repo) {
    sh(root, 'init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(root, '.gitignore'), '*.log\n');
  }
  const git = createGit({ env: async () => process.env });
  const files = createFiles({
    workspaces: { byId: (id) => (id === 'w' ? { id, dir: root, remote } : null), baseOf: async () => null },
    git,
  });
  const trashed = [];
  const trash = async (full) => {
    trashed.push(full);
    fs.rmSync(full, { recursive: true });
  };
  return { dir, root, files, git, trashed, changes: createFileChanges({ files, git, trash }) };
}
const refused = (promise, code) => assert.rejects(promise, (err) => (assert.equal(err.code, code, err.message), true));

test('a name is one name: no path, nothing the system cannot use', () => {
  assert.equal(nameOf('  opening hours.md '), 'opening hours.md');
  assert.equal(nameOf('..hidden'), '..hidden');
  for (const [name, code] of [
    ['', 'NAME_EMPTY'],
    ['   ', 'NAME_EMPTY'],
    ['a/b', 'NAME_SLASH'],
    ['a\\b', 'NAME_SLASH'],
    ['..', 'NAME_BAD'],
    ['a\0b', 'NAME_BAD'],
    ['.GIT', 'NAME_BAD'],
    ['é'.repeat(130), 'NAME_LONG'],
  ])
    assert.throws(() => nameOf(name), { code }, JSON.stringify(name));
  for (const name of ['con', 'NUL.txt', 'what?.md', 'end.']) {
    assert.throws(() => nameOf(name, 'win32'), { code: 'NAME_BAD' }, name);
    assert.equal(nameOf(name, 'linux'), name);
  }
});

test('a file and a folder are made, never over something that is there', async (t) => {
  const { root, changes } = setup(t);
  assert.deepEqual(await changes.create('w', { name: 'hours.md', kind: 'file' }), { path: 'hours.md', hidden: false });
  assert.equal(fs.readFileSync(path.join(root, 'hours.md'), 'utf8'), '');
  assert.equal((await changes.create('w', { folder: 'pages', name: 'new', kind: 'folder' })).path, 'pages/new');
  assert.equal(fs.statSync(path.join(root, 'pages', 'new')).isDirectory(), true);

  await refused(changes.create('w', { name: 'README.md', kind: 'file' }), 'NAME_TAKEN');
  await refused(changes.create('w', { name: 'README.md', kind: 'folder' }), 'NAME_TAKEN');
  await refused(changes.create('w', { name: 'pages', kind: 'file' }), 'NAME_TAKEN');
  assert.equal(fs.readFileSync(path.join(root, 'README.md'), 'utf8'), '# Site\n');
  await refused(changes.create('w', { folder: 'gone', name: 'x', kind: 'file' }), 'FOLDER_MISSING');
  await refused(changes.create('w', { folder: 'README.md', name: 'x', kind: 'file' }), 'FOLDER_MISSING');
});

test('nothing is made, renamed or deleted outside the folder, nor in what belongs to git', async (t) => {
  const { dir, root, changes, trashed } = setup(t, { repo: true });
  fs.symlinkSync(dir, path.join(root, 'out'));
  fs.symlinkSync(path.join(root, '.git'), path.join(root, 'history'));
  for (const folder of ['..', '../', 'pages/../..', dir, 'out', '.git', 'history', '.git/hooks'])
    await refused(changes.create('w', { folder, name: 'x', kind: 'file' }), 'OUTSIDE');
  for (const file of [
    '../secret.txt',
    path.join(dir, 'secret.txt'),
    'out/secret.txt',
    '.git',
    '.git/config',
    'history/config',
    '',
    '.',
    '..',
    'pages/..',
  ]) {
    await refused(changes.rename('w', file, 'y'), 'OUTSIDE');
    await refused(changes.remove('w', file), 'OUTSIDE');
    await refused(changes.remove('w', file, { forGood: true }), 'OUTSIDE');
  }
  await refused(changes.rename('w', 'README.md', '../README.md'), 'NAME_SLASH');
  assert.deepEqual(trashed, []);
  assert.equal(fs.readFileSync(path.join(dir, 'secret.txt'), 'utf8'), 'outside\n');

  // a link that leads out is itself an entry of the folder: it goes, what it leads to stays
  await changes.remove('w', 'out');
  assert.deepEqual(trashed, [path.join(root, 'out')]);
  assert.equal(fs.existsSync(path.join(dir, 'secret.txt')), true);
});

test('a rename keeps the file in its folder and replaces nothing', async (t) => {
  const { root, changes } = setup(t);
  assert.deepEqual(await changes.rename('w', 'pages/a.md', 'b.md'), { path: 'pages/b.md', from: 'pages/a.md', hidden: false });
  assert.equal(fs.readFileSync(path.join(root, 'pages', 'b.md'), 'utf8'), 'a\n');
  assert.equal((await changes.rename('w', 'pages', 'texts')).path, 'texts');
  assert.equal(fs.existsSync(path.join(root, 'texts', 'b.md')), true);
  await refused(changes.rename('w', 'README.md', 'texts'), 'NAME_TAKEN');
  await refused(changes.rename('w', 'gone.md', 'x.md'), 'FILE_MISSING');
  // only its capitals change: on a disk that knows no difference the new name "is there", and is this same file
  assert.equal((await changes.rename('w', 'README.md', 'readme.md')).path, 'readme.md');
  assert.deepEqual(fs.readdirSync(root).sort(), ['readme.md', 'texts']);
});

test('what is deleted goes to the trash; where there is none nothing is deleted until that is asked for', async (t) => {
  const { root, files, git, changes, trashed } = setup(t);
  assert.deepEqual(await changes.remove('w', 'pages'), { path: 'pages', removed: true });
  assert.deepEqual(trashed, [path.join(root, 'pages')]);
  assert.deepEqual(await changes.remove('w', 'pages'), { path: 'pages', removed: false });

  const without = createFileChanges({ files, git, trash: async () => Promise.reject(new Error('no trash here')) });
  await refused(without.remove('w', 'README.md'), 'NO_TRASH');
  assert.equal(fs.existsSync(path.join(root, 'README.md')), true);
  await without.remove('w', 'README.md', { forGood: true });
  assert.equal(fs.existsSync(path.join(root, 'README.md')), false);
});

test('empty folders are named, and what the project ignores is said', async (t) => {
  for (const repo of [false, true]) {
    const { root, changes } = setup(t, { repo });
    fs.mkdirSync(path.join(root, 'pages', 'empty'));
    fs.mkdirSync(path.join(root, 'new', 'deep'), { recursive: true });
    fs.mkdirSync(path.join(root, 'node_modules', 'x'), { recursive: true });
    if (repo) fs.appendFileSync(path.join(root, '.gitignore'), 'node_modules\n');
    assert.deepEqual(await changes.folders('w'), ['new/deep', 'pages/empty'], repo ? 'a repository' : 'any folder');
    if (repo) {
      assert.equal((await changes.create('w', { name: 'run.log', kind: 'file' })).hidden, true);
      assert.equal((await changes.rename('w', 'run.log', 'run.txt')).hidden, false);
    } else assert.equal((await changes.create('w', { name: 'dist', kind: 'folder' })).hidden, true);
  }
});

test('a folder on another computer is refused with where it is', async (t) => {
  const { changes, files } = setup(t, { remote: { host: 'box' } });
  await refused(changes.create('w', { name: 'x', kind: 'file' }), 'FOLDER_ELSEWHERE');
  await refused(changes.remove('w', 'README.md'), 'FOLDER_ELSEWHERE');
  await refused(files.picture('w', 'a.png'), 'FOLDER_ELSEWHERE');
});

test('a picture is read as bytes, up to a size, once', async (t) => {
  const { dir, root, files } = setup(t, { repo: true });
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2]);
  fs.writeFileSync(path.join(root, 'dot.PNG'), bytes);
  const first = await files.picture('w', 'dot.PNG');
  assert.deepEqual([first.type, first.size, first.tooLarge], ['image/png', 7, false]);
  assert.deepEqual(Buffer.from(first.data), bytes);
  assert.equal((await files.picture('w', 'dot.PNG', first.stamp)).data, null, 'the window has it already');
  const read = await files.read('w', 'dot.PNG');
  assert.deepEqual([read.binary, read.isNew], [true, true]);

  fs.writeFileSync(path.join(root, 'huge.png'), '');
  fs.truncateSync(path.join(root, 'huge.png'), MAX_PICTURE + 1);
  const huge = await files.picture('w', 'huge.png');
  assert.deepEqual([huge.tooLarge, huge.data], [true, null]);

  await refused(files.picture('w', 'README.md'), 'NOT_A_PICTURE');
  await refused(files.picture('w', 'gone.png'), 'FILE_MISSING');
  fs.writeFileSync(path.join(dir, 'out.png'), bytes);
  fs.symlinkSync(path.join(dir, 'out.png'), path.join(root, 'link.png'));
  await refused(files.picture('w', 'link.png'), 'OUTSIDE');
  await refused(files.picture('w', '../out.png'), 'OUTSIDE');
});

test('CSV: quotes, line breaks in a cell, either line end, rows of unequal length', async () => {
  const { parseCsv, CsvError } = await import('../src/renderer/src/csv/csv-parse.js');
  assert.deepEqual(parseCsv('\uFEFFname,said\r\nAna,"yes, ""now"""\r\nRui,"two\nlines"\r\nJo'), {
    rows: [['name', 'said'], ['Ana', 'yes, "now"'], ['Rui', 'two\nlines'], ['Jo']],
    maxColumns: 2,
  });
  assert.deepEqual(parseCsv('a,,\n').rows, [['a', '', '']]);
  assert.deepEqual(parseCsv('').rows, []);
  assert.deepEqual(parseCsv('5" pipe,x\n').rows, [['5" pipe', 'x']], 'a quote inside a cell is a quote');
  assert.throws(() => parseCsv('a,b\nc,d\n', ',', { maxCells: 3 }), CsvError);
});

// (the cases of Orca's own test of it)
test('CSV: what separates the cells is read from the rows', async () => {
  const { detectCsvDelimiter } = await import('../src/renderer/src/csv/csv-delimiter.js');
  for (const [file, text, wanted] of [
    ['x.tsv', 'a,b\n', '\t'],
    ['x.csv', 'a,b\n1,2\n', ','],
    ['x.csv', 'Amount, local;Currency\n1000;KRW\n500;JPY\n', ';'],
    ['x.csv', 'a;b,c\n1,2\n3,4\n', ','],
    ['x.csv', 'Amount, USD\tCurrency\r\n1000\tUSD\r\n500\tCAD\r\n', '\t'],
    ['x.csv', 'item,price\tUSD\tretail\ntea,1\nmilk,2', ','],
    ['x.csv', 'a;b\tX\tY\tZ;c\n1;2;3\n4;5;6', ';'],
    ['x.csv', 'Product;Price, EUR, incl. VAT\nTea;1,25\nMilk;2,50\n', ';'],
    ['x.csv', 'name,coords (lat;lon),notes\nA,1.2;3.4\nB,5;6\nC,7;8\n', ','],
    ['x.csv', '\uFEFF"First,\r\nlast";"Second\r\nheader";value\r\nx;y;42\r\n', ';'],
  ])
    assert.equal(detectCsvDelimiter(file, text), wanted, JSON.stringify(text));
});

test('Markdown is cut into its parts, and never inside code', async () => {
  const { markdownParts, pictureAt, cellsOf } = await import('../src/renderer/src/markdown-parts.js');
  const source = [
    '---',
    'title: Hours',
    '---',
    '# Hours',
    '',
    '| Day | Open |',
    '| --- | :---: |',
    '| Mon | 8 \\| 9 |',
    '',
    '![The shop](img/shop.png "front")',
    '> closed',
    '> on Sundays',
    '',
    '***',
    '  ```sh',
    '| a | b |',
    '| - | - |',
    '> not a quote',
    '  ```',
    'end',
  ].join('\r\n');
  assert.deepEqual(markdownParts(source), [
    { kind: 'facts', text: 'title: Hours' },
    { kind: 'text', text: '# Hours\n' },
    { kind: 'table', head: ['Day', 'Open'], rows: [['Mon', '8 | 9']] },
    { kind: 'picture', alt: 'The shop', src: 'img/shop.png' },
    { kind: 'quote', text: 'closed\non Sundays' },
    { kind: 'rule' },
    { kind: 'code', text: '| a | b |\n| - | - |\n> not a quote' },
    { kind: 'text', text: 'end' },
  ]);
  assert.deepEqual(markdownParts('```\nopen').at(-1), { kind: 'code', text: 'open' });
  assert.deepEqual(cellsOf('| `a\\|b` | |'), ['`a|b`', '']);

  assert.equal(pictureAt('docs/a.md', '../img/my%20shop.png?raw=1'), 'img/my shop.png');
  assert.equal(pictureAt('docs/a.md', '/img/x.png'), 'img/x.png');
  assert.equal(pictureAt('a.md', '../x.png'), null);
  for (const src of ['https://example.test/x.png', '//example.test/x.png', 'file:///etc/x.png']) assert.equal(pictureAt('a.md', src), null);
});

test('the files as a tree: folders first, only open ones show what is in them', async () => {
  const { treeOf, rowsOf, foldersOf, movedPath } = await import('../src/renderer/src/file-tree.js');
  const root = treeOf(['b.md', 'a10.md', 'a2.md', 'pages/x/deep.js', 'pages/hours.js'], ['pages/empty']);
  const names = (opened) => rowsOf(root, new Set(opened)).map((row) => `${'  '.repeat(row.depth)}${row.name}`);
  assert.deepEqual(names([]), ['pages', 'a2.md', 'a10.md', 'b.md']);
  assert.deepEqual(names(['pages', 'pages/x']), ['pages', '  empty', '  x', '    deep.js', '  hours.js', 'a2.md', 'a10.md', 'b.md']);
  assert.deepEqual(foldersOf('a/b/c.js'), ['a', 'a/b']);
  assert.deepEqual([movedPath('a/b/c.js', 'a/b', 'a/d'), movedPath('a/bc.js', 'a/b', 'a/d')], ['a/d/c.js', 'a/bc.js']);
});
