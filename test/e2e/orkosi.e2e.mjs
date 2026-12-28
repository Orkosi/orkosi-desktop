/**
 * orkosi.e2e.mjs — Orkosi's own pages as screens of the real app, against the local stand-in: signing in on the
 * app's screen (a wrong password, a second step, the right one), the left bar as the website has it, EVERY page of
 * the bar opened as a screen of the app with nothing refused and no route the stand-in lacks, another product,
 * and signing out (which gives up the session and the key this computer was given).
 *
 *   node --test test/e2e/orkosi.e2e.mjs      SHOTS=<dir> keeps a picture of every page
 *   ONLY=g-email,g-seo …                     walks the pages of those groups only (a group's id in the bar)
 *   ORKOSI_DESKTOP_DEV_URL=http://localhost:<port>   the interface from a running `vite` instead of the built one
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, close, removeFixture } from './launch.mjs';
import { startStandIn, PERSON } from './stand-in.mjs';

const read = (name) =>
  JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'src', 'renderer', 'src', 'orkosi', name), 'utf8'));
// (the app's bar: the website's, less the pages the desktop leaves out or shows inside another page, each with a
// reason; test/nav-desktop.test.js holds those lists to account)
const web = read('nav.json');
const desktop = read('nav-desktop.json');
const gone = [...desktop.leftOut, ...(desktop.merged || [])].map((p) => p.id);
const pagesOfApp = web.pages.filter((p) => !gone.includes(p.id));
const groupsOfApp = web.groups.filter((g) => pagesOfApp.some((p) => p.group === g.id));
const nav = { pages: pagesOfApp, groups: groupsOfApp, sections: web.sections.filter((s) => groupsOfApp.some((g) => g.section === s.id)) };
const only = (process.env.ONLY || '').split(',').filter(Boolean);

test('Orkosi in the app: sign in, the bar of the website, every page as a screen, sign out', { timeout: 600000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-screens-'));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const standIn = await startStandIn({ dir });
  const { app, shell } = await launch({
    userData: path.join(dir, 'profile'),
    account: true,
    env: { ORKOSI_DESKTOP_ORIGIN: standIn.origin, ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces') },
  });
  const errors = [];
  shell.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });

  try {
    // ── signing in ────────────────────────────────────────────────────────────────────────────────────────────
    await shell.waitForSelector('.signin');
    assert.equal(await shell.locator('webview, iframe').count(), 0, 'no page of a website is in the window');
    await shell.fill('.signin input[name="email"]', PERSON.email);
    await shell.fill('.signin input[name="password"]', 'not the password');
    await shell.click('.signin button[type="submit"]');
    await shell.waitForSelector('.signin-error:has-text("Invalid email or password")');
    assert.equal(standIn.sessions.size, 0);
    // an account with a second step is asked for its code, and a wrong code is said in Orkosi's words
    await shell.fill('.signin input[name="email"]', 'second@harbor.test');
    await shell.fill('.signin input[name="password"]', PERSON.password);
    await shell.click('.signin button[type="submit"]');
    await shell.fill('.signin input[aria-label="Code"]', '000000');
    await shell.click('.signin button[type="submit"]');
    await shell.waitForSelector('.signin-error:has-text("That code is not right")');
    await shot('00-second-step');
    await shell.click('.signin :text("Start again")');
    await shell.fill('.signin input[name="email"]', PERSON.email);
    await shell.fill('.signin input[name="password"]', PERSON.password);
    await shell.click('.signin button[type="submit"]');
    await shell.waitForSelector('.rail [data-nav-id="g-home"]');
    // (a first sign-in on this computer starts at the steps to a first task built here: onboarding.e2e.mjs)
    await shell.waitForSelector('[data-screen="welcome"]');
    await shell.click('.rail [data-nav-id="g-home"]');
    await shell.waitForSelector('[data-screen="dashboard"]');
    assert.equal(standIn.keys.length, 1, 'signing in gave this computer its key');
    // the password is nowhere on this computer; the session is kept where the keys are kept
    const kept = fs.readdirSync(path.join(dir, 'profile')).filter((f) => f.endsWith('.json'));
    for (const file of kept) assert.ok(!fs.readFileSync(path.join(dir, 'profile', file), 'utf8').includes(PERSON.password), file);

    // ── the bar: the website's own sections, groups and pages, in its order ─────────────────────────────────────
    const groups = await shell.$$eval('.rail [data-nav-section] > ul > li > [data-nav-id]', (els) => els.map((e) => e.textContent.trim()));
    assert.deepEqual(
      groups,
      nav.groups.map((g) => g.label),
    );
    assert.deepEqual(
      await shell.$$eval('.rail .nav-caption', (els) => els.map((e) => e.textContent.trim()).filter((t) => t !== 'Tasks')),
      nav.sections.map((s) => s.label),
    );
    await shot('01-home');

    // ── every page of the bar is a screen of the app ────────────────────────────────────────────────────────────
    const said = [];
    for (const group of nav.groups) {
      if (only.length && !only.includes(group.id)) continue;
      const pages = nav.pages.filter((p) => p.group === group.id);
      await shell.click(`.rail [data-nav-id="${group.id}"]`);
      for (const page of pages) {
        if (pages.length > 1) await shell.click(`.rail .nav-sub[data-nav-id="${page.id}"]`);
        await shell.waitForSelector(`[data-screen="${page.id}"]`, { timeout: 15000 }).catch(() => {});
        // (what the screen reads has arrived when nothing says "Reading…" any more)
        await shell
          .waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, { timeout: 15000 })
          .catch(() => {});
        const text = await shell.locator('.ok-place').innerText();
        if (!(await shell.locator(`[data-screen="${page.id}"]`).count())) said.push(`${page.id}: no screen was drawn`);
        else if (/not a screen of the app yet/.test(text)) said.push(`${page.id}: has no screen of its own`);
        else if (await shell.locator('.ok-place .ok-failed').count())
          said.push(`${page.id}: ${(await shell.locator('.ok-place .ok-failed').first().innerText()).replace(/\s+/g, ' ')}`);
        else if (await shell.locator('.ok-place .ok-state, .ok-place [data-state="loading"]').count())
          said.push(`${page.id}: still reading after 15 s`);
        await shot(`page-${group.id}-${page.id.replace(/:/g, '-')}`);
      }
    }
    assert.deepEqual(said, [], 'every page opens as a screen of the app and reads what it shows');
    assert.deepEqual([...new Set(standIn.missing)], [], 'the stand-in has every route the screens asked');
    assert.equal(await shell.locator('webview, iframe').count(), 0);

    if (!only.length) {
      // ── another product: the pages are about the one in front ─────────────────────────────────────────────────
      await shell.click('.rail .nav-product');
      await shell.click('.ok-menu [role="menuitemradio"]:has-text("Quay Books")');
      await shell.click('.rail [data-nav-id="g-home"]');
      await shell.waitForSelector('[data-screen="dashboard"] h1:has-text("Quay Books")');

      // ── signing out gives up the session and the key ──────────────────────────────────────────────────────────
      await shell.click('.rail button[aria-label="Account"]');
      await shell.click('.ok-menu [role="menuitem"]:has-text("Sign out")');
      await shell.waitForSelector('.signin');
      assert.equal(standIn.sessions.size, 0, 'the session is ended at Orkosi');
      assert.equal(standIn.keys.filter((k) => k.is_active).length, 0, 'and so is the key this computer was given');
      await shot('99-signed-out');
    }
    assert.deepEqual(errors, []);
  } finally {
    await close(app);
    await standIn.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
});

test('Provider handoff recovers from a failed open and a cancelled attempt before returning to Desktop', { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-provider-'));
  const stand = await startStandIn({ dir });
  const { app, shell } = await launch({
    userData: path.join(dir, 'profile'),
    account: true,
    env: { ORKOSI_DESKTOP_ORIGIN: stand.origin, ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces') },
  });
  const callback = (query) =>
    app.evaluate(({ app: main }, q) => main.emit('open-url', { preventDefault() {} }, 'orkosi://auth/callback?' + q), query);
  try {
    await app.evaluate(({ shell: os }) => {
      os.openExternal = async (url) => {
        if (!globalThis.tried) {
          globalThis.tried = true;
          throw new Error('Browser unavailable');
        }
        globalThis.attempt = url;
      };
    });
    await shell.click('text=Continue with Google');
    await shell.waitForSelector('.signin-error:has-text("Browser unavailable")');
    await callback('code=' + 'a'.repeat(64));
    await shell.waitForSelector('.signin-error:has-text("No sign-in was waiting")');
    await shell.click('text=Continue with Google');
    await shell.waitForSelector('text=Cancel');
    await callback('error=access_denied');
    await shell.waitForSelector('.signin-error:has-text("cancelled in the browser")');
    assert.equal(stand.sessions.size, 0);
    await shell.click('text=Continue with GitHub');
    await shell.waitForSelector('text=Cancel');
    const page = new URL(await app.evaluate(() => globalThis.attempt));
    assert.equal(page.origin, stand.origin);
    assert.equal(page.searchParams.get('provider'), 'github');
    stand.api.state.browserChallenge = page.searchParams.get('app');
    await callback('code=' + 'a'.repeat(64));
    await shell.waitForSelector('[data-screen="welcome"]');
    assert.equal(stand.keys.length, 1);
  } finally {
    await close(app);
    await stand.close();
    removeFixture(dir);
  }
});

test('Provider timeout, retry, cold callback, second factor and signed-in restart', { timeout: 120000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-return-'));
  const stand = await startStandIn({ dir });
  const fixture = {
    userData: path.join(dir, 'profile'),
    account: true,
    env: { ORKOSI_DESKTOP_ORIGIN: stand.origin, ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces') },
  };
  let run = await launch({ ...fixture, env: { ...fixture.env, ORKOSI_DESKTOP_TEST_AUTH_MS: '400' } });
  const intercept = () =>
    run.app.evaluate(({ shell }) => {
      globalThis.opens = [];
      shell.openExternal = async (url) => void globalThis.opens.push(new URL(url).searchParams.get('app'));
    });
  try {
    await intercept();
    await run.shell.click('text=Continue with Google');
    await run.shell.waitForSelector('.signin-error:has-text("took too long")');
    await close(run.app);
    run = await launch(fixture);
    await intercept();
    await run.shell.click('text=Continue with GitHub');
    await run.shell.click('text=Try again in the browser');
    const attempts = await run.app.evaluate(() => globalThis.opens);
    assert.equal(attempts.length, 2);
    assert.notEqual(attempts[0], attempts[1]);
    stand.api.state.browserChallenge = attempts[1];
    stand.api.state.browserMfa = true;
    await close(run.app);
    run = await launch({ ...fixture, args: ['orkosi://auth/callback?code=' + 'a'.repeat(64)] });
    await run.shell.fill('.signin input[aria-label="Code"]', '123456');
    await run.shell.click('.signin button[type="submit"]');
    await run.shell.waitForSelector('[data-screen="welcome"]');
    await close(run.app);
    run = await launch(fixture);
    await run.shell.waitForSelector('.rail [data-nav-id="g-home"]');
    assert.equal(stand.keys.length, 1);
  } finally {
    await close(run.app);
    await stand.close();
    removeFixture(dir);
  }
});
