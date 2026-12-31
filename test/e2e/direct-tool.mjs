/**
 * direct-tool.mjs — a stand-in Claude Code for the chat of the app: a program named `claude` that speaks the lines
 * the real one speaks when it is driven without a terminal (one JSON object per line on stdin and stdout), so a run
 * spends nobody's subscription. Like the real one it keeps each conversation in a file of its own (under the folder
 * ORKOSI_DESKTOP_CLAUDE_HOME names). What it was started with is kept in `direct-starts.jsonl` beside its folder, and
 * what it was asked (a mode, a stop) in `direct-asked.jsonl`.
 *
 *   "… tests …"   asks leave to run a command (not with full access), then says what came of the answer
 *   "… which …"   asks a question with choices, then says what was chosen
 *   "… plan …"    proposes a plan and waits for the person's word
 *   "… slow …"    writes for a long time, until it is stopped
 *   "… helpers …" starts a helper of its own (its Task tool) and a command, lets both run for a few seconds, then answers
 *   "… wait …"    writes for a few seconds, then answers (a turn long enough to queue messages behind)
 *   "… todo …"    keeps a to-do list with its own to-do tool over three steps, then answers
 *   anything else is answered "You said: …", written a few words at a time
 * Each turn ends with the figures the real tool reports (usage, modelUsage with the context window, the cost so
 * far); its first line names the commands "/" offers, its first answer has their words.
 */
import fs from 'node:fs';
import path from 'node:path';

const SOURCE = String.raw`
const fs = require('node:fs');
const path = require('node:path');
if (process.argv[2] === '--version') {
  console.log('9.9.9 (stand-in)');
  process.exit(0);
}
// what the app asks before a task is taken (ready.js): the options the real one names in its help
if (process.argv[2] === '--help') {
  console.log('Usage: claude [options] [command] [prompt]\n\nOptions:\n  --mcp-config <configs...>  Load MCP servers\n  --settings <file-or-json>  Settings\n  --strict-mcp-config        Only --mcp-config servers\n  -c, --continue             Continue\n  -r, --resume [id]          Resume\n  -h, --help                 Help');
  process.exit(0);
}
const args = process.argv.slice(2);
const profile=process.env.ORKOSI_ACCOUNT_CLAUDE;
const loginFile=path.join(profile||path.join(__dirname,'..'),'claude-login-ok');
if (args.join(' ')==='auth logout'&&profile){fs.rmSync(loginFile,{force:true});process.exit(0)}
if (args.join(' ') === 'auth status --json') {
  const logged = fs.existsSync(loginFile);if(profile && !logged){console.log(JSON.stringify({loggedIn:false,configDirectory:profile}));process.exit(1)}
  console.log(JSON.stringify({ loggedIn:true, configDirectory:profile, authMethod:logged?'claude.ai':'api_key', apiProvider:'firstParty',subscriptionType:logged?'max':null,planTier:'max_20x',storedClaudeAiLogin:logged,analyticsDisabled:true,projectsDirectory:'/fixture',consoleProfileSignInOffered:true,consoleProfileSignInFirst:true,storedLoginOrganizationUuid:'fixture',email:'private-cli-output' }));
  process.exit(0);
}
if (args.join(' ') === 'login status') {
  const logged = fs.existsSync(path.join(__dirname, '..', 'codex-login-ok'));
  console.error(logged ? 'Logged in using ChatGPT' : 'Not logged in');
  process.exit(logged ? 0 : 1);
}
if (args.join(' ') === 'login') {
  fs.writeFileSync(path.join(__dirname, '..', 'codex-login-ok'), 'ok');
  process.exit(0);
}
if (args.join(' ') === 'auth login --claudeai') {
  if (fs.existsSync(path.join(__dirname, '..', 'deny-login'))) {
    console.error('private-cli-output');
    process.exit(1);
  }
  fs.writeFileSync(loginFile, 'ok');
  process.exit(0);
}
const after = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : null);
const notes = path.join(__dirname, '..');
const keep = (file, value) => fs.appendFileSync(path.join(notes, file), JSON.stringify(value) + '\n');
// --resume <id> --fork-session: like the real tool, the conversation goes on under a new id of the tool's own
// choosing, the first left as it was (its record is copied; the real one does the same)
const forked = args.includes('--resume') && args.includes('--fork-session');
const source = after('--resume') || after('--session-id') || 'none';
const session = forked ? require('node:crypto').randomUUID() : source;
keep('direct-starts.jsonl', {
  profile:profile ? process.env.CLAUDE_CONFIG_DIR : undefined,
  args,
  cwd: process.cwd(),
  resumed: args.includes('--resume'),
  forked,
  forkedFrom: forked ? source : null,
  session,
  // what must never reach a tool the app starts: a key of the app's own surroundings
  // the marks of another session of the tool must not arrive; the person's own sign-in settings do, as in a terminal
  leaked: ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT'].filter((name) => process.env[name]),
  own: ['ANTHROPIC_API_KEY'].filter((name) => process.env[name]),
});
if (process.env.STAND_IN_SIGNED_OUT === '1' && !fs.existsSync(path.join(notes, 'signed-in'))) {
  // a tool that is not signed in says so as the result of the first message
  process.stdin.setEncoding('utf8');
  let had = '';
  process.stdin.on('data', (chunk) => {
    had += chunk;
    if (!had.includes('"type":"user"')) return;
    console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: true, result: 'Not logged in · Please run /login', session_id: session }));
    had = '';
  });
  return;
}
let n = 0;
// like the real tool, it keeps the conversation in a file of its own, where the app looks for earlier conversations
const home = process.env.ORKOSI_DESKTOP_CLAUDE_HOME || null;
const record = home ? path.join(home, 'projects', process.cwd().replace(/[^a-zA-Z0-9]/g, '-'), session + '.jsonl') : null;
if (record) fs.mkdirSync(path.dirname(record), { recursive: true });
if (record && forked) {
  // the conversation so far: the source's record, found in any project folder (the real tool looks in every one)
  const projects = path.join(home, 'projects');
  const found = fs.existsSync(projects)
    ? fs
        .readdirSync(projects)
        .map((dir) => path.join(projects, dir, source + '.jsonl'))
        .find((file) => fs.existsSync(file))
    : null;
  fs.writeFileSync(record, found ? fs.readFileSync(found) : '');
}
const say = (line) => {
  if (record && (line.type === 'assistant' || line.type === 'user'))
    fs.appendFileSync(record, JSON.stringify({ ...line, timestamp: new Date().toISOString() }) + '\n');
  process.stdout.write(JSON.stringify(line) + '\n');
};
const id = () => 'm-' + process.pid + '-' + (n += 1); // never the id of an earlier run of the same conversation
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assistant = (content) =>
  say({
    type: 'assistant',
    uuid: id(),
    session_id: session,
    parent_tool_use_id: null,
    message: { role: 'assistant', model: 'stand-in-1', usage: { input_tokens: 1200, output_tokens: 300 }, content },
  });
const delta = (text) =>
  say({ type: 'stream_event', session_id: session, parent_tool_use_id: null, event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } } });
// like the real tool, before the result of a turn it says how much of the plan's windows is used (a share of 1)
const limits = () =>
  say({
    type: 'rate_limit_event',
    session_id: session,
    rate_limit_info: {
      status: 'allowed',
      resetsAt: Math.floor(Date.now() / 1000) + 4 * 3600 + 7 * 60,
      rateLimitType: 'five_hour',
      overageStatus: 'rejected',
      isUsingOverage: false,
      unifiedWindows: {
        five_hour: { utilization: 0.31, resetsAt: Math.floor(Date.now() / 1000) + 4 * 3600 + 7 * 60, status: 'allowed' },
        seven_day: { utilization: 0.09, resetsAt: Math.floor(Date.now() / 1000) + 2 * 86400 + 5 * 3600, status: 'allowed' },
      },
    },
  });
const result = (more = {}) => (
  limits(),
  say({
    type: 'result',
    subtype: 'success',
    is_error: false,
    result: 'done',
    total_cost_usd: Math.round(turns * 123) / 10000,
    usage: { input_tokens: 1200 * turns, cache_read_input_tokens: 400 * turns, cache_creation_input_tokens: 0, output_tokens: 300 * turns },
    modelUsage: { 'stand-in-1': { inputTokens: 1200 * turns, outputTokens: 300 * turns, costUSD: Math.round(turns * 123) / 10000, contextWindow: 200000 } },
    session_id: session,
    ...more,
  })
);
const waiting = new Map();
let asked = 0;
const leave = (tool_name, input, more = {}) =>
  new Promise((resolve) => {
    const request_id = 'ask-' + (asked += 1);
    waiting.set(request_id, resolve);
    say({ type: 'control_request', request_id, request: { subtype: 'can_use_tool', tool_name, input, tool_use_id: 'toolu_' + asked, ...more } });
  });
let stopped = false;
let told = false;
let turns = 0;
// the mode it holds: what it was started with (a computer whose settings refuse full access starts in the usual one)
let mode = process.env.STAND_IN_NO_FULL === '1' && after('--permission-mode') === 'bypassPermissions' ? 'default' : after('--permission-mode');

async function turn(text) {
  turns += 1;
  if (!told) {
    told = true;
    say({
      type: 'system',
      subtype: 'init',
      session_id: session,
      model: 'stand-in-1',
      permissionMode: after('--permission-mode'),
      apiKeySource: 'none',
      slash_commands: ['compact', 'clear', 'cost'],
    });
  }
  say({ type: 'user', uuid: id(), session_id: session, parent_tool_use_id: null, isReplay: true, message: { role: 'user', content: [{ type: 'text', text }] } });
  say({ type: 'stream_event', session_id: session, parent_tool_use_id: null, event: { type: 'message_start' } });
  // The guidance appended by Desktop can itself mention pages, tests or a plan.
  // Match fixture commands only in the request, but replay and echo the entire input.
  const request = text.split('\n\n## UI defaults v1\n', 1)[0];
  if (/tests/.test(request)) {
    const tool = 'toolu_run_' + (n + 1);
    assistant([
      { type: 'text', text: 'I will run the tests.' },
      { type: 'tool_use', id: tool, name: 'Bash', input: { command: 'npm test', description: 'Run the tests' } },
    ]);
    // with full access it asks nothing, as the real tool
    const answer = mode === 'bypassPermissions' ? { behavior: 'allow' } : await leave('Bash', { command: 'npm test', description: 'Run the tests' });
    if (answer.behavior === 'allow') {
      say({ type: 'user', uuid: id(), session_id: session, parent_tool_use_id: null, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tool, content: '3 tests passed' }] } });
      assistant([{ type: 'text', text: 'All **3 tests** pass.' }]);
    } else {
      say({ type: 'user', uuid: id(), session_id: session, parent_tool_use_id: null, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tool, is_error: true, content: answer.message || 'Refused.' }] } });
      assistant([{ type: 'text', text: 'I did not run them.' }]);
    }
    return result();
  }
  // a question with choices: like the real tool, the recommended one is first and its label ends in "(Recommended)";
  // "… which …" one choice of two, "… pages …" any of four, "… several …" two questions in one ask
  if (/which|pages|several/.test(request)) {
    const colour = {
      question: 'Which colour should the button have?',
      header: 'Colour',
      multiSelect: false,
      options: [
        { label: 'Blue (Recommended)', description: 'The colour of the brand' },
        { label: 'Green', description: 'The colour of the old site' },
      ],
    };
    const pages = {
      question: 'Which pages should the menu link to?',
      header: 'Pages',
      multiSelect: true,
      options: [
        { label: 'Home (Recommended)', description: 'The front page' },
        { label: 'Menu', description: 'The dishes and their prices' },
        { label: 'Contact', description: 'The address, the hours and a form' },
        { label: 'Blog', description: 'Not written yet' },
      ],
    };
    const payments = {
      question: 'How do you want to take payments?',
      header: 'Payments',
      multiSelect: false,
      options: [
        { label: 'Stripe Checkout (Recommended)', description: 'A hosted page: cards, Apple Pay and Google Pay, nothing to keep safe here' },
        { label: 'PayPal', description: 'Their buttons on the page' },
        { label: 'Bank transfer', description: 'An invoice with the account number' },
      ],
    };
    const questions = /several/.test(request) ? [payments, pages] : /pages/.test(request) ? [pages] : [colour];
    const answer = await leave('AskUserQuestion', { questions });
    const chosen = answer.behavior === 'allow' ? questions.map((q) => answer.updatedInput?.answers?.[q.question]).filter(Boolean).join(' and ') : null;
    assistant([{ type: 'text', text: chosen ? 'You chose: ' + chosen : 'No answer: ' + (answer.message || '') }]);
    return result();
  }
  if (/plan/.test(request)) {
    const answer = await leave('ExitPlanMode', { plan: '## The plan\n\n- Add the opening hours to the home page\n- Run the tests' });
    assistant([{ type: 'text', text: answer.behavior === 'allow' ? 'The plan was agreed: I start.' : 'I keep planning: ' + (answer.message || '') }]);
    return result();
  }
  if (/helpers/.test(request)) {
    // a helper of its own and a command, both open for a while: what the pill over the message box counts
    const helper = 'toolu_task_' + (n + 1);
    const cmd = 'toolu_cmd_' + (n + 2);
    assistant([
      { type: 'text', text: 'I will look with a helper and run the checks meanwhile.' },
      { type: 'tool_use', id: helper, name: 'Task', input: { description: 'Find the opening hours', prompt: 'Find where the opening hours are set', subagent_type: 'Explore' } },
      { type: 'tool_use', id: cmd, name: 'Bash', input: { command: 'npm run lint', description: 'Run the lint' } },
    ]);
    await sleep(Number(process.env.STAND_IN_HELPERS_MS || 6000));
    say({ type: 'user', uuid: id(), session_id: session, parent_tool_use_id: null, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: cmd, content: 'clean' }] } });
    say({ type: 'user', uuid: id(), session_id: session, parent_tool_use_id: null, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: helper, content: 'In server.mjs.' }] } });
    assistant([{ type: 'text', text: 'The hours are set in server.mjs; the lint is clean.' }]);
    return result();
  }
  if (/wait/.test(request)) {
    for (let i = 1; i <= 50; i += 1) {
      delta('moment ' + i + ' ');
      await sleep(100);
    }
    assistant([{ type: 'text', text: 'Done waiting: ' + text }]);
    return result();
  }
  if (/todo/.test(request)) {
    const steps = [
      ['in_progress', 'pending', 'pending'],
      ['completed', 'in_progress', 'pending'],
      ['completed', 'completed', 'in_progress'],
    ];
    const names = ['Read the home page', 'Add the opening hours', 'Run the tests'];
    for (let i = 0; i < steps.length; i += 1) {
      const tool = 'toolu_todo_' + (n + 1);
      const todos = names.map((content, k) => ({ content, status: steps[i][k], activeForm: content }));
      assistant([
        ...(i === 0 ? [{ type: 'text', text: 'I will plan the work.' }] : []),
        { type: 'tool_use', id: tool, name: 'TodoWrite', input: { todos } },
      ]);
      say({ type: 'user', uuid: id(), session_id: session, parent_tool_use_id: null, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tool, content: 'Todos have been modified successfully.' }] } });
      await sleep(700);
    }
    assistant([{ type: 'text', text: 'Two of three are done.' }]);
    return result();
  }
  if (/slow/.test(request)) {
    stopped = false;
    for (let i = 1; i <= 600 && !stopped; i += 1) {
      delta('step ' + i + ' ');
      await sleep(50);
    }
    return say({ type: 'result', subtype: 'error_during_execution', is_error: true, result: '', session_id: session });
  }
  const words = ('You said: ' + text).split(' ');
  for (const word of words) {
    delta(word + ' ');
    await sleep(15);
  }
  assistant([
    { type: 'thinking', thinking: 'A simple request.' },
    { type: 'text', text: 'You said: ' + text },
  ]);
  return result();
}

let rest = '';
let busy = Promise.resolve();
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  rest += chunk;
  let at;
  while ((at = rest.indexOf('\n')) >= 0) {
    const raw = rest.slice(0, at).trim();
    rest = rest.slice(at + 1);
    if (!raw) continue;
    const m = JSON.parse(raw);
    if (m.type === 'control_request') {
      const what = m.request?.subtype;
      if (what !== 'initialize' && what !== 'get_context_usage') keep('direct-asked.jsonl', m.request);
      if (what === 'get_context_usage') {
        // like the real tool, it says what it holds of the conversation and how much its model can hold
        say({
          type: 'control_response',
          response: { subtype: 'success', request_id: m.request_id, response: { totalTokens: 45000 + turns * 1500, rawMaxTokens: 200000, model: 'stand-in-1' } },
        });
        continue;
      }
      if (what === 'interrupt') stopped = true;
      // like the real tool, the first answer says which models it offers
      const models = [
        {
          value: 'default',
          displayName: 'Default (recommended)',
          description: 'Stand-in Large, for most work',
          supportsEffort: true,
          supportedEffortLevels: ['low', 'medium', 'high'],
          supportsFastMode: true,
        },
        { value: 'stand-in-small', displayName: 'Stand-in Small', description: 'Quick, for small things', supportsEffort: false },
      ];
      // like the real tool, it stops asking altogether only when it was started with the flag for it
      if (what === 'set_permission_mode' && m.request.mode === 'bypassPermissions' && !args.includes('--allow-dangerously-skip-permissions')) {
        say({
          type: 'control_response',
          response: { subtype: 'error', request_id: m.request_id, error: 'Cannot set permission mode to bypassPermissions because the session was not launched with --dangerously-skip-permissions' },
        });
        continue;
      }
      if (what === 'set_permission_mode') mode = m.request.mode;
      say({
        type: 'control_response',
        response: {
          subtype: 'success',
          request_id: m.request_id,
          response:
            what === 'initialize'
              ? {
                  models,
                  // like the real tool (2.1.358): its fast mode is shut over this channel, and it says why
                  fast_mode_state: 'off',
                  fast_mode_disabled_reason: 'sdk_opt_in_required',
                  current_permission_mode: mode,
                  commands: [
                    { name: 'compact', description: 'Clear conversation history but keep a summary in context', argumentHint: '<optional instructions>' },
                    { name: 'clear', description: 'Clear conversation history and free up context' },
                    { name: 'cost', description: 'Show the total cost and duration of the current session' },
                  ],
                }
              : {},
        },
      });
    } else if (m.type === 'control_response') {
      const resolve = waiting.get(m.response?.request_id);
      waiting.delete(m.response?.request_id);
      if (resolve) resolve(m.response?.response || {});
    } else if (m.type === 'user') {
      const text = (m.message?.content || []).map((c) => c.text || '').join('');
      busy = busy.then(() => turn(text));
    }
  }
});
process.stdin.on('end', () => process.exit(0));
`;

/**
 * Writes the stand-in as `<bin>/claude`, run by the node that runs the tests (on Windows as `<bin>/claude.cmd`, the
 * form of an npm-installed tool there, which the app runs through the command interpreter).
 * @param {string} bin @param {string} [name]
 */
export function writeDirectTool(bin, name = 'claude') {
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, `${name}.cjs`), SOURCE);
  if (process.platform === 'win32') {
    fs.writeFileSync(path.join(bin, `${name}.cmd`), `@echo off\r\n"${process.execPath}" "%~dp0${name}.cjs" %*\r\n`);
    return;
  }
  fs.writeFileSync(path.join(bin, name), `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/${name}.cjs" "$@"\n`, { mode: 0o755 });
}

/** What the stand-in kept: how it was started each time, and what the app asked of it. */
export function directNotes(bin) {
  const read = (file) => {
    try {
      return fs
        .readFileSync(path.join(bin, '..', file), 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line));
    } catch {
      return [];
    }
  };
  return { starts: read('direct-starts.jsonl'), asked: read('direct-asked.jsonl') };
}
