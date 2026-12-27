'use strict';

/**
 * chat-queue.js — the messages a person writes while their coding tool is still at work on the one before. Each
 * chat has a queue of its own, kept in the app's settings so it is there after a switch to another chat and after
 * the app is closed and opened again. One message is sent each time a turn of the tool ends; the person may also
 * send one now (interrupting the tool is their choice, made elsewhere), change, remove and reorder them.
 *
 * A queue is "held" when it must not send by itself: after the person stopped the tool, after a message could not
 * be given to the tool, and when the app has just opened (what was kept from last time waits for the person's word).
 *
 * (After the idea of Orca's queued messages: stablyai/orca, MIT, NOTICE.md. The code here is this app's own.)
 */

const MOST_MESSAGES = 50;
const { messageText } = require('./chat-input');
const SENDING_MS = 2000;

/**
 * @param {{
 *   store: { get(key: string): any, set(patch: object): any },
 *   beforeSend?: (id: string) => Promise<void>,
 *   send: (id: string, text: string, revision?: string) => boolean|Promise<boolean>,
 *   working: (id: string) => boolean,
 *   emit: (channel: string, payload: any) => void,
 *   now?: () => string,
 *   newId?: () => string,
 * }} deps `send`: gives one message to the tool of a chat (false when it could not); `working`: whether that tool
 *   is at work right now.
 */
function createChatQueue({ store, beforeSend, send, working, emit, now = () => new Date().toISOString(), newId = null }) {
  let n = 0;
  const idOf = newId || (() => `q-${Date.now().toString(36)}-${(n += 1)}`);
  /** @type {Map<string, { list: { id: string, text: string, at: string }[], held: string|null, sending: number, pending?: Promise<boolean>, dispatching?: string }>} */
  const queues = new Map();

  // what was kept: every queue with messages waits for the person's word, so nothing is sent as the app opens
  const kept = store.get('chatQueues');
  if (kept && typeof kept === 'object') {
    for (const [id, q] of Object.entries(kept)) {
      const list = Array.isArray(q?.list)
        ? q.list
            .filter((m) => m && typeof m.text === 'string' && m.text.trim())
            .slice(0, MOST_MESSAGES)
            .map((m) => ({ id: typeof m.id === 'string' ? m.id : idOf(), text: m.text, revision: m.revision, at: String(m.at || now()) }))
        : [];
      if (list.length) queues.set(id, { list, held: 'restart', sending: 0 });
    }
  }

  const save = () => {
    const out = {};
    for (const [id, q] of queues) if (q.list.length) out[id] = { list: q.list, held: q.held };
    store.set({ chatQueues: out });
  };
  const entry = (id) => {
    if (!queues.has(id)) queues.set(id, { list: [], held: null, sending: 0 });
    return queues.get(id);
  };
  const publicOf = (id) => {
    const q = queues.get(id);
    return { id, list: q ? q.list.slice() : [], held: q?.held || null };
  };
  const changed = (id) => {
    save();
    emit('chat:queue', publicOf(id));
    return publicOf(id);
  };
  const clean = messageText;

  // Checkpoints can take seconds. Share one preparation per chat and select the message only
  // when the checkpoint finishes, so edits, removals, reordering and stops all take effect.
  function kick(id) {
    const q = queues.get(id);
    if (q?.pending) return q.pending;
    if (!q || !q.list.length || q.held || working(id)) return Promise.resolve(false);
    if (q.sending && Date.now() - q.sending < SENDING_MS) return Promise.resolve(false);
    q.pending = Promise.resolve()
      .then(() => beforeSend?.(id))
      .then(async () => {
        if (queues.get(id) !== q || !q.list.length || q.held || working(id)) return false;
        const first = q.list[0];
        q.sending = Date.now();
        q.dispatching = first.id;
        const sent = await send(id, messageText(first.text), first.revision);
        if (!sent) return failed();
        if (queues.get(id) === q) {
          q.list.shift();
          if (!q.list.length) q.held = null;
          changed(id);
        }
        return true;
      })
      .catch(failed)
      .finally(() => {
        delete q.dispatching;
        delete q.pending;
      });
    return q.pending;

    function failed(err) {
      q.sending = 0;
      if (queues.get(id) === q && q.list.length && !q.held) {
        q.held = err?.code === 'STALE_TASK' ? 'stale' : err?.code === 'INPUT_REFUSED' ? 'invalid' : 'failed';
        changed(id);
      }
      return false;
    }
  }

  // Once handed to the tool a message can no longer be changed or recalled.
  function editable(q, messageId) {
    if (q.dispatching === messageId) throw new Error('That message is already being sent.');
  }

  const api = {
    list: (id) => publicOf(id),
    /** One more message at the end of the queue. */
    add(id, text, revision) {
      const words = clean(text);
      if (!words.trim()) throw new Error('Write something first.');
      const q = entry(id);
      if (q.list.length >= MOST_MESSAGES) throw new Error(`The queue holds ${MOST_MESSAGES} messages at most.`);
      q.list.push({ id: idOf(), text: words, revision, at: now() });
      const out = changed(id);
      // (the tool had already finished: the message goes at once)
      if (!q.held && !working(id)) kick(id);
      return out;
    },
    edit(id, messageId, text, revision) {
      const words = clean(text);
      if (!words.trim()) throw new Error('A message cannot be empty; remove it instead.');
      const q = queues.get(id);
      const m = q?.list.find((x) => x.id === messageId);
      if (!m) throw new Error('That message was already sent.');
      editable(q, messageId);
      m.text = words;
      m.revision = revision;
      return changed(id);
    },
    remove(id, messageId) {
      const q = queues.get(id);
      if (!q) return publicOf(id);
      editable(q, messageId);
      q.list = q.list.filter((x) => x.id !== messageId);
      if (!q.list.length) q.held = null;
      return changed(id);
    },
    /** Moves a message one place up (`by` -1) or down (`by` 1). */
    move(id, messageId, by) {
      const q = queues.get(id);
      const at = q ? q.list.findIndex((x) => x.id === messageId) : -1;
      const to = at + (by < 0 ? -1 : 1);
      if (at === -1 || to < 0 || to >= q.list.length) return publicOf(id);
      editable(q, messageId);
      editable(q, q.list[to].id);
      const [m] = q.list.splice(at, 1);
      q.list.splice(to, 0, m);
      return changed(id);
    },
    /**
     * Sends one message now. While the tool is at work the message is only put first, so it goes the moment the
     * tool is free (or the moment the caller has stopped the tool: that is the caller's part, never done here).
     * @returns {Promise<{ sent: boolean, queue: object }>}
     */
    async sendNow(id, messageId) {
      const q = queues.get(id);
      const at = q ? q.list.findIndex((x) => x.id === messageId) : -1;
      if (at === -1) throw new Error('That message was already sent.');
      if (q.dispatching) {
        if (q.dispatching === messageId) return { sent: await q.pending, queue: publicOf(id) };
        throw new Error('Another message is already being sent.');
      }
      const [m] = q.list.splice(at, 1);
      q.list.unshift(m);
      q.held = null;
      q.sending = 0;
      changed(id);
      if (working(id)) return { sent: false, queue: publicOf(id) };
      const sent = await kick(id);
      return { sent, queue: publicOf(id) };
    },
    /** The person stopped the tool: the next message waits for their word. */
    hold(id) {
      const q = entry(id);
      if (q.list.length) q.held = 'stopped';
      return changed(id);
    },
    /** The person's word: the queue goes on by itself, starting now when the tool is free. */
    async release(id) {
      const q = entry(id);
      q.held = null;
      if (!q.dispatching) q.sending = 0;
      changed(id);
      await kick(id);
      return publicOf(id);
    },
    /** A turn of the tool ended (terminal:activity): the next message goes. */
    heard(payload) {
      const id = payload?.id;
      const q = id ? queues.get(id) : null;
      if (!q || !q.list.length) return;
      if (payload.activity === 'working') {
        q.sending = 0;
        return;
      }
      // a tool that waits for an answer is still in its turn: a message now would land in the question
      if (payload.activity === 'waiting' && payload.why === 'asks') return;
      kick(id);
    },
    forget(id) {
      if (!queues.delete(id)) return;
      save();
      emit('chat:queue', { id, list: [], held: null });
    },
    /** Queues of chats that are no longer there are dropped. */
    sweep(knownIds) {
      const known = new Set(knownIds);
      let dropped = false;
      for (const id of [...queues.keys()]) if (!known.has(id)) dropped = queues.delete(id) || dropped;
      if (dropped) save();
    },
    kick,
  };
  return api;
}

module.exports = { createChatQueue, MOST_MESSAGES };
