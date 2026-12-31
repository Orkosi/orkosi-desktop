'use strict';

/**
 * limits.test.js — how much of each coding tool's plan is used, read from what the tools themselves report:
 * Codex's own session record (fresh, expired, malformed, missing), Claude Code's stream event and status line,
 * Anthropic's answer behind its switch (off: nothing is asked; on: asked at a pace, the token given to that one
 * host and kept nowhere), Cursor Agent's plan from its own `about`, and the words for the tools that report none.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  createLimits,
  codexRecordOf,
  readCodexRecord,
  claudeEventOf,
  claudeStatusLineOf,
  claudeUsageAnswerOf,
  cursorAnswerOf,
  planOfAbout,
  planName,
  windowName,
  momentOf,
  ASKS,
  WHY,
} = require('../src/main/limits');
const { readClaudeToken, readCursorToken, askCursor, claimsOf } = require('../src/main/limits-ask');
const { installHookFiles, hasOwnStatusLine, createHookServer } = require('../src/main/agent-hooks');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-limits-'));
const NOW = Date.UTC(2026, 11, 26, 19, 30);
const seconds = (ms) => Math.floor(ms / 1000);

/** A Codex record as it writes one at the end of a turn. */
const codexLine = (rate_limits, timestamp = new Date(NOW).toISOString()) =>
  `${JSON.stringify({ timestamp, type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 1 } }, rate_limits } })}\n`;
const codexLimits = (over = {}) => ({
  limit_id: 'codex',
  limit_name: null,
  primary: { used_percent: 36.0, window_minutes: 10080, resets_at: seconds(NOW) + 6 * 86400 + 16 * 3600 },
  secondary: null,
  credits: { has_credits: true, unlimited: false, balance: '62500.0000000000' },
  individual_limit: null,
  spend_control_reached: null,
  plan_type: 'pro',
  rate_limit_reached_type: null,
  ...over,
});
const dayDir = (home, at = NOW) => {
  const d = new Date(at);
  const dir = path.join(
    home,
    'sessions',
    String(d.getFullYear()),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  );
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};

test('a Codex record: its windows by length, the plan, the credits; the shapes it does not have are null', () => {
  const info = codexRecordOf(JSON.parse(codexLine(codexLimits()).trim()));
  assert.deepEqual(info, {
    windows: [
      {
        id: 'seven_day',
        name: 'Weekly',
        minutes: 10080,
        used: 36,
        resetsAt: (seconds(NOW) + 6 * 86400 + 16 * 3600) * 1000,
        reached: false,
      },
    ],
    plan: 'Pro',
    credits: { balance: 62500, unlimited: false },
    reached: false,
  });
  // both windows, the five hours first as the newer versions write them; a reached one is said
  const both = codexRecordOf(
    codexLimits({
      primary: { used_percent: 100, window_minutes: 300, resets_at: seconds(NOW) + 3600 },
      secondary: { used_percent: 41.26, window_minutes: 10080, resets_at: seconds(NOW) + 86400 },
      rate_limit_reached_type: 'primary',
      plan_type: 'plus',
      credits: { has_credits: false, unlimited: false, balance: null },
    }),
  );
  assert.deepEqual(
    both.windows.map((w) => [w.id, w.name, w.used, w.reached]),
    [
      ['five_hour', '5-hour', 100, true],
      ['seven_day', 'Weekly', 41.3, false],
    ],
  );
  assert.deepEqual([both.plan, both.credits, both.reached], ['Plus', null, true]);
  assert.deepEqual(codexRecordOf(codexLimits({ credits: { has_credits: true, unlimited: true, balance: null } })).credits, {
    balance: null,
    unlimited: true,
  });
  // not a record: nothing is guessed
  assert.equal(codexRecordOf(null), null);
  assert.equal(codexRecordOf({ payload: { rate_limits: { primary: { used_percent: 'many' } } } }), null);
  assert.equal(codexRecordOf({ payload: { type: 'token_count', info: {} } }), null);
  assert.equal(codexRecordOf('{"rate_limits":{}}'), null);
});

test('the newest Codex record of the last days is read from the tail of its files; a malformed line is passed over', () => {
  const home = tmp();
  const dir = dayDir(home);
  const old = new Date(NOW - 3600 * 1000).toISOString();
  fs.writeFileSync(
    path.join(dir, 'rollout-a.jsonl'),
    `${JSON.stringify({ timestamp: old, type: 'session_meta', payload: { id: 'a', cwd: '/x' } })}\n` +
      codexLine(codexLimits({ primary: { used_percent: 30, window_minutes: 10080, resets_at: seconds(NOW) + 86400 } }), old) +
      codexLine(codexLimits({ primary: { used_percent: 35, window_minutes: 10080, resets_at: seconds(NOW) + 86400 } })) +
      '{"timestamp":"2026-12-26T19:31:00.000Z","type":"event_msg","payload":{"type":"token_count","rate_limits":{"primary":{"used_percent":99\n',
  );
  // a file without a record, and a file of a session begun yesterday that was written later
  fs.writeFileSync(
    path.join(dir, 'rollout-b.jsonl'),
    `${JSON.stringify({ timestamp: old, type: 'session_meta', payload: { id: 'b', cwd: '/y' } })}\n`,
  );
  const yesterday = dayDir(home, NOW - 86400 * 1000);
  const later = new Date(NOW + 60 * 1000).toISOString();
  fs.writeFileSync(
    path.join(yesterday, 'rollout-c.jsonl'),
    `${JSON.stringify({ timestamp: old, type: 'session_meta', payload: { id: 'c', cwd: '/z' } })}\n` +
      codexLine(codexLimits({ primary: { used_percent: 37, window_minutes: 10080, resets_at: seconds(NOW) + 86400 } }), later),
  );
  const got = readCodexRecord({ home, now: NOW });
  assert.equal(got.info.windows[0].used, 37);
  assert.equal(got.at, NOW + 60 * 1000);
  // a long file: the record is in its last bytes
  fs.writeFileSync(
    path.join(dir, 'rollout-d.jsonl'),
    `${'x'.repeat(200000)}\n${codexLine(codexLimits({ primary: { used_percent: 38, window_minutes: 300, resets_at: seconds(NOW) + 60 } }), new Date(NOW + 120 * 1000).toISOString())}`,
  );
  assert.equal(readCodexRecord({ home, now: NOW }).info.windows[0].used, 38);
  // nothing there
  assert.equal(readCodexRecord({ home: path.join(home, 'nowhere'), now: NOW }), null);
});

test('Claude Code’s own reports: the stream event with both windows, the one-window event, the status line, Anthropic’s answer', () => {
  const event = claudeEventOf({
    status: 'allowed',
    resetsAt: 1798136400,
    rateLimitType: 'five_hour',
    unifiedWindows: {
      five_hour: { utilization: 0.31, resetsAt: 1798136400, status: 'allowed' },
      seven_day: { utilization: 0.094, resetsAt: 1798264800, status: 'allowed' },
      seven_day_overage_included: { utilization: 0.17, resetsAt: 1798264800, status: 'allowed' },
    },
  });
  assert.deepEqual(
    event.windows.map((w) => [w.id, w.name, w.used, w.resetsAt, w.reached]),
    [
      ['five_hour', '5-hour', 31, 1798136400000, false],
      ['seven_day', 'Weekly', 9.4, 1798264800000, false],
    ],
  );
  assert.deepEqual(claudeEventOf({ status: 'rejected', rateLimitType: 'seven_day', utilization: 1, resetsAt: 1798264800 }), {
    windows: [{ id: 'seven_day', name: 'Weekly', minutes: 10080, used: 100, resetsAt: 1798264800000, reached: true }],
    reached: true,
  });
  // the shapes the older versions write (a refusal without a share): nothing is guessed
  assert.equal(claudeEventOf({ status: 'rejected', resetsAt: 1798297200, rateLimitType: 'seven_day_overage_included' }), null);
  assert.equal(claudeEventOf(null), null);
  assert.deepEqual(
    claudeStatusLineOf({
      model: { id: 'x' },
      rate_limits: {
        five_hour: { used_percentage: 23.5, resets_at: 1738425600 },
        seven_day: { used_percentage: 41.2, resets_at: 1738857600 },
      },
    }).windows.map((w) => [w.id, w.used, w.resetsAt]),
    [
      ['five_hour', 23.5, 1738425600000],
      ['seven_day', 41.2, 1738857600000],
    ],
  );
  assert.equal(claudeStatusLineOf({ model: { id: 'x' } }), null);
  assert.deepEqual(
    claudeUsageAnswerOf({
      five_hour: { utilization: 12, resets_at: '2026-12-27T01:00:00Z' },
      seven_day: { utilization: 24.4, resets_at: '2027-01-02T09:00:00Z' },
    }).windows.map((w) => [w.id, w.used, w.resetsAt]),
    [
      ['five_hour', 12, Date.UTC(2026, 11, 27, 1)],
      ['seven_day', 24.4, Date.UTC(2027, 0, 2, 9)],
    ],
  );
  assert.equal(claudeUsageAnswerOf({ error: 'nope' }), null);
});

test('the small words: a plan’s name, a window’s name, a moment the tools write, Cursor’s plan from its about', () => {
  assert.deepEqual(['pro', 'PLUS', 'ultra', 'team', 'Something Else', '', null].map(planName), [
    'Pro',
    'Plus',
    'Ultra',
    'Team',
    'Something else',
    null,
    null,
  ]);
  assert.deepEqual([300, 1440, 10080, 43200, 2880, 120, 45].map(windowName), [
    '5-hour',
    'Daily',
    'Weekly',
    'Monthly',
    '2-day',
    '2-hour',
    '45-minute',
  ]);
  assert.deepEqual([1798136400, 1798136400000, '1798136400', '2026-12-27T01:00:00Z', 'soon', 0, null].map(momentOf), [
    1798136400000,
    1798136400000,
    1798136400000,
    Date.UTC(2026, 11, 27, 1),
    null,
    null,
    null,
  ]);
  assert.equal(
    planOfAbout(
      'About Cursor CLI\n\nCLI Version         2026.12.23\nModel               Auto\nSubscription Tier   Pro\nOS                  darwin\n',
    ),
    'Pro',
  );
  assert.equal(planOfAbout('About Cursor CLI\nCLI Version 1\n'), null);
  assert.equal(planOfAbout(''), null);
});

test('read: one row per tool found, in order; a window past its reset is unknown; a tool that reports none says why', async () => {
  const codex = tmp();
  const claude = tmp();
  let now = NOW;
  const found = { claude: '/bin/claude', codex: '/bin/codex', 'cursor-agent': '/bin/cursor-agent', gemini: '/bin/gemini', opencode: null };
  const ran = [];
  const limits = createLimits({
    env: () => ({ ORKOSI_DESKTOP_CODEX_HOME: codex, ORKOSI_DESKTOP_CLAUDE_HOME: claude }),
    now: () => now,
    store: { get: () => undefined },
    searchPath: () => '/bin',
    which: (bin, searchPath) => (searchPath === '/bin' ? found[bin] : null),
    run: (file, args, opts, cb) => {
      ran.push([file, ...args]);
      cb(null, 'About Cursor CLI\n\nSubscription Tier   Pro\nUser Email          somebody@example.test\n', '');
    },
    fetch: () => assert.fail('nothing is asked of any address'),
    token: () => assert.fail('no sign-in is read'),
    platform: 'darwin',
  });

  // nothing written yet: every tool says so in words
  let read = await limits.read();
  assert.deepEqual(
    read.tools.map((t) => [t.tool, t.plan, t.windows.length, t.why]),
    [
      ['claude', null, 0, WHY.claude],
      ['codex', null, 0, WHY.codex],
      ['cursor', 'Pro', 0, WHY.cursor],
      ['gemini', null, 0, WHY.gemini],
    ],
  );
  assert.deepEqual(ran, [['/bin/cursor-agent', 'about']]);
  assert.deepEqual(read.tools[0].ask, { ...ASKS.claude, on: false, error: null, keychain: true });
  assert.deepEqual(read.tools[2].ask, { ...ASKS.cursor, on: false, error: null, keychain: true });

  // Codex wrote a record; Claude Code spoke on the stream of a chat and to a status line (the newer word wins)
  const dir = dayDir(codex);
  fs.writeFileSync(
    path.join(dir, 'rollout-a.jsonl'),
    `${JSON.stringify({ timestamp: new Date(NOW).toISOString(), type: 'session_meta', payload: { id: 'a', cwd: '/x' } })}\n${codexLine(codexLimits())}`,
  );
  assert.equal(
    limits.heard(
      {
        status: 'allowed',
        unifiedWindows: {
          five_hour: { utilization: 0.31, resetsAt: seconds(NOW) + 4 * 3600 },
          seven_day: { utilization: 0.09, resetsAt: seconds(NOW) + 2 * 86400 },
        },
      },
      NOW - 1000,
    ),
    true,
  );
  assert.equal(
    limits.heardStatusLine({ rate_limits: { five_hour: { used_percentage: 33, resets_at: seconds(NOW) + 4 * 3600 } } }, NOW),
    true,
  );
  assert.equal(limits.heardStatusLine({ model: {} }), false);
  now = NOW + 90 * 1000;
  read = await limits.read();
  const [c, x, cursor] = read.tools;
  assert.deepEqual(
    c.windows.map((w) => [w.id, w.used]),
    [
      ['five_hour', 33],
      ['seven_day', 9],
    ],
  );
  assert.deepEqual([c.readAt, c.source, c.why, c.plan], [NOW, 'claude', null, null]);
  assert.deepEqual([x.plan, x.credits, x.readAt, x.source, x.why], ['Pro', { balance: 62500, unlimited: false }, NOW, 'codex', null]);
  assert.deepEqual(
    x.windows.map((w) => [w.name, w.used]),
    [['Weekly', 36]],
  );
  assert.equal(cursor.plan, 'Pro');
  assert.equal(ran.length, 1); // Cursor's command is not run again within its pace

  // the five hours passed: that window is unknown, the week stays; Codex's whole record aged out
  now = NOW + 5 * 3600 * 1000;
  read = await limits.read();
  assert.deepEqual(
    read.tools[0].windows.map((w) => w.id),
    ['seven_day'],
  );
  assert.equal(read.tools[1].windows.length, 1);
  now = NOW + 8 * 86400 * 1000;
  read = await limits.read();
  assert.deepEqual([read.tools[0].windows, read.tools[0].why], [[], WHY.expired('Claude Code')]);
  assert.deepEqual([read.tools[1].windows, read.tools[1].why, read.tools[1].plan], [[], WHY.expired('Codex'), 'Pro']);
  // Cursor's command ran again at each read past its ten minutes; a refresh within the minute does not run it
  assert.equal(ran.length, 3);
  await limits.read({ fresh: true });
  assert.equal(ran.length, 3);
  now += 61 * 1000;
  await limits.read({ fresh: true });
  assert.equal(ran.length, 4);

  // Codex not on the path but with a record of its own (it runs inside another program): still a row
  found.codex = null;
  found.claude = null;
  found['cursor-agent'] = null;
  found.gemini = null;
  now = NOW + 60 * 1000;
  read = await limits.read();
  assert.deepEqual(
    read.tools.map((t) => t.tool),
    ['claude', 'codex'],
  );
});

test('Anthropic is asked only behind the switch, at a pace, with the sign-in given to that one host and kept nowhere', async () => {
  const codex = tmp();
  let now = NOW;
  let on = false;
  const calls = [];
  const tokens = [];
  let answer = {
    five_hour: { utilization: 24, resets_at: new Date(NOW + 3 * 3600 * 1000).toISOString() },
    seven_day: { utilization: 62.8, resets_at: new Date(NOW + 6 * 86400 * 1000).toISOString() },
  };
  let status = 200;
  const limits = createLimits({
    env: () => ({ ORKOSI_DESKTOP_CODEX_HOME: codex, ORKOSI_DESKTOP_CLAUDE_HOME: codex }),
    now: () => now,
    store: { get: (k) => (k === 'claudeUsageFromAnthropic' ? on : undefined) },
    searchPath: () => '/bin',
    which: (bin) => (bin === 'claude' ? '/bin/claude' : null),
    token: async () => {
      tokens.push('read');
      return 'sk-ant-oat01-secret';
    },
    fetch: async (url, init) => {
      calls.push({ url, auth: init.headers.Authorization, beta: init.headers['anthropic-beta'], method: init.method });
      return { ok: status === 200, status, json: async () => answer };
    },
    platform: 'linux',
  });
  let read = await limits.read({ fresh: true });
  assert.deepEqual([calls.length, tokens.length, read.tools[0].ask], [0, 0, { ...ASKS.claude, on: false, error: null, keychain: false }]);

  on = true;
  read = await limits.read();
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], {
    url: 'https://api.anthropic.com/api/oauth/usage',
    auth: 'Bearer sk-ant-oat01-secret',
    beta: 'oauth-2025-04-20',
    method: 'GET',
  });
  assert.deepEqual(
    read.tools[0].windows.map((w) => [w.id, w.used, w.resetsAt]),
    [
      ['five_hour', 24, NOW + 3 * 3600 * 1000],
      ['seven_day', 62.8, NOW + 6 * 86400 * 1000],
    ],
  );
  assert.deepEqual(
    [read.tools[0].source, read.tools[0].readAt, read.tools[0].ask],
    ['anthropic', NOW, { ...ASKS.claude, on: true, error: null, keychain: false }],
  );
  assert.ok(!JSON.stringify(read).includes('secret'), 'the token is in nothing that leaves');

  // within its pace nothing is asked again, not even on refresh within the minute; after the minute a refresh asks
  now = NOW + 30 * 1000;
  await limits.read();
  await limits.read({ fresh: true });
  assert.equal(calls.length, 1);
  now = NOW + 61 * 1000;
  await limits.read({ fresh: true });
  assert.equal(calls.length, 2);
  now = NOW + 4 * 60 * 1000;
  await limits.read();
  assert.equal(calls.length, 2);
  now = NOW + 7 * 60 * 1000;
  await limits.read();
  assert.equal(calls.length, 3);

  // a refusal is said in words, without the token, and the last good figure stays
  status = 401;
  now = NOW + 13 * 60 * 1000;
  read = await limits.read();
  assert.match(read.tools[0].ask.error, /did not accept the sign-in/);
  assert.equal(read.tools[0].windows.length, 2);
  // the sign-in could not be read at all
  status = 200;
  const refused = createLimits({
    env: () => ({ ORKOSI_DESKTOP_CODEX_HOME: codex, ORKOSI_DESKTOP_CLAUDE_HOME: codex }),
    now: () => now,
    store: { get: () => true },
    searchPath: () => '/bin',
    which: (bin) => (bin === 'claude' ? '/bin/claude' : null),
    token: async () => {
      throw new Error('The keychain did not let Orkosi read the sign-in Claude Code keeps, or there is none.');
    },
    fetch: () => assert.fail('not reached'),
  });
  read = await refused.read();
  assert.match(read.tools[0].ask.error, /keychain/);
  assert.equal(read.tools[0].why, WHY.claude);
});

test('the status line of a terminal started here: in the app’s own settings file unless the person has one, posted to the app', async () => {
  const dir = tmp();
  const files = installHookFiles(path.join(dir, 'hooks'), { platform: 'darwin', execPath: '/usr/bin/node' });
  const settings = JSON.parse(fs.readFileSync(files.claudeSettings, 'utf8'));
  assert.equal(files.statusLine, true);
  assert.equal(settings.statusLine.type, 'command');
  assert.match(settings.statusLine.command, /agent-statusline\.sh"$/);
  assert.match(fs.readFileSync(path.join(dir, 'hooks', 'agent-statusline.sh'), 'utf8'), /\/statusline"/);
  // the person's own status line stays theirs: none is added
  const home = path.join(dir, 'claude');
  fs.mkdirSync(home);
  assert.equal(hasOwnStatusLine(home), false);
  fs.writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ statusLine: { type: 'command', command: 'mine.sh' } }));
  assert.equal(hasOwnStatusLine(home), true);
  const theirs = installHookFiles(path.join(dir, 'hooks2'), { platform: 'darwin', execPath: '/usr/bin/node', ownStatusLine: true });
  assert.equal(theirs.statusLine, false);
  assert.equal(JSON.parse(fs.readFileSync(theirs.claudeSettings, 'utf8')).statusLine, undefined);
  assert.equal(installHookFiles(path.join(dir, 'hooks3'), { platform: 'win32', execPath: 'C:\\node.exe' }).statusLine, false);

  // the listener: a status line post reaches its own handler, with the same word and terminal
  const heard = [];
  const server = await createHookServer({
    onEvent: () => assert.fail('not an event'),
    onStatusLine: (terminal, payload) => heard.push([terminal, payload]),
  });
  try {
    const post = (p, headers = {}) =>
      fetch(`http://127.0.0.1:${server.port}${p}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${server.token}`, 'X-Orkosi-Terminal': 'term-1234', ...headers },
        body: JSON.stringify({ rate_limits: { five_hour: { used_percentage: 23.5, resets_at: 1738425600 } } }),
      });
    assert.equal((await post('/statusline')).status, 200);
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(heard, [['term-1234', { rate_limits: { five_hour: { used_percentage: 23.5, resets_at: 1738425600 } } }]]);
    assert.equal((await post('/statusline', { Authorization: 'Bearer wrong' })).status, 403);
  } finally {
    server.close();
  }
});

/** A signed token the way Cursor's are shaped: only its claims matter here (nobody checks the signature). */
const jwt = (claims) => `eyJhbGciOiJSUzI1NiJ9.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.sig`;
const CURSOR_ANSWER = {
  billingCycleStart: '2026-12-03T00:00:00.000Z',
  billingCycleEnd: '2027-01-03T00:00:00.000Z',
  membershipType: 'pro',
  isUnlimited: false,
  individualUsage: {
    plan: { enabled: true, used: 240, limit: 2000, totalPercentUsed: 12, autoPercentUsed: 9.5, apiPercentUsed: 31 },
    overall: null,
    onDemand: { enabled: false, used: 0, limit: 0, totalPercentUsed: 0 },
  },
};

test('Cursor’s answer: the plan’s share over the billing cycle and the plan; other shapes are null', () => {
  const info = cursorAnswerOf(CURSOR_ANSWER);
  assert.deepEqual(
    info.windows.map((w) => [w.id, w.name, w.used, w.minutes, w.resetsAt]),
    [['cycle', 'Monthly', 12, 31 * 1440, Date.UTC(2027, 0, 3)]],
  );
  assert.deepEqual([info.plan, info.unlimited, info.reached], ['Pro', false, false]);
  // a disabled plan pool gives way to the overall one; a share without a percent is used over limit
  const team = cursorAnswerOf({
    billingCycleStart: 1764720000,
    billingCycleEnd: 1767398400,
    membershipType: 'team',
    individualUsage: { plan: { enabled: false }, overall: { enabled: true, used: 500, limit: 1000 } },
  });
  assert.deepEqual(
    team.windows.map((w) => [w.id, w.used]),
    [['cycle', 50]],
  );
  assert.equal(team.plan, 'Team');
  // the current period alone
  const period = cursorAnswerOf({
    billingCycleStart: '2026-12-20T00:00:00Z',
    billingCycleEnd: '2026-12-27T00:00:00Z',
    planUsage: { totalPercentUsed: 100 },
  });
  assert.deepEqual([period.windows[0].name, period.windows[0].used, period.reached], ['Weekly', 100, true]);
  // unlimited: no window, said as such
  assert.deepEqual(cursorAnswerOf({ isUnlimited: true, membershipType: 'ultra' }), {
    windows: [],
    plan: 'Ultra',
    unlimited: true,
    reached: false,
  });
  // not an answer
  assert.equal(cursorAnswerOf({ error: 'Unauthorized' }), null);
  assert.equal(cursorAnswerOf('<!doctype html>'), null);
  assert.equal(cursorAnswerOf({ individualUsage: { plan: { totalPercentUsed: 'lots' } } }), null);
  assert.equal(cursorAnswerOf(null), null);
});

test('the sign-in Cursor Agent keeps: its file, else the keychain of a Mac; expired or strange ones are refused in words', async () => {
  const home = tmp();
  const env = { ORKOSI_DESKTOP_CURSOR_HOME: home };
  const good = jwt({ sub: 'auth0|user_1', exp: seconds(NOW) + 3600 });
  await assert.rejects(readCursorToken({ platform: 'linux', env, now: NOW }), /not signed in/);
  fs.writeFileSync(path.join(home, 'auth.json'), JSON.stringify({ accessToken: good }));
  assert.deepEqual(await readCursorToken({ platform: 'linux', env, now: NOW }), { token: good, subject: 'auth0|user_1' });
  // the file is read first on a Mac too: no keychain window when it holds the token
  const ran = [];
  const run = (file, args, opts, cb) => (ran.push([file, ...args]), cb(null, `${JSON.stringify({ accessToken: good })}\n`));
  assert.equal((await readCursorToken({ platform: 'darwin', env, run, now: NOW })).subject, 'auth0|user_1');
  assert.equal(ran.length, 0);
  // the newer CLI keeps it in the system's store: the keychain on a Mac (the item itself, or a JSON around it)
  fs.writeFileSync(path.join(home, 'auth.json'), JSON.stringify({ storedIn: 'os-secret-store' }));
  assert.equal((await readCursorToken({ platform: 'darwin', env, run, now: NOW })).token, good);
  assert.deepEqual(ran, [['security', 'find-generic-password', '-s', 'cursor-access-token', '-a', 'cursor-user', '-w']]);
  const raw = (file, args, opts, cb) => cb(null, `${good}\n`);
  assert.equal((await readCursorToken({ platform: 'darwin', env, run: raw, now: NOW })).token, good);
  await assert.rejects(readCursorToken({ platform: 'linux', env, now: NOW }), /secret store/);
  const denied = (file, args, opts, cb) => cb(new Error('User interaction is not allowed.'));
  await assert.rejects(readCursorToken({ platform: 'darwin', env, run: denied, now: NOW }), /keychain did not let/);
  // expired, or not a token with an account in it
  fs.writeFileSync(path.join(home, 'auth.json'), JSON.stringify({ accessToken: jwt({ sub: 'auth0|user_1', exp: seconds(NOW) - 1 }) }));
  await assert.rejects(readCursorToken({ platform: 'linux', env, now: NOW }), /expired/);
  fs.writeFileSync(path.join(home, 'auth.json'), JSON.stringify({ accessToken: 'not-a-token' }));
  await assert.rejects(readCursorToken({ platform: 'linux', env, now: NOW }), /not one this app can use/);
  fs.writeFileSync(path.join(home, 'auth.json'), '{broken');
  await assert.rejects(readCursorToken({ platform: 'linux', env, now: NOW }), /could not be read/);
  assert.equal(claimsOf('x'), null);

  // the call itself: Cursor's own host alone, the token as the cookie its site reads, nothing else about the person
  const calls = [];
  const fetch = async (url, init) => (
    calls.push({ url, init }),
    { ok: true, status: 200, text: async () => JSON.stringify(CURSOR_ANSWER) }
  );
  await askCursor({ token: good, subject: 'auth0|user_1', fetch });
  assert.equal(calls[0].url, 'https://cursor.com/api/usage-summary');
  assert.equal(calls[0].init.headers.Cookie, `WorkosCursorSessionToken=auth0%7Cuser_1%3A%3A${good}`);
  assert.equal(calls[0].init.headers.Authorization, undefined);
  assert.equal(calls[0].init.redirect, 'manual');
  await assert.rejects(
    askCursor({ token: good, subject: 'x', fetch: async () => ({ ok: false, status: 401, text: async () => '' }) }),
    /did not accept/,
  );
  await assert.rejects(
    askCursor({ token: good, subject: 'x', fetch: async () => ({ ok: false, status: 302, text: async () => '' }) }),
    /did not accept/,
  );
  await assert.rejects(
    askCursor({ token: good, subject: 'x', fetch: async () => ({ ok: true, status: 200, text: async () => '<!doctype html>' }) }),
    /not one this app can read/,
  );
});

test('Cursor is asked only behind its switch, paced; a refusal and a strange answer are words; the token reaches no log, setting or screen', async () => {
  const codex = tmp();
  let now = NOW;
  let on = false;
  const SECRET = jwt({ sub: 'auth0|user_1', exp: seconds(NOW) + 86400 });
  const calls = [];
  const logged = [];
  const stored = [];
  let answer = () => ({ ok: true, status: 200, text: async () => JSON.stringify(CURSOR_ANSWER) });
  const quiet = ['log', 'warn', 'error', 'info', 'debug'].map((k) => {
    const was = console[k];
    console[k] = (...a) => logged.push(a.map(String).join(' '));
    return () => (console[k] = was);
  });
  try {
    const limits = createLimits({
      env: () => ({ ORKOSI_DESKTOP_CODEX_HOME: codex, ORKOSI_DESKTOP_CLAUDE_HOME: codex }),
      now: () => now,
      store: {
        get: (k) => (k === 'cursorUsageFromCursor' ? on : undefined),
        set: (patch) => stored.push(JSON.stringify(patch)),
      },
      searchPath: () => '/bin',
      which: (bin) => (bin === 'cursor-agent' ? '/bin/cursor-agent' : null),
      run: (file, args, opts, cb) => cb(null, 'About Cursor CLI\n\nSubscription Tier   Pro\n'),
      cursorToken: async () => ({ token: SECRET, subject: 'auth0|user_1' }),
      fetch: async (url, init) => (calls.push({ url, cookie: init.headers.Cookie }), answer()),
      platform: 'darwin',
    });
    let read = await limits.read({ fresh: true });
    assert.deepEqual([calls.length, read.tools[0].windows, read.tools[0].why], [0, [], WHY.cursor]);
    assert.deepEqual(read.tools[0].ask, { ...ASKS.cursor, on: false, error: null, keychain: true });

    on = true;
    read = await limits.read();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://cursor.com/api/usage-summary');
    const [cursor] = read.tools;
    assert.deepEqual(
      cursor.windows.map((w) => [w.name, w.used]),
      [['Monthly', 12]],
    );
    assert.deepEqual(
      [cursor.plan, cursor.source, cursor.readAt, cursor.why, cursor.ask.on, cursor.ask.error],
      ['Pro', 'cursor-site', NOW, null, true, null],
    );
    // paced: nothing within five minutes, a refresh after a minute, then again after five
    now = NOW + 30 * 1000;
    await limits.read({ fresh: true });
    assert.equal(calls.length, 1);
    now = NOW + 61 * 1000;
    await limits.read({ fresh: true });
    assert.equal(calls.length, 2);
    now = NOW + 7 * 60 * 1000;
    await limits.read();
    assert.equal(calls.length, 3);
    // refused: said in words, the last good figure stays
    answer = () => ({ ok: false, status: 401, text: async () => '' });
    now = NOW + 13 * 60 * 1000;
    read = await limits.read();
    assert.match(read.tools[0].ask.error, /did not accept the sign-in/);
    assert.equal(read.tools[0].windows.length, 1);
    // a strange answer: the same
    answer = () => ({ ok: true, status: 200, text: async () => JSON.stringify({ hello: 'world' }) });
    now = NOW + 19 * 60 * 1000;
    read = await limits.read();
    assert.match(read.tools[0].ask.error, /named no plan use/);
    // off again: nothing asked, nothing shown from before, the plan from the tool's own command
    on = false;
    now = NOW + 30 * 60 * 1000;
    read = await limits.read();
    assert.deepEqual([calls.length, read.tools[0].windows, read.tools[0].plan, read.tools[0].ask.on], [5, [], 'Pro', false]);

    // the token went to the one call and nowhere else
    assert.ok(calls.every((c) => c.cookie.includes(SECRET)));
    assert.equal(logged.filter((l) => l.includes(SECRET)).length, 0, 'not logged');
    assert.equal(stored.filter((l) => l.includes(SECRET)).length, 0, 'not in a setting');
    assert.equal(stored.length, 0);
    assert.ok(!JSON.stringify(read).includes(SECRET), 'not in what the window gets');
    assert.ok(!JSON.stringify(read).includes('user_1'), 'nor the account');
  } finally {
    quiet.forEach((back) => back());
  }
});

test('switching Claude accounts hides the previous limits even when the previous chat keeps reporting', async () => {
  const env = {};
  const limits = createLimits({ env: () => env, which: (bin) => (bin === 'claude' ? '/bin/claude' : null) });
  const shown = async () => (await limits.read()).tools.find((row) => row.tool === 'claude').windows.map((w) => w.used);
  limits.heard({ rateLimitType: 'five_hour', utilization: 0.31 });
  assert.deepEqual(await shown(), [31]);
  env.ORKOSI_ACCOUNT_CLAUDE = 'work';
  assert.deepEqual(await shown(), []);
  limits.heard({ rateLimitType: 'five_hour', utilization: 0.4 });
  limits.heardStatusLine({ rate_limits: { seven_day: { used_percentage: 12 } } }, undefined, 'work');
  assert.deepEqual(await shown(), [12]);
  delete env.ORKOSI_ACCOUNT_CLAUDE;
  assert.deepEqual(await shown(), [40]);
});

test('missing usage metadata does not claim that a Claude subscription is signed out', async () => {
  for (const body of ['{}', 'invalid', '{"claudeAiOauth":{}}']) {
    const run = (_file, _args, _options, done) => done(null, body);
    await assert.rejects(readClaudeToken({ platform: 'darwin', run }), /Plan usage is unavailable.*Check sign-in.*\/usage/);
  }
});

test('a verified sign-in is said before any usage, for each tool alike; a key, a signed-out or an expired one is not', async () => {
  let t = 1_000_000;
  const env = {};
  const answers = {
    claude: { method: 'account', plan: 'max' },
    codex: { method: 'account', plan: null },
    cursor: { method: 'account', plan: 'Pro' },
  };
  const calls = [];
  const limits = createLimits({
    env: () => env,
    now: () => t,
    which: (bin) => `/bin/${bin}`,
    run: (_file, _args, _options, done) => done(new Error('no about')),
    signIn: async (tool, file, e, cwd) => {
      calls.push({ tool, dir: e.CLAUDE_CONFIG_DIR || null, cwd });
      return answers[tool];
    },
  });
  const rows = async (fresh = false) => Object.fromEntries((await limits.read({ fresh })).tools.map((r) => [r.tool, r]));
  let r = await rows();
  // the system default sign-in is named too, not only a named profile
  assert.deepEqual([r.claude.plan, r.claude.signedIn, r.claude.windows.length], ['Max', true, 0]);
  assert.match(r.claude.why, /^Signed in with Claude\. /);
  assert.deepEqual([r.codex.plan, r.codex.signedIn], [null, true]);
  assert.match(r.codex.why, /^Signed in with ChatGPT\. /);
  assert.deepEqual([r.cursor.plan, r.cursor.signedIn], ['Pro', true]);
  assert.match(r.cursor.why, /^Signed in with Cursor\. /);
  assert.equal(r.gemini.signedIn, false);

  // kept at the pace of a plan: a second look asks no tool again; a refresh does
  const asked = calls.length;
  await rows();
  assert.equal(calls.length, asked);
  answers.claude = { method: 'key', plan: 'max' }; // an API key never names a tier, whatever came with it
  answers.codex = { method: 'out', plan: null };
  answers.cursor = { method: 'unknown', plan: 'Pro' }; // an expired or unreadable sign-in
  r = await rows(true);
  assert.equal(calls.length, asked + 3);
  for (const id of ['claude', 'codex', 'cursor']) {
    assert.equal(r[id].signedIn, false, id);
    assert.equal(r[id].plan, null, id);
    assert.doesNotMatch(r[id].why, /Signed in/);
  }

  // another account is asked for itself, in its own folder, and never shows the previous one's tier
  answers.claude = { method: 'account', plan: 'pro' };
  env.ORKOSI_ACCOUNT_CLAUDE = '/accounts/work';
  env.CLAUDE_CONFIG_DIR = '/elsewhere';
  r = await rows();
  assert.deepEqual([r.claude.plan, r.claude.signedIn], ['Pro', true]);
  assert.deepEqual(calls.at(-1), { tool: 'claude', dir: '/accounts/work', cwd: '/accounts/work' });
  delete env.ORKOSI_ACCOUNT_CLAUDE;
  assert.equal((await rows()).claude.signedIn, false); // the default's own answer, still kept

  // signing out forgets what was kept for that account at once
  env.ORKOSI_ACCOUNT_CLAUDE = '/accounts/work';
  answers.claude = { method: 'out', plan: null };
  assert.equal((await rows()).claude.signedIn, true);
  limits.resetClaudeLogin('/accounts/work');
  r = await rows();
  assert.deepEqual([r.claude.plan, r.claude.signedIn], [null, false]);

  // a status command that fails is no sign-in, and usage that is heard still shows with the tier beside it
  answers.claude = { method: 'account', plan: 'team' };
  t += 11 * 60 * 1000;
  limits.heardStatusLine({ rate_limits: { five_hour: { used_percentage: 20 } } }, t, '/accounts/work');
  r = await rows();
  assert.deepEqual([r.claude.plan, r.claude.why, r.claude.windows[0].used], ['Team', null, 20]);
  const broken = createLimits({
    which: (bin) => (bin === 'claude' ? '/bin/claude' : null),
    signIn: async () => {
      throw new Error('spawn failed');
    },
  });
  assert.equal((await broken.read()).tools[0].signedIn, false);
});
