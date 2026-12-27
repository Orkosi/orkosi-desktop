import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

test('task actions and navigation share a narrow window without trapping keyboard focus', { timeout: 45000 }, async () => {
  const run = await signedIn({ name: 'task-width' });
  const { shell, app } = run;
  try {
    const tasks = await run.open('g-home', 'tasks');
    const name = 'Add opening hours to the home page';
    await tasks.getByText(name).click();
    const title = tasks.getByRole('heading', { level: 1, name });
    await title.waitFor();
    const toggle = shell.getByRole('button', { name: /the left bar/ });
    const rail = shell.locator('.rail');
    const session = await shell.context().newCDPSession(shell);
    const capture = async (label, size) => {
      if (!process.env.SHOTS) return;
      if (size !== 'zoom') return run.shot(label);
      // A Chromium screenshot at 2x page zoom can capture just the upper left quadrant.
      const bytes = await app.evaluate(async ({ BrowserWindow }) =>
        (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'),
      );
      fs.writeFileSync(path.join(process.env.SHOTS, label + '.png'), Buffer.from(bytes, 'base64'));
    };
    const fits = async () => {
      assert.equal(await shell.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      assert.deepEqual(
        await shell.evaluate(() =>
          [...document.querySelectorAll('button,a[href],textarea,input')]
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return (
                r.width > 0 && r.height > 0 && (r.left < -1 || r.right > innerWidth + 1) && getComputedStyle(el).visibility !== 'hidden'
              );
            })
            .map((el) => el.className),
        ),
        [],
      );
    };
    for (const scheme of ['light', 'dark']) {
      await shell.emulateMedia({ colorScheme: scheme });
      for (const size of ['375', 'zoom']) {
        if (size === '375')
          await session.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 760, deviceScaleFactor: 1, mobile: false });
        else
          await app.evaluate(({ BrowserWindow }) => {
            const win = BrowserWindow.getAllWindows()[0];
            // The native frame takes part of the window width on Windows. Set the actual page area.
            win.setContentSize(960, 740);
            win.webContents.setZoomFactor(2);
          });
        await shell.waitForSelector('.task-compact.no-rail');
        assert.equal(await shell.evaluate(() => innerWidth), size === '375' ? 375 : 480);
        await title.waitFor();
        await fits();
        await capture('tasks-' + scheme + '-' + size, size);
        await toggle.press('Enter');
        await rail.waitFor();
        assert.equal(await title.isVisible(), false);
        await fits();
        await capture('tasks-' + scheme + '-' + size + '-rail', size);
        await shell.keyboard.press('Tab');
        assert.ok(await shell.evaluate(() => Boolean(document.activeElement.closest('.rail,.rail-icons'))));
        await shell.keyboard.press('Escape');
        await title.waitFor();
        assert.ok(await toggle.evaluate((el) => document.activeElement === el));
        await session.send('Emulation.clearDeviceMetricsOverride');
        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1));
        await rail.waitFor();
        await title.waitFor();
      }
    }
  } finally {
    await run.done();
  }
});
