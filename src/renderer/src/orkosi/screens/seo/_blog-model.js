/**
 * _blog-model.js — the plain rules of "Draft it for me" (the Blog), without React or the network: what the form
 * starts with, what stops it, what it sends, how a run is shown. The website's generate/generate-model.js
 * (frontend/src/pages/Marketing/blog), ported; the prices arrive in cents and are said through the `say` the
 * caller hands in (./_blog-credits.js turns cents into the workspace's credits). Tested in test/blog-model.test.js.
 */

/** The four sources, in the order of the strip. */
export const SOURCES = Object.freeze([
  { id: 'keyword', label: 'A keyword' },
  { id: 'prompt', label: 'An AI question' },
  { id: 'competitor', label: 'A competitor' },
  { id: 'custom', label: 'Your own words' },
]);
const SOURCE_IDS = SOURCES.map((s) => s.id);

/** What a row of the list says in place of where the request came from. */
export const SOURCE_WORDS = Object.freeze({
  keyword: 'From a keyword',
  prompt: 'From an AI question',
  competitor: 'About a competitor',
  custom: 'From your own words',
});

/** What the lists say when they are empty, and where to fill them. */
export const NONE_WORDS = Object.freeze({
  keyword: 'No keyword is followed yet. Add some on the SEO page.',
  prompt: 'No question is asked to the AI assistants yet. Add some on the SEO page, under AI visibility.',
  competitor: 'No competitor yet. Add some on the SEO page.',
});

const MIN_TOPIC = 3;
const PROMPT_LABEL_MAX = 80;

/** The phases of a run, in order, as the server names them. */
export const PHASES = Object.freeze({
  structure: 'Structure',
  content: 'Content',
  images: 'Pictures',
  validation: 'Checking',
  backlinks: 'Links',
  finalizing: 'Finishing',
  completed: 'Done',
});
/** What a run says before the server has said anything. */
export const WAITING_WORDS = 'This takes a few minutes. You can keep this open or let it run in the background.';

const positive = (v) => Number.isFinite(Number(v)) && Number(v) > 0;
const idOf = (v) => (v === null || v === undefined || v === '' ? '' : String(v));
const firstId = (list) => idOf(list?.[0]?.id);
const has = (list, id) => (list || []).some((row) => idOf(row.id) === idOf(id));

/** A website as it is said: no protocol, no www, no trailing slash. */
export function cleanDomain(domain) {
  return String(domain || '')
    .trim()
    .replace(/^https?:\/\/(www\.)?/i, '')
    .replace(/\/+$/, '');
}

/** "linen care (900 searches a month)"; the figure is left out while it is not known. */
export function keywordLabel(k) {
  return positive(k?.search_volume)
    ? `${k.keyword} (${Number(k.search_volume).toLocaleString()} searches a month)`
    : String(k?.keyword || '');
}

export function promptLabel(p) {
  const text = String(p?.prompt || '');
  return text.length > PROMPT_LABEL_MAX ? `${text.slice(0, PROMPT_LABEL_MAX)}…` : text;
}

export function competitorLabel(c) {
  const domain = cleanDomain(c?.domain);
  const name = c?.name || c?.brand_name;
  return name && name !== domain ? (domain ? `${name} (${domain})` : name) : domain;
}

/**
 * How open a keyword is, from its difficulty (0 to 100): the easier it is to rank for, the higher the opportunity.
 * @returns {{ label: 'High'|'Medium'|'Low', tone: 'ok'|'warn'|'muted' } | null} null while unknown
 */
export function opportunityOf(difficulty) {
  if (difficulty === null || difficulty === undefined || !Number.isFinite(Number(difficulty))) return null;
  const d = Number(difficulty);
  if (d <= 30) return { label: 'High', tone: 'ok' };
  if (d <= 60) return { label: 'Medium', tone: 'warn' };
  return { label: 'Low', tone: 'muted' };
}

/** What the assistants said the last day a question was asked, in one sentence. */
export function answersSentence(p) {
  const answers = Number(p?.answers) || 0;
  if (!answers) return 'Not asked yet';
  const named = Number(p?.named) || 0;
  if (!named) return `Not named in any of ${answers} ${answers === 1 ? 'answer' : 'answers'}`;
  return `Named in ${named} of ${answers} ${answers === 1 ? 'answer' : 'answers'}`;
}

/**
 * What the form starts with: the first keyword, question and competitor already chosen and the blog's own tone.
 * `preset` is what a "Write an article" link asked for (`{ source, id }`): that source is open on that row when the
 * row is one of the product's.
 */
export function startForm(options, { tone = '', preset = null } = {}) {
  const lists = { keyword: options?.keywords || [], prompt: options?.prompts || [], competitor: options?.competitors || [] };
  const form = {
    source: 'keyword',
    keywordId: firstId(lists.keyword),
    promptId: firstId(lists.prompt),
    competitorId: firstId(lists.competitor),
    competitorType: options?.competitor_article_types?.[0]?.id || 'review',
    competitorInfo: '',
    articleType: options?.article_types?.[0]?.id || 'comprehensive-guide',
    topic: '',
    keyword: '',
    tone,
  };
  // with nothing followed yet the window opens where an article can be asked for at once
  if (!lists.keyword.length) form.source = 'custom';
  if (preset && SOURCE_IDS.includes(preset.source)) {
    form.source = preset.source;
    const key = { keyword: 'keywordId', prompt: 'promptId', competitor: 'competitorId' }[preset.source];
    if (key && has(lists[preset.source], preset.id)) form[key] = idOf(preset.id);
  }
  return form;
}

/** The row of the open source, or null. */
export function chosenRow(form, options) {
  if (form.source === 'keyword') return (options?.keywords || []).find((k) => idOf(k.id) === form.keywordId) || null;
  if (form.source === 'prompt') return (options?.prompts || []).find((p) => idOf(p.id) === form.promptId) || null;
  if (form.source === 'competitor') return (options?.competitors || []).find((c) => idOf(c.id) === form.competitorId) || null;
  return null;
}

/** What stops the request, in words, or null when it can be sent. */
export function problemOf(form, options, limits = {}) {
  if (form.source === 'keyword' && !chosenRow(form, options)) return 'Choose a keyword.';
  if (form.source === 'prompt' && !chosenRow(form, options)) return 'Choose a question.';
  if (form.source === 'competitor') {
    if (!chosenRow(form, options)) return 'Choose a competitor.';
    const max = Number(options?.competitor_info_max) || 0;
    if (max && form.competitorInfo.trim().length > max) return 'The details are too long.';
  }
  if (form.source === 'custom') {
    const topic = form.topic.trim();
    if (topic.length < MIN_TOPIC) return 'Say what the article is about.';
    if (limits.topic && topic.length > limits.topic) return 'The description is too long.';
    if (limits.primary_keyword && form.keyword.trim().length > limits.primary_keyword) return 'The keyword is too long.';
  }
  return null;
}

/**
 * What the request sends. Only the fields of the open source go: a keyword chosen on another tab is not part of an
 * article written from a competitor. The blog's own tone is not sent: the server writes with the Settings.
 */
export function payloadOf(form, { productSlug, blogTone = '', key }) {
  const body = {
    product_slug: productSlug,
    source: form.source,
    tone: form.tone && form.tone !== blogTone ? form.tone : null,
    idempotency_key: key,
  };
  if (form.source === 'competitor') {
    body.competitor_id = Number(form.competitorId);
    body.competitor_article_type = form.competitorType;
    body.competitor_info = form.competitorInfo.trim() || null;
    return body;
  }
  body.article_type = form.articleType;
  if (form.source === 'keyword') body.keyword_id = Number(form.keywordId);
  else if (form.source === 'prompt') body.prompt_id = Number(form.promptId);
  else {
    body.topic = form.topic.trim();
    body.keyword = form.keyword.trim() || null;
  }
  return body;
}

/** What makes two requests the same ask: the same one keeps its retry key, a changed one gets a new key. */
export function askOf(form, productSlug) {
  const asked = payloadOf(form, { productSlug, key: '' });
  delete asked.idempotency_key;
  return JSON.stringify(asked);
}

/** "a", "a and b", "a, b and c". */
export function andList(parts) {
  const list = (parts || []).filter(Boolean);
  if (list.length < 2) return list[0] || '';
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

/**
 * "5 sections, 2 pictures in the article and a cover picture". A blog with pictures switched off is told so here:
 * the article comes without a cover, and the owner reads why before the click, not after it.
 */
export function articleShape(article) {
  if (!article || !positive(article.sections)) return '';
  const pictures = Number(article.pictures) || 0;
  return andList([
    `${article.sections} sections`,
    pictures ? `${pictures} ${pictures === 1 ? 'picture' : 'pictures'} in the article` : '',
    article.cover ? 'a cover picture' : '',
    !pictures && !article.cover ? 'no pictures (Pictures is switched off under How they are written)' : '',
  ]);
}

/** What the pictures of one article cost together (the cover and the ones in the article), in cents. */
export function picturesCents(options) {
  const { article, prices } = options || {};
  const cover = article?.cover ? Number(prices?.cover_cents) || 0 : 0;
  return cover + (Number(article?.pictures) || 0) * (Number(prices?.picture_cents) || 0);
}

/**
 * What one article is expected to cost in all, in cents, and whether the figure is exact: the one all-in price
 * when the server has one, else the draft, its pictures and the writing's estimate added up. Null when the server
 * sent no price: nothing is guessed in its place.
 * @returns {{ cents: number, exact: boolean, writingKnown: boolean } | null}
 */
export function articleEstimate(options) {
  const prices = options?.prices;
  if (positive(prices?.article_cents)) return { cents: Number(prices.article_cents), exact: true, writingKnown: true };
  if (!positive(prices?.draft_cents)) return null;
  const fixed = Number(prices.draft_cents) + picturesCents(options);
  const writing = positive(prices?.writing_cents) ? Number(prices.writing_cents) : 0;
  return { cents: fixed + writing, exact: false, writingKnown: writing > 0 };
}

/**
 * The sentence of the window: what is charged, and when. With an all-in price it is that one figure; else each
 * part is named, and the writing with its figure when the server has one. `say(cents)` writes an amount.
 * @returns {string|null} null when the server sent no price
 */
export function priceSentence(options, say) {
  const prices = options?.prices;
  if (positive(prices?.article_cents)) return `${say(prices.article_cents)} per article, all in. It is given back if no article comes out.`;
  if (!positive(prices?.draft_cents)) return null;
  const parts = [`${say(prices.draft_cents)} for the article`];
  const { article } = options;
  if (article?.cover && positive(prices?.cover_cents)) parts.push(`${say(prices.cover_cents)} for its cover`);
  const pictures = Number(article?.pictures) || 0;
  if (pictures && positive(prices?.picture_cents)) parts.push(`${say(prices.picture_cents)} for each picture in it`);
  const writing = positive(prices?.writing_cents) ? `, about ${say(prices.writing_cents)}` : '';
  return `Costs ${andList(parts)}, plus what the writing itself uses on the model your workspace chose${writing}. All of it is given back if no article comes out.`;
}

/**
 * How a run is shown.
 * @param {object|null} job a run as the API returns it
 * @returns {{ state: 'waiting'|'running'|'done'|'failed', percent: number, phase: string, words: string }}
 */
export function runView(job) {
  if (!job) return { state: 'waiting', percent: 0, phase: '', words: WAITING_WORDS };
  const percent = Math.max(0, Math.min(100, Math.round(Number(job.progress) || 0)));
  if (job.status === 'done') return { state: 'done', percent: 100, phase: PHASES.completed, words: 'Your article is ready to read.' };
  if (job.status === 'failed')
    return { state: 'failed', percent, phase: '', words: job.error || 'The article was not written. You were not charged: try again.' };
  return {
    state: job.status === 'queued' ? 'waiting' : 'running',
    percent,
    phase: PHASES[job.phase] || '',
    words: job.phase_description || (job.status === 'queued' ? 'Waiting for its turn.' : WAITING_WORDS),
  };
}

/** Whether a run is still going (queued or being written). */
export const isActive = (job) => job?.status === 'queued' || job?.status === 'running';

/**
 * What a finished run says about its pictures when some were asked for and not made: the server's own sentence
 * for the cover, or the plain count for the ones in the article. '' when everything asked for was made.
 */
export function pictureNotice(job) {
  if (job?.status !== 'done') return '';
  if (job.cover?.asked && !job.cover.made)
    return job.cover.message || 'The article was written without its cover picture. You can add a cover in the article.';
  const asked = Number(job.pictures?.asked) || 0;
  const made = Number(job.pictures?.made) || 0;
  if (asked > made)
    return job.cost?.all_in
      ? `${made} of the ${asked} pictures in the article were made.`
      : `${made} of the ${asked} pictures in the article were made. You were charged only for those.`;
  return '';
}

/** A retry key of the shape the API accepts. */
export function retryKey() {
  const id = globalThis.crypto?.randomUUID?.();
  if (id) return `draft-${id}`;
  return `draft-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** What the row of an article Orkosi started by itself reads in place of where the owner's request came from. */
export const FREE_FROM_ORKOSI = 'Free first article, started by Orkosi';

/** An article Orkosi started by itself and pays for (the run's `free_from_orkosi`). */
export const isFreeFromOrkosi = (job) => job?.free_from_orkosi === true;

/**
 * The sentence above the runs: how many articles are being written, and whose they are. An article Orkosi started
 * by itself is never counted as one the owner asked for.
 * @param {object[]} jobs the runs on the page @returns {string} '' when nothing is being written
 */
export function writingLine(jobs) {
  const active = (jobs || []).filter(isActive);
  const free = active.filter(isFreeFromOrkosi).length;
  const asked = active.length - free;
  const count = (n, one, many) => (n === 1 ? one : `${n} ${many}`);
  if (!active.length) return '';
  if (!free) return count(asked, 'One article is being written', 'articles are being written');
  const gift = count(free, 'a free first article', 'free articles');
  if (!asked) return `Orkosi is writing ${gift} for you`;
  return `${count(asked, 'One article you asked for is', 'articles you asked for are')} being written, and Orkosi is writing ${gift} for you`;
}

// ── asking for the article, also when the answer was lost on the way ──────────────────────────────────────────────

const PAUSE_MS = 1500;
const TRIES = 5;

/**
 * Whether a failed request was cut on the way (no answer at all, or a gateway's 502/503/504 page without the
 * API's own code) rather than refused by the API.
 * @param {{ status?: number, code?: string }} err as api.js rejects
 */
export function cutOnTheWay(err) {
  if (!err?.status) return true;
  return [502, 503, 504].includes(Number(err.status)) && !err.code;
}

/**
 * The article is written in the background, so the request answers at once with the run. When the answer does not
 * arrive the server may still have queued and charged the article: the run of the retry key is then asked for
 * (GET /api/marketing/blog/generate/:key) a few times before the request is said not to have arrived. Asking again
 * with the same key never queues, or charges for, a second article.
 * @param {{ post: () => Promise<{ job: object }>, lookup: () => Promise<{ job?: object|null }>, tries?: number,
 *   pauseMs?: number, sleep?: (ms: number) => Promise<void> }} a
 * @returns {Promise<object>} the run
 */
export async function startRun({ post, lookup, tries = TRIES, pauseMs = PAUSE_MS, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  try {
    const answer = await post();
    return answer.job;
  } catch (err) {
    if (!cutOnTheWay(err)) throw err;
    for (let i = 0; i < tries; i += 1) {
      try {
        const found = await lookup();
        if (found?.job) return found.job;
      } catch {
        /* the lookup was cut too: ask again */
      }
      if (i < tries - 1) await sleep(pauseMs);
    }
    throw Object.assign(new Error('The request did not arrive, so no article is being written. Try again.'), {
      status: 504,
      code: 'RUN_NOT_QUEUED',
    });
  }
}
