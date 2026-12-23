/**
 * places.js — where the person has been in the app, so the two arrows over the left bar can go back and forward:
 * a page of Orkosi, a folder of the work on this computer, the settings. Pure; the app shell keeps the list.
 */
export const MOST = 50;

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** An empty history. `to` is the place a press of an arrow is on its way to. */
export const startPlaces = () => ({ list: [], at: -1, to: null });

/**
 * The history after the app shows `place`. A new place is put after the one in front and what was ahead of it is
 * dropped; the places passed while an arrow's move is under way are not kept.
 */
export function seen(h, place) {
  if (!place) return h;
  if (h.to) return same(h.to, place) ? { ...h, to: null } : h;
  if (h.at >= 0 && same(h.list[h.at], place)) return h;
  const list = [...h.list.slice(0, h.at + 1), place].slice(-MOST);
  return { list, at: list.length - 1, to: null };
}

/** The history after a press of an arrow (`by` is -1 or 1); the same history when there is nowhere to go. */
export function moved(h, by) {
  const to = h.list[h.at + by];
  return to ? { ...h, at: h.at + by, to } : h;
}

/** The move was not finished in time (the place is gone): places are kept again. */
export const settled = (h) => (h.to ? { ...h, to: null } : h);

export const canBack = (h) => h.at > 0;
export const canForward = (h) => h.at < h.list.length - 1;
