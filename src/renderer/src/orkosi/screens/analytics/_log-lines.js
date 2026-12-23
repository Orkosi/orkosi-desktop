/**
 * _log-lines.js — a line a hosted server wrote, as a person reads it: without colour codes, a second time stamp or
 * its level in brackets; a structured line reads as its message. The hosting's own bookkeeping (one START, END and
 * REPORT per request) and the notes of a starting server say nothing about the product, and are left out unless they
 * name a failure. The same rules as the website's reader (lib/server-log-line.js).
 */
const COLOURS = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*[A-Za-z]`, 'g');
const TIME = /^\[?\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?\]?\s*[:|-]?\s*/;
const LEVEL = /^\[?\s*(error|err|fatal|warn|warning|info|debug|trace)\s*(?:\]|[:\-|])\s*/i;
const BOOKKEEPING = /^(?:START|END|REPORT) RequestId:\s|^INIT_START\b|^EXTENSION\s+Name:/;
const NOTES = [
  /\b(REDIS_URL|SENTRY(_DSN)?)\b.*\b(not set|unset|missing|disabled|skipp)/i,
  /\[tini\]|\bsubreaper\b|\bPID\s*1\b/i,
  /\bnpm warn\b/i,
  /^\[migrate\]/i,
  /^\[\d{3,4}_[a-z0-9_]+\]/i,
  /^Database TLS:/i,
];
const TROUBLE = /\b(error|exception|unhandled|fatal|fail(?:ed|ure)?|timed out|out of memory)\b/i;

const wordOf = (level) => {
  const n = Number(level);
  if (Number.isFinite(n) && level !== null && level !== '') return n >= 50 ? 'error' : n >= 40 ? 'warn' : 'info';
  const w = String(level || '').toLowerCase();
  return /^(error|err|fatal)$/.test(w) ? 'error' : /^warn/.test(w) ? 'warn' : 'info';
};

/** `{ t, words, level: 'error'|'warn'|'info' }`, or null for a line that is only bookkeeping. */
export function readLine({ at, message }) {
  let words = String(message ?? '')
    .replace(COLOURS, '')
    .trim()
    .replace(TIME, '');
  let level = null;
  const named = LEVEL.exec(words);
  if (named) {
    level = wordOf(named[1]);
    words = words.slice(named[0].length);
  } else if (words.startsWith('{') && words.endsWith('}')) {
    try {
      const o = JSON.parse(words);
      level = o.level === undefined ? null : wordOf(o.level);
      words = String(o.msg ?? o.message ?? '').trim() || words;
    } catch {
      // (not JSON after all: shown as it was written)
    }
  }
  if (!words) return null;
  const trouble = TROUBLE.test(words);
  if ((BOOKKEEPING.test(words) || NOTES.some((re) => re.test(words))) && !trouble) return null;
  return { t: at, words, level: level || (/\b(error|exception|unhandled|fatal)\b/i.test(words) ? 'error' : 'info') };
}
