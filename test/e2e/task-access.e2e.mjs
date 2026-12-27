import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

for (const state of ['refresh', 'expired', 'disconnect']) {
  test('opening a task after ' + state, { timeout: 45000 }, async () => {
    const run = await signedIn({ name: 'task-access' });
    const { standIn, shell } = run;
    try {
      const tasks = await run.open('g-home', 'tasks');
      const name = 'Add opening hours to the home page';
      const link = tasks.getByText(name);
      await link.waitFor();
      run.asked();
      if (state === 'refresh') standIn.sessions.clear();
      if (state === 'expired') standIn.expireLogin();
      if (state === 'disconnect') await standIn.close();
      await link.click();
      if (state === 'expired') {
        await shell.locator('.signin').waitFor();
        assert.equal(await shell.locator('.rail .used-strip').count(), 0);
      } else if (state === 'disconnect') {
        await tasks.getByText(/Orkosi could not be reached/).waitFor();
        assert.ok(await tasks.getByRole('button', { name: 'Try again' }).isEnabled());
      } else {
        await tasks.getByRole('heading', { level: 1, name }).waitFor();
        assert.ok(standIn.sessions.size > 0);
      }
      await run.shot('task-access-' + state);
      assert.equal(
        run.asked().some((path) => /^(POST|PATCH|DELETE) .*tasks\/501\b/.test(path)),
        false,
      );
    } finally {
      await run.done();
    }
  });
}
