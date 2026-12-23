/**
 * r2-host-logs.js — the pure part of the server log read as a log viewer, the website's rules (ServerLogsView.jsx,
 * lib/server-log-line.js LEVEL_CODE): the level's own code in a fixed column, the lines that match what the person
 * typed (ignoring case, over the lines already read), the piece to mark in each, and the word of the window the
 * viewer is in. No React; tested in test/r2-host-logs.test.js.
 */

/** The level's code, never translated: a longer word overprinted the line on the website. */
export const LEVEL_CODE = Object.freeze({ error: 'ERROR', warn: 'WARN', info: 'INFO', debug: 'DEBUG' });
export const LEVEL_WORD = Object.freeze({ error: 'An error', warn: 'A warning', info: 'Information', debug: 'A note of the runtime' });

/** The lines whose message holds `q`, ignoring case; every line when `q` is blank. */
export function matchLines(lines, q) {
  const needle = String(q || '')
    .trim()
    .toLowerCase();
  if (!needle) return lines || [];
  return (lines || []).filter((l) =>
    String(l.message || '')
      .toLowerCase()
      .includes(needle),
  );
}

/**
 * The message cut around its first match of `q`: `[before, hit, after]`, or null when nothing is to be marked.
 * @param {string} message
 * @param {string} q
 */
export function markIn(message, q) {
  const text = String(message || '');
  const needle = String(q || '').trim();
  if (!needle) return null;
  const at = text.toLowerCase().indexOf(needle.toLowerCase());
  if (at === -1) return null;
  return [text.slice(0, at), text.slice(at, at + needle.length), text.slice(at + needle.length)];
}

/**
 * The word of the window the viewer is in, and its tone: Live while new lines arrive by themselves, Paused when the
 * person stopped that, Past window when a stretch of time is read (a run of a job, older lines).
 * @param {{ between?: object|null, following?: boolean }} state
 * @returns {[string, 'ok'|'muted']}
 */
export function windowWord({ between, following }) {
  if (between) return ['Past window', 'muted'];
  return following ? ['Live', 'ok'] : ['Paused', 'muted'];
}

/** "1 line" / "12 lines", with "of N" when a search keeps some out. */
export function countWords(shown, all) {
  const lines = (n) => `${n.toLocaleString()} ${n === 1 ? 'line' : 'lines'}`;
  return shown === all ? lines(all) : `${shown.toLocaleString()} of ${lines(all)}`;
}
