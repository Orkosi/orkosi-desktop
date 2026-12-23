/**
 * r2-msg-im.js — the pure rules of the iMessage screen, ported from the website's imessage/imessage-helpers.js: a
 * count the server did not answer is said so and never 0, a line's use today against its limit, a number written
 * for reading. No React, no requests: test/r2-msg-im.test.js loads it as it is.
 */

const counted = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
/** A count as the tile says it: the figure, or "Not counted yet". */
export const countWords = (v) => (counted(v) ? Number(v).toLocaleString() : 'Not counted yet');

/** The tiles of the audience, from GET /overview `audience`. */
export function audienceTiles(audience) {
  const a = audience || {};
  return [
    { label: 'Can be written to', value: countWords(a.active) },
    { label: 'Have not confirmed', value: countWords(a.pending) },
    { label: 'Asked to stop', value: countWords(a.opted_out) },
    { label: 'Everyone', value: countWords(a.total) },
  ];
}

/**
 * A figure of today against its daily limit: `{ used, limit, words, none }`. A limit of 0 or less means nothing may
 * be sent ("none allowed"); a limit the server did not answer is "not set", never a meter at 0.
 */
export function usedOf(used, limit) {
  const cap = Number(limit);
  if (!counted(limit)) return { used: counted(used) ? Number(used) : null, limit: null, words: 'No limit set', none: false };
  if (cap <= 0) return { used: counted(used) ? Number(used) : 0, limit: 0, words: 'None allowed', none: true };
  const n = counted(used) ? Number(used) : 0;
  return { used: n, limit: cap, words: `${n.toLocaleString()} of ${cap.toLocaleString()} today`, none: false };
}

/** A phone number with spaces for reading (+1 631 361 0274); an Apple ID e-mail and anything else as written. */
export function prettyAddress(address) {
  const text = String(address || '');
  const us = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(text);
  return us ? `+1 ${us[1]} ${us[2]} ${us[3]}` : text;
}
