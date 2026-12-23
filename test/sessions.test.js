'use strict';

/**
 * sessions.test.js — the earlier conversations of a folder, read from the tools' own files without Electron: which
 * files belong to the folder, what each is called, and how one of them is continued by its tool.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { listSessions, claudeFolder, SESSION_ID } = require('../src/main/sessions');
const { launchOf } = require('../src/main/agents');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-sessions-')));
let n = 0;
const line = (record) => `${JSON.stringify({ uuid: `u-${(n += 1)}`, timestamp: '2026-12-22T10:00:00.000Z', ...record })}\n`;
const person = (content, more = {}) => line({ type: 'user', message: { role: 'user', content }, ...more });
const tool = (text) => line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text }] } });
const aged = (file, minutesAgo) => {
  const at = new Date(Date.now() - minutesAgo * 60000);
  fs.utimesSync(file, at, at);
};
const ID = (n) => `0f2a9c1e-5b7d-4e3a-9f10-aa11bb22cc${String(n).padStart(2, '0')}`;

test('Claude Code’s earlier conversations of a folder: named, newest first, and only that folder’s', () => {
  const home = tmp();
  const site = path.join(tmp(), 'my.site');
  const other = path.join(tmp(), 'other');
  fs.mkdirSync(site);
  fs.mkdirSync(other);
  // the folder's path with every other character made a dash, as Claude Code names it
  assert.equal(claudeFolder('/Users/ana/.work/my site'), '-Users-ana--work-my-site');
  const dir = path.join(home, 'projects', claudeFolder(site));
  const elsewhere = path.join(home, 'projects', claudeFolder(other));
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(elsewhere, { recursive: true });
  const write = (folder, id, text, minutesAgo) => {
    const file = path.join(folder, `${id}.jsonl`);
    fs.writeFileSync(file, text);
    aged(file, minutesAgo);
    return file;
  };

  write(dir, ID(1), person('Add the opening hours') + tool('Done.') + line({ type: 'ai-title', aiTitle: 'Opening hours' }), 60);
  write(dir, ID(2), person('<system-reminder>\nnotes\n</system-reminder>\nMake   the footer\nblue') + tool('It is blue.'), 5);
  // a session in which nobody said anything (opened and closed), a note of the tool to itself, a file of another kind
  write(dir, ID(3), line({ type: 'system', subtype: 'init' }), 1);
  write(dir, ID(4), person('a note to itself', { isMeta: true }), 1);
  write(dir, 'notes', person('not a conversation of the tool'), 1);
  fs.writeFileSync(path.join(dir, `${ID(5)}.txt`), person('not a conversation file'));
  write(elsewhere, ID(6), person('Another folder'), 1);

  const env = { ORKOSI_DESKTOP_CLAUDE_HOME: home };
  const list = listSessions({ cwd: site, agents: ['claude'], env });
  assert.deepEqual(
    list.map((s) => [s.agent, s.id, s.title, s.first]),
    [
      ['claude', ID(2), null, 'Make the footer blue'],
      ['claude', ID(1), 'Opening hours', 'Add the opening hours'],
    ],
  );
  assert.ok(list[0].at > list[1].at);
  assert.equal(list[0].file, path.join(dir, `${ID(2)}.jsonl`));
  assert.deepEqual(listSessions({ cwd: site, agents: ['claude'], env, limit: 1 }).length, 1);
  // Claude Code's own variable names its home; the folder is found through a link to it as well
  assert.equal(listSessions({ cwd: site, agents: ['claude'], env: { CLAUDE_CONFIG_DIR: home } }).length, 2);
  const link = path.join(tmp(), 'link');
  fs.symlinkSync(site, link);
  assert.equal(listSessions({ cwd: link, agents: ['claude'], env }).length, 2);
  // a session that is running names its file: that folder is looked in, wherever the tool keeps it
  const away = path.join(tmp(), 'kept-elsewhere');
  fs.mkdirSync(away);
  const running = write(away, ID(7), person('Still at work'), 0);
  assert.deepEqual(
    listSessions({ cwd: site, agents: ['claude'], env, known: [running, null] }).map((s) => s.id),
    [ID(7), ID(2), ID(1)],
  );
  // nothing there: an empty list, never an error
  assert.deepEqual(listSessions({ cwd: other, agents: ['claude'], env: { ORKOSI_DESKTOP_CLAUDE_HOME: path.join(home, 'none') } }), []);
});

test('a long conversation is named from its beginning and its end, without reading the middle', () => {
  const home = tmp();
  const site = tmp();
  const dir = path.join(home, 'projects', claudeFolder(site));
  fs.mkdirSync(dir, { recursive: true });
  const filler = tool('x'.repeat(2000));
  let text = person('Build the whole site') + line({ type: 'ai-title', aiTitle: 'First name' });
  while (text.length < 700 * 1024) text += filler;
  text += line({ type: 'ai-title', aiTitle: 'The site, built' }) + tool('Done.');
  fs.writeFileSync(path.join(dir, `${ID(1)}.jsonl`), text);
  const [one] = listSessions({ cwd: site, agents: ['claude'], env: { ORKOSI_DESKTOP_CLAUDE_HOME: home } });
  assert.equal(one.first, 'Build the whole site');
  assert.equal(one.title, 'The site, built');
});

test('Codex’s earlier conversations are the session files that name the folder', () => {
  const home = tmp();
  const site = tmp();
  const other = tmp();
  const now = Date.parse('2026-12-22T12:00:00.000Z');
  const write = (name, id, cwd, daysAgo, said) => {
    const d = new Date(now - daysAgo * 86400000);
    const dir = path.join(
      home,
      'sessions',
      String(d.getUTCFullYear()),
      String(d.getUTCMonth() + 1).padStart(2, '0'),
      String(d.getUTCDate()).padStart(2, '0'),
    );
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, name);
    const rec = (type, payload) => `${JSON.stringify({ timestamp: d.toISOString(), type, payload })}\n`;
    fs.writeFileSync(
      file,
      rec('session_meta', { id, cwd }) +
        rec('response_item', {
          type: 'message',
          role: 'user',
          content: [{ type: 'input_text', text: '<environment_context>\n<cwd>x</cwd>\n</environment_context>' }],
        }) +
        (said ? rec('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: said }] }) : '') +
        rec('response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Done.' }] }),
    );
    fs.utimesSync(file, d, d);
    return file;
  };
  write('rollout-a.jsonl', ID(11), site, 0, 'Add a footer');
  write('rollout-b.jsonl', ID(12), site, 3, 'Add the opening hours');
  write('rollout-c.jsonl', ID(13), other, 0, 'Another folder');
  write('rollout-d.jsonl', ID(14), site, 1, null); // opened, nothing said
  write('rollout-e.jsonl', ID(15), site, 45, 'Too long ago to look for');
  write('other-f.jsonl', ID(16), site, 0, 'Not a session file');

  const list = listSessions({ cwd: site, agents: ['codex'], env: { ORKOSI_DESKTOP_CODEX_HOME: home }, now });
  assert.deepEqual(
    list.map((s) => [s.agent, s.id, s.first]),
    [
      ['codex', ID(11), 'Add a footer'],
      ['codex', ID(12), 'Add the opening hours'],
    ],
  );
  // both tools together, newest first
  const claude = tmp();
  const dir = path.join(claude, 'projects', claudeFolder(site));
  fs.mkdirSync(dir, { recursive: true });
  const mine = path.join(dir, `${ID(1)}.jsonl`);
  fs.writeFileSync(mine, person('Make the footer blue'));
  const between = new Date(now - 86400000);
  fs.utimesSync(mine, between, between);
  assert.deepEqual(
    listSessions({ cwd: site, env: { ORKOSI_DESKTOP_CODEX_HOME: home, ORKOSI_DESKTOP_CLAUDE_HOME: claude }, now }).map((s) => s.id),
    [ID(11), ID(1), ID(12)],
  );
});

test('a chosen conversation is continued by the tool’s own resume, by its name', () => {
  assert.ok(SESSION_ID.test(ID(1)));
  for (const bad of ['short', '../../etc/passwd', '-rf-aaaaaaaa', 'has space in it', `${ID(1)};rm`])
    assert.equal(SESSION_ID.test(bad), false);

  const claude = launchOf('claude', { file: '/bin/claude', resume: true, sessionId: ID(1), chosen: ID(1) });
  assert.deepEqual(claude.args, ['--resume', ID(1)]);
  const codex = launchOf('codex', { file: '/bin/codex', resume: true, chosen: ID(11) });
  assert.deepEqual(codex.args, ['resume', ID(11)]);
  // with none chosen each still continues the last one of the folder
  assert.deepEqual(launchOf('codex', { file: '/bin/codex', resume: true }).args, ['resume', '--last']);
  assert.deepEqual(launchOf('claude', { file: '/bin/claude', resume: true }).args, ['--continue']);
});
