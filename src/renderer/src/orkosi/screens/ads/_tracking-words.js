/**
 * _tracking-words.js — the rules of a pixel's form (which network wants which account, what is still missing) and
 * the names of its states. The rules are the server's, said before the form is sent.
 */
const ID_IS_ACCOUNT = ['google', 'linkedin', 'pinterest'];

/** Whether conversions go through a connected ad account: 'none', 'optional' or 'required'. */
export function accountChoice(platform) {
  if (!platform?.network || platform.auth === 'token') return 'none';
  return platform.auth === 'account' ? 'required' : 'optional';
}
/** For some networks the pixel's id IS the account's: choosing the account fills it. */
export const idFromAccount = (platform, account) =>
  ID_IS_ACCOUNT.includes(platform?.id) && account ? String(account.external_id || '').replace(/[^A-Za-z0-9_-]/g, '') : null;

/** `Conversion=123` lines ↔ the map of events the server keeps. */
export const mapToText = (map) =>
  Object.entries(map || {})
    .map(([name, id]) => `${name} = ${id}`)
    .join('\n');
export const textToMap = (text) =>
  Object.fromEntries(
    String(text || '')
      .split('\n')
      .map((line) => line.split('=').map((s) => s.trim()))
      .filter(([name, id]) => name && id),
  );

/** How a pixel's conversions leave Orkosi. */
export function deliveryWords(pixel, platform) {
  if (pixel.has_access_token) return 'Sent from the server';
  if (pixel.metadata?.ad_account_id) return 'Sent through the ad account';
  return platform?.network ? 'Not sent yet' : 'From the browser only';
}
export const canTest = (platform) => !platform?.network || Boolean(platform.test_code_label) || platform.test_without_code === true;

export const VERDICT = {
  good: ['ok', 'Good'],
  fair: ['warn', 'Needs attention'],
  poor: ['bad', 'Poor'],
  too_few: ['muted', 'Too few to judge'],
  no_data: ['muted', 'Nothing to judge yet'],
};
export const PIXEL = {
  active: ['ok', 'Working'],
  error: ['bad', 'Has a problem'],
  disabled: ['muted', 'Switched off'],
};
export const EVENT = {
  sent: ['ok', 'Sent'],
  queued: ['info', 'Waiting'],
  failed: ['bad', 'Refused'],
  client_only: ['muted', 'Sent by the browser'],
  test: ['info', 'A test'],
};
/** PageView → Page view. */
export const eventName = (name) => {
  const words = String(name || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** Where one tag stands (GET /tracking/health `tags[].state`). */
export const TAG_STATE = {
  working: ['ok', 'Working'],
  visits_only: ['warn', 'Visits only, no sale or lead'],
  browser_only: ['warn', 'Not sent from the server'],
  failing: ['bad', 'Refused by the network'],
  silent: ['muted', 'Nothing received'],
  off: ['muted', 'Switched off'],
};
const plural = (n, one, many = `${one}s`) => `${n} ${Number(n) === 1 ? one : many}`;

/** "12 conversions, 83% sent from the server, 75% matched to a person", or what stands in for it. */
export function tagNumbers(tag) {
  if (!tag?.conversions) return tag?.events ? `${plural(tag.events, 'event')}, no sale or lead among them` : '';
  const parts = [plural(tag.conversions, 'conversion')];
  if (tag.delivered_pct !== null && tag.delivered_pct !== undefined) parts.push(`${tag.delivered_pct}% sent from the server`);
  if (tag.identified_pct !== null && tag.identified_pct !== undefined) parts.push(`${tag.identified_pct}% matched to a person`);
  return parts.join(', ');
}
/** The signals worth a line: only when the tag has conversions to speak of. */
export const tagSignals = (tag) => (tag?.conversions ? (tag.signals || []).filter((s) => s.pct !== null && s.pct !== undefined) : []);

/** Where an event came from, as one word: the ad network of its click id, else the site that sent the visitor. */
export function sourceOf(attribution) {
  const a = attribution || {};
  if (a.fbclid) return 'Facebook';
  if (a.ttclid) return 'TikTok';
  if (a.gclid) return 'Google';
  if (a.utm_source) return String(a.utm_source);
  const host = String(a.referrer || '')
    .replace(/^https?:\/\//, '')
    .split('/')[0];
  return host.replace(/^www\./, '') || 'Direct';
}
/** The path of the page an event was sent from; '' when none. */
export const pathOf = (url) => String(url || '').replace(/^https?:\/\/[^/]+/, '');

/** The events of the last days summed; null when nothing was ever received. */
export function eventsTotal(stats) {
  const series = stats?.series || [];
  if (!series.length) return null;
  return series.reduce((n, d) => n + (Number(d.events) || 0), 0);
}
