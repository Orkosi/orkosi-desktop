/**
 * r2-exp-model.js — the words and the small arithmetic of Explore, App health and Resource usage that are not a
 * drawing: how dark a country is painted and the legend's steps (the website's helpers.heatClass and
 * PixelMap.LEGEND), what a change is against ("vs previous 30 days", WorldMap.previousLabel), how far apart the
 * readings of a usage chart are (UsageView: the answer's `period`), which mark a source or a browser gets
 * (analytics/icons.jsx), and whether a figure was measured at all. Pure: no React, no request, tested on its own.
 */

const known = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));

// ── the map ───────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The five steps of the map's heat, by a country's share of the busiest one; a country with nothing is step 0.
 * The website paints the primary colour at 100, 80, 60, 40 and 30 per cent for the steps (helpers.heatClass).
 * @returns {0|1|2|3|4|5}
 */
export function heatStep(value, most) {
  const v = Number(value) || 0;
  if (!v || !most) return 0;
  const r = v / most;
  if (r >= 0.8) return 5;
  if (r >= 0.5) return 4;
  if (r >= 0.25) return 3;
  if (r >= 0.1) return 2;
  return 1;
}

/** How much of the primary colour each step is painted with (per cent), the website's opacities. */
export const HEAT = [0, 30, 40, 60, 80, 100];
export const heatOf = (value, most) => HEAT[heatStep(value, most)];

/** The legend under the map: one swatch per step with its words. */
export const LEGEND = [
  { step: 0, label: 'None' },
  { step: 1, label: 'Under 10%' },
  { step: 2, label: '10%' },
  { step: 3, label: '25%' },
  { step: 4, label: '50%' },
  { step: 5, label: '80% and more' },
];

/** "vs previous 30 days" from the period "30d"; "vs previous period" for one that is not a count of days. */
export function previousWords(range) {
  const m = /^(\d+)d$/.exec(String(range || ''));
  return m ? `vs previous ${m[1]} days` : 'vs previous period';
}

// ── a figure ──────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * A figure as it is said: the number written by `write`, or `none` when nobody measured it (null, undefined, '').
 * Never a nought in place of a reading that was not taken.
 */
export const measured = (value, write, none = 'Not measured') => (known(value) ? write(Number(value)) : none);

/** A share kept as 0 to 1, said as a percentage, or `none`. */
export const shareWords = (value, none = 'Not measured') => (known(value) ? `${Math.round(Number(value) * 100)}%` : none);

// ── resource usage ────────────────────────────────────────────────────────────────────────────────────────────────

/** "1 h resolution", "5 min resolution": how far apart the readings of a chart are (`period`, in seconds). */
export function resolutionWords(period) {
  const s = Number(period);
  if (!known(period) || s <= 0) return '';
  if (s >= 3600) return `${(s / 3600).toLocaleString(undefined, { maximumFractionDigits: 1 })} h resolution`;
  return `${Math.round(s / 60)} min resolution`;
}

// ── marks ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The group's glyph, in the kit's own set (the website's GROUP_ICONS). */
export const GROUP_ICONS = { direct: 'door-open', search: 'search', social: 'share-2', email: 'mail', ai: 'sparkles', other: 'link-2' };

/** The network marks the desktop draws (network-marks.js) for the brands the server names on a source. */
const SOURCE_BRANDS = {
  google: 'google',
  bing: 'microsoft',
  instagram: 'instagram',
  facebook: 'facebook',
  linkedin: 'linkedin',
  x: 'x',
  twitter: 'x',
  tiktok: 'tiktok',
  pinterest: 'pinterest',
  reddit: 'reddit',
  youtube: 'youtube',
  threads: 'threads',
  bluesky: 'bluesky',
  mastodon: 'mastodon',
  telegram: 'telegram',
  whatsapp: 'whatsapp',
  snapchat: 'snapchat',
  discord: 'discord',
  slack: 'slack',
  chatgpt: 'openai',
  openai: 'openai',
  copilot: 'microsoft',
  shopify: 'shopify',
  devto: 'devto',
  hashnode: 'hashnode',
  messenger: 'messenger',
};

const isDirect = (host) => {
  const h = String(host || '')
    .trim()
    .toLowerCase();
  return !h || h === '(direct)' || h === 'direct';
};

/**
 * What a source row is drawn with: `{ mark }` (a network id for NetworkMark) when the server named a brand the
 * desktop draws, else `{ icon }` (the group's glyph). The server's group is kept when it is one of ours.
 * @param {{ host?: string|null, source?: string|null, group?: string|null, brand?: string|null }} row
 */
export function sourceMarkOf(row = {}) {
  const brand = String(row.brand || '').toLowerCase();
  if (SOURCE_BRANDS[brand]) return { mark: SOURCE_BRANDS[brand] };
  const group = GROUP_ICONS[row.group] ? row.group : isDirect(row.host ?? row.source) ? 'direct' : 'other';
  return { icon: GROUP_ICONS[group] };
}

/** A device class → its glyph (the website's DEVICE_ICONS; an unknown class is the pair of screens). */
export function deviceIconOf(device) {
  const key = String(device || '').toLowerCase();
  return { desktop: 'monitor', mobile: 'smartphone', tablet: 'tablet', bot: 'bot' }[key] || 'monitor-smartphone';
}

/**
 * A browser family → `{ mark }` for one the desktop has the mark of (Google Chrome is Google's), else `{ icon }`:
 * Safari is the compass, Samsung Internet the phone, Edge Microsoft's mark, anything else the globe.
 */
export function browserMarkOf(browser) {
  const key = String(browser || '').toLowerCase();
  if (key === 'chrome') return { mark: 'google' };
  if (key === 'edge') return { mark: 'microsoft' };
  if (key === 'safari') return { icon: 'compass' };
  if (key === 'samsung internet') return { icon: 'smartphone' };
  return { icon: 'globe' };
}
