/**
 * _blog-helpers.js — the plain rules of the article editor and the article list, without React: the address
 * preview, the character counters, the search-result preview, the form ↔ request mapping, what stops a save, the
 * one date an article's state is said with, and the edits the writing toolbar makes to the text. The website's
 * blog-helpers.js and statusLine.js (frontend/src/pages/Marketing/blog), ported; tested in test/blog-helpers.test.js.
 *
 * The limits are NOT declared here: the server sends them (GET /api/marketing/blog/settings → `limits`) and every
 * helper takes them as an argument.
 */
import { fmt } from '../../format.js';

/** The text fields of an article the editor holds as strings ('' = empty). */
export const TEXT_KEYS = Object.freeze([
  'title',
  'slug',
  'excerpt',
  'content',
  'cover_image_url',
  'author_name',
  'meta_title',
  'meta_description',
  'canonical_url',
  'og_image_url',
  'primary_keyword',
]);

/** Fields the API takes a full web address for. */
/** The addresses a person types by hand; the cover is what the picture library handed over and the server judges it. */
const URL_KEYS = Object.freeze(['canonical_url', 'og_image_url']);

const SEARCH_TITLE_CUT = 60;
const SEARCH_DESCRIPTION_CUT = 160;

/**
 * What the server will make of a title or a typed address: lower-case ASCII words joined by dashes, "&" spelt
 * "and". A preview: the server still decides, and adds -2, -3 … when the address is taken.
 * @param {unknown} text @param {number} [slugLimit] the `slug` limit the server sent
 */
export function slugPreview(text, slugLimit = 120) {
  const max = Math.max(Number(slugLimit) - 8, 1);
  let s = String(text ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (s.length > max) s = s.slice(0, max).replace(/-+$/, '');
  return s;
}

/**
 * One character counter. `max` is the hard stop the server enforces; `ideal` is where a search engine starts to
 * cut the text (the counter warns from there). Tones: muted (empty) · good · warn (past ideal) · bad (past max).
 * @param {unknown} text @param {{ max?: number, ideal?: number }} [limit]
 * @returns {{ length: number, max: number|null, left: number|null, over: boolean, tone: 'muted'|'good'|'warn'|'bad', label: string }}
 */
export function counter(text, { max, ideal } = {}) {
  const length = String(text ?? '').trim().length;
  const cap = Number.isFinite(Number(max)) && Number(max) > 0 ? Number(max) : null;
  const soft = Number.isFinite(Number(ideal)) && Number(ideal) > 0 ? Number(ideal) : null;
  const over = cap !== null && length > cap;
  let tone = 'good';
  if (length === 0) tone = 'muted';
  else if (over) tone = 'bad';
  else if (soft !== null && length > soft) tone = 'warn';
  return {
    length,
    max: cap,
    left: cap === null ? null : cap - length,
    over,
    tone,
    label: fmt.of(length, cap),
  };
}

/** Cut at a word boundary and add an ellipsis, the way a search result does. */
export function cutAtWord(text, max) {
  const s = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length <= max) return s;
  const head = s.slice(0, max - 1);
  const space = head.lastIndexOf(' ');
  return `${(space > max * 0.6 ? head.slice(0, space) : head).replace(/[\s.,;:!?-]+$/, '')}…`;
}

/** Markdown → the plain sentence text a reader sees (headings, images, code and markup dropped). */
export function plainText(markdown) {
  return String(markdown ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^\s{0,3}#{1,6}\s.*$/gm, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/^\s{0,3}(?:[-*+]|\d+\.|>)\s+/gm, '')
    .replace(/[*_~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "https://shop.example.com/blog/my-post" → "shop.example.com › blog › my-post". */
export function breadcrumbUrl(url) {
  const raw = String(url ?? '').trim();
  if (!raw) return '';
  try {
    const u = new URL(raw);
    const parts = u.pathname.split('/').filter(Boolean).map(safeDecode);
    return [u.host, ...parts].join(' › ');
  } catch {
    return raw;
  }
}

function safeDecode(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/**
 * The search result of an article, with the same fallbacks the server uses for its head tags: search title, else
 * "title | site name"; description, else the summary, else the start of the body.
 */
export function searchPreview(form = {}, { url, siteName } = {}) {
  const metaTitle = String(form.meta_title ?? '').trim();
  const headline = metaTitle || String(form.title ?? '').trim();
  const fullTitle = !metaTitle && headline && siteName ? `${headline} | ${siteName}` : headline;
  const fullDescription = String(form.meta_description ?? '').trim() || String(form.excerpt ?? '').trim() || plainText(form.content);
  const title = cutAtWord(fullTitle, SEARCH_TITLE_CUT);
  const description = cutAtWord(fullDescription, SEARCH_DESCRIPTION_CUT);
  return {
    title,
    description,
    url: breadcrumbUrl(url),
    titleCut: title !== fullTitle.replace(/\s+/g, ' ').trim(),
    descriptionCut: description !== fullDescription.replace(/\s+/g, ' ').trim(),
  };
}

/** The public address an article will have: `<blog url>/<slug>`; '' while the product has no public URL. */
export function articleUrlPreview(blogUrl, slug) {
  const base = String(blogUrl ?? '').replace(/\/+$/, '');
  if (!base || !slug) return '';
  return `${base}/${encodeURIComponent(slug)}`;
}

/** The editor's form for a new article. */
export function emptyForm(defaults = {}) {
  const form = { tags: [] };
  for (const k of TEXT_KEYS) form[k] = '';
  if (defaults.author_name) form.author_name = String(defaults.author_name);
  return form;
}

/** The editor's form for a stored article (null → ''). */
export function formFromPost(post) {
  const form = { tags: Array.isArray(post?.tags) ? post.tags.map(String) : [] };
  for (const k of TEXT_KEYS) form[k] = post?.[k] === null || post?.[k] === undefined ? '' : String(post[k]);
  return form;
}

const sameTags = (a, b) => a.length === b.length && a.every((t, i) => t === b[i]);

/**
 * The PATCH body: only what changed since `saved` (a form), '' sent as null so a cleared field is cleared.
 * `slug` is sent only when the person typed one; `content` stays a string.
 * @returns {Record<string, unknown>} empty when nothing changed
 */
export function changedFields(saved, form) {
  const out = {};
  for (const k of TEXT_KEYS) {
    const before = String(saved?.[k] ?? '');
    const after = String(form?.[k] ?? '');
    const a = k === 'content' ? after : after.trim();
    const b = k === 'content' ? before : before.trim();
    if (a === b) continue;
    if (k === 'slug') {
      if (a) out.slug = a;
    } else if (k === 'title' || k === 'content') out[k] = a;
    else out[k] = a || null;
  }
  const tags = Array.isArray(form?.tags) ? form.tags : [];
  if (!sameTags(Array.isArray(saved?.tags) ? saved.tags : [], tags)) out.tags = tags;
  return out;
}

/** The POST body of a new article: the filled fields only. */
export function createBody(productSlug, form) {
  const out = { product_slug: productSlug, ...changedFields(emptyForm(), form) };
  for (const [k, v] of Object.entries(out)) if (v === null) delete out[k];
  return out;
}

/**
 * What stops a save, in the words the form shows; one entry per field. Mirrors the server's checks so the person
 * hears it before the round trip.
 * @param {Record<string, any>} form @param {Record<string, number>} [limits]
 * @returns {Record<string, string>}
 */
export function formProblems(form, limits = {}) {
  const problems = {};
  if (!String(form?.title ?? '').trim()) problems.title = 'Give the article a title.';
  const checks = [
    ['title', 'The title'],
    ['excerpt', 'The summary'],
    ['author_name', 'The author name'],
    ['meta_title', 'The search title'],
    ['meta_description', 'The search description'],
    ['primary_keyword', 'The main keyword'],
  ];
  for (const [key, label] of checks) {
    const c = counter(form?.[key], { max: limits[key] });
    if (c.over && !problems[key]) problems[key] = `${label} can be ${c.max} characters at most (it has ${c.length}).`;
  }
  for (const key of URL_KEYS) {
    const value = String(form?.[key] ?? '').trim();
    if (value && !/^https?:\/\/\S+$/i.test(value)) problems[key] = 'Use a full web address that starts with https://.';
  }
  const tags = Array.isArray(form?.tags) ? form.tags : [];
  if (limits.tags && tags.length > limits.tags) problems.tags = `An article can have ${limits.tags} tags at most.`;
  return problems;
}

/** Why a publication time cannot be used, or null. `value` is an <input type="datetime-local"> value. */
export function scheduleProblem(value, now = Date.now()) {
  if (!value) return 'Pick a date and time.';
  const at = new Date(value).getTime();
  if (Number.isNaN(at)) return 'Pick a date and time.';
  if (at <= now) return 'Pick a time in the future.';
  return null;
}

/** The actions an article offers in its current status. */
export function actionsFor(status) {
  const s = String(status || 'draft');
  return {
    publish: s === 'draft' || s === 'scheduled' || s === 'archived',
    schedule: s === 'draft' || s === 'scheduled' || s === 'archived',
    unpublish: s === 'published' || s === 'scheduled',
    archive: s !== 'archived',
    share: s === 'published' || s === 'scheduled',
  };
}

/** What a shared post says: title, summary, link (each network's length limit is applied by the server). */
export function captionPreview(post) {
  const title = String(post?.title ?? '').trim();
  const excerpt = String(post?.excerpt ?? '').trim();
  return [title, excerpt && excerpt !== title ? excerpt : '', String(post?.url ?? '').trim()].filter(Boolean).join('\n\n');
}

// ── the state of an article, said ─────────────────────────────────────────────────────────────────────────────────

/** `site.reason` of a published article of a website hosted elsewhere that nothing puts on it: it is on Orkosi only. */
export const NO_BLOG_PLACE = 'NO_BLOG_PLACE';

export function hasNoPlace(post) {
  return post?.status === 'published' && post.on_site === false && post.site?.reason === NO_BLOG_PLACE;
}

/** The badge of an article: its status, except that one no reader of the website can open is not badged "Published". */
export function statusBadgeOf(post) {
  if (hasNoPlace(post)) return { status: 'warning', label: 'Not on your website' };
  return { status: post?.status || 'draft' };
}

/**
 * The one date that matters for an article's state, in words. `day` and `time` write a date and a moment
 * (the kit's fmt.date / fmt.time).
 */
export function statusLine(post, { day = String, time = String } = {}) {
  if (!post) return 'Not saved yet';
  if (post.status === 'published') return `Published ${day(post.published_at)}${post.on_site === false ? ', not on your site yet' : ''}`;
  if (post.status === 'scheduled') return `Goes live ${time(post.scheduled_at)}`;
  if (post.status === 'archived') return `Archived, last edited ${day(post.updated_at)}`;
  return `Last edited ${day(post.updated_at)}`;
}

/** The save-state chip: honest, "Saved" only when what is on screen is what is stored. */
export const SAVE_STATE_WORDS = Object.freeze({ saving: 'Saving…', unsaved: 'Unsaved changes', saved: 'Saved', new: 'Not saved yet' });

// ── the edits of the writing toolbar ───────────────────────────────────────────────────────────────────────────────

/** Where the line that holds `at` begins and ends. */
const lineBounds = (text, start, end) => {
  const from = text.lastIndexOf('\n', start - 1) + 1;
  const stop = text.indexOf('\n', end);
  return [from, stop === -1 ? text.length : stop];
};

/**
 * One press of the writing toolbar on a text with a selection `[start, end]`: the new text and where the selection
 * lands. `kind`: 'h2' | 'h3' | 'quote' | 'bullets' | 'numbers' prefix every selected line (and take the prefix off
 * when every line already has it); 'bold' | 'italic' wrap the selection (a word is suggested when nothing is
 * selected); 'link' wraps it as `[words](address)`; 'image' puts `![alt](address)` on a line of its own.
 * @param {string} text @param {number} start @param {number} end @param {string} kind
 * @param {{ url?: string, alt?: string }} [extra]
 * @returns {{ text: string, start: number, end: number }}
 */
export function markdownEdit(text, start, end, kind, extra = {}) {
  const s = String(text ?? '');
  const a = Math.max(0, Math.min(start, end));
  const b = Math.min(s.length, Math.max(start, end));
  const prefixes = { h2: '## ', h3: '### ', quote: '> ', bullets: '- ' };
  if (prefixes[kind] || kind === 'numbers') {
    const [from, to] = lineBounds(s, a, b);
    const lines = s.slice(from, to).split('\n');
    const strip = (line) => line.replace(/^(#{1,6}\s+|>\s+|[-*+]\s+|\d+[.)]\s+)/, '');
    const mark = (line, i) => (kind === 'numbers' ? `${i + 1}. ` : prefixes[kind]) + strip(line);
    const already = lines.every((line) => (kind === 'numbers' ? /^\d+[.)]\s/.test(line) : line.startsWith(prefixes[kind])));
    const made = lines.map((line, i) => (already ? strip(line) : mark(line, i))).join('\n');
    return { text: s.slice(0, from) + made + s.slice(to), start: from, end: from + made.length };
  }
  if (kind === 'bold' || kind === 'italic') {
    const wrap = kind === 'bold' ? '**' : '_';
    const chosen = s.slice(a, b) || 'words';
    const made = `${wrap}${chosen}${wrap}`;
    return { text: s.slice(0, a) + made + s.slice(b), start: a + wrap.length, end: a + wrap.length + chosen.length };
  }
  if (kind === 'link') {
    const url = String(extra.url || 'https://');
    const chosen = s.slice(a, b) || 'words';
    const made = `[${chosen}](${url})`;
    // the address is selected when none was given, so the next keystrokes write it
    const from = a + chosen.length + 3;
    return extra.url
      ? { text: s.slice(0, a) + made + s.slice(b), start: a, end: a + made.length }
      : { text: s.slice(0, a) + made + s.slice(b), start: from, end: from + url.length };
  }
  if (kind === 'image') {
    const made = `![${String(extra.alt || '')}](${String(extra.url || '')})`;
    const before = s.slice(0, a);
    const after = s.slice(b);
    const lead = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
    const tail = !after || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
    const made2 = lead + made + tail;
    return { text: before + made2 + after, start: a + made2.length, end: a + made2.length };
  }
  return { text: s, start: a, end: b };
}

/** The tags typed with commas between them, trimmed, distinct, in order. */
export const tagsOf = (text) => [
  ...new Set(
    String(text || '')
      .split(/\r?\n|,/)
      .map((t) => t.trim())
      .filter(Boolean),
  ),
];
