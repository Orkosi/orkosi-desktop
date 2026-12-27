/**
 * live.js — what the app's live connection to Orkosi (main/live.js) tells the screens: that something changed
 * (`live:event`, by kind: a task, a message, a notice, the credits), and whether the connection is up
 * (`live:state`). A screen reads again what it shows the moment a change of its kind arrives (`useLoad`'s `live`);
 * while the connection is up, its timer reads only now and then, as a fallback.
 *
 *   onLive(['task'], () => reload())      → a way to stop listening
 *   useLiveState()                        → { connected }
 */
import { useEffect, useState } from 'react';
import { call, desktop } from '../desktop.js';

const listeners = new Set();
const watchers = new Set();
let state = { connected: false, channels: {} };
let asked = false;
let heard = 0; // how many times the app told the state: an answer asked for before a telling is older than it

function tell(next) {
  state = { connected: Boolean(next?.connected), channels: next?.channels || {} };
  for (const fn of watchers) fn(state);
}
desktop.on('live:event', (event) => {
  if (!event || typeof event.kind !== 'string') return;
  for (const fn of listeners) fn(event);
});
desktop.on('live:state', (next) => {
  heard += 1;
  tell(next);
});

/** Asks the app once where the connection stands (the window may open after it was told). */
function askOnce() {
  if (asked) return;
  asked = true;
  const at = heard;
  call('live:state')
    .then((next) => heard === at && tell(next)) // (what the app told meanwhile is newer than this answer)
    .catch(() => {});
}

/**
 * Listens for changes of the given kinds. `fn` is given the event (`{ kind, ids }`).
 * @param {string[]|string} kinds
 * @param {(event: { kind: string, ids: string[] }) => void} fn
 * @returns {() => void}
 */
export function onLive(kinds, fn) {
  const wanted = new Set(Array.isArray(kinds) ? kinds : [kinds]);
  const listener = (event) => wanted.has(event.kind) && fn(event);
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether the live connection is up, kept current. */
export function useLiveState() {
  const [now, setNow] = useState(state);
  useEffect(() => {
    askOnce();
    watchers.add(setNow);
    setNow(state);
    return () => watchers.delete(setNow);
  }, []);
  return now;
}

/** The current state, without a hook (for a read that happens once). */
export const liveState = () => state;
