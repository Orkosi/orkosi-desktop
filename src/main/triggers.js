'use strict';

/**
 * triggers.js — a message a coding tool is started on, in a folder, when something happens: a pull request is opened
 * or updated on the folder's repository, a check of the branch's pull request fails, a new task is assigned in
 * Orkosi, or a file changes in the folder. The sister of schedules.js: the same run (the person's own tool, started
 * in a terminal of the folder as the button starts it, or in a new branch folder), on an event instead of a time.
 *
 * Nothing listens on the network: each source is asked at a modest pace (EVERY_MS, said on the screen), only
 * through what the app already reads with the person's own connections (gh, glab, the Bitbucket, Azure DevOps and
 * Gitea connections of Settings, the public API of Orkosi, the disk). A trigger works while the app is open; while
 * it is closed nothing is looked at, and what happened meanwhile is taken as seen when it opens again.
 *
 * Once per event: a source answers the events that are there now, each with a key; a key not seen before fires the
 * trigger, once. The first look only learns what is there. While the tool a trigger started is still at work, what
 * happens is taken as seen and nothing new starts (its own commits and files are not its own events). A trigger
 * turned on again starts from what is there then.
 */

const crypto = require('node:crypto');

const KINDS = ['pull', 'checks', 'task', 'file'];
/** How often each source is asked, per trigger: the pace a person is told. */
const EVERY_MS = { pull: 2 * 60 * 1000, checks: 2 * 60 * 1000, task: 60 * 1000, file: 30 * 1000 };
const PACE = { pull: 'looks every 2 minutes', checks: 'looks every 2 minutes', task: 'looks every minute', file: 'looks every 30 seconds' };
const WORDS = {
  pull: 'When a pull request is opened or updated',
  checks: 'When a check of this branch’s pull request fails',
  task: 'When a new task is assigned in Orkosi',
  file: 'When a file changes in this folder',
};
const MOST = 10; // triggers a folder may have
const FIRES = 30; // the last runs kept of each
const SEEN = 400; // the keys kept on the disk; a larger set is kept while the app runs only (a restart learns it again)
const ABOUT = 600; // characters of the reason the tool is told

/** The event a person chose, as the app keeps it; throws with plain words on what is no event. @param {any} input */
function cleanEvent(input) {
  const kind = String(input?.kind || '');
  if (!KINDS.includes(kind)) throw new Error('Choose what starts it.');
  const event = { kind };
  if (kind === 'file') {
    const within = String(input.path || '')
      .trim()
      .replace(/\\/g, '/')
      .replace(/^\.?\/+/, '')
      .replace(/\/+$/, '');
    if (within.length > 200) throw new Error('That path is too long.');
    if (within.split('/').some((part) => part === '..'))
      throw new Error('Name a folder or a file inside this folder, like src or docs/notes.md.');
    if (within) event.path = within;
  }
  return event;
}

/** What a person wrote, as the app keeps it; throws with plain words on what cannot be kept. @param {any} input */
function clean(input) {
  const message = String(input?.message || '').trim();
  if (!message) throw new Error('Write what the tool is asked to do.');
  if (message.length > 4000) throw new Error('That message is too long: 4,000 characters at most.');
  const event = cleanEvent(input?.event);
  const agent = String(input?.agent || '');
  if (!/^[a-z0-9-]{1,40}$/.test(agent)) throw new Error('Choose a coding tool first.');
  return { message, event, agent, ...(input?.branch === true ? { branch: true } : {}) };
}

/** "When a file changes in src", for the list. @param {{ kind: string, path?: string }} event */
function wordsOf(event) {
  if (event.kind === 'file' && event.path) return `When a file changes in ${event.path}`;
  return WORDS[event.kind];
}

const oneLine = (text) =>
  String(text ?? '')
    .replace(/[\s\p{C}]+/gu, ' ')
    .trim();

/** The reason the tool is told, from the events that fired: the words of each, a few at most. @param {{ words: string }[]} fresh */
function aboutOf(fresh) {
  const said = fresh.slice(0, 5).map((e) => oneLine(e.words));
  const more = fresh.length > 5 ? ` And ${fresh.length - 5} more.` : '';
  return `${said.join(' ')}${more}`.slice(0, ABOUT);
}

/** The path a file's key names (trigger-files.js writes `path@mark`). */
const pathOfKey = (key) => key.slice(0, key.lastIndexOf('@'));

/**
 * @param {{
 *   store: { get: (k: string) => any, set: (v: object) => void },
 *   sources: Record<string, (workspaceId: string, event: any) => Promise<{ key: string, words: string }[]>>,
 *     one per kind: the events there now, or a throw in plain words when the source cannot be read
 *   run: (trigger: any, message: string) => Promise<{ id: string, folder?: string, branch?: string }>,
 *   exists: (workspaceId: string) => boolean,
 *   canBranch?: (workspaceId: string) => boolean,
 *   isOpen?: (terminalId: string) => boolean,
 *   now?: () => Date,
 *   onFire?: (trigger: any, last: any) => void,
 *   onLooked?: (trigger: any) => void,
 * }} deps
 */
function createTriggers({
  store,
  sources,
  run,
  exists,
  canBranch = () => false,
  isOpen = () => false,
  now = () => new Date(),
  onFire = () => {},
  onLooked = () => {},
}) {
  const all = () => (Array.isArray(store.get('triggers')) ? store.get('triggers') : []);
  const save = (list) => store.set({ triggers: list });
  const put = (trigger) => {
    save(all().map((t) => (t.id === trigger.id ? trigger : t)));
    return trigger;
  };
  const must = (id) => {
    const found = all().find((t) => t.id === id);
    if (!found) throw new Error('That trigger is no longer there.');
    return found;
  };
  // the keys seen, per trigger: all of them while the app runs; on the disk when they are few, so an app opened
  // again fires on nothing it saw (a larger set is not kept in part: a part would make the rest look new)
  const memory = new Map();
  const seenOf = (t) => {
    if (memory.has(t.id)) return memory.get(t.id);
    return Array.isArray(t.seen) ? new Set(t.seen) : null;
  };
  const withSeen = (t, keys) => {
    memory.set(t.id, keys);
    return { ...t, seen: keys.size <= SEEN ? [...keys] : null };
  };
  const shown = ({ seen: _seen, ...t }) => ({
    ...t,
    words: wordsOf(t.event),
    pace: PACE[t.event.kind],
    fires: (t.fires || []).map((f) => ({ ...f, open: Boolean(f.terminal && isOpen(f.terminal)) })),
  });
  /** Whether the tool a trigger last started is still at work: in its terminal, and neither finished nor ended. */
  const atWork = (t) =>
    t.last?.state === 'started' && Boolean(t.last.terminal) && !['finished', 'ended'].includes(t.last.came) && isOpen(t.last.terminal);
  const fired = (t, last) => ({ ...t, last, fires: [last, ...(t.fires || [])].slice(0, FIRES) });
  const busy = new Set();

  /** Starts the tool on a trigger's message, told why, and notes how that went. */
  async function fire(trigger, at, about) {
    let last;
    try {
      const terminal = await run(trigger, `${trigger.message}\n\nYou were started because: ${about}`);
      last = { at: at.toISOString(), state: 'started', terminal: terminal?.id || null, about };
      if (terminal?.folder) Object.assign(last, { folder: terminal.folder, branch: terminal.branch });
    } catch (err) {
      last = { at: at.toISOString(), state: 'failed', why: String(err?.message || err).slice(0, 300), about };
    }
    const still = all().find((t) => t.id === trigger.id);
    if (!still) return null; // removed while its tool was starting
    const kept = put(fired(still, last));
    onFire(kept, last);
    return kept;
  }

  /** Asks a trigger's source once; fires on what is new. @returns {Promise<any|null>} the trigger as it is then */
  async function look(trigger, at) {
    if (busy.has(trigger.id)) return all().find((t) => t.id === trigger.id) || null;
    busy.add(trigger.id);
    try {
      const looked = (why = null) => {
        const still = all().find((t) => t.id === trigger.id);
        if (!still) return null;
        const kept = put({ ...still, looked: { at: at.toISOString(), why } });
        onLooked(kept);
        return kept;
      };
      if (!exists(trigger.workspaceId)) return looked('Its folder is no longer on this computer.');
      let items;
      try {
        items = await sources[trigger.event.kind](trigger.workspaceId, trigger.event);
      } catch (err) {
        return looked(String(err?.message || err).slice(0, 300));
      }
      const still = all().find((t) => t.id === trigger.id);
      if (!still) return null;
      const keys = new Set(items.map((i) => i.key));
      const seen = seenOf(still);
      // the first look only learns what is there; while its tool is at work, what happens is taken as seen
      if (!seen || atWork(still)) {
        put(withSeen(still, keys));
        return looked();
      }
      const fresh = items.filter((i) => !i.key || !seen.has(i.key));
      if (still.event.kind === 'file') {
        const here = new Set(items.map((i) => pathOfKey(i.key)));
        for (const key of seen) if (!here.has(pathOfKey(key))) fresh.push({ key, words: `${pathOfKey(key)} was removed.` });
      }
      const kept = put(withSeen(still, keys));
      const after = looked();
      if (!fresh.length || !after) return after;
      return (await fire({ ...kept, looked: after.looked }, at, aboutOf(fresh))) || null;
    } finally {
      busy.delete(trigger.id);
    }
  }

  return {
    /** @param {string} workspaceId */
    list: (workspaceId) =>
      all()
        .filter((t) => t.workspaceId === workspaceId)
        .map(shown),
    /** Keeps one more; its first look follows (it learns what is there, and fires on nothing). @param {string} workspaceId @param {any} input */
    add(workspaceId, input) {
      if (!exists(workspaceId)) throw new Error('That folder is no longer on this computer.');
      if (all().filter((t) => t.workspaceId === workspaceId).length >= MOST) throw new Error(`A folder has ${MOST} triggers at most.`);
      const kept = clean(input);
      if (kept.branch && !canBranch(workspaceId)) {
        throw new Error('This folder has no branches: a new branch folder for each run needs a git repository on this computer.');
      }
      const trigger = {
        id: crypto.randomUUID(),
        workspaceId,
        ...kept,
        on: true,
        madeAt: now().toISOString(),
        looked: null,
        last: null,
        fires: [],
      };
      save([...all(), trigger]);
      look(trigger, now()).catch(() => {});
      return shown(trigger);
    },
    /**
     * What an event would read now, before it is kept: how many events are there, or why the source cannot be read.
     * @param {string} workspaceId @param {any} event
     */
    async preview(workspaceId, event) {
      const kept = cleanEvent(event);
      if (!exists(workspaceId)) throw new Error('That folder is no longer on this computer.');
      try {
        const items = await sources[kept.kind](workspaceId, kept);
        return { ok: true, words: wordsOf(kept), pace: PACE[kept.kind], count: items.length };
      } catch (err) {
        return { ok: false, words: wordsOf(kept), pace: PACE[kept.kind], why: String(err?.message || err).slice(0, 300) };
      }
    },
    /** What a terminal says of itself, as schedules.js hears it: a fire keeps what became of its tool. */
    heard({ id, activity, why, exitCode }) {
      const came =
        exitCode !== undefined ? 'ended' : activity !== 'waiting' ? null : why === 'done' ? 'finished' : why === 'asks' ? 'asks' : 'waits';
      if (!came) return;
      for (const t of all()) {
        const fire = (t.fires || []).find((f) => f.terminal === id);
        if (!fire || ['finished', 'ended', came].includes(fire.came)) continue;
        const next = { ...fire, came };
        put({ ...t, last: t.last?.at === fire.at ? next : t.last, fires: t.fires.map((f) => (f === fire ? next : f)) });
      }
    },
    /** Pauses one, or starts it again from what is there then. @param {string} id @param {boolean} on */
    turn(id, on) {
      const trigger = must(id);
      memory.delete(id);
      const kept = put({ ...trigger, on: Boolean(on), seen: null });
      if (on) look(kept, now()).catch(() => {});
      return shown(kept);
    },
    /** @param {string} id */
    remove(id) {
      memory.delete(id);
      save(all().filter((t) => t.id !== id));
    },
    /** When a folder goes, so do its triggers. @param {string} workspaceId */
    forget(workspaceId) {
      for (const t of all()) if (t.workspaceId === workspaceId) memory.delete(t.id);
      save(all().filter((t) => t.workspaceId !== workspaceId));
    },
    /** Asked for by the person: looks now, whatever the pace, and fires on what is new. @param {string} id */
    lookNow: async (id) => shown((await look(must(id), now())) || must(id)),
    /** Looks at every trigger that is on and whose pace has come round; one source at a time. @returns {Promise<number>} how many were looked at */
    async tick() {
      const at = now();
      const due = all().filter((t) => t.on && (!t.looked || at.getTime() - new Date(t.looked.at).getTime() >= EVERY_MS[t.event.kind]));
      for (const trigger of due) await look(trigger, at).catch(() => {});
      return due.length;
    },
  };
}

module.exports = { createTriggers, clean, cleanEvent, wordsOf, aboutOf, KINDS, EVERY_MS, PACE, WORDS };
