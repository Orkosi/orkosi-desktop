/**
 * review.e2e.mjs — reading and editing the files of a workspace in the app itself: the change of a file drawn
 * against the base, an edit saved to the disk, an uncommitted change taken back, any file found by its name, and a
 * file that changes on the disk (as when a coding tool writes it) followed on screen.
 *
 *   node --test test/e2e/review.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, close, hostGone } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

test('files: a change is read, edited and saved, taken back, and any file is found and followed', { timeout: 120000 }, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });

  const repo = path.join(dir, 'my-site');
  fs.mkdirSync(path.join(repo, 'pages'), { recursive: true });
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.name', 'Me');
  git(repo, 'config', 'user.email', 'me@example.test');
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n\nA small site.\n');
  fs.writeFileSync(path.join(repo, 'pages', 'hours.js'), 'export const hours = {\n  open: 8,\n  close: 17,\n};\n');
  fs.writeFileSync(path.join(repo, 'pages', 'about.md'), '# About\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first version');
  // what a coding tool would have left: an edited file and a new one, in no commit yet
  fs.writeFileSync(path.join(repo, 'pages', 'hours.js'), 'export const hours = {\n  open: 8,\n  close: 18,\n};\n');
  fs.writeFileSync(path.join(repo, 'notes.md'), 'Ask about Saturdays.\n');

  const userData = path.join(dir, 'profile');
  const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
  const { app, shell } = await launch({
    userData,
    env: {
      ORKOSI_DESKTOP_ORIGIN: standIn.origin,
      ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
      ORKOSI_DESKTOP_TOOL_PATH: ['/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
    },
  });
  const errors = [];
  shell.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
  await app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
  }, repo);
  const onDisk = (name) => fs.readFileSync(path.join(repo, name), 'utf8');
  const editorText = () => shell.evaluate(() => [...document.querySelectorAll('.file-pane .cm-line')].map((l) => l.textContent).join('\n'));

  try {
    await shell.click('button[aria-label="Build"]');
    await shell.click('text=Open a folder without connecting');
    await shell.waitForSelector('.ws');
    await shell.waitForSelector('.files .file');
    assert.deepEqual(await shell.$$eval('.files .file-path', (els) => els.map((el) => el.textContent).sort()), [
      'notes.md',
      'pages/hours.js',
    ]);

    // the change of a file: the line it replaced is shown above the new one
    await shell.click('.files .file:has-text("pages/hours.js")');
    await shell.waitForSelector('.file-pane .cm-deletedChunk');
    assert.match(await shell.textContent('.file-pane .cm-deletedChunk'), /close: 17/);
    assert.match(await shell.textContent('.file-pane .cm-changedLine'), /close: 18/);
    assert.equal(await shell.textContent('.file-pane .file-bar .chip'), 'Changed');
    assert.equal(await shell.isDisabled('.file-pane button:has-text("Save")'), true, 'nothing to save yet');
    await shot('40-change');

    // the whole file, without the change drawn
    await shell.click('.file-pane .seg >> text=Whole file');
    await shell.waitForSelector('.file-pane .cm-deletedChunk', { state: 'detached' });
    await shell.click('.file-pane .seg >> text=Changes');
    await shell.waitForSelector('.file-pane .cm-deletedChunk');

    // an edit is saved to the disk, by the button and by the keys
    await shell.click('.file-pane .cm-line:has-text("open: 8")');
    await shell.keyboard.press('End');
    await shell.keyboard.type(' // weekdays');
    await shell.waitForSelector('.file-pane .chip-warn');
    await shell.click('.file-pane button:has-text("Save")');
    await shell.waitForSelector('.file-pane .chip-warn', { state: 'detached' });
    assert.equal(onDisk('pages/hours.js'), 'export const hours = {\n  open: 8, // weekdays\n  close: 18,\n};\n');
    await shell.keyboard.type('!');
    await shell.waitForSelector('.file-pane .chip-warn');
    await shell.keyboard.press(process.platform === 'darwin' ? 'Meta+s' : 'Control+s');
    await shell.waitForSelector('.file-pane .chip-warn', { state: 'detached' });
    assert.match(onDisk('pages/hours.js'), /open: 8, \/\/ weekdays!\n/);
    await shot('41-edited');

    // the file changes on the disk, as when the coding tool writes it: the pane follows
    fs.writeFileSync(path.join(repo, 'pages', 'hours.js'), 'export const hours = {\n  open: 9,\n  close: 18,\n};\n');
    await shell.click('.ws-side [aria-label="Refresh changes"]');
    await shell.waitForFunction(() => document.querySelector('.file-pane .cm-content')?.textContent.includes('open: 9'));

    // the uncommitted change is taken back: the file is the one of the last commit again
    shell.once('dialog', (d) => d.accept());
    await shell.click('.file-pane button:has-text("Take the changes back")');
    await shell.waitForSelector('.file-pane .cm-deletedChunk', { state: 'detached' });
    await shell.waitForSelector('.file-pane button:has-text("Take the changes back")', { state: 'detached' });
    assert.match(await editorText(), /close: 17/);
    assert.equal(onDisk('pages/hours.js'), 'export const hours = {\n  open: 8,\n  close: 17,\n};\n');
    await shell.waitForFunction(() => document.querySelectorAll('.files .file').length === 1);

    // a new file is removed the same way, and its pane closes
    await shell.click('.files .file:has-text("notes.md")');
    await shell.waitForSelector('.file-pane .chip-ok');
    assert.equal(await shell.textContent('.file-pane .chip-ok'), 'New file');
    shell.once('dialog', (d) => d.accept());
    await shell.click('.file-pane button:has-text("Remove the file")');
    await shell.waitForSelector('.file-pane[aria-label="pages/hours.js"]');
    assert.equal(await shell.locator('[aria-label="Close notes.md"]').count(), 0);
    await shell.click('[aria-label="Close pages/hours.js"]');
    await shell.waitForSelector('.file-pane', { state: 'detached' });
    assert.equal(fs.existsSync(path.join(repo, 'notes.md')), false);
    assert.equal(git(repo, 'status', '--porcelain'), '');

    // any file of the folder, found by its name
    await shell.click('.side-tabs >> text=Files');
    await shell.waitForSelector('.files .file');
    const inTree = () => shell.$$eval('.files .file-path', (els) => els.map((el) => el.textContent));
    assert.deepEqual(await inTree(), ['pages', 'README.md']);
    await shell.click('.files .file:has-text("pages")');
    assert.deepEqual(await inTree(), ['pages', 'about.md', 'hours.js', 'README.md']);
    await shell.fill('.side-filter', 'about');
    await shell.waitForFunction(() => document.querySelectorAll('.files .file').length === 1);
    await shell.click('.files .file');
    await shell.waitForSelector('.file-pane .cm-content');
    assert.equal(await editorText(), '# About\n');
    await shell.click('.file-pane .cm-content');
    await shell.keyboard.press('Meta+ArrowDown');
    await shell.keyboard.press('Control+End');
    await shell.keyboard.type('We open at eight.');
    await shell.click('.file-pane button:has-text("Save")');
    await shell.waitForSelector('.file-pane .chip-warn', { state: 'detached' });
    assert.equal(onDisk('pages/about.md'), '# About\nWe open at eight.');
    await shot('42-files');

    // text is found in the files too, and its line is where the file opens
    await shell.fill('.side-filter', 'close: 17');
    // (the lines found for the words before stay until the new ones are there)
    await shell.waitForSelector('.found .hit:has-text("close: 17")');
    assert.match(await shell.textContent('.found .hit'), /pages\/hours\.js:3.*close: 17/);
    await shell.click('.found .hit');
    await shell.waitForFunction(() => document.querySelector('.file-pane .cm-activeLine')?.textContent.includes('close: 17'));
    assert.equal(await shell.textContent('.file-pane .file-name'), 'pages/hours.js');
    await shot('43-found');
    await shell.fill('.side-filter', 'about');
    await shell.click('.files:not(.found) .file');
    await shell.waitForFunction(() => document.querySelector('.file-pane .file-name')?.textContent === 'pages/about.md');
    await shell.click('.file-pane .cm-content');
    await shell.keyboard.press('Meta+ArrowDown');
    await shell.keyboard.press('Control+End');

    // closing with edits that are not saved asks first; saved, it goes back to the terminals
    await shell.keyboard.type(' More.');
    shell.once('dialog', (d) => d.dismiss());
    await shell.click('.file-pane [aria-label="Close the file"]');
    assert.equal(await shell.isVisible('.file-pane'), true, 'still open: the person said no');
    shell.once('dialog', (d) => d.accept());
    await shell.click('.file-pane [aria-label="Close the file"]');
    await shell.waitForSelector('.file-pane[aria-label="pages/hours.js"]');
    assert.equal(await shell.locator('[aria-label="Close pages/about.md"]').count(), 0);
    await shell.click('.file-pane [aria-label="Close the file"]');
    await shell.waitForSelector('.file-pane', { state: 'detached' });
    assert.equal(onDisk('pages/about.md'), '# About\nWe open at eight.', 'what was not saved is not on the disk');
    assert.deepEqual(errors, []);
  } catch (err) {
    await shot('failed');
    throw err;
  } finally {
    await close(app);
    await standIn.close();
    assert.equal(await hostGone(userData), true, 'nothing keeps running after the app closed');
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// a stand-in coding tool that writes down what it is told, as it came (a paste keeps its marks)
const LISTENER = `#!/bin/sh
if [ "$1" = "--version" ]; then echo "9.9.9 (stand-in)"; exit 0; fi
echo "STAND-IN TOOL ready"
while IFS= read -r more; do printf '%s\\n' "$more" >> "$(dirname "$0")/told.log"; echo "HEARD"; done
`;

test('review: all changes in one view, notes on two files kept over a restart and sent as one message', { timeout: 180000 }, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'claude'), LISTENER, { mode: 0o755 });
  const told = () => (fs.existsSync(path.join(bin, 'told.log')) ? fs.readFileSync(path.join(bin, 'told.log'), 'utf8') : '');

  const repo = path.join(dir, 'my-site');
  fs.mkdirSync(path.join(repo, 'pages'), { recursive: true });
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.name', 'Me');
  git(repo, 'config', 'user.email', 'me@example.test');
  const lines = (n, word) => Array.from({ length: n }, (_, i) => `${word} ${i + 1}`);
  const hours = ['export const hours = {', '  open: 8,', '  close: 17,', '};', ...lines(40, '// kept')];
  const write = (name, text) => fs.writeFileSync(path.join(repo, name), `${text.join('\n')}\n`);
  write('README.md', ['# My site', '', 'A small site.']);
  write('pages/hours.js', hours);
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first version');
  write('README.md', ['# My site', '', 'A small site with opening hours.']);
  const changed = hours.with(2, '  close: 18,');
  write('pages/hours.js', changed);
  write('big.txt', lines(2500, 'row'));

  const userData = path.join(dir, 'profile');
  const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
  const env = {
    ORKOSI_DESKTOP_ORIGIN: standIn.origin,
    ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
    ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin'].join(path.delimiter),
  };
  let { app, shell } = await launch({ userData, env });
  const errors = [];
  shell.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
  const change = (name) => `.all-changes .change[aria-label="${name}"]`;
  const plusAt = async (scope, text) => {
    // Folding the large diff above can move the gutter while CodeMirror measures the lines.
    const line = shell.locator(`${scope} .cm-line:has-text("${text}")`);
    const plus = shell.locator(`${scope} .cm-note-gutter .cm-gutterElement:not([style*="hidden"]) .note-plus`);
    await shell.evaluate(() => document.fonts.ready.then(() => true));
    await line.scrollIntoViewIfNeeded();
    for (let attempt = 0; attempt < 5; attempt++) {
      await line.hover();
      await plus.waitFor();
      const [row, icon] = await Promise.all([line.boundingBox(), plus.boundingBox()]);
      const middle = icon && icon.y + icon.height / 2;
      if (row && icon && middle >= row.y && middle < row.y + row.height) return plus.click();
    }
    assert.fail('The note button did not align with the requested line');
  };

  try {
    await app.evaluate(({ dialog }, picked) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
    }, repo);
    await shell.click('button[aria-label="Build"]');
    await shell.click('text=Open a folder without connecting');
    await shell.waitForSelector('.files .file');

    // every changed file in one view, each with its change and its counts; a very large one waits folded
    await shell.click('.ws-side button:has-text("Review all changes")');
    await shell.waitForSelector(`${change('pages/hours.js')} .cm-deletedChunk`);
    await shell.waitForSelector(`${change('README.md')} .cm-deletedChunk`);
    assert.match(await shell.textContent(`${change('pages/hours.js')} .cm-deletedChunk`), /close: 17/);
    assert.match(await shell.textContent(`${change('README.md')} .cm-changedLine`), /with opening hours/);
    assert.equal(await shell.textContent(`${change('pages/hours.js')} .change-counts`), '+1 -1');
    assert.match(await shell.textContent('.all-changes .file-bar'), /3 changed files\+2502 -2/);
    assert.match(await shell.textContent(`${change('pages/hours.js')} .cm-collapsedLines`), /unchanged lines/);
    assert.equal(await shell.locator(`${change('big.txt')} .cm-editor`).count(), 0);
    await shell.click(`${change('big.txt')} .change-fold`);
    await shell.waitForSelector(`${change('big.txt')} .cm-line:has-text("row 1")`);
    assert.ok((await shell.locator(`${change('big.txt')} .cm-line`).count()) < 500, 'only the lines near the screen are drawn');
    await shell.click(`${change('big.txt')} .change-fold`);

    // a note written there, beside its line
    await plusAt(change('pages/hours.js'), 'close: 18');
    await shell.keyboard.type('Say "until 18:00" instead');
    await shot('50-writing-a-note');
    await shell.keyboard.press('Enter');
    await shell.waitForSelector(`${change('pages/hours.js')} .note-zone .note-body:has-text("until 18:00")`);
    await shell.waitForSelector('.review-notes .note-line:text-is("L3")');
    await shot('51-all-changes');

    // another one, in the editor of a single file, and its words changed from the list
    await shell.click(`${change('README.md')} button:has-text("Open")`);
    await shell.waitForSelector('.file-pane:not(.all-changes) .cm-deletedChunk');
    await shell.click('.file-pane .cm-line:has-text("with opening hours")');
    await shell.click('.file-pane [aria-label="Add a note"]');
    await shell.keyboard.type('Too long');
    assert.doesNotMatch(await shell.textContent('.file-pane .cm-changedLine'), /Too long/, 'the words go into the note, not into the file');
    await shell.keyboard.press('Enter');
    await shell.waitForSelector('.review-notes .side-title:has-text("Notes (2)")');
    await shell.click('.review-notes .review-file:has-text("README.md") [aria-label^="Change the note"]');
    await shell.fill('.review-notes textarea', 'Make this shorter');
    await shell.click('.review-notes button:text-is("Save")');
    await shell.waitForSelector('.file-pane .note-zone .note-body:has-text("Make this shorter")');
    assert.equal(await shell.isDisabled('.review-notes .send-notes'), true, 'no coding tool is at work yet');
    await shot('52-note-in-a-file');

    // the app is closed and opened again: both are there
    await close(app);
    ({ app, shell } = await launch({ userData, env }));
    shell.on('pageerror', (e) => errors.push(e.message));
    await shell.click('.rail .ws-row:has-text("my-site")');
    await shell.waitForSelector('.review-notes .side-title:has-text("Notes (2)")');
    assert.deepEqual(await shell.$$eval('.review-notes .note-body', (els) => els.map((el) => el.textContent)), [
      'Make this shorter',
      'Say "until 18:00" instead',
    ]);

    // the tool writes the files again: one note goes with its line, the other says its line is not there any more
    write('pages/hours.js', ['// opening hours', ...changed]);
    write('README.md', ['# My site', '', 'Open from 8.']);
    await shell.click('.ws-side [aria-label="Refresh changes"]');
    await shell.waitForSelector('.review-notes .note-line:text-is("L4")');
    await shell.waitForSelector('.review-notes .note.is-lost:has-text("This line was changed or removed")');
    await shell.click('.review-notes .note-open:has-text("until 18:00")');
    await shell.waitForFunction(() => document.querySelector('.file-pane .cm-activeLine')?.textContent.includes('close: 18'));
    await shot('53-after-a-restart');

    // both reach the tool as one message, and leave the list
    await shell.click('.file-pane [aria-label="Close the file"]');
    await shell.waitForSelector('.file-pane[aria-label="README.md"]');
    await shell.click('.file-deck button:has-text("Back to work")');
    await shell.waitForSelector('.file-deck', { state: 'hidden' });
    await shell.click('button:has-text("Start Claude Code")');
    await shell.waitForFunction(() => window.orkosiScreens().some((text) => text.includes('STAND-IN TOOL ready')));
    // (beside the open file as well: there is room for its name with a tool at work)
    await shell.click('.files .file:has-text("pages/hours.js")');
    await shell.waitForSelector('.file-pane button:has-text("Ask Claude Code")');
    assert.ok((await shell.locator('.file-pane .file-name').boundingBox()).width > 40);
    await shot('54-ready-to-send');
    await shell.click('.review-notes button:has-text("Send 2 notes")');
    await shell.waitForSelector('.review-notes', { state: 'detached' });
    const message = [
      'File: README.md',
      'Line: 3',
      'Excerpt:',
      '> A small site with opening hours.',
      'User comment: "Make this shorter"',
      '',
      'File: pages/hours.js',
      'Line: 4',
      'User comment: "Say \\"until 18:00\\" instead"',
    ].join('\n');
    for (let i = 0; i < 100 && !told().includes('18:00'); i += 1) await new Promise((r) => setTimeout(r, 100));
    assert.equal(told(), `\x1b[200~${message}\x1b[201~\n`, 'one paste, then Enter');
    assert.deepEqual(errors, []);
  } catch (err) {
    await shot('failed-review');
    throw err;
  } finally {
    await close(app);
    await standIn.close();
    assert.equal(await hostGone(userData), true, 'nothing keeps running after the app closed');
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
