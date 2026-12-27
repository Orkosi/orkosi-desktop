/**
 * find.e2e.mjs — words looked for in what a terminal has printed: the find bar opens with the keys, counts the
 * matches, goes from one to the next, and gives the keys back to the terminal when it closes.
 *
 *   node --test test/e2e/find.e2e.mjs          SHOTS=<dir> keeps a screenshot of the steps
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { startInFolders } from './folder-helper.mjs';

const held = process.platform === 'darwin' ? 'Meta' : 'Control';

test('find in a terminal: opened with the keys, counted, gone through, closed', { timeout: 90000 }, async () => {
  const run = await startInFolders();
  const { shell, shot, onScreen, menu } = run;
  const count = () => shell.textContent('.term-find-count');
  const says = (words) =>
    shell.waitForFunction((wanted) => document.querySelector('.term-find-count')?.textContent === wanted, words, { timeout: 8000 });
  try {
    await menu('New terminal');
    await shell.waitForSelector('.tab.is-active:has-text("Terminal")');
    // printed by a program, so the words are in the output and not in what was typed (nor in the file's name)
    await shell.click('.term-pane:not([hidden]) .term-host');
    await shell.keyboard.type(
      process.platform === 'win32'
        ? 'cls & echo pel^ican number 1& echo pel^ican number 2& echo pel^ican number 3& echo PEL^ICAN& echo last li^ne\n'
        : `clear; for n in 1 2 3; do printf 'pel%s number %s\\n' ican $n; done; printf 'PEL%s\\nlast li%s\\n' ICAN ne\n`,
    );
    await onScreen('last line');

    await shell.keyboard.press(`${held}+KeyF`);
    await shell.waitForSelector('.term-find');
    assert.equal(await shell.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Words to find', 'ready to type');
    await shell.keyboard.type('pelican');
    await shell.waitForFunction(() => / of 4$/.test(document.querySelector('.term-find-count')?.textContent));
    await shot('60-find-in-a-terminal');
    // Enter goes to the next one, Shift+Enter back to the one before
    const at = async () => Number((await count()).split(' ')[0]);
    const first = await at();
    await shell.keyboard.press('Enter');
    await says(`${(first % 4) + 1} of 4`);
    await shell.keyboard.press('Shift+Enter');
    await says(`${first} of 4`);
    await shell.click('.term-find [aria-label="Next match"]');
    await says(`${(first % 4) + 1} of 4`);
    // with capitals
    await shell.click('.term-find [aria-label="Match capitals"]');
    await shell.waitForFunction(() => / of 3$/.test(document.querySelector('.term-find-count')?.textContent));
    // a pattern, and one that is not finished yet
    await shell.click('.term-find [aria-label="Search by pattern"]');
    await shell.fill('.term-find input', 'number [13]');
    await shell.waitForFunction(() => / of 2$/.test(document.querySelector('.term-find-count')?.textContent));
    await shell.fill('.term-find input', 'number [');
    await says('Not a pattern');
    await shell.fill('.term-find input', 'no such words');
    await says('No results');
    assert.equal(await shell.isDisabled('.term-find [aria-label="Next match"]'), true);

    // Escape closes it, and what is typed goes to the terminal again
    await shell.press('.term-find input', 'Escape');
    await shell.waitForSelector('.term-find', { state: 'detached' });
    await shell.keyboard.type(process.platform === 'win32' ? 'echo back in the ter^minal\n' : "printf 'back in the ter%s\\n' minal\n");
    await onScreen('back in the terminal');

    // the menu opens it as well, on the terminal in front
    await menu('Find in this terminal…');
    await shell.waitForSelector('.term-find');
    await shell.click('.term-find [aria-label="Close the find bar"]');
    await shell.waitForSelector('.term-find', { state: 'detached' });

    // the person's own keys for it work in the terminal from then on, and the old ones do not
    await shell.evaluate(() =>
      window.desktop.invoke('keys:set', { id: 'find', keys: 'CmdOrCtrl+Shift+G' }).then((answer) => {
        window.dispatchEvent(new CustomEvent('orkosi:keys', { detail: answer.value }));
      }),
    );
    await shell.click('.term-pane:not([hidden]) .term-host');
    await shell.keyboard.press(`${held}+KeyF`);
    assert.equal(await shell.locator('.term-find').count(), 0);
    await shell.keyboard.press(`${held}+Shift+KeyG`);
    await shell.waitForSelector('.term-find');
    assert.deepEqual(run.errors, []);
  } catch (err) {
    await shot('find-failed');
    throw err;
  } finally {
    await run.end();
  }
});
