'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createKitChange, addArgs, removeArgs, wordsOf, addressOf } = require('../src/main/kit-change');

test('a command as a person writes it is split into words, and nothing of it is run by a shell', () => {
  assert.deepEqual(wordsOf('npx -y @acme/server --root "/my site" \'a b\''), ['npx', '-y', '@acme/server', '--root', '/my site', 'a b']);
  assert.deepEqual(wordsOf('  node   ./s.js  '), ['node', './s.js']);
  assert.deepEqual(wordsOf('echo ""'), ['echo', '']);
  assert.deepEqual(wordsOf('a; rm -rf ~ && $(x) `y`'), ['a;', 'rm', '-rf', '~', '&&', '$(x)', '`y`'], 'words, never commands');
  assert.equal(wordsOf('node "never closed'), null);
  assert.equal(addressOf('https://mcp.acme.test/mcp'), 'https://mcp.acme.test/mcp');
  assert.equal(addressOf('http://localhost:3000/mcp'), 'http://localhost:3000/mcp');
  assert.equal(addressOf('http://mcp.acme.test/mcp'), null, 'not in the clear over the network');
  assert.equal(addressOf('https://me:secret@mcp.acme.test/'), null);
  assert.equal(addressOf('node server.js'), null);
});

test('a server is added and taken away with the tool’s own command, for the folder only', async () => {
  assert.deepEqual(addArgs({ name: 'docs', target: 'https://mcp.acme.test/mcp', from: 'project' }), [
    'mcp',
    'add',
    '--scope',
    'project',
    '--transport',
    'http',
    'docs',
    'https://mcp.acme.test/mcp',
  ]);
  assert.deepEqual(addArgs({ name: 'files', target: 'npx -y @acme/files --scope user "/my site"', from: 'yours, for this folder' }), [
    'mcp',
    'add',
    '--scope',
    'local',
    'files',
    '--',
    'npx',
    '-y',
    '@acme/files',
    '--scope',
    'user',
    '/my site',
  ]);
  assert.throws(() => addArgs({ name: '--scope', target: 'x', from: 'project' }), /Name the server/);
  assert.throws(() => addArgs({ name: 'a b', target: 'x', from: 'project' }), /Name the server/);
  assert.throws(() => addArgs({ name: 'docs', target: 'x', from: 'yours' }), /for this project, or for you in this folder/);
  assert.throws(() => addArgs({ name: 'docs', target: 'ftp://x.test/', from: 'project' }), /https address/);
  assert.throws(() => addArgs({ name: 'docs', target: 'http://far.test/mcp', from: 'project' }), /https address/);
  assert.throws(() => addArgs({ name: 'docs', target: '  ', from: 'project' }), /Say where the server is/);
  assert.throws(() => addArgs({ name: 'docs', target: 'node "x', from: 'project' }), /never closed/);
  assert.deepEqual(removeArgs({ name: 'docs', from: 'project' }), ['mcp', 'remove', '--scope', 'project', 'docs']);
  assert.throws(() => removeArgs({ name: 'docs', from: 'yours' }), /changed in the tool itself/);
  assert.throws(() => removeArgs({ name: '-s', from: 'project' }), /not the name of a server/);

  // run in the folder, with no shell; the tool's own last words come back, and its refusal is the error
  const ran = [];
  const change = createKitChange({
    run: (file, args, options, done) => {
      ran.push([file, args, options.cwd, options.shell]);
      if (args.includes('taken'))
        return done(Object.assign(new Error('exit 1'), { code: 1 }), '', 'warn\nMCP server taken already exists in local config\n');
      return done(null, 'Added HTTP MCP server docs\nFile modified: .mcp.json\n', '');
    },
  });
  assert.equal(
    await change.add('/bin/claude', { name: 'docs', target: 'https://mcp.acme.test/mcp', from: 'project' }, { cwd: '/work/site', env: {} }),
    'File modified: .mcp.json',
  );
  assert.deepEqual(ran[0].slice(0, 1).concat(ran[0].slice(2)), ['/bin/claude', '/work/site', undefined]);
  await assert.rejects(
    change.add('/bin/claude', { name: 'taken', target: 'node s.js', from: 'yours, for this folder' }, { cwd: '/work/site', env: {} }),
    /MCP server taken already exists in local config/,
  );
  await change.remove('/bin/claude', { name: 'docs', from: 'project' }, { cwd: '/work/site', env: {} });
  assert.deepEqual(ran.at(-1)[1], ['mcp', 'remove', '--scope', 'project', 'docs']);
});
