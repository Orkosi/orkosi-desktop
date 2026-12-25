/**
 * customize-open.js — how the rest of the app asks Settings to open the person's coding tool's setup
 * (Customize.jsx): from "go to anything", and from the Build menu through the main process (menu:action
 * 'customize'). Settings may not be drawn yet when the ask comes, so the ask is kept until it is.
 */
import { call, desktop } from './desktop.js';

let pending = false;
const listeners = new Set();

/** Asks for the setup page: Settings is shown, and opens it as soon as it is drawn. */
export function openCustomize() {
  pending = true;
  call('app:set-tab', 'settings').catch(() => {});
  notify();
}

// A menu event may arrive between the first render and React subscribing.
function notify() {
  if (listeners.size && takeCustomizeAsk()) {
    for (const fn of listeners) fn();
  }
}

/** Settings takes the ask, if there is one, when it is drawn. @returns {boolean} */
export function takeCustomizeAsk() {
  const was = pending;
  pending = false;
  return was;
}

/** Settings, while drawn, hears an ask that comes meanwhile. */
export function onCustomizeAsk(fn) {
  listeners.add(fn);
  notify();
  return () => listeners.delete(fn);
}

desktop.on('menu:action', (action) => {
  if (action === 'customize') {
    pending = true;
    notify();
  }
});
