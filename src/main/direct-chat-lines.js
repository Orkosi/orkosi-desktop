'use strict';

/**
 * direct-chat-lines.js — the lines of Claude Code's own stream, read and written without a process: the arguments a
 * conversation starts with, what is kept out of its environment, a message of the person, what the tool asks leave
 * for, the models and commands it says it offers, and its end-of-turn figures. direct-chat.js drives the program;
 * everything here is plain data in and plain data out, so it is tested without one.
 *
 * The lines (kinds, fields, the question and its answer) were read from Claude Code 2.1.354 itself, and from how
 * Orca drives it (https://github.com/stablyai/orca, src/main/claude, MIT License, Copyright (c) 2026 Lovecast
 * Inc.); the code here is this app's own.
 */

const MODES = Object.freeze({ ask: 'manual', edits: 'acceptEdits', auto: 'auto', plan: 'plan', full: 'bypassPermissions' });
/** The flag without which the tool refuses to stop asking altogether: given only to a conversation the person set to it. */
const ALLOW_FULL = '--allow-dangerously-skip-permissions';
/** A level of effort as the tool names it: a plain lower-case word, so nothing else is ever passed on as an argument. */
const effortOf = (value) => (typeof value === 'string' && /^[a-z]{2,12}$/.test(value) ? value : null);

/** What a chat may be started with: how much the tool asks before it acts. */
const modeOf = (value) => (Object.hasOwn(MODES, value) ? value : 'ask');

/**
 * The marks of another session of the tool are not handed on (the app may itself have been started from one). The
 * person's own sign-in settings stay as they are, exactly as in a terminal of this app: a person who signs the tool
 * in with a key in their environment is signed in here too. The app reads none of them.
 */
const NOT_PASSED = [
  'CLAUDECODE',
  'CLAUDE_PID',
  'CLAUDE_EFFORT',
  'CLAUDE_AGENT_SDK_VERSION',
  'CLAUDE_CODE_SESSION_ID',
  'CLAUDE_CODE_CHILD_SESSION',
  'CLAUDE_CODE_CHILD_NOTES_DIR',
  'CLAUDE_CODE_MESSAGING_SOCKET',
  'CLAUDE_CODE_MESSAGING_TOKEN',
  'CLAUDE_CODE_SESSION_ATTENDED',
  'CLAUDE_CODE_EXECPATH',
  'CLAUDE_CODE_ENTRYPOINT',
];
function envOf(env) {
  const out = { ...env };
  for (const name of NOT_PASSED) delete out[name];
  out.CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS = '1'; // the tool says when it is at rest
  return out;
}

/**
 * The arguments of a conversation.
 * @param {{ sessionId: string, resume?: boolean, mode?: string, model?: string|null, effort?: string|null,
 *   mcpConfig?: string|null }} o
 */
function argsOf({ sessionId, resume = false, fork = false, mode = 'ask', model = null, effort = null, mcpConfig = null }) {
  const args = [
    '-p',
    '--output-format',
    'stream-json',
    '--verbose',
    '--input-format',
    'stream-json',
    '--include-partial-messages',
    '--replay-user-messages',
    '--permission-prompt-tool=stdio',
    '--permission-mode',
    MODES[modeOf(mode)],
  ];
  // the tool only stops asking altogether in a conversation that was started with its own flag for it
  if (modeOf(mode) === 'full') args.push(ALLOW_FULL);
  if (model && /^[\w.[\]:-]{1,80}$/.test(model)) args.push('--model', model);
  if (effortOf(effort)) args.push('--effort', effort);
  if (mcpConfig) args.push('--mcp-config', mcpConfig);
  if (resume && fork) args.push('--fork-session');
  args.push(resume ? '--resume' : '--session-id', sessionId);
  return args;
}

/** One message of the person, as the tool reads it. */
const userLine = (text) => ({
  type: 'user',
  session_id: '',
  message: { role: 'user', content: [{ type: 'text', text: String(text) }] },
  parent_tool_use_id: null,
});

const short = (value, most = 300) => {
  const s = typeof value === 'string' ? value : value === undefined || value === null ? '' : JSON.stringify(value);
  return s.length > most ? `${s.slice(0, most)}…` : s;
};

/**
 * What the tool asks leave for, as the chat says it.
 * @returns {{ requestId: string, tool: string, summary: string, input: any, toolUseId: string|null,
 *   questions: null | { question: string, header: string, options: { label: string, description: string }[], multi: boolean }[],
 *   plan: string|null }}
 */
function askOf(message) {
  const r = message?.request || {};
  const input = r.input && typeof r.input === 'object' ? r.input : {};
  const tool = short(r.display_name || r.tool_name || 'a tool', 60);
  let questions = null;
  if (r.tool_name === 'AskUserQuestion' && Array.isArray(input.questions)) {
    questions = input.questions
      .filter((q) => q && typeof q.question === 'string')
      .slice(0, 6)
      .map((q) => ({
        question: short(q.question, 600),
        header: short(q.header, 40),
        multi: q.multiSelect === true,
        options: (Array.isArray(q.options) ? q.options : [])
          .filter((o) => o && typeof o.label === 'string')
          .slice(0, 8)
          .map((o) => ({ label: short(o.label, 120), description: short(o.description, 300) })),
      }));
    if (!questions.length) questions = null;
  }
  const summary =
    typeof input.command === 'string'
      ? input.command
      : typeof input.file_path === 'string'
        ? input.file_path
        : typeof input.url === 'string'
          ? input.url
          : typeof r.description === 'string'
            ? r.description
            : '';
  return {
    requestId: String(message.request_id || ''),
    tool,
    summary: short(summary, 400),
    input,
    toolUseId: typeof r.tool_use_id === 'string' ? r.tool_use_id : null,
    questions,
    plan: r.tool_name === 'ExitPlanMode' && typeof input.plan === 'string' ? short(input.plan, 6000) : null,
  };
}

/** The first words of what the person asked, as the name of the conversation. */
const topicOf = (text) => {
  const line = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  return line.length > 60 ? `${line.slice(0, 57)}…` : line;
};

/** Whether what ended a turn says the tool is not signed in (and not, say, that the service is busy). */
function notSignedIn(text, status) {
  if (status === 401) return true;
  return /not logged in|please run \/login|invalid api key|no_credential|token_revoked|oauth token has expired|authentication_error/i.test(
    String(text || ''),
  );
}

/**
 * The models a tool says it offers, as the window lists them: the value the tool takes, its name and one line about
 * it. Anything that is not a plain name is left out, so nothing the tool wrote is ever passed on as an argument.
 * @param {unknown} list
 * @returns {Array<{ value: string, name: string, about: string, efforts: string[] }>}
 */
function modelsOf(list) {
  const text = (v) => (typeof v === 'string' ? v.trim() : '');
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const m of list) {
    const value = typeof m?.value === 'string' ? m.value : '';
    if (!/^[\w.[\]:-]{1,80}$/.test(value) || seen.has(value)) continue;
    seen.add(value);
    out.push({
      value,
      name: short(text(m.displayName) || text(m.name) || value, 60),
      about: short(text(m.description) || text(m.about), 120),
      efforts: effortsOfModel(m),
    });
    if (out.length >= 30) break;
  }
  return out;
}

/** The levels of effort a model takes, as the tool's own answer names them (none when it takes none). */
function effortsOfModel(m) {
  if (m?.supportsEffort === false) return [];
  const list = Array.isArray(m?.supportedEffortLevels) ? m.supportedEffortLevels : Array.isArray(m?.efforts) ? m.efforts : [];
  return [...new Set(list.map(effortOf).filter(Boolean))].slice(0, 8);
}

/**
 * The commands a tool says "/" offers, as the window lists them: from a list of names (the init line) or of
 * descriptors (the first answer: name, description, argumentHint). A name already known keeps its words.
 * @param {unknown} list @param {{ name: string, description: string, hint: string }[]} [had]
 */
function commandsOf(list, had = []) {
  if (!Array.isArray(list)) return had;
  const text = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
  const out = new Map(had.map((c) => [c.name, c]));
  for (const c of list) {
    const name = text(typeof c === 'string' ? c : c?.name).replace(/^\//, '');
    if (!/^[\w:.-]{1,120}$/.test(name)) continue;
    const was = out.get(name) || { name, description: '', hint: '' };
    out.set(name, {
      name,
      description: short(text(c?.description) || was.description, 200),
      hint: short(text(c?.argumentHint || c?.argument_hint || c?.hint) || was.hint, 100),
    });
    if (out.size >= 400) break;
  }
  return [...out.values()];
}

/**
 * How much the model of a conversation can hold, as the tool's own end-of-turn figures say: `modelUsage` names each
 * model used with its `contextWindow`. The model in use first; else the largest window named. Null when none.
 * @param {unknown} modelUsage @param {string|null} model
 */
function windowOf(modelUsage, model) {
  if (!modelUsage || typeof modelUsage !== 'object') return null;
  const windows = Object.entries(modelUsage)
    .map(([name, u]) => [name, Number(u?.contextWindow)])
    .filter(([, w]) => Number.isFinite(w) && w > 0);
  if (!windows.length) return null;
  const mine = model && windows.find(([name]) => name === model);
  return mine ? mine[1] : Math.max(...windows.map(([, w]) => w));
}

/** The choices of the person as the tool reads them: the question's own words → the chosen words. */
function answersOf(ask, chosen) {
  const out = {};
  for (const q of ask.questions || []) {
    const value = chosen[q.question];
    if (typeof value === 'string' && value.trim()) out[q.question] = value.trim().slice(0, 2000);
  }
  return out;
}

module.exports = {
  MODES,
  ALLOW_FULL,
  effortOf,
  modeOf,
  envOf,
  argsOf,
  userLine,
  short,
  askOf,
  topicOf,
  notSignedIn,
  modelsOf,
  effortsOfModel,
  commandsOf,
  windowOf,
  answersOf,
};
