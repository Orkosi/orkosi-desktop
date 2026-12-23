/**
 * desktop.js — the interface's side of the door to the computer (preload/shell.js). Outside the app (a browser tab
 * opened on the dev server) every request is refused with the same words, so the interface still draws.
 */
const missing = {
  platform: 'web',
  invoke: async () => ({ ok: false, error: { message: 'This page runs outside the Orkosi app.' } }),
  send: () => {},
  on: () => () => {},
  pathOf: () => '',
};

export const desktop = window.desktop || missing;

/** Asks the app for something; rejects with the reason in words (and its `code`) when it is refused. */
export async function call(channel, ...args) {
  const answer = await desktop.invoke(channel, ...args);
  if (answer?.ok) return answer.value;
  throw Object.assign(new Error(answer?.error?.message || 'The request failed.'), {
    code: answer?.error?.code || null,
    status: answer?.error?.status ?? null,
    details: answer?.error?.details ?? null,
  });
}

export { STATUS_WORDS, OWN_WORDS, TAKEABLE } from './task-words.js';
