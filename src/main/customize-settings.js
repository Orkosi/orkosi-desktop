'use strict';

/**
 * customize-settings.js — what a coding tool's own settings files say about how it works, read for the Customize
 * page: the hooks it runs at the moments of a session, and what it is allowed to do without asking. Pure: the
 * text of a file comes in, a list comes out. Nothing that looks like a key or a token leaves this file unmasked:
 * a command that carries one is shown with the value hidden, and a tool's `env` or `apiKeyHelper` is never read.
 */

const MOST = 100; // hooks or rules of one kind listed
const MOST_WORDS = 160;

/** One line, cut to a length a row can hold. */
const oneLine = (text, most = MOST_WORDS) =>
  String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, most);

const HIDDEN = '••••';
// what a value that must not be shown looks like, wherever it stands in a line
const SECRET_PATTERNS = [
  /(\bbearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi,
  /(\b[\w-]*(?:key|token|secret|password|passwd|pwd|authorization|auth)\s*[=:]\s*["']?)(?!bearer\b)[^\s"']{4,}/gi,
  /\b(?:sk|ghp|gho|ghu|ghs|github_pat|xox[abps]|lin_api|AKIA|glpat)[-_][A-Za-z0-9_-]{8,}/g,
  /\b(?:sk-[A-Za-z0-9_-]{8,})/g,
  /\b[A-Za-z0-9+/=_-]{32,}\b/g,
];

/**
 * The same words with anything that looks like a key, a token or a password hidden. What is kept is what a person
 * needs to recognise the line: the program, its options, the name of the variable; never the value.
 * @param {unknown} text @returns {string}
 */
function maskSecrets(text) {
  let out = String(text ?? '');
  for (const pattern of SECRET_PATTERNS)
    out = out.replace(pattern, (whole, keep) => (typeof keep === 'string' ? `${keep}${HIDDEN}` : HIDDEN));
  return out;
}

/** Whether a hook's command is the one this app adds to a session (agent-hooks.js), wherever the file lies. */
const isOrkosiHook = (command) => /agent-hook\.(?:sh|js)\b|orkosi-desktop/i.test(String(command || ''));

/**
 * The hooks a Claude Code settings object names: event → groups (each with a matcher) → the commands run.
 * @param {any} settings the parsed file
 * @param {{ from: string, tool?: string, orkosi?: boolean }} where
 * @returns {{ tool: string, from: string, event: string, matcher: string|null, command: string, timeout: number|null, orkosi: boolean }[]}
 */
function hooksOf(settings, { from, tool = 'Claude Code', orkosi = false }) {
  const hooks = settings && typeof settings === 'object' ? settings.hooks : null;
  if (!hooks || typeof hooks !== 'object' || Array.isArray(hooks)) return [];
  const out = [];
  for (const [event, groups] of Object.entries(hooks)) {
    if (!/^[A-Za-z]{2,40}$/.test(event) || !Array.isArray(groups)) continue;
    for (const group of groups) {
      if (!group || typeof group !== 'object') continue;
      const matcher = typeof group.matcher === 'string' && group.matcher.trim() ? oneLine(group.matcher, 60) : null;
      const list = Array.isArray(group.hooks) ? group.hooks : [];
      for (const hook of list) {
        if (out.length >= MOST) return out;
        if (!hook || typeof hook !== 'object') continue;
        const raw =
          typeof hook.command === 'string' ? hook.command : hook.type === 'prompt' && typeof hook.prompt === 'string' ? hook.prompt : '';
        if (!raw.trim()) continue;
        out.push({
          tool,
          from,
          event,
          matcher,
          command: oneLine(maskSecrets(raw)),
          timeout:
            Number.isFinite(Number(hook.timeout)) && hook.timeout !== null && hook.timeout !== undefined ? Number(hook.timeout) : null,
          orkosi: orkosi || isOrkosiHook(raw),
        });
      }
    }
  }
  return out;
}

/** What Claude Code's moments are called when a person reads them. */
const EVENT_WORDS = Object.freeze({
  SessionStart: 'A session starts',
  SessionEnd: 'A session ends',
  UserPromptSubmit: 'You send a message',
  PreToolUse: 'Before a tool is used',
  PostToolUse: 'After a tool was used',
  PermissionRequest: 'It asks for leave',
  Notification: 'It notifies you',
  Stop: 'It finishes an answer',
  SubagentStop: 'A helper finishes',
  PreCompact: 'Before it shortens its memory',
});
const eventWords = (event) => EVENT_WORDS[event] || String(event || '');

/** The words of a list of permission rules, each one line, at most MOST. */
const rulesOf = (list) =>
  Array.isArray(list)
    ? list
        .filter((r) => typeof r === 'string' && r.trim())
        .slice(0, MOST)
        .map((r) => oneLine(maskSecrets(r), 120))
    : [];

/**
 * What a Claude Code settings object allows, refuses and asks about.
 * @returns {{ tool: string, from: string, mode: string|null, allow: string[], deny: string[], ask: string[], folders: string[] }|null}
 *   null when the file says nothing of the kind
 */
function permissionsOf(settings, { from, tool = 'Claude Code' }) {
  const p = settings && typeof settings === 'object' ? settings.permissions : null;
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  const found = {
    tool,
    from,
    mode: typeof p.defaultMode === 'string' ? oneLine(p.defaultMode, 40) : null,
    allow: rulesOf(p.allow),
    deny: rulesOf(p.deny),
    ask: rulesOf(p.ask),
    folders: rulesOf(p.additionalDirectories),
  };
  return found.mode || found.allow.length || found.deny.length || found.ask.length || found.folders.length ? found : null;
}

/** The words a person reads for Claude Code's permission modes. */
const MODE_WORDS = Object.freeze({
  default: 'Asks before each tool the rules do not cover',
  acceptEdits: 'Edits files without asking; asks before commands',
  plan: 'Plans only: reads, never changes',
  bypassPermissions: 'Full access: never asks',
  dontAsk: 'Never asks: what the rules do not allow is refused',
});
const modeWords = (mode) => MODE_WORDS[mode] || String(mode || '');

/**
 * What Codex's config.toml says of how it may act: its approval policy and its sandbox, and whether this folder
 * is trusted. Only the top of the file and the `[projects."<folder>"]` section are read.
 * @returns {{ tool: 'Codex', from: 'yours', mode: string|null, sandbox: string|null, trusted: boolean|null }|null}
 */
function codexPermissionsOf(text, cwd) {
  const found = { tool: 'Codex', from: 'yours', mode: null, sandbox: null, trusted: null };
  let section = '';
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    const head = /^\[([^\]]+)\]$/.exec(line);
    if (head) {
      section = head[1].trim();
      continue;
    }
    const pair = /^([\w.-]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)'|(\w+))/.exec(line);
    if (!pair) continue;
    const value = pair[2] ?? pair[3] ?? pair[4];
    if (section === '') {
      if (pair[1] === 'approval_policy') found.mode = oneLine(value, 40);
      if (pair[1] === 'sandbox_mode') found.sandbox = oneLine(value, 40);
    } else if (cwd && (section === `projects."${cwd}"` || section === `projects.'${cwd}'`) && pair[1] === 'trust_level') {
      found.trusted = value === 'trusted';
    }
  }
  return found.mode || found.sandbox || found.trusted !== null ? found : null;
}

/** The words a person reads for Codex's approval policies and sandboxes. */
const CODEX_WORDS = Object.freeze({
  untrusted: 'Asks before every command it does not know to be safe',
  'on-failure': 'Runs in its sandbox; asks only when something fails',
  'on-request': 'Asks when it decides it should',
  never: 'Never asks',
  'read-only': 'Reads only; changes nothing',
  'workspace-write': 'May change this folder, nothing outside it',
  'danger-full-access': 'Full access to this computer',
});
const codexWords = (value) => CODEX_WORDS[value] || String(value || '');

module.exports = {
  maskSecrets,
  hooksOf,
  eventWords,
  permissionsOf,
  modeWords,
  codexPermissionsOf,
  codexWords,
  isOrkosiHook,
  HIDDEN,
};
