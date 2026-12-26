/**
 * chat-steps.js — the rules that turn what a coding tool did into plain words, the way the coding apps say it:
 * each tool call is one of a few kinds (read, search, edit, run, web, other), a run of calls is one line ("Read 3
 * files, ran 2 commands"), a thought is "Thought for 11s", a change to a file is a card with its lines added and
 * taken away, and while the tool works the line says what it is doing now. Nothing here draws: ChatRows.jsx does.
 * The same rules read Claude Code's calls and Codex's (its `exec` wrapper is undone in main/transcript-codex.js).
 */

/** The kinds a call can be, and the verbs of each. */
export const KINDS = {
  read: { past: 'Read', now: 'Reading', many: 'files' },
  search: { past: 'Searched', now: 'Searching', many: 'searches' },
  edit: { past: 'Edited', now: 'Editing', many: 'files' },
  run: { past: 'Ran', now: 'Running', many: 'commands' },
  web: { past: 'Looked up', now: 'Looking up', many: 'pages' },
  other: { past: 'Used', now: 'Using', many: 'tools' },
};

const BY_NAME = {
  // Claude Code
  Read: 'read',
  NotebookRead: 'read',
  LS: 'read',
  Glob: 'search',
  Grep: 'search',
  Edit: 'edit',
  MultiEdit: 'edit',
  Write: 'edit',
  NotebookEdit: 'edit',
  Bash: 'run',
  BashOutput: 'run',
  WebFetch: 'web',
  WebSearch: 'web',
  // Codex
  shell: 'run',
  exec: 'run',
  exec_command: 'run',
  local_shell_call: 'run',
  container_exec: 'run',
  apply_patch: 'edit',
  read_file: 'read',
  view_image: 'read',
  list_dir: 'read',
  grep: 'search',
  search: 'search',
  web_search: 'web',
  fetch: 'web',
};

/** Shell commands that only look at files, and the ones that look for words in them. */
const READS = /^(?:cat|head|tail|less|more|bat|wc|ls|ll|tree|pwd|stat|file|nl|sed\s+-n|awk\s+'?\{?print|od|hexdump)\b/;
const FINDS = /^(?:rg|grep|egrep|fgrep|ag|ack|find|fd|git\s+grep|git\s+ls-files|which|locate)\b/;

/** The command of a step, as it was run: the first of Codex's wrapper, else the summary of a run. */
const commandOf = (step) => (Array.isArray(step.commands) && step.commands.length ? step.commands : [step.summary || '']);

/** Each simple command of a shell line (`a; b && c | d`), without the quoting a shell would read. */
function partsOf(line) {
  return String(line || '')
    .split('\n')[0]
    .split(/\s*(?:&&|\|\||;|\|)\s*/)
    .map((p) => p.replace(/^\s*(?:sudo|time|env\s+\S+=\S+|cd\s+\S+\s*&?&?)\s+/, '').trim())
    .filter(Boolean);
}

/** The files a shell command only reads (`cat a.js; sed -n '1,20p' b.js`): their names, or null when it does more. */
function readFilesOf(line) {
  const parts = partsOf(line);
  if (!parts.length) return null;
  const files = [];
  for (const part of parts) {
    if (!READS.test(part) || /[<>]/.test(part)) return null;
    for (const word of part.split(/\s+/).slice(1)) {
      if (word.startsWith('-') || /^'?\d+(?:,\d+)?p'?$/.test(word) || word === '|') continue;
      files.push(word.replace(/^['"]|['"]$/g, ''));
    }
  }
  return files;
}

/** The kind of one call. */
export function kindOf(step) {
  if (!step || step.kind === 'thinking') return 'think';
  const byName = BY_NAME[step.name];
  if (byName && byName !== 'run') return byName;
  if (byName === 'run') {
    const lines = commandOf(step);
    if (lines.every((line) => readFilesOf(line))) return 'read';
    if (lines.every((line) => partsOf(line).every((p) => FINDS.test(p)))) return 'search';
    return 'run';
  }
  return 'other';
}

const baseOf = (p) =>
  String(p || '')
    .replace(/[/\\]+$/, '')
    .split(/[/\\]/)
    .pop() || '';

/** The files a step touched, by name: what it read, or what it changed. */
export function filesOfStep(step) {
  if (Array.isArray(step.files) && step.files.length) return step.files.map((f) => baseOf(f.path));
  const kind = kindOf(step);
  if (kind === 'read' && BY_NAME[step.name] === 'run') {
    const names = commandOf(step).flatMap((line) => readFilesOf(line) || []);
    return [...new Set(names.map(baseOf).filter(Boolean))];
  }
  if (['read', 'edit'].includes(kind) && step.summary) return [baseOf(step.summary)];
  return [];
}

/** What a step is about, in a few words: the file, the pattern, the command, the address. */
export function whatOf(step) {
  const kind = kindOf(step);
  if (kind === 'think') return '';
  if (kind === 'read' || kind === 'edit') {
    const files = filesOfStep(step);
    return files.length === 1 ? files[0] : files.length ? `${files.length} files` : step.summary || '';
  }
  if (kind === 'search' && BY_NAME[step.name] !== 'run' && step.summary) return `for ${step.summary.split('\n')[0]}`;
  if (kind === 'web' && step.summary) {
    try {
      return new URL(step.summary).host || step.summary;
    } catch {
      return step.summary.split('\n')[0];
    }
  }
  if (kind === 'other') return step.name || 'a tool';
  return (commandOf(step)[0] || step.summary || '').split('\n')[0];
}

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const first = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** One call in words: "Read server.mjs", "Ran npm test", "Searched for hours", "Edited 2 files", "Used TodoWrite". */
export function stepWords(step, tense = 'past') {
  const kind = kindOf(step);
  if (kind === 'think') return tense === 'now' ? 'Thinking' : 'Thought';
  const verb = KINDS[kind][tense];
  const what = whatOf(step);
  if (kind === 'search' && (!what || BY_NAME[step.name] === 'run')) return `${verb} the code`;
  return what ? `${verb} ${what}` : verb;
}

/**
 * A run of calls in one line: "Read 3 files, ran 2 commands and edited server.mjs". One call says itself.
 * @param {any[]} steps
 */
export function groupWords(steps) {
  const calls = steps.filter((s) => s.kind === 'tool');
  if (!calls.length) return steps.some((s) => s.kind === 'thinking') ? 'Thought' : '';
  if (calls.length === 1) return stepWords(calls[0]);
  const by = {};
  for (const s of calls) (by[kindOf(s)] ||= []).push(s);
  const parts = [];
  for (const kind of ['read', 'search', 'edit', 'run', 'web', 'other']) {
    const list = by[kind];
    if (!list) continue;
    const names = [...new Set(list.flatMap(filesOfStep))];
    if ((kind === 'read' || kind === 'edit') && names.length === 1) parts.push(`${KINDS[kind].past.toLowerCase()} ${names[0]}`);
    else if (kind === 'read' || kind === 'edit')
      parts.push(`${KINDS[kind].past.toLowerCase()} ${count(names.length || list.length, 'file', 'files')}`);
    else if (kind === 'search') parts.push(`searched the code${list.length > 1 ? ` ${list.length} times` : ''}`);
    else parts.push(`${KINDS[kind].past.toLowerCase()} ${count(list.length, KINDS[kind].many.replace(/s$/, ''), KINDS[kind].many)}`);
  }
  const line = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  return first(line);
}

/** A span of time in words: 11s, 3m 55s, 1h 2m. */
export function durationWords(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** "Thought for 11s"; "Thought briefly" for less than two seconds, or when the moment is not known. */
export function thoughtWords(ms) {
  if (!Number.isFinite(ms) || ms < 2000) return 'Thought briefly';
  return `Thought for ${durationWords(ms)}`;
}

/** The time between two items of the conversation, or null when either has no time. */
export function msBetween(a, b) {
  const from = Date.parse(a?.at || '');
  const to = Date.parse(b?.at || '');
  return Number.isFinite(from) && Number.isFinite(to) && to >= from ? to - from : null;
}

/** The files the steps of a group changed, one card each (the same file twice is one card with the sum). */
export function changedFiles(steps) {
  const by = new Map();
  for (const s of steps) {
    if (s.kind !== 'tool' || !Array.isArray(s.files)) continue;
    for (const f of s.files) {
      const had = by.get(f.path) || { path: f.path, name: baseOf(f.path), added: 0, removed: 0 };
      had.added += f.added || 0;
      had.removed += f.removed || 0;
      by.set(f.path, had);
    }
  }
  return [...by.values()];
}

/**
 * What the tool is doing right now, for the "Working" line: its last call that has no answer yet ("Running npm
 * test"), else its last thought ("Thinking"), else nothing.
 */
export function doingWords(rows) {
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const row = rows[i];
    if (row.kind === 'user') return '';
    if (row.kind === 'tool' && !row.result) return stepWords(row, 'now');
    if (row.kind === 'assistant') return '';
    if (row.kind === 'thinking' && i === rows.length - 1) return 'Thinking';
  }
  return '';
}

/**
 * The rows of a conversation folded for reading: a message stays a message; each thought is a row of its own
 * with how long it took (the time to the next item); consecutive calls are one group. `rows` are items with each
 * call's result already on it (ChatRows rowsOf).
 * @returns {any[]} rows of kind user | assistant | note | thought | steps
 */
export function foldRows(rows) {
  const out = [];
  let run = [];
  const endRun = () => {
    if (run.length) out.push({ kind: 'steps', id: `steps-${run[0].id}`, steps: run });
    run = [];
  };
  rows.forEach((row, i) => {
    if (row.kind === 'tool') {
      run.push(row);
      return;
    }
    endRun();
    if (row.kind === 'thinking') {
      out.push({ kind: 'thought', id: row.id, at: row.at, text: row.text, ms: msBetween(row, rows[i + 1]) });
      return;
    }
    out.push(row);
  });
  endRun();
  return out;
}

/**
 * How the last turn ended, for the quiet line under it: 'done' with how long it took, 'failed' when the tool's last
 * message was an error, 'stopped' when the person stopped it; null while it goes on or when nothing was asked yet.
 * @param {any[]} rows @param {boolean} working
 */
export function turnEndOf(rows, working) {
  if (working || !rows.length) return null;
  let askedAt = -1;
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    if (rows[i].kind === 'user') {
      askedAt = i;
      break;
    }
  }
  if (askedAt === -1 || askedAt === rows.length - 1) return null;
  const last = rows[rows.length - 1];
  if (last.kind === 'note') return /stopped/i.test(last.text) ? { state: 'stopped' } : null;
  if (last.kind === 'assistant' && last.error) return { state: 'failed' };
  if (last.kind !== 'assistant') return null;
  const ms = msBetween(rows[askedAt], last);
  return { state: 'done', ms };
}

/** Whether a link of a message names a file of the folder rather than a page of the web. */
export const isFileLink = (href) => /^(?!(?:[a-z][a-z0-9+.-]*:|\/\/|#|mailto:))/i.test(String(href || '').trim()) && Boolean(href);

/**
 * Where a changed file is, as its card says it: its place inside the folder ("src/pages"; nothing at the folder's
 * root), else the folder it is in on the disk. @param {{ path: string, name: string }} file
 */
export function whereOf(file, folder) {
  const inside = insideFolder(file.path, folder);
  const full = inside ?? String(file.path || '');
  return full.slice(0, Math.max(0, full.length - String(file.name || '').length)).replace(/[/\\]$/, '');
}

/** A path a tool wrote (often the whole path on the disk) as the file pane wants it: inside the folder, from its root. */
export function insideFolder(file, dir) {
  const p = String(file || '')
    .replace(/\\/g, '/')
    .replace(/\/+$/, '');
  const root = String(dir || '')
    .replace(/\\/g, '/')
    .replace(/\/+$/, '');
  if (!p) return null;
  if (/^(?:[A-Za-z]:)?\//.test(p)) {
    if (!root || !(p === root || p.startsWith(`${root}/`))) return null;
    return p === root ? null : p.slice(root.length + 1) || null;
  }
  const clean = p.replace(/^\.\//, '');
  return clean && !clean.startsWith('../') ? clean : null;
}
