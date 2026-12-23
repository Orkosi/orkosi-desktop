/**
 * r2-prod-health-model.js — what the Product health dashboard decides without React: the one count of a report, the
 * score of each section, the bars of the last runs, the words of the last run, the wait before a check may run again,
 * and the view of the speed and search signals. The website's own (pages/CustomerAppHub/views/launchReadiness.js),
 * read from GET /api/apps/:app/launch-readiness. No JSX: test/r2-prod-health-model.test.js loads it with plain node.
 */

/** The sections in order (backend/lib/launch-readiness/health-rules.js SECTIONS); an unknown one lands in "other". */
export const SECTIONS = Object.freeze([
  ['launch', 'Launch readiness', 'rocket'],
  ['speed', 'Speed', 'gauge'],
  ['accessibility', 'Accessibility', 'eye'],
  ['seo', 'Search and sharing', 'search'],
  ['security', 'Security', 'shield-check'],
  ['code', 'Code and repository standards', 'code'],
  ['legal', 'Legal and trust', 'scale'],
  ['conversion', 'Conversion basics', 'zap'],
  ['design', 'Design', 'sparkles'],
  ['forms', 'Forms', 'clipboard-check'],
  ['analytics', 'Analytics', 'chart-column'],
  ['other', 'Other', 'circle-dashed'],
]);
const KNOWN = new Set(SECTIONS.map(([id]) => id));
export const sectionOf = (rule) => (KNOWN.has(rule?.section) ? rule.section : 'other');

/** The floor of checks promised before the first run (the registry holds 100+). */
export const RULE_TOTAL = 100;

/** A row the platform looks after: no task on the customer, never the customer's count. */
export const isPlatformOwned = (rule) => rule?.owner === 'platform';
/** A row with something to do: red or worth a look. */
export const isOpen = (rule) => rule?.status === 'fail' || rule?.status === 'warn';

/**
 * The ONE count of a report. Every check is in exactly one group, so the groups add up to `total`:
 * ready · failed and warn (the customer's, each with a fix task) · ours (open rows the platform owns) · unavailable
 * (the checker could not run) · notChecked (no verdict on this run). `checked` = ready + failed + warn, and `percent`
 * is ready out of checked. Without rules, the stored counts; `total` is then at least the registry's floor.
 * @param {{rules?: object[], pass_count?: number, fail_count?: number, warn_count?: number, unavailable_count?: number}|null|undefined} report
 */
export function readyCount(report) {
  const rules = Array.isArray(report?.rules) ? report.rules : null;
  const of = (ready, failed, warn, unavailable, total, ours = 0) => {
    const checked = ready + failed + warn;
    return {
      ready,
      total,
      failed,
      warn,
      ours,
      unavailable,
      notChecked: Math.max(0, total - checked - ours - unavailable),
      checked,
      percent: checked ? Math.max(0, Math.min(100, Math.round((100 * ready) / checked))) : null,
    };
  };
  if (rules && rules.length) {
    const n = (status) => rules.filter((r) => r?.status === status && !(isOpen(r) && isPlatformOwned(r))).length;
    const ours = rules.filter((r) => isOpen(r) && isPlatformOwned(r)).length;
    return of(n('pass'), n('fail'), n('warn'), n('unavailable'), rules.length, ours);
  }
  const num = (v) => Number(v) || 0;
  const [ready, failed, warn, unavailable] = [
    num(report?.pass_count),
    num(report?.fail_count),
    num(report?.warn_count),
    num(report?.unavailable_count),
  ];
  return of(ready, failed, warn, unavailable, Math.max(RULE_TOTAL, ready + failed + warn + unavailable));
}

/**
 * The score of each section that has a rule: its ready count out of what the run judged there, and what is open.
 * `percent` is null when the run judged nothing of the section (nothing was measured, which is not 0).
 * @returns {Array<{id: string, label: string, icon: string, ready: number, checked: number, open: number, ours: number, percent: number|null, tone: 'ok'|'warn'|'bad'|'muted'}>}
 */
export function sectionScores(rules) {
  const list = Array.isArray(rules) ? rules : [];
  return SECTIONS.map(([id, label, icon]) => {
    const own = list.filter((r) => sectionOf(r) === id);
    if (!own.length) return null;
    const mine = own.filter((r) => !(isOpen(r) && isPlatformOwned(r)));
    const ready = mine.filter((r) => r.status === 'pass').length;
    const fail = mine.filter((r) => r.status === 'fail').length;
    const warn = mine.filter((r) => r.status === 'warn').length;
    const checked = ready + fail + warn;
    const percent = checked ? Math.round((100 * ready) / checked) : null;
    const tone = percent === null ? 'muted' : fail > 0 ? 'bad' : warn > 0 ? 'warn' : 'ok';
    return { id, label, icon, ready, checked, open: fail + warn, ours: own.length - mine.length, percent, tone };
  }).filter(Boolean);
}

/** The verdict of a percent, said the way the rest of the app says a score. */
export function healthVerdict(percent) {
  if (percent === null || percent === undefined || !Number.isFinite(Number(percent))) return { label: 'Not scored yet', tone: 'muted' };
  const n = Number(percent);
  if (n >= 90) return { label: 'Healthy', tone: 'ok' };
  if (n >= 60) return { label: 'Needs work', tone: 'warn' };
  return { label: 'In poor shape', tone: 'bad' };
}

/** The server says the site is not online yet: the stored run is the short check of setup, and no percent is shown. */
export const siteNotOnline = (report) => Boolean(report) && report.site_online === false;
/** The server says the product is paused: no check runs, the stored run is of a site that no longer answers. */
export const sitePaused = (report) =>
  report && report.paused ? { since: report.paused.since || null, words: report.paused.words || '' } : null;

/**
 * What the dial says in place of a number when there is none to say, or null when the percent stands.
 * @returns {{ title: string, text: string }|null}
 */
export function dialWords(report, counts) {
  if (sitePaused(report))
    return { title: 'Paused', text: 'Your site is paused, so its health is not checked. The checks run again when your site is back.' };
  if (siteNotOnline(report))
    return {
      title: 'Not online yet',
      text: 'Product health is measured on your live site. It gets its first score once the site is online.',
    };
  if (!counts || counts.percent === null)
    return { title: 'Not scored yet', text: 'No check of this run judged the site. Check it now to get a score.' };
  return null;
}

/**
 * "The last run was the short one of setup" when the run held fewer checks than the page knows.
 * @param {number|null|undefined} ranCount the API's `ran_count`
 */
export function partialRunWords(ranCount, total) {
  const n = Number(ranCount);
  if (!Number.isFinite(n) || n <= 0 || !(n < total)) return '';
  return `The last run was the short one of setup: it held ${n} of the ${total} checks. The full run starts by itself within the hour once your site is live, or now with Check now.`;
}

/** Why a check reads "not checked": it does not apply yet, or had nothing to read. */
export const NOT_CHECKED_WHY =
  'A check is not checked when it does not apply to this site yet or had nothing to read on this run. Each one says why in its row, and none of them counts against you.';

/** "Checked 3 minutes ago, by itself" — who ran the last check: the hourly run or a person. */
export function lastRunWords(report, ago) {
  if (!report?.checked_at) return '';
  const source = report.source === 'auto' ? ', by itself' : report.source === 'manual' ? ', asked by a person' : '';
  return `Checked ${ago(report.checked_at)}${source}.`;
}

/** "The run took 34 s and read 812 KB" from the report's timing, or nothing. */
export function timingWords(timing, bytes) {
  const s = Number(timing?.seconds);
  if (!Number.isFinite(s) || s <= 0) return '';
  const kb = Number(timing.bytes);
  return `The run took ${Math.round(s)} s${Number.isFinite(kb) && kb > 0 ? ` and read ${bytes(kb)}` : ''}.`;
}

/**
 * The bars of the last runs, oldest first: one per stored run, toned by its worst result (`none` when the run could
 * not run). Takes the panel's `trend` (newest first, up to 24).
 */
export function trendBars(trend) {
  const runs = Array.isArray(trend) ? trend.filter((r) => r && r.id !== undefined) : [];
  return runs
    .slice()
    .reverse()
    .map((r) => ({
      id: Number(r.id),
      tone: r.status === 'error' ? 'none' : Number(r.fail) > 0 ? 'fail' : Number(r.warn) > 0 ? 'warn' : 'pass',
      at: r.checked_at || null,
      pass: Number(r.pass) || 0,
      fail: Number(r.fail) || 0,
      warn: Number(r.warn) || 0,
      unavailable: Number(r.unavailable) || 0,
      source: r.source || null,
    }));
}

/** The words of one bar: "3 ready, 2 to fix, 1 worth a look". */
export function barWords(bar) {
  if (bar.tone === 'none') return 'the check could not run';
  return `${bar.pass} ready, ${bar.fail} to fix, ${bar.warn} worth a look`;
}

/** Seconds to wait before a check may run again, from the 429's `next_allowed_at`; 0 when it may run now. */
export function waitSeconds(nextAllowedAt, nowMs = Date.now()) {
  if (!nextAllowedAt) return 0;
  const t = nextAllowedAt instanceof Date ? nextAllowedAt.getTime() : new Date(nextAllowedAt).getTime();
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.ceil((t - nowMs) / 1000));
}

/** The `next_allowed_at` of a refusal, wherever the server put it (details[0] by contract). */
export function nextAllowedOf(error) {
  const details = error?.details;
  const first = Array.isArray(details) ? details[0] : details;
  return first?.next_allowed_at || error?.next_allowed_at || null;
}

/** How long a check usually takes, for the sentence shown while one runs: this product's figure, or 30 s. */
export function usualRunSeconds(usualSeconds) {
  const n = Number(usualSeconds);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 30;
}

/** Is this failed run newer than the result on the page? Then its sentence is shown above the older result. */
export function failedRunIsNews(run, report) {
  if (!run || run.status !== 'failed') return false;
  const started = new Date(run.started_at || 0).getTime();
  const checked = new Date(report?.checked_at || 0).getTime();
  return !Number.isFinite(checked) || !checked || (Number.isFinite(started) && started >= checked);
}

/** What a refusal of Check now means, in its own words; null when the server's sentence is the right one. */
export function runRefusalWords(error) {
  const code = error?.code;
  if (code === 'RATE_LIMITED') return 'This site was checked a moment ago. The button says when it can be checked again.';
  if (code === 'PRODUCT_PAUSED') return 'This product is paused: resume it under Environments before checking its health.';
  if (code === 'NOT_LIVE') return 'This site has no published address yet. Publish it under Environments, then check.';
  if (code === 'NOT_PROVISIONED') return 'This product has not been set up yet, so there is no site to check.';
  return null;
}

/**
 * The speed and search signals as the card reads them: PageSpeed on a phone and Search Console for the last 28 days,
 * from the same run as the rules. Null when the report predates the signals. A figure not measured reads null.
 */
export function seoSignalsSummary(signals) {
  if (!signals || typeof signals !== 'object') return null;
  const ps = signals.pagespeed || {};
  const sc = signals.search_console || {};
  const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const ms = (v) => (num(v) === null ? null : v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`);
  const score = num(ps.performance_score);
  const badge =
    score === null
      ? null
      : score >= 90
        ? { label: 'Fast', tone: 'ok' }
        : score >= 50
          ? { label: 'Needs work', tone: 'warn' }
          : { label: 'Slow', tone: 'bad' };
  const speed = {
    available: ps.status === 'ok',
    score,
    lcp: ms(ps.lcp_ms),
    lcpGood: num(ps.lcp_ms) === null ? null : ps.lcp_ms <= 2500,
    cls: num(ps.cls) === null ? null : Number(ps.cls).toFixed(2),
    clsGood: num(ps.cls) === null ? null : ps.cls <= 0.1,
    inp: ms(ps.inp_ms),
    inpGood: num(ps.inp_ms) === null ? null : ps.inp_ms <= 200,
    badge,
    note: ps.status === 'ok' ? '' : 'Page speed is not measured yet for this site. The speed checks above still apply.',
  };
  const search = {
    available: sc.status === 'ok',
    days: Number(sc.days) || 28,
    clicks: num(sc.clicks),
    impressions: num(sc.impressions),
    ctr: num(sc.ctr),
    position: num(sc.position),
    topQueries: Array.isArray(sc.top_queries) ? sc.top_queries.filter((q) => q && q.query) : [],
    note:
      sc.status === 'not_connected'
        ? sc.next_step || 'Connect Google Search Console on the SEO page and the searches people find you with show here.'
        : sc.status === 'ok'
          ? ''
          : 'Search Console has no numbers for this site yet.',
  };
  return { checkedAt: signals.checked_at || null, speed, search };
}
