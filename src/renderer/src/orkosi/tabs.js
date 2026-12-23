/**
 * tabs.js — which tab of a tabbed screen is in front, from what the page was opened with: `useTab` (kit.jsx) reads
 * `params.tab` through `tabOf` and writes the choice back through `go`, so the arrows and a "go to" land on the same
 * tab. Pure; a test reads it with plain Node.
 */

/** The id of a tab, however the screen lists its tabs: `'overview'`, `['overview', 'Overview', Tab]` or `{ id: 'overview' }`. */
export const tabIdOf = (tab) => (Array.isArray(tab) ? tab[0] : tab && typeof tab === 'object' ? tab.id : tab);

/**
 * The tab to show: `wanted` when it names a tab of the list, else `fallback` when that does, else the first tab.
 * @param {any[]} tabs
 * @param {any} wanted            what the page was opened with (`params.tab`), of any type
 * @param {string} [fallback]
 * @returns {string|undefined}    undefined only for an empty list
 */
export function tabOf(tabs, wanted, fallback) {
  const ids = (tabs || []).map(tabIdOf);
  if (typeof wanted === 'string' && ids.includes(wanted)) return wanted;
  if (typeof fallback === 'string' && ids.includes(fallback)) return fallback;
  return ids[0];
}
