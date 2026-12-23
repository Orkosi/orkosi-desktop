/**
 * r2-prod-conn-model.js — what the Connections list decides without React: which mark a row carries, the figures of
 * the head (connected, needing attention, still to connect) and the count of each family. The website's
 * (pages/Marketing/connections/connection-model.js, shared/ProviderLogo.jsx). No JSX: test/r2-prod-conn-model.test.js
 * loads it with plain node.
 */

/** The mark of a row set up on a page of its own, by its title (other-connections.js names the service). */
const ELSEWHERE_MARKS = Object.freeze({
  'Phone number': 'twilio',
  'Google Search Console': 'google_search_console',
  'Google Calendar': 'google',
  'Google Search and Maps': 'google_business_profile',
  Stripe: 'stripe',
  'Stripe card reader': 'stripe',
  Telegram: 'telegram',
  GitHub: 'github',
  'Tracking pixels': 'meta_pixel',
});

/**
 * The id `NetworkMark` draws for a row: a social network by its platform, an ad account by its provider, a messaging
 * channel by its kind, an app by its slug, the rest by the service in its title. Null when the row shows its own
 * picture, or names nothing with a mark (the mark then draws the first letter of the name: never nothing).
 * @param {{ family?: string, platform?: string, provider?: string, kind?: string, slug?: string, title?: string }} row
 */
export function markIdOf(row) {
  if (!row) return null;
  if (row.platform) return String(row.platform);
  if (row.provider) return adsMarkOf(row.provider);
  if (row.kind) return String(row.kind);
  if (row.slug) return String(row.slug);
  return ELSEWHERE_MARKS[row.title] || null;
}

/** An ad network's mark: `meta` → `meta_ads`, `google` → `google_ads`; one already so named stays. */
export function adsMarkOf(provider) {
  const id = String(provider || '').toLowerCase();
  if (!id) return null;
  return /_ads$|_advertising$/.test(id) ? id : `${id}_ads`;
}

/**
 * The figures of the head, from the rows as the list draws them (`state: [words, tone]`, `button`):
 * connected (a state in the ok tone), attention (a state in the warn or bad tone), toConnect (a Connect button and no
 * state yet). Rows that open another page and rows marked Soon count in neither.
 * @param {Array<{ state?: [string, string]|null, button?: string }>} rows
 */
export function headFigures(rows) {
  const out = { connected: 0, attention: 0, toConnect: 0 };
  for (const row of rows || []) {
    const tone = row?.state?.[1];
    if (tone === 'ok') out.connected += 1;
    else if (tone === 'warn' || tone === 'bad') out.attention += 1;
    else if (!row?.state && /^Connect/.test(String(row?.button || ''))) out.toConnect += 1;
  }
  return out;
}

/** The icon of a family's tab (the website's ConnectionTypeTabs). */
export const FAMILY_ICONS = Object.freeze({
  all: 'layout-grid',
  social: 'share-2',
  ads: 'megaphone',
  messaging: 'messages-square',
  apps: 'blocks',
  reach: 'mail',
  site: 'globe',
  business: 'credit-card',
  assistants: 'bot',
  developers: 'code',
});

/** The tabs of the strip: every family with how many rows it has, and "All" first with the sum. */
export function familyTabs(families, countOf) {
  const items = families.map((f) => ({ id: f.id, label: f.label, icon: FAMILY_ICONS[f.id] || 'layout-grid', count: countOf(f.id) }));
  const all = items.reduce((n, t) => n + (Number(t.count) || 0), 0);
  return [{ id: 'all', label: 'All', icon: FAMILY_ICONS.all, count: all }, ...items];
}
