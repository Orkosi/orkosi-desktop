// launch.mjs — starts the real app for a test run: its own data folder (never the person's), the stage asked for.
import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fixtureEnv } from './fixture-env.mjs';
import { watchContrast } from './contrast.mjs';
import { sandboxArgs } from '../../scripts/linux-sandbox.mjs';

const { GIT_ISOLATION } = createRequire(import.meta.url)('../git-isolation.cjs');

// The fixture repositories created by a spec and the app reading them must agree on line endings and paths.
Object.assign(process.env, GIT_ISOLATION);
// Windows often hands out an 8.3 user name in TEMP. Git and the app both expand it before
// deriving workspace IDs and transcript hashes, so fixtures must use that same spelling.
if (process.platform === 'win32') {
  const temp = fs.realpathSync.native(os.tmpdir());
  Object.assign(process.env, { TEMP: temp, TMP: temp });
}
const windowsRuns = new WeakMap();
export const root = path.resolve(import.meta.dirname, '..', '..');

/**
 * `opens`: how a coding tool that can be a chat of the app opens in this run. The stand-in tools of most runs are
 * terminal programs, so the terminal is the usual choice here; a run about the chat itself asks for 'chat'.
 * `account`: most runs are about the work on this computer and start as a person who chose to work without an
 * account; a run about Orkosi's own screens asks for the sign-in screen with `account: true`.
 * `args`: more for the app's command line (an `orkosi://…` link the system hands it when a link opens the app).
 * @param {{ userData: string, stage?: string, env?: Record<string, string>, opens?: 'chat'|'terminal', account?: boolean, args?: string[] }} opts
 */
export async function launch({ userData, stage = 'dev', env = {}, opens = 'terminal', account = false, args = [] }) {
  // a first start of this data folder: the choices are written where the app keeps its settings
  const settings = path.join(userData, 'settings.json');
  if (!fs.existsSync(settings)) {
    fs.mkdirSync(userData, { recursive: true });
    fs.writeFileSync(settings, `${JSON.stringify({ toolOpens: opens, withoutAccount: !account, tab: account ? 'orkosi' : 'build' })}\n`);
  }
  // ORKOSI_DESKTOP_APP: the program of a packaged app (an installer's result) instead of this checkout
  const packaged = process.env.ORKOSI_DESKTOP_APP || null;
  const app = await electron.launch({
    ...(packaged ? { executablePath: packaged } : {}),
    // (a packaged app starts through its own launcher; a checkout starts Electron the way this system allows)
    // (the app writes dates and numbers the way the computer does; a run reads them as one written in British
    // English, whatever the computer it runs on is set to: --lang where the system honours it, LANGUAGE on Linux)
    args: packaged ? ['--lang=en-GB', ...args] : [...sandboxArgs(), '--lang=en-GB', root, ...args],
    env: {
      ...fixtureEnv(userData, env),
      // (the git the app runs for the person holds the run's own settings, not this computer's: git-isolation.cjs)
      ...GIT_ISOLATION,
      LANGUAGE: 'en_GB',
      ORKOSI_DESKTOP_USER_DATA: userData,
      ORKOSI_DESKTOP_ENV: stage,
      // a test never reads the records the coding tools keep of the person at this computer: unless it names
      // folders of its own, the tools' records are looked for in two folders that do not exist
      ORKOSI_DESKTOP_CLAUDE_HOME: env.ORKOSI_DESKTOP_CLAUDE_HOME || path.join(userData, 'no-claude-records'),
      ORKOSI_DESKTOP_CODEX_HOME: env.ORKOSI_DESKTOP_CODEX_HOME || path.join(userData, 'no-codex-records'),
      ORKOSI_DESKTOP_GEMINI_HOME: env.ORKOSI_DESKTOP_GEMINI_HOME || path.join(userData, 'no-gemini-records'),
      ORKOSI_DESKTOP_CURSOR_HOME: env.ORKOSI_DESKTOP_CURSOR_HOME || path.join(userData, 'no-cursor-records'),
      ORKOSI_DESKTOP_OPENCODE_HOME: env.ORKOSI_DESKTOP_OPENCODE_HOME || path.join(userData, 'no-opencode-records'),
    },
  });
  // the app's own window, by its address
  const isShell = (page) =>
    /\/renderer\/index\.html$/.test(page.url().split(/[?#]/)[0]) || page.url().startsWith(process.env.ORKOSI_DESKTOP_DEV_URL || '\0');
  if (process.platform === 'win32' && env.ORKOSI_DESKTOP_QUIT !== 'keep') windowsRuns.set(app, userData);
  let shell = null;
  try {
    for (let i = 0; i < 300 && !shell; i += 1) {
      shell = app.windows().find(isShell) || null;
      if (!shell) await new Promise((r) => setTimeout(r, 100));
    }
    if (!shell) throw new Error('The window of the app did not open.');
    if (process.platform === 'win32') {
      // An unattended Windows desktop can occlude the app between launches. Keep drawing frames
      // so Playwright can check changes in layout and stability before delivering each real click.
      const window = await app.browserWindow(shell);
      try {
        await window.evaluate((win) => win.webContents.setBackgroundThrottling(false));
      } finally {
        await window.dispose();
      }
    }
    await shell.waitForSelector('.rail, .signin');
    // SCHEME=dark: the pictures of a run are taken in the dark look (the test driver shows pages in the light one)
    if (process.env.SCHEME) await shell.emulateMedia({ colorScheme: process.env.SCHEME === 'dark' ? 'dark' : 'light' });
    // CONTRAST=<file>: every screen this run visits is read for text and icons that cannot be read (contrast.mjs)
    if (process.env.CONTRAST)
      await watchContrast(app, process.env.CONTRAST, {
        look: process.env.SCHEME === 'dark' ? 'dark' : 'light',
        run: path.basename(process.argv[1] || ''),
      });
  } catch (err) {
    await close(app);
    throw err;
  }
  return { app, shell };
}

/** Closes the app, and ends its process when it does not close by itself (a failed run must still say why). */
export async function close(app) {
  // Windows locks an executable and its working folder until the process actually exits.
  // Read the host PID before shutdown removes its state file.
  const profile = windowsRuns.get(app);
  const pid = profile && hostPid(profile);
  const done = app.close().catch(() => {});
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(resolve, 10000, 'late');
  });
  if ((await Promise.race([done, late])) === 'late') app.process().kill('SIGKILL');
  clearTimeout(timer);
  if (pid) {
    const end = Date.now() + 8000;
    while (alive(pid) && Date.now() < end) await new Promise((resolve) => setTimeout(resolve, 50));
    if (alive(pid)) throw new Error('The Windows terminal host did not finish shutting down.');
  }
}

// ConPTY's last handles can outlive its process briefly. Never suppress a cleanup failure.
export function removeFixture(dir) {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** The process that owns the terminals of a test run's data folder, while it lives. */
export function hostPid(userData) {
  try {
    const { pid } = JSON.parse(fs.readFileSync(path.join(userData, 'pty-host.json'), 'utf8'));
    return pid && alive(pid) ? pid : null;
  } catch {
    return null;
  }
}

/**
 * After a run: the terminals' own process of that data folder must be gone (it ends by itself once the app stopped
 * its terminals). One that is still there after a moment is ended by its id, so a failed run leaves nothing behind.
 * @returns {Promise<boolean>} true when it ended by itself
 */
export async function hostGone(userData, ms = 8000) {
  const pid = hostPid(userData);
  if (!pid) return true;
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (!alive(pid)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  process.kill(pid);
  return false;
}
