'use strict';

/**
 * chat-marks.js — what the app itself keeps about the chats of the left list and the conversations of a folder:
 * which are pinned and in what order, the name the person gave one, and which conversation is a fork of which.
 *
 * Nothing here is written into a coding tool's own files: it is the app's own record, kept in its settings under
 * `chatMarks`. A row of the left list is named by its key (`w<workspace id>` for a folder or a task built here,
 * `t<task id>` for a task of Orkosi's agents that is not here); a conversation by its tool and the tool's own id of
 * it (`s:<tool>:<session id>`), which stays the same when the tool resumes it, so a name survives a restart of the
 * app and a resume of the conversation.
 */

const MOST_NAME = 120;
const MOST_PINS = 60;

/** The key of a folder's row. @param {string} workspaceId */
const rowKey = (workspaceId) => `w${workspaceId}`;
/** The key of the row of a task that is not on this computer. @param {number|string} taskId */
const taskKey = (taskId) => `t${taskId}`;
/** The key of a conversation of a tool. @param {string} agent @param {string} sessionId */
const sessionKey = (agent, sessionId) => `s:${agent}:${sessionId}`;

/** A name as it is kept: one line, no control characters, at most MOST_NAME letters; '' for no name. */
const cleanName = (text) =>
  String(text ?? '')
    .replace(/[\s\p{C}]+/gu, ' ')
    .trim()
    .slice(0, MOST_NAME);

/** The words of a fork's automatic name: the name of the conversation it came from, with a mark. */
const forkName = (fromName) => `${cleanName(fromName) || 'A conversation'} · fork`;

const isKey = (key) => typeof key === 'string' && /^(w.+|t\d+|s:[a-z0-9-]+:[A-Za-z0-9][A-Za-z0-9_-]{7,79})$/.test(key) && key.length <= 400;

/**
 * @param {{ get: () => any, set: (marks: object) => void, exists?: (key: string) => boolean, now?: () => string }} deps
 *   `get`/`set`: the record as the settings keep it; `exists`: whether the row or conversation of a key still is
 *   (a pinned folder that was removed leaves no ghost: its pin and name go with it)
 */
function createChatMarks({ get, set, exists = () => true, now = () => new Date().toISOString() }) {
  const read = () => {
    const kept = get();
    const marks = kept && typeof kept === 'object' ? kept : {};
    return {
      pins: Array.isArray(marks.pins) ? marks.pins.filter(isKey) : [],
      names: Object.fromEntries(
        Object.entries(marks.names && typeof marks.names === 'object' ? marks.names : {}).filter(([k, v]) => isKey(k) && cleanName(v)),
      ),
      forks: Object.fromEntries(
        Object.entries(marks.forks && typeof marks.forks === 'object' ? marks.forks : {}).filter(
          ([k, v]) => isKey(k) && v && typeof v === 'object' && isKey(v.from),
        ),
      ),
    };
  };
  const write = (marks) => {
    set(marks);
    return all();
  };
  /** Everything, with the pins of rows that are gone left out (and dropped from the record). */
  function all() {
    const marks = read();
    const gone = marks.pins.filter((key) => !exists(key));
    if (gone.length) {
      marks.pins = marks.pins.filter((key) => exists(key));
      for (const key of gone) delete marks.names[key];
      set(marks);
    }
    return marks;
  }
  const pending = new Map(); // a chat or terminal started as a fork, until the tool says the new conversation's id

  return {
    all,
    rowKey,
    taskKey,
    sessionKey,
    /** Pins a row or conversation (at the end of the pinned ones), or unpins it. */
    pin(key, on = true) {
      if (!isKey(key)) throw new Error('That is not something that can be pinned.');
      const marks = read();
      const rest = marks.pins.filter((k) => k !== key);
      return write({ ...marks, pins: on ? [...rest, key].slice(-MOST_PINS) : rest });
    },
    /**
     * Puts a pinned row before another pinned one (`before`), or last (`null`). The window names the neighbour it
     * sees, so a pin whose row is not shown just now (a task of another product) never gets in the way.
     */
    placePin(key, before = null) {
      const marks = read();
      if (!marks.pins.includes(key) || key === before) return all();
      const rest = marks.pins.filter((k) => k !== key);
      const at = before ? rest.indexOf(before) : -1;
      const pins = at < 0 ? [...rest, key] : [...rest.slice(0, at), key, ...rest.slice(at)];
      return write({ ...marks, pins });
    },
    /** The name the person gives something; empty words take it away (the automatic name shows again). */
    setName(key, text) {
      if (!isKey(key)) throw new Error('That is not something that can be named.');
      const marks = read();
      const name = cleanName(text);
      const names = { ...marks.names };
      if (name) names[key] = name;
      else delete names[key];
      return write({ ...marks, names });
    },
    nameOf: (key) => read().names[key] || null,
    /** Which conversation one is a fork of, with the words the source went by at the time. */
    forkOf: (key) => read().forks[key] || null,
    /** A new conversation that is a fork of another: recorded, with the name the fork goes by unless it has one. */
    forked(key, from, fromName) {
      if (!isKey(key) || !isKey(from) || key === from) return all();
      const marks = read();
      const name = cleanName(fromName) || marks.names[from] || '';
      return write({ ...marks, forks: { ...marks.forks, [key]: { from, fromName: name, at: now() } } });
    },
    /**
     * A chat or terminal that was just started as a fork: once the tool says which conversation it made
     * (`heard`), the fork is recorded under that id. @param {string} id @param {{ from: string, fromName: string }} of
     */
    expectFork(id, of) {
      pending.set(String(id), of);
    },
    /** What a chat or terminal said about its conversation: `{ id, agent, sessionId | session }`. */
    heard(said) {
      const of = pending.get(String(said?.id || ''));
      const sessionId = said?.sessionId || said?.session;
      if (!of || !said?.agent || typeof sessionId !== 'string') return null;
      pending.delete(String(said.id));
      const key = sessionKey(said.agent, sessionId);
      if (key === of.from) return null; // the tool resumed the conversation itself instead of forking it
      this.forked(key, of.from, of.fromName);
      return key;
    },
    /** Everything kept about a row or conversation goes with it. */
    forget(key) {
      const marks = read();
      const names = { ...marks.names };
      delete names[key];
      return write({ ...marks, names, pins: marks.pins.filter((k) => k !== key) });
    },
    /**
     * The conversations and rows whose given name holds every word asked for.
     * @param {string} query @returns {{ key: string, name: string }[]}
     */
    findNamed(query) {
      const words = String(query || '')
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);
      if (!words.length) return [];
      return Object.entries(read().names)
        .filter(([, name]) => words.every((w) => name.toLowerCase().includes(w)))
        .map(([key, name]) => ({ key, name }));
    },
  };
}

module.exports = { createChatMarks, rowKey, taskKey, sessionKey, cleanName, forkName, MOST_NAME, MOST_PINS };
