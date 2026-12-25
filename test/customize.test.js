'use strict';

/**
 * customize.test.js — the person's own setup of their coding tool, read from the tool's files for a folder: the
 * rules (also when they are not there), the commands and skills, the hooks (Orkosi's apart), the servers (keys
 * never shown), the permissions; for Codex and for a tool that only reads AGENTS.md.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readCustomize, aboutCommand, commandsIn } = require('../src/main/customize');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-customize-')));
const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const SECRET = 'sk-abcdefghijklmnopqrstuvwxyz0123456789';

function place() {
  const dir = tmp();
  const site = path.join(dir, 'site');
  const home = path.join(dir, 'home');
  const claude = path.join(home, '.claude');
  const codex = path.join(home, '.codex');
  fs.mkdirSync(site, { recursive: true });
  const env = { ORKOSI_DESKTOP_CLAUDE_HOME: claude, ORKOSI_DESKTOP_CODEX_HOME: codex };
  return { dir, site, home, claude, codex, env };
}

test('a folder and an account with nothing: the two rule files are said as not there, the rest is left out', () => {
  const { dir, site, home, env } = place();
  const setup = readCustomize({ cwd: site, tool: 'claude', env, home });
  assert.deepEqual(setup.tool, { id: 'claude', name: 'Claude Code' });
  assert.deepEqual(
    setup.rules.map((r) => [r.from, r.name, r.exists]),
    [
      ['project', 'CLAUDE.md', false],
      ['yours', 'CLAUDE.md', false],
    ],
  );
  assert.deepEqual([setup.commands, setup.skills, setup.hooks, setup.servers, setup.permissions, setup.files], [[], [], [], [], [], []]);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Claude Code: rules, commands, skills, hooks, servers and permissions, each from where it is, keys hidden', () => {
  const { dir, site, home, claude, env } = place();
  write(path.join(site, 'CLAUDE.md'), '# Site\n\nRun the tests.\n\nNever push.\n');
  write(path.join(site, 'CLAUDE.local.md'), 'local\n');
  write(path.join(site, '.claude', 'rules', 'style.md'), '- two spaces\n');
  write(path.join(claude, 'CLAUDE.md'), 'Mine: café ✓\n');
  write(path.join(site, '.claude', 'commands', 'deploy.md'), '---\ndescription: Ships the site to production\n---\nDo it.\n');
  write(path.join(site, '.claude', 'commands', 'git', 'commit.md'), 'Write a commit message for what changed.\n');
  write(path.join(claude, 'commands', 'review.md'), '---\ndescription: "Reads a change"\n---\n');
  write(path.join(claude, 'commands', 'not-a-command.txt'), 'x');
  write(path.join(site, '.claude', 'skills', 'pdf', 'SKILL.md'), '---\nname: pdf-report\ndescription: Builds the PDF\n---\n');
  write(path.join(claude, 'skills', 'review', 'SKILL.md'), '---\nname: review\n---\n');
  write(
    path.join(site, '.claude', 'settings.json'),
    JSON.stringify({
      hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: `npm run lint --token=${SECRET}` }] }] },
      permissions: { allow: ['Bash(npm run *)'], defaultMode: 'acceptEdits' },
    }),
  );
  write(path.join(site, '.claude', 'settings.local.json'), JSON.stringify({ permissions: { deny: ['Bash(rm -rf *)'] } }));
  write(
    path.join(claude, 'settings.json'),
    JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }] }, env: { ANTHROPIC_API_KEY: SECRET } }),
  );
  write(
    path.join(site, '.mcp.json'),
    JSON.stringify({ mcpServers: { docs: { command: 'npx', args: ['-y', 'docs', SECRET], env: { KEY: SECRET } } } }),
  );
  write(
    path.join(home, '.claude.json'),
    JSON.stringify({
      oauthAccount: { emailAddress: 'never@shown.test' },
      mcpServers: { everywhere: { url: `https://mcp.example.com/sse?key=${SECRET}`, headers: { Authorization: `Bearer ${SECRET}` } } },
      projects: { [site]: { mcpServers: { here: { command: '/opt/local-server' } } } },
    }),
  );
  write(path.join(claude, '.credentials.json'), JSON.stringify({ claudeAiOauth: { accessToken: SECRET } }));
  const orkosiHooks = path.join(dir, 'app', 'hooks', 'claude-hooks.json');
  write(orkosiHooks, JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'sh "/app/hooks/agent-hook.sh"' }] }] } }));

  const setup = readCustomize({
    cwd: site,
    tool: 'claude',
    env,
    home,
    orkosi: { hooksFile: orkosiHooks, server: { name: 'orkosi', how: 'at dev.orkosi.com' }, codexNotify: true },
  });
  assert.deepEqual(
    setup.rules.map((r) => [r.from, r.folder ? `rules/${r.name}` : r.name, r.exists, r.lines]),
    [
      ['project', 'CLAUDE.md', true, 3],
      ['project', 'CLAUDE.local.md', true, 1],
      ['project', 'rules/style.md', true, 1],
      ['yours', 'CLAUDE.md', true, 1],
    ],
  );
  assert.equal(setup.rules[0].file, path.join(site, 'CLAUDE.md'));
  assert.deepEqual(
    setup.commands.map((c) => [c.from, c.name, c.about]),
    [
      ['project', 'deploy', 'Ships the site to production'],
      ['project', 'git:commit', 'Write a commit message for what changed.'],
      ['yours', 'review', 'Reads a change'],
    ],
  );
  assert.equal(setup.commands[1].file, path.join(site, '.claude', 'commands', 'git', 'commit.md'));
  assert.deepEqual(
    setup.skills.map((s) => [s.from, s.name, s.about, s.file]),
    [
      ['project', 'pdf-report', 'Builds the PDF', path.join(site, '.claude', 'skills', 'pdf', 'SKILL.md')],
      ['yours', 'review', '', path.join(claude, 'skills', 'review', 'SKILL.md')],
    ],
  );
  assert.deepEqual(
    setup.hooks.map((h) => [h.from, h.event, h.matcher, h.command, h.orkosi, h.file && path.basename(h.file)]),
    [
      ['project', 'PreToolUse', 'Bash', 'npm run lint --token=••••', false, 'settings.json'],
      ['yours', 'Stop', null, 'say done', false, 'settings.json'],
      ['orkosi', 'Stop', null, 'Tells this app what the tool is doing', true, null],
    ],
  );
  assert.deepEqual(
    setup.servers.map((s) => [s.from, s.name, s.how, s.set, s.orkosi]),
    [
      ['project', 'docs', 'the program npx', 1, false],
      ['yours, for this folder', 'here', 'the program local-server', 0, false],
      ['yours', 'everywhere', 'at mcp.example.com', 1, false],
      ['orkosi', 'orkosi', 'at dev.orkosi.com', 1, true],
    ],
  );
  assert.deepEqual(
    setup.permissions.map((p) => [p.from, p.mode, p.allow, p.deny]),
    [
      ['project', 'acceptEdits', ['Bash(npm run *)'], []],
      ['yours, for this folder', null, [], ['Bash(rm -rf *)']],
    ],
  );
  assert.deepEqual(
    setup.files.map((f) => [f.from, f.name]),
    [
      ['project', 'settings.json'],
      ['yours, for this folder', 'settings.local.json'],
      ['yours', 'settings.json'],
    ],
  );
  const all = JSON.stringify(setup);
  assert.equal(all.includes(SECRET), false, 'no key anywhere in what is shown');
  assert.equal(all.includes('never@shown.test'), false, 'nothing of the account');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Codex: AGENTS.md of the folder and of the account, its skills, servers and policy; the notify of Orkosi apart', () => {
  const { dir, site, home, codex, env } = place();
  write(path.join(site, 'AGENTS.md'), '# Agents\n');
  write(path.join(codex, 'skills', 'tests', 'SKILL.md'), '---\nname: tests\ndescription: Runs them\n---\n');
  write(
    path.join(codex, 'config.toml'),
    [
      'approval_policy = "on-request"',
      'sandbox_mode = "workspace-write"',
      '[mcp_servers.search]',
      'command = "search-mcp"',
      `env = { KEY = "${SECRET}" }`,
    ].join('\n'),
  );
  const setup = readCustomize({
    cwd: site,
    tool: 'codex',
    env,
    home,
    orkosi: { codexNotify: true, server: { name: 'orkosi', how: 'at dev.orkosi.com' } },
  });
  assert.deepEqual(
    setup.rules.map((r) => [r.from, r.name, r.exists]),
    [
      ['project', 'AGENTS.md', true],
      ['yours', 'AGENTS.md', false],
    ],
  );
  assert.deepEqual(setup.commands, []);
  assert.deepEqual(
    setup.skills.map((s) => [s.from, s.name, s.file]),
    [['yours', 'tests', path.join(codex, 'skills', 'tests', 'SKILL.md')]],
  );
  assert.deepEqual(
    setup.servers.map((s) => [s.from, s.name, s.how, s.set, s.orkosi]),
    [
      ['yours', 'search', 'the program search-mcp', 1, false],
      ['orkosi', 'orkosi', 'at dev.orkosi.com', 1, true],
    ],
  );
  assert.deepEqual(
    setup.permissions.map((p) => [p.tool, p.mode, p.sandbox, path.basename(p.file)]),
    [['Codex', 'on-request', 'workspace-write', 'config.toml']],
  );
  assert.deepEqual(
    setup.hooks.map((h) => [h.from, h.event, h.orkosi]),
    [['orkosi', 'TurnComplete', true]],
  );
  assert.equal(JSON.stringify(setup).includes(SECRET), false);
  // without the app's hooks: none at all
  assert.deepEqual(readCustomize({ cwd: site, tool: 'codex', env, home }).hooks, []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a tool that reads AGENTS.md only, Gemini’s file, and the folder of Cursor’s rules', () => {
  const { dir, site, home, env } = place();
  write(path.join(site, '.cursor', 'rules', 'react.mdc'), 'rules\n');
  write(path.join(site, 'GEMINI.md'), 'gem\n');
  const other = readCustomize({ cwd: site, tool: 'opencode', env, home });
  assert.deepEqual(other.tool, { id: 'opencode', name: 'opencode' });
  assert.deepEqual(
    other.rules.map((r) => [r.from, r.name, r.exists]),
    [['project', 'AGENTS.md', false]],
  );
  assert.deepEqual([other.hooks, other.servers, other.permissions, other.commands], [[], [], [], []]);
  const cursor = readCustomize({ cwd: site, tool: 'cursor', env, home });
  assert.deepEqual(
    cursor.rules.map((r) => [r.name, r.exists, r.folder]),
    [
      ['AGENTS.md', false, false],
      ['react.mdc', true, true],
    ],
  );
  const gemini = readCustomize({ cwd: site, tool: 'gemini', env, home });
  assert.deepEqual(
    gemini.rules.map((r) => [r.name, r.exists]),
    [['GEMINI.md', true]],
  );
  const unknown = readCustomize({ cwd: site, tool: 'something-new', env, home });
  assert.equal(unknown.tool.name, 'something-new');
  assert.equal(unknown.rules[0].name, 'AGENTS.md');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a command’s words: its description, else its first line; a folder of many is cut at a hundred', () => {
  assert.equal(aboutCommand('---\ndescription: Ships it\n---\nbody'), 'Ships it');
  assert.equal(aboutCommand("---\ndescription: 'Quoted'\n---\n"), 'Quoted');
  assert.equal(aboutCommand('---\nallowed-tools: Bash\n---\n\nFirst   line\nsecond'), 'First line');
  assert.equal(aboutCommand('Just the body'), 'Just the body');
  assert.equal(aboutCommand(''), '');
  assert.equal(aboutCommand(`---\ndescription: ${'x'.repeat(500)}\n---\n`).length, 160);
  const dir = tmp();
  for (let n = 0; n < 120; n += 1) write(path.join(dir, `c${String(n).padStart(3, '0')}.md`), 'x');
  write(path.join(dir, '.hidden.md'), 'x');
  write(path.join(dir, 'deep', 'deeper', 'deepest', 'too.md'), 'x');
  const found = commandsIn(dir);
  assert.equal(found.length, 100);
  assert.equal(
    found.some((c) => c.name.includes('too')),
    false,
    'three levels down is not read',
  );
  fs.rmSync(dir, { recursive: true, force: true });
});
