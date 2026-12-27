'use strict';

/**
 * ready.test.js — what a task built on this computer needs, read without Electron: every check passing and failing
 * with stand-in runners, the tool's help read for the options the app passes (and once per version), Node asked
 * for only when the product declares checks, the sign-in read only through the tool's own status command, the
 * hook command Claude Code gets on each system, and the keep-awake decision as a pure function.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { readiness, parseHelp, holdWanted } = require('../src/main/ready');
const { hookCommandOf, installHookFiles, HOOK_NODE_SCRIPT, CLAUDE_EVENTS } = require('../src/main/agent-hooks');
const { createAwake } = require('../src/main/awake');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-ready-test-'));

/** A help text shaped like the real `claude --help` of December 2026 (options wrapped, commands under a heading). */
const CLAUDE_HELP = `Usage: claude [options] [command] [prompt]

Claude Code - starts an interactive session by default, use -p/--print for
non-interactive output

Arguments:
  prompt                                Your prompt

Options:
  --add-dir <directories...>            More directories Claude can access
  --mcp-config <configs...>             Load MCP servers from JSON files or
                                        strings (space-separated)
  -c, --continue                        Continue the most recent conversation in
                                        the current directory
  -r, --resume [value]                  Resume a conversation
  --settings <file-or-json>             Settings file or JSON string to load
                                        more settings from
  --strict-mcp-config                   Only use built-in MCP servers and those
                                        from --mcp-config, ignoring all other
  -v, --version                         Output the version number
  -h, --help                            Display help for command

Commands:
  auth                                  Manage authentication
  mcp                                   Configure and manage MCP servers
  update                                Check for updates and install if
                                        available
`;
/** An older one, without --settings and --strict-mcp-config. */
const OLD_HELP = CLAUDE_HELP.split('\n')
  .filter((l) => !/--settings|--strict-mcp-config|more settings from|from --mcp-config, ignoring/.test(l))
  .join('\n');
const CODEX_HELP = `Codex CLI

Usage: codex [OPTIONS] [PROMPT]
       codex <COMMAND>

Commands:
  exec        Run Codex non-interactively [aliases: e]
  login       Manage login
  logout      Remove stored authentication credentials
  mcp         Model Context Protocol server
  resume      Resume a previous interactive session
  help        Print this message or the help of the given subcommand(s)

Options:
  -c, --config <key=value>  Override a configuration value
  -m, --model <MODEL>       Model the agent should use
  -h, --help                Print help
`;

const claude = (over = {}) => ({
  id: 'claude',
  name: 'Claude Code',
  path: '/usr/local/bin/claude',
  version: '2.1.354 (Claude Code)',
  docs: 'https://code.claude.com/docs/en/setup',
  install: 'curl -fsSL https://claude.ai/install.sh | bash',
  ...over,
});

/** A runner that answers from a table: `[args joined] → { code, stdout }`, and counts its calls. */
const runner = (table) => {
  const calls = [];
  const run = async (file, args) => {
    calls.push([file, ...args]);
    const key = args.join(' ');
    const said = table[key] || { code: 1, stdout: '', stderr: `unknown: ${key}`, failed: false };
    return { code: 0, stdout: '', stderr: '', failed: false, ...said };
  };
  return { run, calls };
};
const deps = (over = {}) => ({
  git: async () => 'git version 2.47.0',
  which: (bin) => (['node', 'npm'].includes(bin) ? `/usr/local/bin/${bin}` : null),
  declaredChecks: () => [],
  helpCache: new Map(),
  ...over,
});
const byId = (out) => Object.fromEntries(out.checks.map((c) => [c.id, c]));

test('a help text is read for its options and its commands, and a text that is no help is unread', () => {
  const help = parseHelp(CLAUDE_HELP);
  assert.equal(help.readable, true);
  for (const flag of ['--mcp-config', '--settings', '--strict-mcp-config', '--continue', '-c', '--resume', '-r'])
    assert.ok(help.flags.has(flag), flag);
  assert.deepEqual([...help.commands], ['auth', 'mcp', 'update']);
  const codex = parseHelp(CODEX_HELP);
  assert.ok(codex.flags.has('--config') && codex.flags.has('-c'));
  assert.ok(codex.commands.has('login') && codex.commands.has('resume') && codex.commands.has('exec'));
  assert.ok(!codex.commands.has('Options'), 'a heading is no command');
  assert.equal(parseHelp('STAND-IN TOOL started in tmp on\nbrief: ').readable, false);
  assert.equal(parseHelp('').readable, false);
});

test('everything there: every check passes, the tool is signed in, and nothing blocks', async () => {
  const { run, calls } = runner({
    '--help': { stdout: CLAUDE_HELP },
    'auth status --json': { code: 0, stdout: '{"loggedIn":true,"authMethod":"claude.ai"}\n' },
  });
  const out = await readiness(
    { tool: claude(), dir: '/p', elsewhere: null },
    deps({ run, declaredChecks: () => [{ dir: '.', script: 'lint' }] }),
  );
  assert.equal(out.blocked, false);
  assert.deepEqual(
    out.checks.map((c) => [c.id, c.ok]),
    [
      ['git', true],
      ['installed', true],
      ['flags', true],
      ['signedIn', true],
      ['node', true],
    ],
  );
  assert.deepEqual(calls, [
    ['/usr/local/bin/claude', '--help'],
    ['/usr/local/bin/claude', 'auth', 'status', '--json'],
  ]);
});

test('git missing blocks with its guide; the tool missing blocks with its install line; nothing is run', async () => {
  const { run, calls } = runner({});
  const out = await readiness({ tool: claude({ path: null, version: null }) }, deps({ run, git: async () => null }));
  assert.equal(out.blocked, true);
  const at = byId(out);
  assert.equal(at.git.ok, false);
  assert.equal(at.git.blocks, true);
  assert.deepEqual(at.git.fix, { guide: 'https://git-scm.com/downloads' });
  assert.equal(at.installed.ok, false);
  assert.match(at.installed.words, /Claude Code is not installed/);
  assert.equal(at.installed.fix.command, 'curl -fsSL https://claude.ai/install.sh | bash');
  assert.equal(at.flags, undefined, 'a tool that is not there is not asked anything');
  assert.deepEqual(calls, []);
  // no tool chosen at all
  const none = await readiness({ tool: null }, deps({ run }));
  assert.match(byId(none).installed.words, /A coding tool is not installed/);
});

test('an older tool: the options the app passes are missing from its help, the update command is named, and it blocks', async () => {
  const { run } = runner({ '--help': { stdout: OLD_HELP }, 'auth status --json': { code: 0, stdout: '{"loggedIn":true}' } });
  const out = await readiness({ tool: claude() }, deps({ run }));
  assert.equal(out.blocked, true);
  const flags = byId(out).flags;
  assert.equal(flags.ok, false);
  assert.equal(flags.blocks, true);
  assert.match(
    flags.words,
    /This Claude Code is older than Orkosi needs \(it does not know --settings, --strict-mcp-config\)\. Update it:$/,
  );
  assert.deepEqual(flags.fix, { command: 'claude update', guide: 'https://code.claude.com/docs/en/setup' });
});

test('the help is read once per version: cached by the version string, read again for another version', async () => {
  const helpCache = new Map();
  const { run, calls } = runner({ '--help': { stdout: CLAUDE_HELP }, 'auth status --json': { code: 0, stdout: '{"loggedIn":true}' } });
  await readiness({ tool: claude() }, deps({ run, helpCache }));
  await readiness({ tool: claude() }, deps({ run, helpCache }));
  assert.equal(calls.filter((c) => c[1] === '--help').length, 1, 'one read for one version');
  assert.equal(calls.filter((c) => c[1] === 'auth').length, 2, 'the sign-in is looked at each time');
  await readiness({ tool: claude({ version: '2.2.0 (Claude Code)' }) }, deps({ run, helpCache }));
  assert.equal(calls.filter((c) => c[1] === '--help').length, 2, 'another version: read again');
  await readiness({ tool: claude({ version: null }) }, deps({ run, helpCache }));
  assert.equal(calls.filter((c) => c[1] === '--help').length, 3, 'no version known: not cached');
  assert.deepEqual([...helpCache.keys()], ['claude@2.1.354 (Claude Code)', 'claude@2.2.0 (Claude Code)']);
});

test('a help that cannot be read does not block, and the sign-in is not asked for then', async () => {
  const { run, calls } = runner({ '--help': { stdout: 'STAND-IN TOOL started\n' } });
  const out = await readiness({ tool: claude() }, deps({ run }));
  assert.equal(out.blocked, false);
  const flags = byId(out).flags;
  assert.equal(flags.ok, false);
  assert.equal(flags.blocks, false);
  assert.match(flags.words, /could not read what this Claude Code accepts/);
  assert.equal(byId(out).signedIn, undefined);
  assert.equal(calls.length, 1);
});

test('signed in or not: only the tool’s own status command, read by its exit code and its JSON; unknown is said without blocking', async () => {
  const notSigned = runner({
    '--help': { stdout: CLAUDE_HELP },
    'auth status --json': { code: 1, stdout: '{"loggedIn":false,"authMethod":"none"}' },
  });
  let out = await readiness({ tool: claude() }, deps({ run: notSigned.run }));
  assert.equal(out.blocked, false, 'not signed in does not block: the tool asks in its own terminal');
  assert.equal(byId(out).signedIn.ok, false);
  assert.equal(byId(out).signedIn.words, 'Claude Code is not signed in. Open a terminal, run `claude` and sign in there.');
  // the JSON decides over the code when both are there
  const jsonSays = runner({ '--help': { stdout: CLAUDE_HELP }, 'auth status --json': { code: 0, stdout: '{"loggedIn":false}' } });
  out = await readiness({ tool: claude() }, deps({ run: jsonSays.run }));
  assert.equal(byId(out).signedIn.ok, false);
  // the command did not run at all (killed, no answer): nothing is known
  const silent = runner({ '--help': { stdout: CLAUDE_HELP }, 'auth status --json': { code: null, failed: true, stdout: '' } });
  out = await readiness({ tool: claude() }, deps({ run: silent.run }));
  assert.equal(byId(out).signedIn.ok, false);
  assert.equal(byId(out).signedIn.blocks, false);
  assert.match(byId(out).signedIn.words, /could not tell whether Claude Code is signed in/);
  // a help without the auth command: the check is left out, and nothing more is run
  const older = runner({ '--help': { stdout: CLAUDE_HELP.replace(/^ {2}auth .*\n/m, '') } });
  out = await readiness({ tool: claude() }, deps({ run: older.run }));
  assert.equal(byId(out).signedIn, undefined);
  assert.equal(older.calls.length, 1);
  assert.ok(
    older.calls.every((c) => !c.includes('-p') && !c.includes('--print')),
    'never a prompt, never a session',
  );
});

test('Codex: -c and resume looked for in its help, `codex login status` for the sign-in, `codex update` named', async () => {
  const codex = {
    id: 'codex',
    name: 'Codex',
    path: '/usr/local/bin/codex',
    version: 'codex-cli 0.80.0',
    docs: 'https://developers.openai.com/codex/cli',
  };
  const fine = runner({ '--help': { stdout: CODEX_HELP }, 'login status': { code: 0, stdout: 'Logged in using ChatGPT\n' } });
  let out = await readiness({ tool: codex }, deps({ run: fine.run }));
  assert.equal(byId(out).flags.ok, true);
  assert.equal(byId(out).signedIn.ok, true);
  assert.deepEqual(fine.calls[1], ['/usr/local/bin/codex', 'login', 'status']);
  const old = runner({
    '--help': { stdout: CODEX_HELP.replace(/^ {2}resume .*\n/m, '') },
    'login status': { code: 1, stdout: 'Not logged in\n' },
  });
  out = await readiness({ tool: codex }, deps({ run: old.run }));
  assert.equal(out.blocked, true);
  assert.match(byId(out).flags.words, /This Codex is older than Orkosi needs \(it does not know resume\)\. Update it:$/);
  assert.equal(byId(out).signedIn.words, 'Codex is not signed in. Open a terminal, run `codex` and sign in there.');
});

test('Node is asked for only when the product declares checks, and never blocks', async () => {
  const { run } = runner({ '--help': { stdout: CLAUDE_HELP }, 'auth status --json': { code: 0, stdout: '{"loggedIn":true}' } });
  const noNode = { which: () => null };
  let out = await readiness({ tool: claude(), dir: '/p' }, deps({ run, ...noNode, declaredChecks: () => [] }));
  assert.equal(byId(out).node, undefined, 'nothing declared: Node is not asked for');
  out = await readiness({ tool: claude(), dir: null }, deps({ run, ...noNode, declaredChecks: () => [{ dir: '.', script: 'lint' }] }));
  assert.equal(byId(out).node, undefined, 'no folder here yet: the declaration cannot be read');
  out = await readiness(
    { tool: claude(), dir: '/p' },
    deps({
      run,
      ...noNode,
      declaredChecks: (dir) =>
        dir === '/p'
          ? [
              { dir: '.', script: 'lint' },
              { dir: 'frontend', script: 'test' },
              { dir: '.', script: 'lint' },
            ]
          : [],
    }),
  );
  assert.equal(out.blocked, false);
  assert.equal(byId(out).node.ok, false);
  assert.equal(byId(out).node.blocks, false);
  assert.match(
    byId(out).node.words,
    /Node\.js is not on this computer\. The checks of this product \(npm run lint, npm run test\) need it/,
  );
  assert.deepEqual(byId(out).node.fix, { guide: 'https://nodejs.org/en/download' });
  // npm missing alone is the same want
  out = await readiness(
    { tool: claude(), dir: '/p' },
    deps({ run, which: (bin) => (bin === 'node' ? '/usr/bin/node' : null), declaredChecks: () => [{ dir: '.', script: 'lint' }] }),
  );
  assert.equal(byId(out).node.ok, false);
});

test('a task the same person took on another computer is said, with the tool named there, and does not block', async () => {
  const { run } = runner({ '--help': { stdout: CLAUDE_HELP }, 'auth status --json': { code: 0, stdout: '{"loggedIn":true}' } });
  const out = await readiness({ tool: claude(), elsewhere: { tool: 'Codex' } }, deps({ run }));
  assert.equal(out.blocked, false);
  const far = byId(out).elsewhere;
  assert.equal(far.blocks, false);
  assert.match(
    far.words,
    /^This task is also being built on another computer of yours with Codex\. Work that was not handed back there is not here/,
  );
  const unnamed = await readiness({ tool: claude(), elsewhere: {} }, deps({ run }));
  assert.match(byId(unnamed).elsewhere.words, /another computer of yours\. Work/);
});

test('the hook command Claude Code gets: sh on a Mac and Linux, PowerShell with the app’s own runtime on Windows', () => {
  const unix = {
    script: '/Users/ana/Library/Application Support/Orkosi/hooks/agent-hook.sh',
    nodeScript: '/x/agent-hook.js',
    execPath: '/Applications/Orkosi.app/Contents/MacOS/Orkosi',
  };
  assert.deepEqual(hookCommandOf({ platform: 'darwin', ...unix }), { command: `sh "${unix.script}"` });
  assert.deepEqual(hookCommandOf({ platform: 'linux', ...unix }), { command: `sh "${unix.script}"` });
  const win = hookCommandOf({
    platform: 'win32',
    script: 'C:\\Users\\Ana\\AppData\\Roaming\\Orkosi\\hooks\\agent-hook.sh',
    nodeScript: "C:\\Users\\Ana O'Neil\\AppData\\Roaming\\Orkosi\\hooks\\agent-hook.js",
    execPath: 'C:\\Users\\Ana\\AppData\\Local\\Programs\\Orkosi\\Orkosi.exe',
  });
  assert.equal(win.shell, 'powershell', 'chosen outright: Git Bash may not be there');
  assert.equal(
    win.command,
    "$env:ELECTRON_RUN_AS_NODE='1'; & 'C:\\Users\\Ana\\AppData\\Local\\Programs\\Orkosi\\Orkosi.exe' 'C:\\Users\\Ana O''Neil\\AppData\\Roaming\\Orkosi\\hooks\\agent-hook.js'",
  );
  assert.doesNotMatch(win.command, /\bsh\b|curl/, 'nothing of a Unix shell is assumed on Windows');
});

test('the hook files written per system: the settings carry the right command, and the Node script posts what the shell script posts', () => {
  for (const platform of ['darwin', 'linux']) {
    const files = installHookFiles(path.join(tmp(), 'hooks'), { platform, execPath: '/app/Orkosi' });
    const settings = JSON.parse(fs.readFileSync(files.claudeSettings, 'utf8'));
    assert.deepEqual(Object.keys(settings.hooks), [...CLAUDE_EVENTS]);
    assert.deepEqual(settings.hooks.Stop[0].hooks[0], { type: 'command', command: `sh ${JSON.stringify(files.script)}`, timeout: 5 });
    assert.equal(files.hookCommand, `sh ${JSON.stringify(files.script)}`);
    assert.ok(fs.existsSync(files.nodeScript));
  }
  const win = installHookFiles(path.join(tmp(), 'hooks'), { platform: 'win32', execPath: 'C:\\Orkosi\\Orkosi.exe' });
  const settings = JSON.parse(fs.readFileSync(win.claudeSettings, 'utf8'));
  const entry = settings.hooks.PreToolUse[0].hooks[0];
  assert.equal(entry.shell, 'powershell');
  assert.equal(entry.command, `$env:ELECTRON_RUN_AS_NODE='1'; & 'C:\\Orkosi\\Orkosi.exe' '${win.nodeScript.replace(/'/g, "''")}'`);
  assert.equal(settings.hooks.PreToolUse[0].matcher, '*');
  assert.equal(fs.readFileSync(win.nodeScript, 'utf8'), HOOK_NODE_SCRIPT);
  // the Node script is valid JavaScript that leaves quietly without the app's port
  new Function(HOOK_NODE_SCRIPT); // the script is valid JavaScript
  assert.match(HOOK_NODE_SCRIPT, /ORKOSI_HOOK_PORT[\s\S]*ORKOSI_HOOK_TOKEN[\s\S]*X-Orkosi-Terminal/);
  assert.match(HOOK_NODE_SCRIPT, /process\.argv\[process\.argv\.length - 1\]/, 'Codex’s notify gives the event as the last argument');
});

test('the Node hook script posts a stdin event to the app, and ends well without the app', async (t) => {
  const { createHookServer } = require('../src/main/agent-hooks');
  const got = [];
  const server = await createHookServer({ onEvent: (terminalId, payload) => got.push([terminalId, payload.hook_event_name]) });
  t.after(() => server.close());
  const dir = tmp();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const files = installHookFiles(path.join(dir, 'hooks'), { platform: 'win32', execPath: process.execPath });
  const { execFile } = require('node:child_process');
  const env = {
    ...process.env,
    ORKOSI_HOOK_PORT: String(server.port),
    ORKOSI_HOOK_TOKEN: server.token,
    ORKOSI_TERMINAL_ID: 'term-0001-abcd',
  };
  // Keep the server responsive while the command posts. A synchronous child would
  // block the server until the hook had already timed out.
  const run = (file, args, data = '', vars = env) =>
    new Promise((resolve, reject) => {
      const child = execFile(file, args, { env: vars, timeout: 10000 }, (err) => (err ? reject(err) : resolve()));
      child.stdin.end(data);
    });
  await run(process.execPath, [files.nodeScript], '{"hook_event_name":"Stop"}');
  await run(process.execPath, [files.nodeScript, '{"type":"agent-turn-complete"}']);
  assert.deepEqual(got, [
    ['term-0001-abcd', 'Stop'],
    ['term-0001-abcd', undefined],
  ]);
  if (process.platform === 'win32') {
    // Exercise the entry actually handed to Claude Code, including a space and apostrophe.
    const windows = installHookFiles(path.join(dir, "O'Neil hooks"), { execPath: process.execPath });
    const settings = JSON.parse(fs.readFileSync(windows.claudeSettings, 'utf8'));
    const hook = settings.hooks.UserPromptSubmit[0].hooks[0];
    assert.equal(hook.shell, 'powershell');
    await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', hook.command], '{"hook_event_name":"UserPromptSubmit"}');
    assert.deepEqual(got[2], ['term-0001-abcd', 'UserPromptSubmit']);
  }
  // no port: nothing is posted, exit 0
  const count = got.length;
  await run(process.execPath, [files.nodeScript], '{}', { ...env, ORKOSI_HOOK_PORT: '' });
  assert.equal(got.length, count);
});

test('the keep-awake decision: a task being built holds unless turned off; any tool holds only when asked for', () => {
  assert.equal(holdWanted({ tasksWorking: 1 }), true, 'on by default while a task is built');
  assert.equal(holdWanted({ working: 1, tasksWorking: 0 }), false, 'a plain folder does not hold by default');
  assert.equal(holdWanted({ working: 0, tasksWorking: 0 }), false, 'nothing running: nothing held');
  assert.equal(holdWanted({ tasks: false, tasksWorking: 2 }), false, 'turned off in Settings');
  assert.equal(holdWanted({ always: true, working: 1, tasksWorking: 0 }), true, 'the existing choice keeps working');
  assert.equal(holdWanted({ always: true, tasks: false, working: 1, tasksWorking: 1 }), true);
  assert.equal(holdWanted({ always: true, working: 0 }), false);
});

test('the hold follows a tool at work in a task’s folder, and is given back when it waits or ends', () => {
  const started = new Set();
  let next = 0;
  const blocker = {
    start: () => (started.add((next += 1)), next),
    stop: (id) => started.delete(id),
    isStarted: (id) => started.has(id),
  };
  let tasksWorking = 0;
  let tasksWanted = true;
  const awake = createAwake({
    blocker,
    wanted: () => false,
    working: () => 1,
    tasksWanted: () => tasksWanted,
    tasksWorking: () => tasksWorking,
  });
  assert.equal(awake.look(), false, 'a tool in a plain folder: not held');
  tasksWorking = 1;
  assert.equal(awake.look(), true, 'a task being built: held');
  tasksWorking = 0;
  assert.equal(awake.look(), false, 'the tool waits for the person: given back');
  tasksWorking = 1;
  awake.look();
  tasksWanted = false;
  assert.equal(awake.look(), false, 'turned off in Settings while it works: given back');
  assert.equal(started.size, 0);
});

test('the steps screen: the tool step is done only when nothing blocks a take, and waits for the reading', async () => {
  const { stepsOf } = await import('../src/renderer/src/worklist.js');
  const base = {
    state: { signedIn: true, connected: true },
    tools: { git: 'git version 2.47.0', agents: [] },
    agents: [{ id: 'claude' }],
    products: [],
    workspaces: [],
    built: false,
  };
  const tool = (input) => stepsOf(input).find((s) => s.id === 'tool');
  assert.deepEqual(
    [tool({ ...base, ready: null }).done, tool({ ...base, ready: null }).known],
    [false, false],
    'a tool found, its readiness not read yet: still looking',
  );
  assert.deepEqual([tool(base).done, tool(base).known], [true, true], 'nothing read for this screen: the tools’ list decides, as before');
  assert.deepEqual(
    [tool({ ...base, ready: { checks: [], blocked: false } }).done, tool({ ...base, ready: { checks: [], blocked: false } }).known],
    [true, true],
  );
  assert.equal(
    tool({ ...base, ready: { checks: [{ id: 'flags', ok: false, blocks: true }], blocked: true } }).done,
    false,
    'too old: not done',
  );
  assert.equal(
    tool({ ...base, ready: { checks: [{ id: 'signedIn', ok: false, blocks: false }], blocked: false } }).done,
    true,
    'not signed in does not hold the step',
  );
  assert.deepEqual(
    [tool({ ...base, agents: [], ready: null }).done, tool({ ...base, agents: [], ready: null }).known],
    [false, true],
    'no tool at all: known, not done',
  );
});
