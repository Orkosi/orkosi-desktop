/**
 * _competitors-model.js — the words around an ad of a public ad library (pure, unit-tested in
 * test/ads-b-competitors.test.js). The server decides what an ad is (its texts, dates, where it ran, how many saw it);
 * this file decides how that is said: which library, whether it runs, how long it ran (an ad that ran for months is
 * the one sign a library gives that it earns its keep), and the brief for one's own version of it.
 */
export const LONG_RUN_DAYS = 90;
const DAY_MS = 86_400_000;
const LIBRARY = { meta: 'Meta', google: 'Google', linkedin: 'LinkedIn' };
const FORMAT = { text: 'A text ad', image: 'An image ad', video: 'A video ad', carousel: 'A carousel ad', document: 'A document ad', event: 'An event ad', message: 'A message ad' }; // prettier-ignore
const PLATFORM = { facebook: 'Facebook', instagram: 'Instagram', audience_network: 'the Audience Network', messenger: 'Messenger', threads: 'Threads' }; // prettier-ignore
const list = (v) => (Array.isArray(v) ? v : []);
const num = (n) => new Intl.NumberFormat('en-US').format(Number(n) || 0);
const day = (v) => (v ? String(v).slice(0, 10) : '');
const timeOf = (v) => {
  const t = v ? Date.parse(String(v).slice(0, 10)) : NaN;
  return Number.isFinite(t) ? t : null;
};

export const sourceName = (source) => LIBRARY[source] || LIBRARY.meta;
export const advertiserName = (ad) => String(ad?.page_name || '').trim() || 'An advertiser';
export const hasNoWords = (ad) => !list(ad?.bodies).some(Boolean) && !list(ad?.titles).some(Boolean);

const isSaved = (ad) => Boolean(ad?.saved_at);
/** 'running' | 'stopped' | null: a search says it; a saved ad was last seen when it was saved, so it is only ever known to have stopped. */
export function statusOf(ad, today = new Date().toISOString().slice(0, 10)) {
  if (typeof ad?.active === 'boolean' && !isSaved(ad)) return ad.active ? 'running' : 'stopped';
  return ad?.stopped_at && day(ad.stopped_at) < today ? 'stopped' : null;
}

/** How long it ran: { days, atLeast, running }, or null when the library gave no start. */
export function runLength(ad, today = new Date().toISOString().slice(0, 10)) {
  const start = timeOf(ad?.started_at);
  if (start === null) return null;
  const searched = typeof ad?.active === 'boolean' && !isSaved(ad);
  const stoppedDay = ad?.stopped_at || (ad?.active === false ? ad?.last_shown_at : null);
  const planned = stoppedDay && day(stoppedDay) >= today && ad?.active !== false;
  const stopped = stoppedDay && !planned ? timeOf(stoppedDay) : null;
  const end = stopped ?? (searched ? timeOf(today) : (timeOf(ad?.saved_at || ad?.updated_at) ?? null));
  if (end === null || end < start) return null;
  return {
    days: Math.round((end - start) / DAY_MS) + 1,
    atLeast: stopped === null || ad?.started_at_least === true,
    running: stopped === null && searched,
  };
}
function span(days) {
  if (days < LONG_RUN_DAYS) return `${num(days)} ${days === 1 ? 'day' : 'days'}`;
  const months = Math.floor(days / 30);
  return months >= 24 ? `${num(Math.floor(months / 12))} years` : `${num(months)} months`;
}
/** "Running for 70 days", "Ran for 10 days", "Had run for at least 3 months when you saved it", or ''. */
export function runLengthText(ad, today) {
  const run = runLength(ad, today);
  if (!run) return '';
  const least = run.atLeast && ad?.started_at_least === true ? 'at least ' : '';
  if (run.running) return `Running for ${least}${span(run.days)}`;
  if (!run.atLeast || !isSaved(ad)) return `Ran for ${least}${span(run.days)}`;
  return `Had run for ${least}${span(run.days)} when you saved it`;
}
export const ranLong = (ad, today) => (runLength(ad, today)?.days || 0) >= LONG_RUN_DAYS;

/** When the ad ran, as one sentence without a full stop; '' when the library gave no date. */
export function runText(ad, today, date = day) {
  const from = ad?.started_at ? `${date(ad.started_at)}${ad?.started_at_least === true ? ' or earlier' : ''}` : '';
  const to = ad?.stopped_at ? date(ad.stopped_at) : '';
  const status = statusOf(ad, today);
  if (status === 'stopped') return from && to ? `Ran from ${from} to ${to}` : to ? `Stopped on ${to}` : 'Stopped';
  if (!from) return status === 'running' ? 'Running now' : '';
  const since = status === 'running' ? `Running since ${from}` : `Started on ${from}`;
  return to ? `${since}, planned to end on ${to}` : since;
}
export const formatText = (ad) => FORMAT[String(ad?.format || '').toLowerCase()] || '';
export const platformsText = (ad) =>
  list(ad?.platforms)
    .map((p) => PLATFORM[p] || String(p).replace(/_/g, ' '))
    .join(', ');
export function reachText(ad) {
  const n = Number(ad?.reach);
  if (ad?.reach === null || ad?.reach === undefined || !Number.isFinite(n) || n <= 0) return '';
  return `Seen by ${num(n)} ${n === 1 ? 'person' : 'people'} in the European Union`;
}
export function impressionsText(ad) {
  const from = Number(ad?.impressions?.from);
  const to = Number(ad?.impressions?.to);
  if (Number.isFinite(from) && Number.isFinite(to) && to > 0 && to >= from) return `Shown ${num(from)} to ${num(to)} times`;
  if (Number.isFinite(from) && from > 0) return `Shown more than ${num(from)} times`;
  return '';
}
export function paidByText(ad) {
  const payer = String(ad?.paid_by || '').trim();
  return payer && payer !== String(ad?.page_name || '').trim() ? `Paid for by ${payer}` : '';
}

/** The facts a card lists under the advertiser, each a short line. */
export function factsOf(ad, today, date) {
  const source = ad?.source || 'meta';
  return [
    runText(ad, today, date),
    runLengthText(ad, today),
    formatText(ad),
    source === 'meta' && platformsText(ad) ? `On ${platformsText(ad)}` : '',
    reachText(ad),
    impressionsText(ad),
    paidByText(ad),
  ].filter(Boolean);
}

/** The texts of an ad: the first headline and body, and the other versions the library holds. */
export function textsOf(ad) {
  const bodies = list(ad?.bodies).filter(Boolean);
  const titles = list(ad?.titles).filter(Boolean);
  return { headline: titles[0] || '', body: bodies[0] || '', description: list(ad?.descriptions)[0] || '', otherBodies: bodies.slice(1), otherHeadlines: titles.slice(1) }; // prettier-ignore
}

/** The brief for one's own version of an ad: what it says, said as a direction for the generator. */
export function remixBrief(ad) {
  const t = textsOf(ad);
  const parts = [`An ad in the spirit of one by ${advertiserName(ad)}`];
  if (t.headline) parts.push(`whose headline was "${t.headline}"`);
  if (t.body) parts.push(`and which said: "${t.body.slice(0, 280)}${t.body.length > 280 ? '…' : ''}"`);
  return `${parts.join(' ')}. Keep the idea, make it ours: our offer, our place, our own words.`;
}

/** 'a, b' ↔ ['a', 'b'] for the tags of a saved ad. */
export const tagsToText = (tags) => list(tags).join(', ');
export const textToTags = (text) =>
  [...new Set(String(text || '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 12); // prettier-ignore
