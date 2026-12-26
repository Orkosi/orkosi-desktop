'use strict';

/**
 * trigger-files.test.js — what a folder holds now, as the trigger "when a file changes" reads it: every file as a
 * key that changes with it, the folders the list of files leaves out left out, one file watched alone, and a
 * folder too large refused in words.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { filesOf } = require('../src/main/trigger-files');

test('the files of a folder, each as a key that changes with it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-trigger-files-'));
  try {
    fs.mkdirSync(path.join(dir, 'src', 'pages'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'node_modules', 'x'), { recursive: true });
    fs.mkdirSync(path.join(dir, '.git'));
    fs.writeFileSync(path.join(dir, 'README.md'), '# a\n');
    fs.writeFileSync(path.join(dir, 'src', 'a.js'), '1');
    fs.writeFileSync(path.join(dir, 'src', 'pages', 'home.jsx'), '12');
    fs.writeFileSync(path.join(dir, 'node_modules', 'x', 'index.js'), 'never');
    fs.writeFileSync(path.join(dir, '.git', 'HEAD'), 'never');
    const all = filesOf(dir, '');
    assert.deepEqual(
      all.map((f) => f.key.replace(/@\d+:/, '@T:')),
      ['README.md@T:4', 'src/a.js@T:1', 'src/pages/home.jsx@T:2'],
    );
    assert.deepEqual(
      all.map((f) => f.words),
      ['README.md changed.', 'src/a.js changed.', 'src/pages/home.jsx changed.'],
    );
    // a folder inside, named as the workspace knows it
    assert.deepEqual(
      filesOf(path.join(dir, 'src'), 'src').map((f) => f.words),
      ['src/a.js changed.', 'src/pages/home.jsx changed.'],
    );
    // one file alone
    assert.deepEqual(
      filesOf(path.join(dir, 'README.md'), 'README.md').map((f) => f.words),
      ['README.md changed.'],
    );
    // the key moves with the file
    const was = filesOf(path.join(dir, 'src', 'a.js'), 'src/a.js')[0].key;
    fs.writeFileSync(path.join(dir, 'src', 'a.js'), '123');
    fs.utimesSync(path.join(dir, 'src', 'a.js'), new Date(Date.now() + 2000), new Date(Date.now() + 2000));
    assert.notEqual(filesOf(path.join(dir, 'src', 'a.js'), 'src/a.js')[0].key, was);
    // what is not there is said
    assert.throws(() => filesOf(path.join(dir, 'docs'), 'docs'), /no docs here any more/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a folder with more files than can be watched is refused in words', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-trigger-files-'));
  try {
    for (let i = 0; i <= 5000; i += 1) fs.writeFileSync(path.join(dir, `f${i}`), '');
    assert.throws(() => filesOf(dir, ''), /This folder has more than 5,000 files: name a folder inside it to watch\./);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
