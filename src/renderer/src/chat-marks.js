/**
 * chat-marks.js — the rules of the pinned and named chats of the left list and of the conversations of a folder
 * (what main/chat-marks.js keeps), without drawing anything: which lines stand in the "Pinned" group and in what
 * order, the name a row or conversation goes by, the words of a fork, and the name a branch for a fork gets.
 */

/** The key of a line of the left list (worklist.js linesOf): a folder's or a task's. */
export const lineKey = (line) => (line.workspace ? `w${line.workspace.id}` : `t${line.task.id}`);
/** The key of a folder's row. */
export const rowKey = (workspaceId) => `w${workspaceId}`;
/** The key of a conversation of a tool: the tool's own id of it, which a resume keeps. */
export const sessionKey = (agent, sessionId) => `s:${agent}:${sessionId}`;

/** A name as the person wrote it, made one line; '' for none. */
export const cleanName = (text) =>
  String(text ?? '')
    .replace(/[\s\p{C}]+/gu, ' ')
    .trim()
    .slice(0, 120);

/**
 * The lines in the person's pin order, and the rest as they were. A pin whose line is not in the list (a folder
 * removed, a task of another product) shows nothing: no ghost row.
 * @param {Array<{ key: string }>} lines @param {string[]} pins
 * @returns {{ pinned: Array<object>, rest: Array<object> }}
 */
export function splitPinned(lines, pins = []) {
  const byKey = new Map(lines.map((line) => [lineKey(line), line]));
  const pinned = [];
  const seen = new Set();
  for (const key of pins) {
    const line = byKey.get(key);
    if (line && !seen.has(key)) {
      seen.add(key);
      pinned.push(line);
    }
  }
  return { pinned, rest: lines.filter((line) => !seen.has(lineKey(line))) };
}

/** The words of a fork's mark in a list: where it came from. */
export const forkWords = (fork) => (fork ? `from ${fork.fromName || 'another conversation'}` : '');

/**
 * The name something goes by: the one the person gave it, else a fork's automatic one, else what the tool or the
 * folder calls it.
 * @param {{ key: string, names?: Record<string, string>, forks?: Record<string, { fromName?: string }>, fallback: string }} a
 */
export function shownName({ key, names = {}, forks = {}, fallback }) {
  if (names[key]) return names[key];
  if (forks[key]) return `${forks[key].fromName || 'A conversation'} · fork`;
  return fallback;
}

/**
 * The pins of tasks that are over (done, cancelled, archived…) as the list of the product says: they leave the
 * "Pinned" group by themselves. @param {string[]} pins @param {Array<{ id: number|string, status: string }>} tasks
 */
export function stalePins(pins, tasks) {
  const over = new Set(['done', 'merged', 'cancelled', 'rejected_by_guard', 'platform_fault', 'superseded', 'archived', 'failed']);
  const gone = new Set(tasks.filter((t) => over.has(t.status)).map((t) => `t${t.id}`));
  return pins.filter((key) => gone.has(key));
}

/**
 * A branch name for a conversation continued in a folder of its own: "fork/" and the conversation's name in the
 * letters a branch takes, short. @param {string} name @param {Date|number} [now]
 */
export function forkBranchName(name, now = Date.now()) {
  const words = cleanName(name)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  const d = new Date(now);
  const stamp = `${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
  return `fork/${words || 'chat'}-${stamp}`;
}

/** Whether a given name holds every word asked for. */
export const nameMatches = (name, words) => Boolean(name) && words.every((w) => name.toLowerCase().includes(w));
