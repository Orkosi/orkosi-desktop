/**
 * api/seo-b.mjs — the stand-in's side of the research tabs of Organic SEO that seo-ads.mjs does not answer: the
 * shapes of backend/routes/marketing/seo.js, seo-insights.js and seo-runs.js, cut to the Harbor Cafe world.
 *
 *   POST /sites/:id/keywords/metrics   → { data: { keywords, updated, charged_requests } }   'Update search data'
 *   POST /sites/:id/keywords/research  → { items, seed, country, language, provider, model, cost_cents, waived }
 *
 * `state.saRun` is the position check seo-ads.mjs answers at GET …/keywords/refresh (null: none ran); a test sets it
 * to see the check running or ended: `{ id, status, active, total, done, charged_cents, since, finished_at, message, result }`.
 * `state.saAiRun` is the AI visibility run under way (seo-ai-visibility.js GET /ai/sites/:id/run): null, or
 * `{ status, total, done, started_at }`; POST …/run in seo-ads.mjs starts it, a test moves it on or ends it.
 *
 *   GET  /ai/sites/:id/run             → { data: { running } }
 *   GET  /explorer/backlinks/history?months= → { data: { points, totals, fetched_at } } (a kept report)
 *   GET  /explorer/backlinks/export?kind&format&min_spam_score → a file
 *   GET  /explorer/options?site_id=    → { data: { configured, countries, cache_hours, max_competitors, site } }
 *   GET  /explorer/organic/overview    → { data: { traffic, keywords, positions, movement, …, fetched_at } } (a kept report)
 *   POST /sites/:id/gsc/sync           → { source, checked, updated, skipped, rows, charged_cents, gsc, top_queries }
 *   GET  /sites/:id/performance/articles → { data: { linked, total, items } }
 *
 * A test connects Search Console by setting `state.saSites[0].gsc_connected = true` and `.gsc = { connected: true,
 * property, email, last_sync_at }` (what GET /sites answers through publicConnection), then reads the website again.
 */

import { file, refuse } from './index.mjs';

const S = '/marketing/seo/sites/:id';

export const seed = () => ({ saRun: null, saAiRun: null });

export const routes = {
  'GET /marketing/seo/explorer/backlinks/history': ({ query, state }) => {
    if (query.fetch || query.refresh) state.saReports.history = new Date().toISOString();
    const at = state.saReports.history;
    if (!at) return { data: { missing: true } };
    const months = Number(query.months) || 6;
    const points = Array.from({ length: months }, (_v, i) => {
      const d = new Date();
      d.setMonth(d.getMonth() - (months - 1 - i), 1);
      return { date: d.toISOString().slice(0, 10), new_backlinks: 2 + ((i * 3) % 7), lost_backlinks: (i * 2) % 4 };
    });
    const totals = points.reduce((t, p) => ({ new: t.new + p.new_backlinks, lost: t.lost + p.lost_backlinks }), { new: 0, lost: 0 });
    return { data: { points, totals, months, fetched_at: at, cached: true, stale: false } };
  },
  'GET /marketing/seo/explorer/backlinks/export': ({ query }) => {
    const day = new Date().toISOString().slice(0, 10);
    if (query.format === 'disavow') {
      const floor = Number(query.min_spam_score) || 60;
      const rows = Array.from({ length: 30 }, (_v, i) => ({ domain: i ? `site-${i}.test` : 'morning.test', spam: (i * 7) % 90 })).filter(
        (r) => r.spam >= floor,
      );
      const text = `# Disavow file for harborcafe.test, spam score ${floor} or more\n${rows.map((r) => `domain:${r.domain}`).join('\n')}\n`;
      return file('text/plain; charset=utf-8', `disavow-harborcafe.test-${day}.txt`, text);
    }
    const links = query.kind === 'links';
    const text = links
      ? 'source_url,anchor,dofollow,first_seen\nhttps://morning.test/91,Harbor Cafe,true,2026-10-01\n'
      : 'domain,authority,spam_score,backlinks,first_seen\nmorning.test,44,1,3,2026-10-01\n';
    return file('text/csv; charset=utf-8', `${links ? 'backlinks' : 'referring-domains'}-harborcafe.test-${day}.csv`, text);
  },
  'GET /marketing/seo/explorer/options': ({ query, state }) => {
    const site = state.saSites.find((x) => x.id === query.site_id) || state.saSites[0];
    return {
      data: {
        configured: true,
        countries: ['us', 'gb', 'pt', 'es', 'fr', 'de'],
        cache_hours: 168,
        max_competitors: 3,
        site: { id: site.id, domain: site.url.replace(/^https?:\/\//, ''), country: 'pt', language: 'en' },
      },
    };
  },
  'GET /marketing/seo/explorer/organic/overview': ({ query, state }) => {
    if (query.fetch || query.refresh) state.saReports.overview = new Date().toISOString();
    const at = state.saReports.overview;
    if (!at) return { data: { missing: true } };
    return {
      data: {
        target: 'harborcafe.test',
        traffic: 420,
        keywords: 23,
        positions: { top_3: 2, top_10: 5, top_20: 6, top_100: 10 },
        movement: { new: 3, up: 4, down: 2, lost: 1 },
        country: query.country || 'pt',
        language: 'en',
        fetched_at: at,
        cached: true,
        stale: false,
      },
    };
  },
  [`POST ${S}/gsc/sync`]: ({ state }) => {
    const site = state.saSites[0];
    if (!site.gsc?.connected) throw refuse(409, 'GSC_NOT_CONNECTED', 'Search Console is not connected for this site');
    site.gsc.last_sync_at = new Date().toISOString();
    for (const k of state.saKeywords) if (k.is_tracking !== false && k.search_volume) k.current_position = k.current_position ?? 9;
    return {
      source: 'gsc',
      checked: 3,
      updated: 2,
      skipped: 1,
      rows: 40,
      charged_cents: 0,
      gsc: { ...site.gsc },
      top_queries: [
        { query: 'harbor cafe', clicks: 72, impressions: 610, ctr: 0.118, position: 1.4 },
        { query: 'brunch by the harbor', clicks: 11, impressions: 320, ctr: 0.034, position: 6.2 },
        { query: 'cafe with a terrace', clicks: 4, impressions: 150, ctr: 0.027, position: 12.8 },
      ],
    };
  },
  [`GET ${S}/performance/articles`]: () => ({
    data: {
      linked: true,
      total: 1,
      limit: 20,
      offset: 0,
      items: [
        {
          id: '301',
          title: 'Ten breakfasts by the water',
          slug: 'ten-breakfasts',
          published_at: new Date(Date.now() - 20 * 86400000).toISOString(),
          primary_keyword: 'harbor breakfast',
          clicks: 14,
          impressions: 420,
          ctr: 0.033,
          position: 7.8,
          previous_clicks: null,
        },
      ],
    },
  }),
  'GET /marketing/seo/ai/sites/:id/run': ({ state }) => ({ data: { running: state.saAiRun || null } }),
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
