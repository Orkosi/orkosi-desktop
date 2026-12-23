/**
 * api/seo-a.mjs — the stand-in's side of the routes the SEO screen's core tabs (start, Overview, Audit, Plan, Pages,
 * History, Settings) ask beyond seo-ads.mjs: one website while its first analysis runs, one audit with its checks and
 * its place in the queue, the catalogue of checks, the plan's limits, and a website leaving SEO. Shapes read from
 * backend/routes/marketing/seo.js. The sites, audits and schedules live in seo-ads.mjs's state (`saSites`, …).
 */
import { refuse } from './index.mjs';

const HOUR = 3600000;
const ago = (hours) => new Date(Date.now() - hours * HOUR).toISOString();

/** The catalogue of checks as the server's auditor lists them (a few of its ~40). */
const CATEGORIES = ['technical', 'meta', 'content', 'performance', 'links', 'social', 'mobile'];
const CHECKS = [
  ['https', 'technical', 'Served over HTTPS', 5],
  ['canonical_present', 'technical', 'Canonical tag present', 3],
  ['robots_txt', 'technical', 'robots.txt reachable', 2],
  ['sitemap_xml', 'technical', 'sitemap.xml reachable', 2],
  ['title_present', 'meta', 'Title present', 4],
  ['title_length', 'meta', 'Title length 30 to 60 characters', 2],
  ['meta_description_present', 'meta', 'Meta description present', 3],
  ['single_h1', 'content', 'Exactly one H1', 3],
  ['word_count', 'content', 'At least 300 words', 2],
  ['image_alt', 'content', 'Image alt coverage', 2],
  ['response_time', 'performance', 'Server response time', 3],
  ['compression', 'performance', 'Response compression', 1],
  ['broken_internal_links', 'links', 'No broken internal links', 3],
  ['open_graph', 'social', 'Open Graph tags', 1],
  ['viewport', 'mobile', 'Viewport meta tag', 2],
].map(([id, category, title, weight]) => ({ id, category, title, weight }));

/** What the finished audit 31 found: each check with its result, the failing ones with their pages and a fix. */
const RESULTS = {
  https: 'pass',
  canonical_present: 'pass',
  robots_txt: 'pass',
  sitemap_xml: 'warn',
  title_present: 'pass',
  title_length: 'warn',
  meta_description_present: 'fail',
  single_h1: 'pass',
  word_count: 'warn',
  image_alt: 'warn',
  response_time: 'pass',
  compression: 'pass',
  broken_internal_links: 'pass',
  open_graph: 'fail',
  viewport: 'pass',
};
const MESSAGES = {
  sitemap_xml: 'No sitemap.xml was found at the root.',
  title_length: '2 titles are longer than 60 characters.',
  meta_description_present: '3 pages have no meta description.',
  word_count: '1 page has fewer than 300 words.',
  image_alt: '1 picture has no alt text.',
  open_graph: 'No Open Graph tags on 14 pages.',
};
const ISSUES = [
  {
    check_id: 'meta_description_present',
    priority: 'high',
    count: 3,
    affected: ['https://harborcafe.test/menu', 'https://harborcafe.test/about', 'https://harborcafe.test/find-us'],
    fix: 'Add <meta name="description" content="…"> (70 to 160 characters) summarising the page.',
  },
  {
    check_id: 'open_graph',
    priority: 'medium',
    count: 14,
    affected: ['https://harborcafe.test/', 'https://harborcafe.test/menu'],
    fix: 'Add og:title, og:description and og:image so shared links show a title and a picture.',
  },
  { check_id: 'image_alt', priority: 'medium', count: 1, affected: ['https://harborcafe.test/'], fix: 'Say what each picture shows.' },
  {
    check_id: 'title_length',
    priority: 'low',
    count: 2,
    affected: ['https://harborcafe.test/menu'],
    fix: 'Shorten the title to 60 characters.',
  },
];

const checksOf = () =>
  CHECKS.map((c) => ({
    id: c.id,
    category: c.category,
    title: c.title,
    weight: c.weight,
    status: RESULTS[c.id] || 'pass',
    message: MESSAGES[c.id] || null,
  }));

/** The steps of the first analysis move on each time the website is read: the panel is seen going, then done. */
const ADVANCE = { auditing: 'keywords', keywords: 'plan', plan: 'done' };
function advance(site) {
  const run = site.onboarding;
  if (!run || !ADVANCE[run.status]) return;
  const steps = { ...run.steps };
  const running = Object.keys(steps).find((k) => steps[k] === 'running');
  if (running) steps[running] = 'done';
  const nextStatus = ADVANCE[run.status];
  const nextStep = { keywords: 'keywords', plan: 'plan' }[nextStatus];
  if (nextStep) steps[nextStep] = 'running';
  site.onboarding = { ...run, status: nextStatus, steps };
  if (nextStatus === 'done') Object.assign(site, { last_score: 71, last_audit_id: '40', audits_count: 1, tracked_keywords: 4 });
}

export const routes = {
  'GET /marketing/seo/limits': () => ({ tier: 'pro', sites: { limit: 3, used: 1, own: 1 }, pages_per_audit: 100, keywords_per_site: 50 }),
  'GET /marketing/seo/checks': () => ({ items: CHECKS, categories: CATEGORIES }),
  'GET /marketing/seo/sites/:id': ({ params, state }) => {
    const site = state.saSites.find((s) => String(s.id) === String(params.id));
    if (!site) throw refuse(404, 'NOT_FOUND', 'Site not found');
    advance(site);
    const last = state.saAudits.find((a) => a.status === 'done') || null;
    return {
      site,
      keywords: { tracked: site.tracked_keywords || 0, total: site.tracked_keywords || 0 },
      last_audit: last
        ? {
            id: last.id,
            score: last.score,
            category_scores: last.category_scores,
            summary: null,
            pages_crawled: last.pages_crawled,
            finished_at: last.finished_at,
            has_action_plan: true,
          }
        : null,
      crawled_urls: site.settings?.crawled_urls_count || 0,
      onboarding: site.onboarding,
      limits: { tier: 'pro', sites: { limit: 3, used: 1, own: 1 }, pages_per_audit: 100, keywords_per_site: 50 },
    };
  },
  'DELETE /marketing/seo/sites/:id': ({ params, state }) => {
    const n = state.saSites.length;
    state.saSites = state.saSites.filter((s) => String(s.id) !== String(params.id));
    if (state.saSites.length === n) throw refuse(404, 'NOT_FOUND', 'Site not found');
    return { deleted: true, id: params.id };
  },
  'GET /marketing/seo/audits/:auditId': ({ params, state }) => {
    const row = state.saAudits.find((a) => String(a.id) === String(params.auditId));
    if (!row) throw refuse(404, 'NOT_FOUND', 'Audit not found');
    const done = row.status === 'done';
    const audit = {
      ...row,
      site_id: '7',
      url: 'https://harborcafe.test',
      attempts: row.status === 'queued' ? 0 : 1,
      checks: done && row.id === '31' ? checksOf() : [],
      issues: done && row.id === '31' ? ISSUES : [],
      summary: done
        ? {
            pages_crawled: row.pages_crawled,
            pages_ok: 9,
            pages_with_issues: 5,
            issues_high: 1,
            indexable_pages: 13,
            walled: row.id === '31' ? { pages: 1 } : null,
            blocked: null,
          }
        : null,
      started_at: done ? ago(51) : null,
    };
    const queue = row.status === 'queued' ? { ahead: 2, attempts: 0 } : row.status === 'running' ? { ahead: 0, attempts: 1 } : null;
    return { audit, queue, checks_catalog: CHECKS };
  },
};
