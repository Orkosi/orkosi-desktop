'use strict';

/**
 * orchestrate.js — one coding tool hands parts of its work to others, each in a branch and folder of its own, and
 * reads what they came to. The tool asks with a command in its own terminal (`orkosi-desktop start …`); the command
 * is a few lines of shell that post to the app's loopback listener (the one the tool's own reports go to), carrying
 * the word only this app's terminals hold and the name of the terminal it came from.
 *
 * What it may do is what the person does with the New branch button and a tool's Start button, for the project of
 * the terminal that asks and nothing else: a branch in a folder of its own, a tool started there on a message, a
 * line said to it, its state and last words read. It never removes, commits, pushes or merges anything.
 *
 * The idea (a command-line tool inside the app's terminals that starts worker agents in their own workspaces) is
 * Orca's (https://github.com/stablyai/orca, "Orchestrate Agents", MIT License, Copyright (c) 2026 Lovecast Inc.);
 * the commands, their words and this code are Orkosi's own.
 */

const fs = require('node:fs');
const path = require('node:path');
const { setupInvocation } = require('./setup');

const COMMAND = 'orkosi-desktop';
const MOST_AT_WORK = 6; // tools started this way that may be running at one time
const WAIT_MOST_S = 100;

// Form fields travel to curl over stdin. Windows curl can convert non-ASCII command-line arguments to the local code page.
const COMMAND_SCRIPT = `#!/bin/sh
# Orkosi for desktop: lets the coding tool in this terminal start others in folders of their own. Safe to delete.
if [ -z "$ORKOSI_HOOK_PORT" ] || [ -z "$ORKOSI_TERMINAL_ID" ]; then
  echo "${COMMAND}: this terminal was not started by Orkosi for desktop." >&2
  exit 2
fi
cwd=$PWD
if [ -x /usr/bin/cygpath.exe ]; then
  cwd=$(/usr/bin/cygpath.exe -w "$PWD") || exit 2
fi
# The listener reads URLSearchParams. Preserve every byte except form delimiters and escape characters.
# The extra line ending lets awk tell a final newline in a message from the end of that message.
field() {
  printf '%s\\n' "$1" | LC_ALL=C awk '
    NR > 1 { printf "%%0A" }
    { gsub(/%/, "%25"); gsub(/[+]/, "%2B"); gsub(/&/, "%26"); printf "%s", $0 }
  '
}
form() {
  printf 'cwd='
  field "$cwd" || return 1
  if [ "$1" = integration ]; then
    printf '&a=integration&a='
    field "$ORKOSI_TASK_ACCESS" || return 1
    shift
  fi
  for a do
    printf '&a='
    field "$a" || return 1
  done
}
body=$(form "$@") || exit 2
out=$(printf '%s' "$body" | curl -s --connect-timeout 2 --max-time 130 -w '\\n%{http_code}' -X POST \\
  -H "Authorization: Bearer $ORKOSI_HOOK_TOKEN" -H "X-Orkosi-Terminal: $ORKOSI_TERMINAL_ID" \\
  --data-binary @- "http://127.0.0.1:$ORKOSI_HOOK_PORT/do" 2>/dev/null)
if [ $? -ne 0 ]; then
  echo "${COMMAND}: Orkosi for desktop does not answer. Is the app open?" >&2
  exit 2
fi
code=$(printf '%s' "$out" | tail -n 1)
printf '%s\\n' "$out" | sed '$d'
[ "$code" = "200" ]
`;

const GUIDE = `${COMMAND} — hand parts of your work to other coding tools, each in a branch and folder of its own.

  ${COMMAND} list
      The folders of this project and what the tool in each is doing.
  ${COMMAND} start <branch> [--from <branch-or-commit>] [--tool <tool>] <message>
      Makes the branch in a folder of its own (from where this folder is now, unless --from) and starts a coding
      tool there on the message. The tool is the one you are, unless --tool names another (claude, codex, gemini,
      cursor, opencode: the ones installed on this computer).
  ${COMMAND} wait <branch> [--seconds <n>]
      Waits until the tool there has finished or asks for somebody (at most ${WAIT_MOST_S} seconds; ask again if it still works).
  ${COMMAND} read <branch> [--lines <n>]
      What the tool there last said, and its state.
  ${COMMAND} say <branch> <message>
      Says one more thing to the tool there (an answer, a correction, the next step).

How to work with it:
  1. Split the work into parts that do not touch the same files. Give each its own branch name.
  2. Start each part with a message that stands on its own: what to do, where, how it is checked, and to commit
     its work on its branch when it is done. The other tool knows nothing of this conversation.
  3. Wait for each, read what it came to, answer what it asks with "say".
  4. Bring the branches together yourself (git merge in this folder), run the checks, and tell the person what
     each part did. Nothing is pushed or removed for you: the person sees every folder in the app.
At most ${MOST_AT_WORK} tools started this way run at one time.`;

/** A refusal with words for the tool that asked. */
class Refused extends Error {}

/**
 * The arguments of a command: `--name value` pairs for the names it knows, the rest in order.
 * @param {string[]} args @param {string[]} known
 */
function parse(args, known) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < args.length; i += 1) {
    const name = args[i].startsWith('--') ? args[i].slice(2) : null;
    if (name && known.includes(name) && i + 1 < args.length) {
      flags[name] = args[i + 1];
      i += 1;
    } else if (args[i] === '--') {
      rest.push(...args.slice(i + 1));
      break;
    } else rest.push(args[i]);
  }
  return { flags, rest };
}

const ESC = '\x1b';
const BEL = '\x07';
// a terminal's own sequences: a title or link (OSC), a colour or cursor move (CSI), a two-character escape
const SEQUENCES = new RegExp(`${ESC}\\][^${BEL}${ESC}]*(?:${BEL}|${ESC}\\\\)|${ESC}\\[[0-9;?]*[ -/]*[@-~]|${ESC}[@-_]`, 'g');

/** The text of a terminal's screen without its colours and cursor moves, its last lines. */
function plainScreen(data, lines) {
  return String(data || '')
    .replace(SEQUENCES, '')
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .split('\n')
    .slice(-lines)
    .join('\n');
}

const STATE = { working: 'is working', waiting: 'waits', idle: 'is idle' };
const WHY = { asks: 'asks for leave or an answer', done: 'has finished' };
/** One terminal's state in words. */
function stateOf(t) {
  if (!t) return 'no tool was started there';
  if (!t.running) return 'its tool has ended';
  if (t.activity === 'waiting') return WHY[t.why] || 'waits for somebody';
  return STATE[t.activity] || 'is idle';
}

/**
 * @param {{
 *   workspaces: any, terminals: any, transcripts: any,
 *   startTool: (workspaceId: string, agent: string, message: string) => Promise<{ id: string }>,
 *   installed: () => Promise<{ id: string, name: string }[]>,
 *   allowed: () => boolean,
 *   usual?: () => string|null,                          the tool the person starts first
 *   onChange?: () => void,
 *   sleep?: (ms: number) => Promise<void>,
 * }} deps
 */
function createOrchestrator({
  workspaces,
  terminals,
  transcripts,
  startTool,
  installed,
  allowed,
  usual = () => null,
  onChange = () => {},
  sleep,
}) {
  const pause = sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const started = new Set(); // the terminals of the tools started through the command

  /** The folder a request comes from: the one of its terminal, which must be a project of the person's own. */
  const homeOf = (terminalId) => {
    const term = terminals.list().find((t) => t.id === terminalId);
    const ws = term && workspaces.byId(term.workspaceId);
    if (!ws) throw new Refused('This terminal is not one of Orkosi for desktop.');
    if (ws.kind !== 'folder' || !ws.repoDir) {
      throw new Refused(
        'Other tools are started from a folder of your own that is a git repository, not from a task of an Orkosi product.',
      );
    }
    return { term, ws };
  };
  /** The folders of the same project. */
  const family = (ws) => workspaces.list().filter((w) => w.kind === 'folder' && w.repoDir === ws.repoDir);
  const branchOf = (w) => w.branch || (w.worktree ? '' : '(this project’s own folder)');
  const find = (ws, name) => {
    const wanted = String(name || '').trim();
    const found = family(ws).find((w) => w.worktree && w.branch === wanted);
    if (!found) throw new Refused(`No folder of this project is on the branch "${wanted}". See: ${COMMAND} list`);
    return found;
  };
  /** The tool terminal of a folder: the one at work, else the last one started. */
  const toolOf = (w) => {
    const tools = terminals.list(w.id).filter((t) => t.kind === 'agent');
    return tools.find((t) => t.running && t.activity === 'working') || tools.filter((t) => t.running).pop() || tools.pop() || null;
  };

  const commands = {
    help: async () => GUIDE,
    async list({ ws }) {
      const rows = family(ws).map((w) => {
        const t = toolOf(w);
        const name = w.id === ws.id ? `${branchOf(w) || path.basename(w.dir)} (here)` : branchOf(w) || path.basename(w.dir);
        return `${name}\t${t ? `${t.title} ${stateOf(t)}` : 'no tool'}\t${w.dir}`;
      });
      return rows.join('\n');
    },
    async start({ ws, term }, args) {
      const { flags, rest } = parse(args, ['from', 'tool']);
      const [branch, ...words] = rest;
      const message = words.join(' ').trim();
      if (!branch || !message) throw new Refused(`Usage: ${COMMAND} start <branch> [--from <branch-or-commit>] [--tool <tool>] <message>`);
      if (message.length > 20000) throw new Refused('That message is too long: 20,000 characters at most.');
      const tools = await installed();
      // the tool that is named; else the one that asks; else (a plain terminal asks) the person's usual one
      const tool = flags.tool
        ? tools.find((a) => a.id === flags.tool) || null
        : tools.find((a) => a.id === term.agent) || tools.find((a) => a.id === usual()) || tools[0] || null;
      if (!tool) {
        throw new Refused(`That tool is not installed on this computer. Installed: ${tools.map((a) => a.id).join(', ') || 'none'}.`);
      }
      const atWork = terminals.list().filter((t) => started.has(t.id) && t.running).length;
      if (atWork >= MOST_AT_WORK) {
        throw new Refused(`${MOST_AT_WORK} tools started this way are running already. Wait for one to finish (${COMMAND} list).`);
      }
      // from where the folder that asks is now, unless it says otherwise: its own commits are what the part builds on
      const made = await workspaces.addWorktree({ fromId: ws.id, branch, base: flags.from || undefined, startedBy: ws.id });
      onChange();
      let worker;
      try {
        worker = await startTool(made.id, tool.id, message);
      } catch (err) {
        throw new Refused(
          `The branch ${made.branch} has its folder (${made.dir}), but ${tool.name} could not start there: ${err.message}`,
          {
            cause: err,
          },
        );
      }
      started.add(worker.id);
      onChange();
      return `Started ${tool.name} on ${made.branch} in ${made.dir}\nWait for it: ${COMMAND} wait ${made.branch}\nRead it:     ${COMMAND} read ${made.branch}`;
    },
    async say({ ws }, args) {
      const [branch, ...words] = args;
      const message = words.join(' ').trim();
      if (!branch || !message) throw new Refused(`Usage: ${COMMAND} say <branch> <message>`);
      const t = toolOf(find(ws, branch));
      if (!t?.running) throw new Refused(`No tool is running on ${branch}. Start one: ${COMMAND} start`);
      if (!terminals.say(t.id, message)) throw new Refused(`${t.title} on ${branch} could not be told.`);
      return `Said to ${t.title} on ${branch}.`;
    },
    async read({ ws }, args) {
      const { flags, rest } = parse(args, ['lines']);
      const w = find(ws, rest[0]);
      const t = toolOf(w);
      if (!t) return `No tool was started on ${w.branch}.`;
      const lines = Math.min(400, Math.max(5, Number(flags.lines) || 60));
      // its own words when its conversation can be read as messages; else what its screen shows
      const spoken = transcripts
        .open(t.id)
        .items.filter((i) => i.kind === 'assistant' && i.text)
        .slice(-3)
        .map((i) => i.text.trim());
      transcripts.close(t.id);
      const body = spoken.length > 0 ? spoken.join('\n\n') : plainScreen((await terminals.replay(t.id)).data, lines);
      const asks = t.ask?.summary ? `\nIt asks: ${t.ask.tool || ''} ${t.ask.summary}`.trimEnd() : '';
      return `${t.title} on ${w.branch} ${stateOf(t)}.${asks}\n\n${body || '(nothing on its screen yet)'}`;
    },
    async wait({ ws }, args) {
      const { flags, rest } = parse(args, ['seconds']);
      const w = find(ws, rest[0]);
      const until = Math.min(WAIT_MOST_S, Math.max(1, Number(flags.seconds) || WAIT_MOST_S));
      let worked = false;
      for (let waited = 0; ; waited += 1) {
        const t = toolOf(w);
        if (!t) return `No tool was started on ${w.branch}.`;
        if (!t.running || t.activity === 'waiting') return `${t.title} on ${w.branch} ${stateOf(t)}. Read it: ${COMMAND} read ${w.branch}`;
        if (t.activity === 'working') worked = true;
        // a tool that went idle after working, and says nothing more of itself, has stopped
        else if (worked) return `${t.title} on ${w.branch} ${stateOf(t)}. Read it: ${COMMAND} read ${w.branch}`;
        if (waited >= until)
          return `${t.title} on ${w.branch} still ${stateOf(t).replace(/^is /, '')}. Ask again: ${COMMAND} wait ${w.branch}`;
        await pause(1000);
      }
    },
  };
  commands.status = commands.list;

  return {
    /**
     * One request of the command. @param {string} terminalId @param {string[]} args
     * @returns {Promise<{ ok: boolean, text: string }>}
     */
    async ask(terminalId, args) {
      const [name = 'help', ...rest] = (Array.isArray(args) ? args : []).map(String);
      const run = commands[name === '--help' || name === '-h' ? 'help' : name];
      try {
        if (!allowed()) throw new Refused('Starting other tools from a terminal is turned off in the settings of Orkosi for desktop.');
        if (!run) throw new Refused(`Unknown: ${name}. See: ${COMMAND} help`);
        if (name === 'help' || name === '--help' || name === '-h') return { ok: true, text: GUIDE };
        return { ok: true, text: await run(homeOf(terminalId), rest) };
      } catch (err) {
        // git's and the app's own refusals are words for the tool too; anything else is said as it is
        return { ok: false, text: `${COMMAND}: ${err?.message || String(err)}` };
      }
    },
    /** The tools started through the command (their terminals). */
    started: () => [...started],
  };
}

/**
 * The command runs in a POSIX shell. On Windows only expose it when the chosen Git installation has Bash.
 * @param {string} dir
 * @param {{env?: NodeJS.ProcessEnv, platform?: string}} [options]
 */
function installCommand(dir, { env = process.env, platform = process.platform } = {}) {
  const file = path.join(dir, COMMAND);
  let script = file;
  if (platform === 'win32') {
    try {
      script = setupInvocation(file, env, { platform }).args[0];
    } catch {
      return null;
    }
  }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, COMMAND_SCRIPT, { mode: 0o700 });
  fs.chmodSync(file, 0o700);
  return { dir, file: script };
}

module.exports = { createOrchestrator, installCommand, parse, plainScreen, stateOf, COMMAND, GUIDE, MOST_AT_WORK };
