import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { signedIn } from './orkosi-helper.mjs';
import { writeDirectTool, directNotes } from './direct-tool.mjs';

test('New product: local ideas go only to a fresh folder as an unsent draft', { timeout: 90000 }, async () => {
  let bin;
  const run = await signedIn({
    name: 'local-idea',
    opens: 'chat',
    env(dir) {
      bin = path.join(dir, 'bin');
      writeDirectTool(bin);
      return { ORKOSI_DESKTOP_TOOL_PATH: bin, ORKOSI_DESKTOP_CLAUDE_HOME: path.join(dir, 'claude') };
    },
  });
  const { app, shell, dir } = run;
  try {
    const products = await run.open('g-settings', 'products');
    const click = (name) => products.getByRole('button', { name, exact: true }).click();
    await click('New product');
    await products.getByRole('button', { name: /Describe it in one sentence/ }).click();
    const text = 'Build a garden planner that shows when to sow each vegetable.';
    await products.getByLabel('In your own words').fill(text);
    assert.equal(await products.getByRole('button', { name: 'Orkosi cloud' }).getAttribute('aria-pressed'), 'true');
    const form = products.locator('form').filter({ has: shell.getByLabel('In your own words') });
    if (process.env.SHOTS) await form.screenshot({ path: path.join(process.env.SHOTS, 'cloud-form.png') });
    run.asked();
    await click('This computer');
    if (process.env.SHOTS) await form.screenshot({ path: path.join(process.env.SHOTS, 'local-form.png') });
    const destination = path.join(dir, 'Garden');
    fs.mkdirSync(destination);
    await app.evaluate(({ dialog }, folder) => {
      let first = true;
      dialog.showOpenDialog = async () => {
        if (first) {
          first = false;
          return { canceled: true, filePaths: [] };
        }
        return { canceled: false, filePaths: [folder] };
      };
    }, destination);
    // A second submission in the same tick must not open another picker after cancellation.
    await form.evaluate((node) => {
      node.requestSubmit();
      node.requestSubmit();
    });
    await shell.waitForSelector('button:enabled:has-text("Choose an empty folder")');
    assert.equal(await products.getByLabel('In your own words').inputValue(), text);
    await click('Choose an empty folder');
    await shell.waitForSelector('.start-box textarea');
    assert.equal(await shell.locator('.start-box textarea').inputValue(), text);
    assert.equal(await shell.locator('.ws .bar-title').textContent(), 'Garden');
    assert.deepEqual(directNotes(bin).starts, []);
    assert.deepEqual(
      run.asked().filter((r) => !r.startsWith('GET ')),
      [],
    );
    assert.deepEqual(fs.readdirSync(destination), []);
    run.clean();
  } catch (error) {
    await run.shot('local-failed');
    throw error;
  } finally {
    await run.done();
  }
});
