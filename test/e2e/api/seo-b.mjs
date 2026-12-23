/**
 * api/seo-b.mjs — the stand-in's side of the research tabs of Organic SEO that seo-ads.mjs does not answer: the
 * shapes of backend/routes/marketing/seo.js, seo-insights.js and seo-runs.js, cut to the Harbor Cafe world.
 *
 *   POST /sites/:id/keywords/metrics   → { data: { keywords, updated, charged_requests } }   'Update search data'
 *   POST /sites/:id/keywords/research  → { items, seed, country, language, provider, model, cost_cents, waived }
 *
 * `state.saRun` is the position check seo-ads.mjs answers at GET …/keywords/refresh (null: none ran); a test sets it
 * to see the check running or ended: `{ id, status, active, total, done, charged_cents, since, finished_at, message, result }`.
 */

const S = '/marketing/seo/sites/:id';

export const seed = () => ({ saRun: null });

export const routes = {
  [`POST ${S}/keywords/metrics`]: ({ state }) => {
    const tracked = state.saKeywords.filter((k) => k.is_tracking !== false);
    for (const k of tracked) {
      k.search_volume = k.search_volume ?? 140;
      k.difficulty = k.difficulty ?? 22;
      k.metrics_checked_at = new Date().toISOString();
    }
    return { data: { keywords: tracked.length, updated: tracked.length, charged_requests: 1 } };
  },
  [`POST ${S}/keywords/research`]: ({ body }) => ({
    items: [
      { keyword: `${body.seed} menu`, intent: 'commercial', difficulty: 25, search_volume: null, source: 'llm', reason: null },
      {
        keyword: `best ${body.seed}`,
        intent: 'informational',
        difficulty: 14,
        search_volume: 880,
        source: 'dataforseo',
        metrics_checked_at: new Date().toISOString(),
      },
      { keyword: 'brunch by the harbor', intent: 'local', difficulty: 18, search_volume: 320, source: 'dataforseo' },
    ],
    seed: body.seed,
    country: (body.country || 'PT').toLowerCase(),
    language: 'en',
    provider: 'stand-in',
    model: 'stand-in',
    cost_cents: 400,
    waived: false,
  }),
};
