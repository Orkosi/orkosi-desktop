/**
 * ready.e2e.mjs — a new computer says exactly what is missing before a task is taken, in the real app against the
 * stand-in of Orkosi (stand-in.mjs): a coding tool whose help lacks an option the app passes is named as too old on
 * the steps screen and in the window before the take, and nothing is taken; with a tool that is new enough the
 * take goes through, after the things that do not block (a sign-in, a task also taken on another computer) are
 * said once. The coding tools are stand-ins (scripts named `claude`), so the run spends nobody's subscription.
 *
 *   node --test test/e2e/ready.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import { repositoryFolder } from '../../src/main/task-repository.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, close } from './launch.mjs';
import { startStandIn, PERSON } from './stand-in.mjs';

/** The work of the tool once started: the same as build.e2e.mjs. */
const WORK = `echo "STAND-IN TOOL started in $(basename "$PWD") on $(git branch --show-current)"
printf '## Opening hours\\n\\nMonday to Friday 8:00 to 18:00\\n' > hours.md
git add -A && git -c user.name=Tool -c user.email=tool@example.test commit -q -m "Add the opening hours" && echo "WORK COMMITTED"
`;
/** A stand-in whose help does not know --settings and --strict-mcp-config: older than the app needs. */
const OLD_TOOL = `#!/bin/sh
if [ "$1" = "--version" ]; then echo "1.0.0 (stand-in)"; exit 0; fi
if [ "$1" = "--help" ]; then printf 'Usage: claude [options]\\n\\nOptions:\\n  --mcp-config <c...>  servers\\n  -c, --continue  continue\\n  -r, --resume [id]  resume\\n'; exit 0; fi
${WORK}`;
/** One that knows every option the app passes, and says through its own status command that it is not signed in. */
const GOOD_TOOL = `#!/bin/sh
if [ "$1" = "--version" ]; then echo "9.9.9 (stand-in)"; exit 0; fi
if [ "$1" = "--help" ]; then printf 'Usage: claude [options] [command]\\n\\nOptions:\\n  --mcp-config <c...>  servers\\n  --settings <f>  settings\\n  --strict-mcp-config  strict\\n  -c, --continue  continue\\n  -r, --resume [id]  resume\\n\\nCommands:\\n  auth  Manage authentication\\n'; exit 0; fi
if [ "$1" = "auth" ]; then echo '{"loggedIn":false,"authMethod":"none"}'; exit 1; fi
${WORK}`;

test(
  'what is missing is said before the take, nothing is taken until it is there, and the rest is said once',
  { timeout: 180000 },
  async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-ready-'));
    const shots = process.env.SHOTS || null;
    if (shots) fs.mkdirSync(shots, { recursive: true });
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'claude'), OLD_TOOL, { mode: 0o755 });
    const standIn = await startStandIn({ dir });
    // a task this person took on another computer already (the server says it is with them; no folder of it is here)
    standIn.tasks.push({
      id: '507',
      title: 'A newsletter sign-up box',
      description: 'A small box on the home page that takes an e-mail address.',
      status: 'on_hold',
      product_slug: 'harbor-cafe',
      priority: 'low',
      type: 'feature',
      output_type: 'code',
      own: { state: 'with_you', tool: 'Codex' },
      updated_at: new Date().toISOString(),
    });
    const { app, shell } = await launch({
      userData: path.join(dir, 'profile'),
      account: true,
      env: {
        ORKOSI_DESKTOP_ORIGIN: standIn.origin,
        ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
        ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
      },
    });
    const errors = [];
    shell.on('pageerror', (e) => errors.push(e.message));
    const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
    const takes = () => standIn.calls.filter((c) => c.method === 'POST' && /\/tasks\/\d+\/take$/.test(c.path));
    const ask = '[role=dialog][aria-label="Before this task is taken"]';

    try {
      await shell.waitForSelector('.signin');
      await shell.fill('.signin input[name="email"]', PERSON.email);
      await shell.fill('.signin input[name="password"]', PERSON.password);
      await shell.click('.signin button[type="submit"]');
      await shell.waitForSelector('[data-screen="welcome"]');

      // the steps screen: the tool is there but too old, said on the tool step with the update line to copy
      const line = '[aria-label="Getting started"] [data-step="tool"] [data-ready="flags"]';
      await shell.waitForSelector(line, { timeout: 20000 });
      assert.equal(await shell.getAttribute('[aria-label="Getting started"] [data-step="tool"]', 'data-done'), 'false');
      assert.match(
        await shell.innerText(line),
        /This Claude Code is older than Orkosi needs \(it does not know --settings, --strict-mcp-config\)\. Update it:\nclaude update/,
      );
      assert.equal(await shell.textContent(`${line} code`), 'claude update');
      assert.equal(await shell.getAttribute(line, 'data-blocks'), 'true');
      assert.equal(await shell.locator('[aria-label="Getting started"] [data-ready="git"]').count(), 0, 'git is there: not a line');
      await shot('01-steps-tool-too-old');

      // the take: the same line in a window of its own, "Look again", and nothing taken at Orkosi
      await shell.waitForSelector('.rail .task-line[data-task="501"]', { timeout: 20000 });
      await shell.hover('.rail .task-line[data-task="501"]');
      await shell.click('.rail .task-line[data-task="501"] .task-take');
      await shell.waitForSelector(ask);
      assert.match(
        await shell.innerText(ask),
        /This computer is not ready yet[\s\S]*Add opening hours to the home page[\s\S]*older than Orkosi needs/,
      );
      assert.equal(await shell.locator(`${ask} button:has-text("Go on")`).count(), 0, 'what blocks has no "Go on"');
      assert.equal(await shell.locator(`${ask} button:has-text("Look again")`).count(), 1);
      assert.deepEqual(takes(), [], 'nothing was taken');
      assert.equal(
        fs.existsSync(path.join(dir, 'workspaces', 'custom', repositoryFolder('harbor-cafe', standIn.bare))),
        false,
        'no folder was made',
      );
      await shot('02-take-refused-tool-too-old');

      // the tool is updated (a newer stand-in): "Look again" finds it fine, and says what does not block before going on
      fs.writeFileSync(path.join(bin, 'claude'), GOOD_TOOL, { mode: 0o755 });
      await shell.click(`${ask} button:has-text("Look again")`);
      await shell.waitForSelector(`${ask} [data-ready="signedIn"]`, { timeout: 30000 });
      assert.equal(await shell.locator(`${ask} [data-ready="flags"]`).count(), 0, 'new enough now');
      assert.equal(
        await shell.textContent(`${ask} [data-ready="signedIn"] .start-install-words`),
        'Claude Code is not signed in. Open a terminal, run claude and sign in there.',
      );
      // (what is written as code is drawn as code, never with its backticks)
      assert.equal(await shell.textContent(`${ask} [data-ready="signedIn"] .start-install-words code`), 'claude');
      assert.equal(await shell.getAttribute(`${ask} [data-ready="signedIn"]`, 'data-blocks'), 'false');
      assert.deepEqual(takes(), [], 'still nothing taken: the person decides');
      await shot('03-not-signed-in-go-on');
      await shell.click(`${ask} button:has-text("Go on")`);
      await shell.waitForSelector(ask, { state: 'detached' });
      await shell.waitForSelector('.ws', { timeout: 60000 });
      assert.equal(takes().length, 1);
      assert.equal(takes()[0].path, '/tasks/501/take');
      assert.equal(standIn.tasks.find((t) => t.id === '501').own.state, 'with_you');
      await shell.waitForFunction(() => window.orkosiScreens().some((text) => text.includes('WORK COMMITTED')), null, { timeout: 30000 });
      await shot('04-taken-and-at-work');

      // a task this person took on another computer: said at the take, with the tool named there; taken here on "Go on"
      const far = '.rail .task-line[data-task="507"]';
      await shell.waitForSelector(far);
      assert.match(await shell.getAttribute(`${far} .ws-row`, 'title'), /With you, on another computer/);
      await shell.hover(far);
      await shell.click(`${far} .task-take`);
      await shell.waitForSelector(`${ask} [data-ready="elsewhere"]`);
      assert.match(
        await shell.innerText(`${ask} [data-ready="elsewhere"]`),
        /This task is also being built on another computer of yours with Codex\. Work that was not handed back there is not here/,
      );
      assert.equal(await shell.locator(`${ask} [data-ready="elsewhere"]`).getAttribute('data-blocks'), 'false');
      await shot('05-also-on-another-computer');
      await shell.click(`${ask} button:has-text("Go on")`);
      await shell.waitForSelector(ask, { state: 'detached' });
      await shell.waitForSelector('.rail .ws-row.is-active:has-text("A newsletter sign-up box")', { timeout: 60000 });
      assert.equal(takes().length, 2);
      assert.equal(takes()[1].path, '/tasks/507/take');

      assert.equal(await shell.locator(ask).count(), 0);

      // Settings: the computer is kept awake while a task is built, on unless turned off; the older choice stays
      await shell.click('[aria-label="App settings"]');
      const keep = '[aria-label="Keep this computer awake while a task is being built"]';
      await shell.waitForSelector(keep);
      assert.equal(await shell.isChecked(keep), true);
      assert.equal(await shell.isChecked('[aria-label="Keep the computer awake while a coding tool works"]'), false);
      await shot('06-settings-keep-awake');
      await shell.click(keep); // (a controlled box: its state follows the saved setting, so the file is what is waited for)
      const settings = () => JSON.parse(fs.readFileSync(path.join(dir, 'profile', 'settings.json'), 'utf8'));
      for (let i = 0; i < 50 && settings().keepAwakeTasks !== false; i += 1) await new Promise((r) => setTimeout(r, 100));
      assert.equal(settings().keepAwakeTasks, false, 'turned off: kept as the setting');
      assert.deepEqual(errors, []);
    } catch (err) {
      await shot('failed').catch(() => {});
      throw err;
    } finally {
      await close(app);
      await standIn.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);
