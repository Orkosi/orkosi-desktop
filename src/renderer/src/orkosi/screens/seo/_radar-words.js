/**
 * _radar-words.js — the Brand radar's words, as the website says them (frontend brand-radar/radar-helpers.js):
 * places, tones, harm, a website's risk, how often, and what the set-up form holds, checks and sends. Pure: no React,
 * so test/radar-words.test.js reads it with plain Node. (What a scan and the figures say: _radar-model.js.)
 */

/** The places a mention is filed under, in a person's words (backend radar-config MENTION_SOURCES). */
const PLACES = Object.freeze({
  web: 'Web',
  reddit: 'Reddit',
  reviews: 'Review site',
  social: 'Social page',
  hackernews: 'Hacker News',
  bluesky: 'Bluesky',
  x: 'X',
  instagram: 'Instagram',
  facebook: 'Facebook',
  youtube: 'YouTube',
  lookalike: 'Website named like yours',
});
/** A place's words; an id nobody listed keeps its own name, never somebody else's. */
export const placeWords = (id) => PLACES[id] || id || 'Web';

/** The pixel icon of a place that has no network mark of its own (NetworkMark draws the rest). */
const PLACE_ICONS = Object.freeze({
  web: 'globe',
  reviews: 'star',
  social: 'message-square',
  lookalike: 'fingerprint',
  hackernews: 'newspaper',
});
export const placeIcon = (id) => PLACE_ICONS[id] || 'globe';

/**
 * The places the radar reads, as its header and its set-up banner name them, from the SAME switch the set-up form
 * reads (`sources[].available`: X and YouTube each need a key on the platform). A place that cannot be read is not
 * named; before the answer is known only the places every platform reads are named.
 */
export function readablePlaces(sources) {
  const can = (id) => Array.isArray(sources) && sources.some((s) => s && s.id === id && s.available === true);
  return { x: can('x'), youtube: can('youtube') };
}

/** "a, b and c". */
export function listOfWords(words) {
  const list = words.filter(Boolean);
  if (list.length <= 1) return list[0] || '';
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

/** The header's places: "the web, Reddit, X, YouTube and review sites", without what cannot be read. */
export function headerPlaces(sources) {
  const { x, youtube } = readablePlaces(sources);
  return listOfWords(['the web', 'Reddit', x && 'X', youtube && 'YouTube', 'review sites']);
}

/** The set-up banner's first promise: every place a scan reads, without what cannot be read. */
export function promisedPlaces(sources) {
  const { x, youtube } = readablePlaces(sources);
  const places = ['The web', 'Reddit', 'review sites', 'Hacker News', 'Bluesky', youtube && 'YouTube', x && 'X'];
  return `${listOfWords([...places, 'your connected accounts'])}, for your name and your website.`;
}

export const SCHEDULES = [
  ['daily', 'Every day'],
  ['weekly', 'Every week'],
  ['manual', 'Only when I start one'],
];

export const STATES = [
  { id: 'open', label: 'Open' },
  { id: 'new', label: 'New' },
  { id: 'reviewed', label: 'Reviewed' },
  { id: 'dismissed', label: 'Dismissed' },
  { id: 'all', label: 'All' },
];
export const TONES = [
  ['', 'Any tone'],
  ['positive', 'Positive'],
  ['neutral', 'Neutral'],
  ['negative', 'Negative'],
];
export const SENTIMENT_TONE = { positive: 'ok', neutral: 'muted', negative: 'warn' };
export const STATUS_TONE = { new: 'info', reviewed: 'ok', dismissed: 'muted' };

const RISK = {
  low: ['ok', 'Low risk', 'Nothing unusual in its public records.'],
  medium: ['warn', 'Medium risk', 'Something in its public records deserves a look.'],
  high: ['bad', 'High risk', 'Its public records look like a throwaway, hidden or harmful site.'],
  unknown: ['muted', 'Not read', 'Its public records could not be read.'],
};
export const riskOf = (risk) => RISK[risk] || RISK.unknown;

/** What the harm badge of a mention says: `[tone, words]`, or null when it is not harmful. */
export function harmOf(m) {
  if (!m?.harmful) return null;
  const severity = Number(m.severity) || 0;
  const kind = m.harm_label || 'Harmful';
  return [severity >= 2 ? 'bad' : 'warn', severity >= 3 ? `${kind}, severe` : kind];
}

/** How serious a harmful mention is, in the word the badge uses: the top of the scale reads "severe" in both. */
export function seriousWord(m) {
  if (Number(m?.severity) >= 3 || m?.severity_word === 'high') return 'severe';
  return m?.severity_word && m.severity_word !== 'none' ? m.severity_word : '';
}

/**
 * The words of the mention panel that depend on what was found. A website named like the customer's is a website,
 * not something written: it has a registration date instead of a publication date, and it is opened with care.
 */
export function findWords(mention) {
  const lookalike = mention?.source === 'lookalike';
  const dated = Boolean(mention?.published_at);
  let note = null;
  if (lookalike) {
    note =
      'Read from its registration records, not from a text. Open it with care: a website made to pass for yours may ask for a password.';
  } else if (mention?.classified_by === 'rules') {
    note = 'Read by word rules only, without a model: check the tone and the harm yourself.';
  }
  return {
    when: dated ? (lookalike ? 'Registered' : 'Published') : 'Found',
    open: lookalike ? 'Open the website' : 'Open where it was written',
    note,
    about: lookalike ? 'A website named like yours, and who is behind it.' : 'What was written, and who is behind the website it is on.',
    hand: lookalike
      ? 'A task is made for your agents to check what the website shows, and to draft a report to its registrar if it passes for you. The task is paid like any other.'
      : 'A task is made with the mention, what it says and what is known about the website, for your agents to draft an answer or a fix. The task is paid like any other.',
    // a name is registered on a day; the hour of the record says nothing
    dayOnly: lookalike && dated,
  };
}

// ── the set-up form ───────────────────────────────────────────────────────────────────────────────────────────────

/** The words of a list typed into one field: trimmed, without repeats (whatever their case) or empties. */
export function cleanWords(values) {
  const seen = new Set();
  const out = [];
  for (const v of Array.isArray(values) ? values : []) {
    const word = String(v ?? '').trim();
    if (!word || seen.has(word.toLowerCase())) continue;
    seen.add(word.toLowerCase());
    out.push(word);
  }
  return out;
}

/** A website as typed ("Acme.com/", "https://www.acme.com/pricing") as the bare name ("acme.com"), or ''. */
export function bareDomain(value) {
  const text = String(value ?? '')
    .trim()
    .toLowerCase();
  if (!text) return '';
  try {
    const host = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(text) ? text : `https://${text}`).hostname;
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? host.replace(/^www\./, '') : '';
  } catch {
    return '';
  }
}

/** The form as it opens: the monitor's values, or what a first save would start from. */
export function formOf(radar) {
  const m = radar?.monitor || null;
  const places = Array.isArray(radar?.sources) ? radar.sources : [];
  return {
    url: m?.url || radar?.suggested?.url || '',
    brand_name: m?.brand_name || radar?.suggested?.brand_name || '',
    terms: m?.terms || [],
    excluded_terms: m?.excluded_terms || [],
    ignored_domains: m?.ignored_domains || [],
    // a first set-up ticks the places the platform reads by default, as far as they can be read today
    sources: m ? m.sources || [] : places.filter((p) => p.default && p.available !== false).map((p) => p.id),
    // weekly, as the server starts a radar saved without one: the cheapest that still runs
    schedule: m?.schedule || 'weekly',
    alert_harmful: m ? m.alert_harmful !== false : true,
    is_active: m ? m.is_active !== false : true,
  };
}

/** The server's own bounds (lib/schemas/routes/marketing/brand-radar.js): words per list and letters per word. */
export const FORM_LIMITS = Object.freeze({ terms: 10, lists: 30, word: 80, url: 500, name: 120 });

/** What the form still needs before it can be sent, by field. Empty when it can go. */
export function formProblems(form, { maxTerms = FORM_LIMITS.terms } = {}) {
  const out = {};
  if (!bareDomain(form.url)) out.url = 'Write the address of your website, like acme.com.';
  if (String(form.brand_name || '').trim().length < 2) out.brand_name = 'Write the name people use for your business.';
  if (cleanWords(form.terms).length > maxTerms) out.terms = `At most ${maxTerms} other words.`;
  if (cleanWords(form.excluded_terms).length > FORM_LIMITS.lists) out.excluded_terms = `At most ${FORM_LIMITS.lists} words.`;
  if (cleanWords(form.ignored_domains).length > FORM_LIMITS.lists) out.ignored_domains = `At most ${FORM_LIMITS.lists} websites.`;
  if (!form.sources.length) out.sources = 'Pick at least one place to read.';
  return out;
}

/** The body PUT /monitor takes. */
export function monitorBody(form) {
  return {
    url: String(form.url).trim(),
    brand_name: String(form.brand_name).trim(),
    terms: cleanWords(form.terms),
    excluded_terms: cleanWords(form.excluded_terms),
    ignored_domains: cleanWords(form.ignored_domains).map((d) => bareDomain(d) || d.toLowerCase()),
    sources: [...form.sources],
    schedule: form.schedule,
    alert_harmful: Boolean(form.alert_harmful),
    is_active: Boolean(form.is_active),
  };
}
