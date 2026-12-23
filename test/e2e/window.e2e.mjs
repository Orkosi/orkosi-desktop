/**
 * window.e2e.mjs — the icons over the left bar: the bar put away and back, back and forward between the places the
 * person has been (a page of Orkosi, a folder of the work), "go to anything" from any place. And a task taken in the
 * first moments after signing in, before the app has read which tools this computer has.
 *
 *   node --test test/e2e/window.e2e.mjs          SHOTS=<dir> keeps a screenshot of the steps
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, close } from './launch.mjs';
import { startStandIn, PERSON } from './stand-in.mjs';
import { writeDirectTool } from './direct-tool.mjs';

test('the window: a task taken at once, the left bar put away, back and forward, go to anything', { timeout: 120000 }, async () => {
  const shots = process.env.SHOTS || null;
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const bin = path.join(dir, 'bin');
  writeDirectTool(bin);
  const standIn = await startStandIn({ dir });
  const { app, shell } = await launch({
    userData: path.join(dir, 'profile'),
    account: true,
    opens: 'chat',
    env: {
      ORKOSI_DESKTOP_ORIGIN: standIn.origin,
      ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
      ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
    },
  });
  const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
  const icon = (label) => `.rail-icons [aria-label="${label}"]`;
  const work = '.ws:visible .bar-title:text-is("Add opening hours to the home page")';
  const home = '.rail nav[aria-label="Orkosi"] [aria-current="page"]'; // a page of Orkosi is in front
  try {
    await shell.waitForSelector('.signin');
    await shell.fill('.signin input[name="email"]', PERSON.email);
    await shell.fill('.signin input[name="password"]', PERSON.password);
    await shell.click('.signin button[type="submit"]');
    await shell.waitForSelector('[data-screen="welcome"]');
    assert.equal(await shell.isDisabled(icon('Back')), true, 'nowhere to go back to yet');

    // taken as soon as its line is there: the app asks the computer for its tools itself and never says "not installed"
    await shell.waitForSelector('.rail .task-line[data-takeable="true"]', { timeout: 20000 });
    await shell.hover('.rail .task-line[data-takeable="true"]');
    await shell.click('.rail .task-line[data-takeable="true"] .task-take');
    await shell.waitForSelector('.chat.is-direct:not([hidden])', { timeout: 30000 });
    await shell.waitForSelector(work);
    assert.deepEqual(await shell.$$eval('.toast-error', (els) => els.map((el) => el.textContent)), []);
    // one line over the work; what can be done with it sits over the message box, the tools in the list beside it
    assert.equal(await shell.locator('.ws:visible .bar .ws-actions').count(), 0);
    assert.match(await shell.innerText('.ws:visible .chat-above .ws-actions'), /Hand back/);
    assert.match(await shell.innerText('.ws:visible .ws-side .ws-tools'), /New Claude Code session[\s\S]*New terminal/);
    await shot('70-window');

    // a page of Orkosi, then back to the folder and forward to the page again
    await shell.click('.rail nav[aria-label="Orkosi"] .nav-row:has-text("Home")');
    await shell.waitForSelector(home);
    await shell.waitForSelector(work, { state: 'hidden' });
    assert.equal(await shell.isDisabled(icon('Forward')), true);
    await shell.click(icon('Back'));
    await shell.waitForSelector(work);
    assert.equal(await shell.isDisabled(icon('Forward')), false);
    await shell.click(icon('Forward'));
    await shell.waitForSelector(home);
    await shell.waitForSelector(work, { state: 'hidden' });
    // two steps back: the first screen of the work, before the task was taken
    await shell.click(icon('Back'));
    await shell.waitForSelector(work);
    await shell.click(icon('Back'));
    await shell.waitForSelector('[data-screen="welcome"]');
    assert.equal(await shell.isDisabled(icon('Back')), true);
    await shell.click(icon('Forward'));
    await shell.waitForSelector(work);

    // "go to anything" opens over a page of Orkosi too, and what is chosen there is shown
    await shell.click(icon('Forward'));
    await shell.waitForSelector(home);
    await shell.click(icon('Go to anything'));
    await shell.waitForSelector('.palette');
    await shell.fill('.palette-input', 'Add opening');
    await shell.waitForSelector('.palette-item:has-text("Add opening hours to the home page")');
    await shell.keyboard.press('Enter');
    await shell.waitForSelector('.palette', { state: 'detached' });
    await shell.waitForSelector(work);

    // the left bar put away: the work takes the window, the icons stay to bring the bar back
    await shell.click(icon('Hide the left bar'));
    await shell.waitForSelector('.rail', { state: 'hidden' });
    await shell.waitForSelector(work);
    const title = await shell.locator('.ws:visible .bar-title').boundingBox();
    const icons = await shell.locator('.rail-icons').boundingBox();
    assert.ok(title.x >= icons.x + icons.width, 'the name of the work starts after the icons');
    await shot('71-no-left-bar');
    await shell.click(icon('Show the left bar'));
    await shell.waitForSelector('.rail', { state: 'visible' });
  } finally {
    await close(app);
    await standIn.close();
  }
});
