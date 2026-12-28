import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, close, removeFixture } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';

test('startup shows progress, retries a failed settings read and ignores a late session reply', { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-startup-'));
  const server = await startStandIn({ dir });
  let app;
  try {
    const run = await launch({
      userData: path.join(dir, 'profile'),
      account: true,
      env: { ORKOSI_DESKTOP_ORIGIN: server.origin, ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces') },
    });
    app = run.app;
    const { shell } = run;
    const shot = async (name) => {
      if (!process.env.SHOTS) return;
      fs.mkdirSync(process.env.SHOTS, { recursive: true });
      await shell.screenshot({ path: path.join(process.env.SHOTS, name + '.png') });
    };
    const settings = await shell.evaluate(() => window.desktop.invoke('app:state'));
    assert.equal(settings.ok, true);
    // Put the first read of each kind on hold in this fixture's main process. All later reads succeed.
    await app.evaluate(({ ipcMain }, initial) => {
      for (const [channel, reply] of [
        ['app:state', initial],
        ['session:state', { ok: true, value: { signedIn: false, withoutAccount: false, user: null } }],
      ]) {
        const held = Promise.withResolvers();
        globalThis[channel] = held.resolve;
        ipcMain.removeHandler(channel);
        ipcMain.handleOnce(channel, () => {
          ipcMain.handle(channel, () => reply);
          return held.promise;
        });
      }
    }, settings);
    await shell.reload();
    await shell.waitForSelector('.boot');
    const loading = await shell.innerText('.boot');
    await shot('opening');
    await app.evaluate(() => globalThis['app:state']({ ok: false, error: { message: 'private fixture detail' } }));
    const retry = shell.getByRole('button', { name: 'Try again', exact: true });
    try {
      await retry.waitFor({ timeout: 5000 });
    } finally {
      await shot('settings');
    }
    assert.match(loading, /Opening Orkosi/);
    assert.match(await shell.innerText('.boot'), /settings/);
    assert.doesNotMatch(await shell.innerText('.boot'), /private fixture detail/);
    await retry.click();
    await shell.getByText('Checking your session…', { exact: true }).waitFor();
    await retry.waitFor({ timeout: 20000 });
    await shot('slow');
    await retry.click();
    await shell.waitForSelector('.signin');
    await app.evaluate(() => globalThis['session:state']({ ok: true, value: { signedIn: false, withoutAccount: true } }));
    await shell.evaluate(() => window.desktop.invoke('app:state'));
    await shell.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await shell.isVisible('.signin'), true);
    assert.equal(await shell.isVisible('.boot'), false);
    await shot('recovered');
  } finally {
    if (app) await close(app);
    await server.close();
    removeFixture(dir);
  }
});
