'use strict';

/**
 * customize-files.test.js — the files of a coding tool's setup the app opens in its own editor: only the ones on
 * the list, by name and by place; read, saved in place, made from a template; links and anything else refused.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCustomizeFiles, kindOf, templateOf, under } = require('../src/main/customize-files');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-customize-files-')));
const roots = (dir) => ({
  cwd: path.join(dir, 'site'),
  claude: path.join(dir, 'home', '.claude'),
  codex: path.join(dir, 'home', '.codex'),
});
const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

test('what is on the list, by name and place; a sign-in or credentials file never', () => {
  const r = roots('/tmp/x');
  const is = (file) => kindOf(file, r);
  assert.equal(is('/tmp/x/site/CLAUDE.md'), 'rules');
  assert.equal(is('/tmp/x/site/CLAUDE.local.md'), 'rules');
  assert.equal(is('/tmp/x/site/.claude/CLAUDE.md'), 'rules');
  assert.equal(is('/tmp/x/site/.claude/rules/style.md'), 'rules');
  assert.equal(is('/tmp/x/site/.cursor/rules/style.mdc'), 'rules');
  assert.equal(is('/tmp/x/site/AGENTS.md'), 'rules');
  assert.equal(is('/tmp/x/site/GEMINI.md'), 'rules');
  assert.equal(is('/tmp/x/home/.claude/CLAUDE.md'), 'rules');
  assert.equal(is('/tmp/x/home/.claude/rules/mine.md'), 'rules');
  assert.equal(is('/tmp/x/home/.codex/AGENTS.md'), 'rules');
  assert.equal(is('/tmp/x/site/.claude/commands/deploy.md'), 'command');
  assert.equal(is('/tmp/x/site/.claude/commands/git/commit.md'), 'command');
  assert.equal(is('/tmp/x/home/.claude/commands/review.md'), 'command');
  assert.equal(is('/tmp/x/site/.claude/skills/pdf/SKILL.md'), 'skill');
  assert.equal(is('/tmp/x/home/.codex/skills/tests/SKILL.md'), 'skill');
  assert.equal(is('/tmp/x/site/.claude/settings.json'), 'settings');
  assert.equal(is('/tmp/x/site/.claude/settings.local.json'), 'settings');
  assert.equal(is('/tmp/x/home/.claude/settings.json'), 'settings');
  // never
  for (const no of [
    '/tmp/x/home/.claude/.credentials.json',
    '/tmp/x/home/.claude.json',
    '/tmp/x/home/.codex/auth.json',
    '/tmp/x/home/.codex/config.toml',
    '/tmp/x/site/.mcp.json',
    '/tmp/x/site/README.md',
    '/tmp/x/site/.claude/commands/../../.env',
    '/tmp/x/site/.claude/commands/a/b/c/d.md',
    '/tmp/x/site/.claude/skills/pdf/notes.md',
    '/tmp/x/site/.claude/rules/deep/one.md',
    '/tmp/x/home/.ssh/id_rsa',
    'CLAUDE.md',
    '',
    null,
    42,
  ])
    assert.equal(is(no), null, String(no));
  assert.deepEqual(under('/a/b', '/a/b/c/d.md'), ['c', 'd.md']);
  assert.equal(under('/a/b', '/a/bc/d.md'), null);
  assert.equal(under('/a/b', '/a/b/../x.md'), null);
  assert.equal(under('/a/b', '/a/b'), null);
});

test('read, save in place, make from a template; a link, a large file and a file that is not there are refused', () => {
  const dir = tmp();
  const r = roots(dir);
  const files = createCustomizeFiles(r);
  const claudeMd = path.join(r.cwd, 'CLAUDE.md');
  // not there yet: said, then made with its template, then read and saved
  assert.deepEqual(files.read(claudeMd), { file: claudeMd, kind: 'rules', missing: true, text: null, tooLarge: false });
  assert.deepEqual(files.create(claudeMd, { tool: 'Claude Code', folder: 'My site' }), { file: claudeMd, created: true });
  assert.match(fs.readFileSync(claudeMd, 'utf8'), /^# Notes for Claude Code\n\nWhat Claude Code should know and keep to in My site/);
  assert.throws(() => files.create(claudeMd), /there already/);
  const read = files.read(claudeMd);
  assert.equal(read.missing, false);
  assert.equal(read.kind, 'rules');
  assert.deepEqual(files.write(claudeMd, '# Mine\n\nUnicode: café ✓\n'), { file: claudeMd, saved: true });
  assert.equal(fs.readFileSync(claudeMd, 'utf8'), '# Mine\n\nUnicode: café ✓\n');
  assert.equal(files.read(claudeMd).text, '# Mine\n\nUnicode: café ✓\n');
  // the person's own file, in the tool's folder that does not exist yet: the folder is made
  const mine = path.join(r.claude, 'CLAUDE.md');
  files.create(mine, { tool: 'Claude Code' });
  assert.equal(fs.existsSync(mine), true);
  // AGENTS.md has its own title
  files.create(path.join(r.cwd, 'AGENTS.md'), { tool: 'Codex', folder: 'My site' });
  assert.match(fs.readFileSync(path.join(r.cwd, 'AGENTS.md'), 'utf8'), /^# Notes for the coding tool/);
  // a new command, from the template, named plainly
  const made = files.newCommand({ name: 'Ship-It', from: 'project' }, { tool: 'Claude Code' });
  assert.equal(made.file, path.join(r.cwd, '.claude', 'commands', 'ship-it.md'));
  assert.match(fs.readFileSync(made.file, 'utf8'), /^---\ndescription: What this command does/);
  assert.match(fs.readFileSync(made.file, 'utf8'), /type \/ship-it\. \$ARGUMENTS/);
  assert.equal(files.newCommand({ name: 'review', from: 'yours' }).file, path.join(r.claude, 'commands', 'review.md'));
  assert.throws(() => files.newCommand({ name: 'ship-it', from: 'project' }), /there already/);
  assert.throws(() => files.newCommand({ name: 'has space', from: 'project' }), /small letters/);
  assert.throws(() => files.newCommand({ name: '../escape', from: 'project' }), /small letters/);
  assert.throws(() => files.newCommand({ name: 'x'.repeat(50), from: 'project' }), /small letters/);
  assert.throws(() => files.newCommand({ name: 'ok', from: 'elsewhere' }), /for this project, or for you/);
  // refused: not on the list, a link, too large, gone, a settings file made from here
  assert.throws(() => files.read(path.join(r.cwd, 'README.md')), /not one of the coding tool/);
  assert.throws(() => files.write(path.join(r.claude, '.credentials.json'), '{}'), /not one of the coding tool/);
  assert.throws(() => files.create(path.join(r.claude, 'settings.json')), /made by the tool itself/);
  write(path.join(r.cwd, 'elsewhere.md'), 'x');
  fs.symlinkSync(path.join(r.cwd, 'elsewhere.md'), path.join(r.cwd, 'CLAUDE.local.md'));
  assert.throws(() => files.read(path.join(r.cwd, 'CLAUDE.local.md')), /link/);
  assert.throws(() => files.write(path.join(r.cwd, 'CLAUDE.local.md'), 'x'), /link/);
  assert.throws(() => files.write(path.join(r.cwd, 'GEMINI.md'), 'x'), /no longer there/);
  assert.throws(() => files.write(claudeMd, 'x'.repeat(1024 * 1024 + 1)), /too large/);
  assert.throws(() => files.write(claudeMd, 42), /too large/);
  write(path.join(r.cwd, '.claude', 'rules', 'big.md'), Buffer.alloc(1024 * 1024 + 1, 97));
  assert.equal(files.read(path.join(r.cwd, '.claude', 'rules', 'big.md')).tooLarge, true);
  write(path.join(r.cwd, '.claude', 'rules', 'bin.md'), Buffer.from([0, 1, 2, 3]));
  assert.throws(() => files.read(path.join(r.cwd, '.claude', 'rules', 'bin.md')), /not text/);
  fs.mkdirSync(path.join(r.cwd, '.claude', 'commands', 'folder.md'));
  assert.throws(() => files.read(path.join(r.cwd, '.claude', 'commands', 'folder.md')), /not a file/);
  assert.equal(templateOf('command', { name: 'x', tool: 'Codex' }).includes('/x'), true);
  fs.rmSync(dir, { recursive: true, force: true });
});
