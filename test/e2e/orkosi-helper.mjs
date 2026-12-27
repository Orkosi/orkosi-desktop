/**
 * orkosi-helper.mjs — the start every end-to-end run of Orkosi's screens shares: the stand-in, the real app, a
 * person signed in on the app's own screen, and a way to open a page of the bar.
 *
 *   const run = await signedIn({ name: 'email' });
 *   try {
 *     await run.open('g-email', 'email-contacts');
 *     …
 *     run.clean();           // no error of the page, no route the stand-in lacks
 *   } finally {
 *     await run.done();
 *   }
 *
 * SHOTS=<dir> keeps the pictures `run.shot('name')` takes; ORKOSI_DESKTOP_DEV_URL runs the interface from `vite`.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, close } from './launch.mjs';
import { startStandIn, PERSON } from './stand-in.mjs';

/** Submit the stand-in account on the app's sign-in screen. The caller still checks its own destination. */
export async function signInFixture(shell) {
  // One renderer turn keeps native focus changes and concurrent keyboard input out of
  // a fixture login. The auth suite exercises the visible fields and submit button separately.
  await shell.locator('.signin form:has(input[name="password"])').evaluate(
    (form, { email, password }) => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      for (const [name, value] of Object.entries({ email, password })) {
        const field = form.elements.namedItem(name);
        set.call(field, value);
        field.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return Promise.resolve().then(() => form.requestSubmit());
    },
    { email: PERSON.email, password: PERSON.password },
  );
  const home = '.rail [data-nav-id="g-home"]';
  await shell.waitForSelector(`${home}, .signin-error`);
  assert.equal(await shell.isVisible(home), true, 'The fixture account must reach Home after signing in');
}

/**
 * @param {{ name: string, role?: 'owner'|'admin'|'member'|'viewer', before?: (standIn: Awaited<ReturnType<typeof startStandIn>>) => void, args?: string[], env?: (dir: string) => Record<string, string>, opens?: 'chat'|'terminal' }} opts
 * `before`: what the stand-in's state is before the app starts (a workspace on the free plan: `s.api.state.fp.on = true`).
 * `args`: more for the app's command line (a link that opens the app).
 * `env`: more of the app's surroundings, from the run's folder (a stand-in coding tool: `ORKOSI_DESKTOP_TOOL_PATH`);
 * `opens`: how that tool opens, as `launch` takes it (a terminal unless the run is about a chat of the app).
 */
export async function signedIn({ name, role = 'owner', before, args = [], env, opens }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `orkosi-desktop-${name}-`));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const standIn = await startStandIn({ dir, role });
  before?.(standIn);
  const { app, shell } = await launch({
    userData: path.join(dir, 'profile'),
    account: true,
    args,
    ...(opens ? { opens } : {}),
    env: {
      ORKOSI_DESKTOP_ORIGIN: standIn.origin,
      ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
      ...(role === 'owner' || role === 'admin' ? {} : { ORKOSI_DESKTOP_SKIP_DEVICE_KEY: '1' }),
      ...(env ? env(dir) : {}),
    },
  });
  const errors = [];
  shell.on('pageerror', (e) => errors.push(e.message));
  const done = async () => {
    await close(app);
    await standIn.close();
    // Chromium can retain a profile handle briefly even after the window has closed on Windows.
    await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
  };
  try {
    await shell.waitForSelector('.signin');
    await signInFixture(shell);
  } catch (err) {
    await done();
    throw err;
  }
  return {
    app,
    shell,
    standIn,
    dir,
    /** Opens a page by its group and its id in the bar, and waits until what it reads has arrived. */
    async open(groupId, pageId) {
      // An occluded Electron window on a hosted Mac can stop producing frames between tests.
      if (process.platform === 'darwin' && process.env.GITHUB_ACTIONS) await shell.bringToFront();
      await shell.click(`.rail [data-nav-id="${groupId}"]`);
      // (from the Build place the pages of the group are drawn once Orkosi's place is in front)
      await shell.waitForSelector('.ok-place');
      const sub = shell.locator(`.rail .nav-sub[data-nav-id="${pageId}"]`);
      if (await sub.count()) await sub.click();
      await shell.waitForSelector(`[data-screen="${pageId}"]`).catch(async (err) => {
        // (what the window showed instead, for the one who reads the failure)
        if (shots) await shell.screenshot({ path: path.join(shots, `not-opened-${pageId}.png`) }).catch(() => {});
        throw err;
      });
      await shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, {
        timeout: 15000,
      });
      return shell.locator(`[data-screen="${pageId}"]`);
    },
    /** The routes of Orkosi's own API asked since the last call of this (`['POST /tasks', …]`). */
    asked() {
      return standIn.asked.splice(0);
    },
    shot: async (shotName) => shots && shell.screenshot({ path: path.join(shots, `${shotName}.png`) }),
    /** Nothing went wrong behind the pictures: no error of the page, no route the stand-in lacks. */
    clean() {
      assert.deepEqual(errors, []);
      assert.deepEqual([...new Set(standIn.missing)], []);
    },
    done,
  };
}
