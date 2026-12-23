/**
 * _seo-files-model.js — the words of the Sitemap and site files tab: what the readiness score says, what each AI
 * reader may do today, and the choices the switches start from. Pure: no React, no API. Ported from the website's
 * seo/insights/insightsModel.js so both say the same. Tested in test/seo-b-files-ai.test.js.
 */

/** The readiness score of the site files as words and a tone of the kit (`ok`, `warn`, `bad`, `muted`). */
export function readinessVerdict(score) {
  const n = Number(score);
  if (score === null || score === undefined || !Number.isFinite(n)) return { label: 'Not checked', tone: 'muted' };
  if (n >= 80) return { label: 'Ready for AI assistants', tone: 'ok' };
  if (n >= 50) return { label: 'Partly ready', tone: 'warn' };
  return { label: 'Not ready', tone: 'bad' };
}

/** What robots.txt lets one AI reader do today, as the website says it. */
export const TODAY_WORDS = Object.freeze({ allowed: 'Allowed', blocked: 'Kept out', partial: 'Allowed in part' });
export const todayWords = (status) => TODAY_WORDS[status] || 'Allowed';

/** `{ GPTBot: 'allow' | 'block' }` from what the live robots.txt says today (allowed in part counts as allowed). */
export function crawlerChoices(crawlers) {
  const out = {};
  for (const c of Array.isArray(crawlers) ? crawlers : []) {
    if (c?.agent) out[c.agent] = c.status === 'blocked' ? 'block' : 'allow';
  }
  return out;
}

/**
 * The readers the switches list: the ones a person may let in or keep out (`ai_crawlers`, with what each is for),
 * each with its status of today from `crawlers`. An older server without `ai_crawlers` lists what it checked.
 */
export function readers(data) {
  const today = Object.fromEntries((data?.crawlers || []).map((c) => [c.agent, c.status]));
  const list = Array.isArray(data?.ai_crawlers) && data.ai_crawlers.length ? data.ai_crawlers : data?.crawlers || [];
  return list.map((c) => ({ ...c, status: today[c.agent] || c.status || 'allowed' }));
}

export const FILES = Object.freeze([
  { id: 'robots_txt', label: 'robots.txt' },
  { id: 'llms_txt', label: 'llms.txt' },
  { id: 'humans_txt', label: 'humans.txt' },
]);
