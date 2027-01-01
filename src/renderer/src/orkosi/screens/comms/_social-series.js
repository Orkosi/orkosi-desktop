/**
 * _social-series.js: the rules of the Series tab of Social, without React, ported from the website
 * (pages/Marketing/social/series/series.js): how often a series runs, what its card says it is doing, what the
 * setup starts from, what stops a save before it is sent, what is sent, which account takes what the series makes,
 * the rows of the cost, what a refused save says at each field, and what became of a piece.
 *
 * `state` is the answer of GET /marketing/social/series. Every label of a form, a medium, a language or a refusal
 * is the server's own: this file holds the words of the screen only. The words that carry a number, money or a
 * date take the app's formatters (`fmt` of the kit) as `f`; the plain ones here let a Node test read the file.
 */
const PLAIN = {
  num: (v) => String(v ?? ''),
  money: (cents) => `$${(Number(cents) / 100).toFixed(2)}`,
  time: (v) => String(v ?? ''),
  date: (v) => String(v ?? ''),
};

/** Monday first, as a week is read; the number is the server's (0 = Sunday). */
export const WEEKDAYS = Object.freeze([
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 0, label: 'Sun' },
]);

export const MODES = Object.freeze([
  {
    value: 'approve',
    label: 'Each piece waits for my approval',
    hint: 'A piece is made, then it waits under Posts until you approve, edit or remove it.',
  },
  {
    value: 'publish',
    label: 'Post on its own',
    hint: 'A piece is made and scheduled without a click. You can still edit or remove it before its time.',
  },
]);

/** The glyph of each form and of each medium. A form the platform adds later takes the general one. */
const FORM_ICONS = Object.freeze({
  spoken_explainer: 'mic',
  trade_tip: 'lightbulb',
  history: 'history',
  historical_fact: 'landmark',
  market_news: 'newspaper',
  before_after: 'arrow-left-right',
  question_answered: 'message-circle-question-mark',
  product_moment: 'package',
  customer_story: 'users',
  owner_quote: 'quote',
});
const MEDIUM_ICONS = Object.freeze({ image: 'image', video: 'film', presenter: 'mic', story: 'clapperboard' });
export const formIcon = (id) => FORM_ICONS[id] || 'sparkles';
export const mediumIcon = (id) => MEDIUM_ICONS[id] || 'sparkles';

/** What a form needs, in one short line; nothing for a form that needs neither. */
export function needOf(form) {
  if (form.needs_owner_material) return 'Made only from your own material';
  if (form.source_dated) return 'Made only from a dated source it names';
  if (form.needs_source) return 'Made only from a source it names';
  return null;
}

const list = (words) => (words.length <= 1 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);

/** "Every day", "Every 2 days", "Every day, on Mon, Wed and Fri". */
export function rhythmText(series, f = PLAIN) {
  const every = Math.max(1, Number(series?.every_days) || 1);
  const base = every === 1 ? 'Every day' : `Every ${f.num(every)} days`;
  const days = Array.isArray(series?.weekdays) ? series.weekdays : [];
  if (!days.length || days.length >= 7) return base;
  return `${base}, on ${list(WEEKDAYS.filter((d) => days.includes(d.value)).map((d) => d.label))}`;
}

/** "1 piece a week", "3.5 pieces a week": every two days is said as it is, never rounded up to a piece not made. */
export function piecesAWeek(n, f = PLAIN) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return null;
  return `${Number.isInteger(v) ? f.num(v) : v.toFixed(1)} piece${v === 1 ? '' : 's'} a week`;
}

/** What a series card says it is doing: `{ key, label, tone, detail }`. `tone` is one of the kit's badge tones. */
export function statusOf(series, state, f = PLAIN) {
  if (series.enabled && state?.platform_enabled === false)
    return {
      key: 'platform_off',
      label: 'Switched off',
      tone: 'muted',
      detail: 'Series are switched off for the whole platform right now. Nothing is made until they are back.',
    };
  if (series.enabled && series.paused)
    return { key: 'paused', label: 'Waiting', tone: 'warn', detail: series.paused.message || 'The series is waiting.' };
  if (series.enabled)
    return {
      key: 'on',
      label: 'On',
      tone: 'ok',
      detail: series.next_due_at ? `Next piece ${f.time(series.next_due_at)}.` : 'The next piece is being planned.',
    };
  const lacks = Array.isArray(series.missing) ? series.missing : [];
  return {
    key: 'off',
    label: 'Off',
    tone: 'muted',
    detail: lacks.length ? lacks[0].message : 'Ready. Switch it on when you have read what a week costs.',
  };
}

/** The media a form can be made as, in the order the server lists them. */
export function mediaOf(form, state) {
  const all = state?.options?.media || [];
  return (form?.media || []).map((id) => {
    const known = all.find((m) => m.id === id);
    // `blocked`: the plan's own sentence when it makes no such medium whatever the settings, else null
    return { id, label: known?.label || id, filmed: known?.filmed === true, blocked: known?.blocked || null };
  });
}
/** The label of every medium the server knows, by its id. */
export const mediaLabels = (state) => new Map((state?.options?.media || []).map((m) => [m.id, m.label]));

const filmedIn = (media, state) => (state?.options?.media || []).some((m) => m.filmed === true && media.includes(m.id));

/** The figures of a card, as label and value. */
export function factsOf(series, state, f = PLAIN) {
  const made = mediaOf({ media: series.media }, state).map((m) => m.label);
  const week = series.estimate?.credits_per_week;
  const spent = series.spent_this_week || { credits: 0, pieces: 0 };
  return [
    { id: 'rhythm', label: 'How often', value: rhythmText(series, f), hint: piecesAWeek(series.estimate?.pieces_per_week, f) },
    { id: 'media', label: 'Makes', value: made.join(', ') || 'Nothing chosen' },
    { id: 'week', label: 'A week is expected to cost', value: week == null ? 'Not priced yet' : f.money(week) },
    {
      id: 'spent',
      label: 'Spent this week',
      value: f.money(spent.credits),
      hint: series.weekly_ceiling_credits == null ? 'No ceiling set' : `Ceiling ${f.money(series.weekly_ceiling_credits)}`,
    },
    { id: 'mode', label: 'Pieces', value: series.mode === 'publish' ? 'Post on their own' : 'Wait for approval' },
  ];
}

/**
 * The lengths a video of this workspace may have. `offered`: what its plan renders (a saved series keeps its own
 * length in the list); `later`: the longer ones, under the plan that first renders each. A server that names no plan
 * per length offers all of them.
 * @param {Record<string, any>} state @param {unknown} [current] the length the draft holds
 * @returns {{ offered: number[], later: Array<{ plan: string, seconds: number[] }> }}
 */
export function lengthsOf(state, current) {
  const options = state?.options || {};
  const all = Array.isArray(options.lengths)
    ? options.lengths
    : (options.lengths_seconds || []).map((seconds) => ({ seconds, blocked: null, plan: null }));
  const kept = Number(current) || 0;
  const offered = all.filter((l) => !l.blocked || Number(l.seconds) === kept).map((l) => Number(l.seconds));
  const later = [];
  for (const l of all.filter((x) => x.blocked && x.plan && Number(x.seconds) !== kept)) {
    const row = later.find((r) => r.plan === l.plan) || later[later.push({ plan: l.plan, seconds: [] }) - 1];
    row.seconds.push(Number(l.seconds));
  }
  return { offered, later };
}

/** "45 and 60 seconds: from the Enterprise plan." One sentence per plan that renders longer videos. */
export function laterLengthText({ plan, seconds }) {
  const said = seconds.length > 1 ? `${seconds.slice(0, -1).join(', ')} and ${seconds[seconds.length - 1]}` : seconds[0];
  return `${said} seconds: from the ${plan} plan.`;
}

/** Said of a number no named source carries: the check lets it through only as a fact of the brand record. */
export const NO_FIGURE_SOURCE = 'the business’s own record, no source';

/**
 * Which source carried each number a piece states, as the piece record keeps it.
 * @param {Record<string, any>} piece @returns {Array<{ figure: string, sources: string[] }>}
 */
export function figuresOf(piece) {
  const rows = Array.isArray(piece?.figures) ? piece.figures : [];
  const year = (d) => (d ? String(d).slice(0, 4) : '');
  return rows
    .filter((f) => f && f.figure)
    .map((f) => ({
      figure: String(f.figure),
      sources: (Array.isArray(f.sources) ? f.sources : [])
        .filter((x) => x && x.site)
        .map((x) => (x.published_at ? `${x.site} (${year(x.published_at)})` : `${x.site} (undated)`)),
    }));
}

/**
 * What the setup starts from: a saved series, or the defaults of a form. Every value is what a control holds.
 * @param {Record<string, any>} form @param {Record<string, any>} state @param {Record<string, any>|null} [series]
 */
export function draftOf(form, state, series = null) {
  const s = series || {};
  // a new series starts on what the plan makes: the middle of the lengths it renders, and the form's own first
  // medium when the plan makes it, else the first of the form that it does
  const lengths = lengthsOf(state, s.length_seconds).offered;
  const first = lengths[Math.floor((lengths.length - 1) / 2)];
  const open = mediaOf(form, state)
    .filter((m) => !m.blocked)
    .map((m) => m.id);
  const start = open.length && !open.includes(form.default_medium) ? open[0] : form.default_medium;
  return {
    name: s.name || form.label,
    subject: s.subject || '',
    context: s.context || '',
    owner_material: s.owner_material || '',
    media: Array.isArray(s.media) && s.media.length ? s.media : [start],
    every_days: String(s.every_days || 1),
    weekdays: Array.isArray(s.weekdays) ? s.weekdays : [],
    length_seconds: String(s.length_seconds || first || ''),
    captions: s.captions !== false,
    voice: s.voice !== false,
    // what a piece carries of the brand: the logo is off until asked for, a video ends on the brand until switched off
    brand_logo: s.brand_logo === true,
    end_card: s.end_card !== false,
    // two choices of the series, both off until asked for: the headline set on a picture, a music bed under a narrated video
    picture_headline: s.picture_headline === true,
    music: s.music || '',
    language: s.language || '',
    picture_style: s.picture_style || '',
    account_ids: Array.isArray(s.account_ids) ? s.account_ids : [],
    mode: s.mode === 'publish' ? 'publish' : 'approve',
    weekly_ceiling_credits: s.weekly_ceiling_credits == null ? '' : String(s.weekly_ceiling_credits),
    enabled: s.enabled === true,
  };
}

const whole = (value) => {
  const n = Number(String(value ?? '').trim());
  return Number.isInteger(n) && n > 0 ? n : null;
};

/**
 * What stops a save before it is sent: a field the screen itself can see is wrong. What only the server knows (the
 * plan, an account that went away, the price) is its refusal (`refusalOf`).
 * @returns {{ field: string, message: string }|null}
 */
export function draftProblem(draft, state) {
  if (!draft.media.length) return { field: 'media', message: 'Choose at least one thing for the series to make.' };
  const range = state?.options?.every_days || { min: 1, max: 30 };
  const every = whole(draft.every_days);
  if (!every || every < range.min || every > range.max)
    return { field: 'every_days', message: `Between ${range.min} and ${range.max} days.` };
  if (String(draft.weekly_ceiling_credits).trim() !== '' && !whole(draft.weekly_ceiling_credits))
    return { field: 'weekly_ceiling_credits', message: 'A whole number of credits, or empty.' };
  return null;
}

/**
 * The body of a save or of an estimate. `form_id` goes with a new series and with an estimate; a saved series keeps
 * its form. Empty text is sent as it is: it is how the owner clears a field.
 */
export function bodyOf(productSlug, draft, form, state, { withForm = true, withEnabled = false } = {}) {
  const body = {
    ...(productSlug ? { product_slug: productSlug } : {}),
    ...(withForm ? { form_id: form.id } : {}),
    name: draft.name.trim(),
    subject: draft.subject.trim(),
    context: draft.context.trim(),
    owner_material: draft.owner_material.trim(),
    media: draft.media,
    every_days: whole(draft.every_days) || 1,
    weekdays: draft.weekdays.length && draft.weekdays.length < 7 ? [...draft.weekdays].sort((a, b) => a - b) : null,
    length_seconds: filmedIn(draft.media, state) ? whole(draft.length_seconds) : null,
    captions: draft.captions,
    voice: draft.voice,
    brand_logo: draft.brand_logo === true,
    end_card: draft.end_card !== false,
    picture_headline: draft.picture_headline === true,
    language: draft.language || null,
    picture_style: draft.picture_style.trim() || null,
    account_ids: draft.account_ids.length ? draft.account_ids : null,
    mode: draft.mode,
    weekly_ceiling_credits: whole(draft.weekly_ceiling_credits),
  };
  // the music bed is sent only where the server offers a list of them
  if (Array.isArray(state?.options?.music)) body.music = draft.media.includes('video') && draft.music ? draft.music : null;
  if (withEnabled) body.enabled = draft.enabled;
  return body;
}

/** The part of a draft the estimate depends on, as one string: the estimate is asked again when it changes. */
export const estimateKey = (draft) =>
  JSON.stringify([
    draft.media,
    draft.every_days,
    draft.weekdays,
    draft.length_seconds,
    draft.captions,
    draft.voice,
    draft.language,
    draft.music,
  ]);

/** The accounts of the product as the setup lists them, each with the sentence of why it takes nothing, if so. */
export function accountsOf(state, media) {
  const labels = mediaLabels(state);
  return (state?.accounts || []).map((a) => {
    const fits = a.usable && (a.takes || []).some((m) => media.includes(m));
    const note = !a.usable
      ? `Cannot take a post right now: ${a.reason}`
      : !fits
        ? `Takes ${(a.takes || []).map((m) => String(labels.get(m) || m).toLowerCase()).join(', ')}: none of what this series makes.`
        : null;
    return { ...a, fits, note };
  });
}

/** The cost of a piece of each medium, as the rows of the cost panel. */
export function costLines(estimate, state, f = PLAIN) {
  const labels = mediaLabels(state);
  return (estimate?.per_piece || []).map((p) => ({
    id: p.medium,
    label: labels.get(p.medium) || p.medium,
    seconds: p.seconds,
    price: p.blocked ? 'Not in your plan' : p.credits == null ? 'Not priced' : f.money(p.credits),
    blocked: p.blocked || null,
  }));
}

/** The field of the setup each thing the server found missing belongs to. */
const FIELD_OF = Object.freeze({
  SERIES_SUBJECT: 'subject',
  SERIES_MATERIAL: 'owner_material',
  SERIES_ACCOUNTS: 'accounts',
  SERIES_ACCOUNT: 'accounts',
  SERIES_ACCOUNT_MEDIUM: 'accounts',
  ACCOUNT_NOT_OF_PRODUCT: 'accounts',
  SERIES_MEDIUM_NOT_IN_PLAN: 'media',
  SERIES_MEDIA: 'media',
  SERIES_UNPRICED: 'cost',
  SERIES_CEILING: 'weekly_ceiling_credits',
  SERIES_CEILING_LOW: 'weekly_ceiling_credits',
  SERIES_NOT_IN_PLAN: 'plan',
});
export const fieldOf = (code) => FIELD_OF[code] || 'other';

/**
 * What a refused save says. The server answers every thing that is missing at once (`missing`, which the app
 * carries as the refusal's `details`), so each is said at its own field; a refusal with no list is one sentence.
 * @param {{ code?: string|null, message?: string, details?: any }|null|undefined} error
 * @returns {{ items: Array<{ code: string, field: string, message: string }>, plan: boolean, stale: boolean }|null}
 */
export function refusalOf(error) {
  if (!error || !error.code || !/^(SERIES_|ACCOUNT_NOT_OF_PRODUCT)/.test(String(error.code))) return null;
  const listed = error.details?.missing;
  const given = Array.isArray(listed) && listed.length ? listed : [{ code: error.code, message: error.message }];
  const items = given.map((m) => ({ code: String(m.code), field: fieldOf(m.code), message: String(m.message || '') }));
  return { items, plan: items.some((i) => i.field === 'plan'), stale: items.some((i) => i.code === 'ACCOUNT_NOT_OF_PRODUCT') };
}

/** The messages a refusal holds for one field. */
export const saidAt = (refusal, field) => (refusal?.items || []).filter((i) => i.field === field).map((i) => i.message);

const PIECE = Object.freeze({
  making: { label: 'Being made', tone: 'info' },
  made: { label: 'Made', tone: 'ok' },
  no_source: { label: 'No source', tone: 'muted' },
  not_made: { label: 'Not made', tone: 'muted' },
  stopped_by_ceiling: { label: 'Stopped by the ceiling', tone: 'warn' },
  failed: { label: 'Failed', tone: 'bad' },
});

/** What became of a piece, and of its post: `{ label, tone, detail }`. */
export function pieceStatus(piece, f = PLAIN) {
  const known = PIECE[piece.status] || { label: String(piece.status || ''), tone: 'muted' };
  if (piece.status !== 'made' || !piece.post) return { ...known, detail: piece.reason || null };
  return postStatus(piece.post, f);
}

function postStatus(post, f) {
  if (post.status === 'removed') return { label: 'Post removed', tone: 'muted', detail: null };
  if (post.status === 'published') return { label: 'Posted', tone: 'ok', detail: post.published_at ? f.time(post.published_at) : null };
  if (post.status === 'failed') return { label: 'Post failed', tone: 'bad', detail: null };
  if (post.waiting_for_approval)
    return { label: 'Waits for approval', tone: 'warn', detail: post.scheduled_at ? `For ${f.time(post.scheduled_at)}` : null };
  return { label: 'Scheduled', tone: 'info', detail: post.scheduled_at ? f.time(post.scheduled_at) : null };
}

/** Every post of a made piece, one a network, with what became of each. */
export function postsOf(piece, f = PLAIN) {
  if (piece.status !== 'made') return [];
  const posts = Array.isArray(piece.posts) && piece.posts.length ? piece.posts : piece.post ? [piece.post] : [];
  return posts.map((p) => ({ id: p.id, network: p.network || null, ...postStatus(p, f) }));
}

/** What a piece made, for its thumbnail: the first picture or clip of its post. */
export function madeOf(piece) {
  const first = (piece.post && Array.isArray(piece.post.media) ? piece.post.media : [])[0];
  return first && first.url ? { url: String(first.url), video: first.type === 'video' } : null;
}

/** The words of a preview that was not written: the server's own sentence, under a title of the screen. */
export function previewOutcome(piece) {
  if (!piece || piece.outcome === 'written') return null;
  return {
    title: piece.outcome === 'no_source' ? 'No source to name' : 'Not written',
    message: piece.message || piece.reason || 'The piece could not be written.',
  };
}
