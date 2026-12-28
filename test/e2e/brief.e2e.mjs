/**
 * brief.e2e.mjs — the coding tool is told everything Orkosi's own builder is told, in the real app against the
 * stand-in of Orkosi: the seeded task's take answer carries a brief (the product's facts, the brand rule, a long
 * design procedure, two skills), a task made here carries none. The files are in the folder, the workspace's line
 * names them, git never sees them, the hand-back pushes none of them.
 * The coding tool is a stand-in too (a script named `claude`), so the run spends nobody's subscription.
 *
 *   node --test test/e2e/brief.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import { repositoryFolder } from '../../src/main/task-repository.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, close, removeFixture } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';
import { signInFixture } from './orkosi-helper.mjs';

const FAKE_TOOL = `#!/bin/sh
# a stand-in coding tool: says which files it was given, does the task of the brief, commits
if [ "$1" = "--version" ]; then echo "9.9.9 (stand-in)"; exit 0; fi
# (asked before a task is taken, ready.js: the options the real one names in its help)
if [ "$1" = "--help" ]; then printf 'Usage: claude [options]\\n\\nOptions:\\n  --mcp-config <c...>  servers\\n  --settings <f>  settings\\n  --strict-mcp-config  strict\\n  -c, --continue  continue\\n  -r, --resume [id]  resume\\n'; exit 0; fi
echo "STAND-IN TOOL started in $(basename "$PWD") on $(git branch --show-current)"
for f in .orkosi/*.md .claude/skills/orkosi-*/SKILL.md; do echo "given $f"; done
grep -q 'Read these before you start' .orkosi/TASK.md && echo "TASK.md names what to read first"
printf '## Opening hours\\n\\nMonday to Friday 8:00 to 18:00\\nSaturday 9:00 to 14:00\\n' > hours.md
git add -A && git -c user.name=Tool -c user.email=tool@example.test commit -q -m "Add the opening hours" && echo "WORK COMMITTED"
`;

const OURS = /(^|\/)\.orkosi\/|\.claude\/skills\/orkosi-/;
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

test(
  'the tool is given the brief of the platform, git never sees it, and a task without one works as before',
  { timeout: 180000 },
  async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-brief-e2e-'));
    const shots = process.env.SHOTS || null;
    if (shots) fs.mkdirSync(shots, { recursive: true });
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'claude'), FAKE_TOOL, { mode: 0o755 });
    const standIn = await startStandIn({ dir });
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
    const shot = async (name, page = shell) => shots && page.screenshot({ path: path.join(shots, `${name}.png`) });

    try {
      await shell.waitForSelector('.signin');
      await signInFixture(shell);
      await shell.waitForSelector('.rail .task-line', { timeout: 20000 });

      // the seeded task: its take answer carries what Orkosi's own builder is told
      await shell.click('.rail [data-nav-id="g-home"]');
      await shell.click('.rail [data-nav-id="tasks"]');
      await shell.click('[data-screen="tasks"] :text("Add opening hours to the home page")');
      await shell.click('button:has-text("Build it on this computer")');
      await shell.waitForSelector('.ws', { timeout: 60000 });
      const folder = path.join(dir, 'workspaces', 'custom', repositoryFolder('harbor-cafe', standIn.bare), 'task-501');
      const read = (file) => fs.readFileSync(path.join(folder, file), 'utf8');
      const task = read('.orkosi/TASK.md');
      assert.match(task, /# Task 501: Add opening hours to the home page/);
      // The public download carries the exact wording of its release tag. The candidate and source runs use this checkout.
      const source = process.env.ORKOSI_RELEASE_DEFAULTS || new URL('../../src/main/ui-defaults.md', import.meta.url);
      const defaults = fs.readFileSync(source, 'utf8').trim();
      assert.ok(defaults.startsWith('## UI defaults'));
      assert.equal(task.split(defaults).length, 2);
      assert.equal(task.split('Design lessons (v1)').length, 2);
      assert.ok(task.indexOf('Design lessons (v1)') < task.indexOf('Read these before you start'));
      assert.ok(task.indexOf(defaults) < task.indexOf('Read these before you start'));
      // the short sections stand in TASK.md itself; the long one and the skills are files it names first
      assert.match(task, /## The product's facts\n\n- Harbor Cafe, a cafe by the harbor/);
      assert.match(task, /## The brand rule\n\nThe colours, the type and the logo/);
      assert.match(task, /## Read these before you start\n[\s\S]*- `\.orkosi\/design-procedure\.md`: The design procedure\./);
      assert.match(
        task,
        /- `\.claude\/skills\/orkosi-finish-in-one-run\/SKILL\.md`: How a task gets to done in a single run instead of a fix-pass loop\./,
      );
      assert.match(
        task,
        /- `\.claude\/skills\/orkosi-launch-checklist\/SKILL\.md`: The launch rules a customer site must pass before it goes live\./,
      );
      assert.ok(task.indexOf('## Read these before you start') < task.indexOf('## What to build'));
      assert.match(read('.orkosi/design-procedure.md'), /^# The design procedure\n\nEvery page, section or component/);
      assert.match(read('.orkosi/design-procedure.md'), /## Step 15/);
      assert.match(
        read('.claude/skills/orkosi-finish-in-one-run/SKILL.md'),
        /^---\nname: orkosi-finish-in-one-run\ndescription: "How a task gets to done/,
      );
      assert.match(
        read('.claude/skills/orkosi-launch-checklist/SKILL.md'),
        /^---\nname: orkosi-launch-checklist\ndescription: "The launch rules[^\n]*"\n---\n\n# Launch checklist\n/,
        'the frontmatter the server sent gives way to the one the tool loads the skill by',
      );
      // git never sees them: not in the status, not in the list of files of the folder
      assert.doesNotMatch(git(folder, 'status', '--porcelain', '--untracked-files=all'), OURS, 'none of them is a change of the folder');
      await shell.waitForSelector('.files .file', { timeout: 15000 });

      // the person sees what their tool was told, in one line; each word opens its file in the app's own file view
      const told = '.told';
      await shell.waitForSelector(told);
      assert.equal(
        await shell.innerText(told),
        "Told to Claude Code: the task, the product's facts, the brand rule, the design procedure, 2 skills.",
      );
      await shot('01-told');
      await shell.click(`${told} >> text=the design procedure`);
      await shell.waitForSelector('.file-pane .cm-content');
      assert.match(await shell.textContent('.file-pane .cm-content'), /The design procedure/);
      await shot('02-design-procedure-opened');
      await shell.click('.file-pane [aria-label="Close the file"]');
      await shell.click(`${told} >> text=the brand rule`);
      await shell.waitForSelector('.file-pane .cm-content');
      assert.match(await shell.textContent('.file-pane .cm-content'), /Task 501/, 'a short section is read in TASK.md itself');
      await shell.click('.file-pane [aria-label="Close the file"]');
      await shell.click(`${told} >> text=2 skills`);
      await shell.waitForSelector('.file-pane .cm-content');
      assert.match(await shell.textContent('.file-pane .cm-content'), /orkosi-finish-in-one-run/);
      await shell.click('.file-pane [aria-label="Close the file"]');

      // the tool saw the files and did the work
      await shell.waitForFunction(() => window.orkosiScreens().some((text) => text.includes('WORK COMMITTED')), null, { timeout: 30000 });
      const screen = await shell.evaluate(() => window.orkosiScreens().join('\n'));
      for (const file of [
        '.orkosi/TASK.md',
        '.orkosi/design-procedure.md',
        '.claude/skills/orkosi-finish-in-one-run/SKILL.md',
        '.claude/skills/orkosi-launch-checklist/SKILL.md',
      ]) {
        assert.ok(screen.includes(`given ${file}`), `the tool was given ${file}`);
      }
      assert.match(screen, /TASK\.md names what to read first/);
      assert.deepEqual(await shell.$$eval('.files .file-path', (els) => els.map((el) => el.textContent)), ['hours.md']);

      // handed back: the pushed branch holds the work and none of what the app wrote
      await shell.click('.ws .ws-actions >> text=Hand back');
      await shell.fill('.dialog textarea', 'Added the opening hours section.');
      await shell.click('.dialog >> text=Hand back');
      await shell.waitForSelector('.ws .chip-ok', { timeout: 30000 });
      const pushed = git(standIn.bare, 'ls-tree', '-r', '--name-only', 'refs/heads/own/task-501').split('\n');
      assert.ok(pushed.includes('hours.md'));
      assert.deepEqual(
        pushed.filter((file) => OURS.test(file)),
        [],
        'nothing of the brief was pushed',
      );
      assert.equal(git(standIn.bare, 'log', '--format=%s', '-1', 'refs/heads/own/task-501'), 'Add the opening hours');
      assert.equal(standIn.tasks.find((t) => t.id === '501').status, 'review');
      assert.ok(fs.existsSync(path.join(folder, '.orkosi', 'design-procedure.md')), 'the files stay in the folder');
      await shot('03-handed-back');

      // a task written here and built here: the stand-in answers it without a brief, as a server without one would
      await shell.click('.rail .nav-actions >> text=New task');
      await shell.fill('[aria-label="New task"] [aria-label="Title of the task"]', 'A gallery of the terrace');
      await shell.check('[aria-label="New task"] input[type=radio][value=here]');
      await shell.click('[aria-label="New task"] button:has-text("Create and build here")');
      await shell.waitForSelector('[aria-label="New task"]', { state: 'detached' });
      await shell.waitForSelector('.rail .ws-row.is-active:has-text("A gallery of the terrace")', { timeout: 60000 });
      const mine = standIn.tasks.find((t) => t.title === 'A gallery of the terrace');
      const plain = path.join(dir, 'workspaces', 'custom', repositoryFolder('harbor-cafe', standIn.bare), `task-${mine.id}`);
      await shell.waitForSelector(told);
      assert.equal(await shell.innerText(told), 'Told to Claude Code: the task.');
      assert.deepEqual(fs.readdirSync(path.join(plain, '.orkosi')).sort(), ['TASK.md', 'brief.json']);
      assert.equal(fs.existsSync(path.join(plain, '.claude')), false);
      assert.ok(!fs.readFileSync(path.join(plain, '.orkosi', 'TASK.md'), 'utf8').includes('Read these before you start'));
      assert.ok(fs.readFileSync(path.join(plain, '.orkosi', 'TASK.md'), 'utf8').includes(defaults));
      await shot('04-told-only-the-task');
      await shell.waitForFunction(() => window.orkosiScreens().some((text) => text.includes('WORK COMMITTED')), null, { timeout: 30000 });
      assert.doesNotMatch(git(plain, 'status', '--porcelain', '--untracked-files=all'), OURS);
      assert.deepEqual(errors, []);
    } catch (err) {
      await shot('failed').catch(() => {});
      throw err;
    } finally {
      await close(app);
      await standIn.close();
      removeFixture(dir);
    }
  },
);
