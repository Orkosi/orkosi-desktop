/**
 * chat-find.js — how words are looked for in a conversation: which steps of the tool hold them (so a folded step is
 * opened before the words are marked), where they stand in a piece of text, and the count. Nothing here draws:
 * ChatFind.jsx is the bar, and it marks the matches in the page once the steps that hold them are open.
 */

/** The pattern of a search, or null for words that cannot be looked for yet (an empty box, a half-written pattern). */
export function patternOf(query, { caseSensitive = false, regex = false } = {}) {
  const words = String(query || '');
  if (!words) return null;
  const flags = caseSensitive ? 'g' : 'gi';
  try {
    return new RegExp(regex ? words : words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
  } catch {
    return null;
  }
}

/** Where the pattern stands in a text: `[{ start, end }]`. An empty match (a pattern like `a*`) is skipped. */
export function matchesIn(text, pattern) {
  const out = [];
  if (!pattern || !text) return out;
  pattern.lastIndex = 0;
  for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
    if (!m[0]) {
      pattern.lastIndex += 1;
      continue;
    }
    out.push({ start: m.index, end: m.index + m[0].length });
    if (out.length >= 5000) break;
  }
  return out;
}

/** The words of one item of a conversation that a search reads: what the person or the tool said, what a step was given and answered. */
export function textOfItem(item) {
  if (!item) return '';
  if (item.kind === 'tool') {
    const d = item.detail || {};
    return [item.name, item.summary, d.before, d.after, d.text, item.result?.text].filter((s) => typeof s === 'string').join('\n');
  }
  if (item.kind === 'result') return typeof item.text === 'string' ? item.text : '';
  return typeof item.text === 'string' ? item.text : '';
}

/**
 * The steps of the tool whose folded body holds the words: their ids, and the id of each step whose answer does
 * (an answer is an item of its own, named for its call). These are opened so the words stand in the page.
 * @param {any[]} items @param {RegExp|null} pattern @returns {Set<string>}
 */
export function stepsHolding(items, pattern) {
  const out = new Set();
  if (!pattern) return out;
  for (const item of items || []) {
    if (item.kind === 'tool' || item.kind === 'thinking') {
      if (matchesIn(textOfItem(item), pattern).length) out.add(item.id);
    } else if (item.kind === 'result' && item.toolId) {
      if (matchesIn(textOfItem(item), pattern).length) out.add(item.toolId);
    }
  }
  return out;
}

/** The match after (or, with `by` -1, before) the one at `at`, wrapping round; -1 when there is none. */
export function step(at, count, by = 1) {
  if (!count) return -1;
  if (at < 0) return by > 0 ? 0 : count - 1;
  return (at + by + count) % count;
}

/** The nearest match to a scrolled position: the first one at or under `top`, else the last. */
export function nearest(tops, top) {
  if (!tops.length) return -1;
  const at = tops.findIndex((t) => t >= top);
  return at === -1 ? tops.length - 1 : at;
}

/** "2 of 7", or that there is none. */
export function countWords(at, count) {
  if (!count) return 'No results';
  return at < 0 ? `${count}` : `${at + 1} of ${count}`;
}
