/**
 * _seo-explorer-model.js — the pure logic of the Backlinks and Competitors tabs of SEO (ported from the website's
 * seo/explorer/explorerModel.js): what a typed domain becomes, how a report's numbers are read for the tiles and the
 * chart, which refusal is which, how fresh a kept report is, and the keyword picks that feed "Follow the picked".
 * No React, no network: test/seo-b-explorer.test.js reads it with plain Node.
 */

export const MAX_COMPETITORS = 3;
export const PAGE_SIZE = 25;

/** What a person typed or pasted, as the bare domain the reports are asked for. */
export function cleanDomainInput(input) {
  let s = String(input ?? '')
    .trim()
    .toLowerCase();
  if (!s) return '';
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/^\/\//, '');
  s = s.split(/[/?#]/)[0];
  s = s.replace(/:\d+$/, '').replace(/\.$/, '');
  return s.replace(/^www\./, '');
}

/** Enough of a domain to be worth asking the server about: two labels, no spaces. */
export function looksLikeDomain(input) {
  const d = cleanDomainInput(input);
  return d.length <= 253 && /^[^\s.@]+(\.[^\s.@]+)+$/.test(d);
}

/** The host and the path of a page address, for a two-line cell; a broken address is shown as it came. */
export function linkParts(url) {
  const raw = String(url ?? '').trim();
  if (!raw) return { host: '', path: '' };
  try {
    const u = new URL(raw);
    const path = `${u.pathname}${u.search}`;
    return { host: u.hostname.replace(/^www\./, ''), path: path === '/' ? '' : path };
  } catch {
    return { host: raw, path: '' };
  }
}

const finite = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** The share of followed links as a whole percentage (0-100), or null when the report has none. */
export function dofollowPercent(summary) {
  const share = finite(summary?.dofollow_share);
  if (share !== null) return Math.round(Math.min(Math.max(share, 0), 1) * 100);
  const total = finite(summary?.backlinks);
  const followed = finite(summary?.dofollow_backlinks);
  if (total === null || followed === null || total <= 0) return null;
  return Math.round((Math.min(followed, total) / total) * 100);
}

const POSITION_BANDS = Object.freeze([
  { key: 'top_3', label: 'Positions 1 to 3' },
  { key: 'top_10', label: 'Positions 4 to 10' },
  { key: 'top_20', label: 'Positions 11 to 20' },
  { key: 'top_100', label: 'Positions 21 to 100' },
]);

/** How a domain's ranking keywords spread over the results pages: one row per band with its count and share. */
export function positionSpread(positions) {
  const counts = POSITION_BANDS.map((b) => finite(positions?.[b.key]));
  const total = counts.reduce((sum, c) => sum + (c ?? 0), 0);
  return {
    known: counts.some((c) => c !== null),
    total,
    bands: POSITION_BANDS.map((b, i) => ({
      ...b,
      count: counts[i],
      percent: total > 0 && counts[i] !== null ? Math.round((counts[i] / total) * 100) : 0,
    })),
  };
}

/** The spread in one reading: how many are on the first page and which band holds the most. Null when nothing was counted. */
export function spreadReading(spread) {
  if (!spread?.known || !(spread.total > 0)) return null;
  const firstPage = (spread.bands[0]?.count ?? 0) + (spread.bands[1]?.count ?? 0);
  const largest = spread.bands.reduce((top, band) => ((band.count ?? 0) > (top.count ?? 0) ? band : top));
  return {
    total: spread.total,
    firstPage,
    share: Math.round((firstPage / spread.total) * 100),
    largest: { key: largest.key, label: largest.label, count: largest.count ?? 0 },
    most: (largest.count ?? 0) * 2 > spread.total,
  };
}

/** Fewer ranking keywords than this is "at the start". */
export const EARLY_KEYWORDS = 10;

/** Where a website stands in organic search: unseen · early · established; null when the report carries no count. */
export function organicStanding(overview) {
  const keywords = finite(overview?.keywords);
  const traffic = finite(overview?.traffic);
  const top3 = finite(overview?.positions?.top_3);
  const top10 = finite(overview?.positions?.top_10);
  const firstPage = top3 === null && top10 === null ? null : (top3 ?? 0) + (top10 ?? 0);
  let stage = null;
  if (keywords !== null) {
    if (keywords <= 0) stage = 'unseen';
    else if (keywords < EARLY_KEYWORDS || firstPage === 0 || traffic === 0) stage = 'early';
    else stage = 'established';
  }
  return { stage, keywords, traffic, firstPage };
}

/** The points of the new / lost chart: oldest first, a missing count as 0; `empty` when no point has a number. */
export function historySeries(points) {
  const rows = (Array.isArray(points) ? points : [])
    .filter((p) => p && typeof p.date === 'string' && !Number.isNaN(new Date(p.date).getTime()))
    .map((p) => ({ date: p.date, new_backlinks: finite(p.new_backlinks), lost_backlinks: finite(p.lost_backlinks) }))
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const empty = !rows.some((r) => r.new_backlinks !== null || r.lost_backlinks !== null);
  return {
    empty,
    rows: rows.map((r) => ({ ...r, new_backlinks: r.new_backlinks ?? 0, lost_backlinks: r.lost_backlinks ?? 0 })),
    gained: rows.reduce((sum, r) => sum + (r.new_backlinks ?? 0), 0),
    lost: rows.reduce((sum, r) => sum + (r.lost_backlinks ?? 0), 0),
  };
}

/**
 * Which kind of refusal an error of these tabs is: gate (the reports are not switched on), not_enabled (not part
 * of the data plan), busy (too many look-ups), input (the domain was refused), other.
 */
export function errorKind(error) {
  if (!error) return null;
  const code = error.code || '';
  if (code === 'PROVIDER_NOT_CONFIGURED') return 'gate';
  if (code === 'SEO_BACKLINKS_NOT_ENABLED' || code === 'SEO_DOMAIN_DATA_NOT_ENABLED') return 'not_enabled';
  if (code === 'SEO_DATA_BUSY' || error.status === 429) return 'busy';
  if (code === 'INVALID_DOMAIN' || code === 'SITE_HAS_NO_DOMAIN') return 'input';
  return 'other';
}

/** The calm words of each refusal, and whether a retry makes sense. */
export const REFUSAL_WORDS = Object.freeze({
  gate: {
    title: 'Not switched on',
    words: 'The link and ranking reports are not switched on for this Orkosi yet. Nothing was charged.',
    retry: true,
  },
  not_enabled: {
    title: 'Not in the data plan',
    words: 'This kind of data is not part of the data plan yet. Nothing was charged.',
    retry: false,
  },
  busy: {
    title: 'Too many look-ups right now',
    words: 'The data source is busy. Try again in a moment; nothing was charged.',
    retry: true,
  },
  input: { title: 'That address was refused', words: 'Enter a domain, for example example.com.', retry: false },
  other: { title: 'This could not be read', words: '', retry: true },
});

/** How fresh a kept report is, as words: '' when fresh, else why it may be out of date. */
export function freshnessWords(meta) {
  if (!meta) return '';
  if (meta.outdated) return 'This report is past its keeping time. Read it again for fresh numbers.';
  if (meta.stale) return 'The data source answered from an older copy. Read it again for fresh numbers.';
  return '';
}

/** One spelling of a keyword for "is it followed / picked already". */
export function keywordKey(keyword) {
  return String(keyword ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/** The keys of the keywords a site follows. */
export function trackedKeys(keywords) {
  return new Set(
    (keywords || [])
      .filter((k) => k && k.is_tracking !== false)
      .map((k) => keywordKey(k.keyword))
      .filter(Boolean),
  );
}

/** An address that is safe to put in a link: http(s) only, anything else is shown as text. */
export function safeHref(url) {
  const raw = String(url ?? '').trim();
  return /^https?:\/\//i.test(raw) ? raw : null;
}

/** The rows of a list that can still be picked (not followed yet), one per keyword. */
export function pickableRows(rows, tracked) {
  const seen = new Set();
  return (rows || []).filter((row) => {
    const key = keywordKey(row?.keyword);
    if (!key || tracked.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Add or remove one keyword from the picked set; a new set. */
export function togglePicked(picked, keyword) {
  const next = new Set(picked);
  const key = keywordKey(keyword);
  if (!key) return next;
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

/** Pick every pickable row, or clear the picks when they are all picked already. */
export function toggleAllPicked(picked, rows, tracked) {
  const keys = pickableRows(rows, tracked).map((r) => keywordKey(r.keyword));
  const all = keys.length > 0 && keys.every((k) => picked.has(k));
  const next = new Set(picked);
  for (const k of keys) {
    if (all) next.delete(k);
    else next.add(k);
  }
  return next;
}

/** The keywords to send to the following route: the picked ones, spelt as the list spells them. */
export function keywordsToTrack(picked, rows, tracked) {
  return pickableRows(rows, tracked)
    .filter((r) => picked.has(keywordKey(r.keyword)))
    .map((r) => String(r.keyword).trim());
}

/** Add or remove a competitor from the comparison (at most MAX_COMPETITORS, never the site itself, no doubles). */
export function toggleCompetitor(list, domain, { own = null, max = MAX_COMPETITORS } = {}) {
  const current = Array.isArray(list) ? list : [];
  const d = cleanDomainInput(domain);
  if (!d || !looksLikeDomain(d)) return { list: current, refused: 'invalid' };
  if (current.includes(d)) return { list: current.filter((x) => x !== d), refused: null };
  if (own && d === cleanDomainInput(own)) return { list: current, refused: 'own' };
  if (current.length >= max) return { list: current, refused: 'full' };
  return { list: [...current, d], refused: null };
}

/** Why a competitor could not be added, in words. */
export const COMPETITOR_REFUSALS = Object.freeze({
  full: `You can compare with up to ${MAX_COMPETITORS} competitors at a time. Remove one to add another.`,
  own: 'That is your own site. Add a competitor instead.',
  invalid: 'Enter a domain, for example example.com.',
});

/** A country code as its English name ("pt" → "Portugal"); the code itself when there is no name for it. */
export function countryName(code) {
  const cc = String(code ?? '')
    .trim()
    .toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) return cc || '';
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(cc) || cc;
  } catch {
    return cc;
  }
}

/** What the following route answered, as one sentence. */
export function trackedSentence(result, requested) {
  if (!result) return '';
  const added = Number(result.added);
  if (!Number.isFinite(added)) {
    const sent = Number(requested) || 0;
    return `${sent} ${sent === 1 ? 'keyword' : 'keywords'} sent to be followed.`;
  }
  const existing = Number(result.existing) || 0;
  if (added === 0 && existing > 0) return 'Those keywords were followed already.';
  return existing > 0
    ? `${added} ${added === 1 ? 'keyword' : 'keywords'} now followed, ${existing} already there.`
    : `${added} ${added === 1 ? 'keyword' : 'keywords'} now followed.`;
}
