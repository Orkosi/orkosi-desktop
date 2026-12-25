/**
 * chats-fork.e2e.mjs — the chats of the left list and the conversations of a folder, in the real app: a chat is
 * pinned (its menu, the Build menu's action) and the pinned stay at the top in the person's order; a chat and an
 * earlier conversation are given a name in place (double click, F2, the menu; Enter keeps, Escape gives up, an
 * empty name brings the automatic one back) and the search finds them by it; a conversation is continued in a new
 * chat from where it is, in the same folder and in a branch and folder of its own, the first left as it was; and
 * all of it is still there after the app is closed and opened again.
 * The coding tool is a stand-in (direct-tool.mjs) that speaks the lines Claude Code speaks, including its own
 * `--resume <id> --fork-session`, so the run spends nobody's subscription.
 *
 *   node --test test/e2e/chats-fork.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, close, hostGone } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';
import { writeDirectTool, directNotes } from './direct-tool.mjs';

const OLD = '0f2a9c1e-5b7d-4e3a-9f10-aa11bb22cc33';
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const record = (n, role, content, at) => `${JSON.stringify({ type: role, uuid: `u-${n}`, timestamp: at, message: { role, content } })}\n`;
const repoOf = (dir, name) => {
  const repo = path.join(dir, name);
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'README.md'), `# ${name}\n`);
  git(repo, 'add', '-A');
  git(repo, '-c', 'user.name=Me', '-c', 'user.email=me@example.test', 'commit', '-q', '-m', 'first version');
  return repo;
};

test('chats are pinned, named and continued in a new chat, and keep it all over a restart', { timeout: 300000 }, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const bin = path.join(dir, 'bin');
  writeDirectTool(bin);
  const site = repoOf(dir, 'my-site');
  const shop = repoOf(dir, 'my-shop');
  // an earlier conversation the tool left in the site's folder two hours ago
  const home = path.join(dir, 'claude-home');
  const projects = path.join(home, 'projects', site.replace(/[^a-zA-Z0-9]/g, '-'));
  fs.mkdirSync(projects, { recursive: true });
  const before = new Date(Date.now() - 2 * 3600 * 1000);
  const old = path.join(projects, `${OLD}.jsonl`);
  fs.writeFileSync(
    old,
    record(1, 'user', 'Add the opening hours', before.toISOString()) +
      record(2, 'assistant', [{ type: 'text', text: 'They are on the **contact page** now.' }], before.toISOString()) +
      `${JSON.stringify({ type: 'ai-title', aiTitle: 'Opening hours' })}\n`,
  );
  fs.utimesSync(old, before, before);

  const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
  const userData = path.join(dir, 'profile');
  const env = {
    ORKOSI_DESKTOP_ORIGIN: standIn.origin,
    ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
    ORKOSI_DESKTOP_CLAUDE_HOME: home,
    ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
  };
  const kept = () => JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).chatMarks;
  const chat = '.chat.is-direct:not([hidden])';
  const row = (name) => `.rail .chat-row:has(.task-title:text-is("${name}"))`;
  const errors = [];

  let run = await launch({ userData, env, opens: 'chat' });
  const shot = async (name) => shots && run.shell.screenshot({ path: path.join(shots, `${name}.png`) });
  const pick = (repo) =>
    run.app.evaluate(({ dialog }, picked) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
    }, repo);
  const menu = (label) =>
    run.app.evaluate(({ Menu }, wanted) => {
      const build = Menu.getApplicationMenu().items.find((item) => item.label === 'Build');
      const item = build.submenu.items.find((i) => i.label === wanted);
      item.click();
      return item.accelerator || null;
    }, label);
  const titles = (where) => run.shell.$$eval(`${where} .task-title`, (els) => els.map((el) => el.textContent.trim()));
  const pinnedTitles = () => titles('[data-group="pinned"]');
  const write = async (text) => {
    await run.shell.fill(`${chat} .chat-input`, text);
    await run.shell.press(`${chat} .chat-input`, 'Enter');
  };

  try {
    let { app, shell } = run;
    shell.on('pageerror', (e) => errors.push(e.message));
    await shell.click('button[aria-label="Build"]');
    await pick(site);
    await shell.click('text=Open a folder without connecting');
    await shell.waitForSelector('.ws');
    await pick(shop);
    await shell.click('.rail button[aria-label="Open a folder"]');
    await shell.waitForFunction(() => document.querySelector('.ws .bar-title')?.textContent === 'my-shop');
    assert.equal((await shell.$$('[data-group="pinned"]')).length, 0, 'nothing pinned yet: no group');

    // ── pin: from the row's menu, then the Build menu's action on the chat in front; the order is the person's ──
    await shell.hover(row('my-shop'));
    await shell.click(`${row('my-shop')} .row-more`);
    await shell.waitForSelector('.row-menu');
    await shot('p0-row-menu');
    await shell.click('.row-menu button:has-text("Pin to the top")');
    await shell.waitForSelector('[data-group="pinned"]');
    assert.deepEqual(await pinnedTitles(), ['my-shop']);
    assert.equal((await shell.$$(`${row('my-shop')} .ws-pin`)).length, 1, 'the pin mark');
    assert.equal((await shell.$$('.rail .task-title:text-is("my-shop")')).length, 1, 'pinned: no second row elsewhere');
    await shot('p1-pinned-one');
    await shell.click(`${row('my-site')} .ws-row`);
    assert.equal(await menu('Pin or unpin this chat'), 'CmdOrCtrl+Alt+P');
    await shell.waitForFunction(() => document.querySelectorAll('[data-group="pinned"] .task-title').length === 2);
    assert.deepEqual(await pinnedTitles(), ['my-shop', 'my-site'], 'the newest pin last');
    await shell.hover(row('my-site'));
    await shell.click(`${row('my-site')} .row-more`);
    await shell.click('.row-menu button:has-text("Move up")');
    await shell.waitForFunction(() => document.querySelector('[data-group="pinned"] .task-title')?.textContent === 'my-site');
    assert.deepEqual(await pinnedTitles(), ['my-site', 'my-shop']);
    assert.deepEqual(kept().pins, ['wfolder:' + site, 'wfolder:' + shop], 'kept in the settings, in that order');
    await shot('p2-pinned-two-ordered');
    await shell.hover(row('my-shop'));
    await shell.click(`${row('my-shop')} .row-more`);
    await shell.click('.row-menu button:has-text("Unpin")');
    await shell.waitForFunction(() => document.querySelectorAll('[data-group="pinned"] .task-title').length === 1);
    assert.deepEqual(await pinnedTitles(), ['my-site']);

    // ── rename in place: a double click, Enter keeps; F2 (the Build menu's action), Escape gives up; empty: back ──
    await shell.dblclick(`${row('my-site')} .ws-row`);
    await shell.waitForSelector(`${row('my-site')} .row-name-edit`);
    await shot('r0-renaming');
    await shell.fill(`${row('my-site')} .row-name-edit`, 'Site work');
    await shell.press(`${row('my-site')} .row-name-edit`, 'Enter');
    await shell.waitForSelector(row('Site work'));
    assert.deepEqual(await pinnedTitles(), ['Site work'], 'the pin followed the renamed chat');
    assert.match(
      await shell.getAttribute(`${row('Site work')} .ws-row`, 'title'),
      /^Site work · my-site/,
      'the folder is still named on hover',
    );
    assert.equal(kept().names['wfolder:' + site], 'Site work');
    await shot('r1-renamed');
    assert.equal(await menu('Rename this chat'), 'F2');
    await shell.waitForSelector(`${row('Site work')} .row-name-edit`);
    assert.equal(await shell.inputValue(`${row('Site work')} .row-name-edit`), 'Site work');
    await shell.fill(`${row('Site work')} .row-name-edit`, 'Thrown away');
    await shell.press(`${row('Site work')} .row-name-edit`, 'Escape');
    await shell.waitForSelector('.row-name-edit', { state: 'detached' });
    assert.equal(kept().names['wfolder:' + site], 'Site work', 'Escape gave up');
    // a long name is cut, with the whole of it on hover
    const long = 'Café do Zé — the long opening hours work for the shop in December, every page of it';
    await shell.dblclick(`${row('Site work')} .ws-row`);
    await shell.fill('.row-name-edit', long);
    await shell.press('.row-name-edit', 'Enter');
    await shell.waitForSelector(row(long));
    const cut = await shell.$eval(
      `${row(long)} .task-title`,
      (el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis',
    );
    assert.equal(cut, true, 'cut with an ellipsis');
    assert.ok((await shell.getAttribute(`${row(long)} .ws-row`, 'title')).startsWith(long));
    await shot('r2-long-name');
    await shell.dblclick(`${row(long)} .ws-row`);
    await shell.fill('.row-name-edit', '');
    await shell.press('.row-name-edit', 'Enter');
    await shell.waitForSelector(row('my-site'));
    assert.equal(kept().names['wfolder:' + site], undefined, 'an empty name: the automatic one again');
    await shell.dblclick(`${row('my-site')} .ws-row`);
    await shell.fill('.row-name-edit', 'Site work');
    await shell.press('.row-name-edit', 'Enter');
    await shell.waitForSelector(row('Site work'));
    // the search finds the chat by its given name
    await shell.click('.rail button[aria-label="Find in earlier conversations"]');
    await shell.fill('[aria-label="Words that were said"]', 'site work');
    await shell.waitForSelector('.find:has-text("Named:")');
    assert.equal(await shell.textContent('.find .find-title'), 'Site work');
    await shot('r3-found-by-name');
    await shell.click('.find:has-text("Named:")');
    await shell.waitForSelector('[role=dialog]', { state: 'detached' });
    await shell.waitForFunction(() => document.querySelector('.ws .bar-title')?.textContent === 'my-site');

    // ── an earlier conversation named in the list of the folder, and found by that name ───────────────────────
    await shell.click('button[aria-label="Earlier conversations"]');
    await shell.waitForSelector('.session');
    assert.equal(await shell.textContent('.session .session-title'), 'Opening hours');
    await shell.click('[role=dialog] button:has-text("Rename")');
    await shell.waitForSelector('.sessions-list .row-name-edit');
    await shell.fill('.sessions-list .row-name-edit', 'Hours of the shop');
    await shell.press('.sessions-list .row-name-edit', 'Enter');
    await shell.waitForSelector('.session-title:text-is("Hours of the shop")');
    assert.equal(kept().names[`s:claude:${OLD}`], 'Hours of the shop');
    assert.equal(fs.readFileSync(old, 'utf8').includes('Hours of the shop'), false, 'never written into the tool’s own file');
    await shot('r4-conversation-renamed');
    // a second F2 then Escape leaves it as it is
    await shell.focus('.session');
    await shell.press('.session', 'F2');
    await shell.waitForSelector('.sessions-list .row-name-edit');
    await shell.press('.sessions-list .row-name-edit', 'Escape');
    await shell.waitForSelector('.session-title:text-is("Hours of the shop")');
    await shell.click('[role=dialog] button:has-text("Close")');
    await shell.waitForSelector('[role=dialog]', { state: 'detached' });
    await shell.click('.rail button[aria-label="Find in earlier conversations"]');
    await shell.fill('[aria-label="Words that were said"]', 'hours of the');
    await shell.waitForSelector('.find:has-text("Named:")');
    assert.equal(await shell.textContent('.find:has-text("Named:") .find-title'), 'Hours of the shop');
    await shell.click('.find:has-text("Named:")');
    await shell.waitForSelector('.session.is-on .session-title:text-is("Hours of the shop")', { timeout: 20000 });
    await shell.click('[role=dialog] button:has-text("Close")');
    await shell.waitForSelector('[role=dialog]', { state: 'detached' });

    // ── a conversation continued in a new chat, in the same folder: the first stays as it was ─────────────────
    await shell.click('button:has-text("Start Claude Code")');
    await shell.waitForSelector(`${chat} .chat-hello`);
    assert.equal((await shell.$$(`${chat} .chat-fork`)).length, 0, 'nothing to carry yet: not offered');
    await write('Add the opening hours');
    await shell.waitForSelector(`${chat} .chat-msg.is-assistant:not(.is-live):has-text("You said: Add the opening hours")`, {
      timeout: 20000,
    });
    await shell.waitForSelector(`${chat} .chat-fork`);
    const first = directNotes(bin).starts.at(-1);
    await shell.click(`${chat} .chat-fork`);
    await shell.waitForSelector('[role=dialog][aria-label="Continue in a new chat from here"] .fork-choice');
    const choices = await shell.$$eval('.fork-choice', (els) =>
      els.map((el) => [el.querySelector('strong').textContent, el.querySelector('input').checked]),
    );
    assert.deepEqual(choices, [
      ['In a branch and folder of its own', true],
      ['In this folder', false],
    ]);
    assert.match(await shell.inputValue('#fork-branch-name'), /^fork\/add-the-opening-hours-\d{4}-\d{4}$/);
    await shot('f1-fork-dialog');
    await shell.click('.fork-choice:has-text("In this folder")');
    await shell.click('[role=dialog] button:has-text("Start the new chat")');
    await shell.waitForSelector('[role=dialog]', { state: 'detached' });
    await shell.waitForSelector('.tab-main[aria-selected="true"] .tab-words:has-text("Add the opening hours · fork")', { timeout: 20000 });
    assert.equal((await shell.$$('.tab')).length, 2);
    await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("You said: Add the opening hours")`);
    await write('And the footer');
    await shell.waitForSelector(`${chat} .chat-msg.is-assistant:not(.is-live):has-text("You said: And the footer")`, { timeout: 20000 });
    const fork = directNotes(bin).starts.at(-1);
    assert.equal(fork.forked, true);
    assert.equal(fork.forkedFrom, first.session);
    assert.ok(fork.args.includes('--fork-session') && fork.args.includes('--resume'));
    assert.equal(fork.cwd, site);
    const files = (folder) => fs.readdirSync(folder).filter((f) => f.endsWith('.jsonl'));
    const firstFile = path.join(projects, `${first.session}.jsonl`);
    const forkFile = path.join(projects, `${fork.session}.jsonl`);
    assert.ok(fs.existsSync(forkFile) && files(projects).length === 3, 'the fork has a record of its own');
    assert.equal(fs.readFileSync(firstFile, 'utf8').includes('And the footer'), false, 'the first conversation is as it was');
    assert.ok(fs.readFileSync(forkFile, 'utf8').includes('And the footer'), 'the fork went on');
    assert.ok(fs.readFileSync(forkFile, 'utf8').includes('Add the opening hours'), 'and carries the conversation so far');
    await shot('f2-forked-chat');
    // the list of the folder's conversations says where the fork came from
    await shell.click('button[aria-label="Earlier conversations"]');
    await shell.waitForSelector(`.session:has-text("from Add the opening hours")`);
    const rows = await shell.$$eval('.session', (els) =>
      els.map((el) => [...el.querySelectorAll('span')].map((s) => s.textContent.trim())),
    );
    const forkRow = rows.find(([, meta]) => /from Add the opening hours/.test(meta));
    assert.equal(forkRow[0], 'Add the opening hours · fork');
    assert.match(forkRow[1], /^Claude Code · just now · open now · from Add the opening hours$/);
    assert.equal(kept().forks[`s:claude:${fork.session}`].from, `s:claude:${first.session}`);
    await shot('f3-earlier-shows-fork');

    // ── and in a branch and folder of its own, from the list of conversations ───────────────────────────────
    await shell.click('.session:has-text("Hours of the shop")');
    await shell.waitForSelector('.session.is-on:has-text("Hours of the shop")');
    await shell.click('[role=dialog] button:has-text("Continue in a new chat from here")');
    await shell.waitForSelector('[role=dialog][aria-label="Continue in a new chat from here"] #fork-branch-name');
    assert.match(await shell.inputValue('#fork-branch-name'), /^fork\/hours-of-the-shop-/);
    await shell.fill('#fork-branch-name', 'fork/side');
    await shell.click('[role=dialog] button:has-text("Start the new chat")');
    await shell.waitForSelector('[role=dialog]', { state: 'detached' });
    await shell.waitForFunction(() => document.querySelector('.ws .bar-title')?.textContent === 'my-site · fork/side', null, {
      timeout: 30000,
    });
    await shell.waitForSelector('.tab-main[aria-selected="true"] .tab-words:has-text("Hours of the shop · fork")', { timeout: 20000 });
    await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("They are on the contact page now.")`);
    const sideDir = path.join(dir, 'workspaces', 'local', 'my-site', 'fork-side');
    assert.equal(git(sideDir, 'branch', '--show-current'), 'fork/side');
    assert.ok((await titles('.rail')).includes('my-site · fork/side'), 'the new folder is in the list');
    await write('Also the footer');
    await shell.waitForSelector(`${chat} .chat-msg.is-assistant:not(.is-live):has-text("You said: Also the footer")`, { timeout: 20000 });
    const side = directNotes(bin).starts.at(-1);
    assert.equal(side.forked, true);
    assert.equal(side.forkedFrom, OLD);
    assert.equal(side.cwd, sideDir);
    assert.equal(fs.readFileSync(old, 'utf8').includes('Also the footer'), false, 'the earlier conversation is as it was');
    await shot('f4-own-branch');
    // a tool without a fork of its own is not offered one
    const tools = await shell.evaluate(async () => (await window.desktop.invoke('tools:detect')).value.agents);
    assert.equal(tools.find((a) => a.id === 'claude').canFork, true);
    assert.equal(tools.find((a) => a.id === 'codex').canFork, false);
    assert.deepEqual(errors, []);

    // ── closed and opened again: the pins, the names and the forks are still there ────────────────────────────
    await close(app);
    await hostGone(userData);
    run = await launch({ userData, env, opens: 'chat' });
    ({ app, shell } = run);
    shell.on('pageerror', (e) => errors.push(e.message));
    await shell.waitForSelector('[data-group="pinned"]');
    assert.deepEqual(await pinnedTitles(), ['Site work']);
    assert.equal((await shell.$$(`${row('Site work')} .ws-pin`)).length, 1);
    await shell.click(`${row('Site work')} .ws-row`);
    await shell.waitForFunction(() => document.querySelector('.ws .bar-title')?.textContent === 'my-site');
    await shell.waitForSelector('.tab .tab-words:has-text("Add the opening hours · fork")', { timeout: 20000 });
    await shell.click('button[aria-label="Earlier conversations"]');
    await shell.waitForSelector('.session-title:text-is("Hours of the shop")');
    await shell.waitForSelector('.session:has-text("from Add the opening hours")');
    await shot('g1-after-restart');
    await shell.click('[role=dialog] button:has-text("Close")');
    assert.deepEqual(errors, []);
  } catch (err) {
    if (shots) {
      await shot('chats-fork-failed').catch(() => {});
      const seen = await run.shell.evaluate(() => document.body.innerText).catch(() => 'no page');
      fs.writeFileSync(path.join(shots, 'chats-fork-failed.txt'), `${seen}\n----\n${errors.join('\n')}`);
    }
    throw err;
  } finally {
    await close(run.app);
    await standIn.close();
    await hostGone(userData);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
