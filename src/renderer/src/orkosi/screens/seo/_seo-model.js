/**
 * _seo-model.js — the pure part of the SEO screens: what the Overview's lead sentence says and which ONE step it
 * asks for, how each figure reads when it is known and when it is not (never a 0 nobody measured), the words of an
 * authority tile, whether the first analysis is still running and how far it is, and the words of an audit (its
 * sections, the result of a check, the queue, a bot wall). Ported from the website's overviewModel.js, firstRun.js,
 * GettingData.jsx (setupPercent) and auditWords.js. No React, no network: test/seo-a-model.test.js loads it as it is.
 */

export const known = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const num = (n) => Number(n).toLocaleString();
const plural = (n, one, many) => (Number(n) === 1 ? one : many);

// ── the Overview ──────────────────────────────────────────────────────────────────────────────────────────────────

/** The health score as a word and a tone (the bands the audit uses). */
export function healthVerdict(score) {
  if (!known(score)) return { tone: 'muted', label: 'Not scored yet' };
  const n = Number(score);
  if (n >= 80) return { tone: 'ok', label: 'Good' };
  if (n >= 50) return { tone: 'warn', label: 'Needs work' };
  return { tone: 'bad', label: 'Poor' };
}

/** How many of the tracked keywords a check has run for. */
const checkedKeywords = (tracking) => Math.max(0, (Number(tracking?.keywords) || 0) - (Number(tracking?.not_checked) || 0));
/** The keywords on the first page of Google (positions 1 to 10). */
const firstPageKeywords = (tracking) => (Number(tracking?.positions?.top_3) || 0) + (Number(tracking?.positions?.top_10) || 0);

/** Where the site stands, in one sentence built from the real numbers. */
export function standingSentence(overview, { firstRun = false } = {}) {
  const { audit, tracking } = overview || {};
  if (!audit) {
    return firstRun
      ? 'The first audit is reading the website now. The score and the keywords show here as soon as it is done.'
      : 'This website has not been audited yet, so it has no health score.';
  }
  const failing = Number(audit.failing) || 0;
  const pages = Number(audit.pages_crawled) || 0;
  // (the pages are named only when the audit counted them: never "on 0 pages")
  const onPages = pages > 0 ? ` on ${num(pages)} ${plural(pages, 'page', 'pages')}` : '';
  const health =
    failing > 0
      ? `The website scores ${audit.score} out of 100, with ${num(failing)} failing ${plural(failing, 'check', 'checks')}${onPages}`
      : `The website scores ${audit.score} out of 100, with no failing checks${onPages}`;
  const total = Number(tracking?.keywords) || 0;
  if (!total) return `${health}, and no keywords are followed yet.`;
  if (!checkedKeywords(tracking))
    return `${health}, and its ${num(total)} followed ${plural(total, 'keyword has', 'keywords have')} not been checked yet.`;
  return `${health}, and it is on the first page of Google for ${num(firstPageKeywords(tracking))} of its ${num(total)} followed ${plural(total, 'keyword', 'keywords')}.`;
}

/**
 * The ONE step the page asks for, by what the site is missing first. `tab` is a tab of the SEO screen.
 * @returns {{ key: string, tab: string, label: string }|null} null while the first analysis is still running
 */
export function primaryAction(overview, { firstRun = false } = {}) {
  const { audit, tracking, search, quick_wins: wins, decay, ai } = overview || {};
  if (!audit) return firstRun ? null : { key: 'audit', tab: 'audit', label: 'Run the first audit' };
  if (Number(audit.failing) > 0) return { key: 'fix', tab: 'plan', label: 'See what to fix first' };
  if (!Number(tracking?.keywords)) return firstRun ? null : { key: 'keywords', tab: 'keywords', label: 'Find keywords to follow' };
  if (!checkedKeywords(tracking)) return { key: 'check', tab: 'keywords', label: 'Check where the website ranks' };
  if (!search?.connected) return { key: 'gsc', tab: 'console', label: 'Connect Search Console' };
  const quick = Number(wins?.total) || 0;
  if (quick > 0) return { key: 'wins', tab: 'opportunities', label: `See ${num(quick)} quick ${plural(quick, 'win', 'wins')}` };
  if (Number(decay?.total) > 0) return { key: 'decay', tab: 'opportunities', label: 'See the pages losing traffic' };
  if (Number(audit.warnings) > 0) return { key: 'plan', tab: 'plan', label: 'Work through the plan' };
  if (!Number(ai?.answers)) return { key: 'ai', tab: 'ai', label: 'Check AI visibility' };
  return { key: 'competitors', tab: 'competitors', label: 'Compare with competitors' };
}

/**
 * Which of the three ways each supporting figure reads: 'data' (known; a real 0 is a figure), 'waiting' (it arrives
 * by itself), 'todo' (it needs one step from the person).
 */
export function figureStates(overview, { firstRun = false } = {}) {
  const { tracking, search, ai, backlinks } = overview || {};
  const total = Number(tracking?.keywords) || 0;
  let visibility = 'data';
  if (!total || !checkedKeywords(tracking)) visibility = firstRun ? 'waiting' : 'todo';
  let clicks = 'data';
  if (!Number(search?.totals?.current?.impressions)) clicks = search?.connected ? 'waiting' : 'todo';
  return {
    visibility,
    clicks,
    ai: Number(ai?.answers) > 0 ? 'data' : 'todo',
    backlinks: backlinks && known(backlinks.backlinks) ? 'data' : 'todo',
  };
}

const BANDS = [
  ['top_3', 'In the top 3'],
  ['top_10', 'Positions 4 to 10'],
  ['top_20', 'Positions 11 to 20'],
  ['beyond', 'Beyond 20'],
  ['not_ranking', 'Not in the top 100'],
];

/** One row per band of positions, with its share of the followed keywords: the bars of "Where the keywords rank". */
export function positionRows(positions, notChecked = 0) {
  const rows = BANDS.filter(([key]) => key !== 'beyond' || known(positions?.[key])).map(([key, label]) => ({
    key,
    label,
    count: Number(positions?.[key]) || 0,
  }));
  if (Number(notChecked) > 0) rows.push({ key: 'not_checked', label: 'Not checked yet', count: Number(notChecked) });
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  return rows.map((r) => ({ ...r, share: total ? Math.round((r.count / total) * 100) : 0 }));
}

/** What to do about a quick win, from where the site stands for it. */
export function quickWinAdvice(win) {
  const p = Number(win?.position);
  if (win?.action === 'move_up' || (p > 3 && p <= 10)) return 'Already on the first page: a stronger page takes it into the top three.';
  if (p > 10 && p <= 20) return 'On the second page: improve the page that ranks for it to reach the first.';
  return 'Close enough to gain clicks with a better page.';
}

/** When something was read: 'ago' within a week, 'date' after that, null when there is no date. */
export function whenKind(value, now = Date.now()) {
  const at = value ? new Date(value).getTime() : NaN;
  if (!Number.isFinite(at)) return null;
  return Math.abs(now - at) < 7 * 86_400_000 ? 'ago' : 'date';
}

// ── the authority tiles ───────────────────────────────────────────────────────────────────────────────────────────

const METRIC_MEANING = Object.freeze({
  orkosi: 'Our own reading of the links that point to this website, from its Backlinks report.',
  moz: 'How likely the website is to rank in search, as Moz predicts it from its links.',
  ahrefs: 'How strong the links pointing to the website are. Each point is harder to earn than the one before.',
  majestic: 'How trusted the websites that link here are, set against how many links there are.',
  semrush: 'One figure for the quality of the website, from its links, its traffic and signs of spam.',
  open_pagerank: 'A PageRank worked out from the open Common Crawl map of links between websites.',
});

export function metricMeaning(tile) {
  if (METRIC_MEANING[tile?.id]) return METRIC_MEANING[tile.id];
  return tile?.metric ? `${tile.metric} as this company measures it.` : 'This score as this company measures it.';
}

const EXTRAS = Object.freeze({
  page_authority: ['Page Authority', (v) => num(v)],
  citation_flow: ['Citation Flow', (v) => num(v)],
  global_rank: ['Rank among all websites', (v) => `#${num(v)}`],
  spam_score: ['Spam Score', (v) => `${num(v)}%`],
  referring_domains: ['Linking websites', (v) => num(v)],
  backlinks: ['Backlinks', (v) => num(v)],
});

/** The first two extra figures of a tile that have a value. */
export function tileExtras(tile, max = 2) {
  const extras = tile?.extras || {};
  const out = [];
  for (const [key, [label, text]] of Object.entries(EXTRAS)) {
    if (known(extras[key])) out.push({ key, label, text: text(Number(extras[key])) });
    if (out.length >= max) break;
  }
  return out;
}

/** The credit a company's licence wants beside its score; null when none, or when the address is not https. */
export function tileCredit(tile) {
  const text = String(tile?.attribution?.text || '').trim();
  const url = String(tile?.attribution?.url || '').trim();
  return text && /^https:\/\/\S+$/.test(url) ? { text, url } : null;
}

/** A score as it is written: a scale of 10 keeps one decimal, the scores out of 100 are whole numbers. */
export function scoreText(tile) {
  if (!known(tile?.score)) return null;
  const n = Number(tile.score);
  return Number(tile.scale) <= 10 ? (Math.round(n * 10) / 10).toFixed(1) : String(Math.round(n));
}

/** The score as a share of its own scale, 0 to 100. */
export function scoreShare(tile) {
  if (!known(tile?.score) || !(Number(tile?.scale) > 0)) return 0;
  return Math.min(100, Math.max(0, (Number(tile.score) / Number(tile.scale)) * 100));
}

export const comingSoon = (tile) => !tile?.own && tile?.status === 'not_connected';

/** What a tile without a score says, in one short sentence. */
export function tileNote(tile) {
  if (tile.own) return tile.message || 'It shows here once the Backlinks report has been read.';
  if (comingSoon(tile)) return `The ${tile.label} score shows here once it is available.`;
  if (tile.status === 'failed') return tile.message || `${tile.label} could not be read.`;
  if (tile.status === 'waiting') return 'Connected. The next read brings the score.';
  return `${tile.label} has no score for this domain yet.`;
}

/** The companies other than Orkosi, and the ones the platform is connected to. */
export function outsideSources(authority) {
  const outside = (authority?.sources || []).filter((t) => !t.own);
  return { outside, connected: outside.filter((t) => t.connected) };
}

/** The foot of the authority panel: what the figures are and when they can be read again. */
export function authorityFootnote(authority, nextDay) {
  const { outside, connected } = outsideSources(authority);
  const refresh = authority?.refresh || {};
  if (!connected.length)
    return `${outside.length === 1 ? 'This score is' : 'These scores are'} coming soon. A score shows here as soon as it is available.`;
  if (refresh.available) return 'Reading the scores is free. A score is kept for a week before it is read again.';
  if (refresh.next_at && nextDay) return `These scores are from this week. They can be read again from ${nextDay}.`;
  return 'These scores are from this week.';
}

// ── the first analysis ────────────────────────────────────────────────────────────────────────────────────────────

const FIRST_RUN_GOING = new Set(['queued', 'auditing', 'keywords', 'plan']);

/** The first analysis of this website is running: its audit, its keywords and its plan are being made. */
export function seoFirstRunGoing(siteOrStatus) {
  const status = typeof siteOrStatus === 'string' ? siteOrStatus : siteOrStatus?.onboarding?.status;
  return FIRST_RUN_GOING.has(status);
}

/** The four steps of the first run, in order, as the server names them (`site.onboarding.steps`). */
export const SETUP_STEPS = Object.freeze([
  { key: 'crawl', label: 'Read the pages', hint: 'Finding your pages' },
  { key: 'analyse', label: 'Check them', hint: 'About 40 checks' },
  { key: 'keywords', label: 'Keywords', hint: 'Picking what to rank for' },
  { key: 'plan', label: 'Plan', hint: 'Writing the action plan' },
]);

/** The words of a step's state, or null when the hint stands. */
export const STEP_WORDS = Object.freeze({ pending: 'Waiting', running: null, done: 'Done', failed: 'Failed', skipped: 'Skipped' });

/** How far the run is, 0 to 100: a finished (or skipped) step counts whole, the running one half. */
export function setupPercent(steps = {}) {
  const done = SETUP_STEPS.reduce((sum, { key }) => {
    const state = steps?.[key];
    return sum + (state === 'done' || state === 'skipped' ? 1 : state === 'running' ? 0.5 : 0);
  }, 0);
  return Math.round((done / SETUP_STEPS.length) * 100);
}

/** What the panel says under the name of the website, by where the run is. */
export function runningNote(status, attempt = 0) {
  if (status !== 'queued') return 'Usually a minute or two. The results fill in below as each step finishes.';
  return attempt > 0
    ? 'Resuming after an interruption. The audit is in the queue and starts by itself: you can leave this page.'
    : 'Waiting for a free crawler. The audit is in the queue and starts by itself: you can leave this page.';
}

/** The words of a refused start: the plan's allowance is in use, the plan ended, or the address is not the site's own. */
export function startRefusal(error) {
  if (!error) return null;
  if (error.code === 'OWN_DOMAIN_REQUIRED') return { title: 'SEO needs a domain of your own', words: error.message, go: 'hosting-domains' };
  if (error.code === 'SEO_SITE_LIMIT' || (error.status === 409 && !error.code)) {
    const limit = Number(error.details?.limit ?? error.limit);
    const covers = !Number.isFinite(limit)
      ? 'The SEO your plan covers is already in use.'
      : limit < 1
        ? 'Your plan does not include SEO.'
        : limit === 1
          ? 'Your plan covers SEO for 1 website, and another of your brands already uses it.'
          : `Your plan covers SEO for ${limit} websites, one per brand, and your other brands already use them.`;
    return { title: 'Plan limit reached', words: `${covers} Upgrade to analyse this website.`, go: 'plan' };
  }
  if (error.status === 402) return { title: 'Not enough credits', words: error.message, go: 'billing' };
  return { title: 'The analysis could not start', words: error.message || 'Orkosi did not answer.', go: null };
}

// ── the audit ─────────────────────────────────────────────────────────────────────────────────────────────────────

const SECTION_LABELS = {
  technical: 'Technical',
  meta: 'Titles and descriptions',
  content: 'Content',
  performance: 'Speed',
  links: 'Links',
  social: 'Social sharing',
  mobile: 'Mobile',
  general: 'General',
};
const STATUS_LABELS = {
  pass: 'Pass',
  warn: 'Warning',
  fail: 'Fail',
  skip: 'Skipped',
  queued: 'Queued',
  pending: 'Pending',
  running: 'Running',
  done: 'Done',
  failed: 'Failed',
};
const PRIORITY_LABELS = { critical: 'Critical', high: 'Fix first', medium: 'Worth fixing', low: 'Minor', info: 'Info' };

const fromKey = (key) => {
  const words = String(key ?? '')
    .replace(/[_-]+/g, ' ')
    .trim();
  return words ? words[0].toUpperCase() + words.slice(1) : '';
};
const worded = (table, key) => table[String(key ?? '').toLowerCase()] || fromKey(key);

export const auditSectionLabel = (key) => worded(SECTION_LABELS, key);
export const auditStatusLabel = (key) => worded(STATUS_LABELS, key);
export const auditPriorityLabel = (key) => worded(PRIORITY_LABELS, key || 'info');
/** The tone of a check's result or a recommendation's priority. */
export const auditTone = (key) =>
  ({ pass: 'ok', warn: 'warn', fail: 'bad', critical: 'bad', high: 'bad', medium: 'warn', low: 'muted' })[
    String(key || '').toLowerCase()
  ] || 'muted';

/** The counts in the head of a section, worst first: only the results the section has. */
export function auditCounts(checks) {
  const n = { fail: 0, warn: 0, pass: 0 };
  for (const check of checks || []) if (check?.status in n) n[check.status] += 1;
  return [
    { status: 'fail', count: n.fail, label: `${n.fail} fail` },
    { status: 'warn', count: n.warn, label: `${n.warn} ${plural(n.warn, 'warning', 'warnings')}` },
    { status: 'pass', count: n.pass, label: `${n.pass} pass` },
  ].filter((one) => one.count > 0);
}

/** The checks of an audit by section, in the order given (else the order met), each with its counts. */
export function groupChecks(checks, order = []) {
  const m = new Map();
  for (const c of checks || []) {
    const k = c.category || 'general';
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(c);
  }
  const keys = [...new Set([...order, ...m.keys()])].filter((k) => m.has(k));
  return keys.map((category) => ({
    category,
    checks: m.get(category),
    counts: auditCounts(m.get(category)),
    weight: m.get(category).reduce((a, c) => a + (Number(c.weight) || 0), 0),
  }));
}

/** Where an audit that is running or waiting stands. Null when there is nothing to say. */
export function auditQueueNote(status, queue) {
  if (status === 'running')
    return queue?.attempts > 1 ? `Reading and checking the pages (attempt ${queue.attempts}).` : 'Reading and checking the pages.';
  if (queue?.ahead > 0)
    return queue.ahead === 1 ? 'In the queue: 1 audit ahead of yours.' : `In the queue: ${queue.ahead} audits ahead of yours.`;
  if (queue?.attempts > 0) return 'Interrupted by a restart. It picks up again shortly.';
  return 'In the queue. It starts within a few seconds.';
}

/** The pages of a finished audit that a bot check answered for and that were left out. '' when every page was read. */
export function auditWalledNote(walled) {
  const pages = Number(walled?.pages) || 0;
  if (!pages) return '';
  return pages === 1
    ? '1 page answered with a bot check and was left out of this audit.'
    : `${pages} pages answered with a bot check and were left out of this audit.`;
}

/** A bot wall that stopped the audit (`summary.blocked`, `onboarding.blocked`): its title, its sentence and the steps. */
export function wallWords(blocked) {
  if (!blocked?.host) return null;
  const refused = blocked.kind === 'refused';
  const agent = blocked.user_agent || 'OrkosiSEOBot';
  const title = refused
    ? `${blocked.host} refused the scan`
    : blocked.name
      ? `${blocked.name} on ${blocked.host} blocked the scan`
      : `The bot protection of ${blocked.host} blocked the scan`;
  const words = refused
    ? `The website answered Orkosi's crawler with HTTP ${blocked.status} instead of its pages, so nothing was audited and nothing was charged.`
    : "Orkosi's crawler was shown a bot check instead of your pages, so nothing was audited and nothing was charged.";
  const steps =
    blocked.kind === 'cloudflare'
      ? [
          'In the Cloudflare dashboard, open your domain, go to Security, then Settings, and filter by Bot traffic.',
          'On the free plan, turn Bot Fight Mode off. Cloudflare cannot skip it for one crawler, so it has to be off whenever Orkosi reads your site.',
          `On a paid plan, keep Super Bot Fight Mode on and add a WAF custom rule with the Skip action for requests whose User-Agent contains ${agent}.`,
          'Run the audit again.',
        ]
      : [
          'Open the bot protection or firewall settings of your website: your CDN, a security plugin or your hosting company.',
          `Allow requests whose User-Agent contains ${agent}.`,
          ...(refused ? ['If the website is behind a password, make it public: a private page cannot be audited.'] : []),
          'Run the audit again.',
        ];
  const guide = blocked.kind === 'cloudflare' ? 'https://developers.cloudflare.com/bots/get-started/bot-fight-mode/' : null;
  return { title, words, steps, guide };
}

/** The result of a page of the audit: fail when one of its checks failed, warn when one warned, else pass. */
export function pageStatus(p) {
  if (p?.ok === false) return 'fail';
  const issues = Array.isArray(p?.issues) ? p.issues : [];
  if (issues.some((i) => i.status === 'fail')) return 'fail';
  if (issues.some((i) => i.status === 'warn')) return 'warn';
  return 'pass';
}

/** The path of an address ("/pricing"), or the text itself when it is not an address. */
export function pathOf(url) {
  try {
    const u = new URL(String(url));
    return `${u.pathname}${u.search}` || '/';
  } catch {
    return String(url || '');
  }
}
