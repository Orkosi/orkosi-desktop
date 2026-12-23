/**
 * unread.e2e.mjs — a folder whose tool finished while the person was in another one keeps a mark in the left bar until
 * it is opened; a muted folder says so there, announces nothing, and is marked all the same.
 *
 *   node --test test/e2e/unread.e2e.mjs          SHOTS=<dir> keeps a screenshot of the steps
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { startInFolders } from './folder-helper.mjs';

test('the unread mark of a folder, and a muted one', { timeout: 120000 }, async () => {
  const run = await startInFolders();
  const { shell, shot, onScreen, open } = run;
  const row = (name) => `.rail .ws-row:has(.task-title:text-is("${name}"))`;
  const more = async (words) => {
    await shell.click('.ws .bar [aria-label="More"]');
    await shell.click(`.ws .menu >> text=${words}`);
  };
  const tell = async (words) => {
    await shell.click('.term-pane:not([hidden]) .term-host');
    await shell.keyboard.type(`${words}\n`);
  };
  try {
    // the tool finishes in front of the person: nothing to mark
    await shell.click('button:has-text("Start Claude Code")');
    await onScreen('STAND-IN TOOL started in my-shop');
    await tell('first');
    await onScreen('DID: first');
    await shell.waitForSelector(`${row('my-shop')} .pulse`, { state: 'detached' });
    assert.equal(await shell.locator('.ws-unread').count(), 0);

    // told something, then left: its line is marked once the tool has finished
    await tell('second');
    await open('my-site');
    await shell.waitForSelector(`${row('my-shop')} .ws-unread[title="Finished while you were elsewhere"]`, { timeout: 15000 });
    assert.equal(await shell.locator('.ws-unread').count(), 1);
    assert.deepEqual(Object.values(run.kept().unread), ['done'], 'kept for the next time the app opens');
    await shot('61-unread');
    // opened, it is seen; and it stays seen when the person leaves again
    await open('my-shop');
    await shell.waitForSelector('.ws-unread', { state: 'detached' });
    await open('my-site');
    assert.equal(await shell.locator('.ws-unread').count(), 0);

    // muted: said in its line, kept with the folder, and still marked when its tool asks
    await open('my-shop');
    await more('Mute this folder');
    await shell.waitForSelector(`${row('my-shop')} .ws-muted`);
    assert.equal(run.kept().workspaces.find((w) => w.title === 'my-shop').muted, true);
    await tell('ask');
    await open('my-site');
    await shell.waitForSelector(`${row('my-shop')} .ws-unread[title="Asked while you were elsewhere"]`, { timeout: 15000 });
    await shell.waitForSelector(`${row('my-shop')} .dot-wait`);
    await shot('62-muted-and-unread');
    await open('my-shop');
    await more('Unmute this folder');
    await shell.waitForSelector('.ws-muted', { state: 'detached' });
    assert.equal('muted' in run.kept().workspaces.find((w) => w.title === 'my-shop'), false);

    // with a sound or silently: chosen in Settings
    await shell.click('button[aria-label="App settings"]');
    await shell.selectOption('[aria-label="How a notice arrives"]', 'silent');
    await shell.waitForFunction(() => window.desktop.invoke('app:state').then((answer) => answer.value.noticeSound === false));
    assert.equal(run.kept().noticeSound, false);
    await shell.locator('[aria-label="How a notice arrives"]').scrollIntoViewIfNeeded();
    await shot('63-how-a-notice-arrives');
    assert.deepEqual(run.errors, []);
  } catch (err) {
    await shot('unread-failed');
    throw err;
  } finally {
    await run.end();
  }
});
