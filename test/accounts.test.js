'use strict';

/**
 * accounts.test.js — more than one account of a coding tool: a folder per account, made for the person alone, the
 * chosen one handed to every child process, and the app's own readers looking where that account keeps its files.
 * A folder is never removed by the app.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createAccounts } = require('../src/main/accounts');
const { claudeHome, codexHome, listSessions } = require('../src/main/sessions');
const { childEnv, alwaysIn } = require('../src/main/shell-env');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-accounts-')));

test('an account is a folder of its own: added, chosen, taken out of the list, never deleted', () => {
  const root = path.join(tmp(), 'accounts');
  let kept = {};
  const accounts = createAccounts({ get: () => kept, set: (next) => (kept = next), root });
  assert.deepEqual(
    accounts.list().map((t) => [t.tool, t.name, t.current, t.accounts]),
    [
      ['claude', 'Claude Code', null, []],
      ['codex', 'Codex', null, []],
    ],
  );
  assert.deepEqual(accounts.env(), {});

  const work = accounts.add('claude', '  Work  ').find((t) => t.tool === 'claude');
  assert.deepEqual(work.accounts, [{ id: 'claude-work', name: 'Work', dir: path.join(root, 'claude-work') }]);
  assert.equal(work.current, 'claude-work', 'a new account is the one chosen');
  assert.equal(fs.statSync(path.join(root, 'claude-work')).isDirectory(), true);
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(root, 'claude-work')).mode & 0o777, 0o700, 'the person’s alone');
  assert.deepEqual(accounts.env(), {
    CLAUDE_CONFIG_DIR: path.join(root, 'claude-work'),
    ORKOSI_ACCOUNT_CLAUDE: path.join(root, 'claude-work'),
  });

  // what is refused, in words
  assert.throws(() => accounts.add('claude', 'work'), /has an account named work already/);
  assert.throws(() => accounts.add('claude', ''), /short name/);
  assert.throws(() => accounts.add('claude', '../../etc'), /short name/);
  assert.throws(() => accounts.add('claude', 'x'.repeat(31)), /short name/);
  assert.throws(() => accounts.add('gemini', 'Work'), /Claude Code and Codex/);
  assert.throws(() => accounts.choose('claude', 'codex-nope'), /not in the list any more/);

  // an account of each tool, and a second of one: the name may be the same for another tool
  accounts.add('codex', 'Work');
  accounts.add('claude', 'Personal é');
  assert.equal(accounts.current('claude').id, 'claude-personal-e');
  assert.equal(accounts.current('codex').dir, path.join(root, 'codex-work'));
  accounts.choose('claude', 'claude-work');
  assert.deepEqual(accounts.env(), {
    CLAUDE_CONFIG_DIR: path.join(root, 'claude-work'),
    ORKOSI_ACCOUNT_CLAUDE: path.join(root, 'claude-work'),
    CODEX_HOME: path.join(root, 'codex-work'),
    ORKOSI_ACCOUNT_CODEX: path.join(root, 'codex-work'),
  });
  // the computer's own again for one tool
  accounts.choose('codex', null);
  assert.deepEqual(Object.keys(accounts.env()), ['CLAUDE_CONFIG_DIR', 'ORKOSI_ACCOUNT_CLAUDE']);

  // taken out of the list: the tool is back on the computer's own, and the folder with what the tool kept stays
  fs.writeFileSync(path.join(root, 'claude-work', 'kept-by-the-tool'), 'x');
  const after = accounts.remove('claude-work').find((t) => t.tool === 'claude');
  assert.deepEqual([after.current, after.accounts.map((a) => a.id)], [null, ['claude-personal-e']]);
  assert.equal(fs.existsSync(path.join(root, 'claude-work', 'kept-by-the-tool')), true);
  // the same name again gets a folder of its own, never the old one with somebody's sign-in in it
  assert.equal(accounts.add('claude', 'Work').find((t) => t.tool === 'claude').current, 'claude-work-2');

  // what was kept is read with care: a line that is not an account, a chosen one that is gone
  kept = {
    accounts: [{ id: 'x', tool: 'other', name: 'n', dir: '/d' }, null, { id: 'codex-a', tool: 'codex', name: 'A', dir: '/a' }],
    current: { claude: 'codex-a', codex: 'gone' },
  };
  assert.deepEqual(
    accounts.list().map((t) => [t.current, t.accounts.length]),
    [
      [null, 0],
      [null, 1],
    ],
  );
  assert.equal(accounts.byId('codex-a').dir, '/a');
  assert.equal(accounts.byId('x'), null);
  fs.rmSync(path.dirname(root), { recursive: true, force: true });
});

test('the chosen account reaches every child process, and the app reads the conversations kept there', async () => {
  const dir = tmp();
  const site = path.join(dir, 'my-site');
  fs.mkdirSync(site);
  let kept = {};
  const accounts = createAccounts({ get: () => kept, set: (next) => (kept = next), root: path.join(dir, 'accounts') });
  alwaysIn(() => accounts.env());
  try {
    assert.equal((await childEnv()).ORKOSI_ACCOUNT_CLAUDE, undefined);
    accounts.add('claude', 'Work');
    const env = await childEnv({ EXTRA: '1' });
    const work = accounts.current('claude').dir;
    assert.deepEqual([env.CLAUDE_CONFIG_DIR, env.EXTRA], [work, '1']);
    // the account's folder is where its conversations are looked for, before any other place
    assert.equal(claudeHome({ ...env, ORKOSI_DESKTOP_CLAUDE_HOME: '/elsewhere' }), work);
    assert.equal(codexHome({ ORKOSI_ACCOUNT_CODEX: '/acct', ORKOSI_DESKTOP_CODEX_HOME: '/elsewhere', CODEX_HOME: '/own' }), '/acct');
    assert.equal(claudeHome({ CLAUDE_CONFIG_DIR: '/own' }), process.env.ORKOSI_DESKTOP_CLAUDE_HOME || '/own');
    // a conversation the tool had under that account is found; under the computer's own it is not
    const records = path.join(work, 'projects', site.replace(/[^a-zA-Z0-9]/g, '-'));
    fs.mkdirSync(records, { recursive: true });
    const id = '11111111-2222-4333-8444-555555555555';
    fs.writeFileSync(
      path.join(records, `${id}.jsonl`),
      `${JSON.stringify({ uuid: 'u-1', timestamp: '2026-12-22T10:00:00.000Z', type: 'user', message: { role: 'user', content: 'Add the opening hours' } })}\n`,
    );
    assert.deepEqual(
      listSessions({ cwd: site, agents: ['claude'], env }).map((s) => [s.id, s.first]),
      [[id, 'Add the opening hours']],
    );
    accounts.choose('claude', null);
    assert.deepEqual(
      listSessions({ cwd: site, agents: ['claude'], env: { ...(await childEnv()), ORKOSI_DESKTOP_CLAUDE_HOME: path.join(dir, 'none') } }),
      [],
    );
  } finally {
    alwaysIn(() => ({}));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test('staging a browser login preserves the active account until verified', () => {
  let kept;
  const accounts = createAccounts({ get: () => kept, set: (next) => (kept = next), root: path.join(tmp(), 'accounts') });
  accounts.add('claude', 'Personal');
  const staged = accounts.add('claude', 'Studio', false)[0].accounts.at(-1);
  assert.equal(accounts.current('claude').name, 'Personal');
  assert.notEqual(accounts.env().CLAUDE_CONFIG_DIR, staged.dir);
  accounts.choose('claude', staged.id);
  assert.equal(accounts.env().CLAUDE_CONFIG_DIR, staged.dir);
});
