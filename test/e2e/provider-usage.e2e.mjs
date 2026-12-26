import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

test('workspace usage comes from signed-in limits and credits, and disappears on sign-out', async () => {
  const run = await signedIn({
    name: 'provider-usage',
    before: ({ api }) => {
      api.state.fp.on = true;
    },
  });
  const { shell } = run;
  try {
    const rail = shell.locator('.rail');
    await rail.getByRole('button', { name: /New chat.*Open a folder/ }).waitFor({ timeout: 5000 });
    await rail.getByRole('button', { name: /Search.*Find in earlier conversations/ }).waitFor({ timeout: 5000 });
    await rail.getByRole('button', { name: /Tasks.*Build/ }).waitFor({ timeout: 5000 });
    await shell.getByRole('button', { name: /Computers.*CPU.*other computers/ }).waitFor({ timeout: 5000 });
    await shell.getByRole('button', { name: /Ports [0-9]+/ }).waitFor({ timeout: 5000 });
    await shell.locator('.rail .used-strip').press('Enter');
    const panel = shell.getByRole('dialog', { name: 'Provider usage' });
    await panel.getByRole('button', { name: /Orkosi/ }).press('Space');
    await panel.getByText('24% used').waitFor({ timeout: 8000 });
    await panel.getByText('DeepSeek V4 Pro').waitFor({ timeout: 5000 });
    await run.shot('usage-workspace');
    await shell.keyboard.press('Escape');
    await panel.waitFor({ state: 'hidden' });
    assert.ok(await shell.locator('.used-strip').evaluate((el) => el === document.activeElement));
    const paths = run.asked();
    assert.ok(paths.some((p) => p.includes('/billing/plan-limits')));
    assert.ok(paths.some((p) => p.includes('/credits/usage-breakdown')));
    await shell.evaluate(() => window.desktop.invoke('session:sign-out'));
    await shell.waitForSelector('.signin', { timeout: 8000 });
    assert.equal(await shell.locator('.used-strip').count(), 0);
    run.clean();
  } finally {
    await run.done();
  }
});
