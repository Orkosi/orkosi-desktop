'use strict';

/**
 * live.js — the live connection to Orkosi: the sockets the website and the phone hold, held here by the app itself
 * for the signed-in person and the workspace they act for. What changes on Orkosi (a task moving, a message, a
 * notice) is told to the window the moment it happens, and the screens read it again through the API; what the
 * window reads with a timer stays only as a slow fallback while a socket is down.
 *
 * Three sockets of the service (backend/websocket/server.js), each with the session as its one subprotocol entry
 * (the way the phone connects: `new WebSocket(url, [token])`; never `?token=` in the address):
 *   /ws                     every change of the workspace (`live_status`: a task, a notice, credits, a setup step)
 *                           and the notices themselves (`notification`, `notification:unread_count`)
 *   /ws/tasks/<workspace>   the running tasks, a snapshot every few seconds; a snapshot that differs is a change
 *   /ws/messaging           the conversations with Orkosi: a message, a conversation that changed
 *
 * Rules held here, each tested in test/live.test.js:
 *   - a socket belongs to one scope (origin, person, workspace): the scope changing (a sign-out, another workspace)
 *     closes every socket at once, drops what was queued, and a frame of an older socket is never told;
 *   - a socket that closes comes back with a growing wait (1 s, 2 s, 4 s … 30 s, a little jitter); one that is
 *     refused before it opened (a session the server no longer takes) asks the session for a new token once per
 *     streak, as the phone does;
 *   - the tasks socket speaks every few seconds: one quiet for too long is closed and opened again;
 *   - frames of one kind arriving together are told once (`onEvent({ kind, ids })`), a quarter of a second later.
 */

/** The kinds of change the service names on /ws (backend/websocket/live-events.js); `probe` is its own check. */
const KINDS = Object.freeze(['task', 'notification', 'credit', 'app', 'provision', 'readiness']);
const MESSAGE_FRAMES = Object.freeze(['message', 'conversation', 'done', 'card']);
const CHANNELS = Object.freeze([
  { name: 'status', path: () => '/ws' },
  { name: 'tasks', path: (scope) => `/ws/tasks/${encodeURIComponent(scope.tenant)}`, quietMs: 45000 },
  { name: 'messages', path: () => '/ws/messaging', pingMs: 20000 },
]);
const MOST_WAIT_MS = 30000;
const TOGETHER_MS = 250;

/** `https://orkosi.com` → `wss://orkosi.com`; null for an address that is not one. */
function socketOrigin(origin) {
  try {
    const url = new URL(String(origin));
    if (url.protocol === 'https:') url.protocol = 'wss:';
    else if (url.protocol === 'http:') url.protocol = 'ws:';
    else return null;
    return url.origin.replace(/\/$/, '');
  } catch {
    return null;
  }
}

/** What a snapshot of the running tasks says that matters: each task's state and step, and the counts. */
function feedMark(data) {
  const active = Array.isArray(data?.active) ? data.active : [];
  return JSON.stringify([
    active.map((t) => [t?.id, t?.status, t?.step ?? t?.current_step ?? null, t?.updated_at ?? null]),
    data?.counts || null,
  ]);
}

/**
 * The kind of change one frame of a channel tells, with the id it names; null for a frame that tells none.
 * @param {string} channel @param {any} frame @param {{ last?: string }} memory the channel's memory (the last snapshot)
 * @returns {{ kind: string, id: string|null }|null}
 */
function changeOf(channel, frame, memory) {
  if (!frame || typeof frame !== 'object' || typeof frame.type !== 'string') return null;
  if (channel === 'status') {
    if (frame.type === 'live_status')
      return KINDS.includes(frame.kind) ? { kind: frame.kind, id: frame.id == null ? null : String(frame.id) } : null;
    if (frame.type === 'notification' || frame.type === 'notification:unread_count')
      return { kind: 'notification', id: frame.data?.id == null ? null : String(frame.data.id) };
    return null;
  }
  if (channel === 'tasks') {
    if (frame.type !== 'task_feed') return null;
    const mark = feedMark(frame.data);
    if (mark === memory.last) return null;
    memory.last = mark;
    return { kind: 'task', id: null };
  }
  if (channel === 'messages') {
    if (!MESSAGE_FRAMES.includes(frame.type)) return null;
    return { kind: 'message', id: frame.conversation_id == null ? null : String(frame.conversation_id) };
  }
  return null;
}

/** The wait before the n-th try again (0-based): 1 s, 2 s, 4 s … 30 s, with a fifth of jitter either way. */
function waitOf(retry, random = Math.random) {
  const base = Math.min(MOST_WAIT_MS, 1000 * 2 ** Math.min(retry, 5));
  return Math.max(500, Math.round(base + base * 0.2 * (random() * 2 - 1)));
}

/**
 * @param {{
 *   origin: () => string,
 *   token: () => string|null,
 *   scope: () => { id: string, tenant: string }|null,
 *   refresh?: () => Promise<string|null>,
 *   makeSocket?: (url: string, protocols: string[]) => any,
 *   onEvent?: (event: { kind: string, ids: string[] }) => void,
 *   onState?: (state: { connected: boolean, channels: Record<string, boolean> }) => void,
 *   timers?: { setTimeout: Function, clearTimeout: Function },
 *   random?: () => number,
 * }} deps
 */
function createLive({
  origin,
  token,
  scope,
  refresh = async () => null,
  makeSocket = (url, protocols) => new globalThis.WebSocket(url, protocols),
  onEvent = () => {},
  onState = () => {},
  timers = { setTimeout, clearTimeout },
  random = Math.random,
}) {
  let started = false;
  let current = null; // the scope the sockets are for: `${origin}|${person}|${workspace}`, null when signed out
  let scoped = null; // { id, tenant } of `current`
  let generation = 0; // moves on with every change of scope: a socket of an older one is never heard
  const channels = CHANNELS.map((c) => ({
    ...c,
    ws: null,
    opened: false,
    retry: 0,
    timer: null,
    ping: null,
    quiet: null,
    refreshed: false,
    memory: {},
  }));
  const pending = new Map(); // kind → Set of ids, told together
  let telling = null;
  let said = null; // the last state told, so the same one is not told twice

  const keyOf = () => {
    const s = scope();
    const at = socketOrigin(origin());
    return s && at && s.id && s.tenant ? { key: `${at}|${s.id}|${s.tenant}`, at, scope: s } : null;
  };

  function state() {
    const open = Object.fromEntries(channels.map((c) => [c.name, Boolean(c.ws && c.opened)]));
    return { connected: Boolean(current) && channels.every((c) => c.ws && c.opened), channels: open };
  }
  function tell() {
    const now = state();
    const words = JSON.stringify(now);
    if (words === said) return;
    said = words;
    onState(now);
  }

  function queue(change) {
    if (!pending.has(change.kind)) pending.set(change.kind, new Set());
    if (change.id) pending.get(change.kind).add(change.id);
    if (telling) return;
    telling = timers.setTimeout(() => {
      telling = null;
      const batch = [...pending.entries()];
      pending.clear();
      for (const [kind, ids] of batch) onEvent({ kind, ids: [...ids] });
    }, TOGETHER_MS);
  }
  function dropQueue() {
    pending.clear();
    if (telling) timers.clearTimeout(telling);
    telling = null;
  }

  function clearTimers(ch) {
    for (const name of ['timer', 'ping', 'quiet']) {
      if (ch[name]) timers.clearTimeout(ch[name]);
      ch[name] = null;
    }
  }
  function letGo(ch) {
    const ws = ch.ws;
    ch.ws = null;
    ch.opened = false;
    clearTimers(ch);
    if (ws) {
      ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
      try {
        ws.close();
      } catch {
        // already gone
      }
    }
  }
  function schedule(ch) {
    if (ch.timer) timers.clearTimeout(ch.timer);
    const wait = waitOf(ch.retry, random);
    ch.retry += 1;
    ch.timer = timers.setTimeout(() => {
      ch.timer = null;
      connect(ch);
    }, wait);
    ch.timer?.unref?.();
  }
  function armQuiet(ch, ws) {
    if (!ch.quietMs) return;
    if (ch.quiet) timers.clearTimeout(ch.quiet);
    ch.quiet = timers.setTimeout(() => {
      ch.quiet = null;
      if (ch.ws !== ws) return;
      // nothing heard for too long: the connection is taken for dead and made anew at once
      letGo(ch);
      tell();
      connect(ch);
    }, ch.quietMs);
    ch.quiet?.unref?.();
  }

  function connect(ch) {
    if (!started || !current || ch.ws || ch.timer) return;
    const bearer = token();
    if (!bearer) return schedule(ch);
    const gen = generation;
    const mine = current;
    const at = current.split('|')[0];
    let ws;
    try {
      ws = makeSocket(`${at}${ch.path(scoped)}`, [bearer]);
    } catch {
      return schedule(ch);
    }
    ch.ws = ws;
    ch.opened = false;
    const live = () => gen === generation && ch.ws === ws && current === mine;
    ws.onopen = () => {
      if (!live()) {
        // a socket of a scope that is gone (the person signed out while it was opening): closed, never heard
        try {
          ws.close();
        } catch {
          // already gone
        }
        return;
      }
      ch.opened = true;
      ch.retry = 0;
      ch.refreshed = false;
      ch.memory = {};
      if (ch.name === 'status') send(ws, { type: 'subscribe', topic: 'notification:unread_count' });
      if (ch.pingMs) {
        const beat = () => {
          if (ch.ws !== ws) return;
          send(ws, { type: 'ping' });
          ch.ping = timers.setTimeout(beat, ch.pingMs);
          ch.ping?.unref?.();
        };
        ch.ping = timers.setTimeout(beat, ch.pingMs);
        ch.ping?.unref?.();
      }
      armQuiet(ch, ws);
      tell();
    };
    ws.onmessage = (event) => {
      if (!live()) return;
      armQuiet(ch, ws);
      let frame;
      try {
        frame = JSON.parse(String(event?.data ?? ''));
      } catch {
        return;
      }
      const change = changeOf(ch.name, frame, ch.memory);
      if (change) queue(change);
    };
    ws.onerror = () => {}; // its close follows
    ws.onclose = () => {
      if (!live()) return;
      const refused = !ch.opened;
      ch.ws = null;
      ch.opened = false;
      clearTimers(ch);
      tell();
      if (refused && !ch.refreshed) {
        // closed before it opened: most often a token the server no longer takes. A new one is asked for once,
        // then the socket is tried again at once; when none comes (offline), the wait below
        ch.refreshed = true;
        refresh()
          .catch(() => null)
          .then((fresh) => {
            if (!started || current !== mine || gen !== generation || ch.ws || ch.timer) return;
            if (fresh) connect(ch);
            else schedule(ch);
          });
        return;
      }
      schedule(ch);
    };
    return undefined;
  }
  function send(ws, payload) {
    try {
      if (ws.readyState === undefined || ws.readyState === 1) ws.send(JSON.stringify(payload));
    } catch {
      // a socket on its way out
    }
  }

  function closeAll() {
    for (const ch of channels) {
      letGo(ch);
      ch.retry = 0;
      ch.refreshed = false;
      ch.memory = {};
    }
    dropQueue();
  }

  /** Looks at who is signed in and where: sockets for them, none for nobody, new ones when that changed. */
  function look() {
    if (!started) return;
    const now = keyOf();
    const key = now ? now.key : null;
    if (key !== current) {
      generation += 1;
      closeAll();
      current = key;
      scoped = now ? now.scope : null;
      tell();
    }
    if (current) for (const ch of channels) connect(ch);
  }

  return {
    start() {
      if (started) return;
      started = true;
      look();
    },
    stop() {
      started = false;
      generation += 1;
      closeAll();
      current = null;
      scoped = null;
      tell();
    },
    look,
    state,
    connected: () => state().connected,
  };
}

module.exports = { createLive, changeOf, feedMark, socketOrigin, waitOf, KINDS, CHANNELS };
