'use strict';

/**
 * customize-settings.test.js — what a coding tool's settings say, read for the Customize page: the hooks, the
 * permissions, Codex's policy, and above all that nothing that looks like a key leaves unmasked.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  maskSecrets,
  hooksOf,
  eventWords,
  permissionsOf,
  modeWords,
  codexPermissionsOf,
  codexWords,
  isOrkosiHook,
  HIDDEN,
} = require('../src/main/customize-settings');

test('anything that looks like a key, a token or a password is hidden, and the rest of the line is kept', () => {
  assert.equal(
    maskSecrets('curl -H "Authorization: Bearer ghp_abcdefghijklmnop1234" https://x'),
    `curl -H "Authorization: Bearer ${HIDDEN}" https://x`,
  );
  assert.equal(maskSecrets('TOKEN=abcd1234 node hook.js'), `TOKEN=${HIDDEN} node hook.js`);
  assert.equal(maskSecrets('--api-key sk-abcdefghijklmnopqrstuvwxyz'), `--api-key ${HIDDEN}`);
  assert.equal(maskSecrets('password: "hunter22"'), `password: "${HIDDEN}"`);
  assert.equal(maskSecrets('xoxb-1234567890-abcdefghij'), HIDDEN);
  assert.equal(
    maskSecrets('sh /Users/me/Library/Application Support/orkosi/hooks/agent-hook.sh'),
    'sh /Users/me/Library/Application Support/orkosi/hooks/agent-hook.sh',
  );
  assert.equal(maskSecrets('npm run lint && npm test'), 'npm run lint && npm test');
  // a long opaque string is hidden on its own; unicode words are not
  assert.equal(maskSecrets('a'.repeat(40)), HIDDEN);
  assert.equal(maskSecrets('café résumé naïve'), 'café résumé naïve');
  assert.equal(maskSecrets(''), '');
  assert.equal(maskSecrets(null), '');
  assert.equal(maskSecrets(undefined), '');
});

test('the hooks of a settings file: event, matcher and command, Orkosi’s own marked, commands masked and cut', () => {
  const settings = {
    hooks: {
      PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo before SECRET_TOKEN=abcdefgh12345678', timeout: 10 }] }],
      Stop: [
        {
          hooks: [
            { type: 'command', command: 'sh "/app/hooks/agent-hook.sh"' },
            { type: 'prompt', prompt: 'Check the work' },
          ],
        },
      ],
      Notification: [{ hooks: [{ type: 'command', command: '   ' }] }],
      'bad event name!': [{ hooks: [{ type: 'command', command: 'x' }] }],
      SessionStart: 'not a list',
    },
  };
  const found = hooksOf(settings, { from: 'project' });
  assert.deepEqual(found, [
    {
      tool: 'Claude Code',
      from: 'project',
      event: 'PreToolUse',
      matcher: 'Bash',
      command: `echo before SECRET_TOKEN=${HIDDEN}`,
      timeout: 10,
      orkosi: false,
    },
    {
      tool: 'Claude Code',
      from: 'project',
      event: 'Stop',
      matcher: null,
      command: 'sh "/app/hooks/agent-hook.sh"',
      timeout: null,
      orkosi: true,
    },
    { tool: 'Claude Code', from: 'project', event: 'Stop', matcher: null, command: 'Check the work', timeout: null, orkosi: false },
  ]);
  assert.equal(JSON.stringify(found).includes('abcdefgh12345678'), false);
  // a very long command is cut to one line
  const long = hooksOf({ hooks: { Stop: [{ hooks: [{ type: 'command', command: `echo ${'word '.repeat(200)}` }] }] } }, { from: 'yours' });
  assert.equal(long[0].command.length, 160);
  assert.equal(long[0].command.includes('\n'), false);
  // the file this app writes for a session is marked as Orkosi's as a whole
  assert.equal(
    hooksOf({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'anything' }] }] } }, { from: 'orkosi', orkosi: true })[0].orkosi,
    true,
  );
  assert.equal(isOrkosiHook('node C:\\Users\\me\\AppData\\orkosi\\hooks\\agent-hook.js'), true);
  assert.equal(isOrkosiHook('npm test'), false);
  // nothing of the kind, or not an object: an empty list
  assert.deepEqual(hooksOf({}, { from: 'yours' }), []);
  assert.deepEqual(hooksOf(null, { from: 'yours' }), []);
  assert.deepEqual(hooksOf({ hooks: [] }, { from: 'yours' }), []);
  // at most a hundred
  const many = { hooks: { Stop: [{ hooks: Array.from({ length: 150 }, (_, n) => ({ type: 'command', command: `cmd ${n}` })) }] } };
  assert.equal(hooksOf(many, { from: 'yours' }).length, 100);
  assert.equal(eventWords('PreToolUse'), 'Before a tool is used');
  assert.equal(eventWords('SomethingNew'), 'SomethingNew');
});

test('the permissions of a settings file, and Codex’s policy from its config', () => {
  const found = permissionsOf(
    {
      permissions: {
        defaultMode: 'acceptEdits',
        allow: ['Bash(npm run lint)', 'Read', '', 42, 'WebFetch(domain:example.com)'],
        deny: ['Bash(curl -H "Authorization: Bearer abcdefghijklmnop")'],
        additionalDirectories: ['../shared'],
      },
      env: { ANTHROPIC_API_KEY: 'never-read' },
      apiKeyHelper: 'never-read',
    },
    { from: 'yours' },
  );
  assert.deepEqual(found, {
    tool: 'Claude Code',
    from: 'yours',
    mode: 'acceptEdits',
    allow: ['Bash(npm run lint)', 'Read', 'WebFetch(domain:example.com)'],
    deny: [`Bash(curl -H "Authorization: Bearer ${HIDDEN}")`],
    ask: [],
    folders: ['../shared'],
  });
  assert.equal(JSON.stringify(found).includes('never-read'), false);
  assert.equal(permissionsOf({ permissions: {} }, { from: 'yours' }), null);
  assert.equal(permissionsOf({}, { from: 'yours' }), null);
  assert.equal(permissionsOf({ permissions: ['allow'] }, { from: 'yours' }), null);
  assert.equal(modeWords('plan'), 'Plans only: reads, never changes');
  assert.equal(modeWords('odd'), 'odd');

  const toml = [
    'model = "gpt-5"',
    'approval_policy = "on-request"',
    "sandbox_mode = 'workspace-write'",
    '',
    '[mcp_servers.docs]',
    'approval_policy = "never"', // (of a server section: not the policy)
    '[projects."/home/me/site"]',
    'trust_level = "trusted"',
    '[projects."/elsewhere"]',
    'trust_level = "untrusted"',
  ].join('\n');
  assert.deepEqual(codexPermissionsOf(toml, '/home/me/site'), {
    tool: 'Codex',
    from: 'yours',
    mode: 'on-request',
    sandbox: 'workspace-write',
    trusted: true,
  });
  assert.deepEqual(codexPermissionsOf(toml, '/other').trusted, null);
  assert.equal(codexPermissionsOf('model = "x"\n', '/x'), null);
  assert.equal(codexPermissionsOf('', '/x'), null);
  assert.equal(codexWords('workspace-write'), 'May change this folder, nothing outside it');
  assert.equal(codexWords('new-thing'), 'new-thing');
});
