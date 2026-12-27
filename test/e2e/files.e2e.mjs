/**
 * files.e2e.mjs — the files of a folder that are more than text, and the folder's own order: a picture, a Markdown
 * page and a CSV table shown as what they are, and a file and a folder made, renamed and sent to the trash from the
 * list of files, each checked on the disk. The trash is a folder of the run, never the person's own.
 *
 *   node --test test/e2e/files.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, close, hostGone, root, removeFixture } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

const PAGE = `# Opening hours

The shop is open **every weekday**. This paragraph is
wrapped in its source.

![The shop](img/shop.png)

## The week

1. Monday to Friday, from 8:00
   to 18:00
2. Saturday, in the morning

| Day | Open | Close |
| --- | --- | --- |
| Monday | 8:00 | 18:00 |
| Saturday | 9:00 | 13:00 |

> Closed on public holidays.

\`\`\`sh
npm run hours
\`\`\`
`;

test('files: a picture, a page and a table are shown; a file is made, renamed and deleted', { timeout: 120000 }, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });

  const repo = path.join(dir, 'my-site');
  const trash = path.join(dir, 'trash');
  fs.mkdirSync(path.join(repo, 'img'), { recursive: true });
  fs.mkdirSync(trash);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.name', 'Me');
  git(repo, 'config', 'user.email', 'me@example.test');
  fs.copyFileSync(path.join(root, 'build', 'icon.png'), path.join(repo, 'img', 'shop.png'));
  fs.writeFileSync(
    path.join(repo, 'img', 'mark.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="teal"/></svg>\n',
  );
  fs.writeFileSync(path.join(repo, 'img', 'broken.png'), Buffer.from([0x89, 0, 1, 2, 3]));
  fs.writeFileSync(path.join(repo, 'hours.md'), PAGE);
  const many = Array.from({ length: 700 }, (_, n) => `Item ${n + 1},${n},in stock`).join('\n');
  fs.writeFileSync(path.join(repo, 'prices.csv'), `Name,Price,Note\n"Coffee, large",2.50,"He said ""good"""\n${many}\n`);
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first version');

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
  await app.evaluate(
    ({ dialog, shell: system }, { picked, bin }) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
      system.trashItem = async (full) => {
        if (full.endsWith('.keep')) throw new Error('this drive has no trash');
        process.getBuiltinModule('node:fs').renameSync(full, `${bin}/${full.split(/[\\/]/).pop()}`);
      };
    },
    { picked: repo, bin: trash },
  );

  const row = (name) => `.tree-row:has(.file[title="${name}"])`;
  const names = () => shell.$$eval('.tree .file-path', (els) => els.map((el) => el.textContent));
  const choose = async (name, what) => {
    await shell.hover(row(name));
    await shell.click(`${row(name)} .tree-more`);
    await shell.click(`.tree-menu >> text=${what}`);
  };
  const said = []; // the questions asked before something is deleted
  let answer = true;
  shell.on('dialog', (dialog) => {
    said.push(dialog.message());
    return answer ? dialog.accept() : dialog.dismiss();
  });

  try {
    await shell.click('button[aria-label="Build"]');
    await shell.click('text=Open a folder without connecting');
    await shell.waitForSelector('.ws');
    await shell.click('.side-tabs >> text=Files');
    await shell.waitForSelector('.tree .file');
    assert.deepEqual(await names(), ['img', 'hours.md', 'prices.csv']);

    // a picture, with its size; larger and smaller
    await shell.click(`${row('img')} .file`);
    await shell.click(`${row('img/shop.png')} .file`);
    await shell.waitForSelector('.pic-dots');
    const bytes = fs.readFileSync(path.join(repo, 'img', 'shop.png'));
    const [wide, high] = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
    assert.equal((await shell.textContent('.pic-dots')).trim(), `${wide} x ${high}`);
    assert.match(await shell.textContent('.pic-bar'), /\d+(\.\d)? (B|KB|MB)$/);
    const drawn = () => shell.$eval('.pic-stage img', (el) => Math.round(el.getBoundingClientRect().width));
    const inside = await shell.$eval('.pic-stage', (el) => {
      const [box, img] = [el.getBoundingClientRect(), el.querySelector('img').getBoundingClientRect()];
      return img.height > 0 && img.height <= box.height && img.width <= box.width;
    });
    assert.equal(inside, true, 'the picture fits the pane');
    await shot('01-picture');
    await shell.click('.pic-bar >> text=Actual size');
    assert.equal(await drawn(), wide);
    await shell.click('.pic-bar [aria-label="Smaller"]');
    assert.equal(await drawn(), Math.round(wide / 1.25));
    // a drawing that is text: shown as the picture, its source one press away
    await shell.click(`${row('img/mark.svg')} .file`);
    await shell.waitForFunction(() => document.querySelector('.pic-dots')?.textContent.trim() === '40 x 20');
    await shell.click('.file-pane .seg >> text=Whole file');
    await shell.waitForSelector('.cm-line:has-text("<svg")');
    // one that is damaged says so
    await shell.click(`${row('img/broken.png')} .file`);
    await shell.waitForSelector('.file-pane >> text=could not be drawn');

    // a Markdown file opens as its text; its page is one press away, with edits that are not saved
    await shell.click(`${row('hours.md')} .file`);
    await shell.waitForSelector('.file-pane .cm-content');
    await shell.click('.file-pane .cm-line:has-text("Opening hours")');
    await shell.keyboard.press('End');
    await shell.keyboard.type(' of the shop');
    await shell.click('.file-pane .seg >> text=Preview');
    await shell.waitForSelector('.md-page img');
    assert.equal(await shell.textContent('.md-page .chat-h1'), 'Opening hours of the shop');
    assert.deepEqual(await shell.$$eval('.md-page ol li', (els) => els.map((el) => el.textContent)), [
      'Monday to Friday, from 8:00 to 18:00',
      'Saturday, in the morning',
    ]);
    assert.deepEqual(await shell.$$eval('.md-page tbody tr:first-child td', (els) => els.map((el) => el.textContent)), [
      'Monday',
      '8:00',
      '18:00',
    ]);
    await shell.waitForFunction(() => document.querySelector('.md-page img').naturalWidth > 0);
    assert.equal(await shell.isVisible('.file-pane .cm-content'), false);
    await shot('02-page');
    await shell.$eval('.md-scroll', (el) => el.scrollTo(0, el.scrollHeight));
    await shot('02b-page-end');

    // edits that are not saved are never lost to a rename or to the trash
    await choose('hours.md', 'Move to the trash');
    await shell.waitForSelector('.toast:has-text("Save your edits of hours.md first.")');
    assert.equal(fs.existsSync(path.join(repo, 'hours.md')), true);
    await shell.click('.file-pane .seg >> text=Whole file');
    await shell.waitForSelector('.file-pane .cm-line:has-text("Opening hours of the shop")');
    // switching tabs keeps edits, closing a dirty tab still asks first
    answer = false;
    await shell.click(`${row('prices.csv')} .file`);
    await shell.waitForSelector('.csv tbody tr');
    await shell.click('.file-deck [aria-label="Close hours.md"]');
    assert.equal(said.pop(), 'Close hours.md without saving your edits?');
    await shell.click('.tab-name[title="hours.md"]');
    assert.equal(await shell.isVisible('.file-pane .cm-line:has-text("Opening hours of the shop")'), true);
    assert.equal(await shell.locator('.file-pane .chip-warn').count(), 1);
    answer = true;
    // Delay the acknowledgment of the first write while typing continues. The
    // real handler still writes the bytes, and later saves run normally.
    await app.evaluate(({ ipcMain }) => {
      const handlers = ipcMain._invokeHandlers;
      const write = handlers.get('file:write');
      const gate = Promise.withResolvers();
      globalThis.releaseWrite = gate.resolve;
      handlers.set('file:write', async (...args) => {
        handlers.set('file:write', write);
        const result = await write(...args);
        await gate.promise;
        return result;
      });
    });
    await shell.click('.file-pane button:has-text("Save")');
    await shell.click('.file-pane .cm-line:has-text("Opening hours of the shop")');
    await shell.keyboard.press('End');
    await shell.keyboard.type(' this week');
    await app.evaluate(() => globalThis.releaseWrite());
    await shell.waitForSelector('.file-pane button:enabled:text-is("Save")');
    assert.match(fs.readFileSync(path.join(repo, 'hours.md'), 'utf8'), /^# Opening hours of the shop\n/);
    await shell.click('.tab-name[title="prices.csv"]');
    await shell.click('.tab-name[title="hours.md"]');
    await shell.waitForSelector('.file-pane .cm-line:has-text("Opening hours of the shop this week")');
    await shell.click('.file-pane button:has-text("Save")');
    await shell.waitForSelector('.file-pane .chip-warn', { state: 'detached' });
    assert.match(fs.readFileSync(path.join(repo, 'hours.md'), 'utf8'), /^# Opening hours of the shop this week\n/);

    // A competing edit must survive even a confirmed replacement if it changes again during review.
    await shell.click('.file-pane .cm-line:has-text("Opening hours of the shop this week")');
    await shell.keyboard.press('End');
    await shell.keyboard.type(' only');
    const hoursPath = path.join(repo, 'hours.md');
    fs.writeFileSync(hoursPath, 'First external edit');
    const save = shell.locator('.file-pane button:text-is("Save")');
    await save.click();
    await shell.getByRole('alert').filter({ hasText: 'changed on disk' }).waitFor();
    await shell.locator('.file-pane .cm-deletedChunk').filter({ hasText: 'First external edit' }).waitFor();
    assert.equal(fs.readFileSync(hoursPath, 'utf8'), 'First external edit');
    await shot('02c-conflict');
    answer = false;
    await save.click();
    assert.match(said.pop(), /Replace the newer copy/);
    assert.equal(fs.readFileSync(hoursPath, 'utf8'), 'First external edit');
    answer = true;
    fs.writeFileSync(hoursPath, 'Second external edit');
    await save.click();
    await shell.locator('.file-pane .cm-deletedChunk').filter({ hasText: 'Second external edit' }).waitFor();
    assert.equal(fs.readFileSync(hoursPath, 'utf8'), 'Second external edit');
    assert.match(said.pop(), /Replace the newer copy/);
    await save.click();
    assert.match(said.pop(), /Replace the newer copy/);
    await shell.waitForSelector('.file-pane .chip-warn', { state: 'detached' });
    assert.match(fs.readFileSync(hoursPath, 'utf8'), /^# Opening hours of the shop this week only\n/);

    // a CSV file is a table; its text is one press away
    await shell.click(`${row('prices.csv')} .file`);
    await shell.waitForSelector('.csv tbody tr');
    assert.deepEqual(await shell.$$eval('.csv thead th', (els) => els.map((el) => el.textContent)), ['', 'Name', 'Price', 'Note']);
    assert.deepEqual(await shell.$$eval('.csv tbody tr:first-child td', (els) => els.map((el) => el.textContent)), [
      'Coffee, large',
      '2.50',
      'He said "good"',
    ]);
    assert.match(await shell.textContent('.csv .pic-bar'), /701 rows, 3 columns.*first 500/);
    await shot('03-table');
    await shell.click('.csv-more');
    assert.equal(await shell.locator('.csv tbody tr').count(), 701);
    await shell.click('.file-pane .seg >> text=Whole file');
    await shell.waitForSelector('.file-pane .cm-line:has-text("Coffee, large")');

    // a new folder, and a file in it: refusals are said in the row
    await shell.click('.tree-new >> text=New folder');
    await shell.fill('.tree-naming input', 'pages');
    await shell.press('.tree-naming input', 'Enter');
    await shell.waitForSelector(row('pages'));
    assert.equal(fs.statSync(path.join(repo, 'pages')).isDirectory(), true);
    await choose('pages', 'New file here');
    await shell.fill('.tree-naming input', 'a/b.md');
    await shell.press('.tree-naming input', 'Enter');
    await shell.waitForSelector('.tree-why:has-text("A name cannot have a slash in it.")');
    await shot('04-refused');
    // Hold the real read of the new file until the person is naming another one.
    await app.evaluate(({ ipcMain }) => {
      const handlers = ipcMain._invokeHandlers;
      const read = handlers.get('file:read');
      const gate = Promise.withResolvers();
      globalThis.releaseRead = gate.resolve;
      handlers.set('file:read', async (...args) => {
        if (args[1]?.path !== 'pages/about.md') return read(...args);
        handlers.set('file:read', read);
        const result = await read(...args);
        await gate.promise;
        return result;
      });
    });
    await shell.fill('.tree-naming input', 'about.md');
    await shell.press('.tree-naming input', 'Enter');
    await shell.waitForSelector(row('pages/about.md'));
    assert.equal(fs.readFileSync(path.join(repo, 'pages', 'about.md'), 'utf8'), '');
    await shell.waitForFunction(() => document.querySelector('.file-pane .file-name')?.textContent === 'pages/about.md');

    // renamed: a name that is taken is refused, the open file follows its new name
    await choose('hours.md', 'Rename');
    await shell.waitForSelector('.tree-naming input:focus');
    await app.evaluate(() => {
      globalThis.releaseRead();
      delete globalThis.releaseRead;
    });
    await shell.waitForSelector('.file-pane .cm-content');
    assert.equal(
      await shell.evaluate(() => document.activeElement.matches('.tree-naming input')),
      true,
      'late editor mount keeps the rename input active',
    );
    await shell.fill('.tree-naming input', 'prices.csv');
    await shell.press('.tree-naming input', 'Enter');
    await shell.waitForSelector('.tree-why:has-text("There is already something named")');
    await shell.press('.tree-naming input', 'Escape');
    await shell.waitForSelector('.tree-naming', { state: 'detached' });
    assert.equal(fs.existsSync(path.join(repo, 'hours.md')), true);
    await choose('pages', 'Rename');
    await shell.fill('.tree-naming input', 'texts');
    await shell.press('.tree-naming input', 'Enter');
    await shell.waitForSelector(row('texts/about.md'));
    assert.equal(fs.existsSync(path.join(repo, 'texts', 'about.md')), true);
    assert.equal(fs.existsSync(path.join(repo, 'pages')), false);
    await shell.waitForFunction(() => document.querySelector('.file-pane .file-name')?.textContent === 'texts/about.md');
    await shell.click(row('texts/about.md'), { button: 'right' });
    await shell.waitForSelector('.tree-menu');
    await shot('05-menu');
    await shell.keyboard.press('Escape');
    await shell.waitForSelector('.tree-menu', { state: 'detached' });

    // deleted: only after a yes, to the trash
    answer = false;
    await choose('texts/about.md', 'Move to the trash');
    assert.deepEqual(said.splice(0), ['Move texts/about.md to the trash?']);
    assert.equal(fs.existsSync(path.join(repo, 'texts', 'about.md')), true);
    answer = true;
    await choose('texts/about.md', 'Move to the trash');
    await shell.waitForSelector(row('texts/about.md'), { state: 'detached' });
    assert.equal(fs.existsSync(path.join(repo, 'texts', 'about.md')), false);
    assert.equal(fs.existsSync(path.join(trash, 'about.md')), true);
    assert.equal(await shell.isVisible(row('texts')), true, 'its folder stays, empty');
    said.splice(0);
    // a drive with no trash: deleted for good only after a second yes
    fs.writeFileSync(path.join(repo, 'old.keep'), 'x');
    await shell.click('.ws-side [aria-label="Refresh changes"]');
    await shell.waitForSelector(row('old.keep'));
    await choose('old.keep', 'Move to the trash');
    await shell.waitForSelector(row('old.keep'), { state: 'detached' });
    assert.equal(said.length, 2);
    assert.match(said[1], /could not be moved to the trash\. Delete it for good\?/);
    assert.equal(fs.existsSync(path.join(repo, 'old.keep')), false);

    // found by its name, a file has the same menu
    await shell.fill('.side-filter', 'shop');
    await shell.waitForFunction(() => document.querySelectorAll('.tree .file').length === 1);
    assert.deepEqual(await names(), ['img/shop.png']);
    await choose('img/shop.png', 'Rename');
    await shell.fill('.tree-naming input', 'shop-front.png');
    await shell.press('.tree-naming input', 'Enter');
    await shell.waitForSelector(row('img/shop-front.png'));
    assert.equal(fs.existsSync(path.join(repo, 'img', 'shop-front.png')), true);
    // A session refresh can change the active account before an editor is
    // closed by hand. The last text remains available locally for recovery.
    await shell.click('.tab-name[title="hours.md"]');
    await shell.click('.file-pane .cm-line:has-text("Opening hours of the shop this week")');
    await shell.keyboard.press('End');
    await shell.keyboard.type(' (draft)');
    await shell.waitForSelector('.file-pane .chip-warn');
    await shell.locator('.rail').getByRole('button', { name: 'Sign in to Orkosi', exact: true }).click();
    await shell.waitForSelector('.toast:has-text("Save your open files before signing in.")');
    await app.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().includes('renderer/index.html'));
      window.webContents.send('session:changed', { signedIn: false, withoutAccount: false, user: null, workspaceChanged: true });
    });
    const recovery = shell.getByRole('dialog', { name: 'Recover unsaved edits' });
    await recovery.waitFor();
    assert.match(await recovery.locator('textarea').inputValue(), /^# Opening hours of the shop this week only \(draft\)\n/);
    assert.doesNotMatch(fs.readFileSync(path.join(repo, 'hours.md'), 'utf8'), /\(draft\)/);
    await shot('06-recover');
    answer = false;
    await recovery.getByText('Discard copy').click();
    assert.ok(await recovery.isVisible());
    answer = true;
    await recovery.getByText('Discard copy').click();
    await recovery.waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
  } catch (err) {
    await shot('failed');
    throw err;
  } finally {
    await close(app);
    await standIn.close();
    await hostGone(userData);
    removeFixture(dir);
  }
});
