/**
 * worklist.js — what the list at the left of the app is made of: the work on this computer (a task's folder, a chat
 * in a folder) and the tasks of the product in front that are not here, one line each, under the day each was last
 * touched. Nothing here draws: Build.jsx draws the lines, Welcome.jsx the steps.
 */
import { TAKEABLE } from './task-words.js';

const DAY = 24 * 60 * 60 * 1000;

/** "3m", "2h", "5d": how long ago, in as few letters as a list has room for. */
export function ageOf(when, now = Date.now()) {
  const ms = now - (typeof when === 'number' ? when : Date.parse(when || ''));
  if (!Number.isFinite(ms) || (typeof when === 'number' && !when)) return '';
  if (ms < 60 * 1000) return 'now';
  if (ms < 60 * 60 * 1000) return `${Math.floor(ms / 60000)}m`;
  if (ms < DAY) return `${Math.floor(ms / 3600000)}h`;
  if (ms < 60 * DAY) return `${Math.floor(ms / DAY)}d`;
  return `${Math.floor(ms / (30 * DAY))}mo`;
}

const atOf = (item) => (typeof item.at === 'number' ? item.at : Date.parse(item.usedAt || item.openedAt || '') || 0);

/** What is listed under the day it was last touched: Today, Yesterday, Last 7 days, Earlier; the newest first. */
export function byDay(items, now = Date.now()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const names = ['Today', 'Yesterday', 'Last 7 days', 'Earlier'];
  const days = names.map((name) => ({ name, list: [] }));
  for (const item of [...items].sort((a, b) => atOf(b) - atOf(a))) {
    const t = atOf(item);
    days[t >= start.getTime() ? 0 : t >= start.getTime() - DAY ? 1 : t >= start.getTime() - 7 * DAY ? 2 : 3].list.push(item);
  }
  return days.filter((d) => d.list.length);
}

/** The states in which nothing more happens to a task and nothing of it is worth a line. */
const OVER = new Set(['cancelled', 'rejected_by_guard', 'platform_fault', 'superseded', 'archived']);
/** The states in which Orkosi is at work on a task. */
const AT_WORK = new Set(['triage', 'queued', 'pending', 'in_progress', 'review', 'review_claimed', 'merge_pending', 'merging']);
/** The states in which a task waits for its person. */
const ASKS = new Set(['waiting_for_user', 'pending_approval', 'blocked']);
const FINE = new Set(['approved', 'verified', 'merged', 'done']);

/** What a task that is not on this computer is doing, in one word the list can draw: its dot and its small icon. */
export function farStateOf(task) {
  if (TAKEABLE.has(task.status)) return 'ready';
  if (ASKS.has(task.status)) return 'asks';
  if (AT_WORK.has(task.status)) return 'working';
  if (FINE.has(task.status)) return 'done';
  return task.status === 'failed' ? 'failed' : 'idle';
}

/**
 * The lines of the list: every folder of work on this computer, and the tasks of the product in front that are not
 * here. A task that can be taken is always listed; the others the newest first, until `most` tasks are listed
 * (`all`: every one). `hidden` says how many were left out. A task that waits for its person (`waiting`: their ids)
 * has its line under "Waiting for you" and none here.
 * @returns {{ lines: Array<{ key: string, at: number, workspace?: object, task?: object }>, hidden: number }}
 */
export function linesOf({ workspaces = [], tasks = [], waiting = [], most = 8, all = false }) {
  const here = new Set(workspaces.filter((w) => w.taskId != null).map((w) => Number(w.taskId)));
  const asked = new Set(waiting.map(Number));
  const far = tasks
    .filter((t) => !here.has(Number(t.id)) && !asked.has(Number(t.id)) && !OVER.has(t.status))
    .map((t) => ({ key: `t${t.id}`, at: Date.parse(t.updated_at || t.created_at || '') || 0, task: t }))
    .sort((a, b) => b.at - a.at);
  const ready = far.filter((line) => TAKEABLE.has(line.task.status));
  const room = Math.max(0, most - ready.length);
  const rest = far.filter((line) => !TAKEABLE.has(line.task.status));
  const shown = all ? far : [...ready, ...rest.slice(0, room)];
  return {
    lines: [...workspaces.map((w) => ({ key: `w${w.id}`, at: atOf(w), workspace: w })), ...shown],
    hidden: far.length - shown.length,
  };
}

/**
 * The steps before a task is built on this computer, each checked against the computer as it is now. `known` is
 * false while the app is still looking (the tools, the products), so nothing is said to be missing too early.
 * `ready`: what the app read of this computer for the tool that would start (ready.js): the tool step is done only
 * when a tool is there and nothing that blocks a take is missing (git, a tool too old); null while it is being read.
 */
export function stepsOf({ state, tools, agents, products, workspaces, built, ready }) {
  // (undefined: nothing was read for this screen, the tools' list decides; null: still being read)
  const toolDone = agents.length > 0 && (ready === undefined ? Boolean(tools?.git) : ready !== null && !ready.blocked);
  return [
    { id: 'account', words: 'Sign in to Orkosi', done: Boolean(state.signedIn), known: true },
    { id: 'computer', words: 'Connect this computer', done: Boolean(state.connected), known: true },
    { id: 'tool', words: 'Your coding tool', done: toolDone, known: Boolean(tools) && (agents.length === 0 || ready !== null) },
    { id: 'product', words: 'A product to work on', done: (products || []).length > 0, known: products !== null || !state.connected },
    { id: 'task', words: 'Build a task here', done: Boolean(built) || workspaces.some((w) => w.kind !== 'folder'), known: true },
  ];
}

/**
 * Who a task is with, as Orkosi's board says it (GET /api/customer/tasks/board: `assignee_actor`,
 * `assigned_user_id`, `assignee_kind` of each card), by the task's id. A card that names nobody says nothing.
 * @param {Array<object>} cards
 * @returns {Map<number, { agent?: { id: string, name: string, face_key?: string|null, face_url?: string|null },
 *   person?: { id: string, name: string }, nobody?: boolean }>}
 */
export function whoOf(cards = []) {
  const out = new Map();
  for (const card of Array.isArray(cards) ? cards : []) {
    const id = Number(card?.id);
    if (!Number.isFinite(id)) continue;
    const actor = card.assignee_actor && typeof card.assignee_actor === 'object' ? card.assignee_actor : null;
    if (actor?.persona_id)
      out.set(id, {
        agent: {
          id: String(actor.persona_id),
          name: String(actor.name || 'Agent'),
          face_key: actor.face_key || null,
          face_url: actor.face_url || null,
          face: actor.face || null,
        },
      });
    else if (actor?.kind === 'human' && actor.id != null) out.set(id, { person: { id: String(actor.id), name: String(actor.name || '') } });
    else if (card.assigned_user_id != null) out.set(id, { person: { id: String(card.assigned_user_id), name: '' } });
    else if (card.assignee_kind === 'none') out.set(id, { nobody: true });
  }
  return out;
}

/**
 * The lines under who does each, as the left bar draws them: the product first (the work on this computer, a task you took
 * on another computer, a task assigned to you), then every agent of the workspace (the first one first, also one with
 * nothing to do), then a person of the workspace who has a task, "Orkosi" (a task no agent is named for: Orkosi's
 * own builder has it) and "Nobody yet". Inside a group the newest line stands first.
 * `workingOf(line)`: whether the work of a line on this computer is under way right now.
 * @returns {Array<{ key: string, kind: 'you'|'agent'|'person'|'orkosi'|'nobody', name: string, role: string,
 *   agent?: object, lines: Array<object>, working: number, asks: number }>}
 */
export function groupsOf({ product, lines = [], agents = [], who = new Map(), people = [], me = null, workingOf = () => false }) {
  const groups = new Map();
  const group = (key, make) => {
    if (!groups.has(key)) groups.set(key, { key, role: '', lines: [], working: 0, asks: 0, ...make() });
    return groups.get(key);
  };
  const myId = me?.id != null ? String(me.id) : null;
  const you = group('you', () => ({ kind: 'you', name: product?.name || product?.slug || 'Unassigned' }));
  const active = (Array.isArray(agents) ? agents : []).filter((a) => a && a.id != null && a.status !== 'archived');
  for (const a of [...active].sort(
    (x, y) => Number(Boolean(y.is_primary)) - Number(Boolean(x.is_primary)) || String(x.name).localeCompare(String(y.name)),
  ))
    group(`agent:${a.id}`, () => ({ kind: 'agent', name: String(a.name || 'Agent'), role: String(a.role || ''), agent: a }));
  const personName = (id, fallback) => people.find((p) => String(p.id) === id)?.name || fallback || 'A person of the workspace';

  for (const line of lines) {
    let to;
    if (line.workspace) to = you;
    else {
      const task = line.task;
      const said = who.get(Number(task.id)) || null;
      if (task.built_by?.state === 'with_you') to = you;
      else if (said?.agent) to = group(`agent:${said.agent.id}`, () => ({ kind: 'agent', name: said.agent.name, agent: said.agent }));
      else if (said?.person)
        to =
          myId && said.person.id === myId
            ? you
            : group(`person:${said.person.id}`, () => ({ kind: 'person', name: personName(said.person.id, said.person.name) }));
      else if (said?.nobody) to = group('nobody', () => ({ kind: 'nobody', name: 'Nobody yet' }));
      else to = group('orkosi', () => ({ kind: 'orkosi', name: 'Orkosi', role: 'Builds what no agent is named for' }));
    }
    to.lines.push(line);
    const far = line.task ? farStateOf(line.task) : null;
    if (line.workspace ? workingOf(line) : far === 'working' && line.task.built_by?.state !== 'with_you') to.working += 1;
    if (far === 'asks') to.asks += 1;
  }
  const order = { you: 0, agent: 1, person: 2, orkosi: 3, nobody: 4 };
  const list = [...groups.values()].filter((g) => g.kind === 'you' || g.kind === 'agent' || g.lines.length > 0);
  for (const g of list) g.lines.sort((a, b) => b.at - a.at);
  return list.sort((a, b) => order[a.kind] - order[b.kind]); // (a stable sort: the agents keep the order they were given)
}

/** What stands under a group's name: what its work is doing now, else what it is. */
export function groupLineOf(g, toolName = '') {
  if (g.asks > 0 && g.kind !== 'you') return g.asks === 1 ? '1 waits for you' : `${g.asks} wait for you`;
  if (g.working > 0) return `${g.working} working`;
  if (g.kind === 'you') return toolName ? `${toolName} on this computer` : 'On this computer';
  if (g.kind === 'agent') return g.role || (g.lines.length ? 'Agent' : 'Nothing to do right now');
  if (g.kind === 'person') return 'In your workspace';
  if (g.kind === 'nobody') return 'Not given to anyone';
  return g.role;
}

/**
 * What the coding tools used today on this computer, for the strip at the foot of the bar: per tool, the tokens it
 * was sent and answered (what it read again from its own memory of a conversation is left out, as it dwarfs the
 * rest and is not work). Counted from the tools' own records (usage.js): a count, never a share of anybody's plan.
 * @param {{ days?: { day: string, tools: Record<string, { answers: number, input: number, output: number, cacheWrite: number }> }[] }|null} use
 * @param {string} today YYYY-MM-DD on this computer's clock
 * @returns {{ tool: string, tokens: number, answers: number }[]} the most used first; none when nothing was used
 */
export function usedOf(use, today) {
  const day = (use?.days || []).find((d) => d.day === today);
  if (!day) return [];
  return Object.entries(day.tools || {})
    .map(([tool, t]) => ({ tool, tokens: (t.input || 0) + (t.cacheWrite || 0) + (t.output || 0), answers: t.answers || 0 }))
    .filter((t) => t.tokens > 0)
    .sort((a, b) => b.tokens - a.tokens);
}

/** The day of a moment on this computer's clock, as YYYY-MM-DD (the same day usage.js counts under). */
export function dayOf(now = Date.now()) {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
