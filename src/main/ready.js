'use strict';

/**
 * ready.js — what a task built on this computer needs before it is taken, checked against the computer as it is:
 * git, the chosen coding tool, whether that tool understands what the app starts it with, Node for the checks a
 * product declares, and whether the tool is signed in. One list, read by the steps screen (Welcome.jsx) and by the
 * take itself (Build.jsx): each line says what is missing and how it is fixed.
 *
 * Nothing here spends anything or touches the tool's sign-in: the tool is asked for `--help` and `--version`
 * (once per version), and for its sign-in only through the command its own documentation gives for that
 * (`claude auth status`, `codex login status`), which makes no model call. Its credential files are never read.
 */

const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

/**
 * What the app passes to each tool it was run with here (agents.js `args` and `draft`), so a tool that does not
 * name one of them in its own help is older than the app needs. `update`: the command the tool's documentation
 * gives (Claude Code: code.claude.com/docs/en/cli-reference "claude update"; Codex: developers.openai.com/codex,
 * "codex update"). `auth`: the documented command that reports the sign-in state without a model call, run only
 * when the help lists its command (`when`), and read by its exit code (0: signed in) and, for Claude Code, the
 * `loggedIn` field of its JSON.
 */
const KNOWN = Object.freeze({
  claude: {
    flags: ['--mcp-config', '--settings', '--strict-mcp-config', '--continue', '--resume'],
    update: 'claude update',
    auth: { when: 'auth', args: ['auth', 'status', '--json'], signIn: 'Open a terminal, run `claude` and sign in there.' },
  },
  codex: {
    flags: ['--config', 'resume'],
    update: 'codex update',
    auth: { when: 'login', args: ['login', 'status'], signIn: 'Open a terminal, run `codex` and sign in there.' },
  },
  gemini: { flags: ['--prompt-interactive', '--resume'], update: null, auth: null },
  cursor: { flags: ['--continue'], update: null, auth: null },
  opencode: { flags: ['--prompt', '--continue'], update: null, auth: null },
});

const NODE_GUIDE = 'https://nodejs.org/en/download';
const GIT_GUIDE = 'https://git-scm.com/downloads';

/**
 * What a help text names: its options (`--settings`, `-c`) and its commands (the first word of each line under
 * "Commands:"). A text that looks like no help at all (no "Usage"/"Options"/"Commands" and no option) is unread.
 * @param {string} text @returns {{ readable: boolean, flags: Set<string>, commands: Set<string> }}
 */
function parseHelp(text) {
  const help = String(text || '');
  const flags = new Set();
  for (const m of help.matchAll(/(?<![\w-])(--?[A-Za-z][\w-]*)/g)) flags.add(m[1]);
  const commands = new Set();
  const lines = help.split('\n');
  let inCommands = false;
  for (const line of lines) {
    if (/^\s*commands?:/i.test(line)) {
      inCommands = true;
      continue;
    }
    if (/^\S/.test(line) && inCommands) inCommands = false; // the next heading
    const m = inCommands ? /^\s{1,8}([a-z][\w-]*)(?=\s|$)/.exec(line) : null;
    if (m) commands.add(m[1]);
  }
  const readable = /usage|options|commands/i.test(help) && flags.size > 0;
  return { readable, flags, commands };
}

/** Whether a help names a flag (`--x`) or a command (`x`). */
const names = (help, item) => (item.startsWith('-') ? help.flags.has(item) : help.commands.has(item));

/** Runs a program for its words: `{ code, stdout, stderr }`, never a throw; `code` null when it did not run. */
function defaultRun(file, args, { env, cwd, timeout = 8000 } = {}) {
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      { timeout, env, cwd, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, shell: process.platform === 'win32' },
      (err, stdout, stderr) => {
        const code = err ? (typeof (/** @type {any} */ (err).code) === 'number' ? /** @type {any} */ (err).code : null) : 0;
        resolve({ code, stdout: String(stdout || ''), stderr: String(stderr || ''), failed: Boolean(err) && code === null });
      },
    );
  });
}

/**
 * The checks, in the order they are shown. Each `{ id, ok, blocks, words, fix }`; `fix` is `{ command }` to copy,
 * `{ guide }` to open in the browser, or null. A check whose answer cannot be known is said without blocking.
 *
 * @param {{ tool: { id: string, name: string, path: string|null, version: string|null, install?: string|null, docs?: string|null } | null,
 *   dir?: string|null, elsewhere?: { tool?: string|null } | null }} what
 *   `tool`: the chosen coding tool as detectAgents() describes it (null: none chosen); `dir`: the folder of the
 *   task or of the product's clone when it is on this computer already; `elsewhere`: the task is with this person
 *   on another computer (the server's `built_by`), with the tool named there.
 * @param {{ git: () => Promise<string|null>, which: (bin: string) => string|null, declaredChecks: (dir: string) => { dir: string, script: string }[],
 *   run?: typeof defaultRun, env?: NodeJS.ProcessEnv, helpCache?: Map<string, any>, now?: () => number }} deps
 * @returns {Promise<{ checks: Array<{ id: string, ok: boolean, blocks: boolean, words: string, fix: { command?: string, guide?: string } | null }>, blocked: boolean }>}
 */
async function readiness({ tool, dir = null, elsewhere = null }, deps) {
  const { git, which, declaredChecks, run = defaultRun, env, helpCache = HELP_CACHE } = deps;
  const checks = [];
  const say = (id, ok, words, { blocks = true, fix = null } = {}) => checks.push({ id, ok, blocks, words, fix });

  // git: the code of a product is downloaded and sent back with it
  const gitVersion = await git().catch(() => null);
  say(
    'git',
    Boolean(gitVersion),
    gitVersion ? 'git is on this computer.' : 'git is not installed. The code of a product is downloaded and sent back with it.',
    {
      fix: gitVersion ? null : { guide: GIT_GUIDE },
    },
  );

  // the coding tool itself
  if (!tool || !tool.path) {
    const name = tool?.name || 'A coding tool';
    say('installed', false, `${name} is not installed on this computer.`, {
      fix: tool?.install ? { command: tool.install, guide: tool.docs || null } : tool?.docs ? { guide: tool.docs } : null,
    });
  } else {
    say('installed', true, `${tool.name} is on this computer.`);
    const known = KNOWN[tool.id] || null;
    // what the tool understands, read from its own help once per version
    let help = null;
    if (known) {
      const key = tool.version ? `${tool.id}@${tool.version}` : null;
      help = key && helpCache.has(key) ? helpCache.get(key) : null;
      if (!help) {
        const out = await run(tool.path, ['--help'], { env, cwd: scratchDir() });
        help = parseHelp(`${out.stdout}\n${out.stderr}`);
        if (key && help.readable) helpCache.set(key, help);
      }
      if (help.readable) {
        const missing = known.flags.filter((flag) => !names(help, flag));
        say(
          'flags',
          missing.length === 0,
          missing.length === 0
            ? `${tool.name} understands what Orkosi starts it with.`
            : `This ${tool.name} is older than Orkosi needs (it does not know ${missing.join(', ')}). Update it${known.update ? ':' : ' the way its guide says.'}`,
          {
            fix:
              missing.length === 0
                ? null
                : known.update
                  ? { command: known.update, guide: tool.docs || null }
                  : tool.docs
                    ? { guide: tool.docs }
                    : null,
          },
        );
      } else {
        say(
          'flags',
          false,
          `Orkosi could not read what this ${tool.name} accepts (its help said nothing it knows). You can go on; the tool says itself when an option is unknown.`,
          {
            blocks: false,
          },
        );
      }
    }
    // signed in or not: only through the tool's own documented status command, which makes no model call
    if (known?.auth && help?.readable && help.commands.has(known.auth.when)) {
      const out = await run(tool.path, known.auth.args, { env, cwd: scratchDir(), timeout: 15000 });
      let signedIn = null; // unknown
      if (out.code === 0) signedIn = true;
      else if (out.code !== null && !out.failed) signedIn = false;
      if (tool.id === 'claude' && out.stdout.trim().startsWith('{')) {
        try {
          const json = JSON.parse(out.stdout);
          if (typeof json.loggedIn === 'boolean') signedIn = json.loggedIn;
        } catch {
          /* the exit code decides */
        }
      }
      if (signedIn === true) say('signedIn', true, `${tool.name} is signed in.`);
      else if (signedIn === false) say('signedIn', false, `${tool.name} is not signed in. ${known.auth.signIn}`, { blocks: false });
      else
        say('signedIn', false, `Orkosi could not tell whether ${tool.name} is signed in. If it is not, it asks you in its own terminal.`, {
          blocks: false,
        });
    }
  }

  // Node and npm, when the product declares checks: they are `npm run …`, which the tool cannot run without Node
  const declared = dir ? declaredChecks(dir) : [];
  if (declared.length) {
    const node = which('node');
    const npm = which('npm');
    const commands = [...new Set(declared.map((c) => `npm run ${c.script}`))].slice(0, 3).join(', ');
    say(
      'node',
      Boolean(node && npm),
      node && npm
        ? 'Node.js is on this computer for the checks of this product.'
        : `Node.js is not on this computer. The checks of this product (${commands}) need it; without it the tool cannot run them before the hand-back.`,
      { blocks: false, fix: node && npm ? null : { guide: NODE_GUIDE } },
    );
  }

  // the same person took this task on another computer already
  if (elsewhere) {
    const withTool = elsewhere.tool ? ` with ${elsewhere.tool}` : '';
    say(
      'elsewhere',
      false,
      `This task is also being built on another computer of yours${withTool}. Work that was not handed back there is not here, and the two could diverge. Hand it back there first, or go on here.`,
      { blocks: false },
    );
  }

  return { checks, blocked: checks.some((c) => !c.ok && c.blocks) };
}

/** A tool asked for its help is run in a folder of nothing, never in a repository. */
let scratch = null;
function scratchDir() {
  if (scratch && fs.existsSync(scratch)) return scratch;
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-ready-'));
  return scratch;
}

/** The help of each tool version read in this run of the app. */
const HELP_CACHE = new Map();

/**
 * Whether the computer is to be kept awake: a pure reading of the two switches and of what works now.
 * `always`: the Settings switch "while a coding tool works" (any folder); `tasks`: "while a task is being built"
 * (on unless turned off); `working`: coding tools at work; `tasksWorking`: those of them in a task's folder.
 */
function holdWanted({ always = false, tasks = true, working = 0, tasksWorking = 0 }) {
  if (always && working > 0) return true;
  return tasks && tasksWorking > 0;
}

module.exports = { readiness, parseHelp, holdWanted, KNOWN, HELP_CACHE };
