'use strict';

/**
 * kit.test.js — the skills and the servers the coding tools have in a folder, read from the tools' own files: the
 * project's and the person's, by name, and never a word of a server's arguments, environment or headers.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { readKit, aboutSkill, serversOf, codexServersOf, howOf } = require('../src/main/kit');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-kit-')));
const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

test('a skill says what it is in the first lines of its file; a server is named by how it is reached, never by a secret', () => {
  assert.deepEqual(aboutSkill('---\nname: pdf-report\ndescription: "Builds the   branded PDF"\nother: x\n---\n# Body\n', 'folder'), {
    name: 'pdf-report',
    about: 'Builds the branded PDF',
  });
  assert.deepEqual(aboutSkill('# No front matter\n', 'my-skill'), { name: 'my-skill', about: '' });
  assert.equal(howOf({ command: '/usr/local/bin/npx -y @acme/server --token=SECRET' }), 'the program npx');
  assert.equal(howOf({ type: 'http', url: 'https://user:SECRET@mcp.example.com/v1?key=SECRET' }), 'at mcp.example.com');
  assert.equal(howOf({ url: 'not an address' }), 'at an address');
  assert.equal(howOf({}), null);
  const listed = serversOf({
    zeta: { command: 'node', args: ['server.js', '--key', 'SECRET'], env: { API_KEY: 'SECRET' } },
    alpha: { url: 'https://mcp.example.com/sse', headers: { Authorization: 'Bearer SECRET' } },
    'bad\nname': { command: 'x' },
    empty: {},
  });
  // (a server's environment and headers are counted as values set, so the page can say one is there; never read)
  assert.deepEqual(listed, [
    { name: 'alpha', how: 'at mcp.example.com', set: 1 },
    { name: 'zeta', how: 'the program node', set: 1 },
  ]);
  assert.equal(JSON.stringify(listed).includes('SECRET'), false);
  assert.deepEqual(serversOf(null), []);
  assert.deepEqual(serversOf(['a']), []);
  assert.deepEqual(
    codexServersOf(
      [
        'model = "x"',
        '[mcp_servers.docs]',
        'command = "npx"',
        'args = ["-y", "docs-server", "--key=SECRET"]',
        '',
        '[mcp_servers."my server"]',
        "url = 'https://codex.example.com/mcp'",
        '[mcp_servers.docs.env]',
        'KEY = "SECRET"',
        '[other]',
        'command = "no"',
      ].join('\n'),
    ),
    [
      { name: 'docs', how: 'the program npx', set: 1 },
      { name: 'my server', how: 'at codex.example.com', set: 0 },
    ],
  );
  assert.deepEqual(codexServersOf('[mcp_servers.x]\ncommand = "x"\nenv = { A = "SECRET", B = "2" }\n'), [
    { name: 'x', how: 'the program x', set: 2 },
  ]);
});

test('what the tools have in a folder: the project’s and the person’s, for Claude Code and for Codex', () => {
  const dir = tmp();
  const home = path.join(dir, 'home');
  const site = path.join(dir, 'my-site');
  const claude = path.join(home, '.claude');
  const codex = path.join(dir, 'codex-home');
  write(path.join(site, '.claude', 'skills', 'deploy', 'SKILL.md'), '---\nname: deploy\ndescription: Ships the site\n---\n');
  write(path.join(site, '.claude', 'skills', 'notes.md'), 'not a skill\n');
  write(path.join(site, '.claude', 'skills', 'empty', 'README.md'), 'no SKILL.md here\n');
  write(path.join(claude, 'skills', 'review', 'SKILL.md'), '---\ndescription: Reads a change\n---\n');
  write(path.join(codex, 'skills', 'tests', 'SKILL.md'), '---\nname: tests\n---\n');
  write(
    path.join(site, '.mcp.json'),
    JSON.stringify({
      mcpServers: { orkosi: { type: 'http', url: 'https://dev.orkosi.com/mcp', headers: { Authorization: 'Bearer SECRET' } } },
    }),
  );
  write(
    path.join(home, '.claude.json'),
    JSON.stringify({
      mcpServers: { everywhere: { command: 'uvx', args: ['thing', 'SECRET'] } },
      projects: {
        [site]: { mcpServers: { 'only-here': { command: '/opt/bin/local-server', env: { KEY: 'SECRET' } } } },
        '/another': { mcpServers: { not: { command: 'x' } } },
      },
    }),
  );
  write(path.join(codex, 'config.toml'), '[mcp_servers.search]\ncommand = "search-mcp"\n');
  const env = { ORKOSI_DESKTOP_CLAUDE_HOME: claude, ORKOSI_DESKTOP_CODEX_HOME: codex };
  const kit = readKit({ cwd: site, env, home });
  assert.deepEqual(kit.skills, [
    { tool: 'Claude Code', from: 'project', name: 'deploy', about: 'Ships the site' },
    { tool: 'Claude Code', from: 'yours', name: 'review', about: 'Reads a change' },
    { tool: 'Codex', from: 'yours', name: 'tests', about: '' },
  ]);
  assert.deepEqual(kit.servers, [
    { tool: 'Claude Code', from: 'project', name: 'orkosi', how: 'at dev.orkosi.com', set: 1 },
    { tool: 'Claude Code', from: 'yours, for this folder', name: 'only-here', how: 'the program local-server', set: 1 },
    { tool: 'Claude Code', from: 'yours', name: 'everywhere', how: 'the program uvx', set: 0 },
    { tool: 'Codex', from: 'yours', name: 'search', how: 'the program search-mcp', set: 0 },
  ]);
  assert.equal(JSON.stringify(kit).includes('SECRET'), false);

  // an account of the tool keeps its own settings inside its folder: those are the ones read
  const work = path.join(dir, 'accounts', 'claude-work');
  write(path.join(work, '.claude.json'), JSON.stringify({ mcpServers: { 'of-work': { url: 'https://work.example.com/mcp' } } }));
  write(path.join(work, 'skills', 'work-only', 'SKILL.md'), '---\nname: work-only\n---\n');
  const atWork = readKit({ cwd: site, env: { ...env, ORKOSI_ACCOUNT_CLAUDE: work }, home });
  assert.deepEqual(
    atWork.servers.filter((s) => s.tool === 'Claude Code').map((s) => [s.from, s.name]),
    [
      ['project', 'orkosi'],
      ['yours', 'of-work'],
    ],
  );
  assert.deepEqual(
    atWork.skills.filter((s) => s.from === 'yours' && s.tool === 'Claude Code').map((s) => s.name),
    ['work-only'],
  );

  // a folder with nothing, settings that are not what they should be: an empty list, never an error
  write(path.join(dir, 'bare', '.mcp.json'), '{ not json');
  assert.deepEqual(
    readKit({
      cwd: path.join(dir, 'bare'),
      env: { ORKOSI_DESKTOP_CLAUDE_HOME: path.join(dir, 'none'), ORKOSI_DESKTOP_CODEX_HOME: path.join(dir, 'none') },
      home: path.join(dir, 'nobody'),
    }),
    {
      skills: [],
      servers: [],
    },
  );
  fs.rmSync(dir, { recursive: true, force: true });
});

test(
  'a link named like a settings file that leads to a device or a pipe is not read, and a name of every object is only a name',
  { skip: process.platform === 'win32', timeout: 20000 },
  () => {
    const dir = tmp();
    const cwd = path.join(dir, 'project');
    const home = path.join(dir, 'home');
    fs.mkdirSync(path.join(cwd, '.claude', 'skills', 'endless'), { recursive: true });
    fs.mkdirSync(path.join(cwd, '.claude', 'skills', 'silent'), { recursive: true });
    fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
    // a file that never ends, and one that never answers
    fs.symlinkSync('/dev/zero', path.join(cwd, '.mcp.json'));
    fs.symlinkSync('/dev/zero', path.join(cwd, '.claude', 'skills', 'endless', 'SKILL.md'));
    require('node:child_process').execFileSync('mkfifo', [path.join(cwd, '.claude', 'skills', 'silent', 'SKILL.md')]);
    write(path.join(cwd, '.claude', 'skills', 'real', 'SKILL.md'), '---\nname: real\ndescription: An ordinary file\n---\n');
    // Codex's settings with sections named like parts of every object
    write(
      path.join(home, '.codex', 'config.toml'),
      '[mcp_servers.__proto__]\ncommand = "polluted"\n[mcp_servers."constructor"]\nurl = "https://polluted.example"\n[mcp_servers.fine]\ncommand = "fine"\n',
    );
    const env = { HOME: home, CODEX_HOME: path.join(home, '.codex'), CLAUDE_CONFIG_DIR: path.join(home, '.claude') };
    const kit = readKit({ cwd, env, home });
    assert.deepEqual(
      kit.skills.map((s) => s.name),
      ['real'],
    );
    assert.equal(
      kit.servers.some((s) => s.name === 'fine' && s.how === 'the program fine'),
      true,
    );
    assert.equal({}.command, undefined, 'no object was given a command');
    assert.equal({}.url, undefined);
    assert.equal(Object.url, undefined);
    fs.rmSync(dir, { recursive: true, force: true });
  },
);
