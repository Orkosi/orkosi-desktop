'use strict';

/**
 * seo-a-model.test.js — the pure part of the SEO screens (screens/seo/_seo-model.js): the Overview's sentence, its
 * one next step and the three ways a figure reads; the first analysis; the words of an audit.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/seo/_seo-model.js');

test('the verdict and the standing sentence follow the real numbers, never a 0 nobody measured', async () => {
  const { healthVerdict, standingSentence } = await load();
  assert.deepEqual(healthVerdict(85), { tone: 'ok', label: 'Good' });
  assert.deepEqual(healthVerdict(64), { tone: 'warn', label: 'Needs work' });
  assert.deepEqual(healthVerdict(12), { tone: 'bad', label: 'Poor' });
  assert.deepEqual(healthVerdict(null), { tone: 'muted', label: 'Not scored yet' });
  assert.match(standingSentence({}), /not been audited yet/);
  assert.match(standingSentence({}, { firstRun: true }), /first audit is reading/);
  const audit = { score: 78, failing: 3, pages_crawled: 14 };
  assert.equal(
    standingSentence({ audit, tracking: { keywords: 0 } }),
    'The website scores 78 out of 100, with 3 failing checks on 14 pages, and no keywords are followed yet.',
  );
  assert.match(standingSentence({ audit, tracking: { keywords: 1, not_checked: 1 } }), /1 followed keyword has not been checked yet/);
  assert.match(
    standingSentence({ audit: { ...audit, failing: 0, pages_crawled: 1 }, tracking: { keywords: 3, positions: { top_3: 1, top_10: 1 } } }),
    /no failing checks on 1 page, and it is on the first page of Google for 2 of its 3 followed keywords/,
  );
});

test('the one next step, by what the website is missing first', async () => {
  const { primaryAction } = await load();
  assert.equal(primaryAction({}).key, 'audit');
  assert.equal(primaryAction({}, { firstRun: true }), null);
  assert.equal(primaryAction({ audit: { failing: 2 } }).tab, 'plan');
  assert.equal(primaryAction({ audit: { failing: 0 }, tracking: { keywords: 0 } }).key, 'keywords');
  assert.equal(primaryAction({ audit: { failing: 0 }, tracking: { keywords: 2, not_checked: 2 } }).key, 'check');
  assert.equal(primaryAction({ audit: { failing: 0 }, tracking: { keywords: 2 }, search: { connected: false } }).tab, 'console');
  const base = { audit: { failing: 0, warnings: 0 }, tracking: { keywords: 2 }, search: { connected: true } };
  assert.equal(primaryAction({ ...base, quick_wins: { total: 2 } }).label, 'See 2 quick wins');
  assert.equal(primaryAction({ ...base, quick_wins: { total: 1 } }).label, 'See 1 quick win');
  assert.equal(primaryAction({ ...base, decay: { total: 1 } }).key, 'decay');
  assert.equal(primaryAction({ ...base, audit: { failing: 0, warnings: 3 } }).key, 'plan');
  assert.equal(primaryAction({ ...base, ai: { answers: 0 } }).key, 'ai');
  assert.equal(primaryAction({ ...base, ai: { answers: 4 } }).key, 'competitors');
});

test('each figure reads as data, waiting or todo; the bands share the followed keywords', async () => {
  const { figureStates, positionRows } = await load();
  assert.deepEqual(figureStates({}), { visibility: 'todo', clicks: 'todo', ai: 'todo', backlinks: 'todo' });
  assert.deepEqual(figureStates({}, { firstRun: true }).visibility, 'waiting');
  assert.equal(figureStates({ search: { connected: true, totals: { current: { impressions: 0 } } } }).clicks, 'waiting');
  assert.equal(figureStates({ search: { connected: true, totals: { current: { impressions: 40 } } } }).clicks, 'data');
  assert.equal(figureStates({ ai: { answers: 0 } }).ai, 'todo', 'a 0 nobody measured is not data');
  assert.equal(figureStates({ backlinks: { backlinks: 0 } }).backlinks, 'data', 'a real 0 is a figure');
  const rows = positionRows({ top_3: 1, top_10: 1, top_20: 0, not_ranking: 2 }, 0);
  assert.deepEqual(
    rows.map((r) => [r.key, r.count, r.share]),
    [
      ['top_3', 1, 25],
      ['top_10', 1, 25],
      ['top_20', 0, 0],
      ['not_ranking', 2, 50],
    ],
  );
  assert.equal(positionRows({ top_3: 1 }, 2).at(-1).key, 'not_checked');
});

test('an authority tile: its score on its own scale, its extras, its credit, its note', async () => {
  const { scoreText, scoreShare, tileExtras, tileCredit, tileNote, outsideSources } = await load();
  assert.equal(scoreText({ score: 2.44, scale: 10 }), '2.4');
  assert.equal(scoreText({ score: 44.6, scale: 100 }), '45');
  assert.equal(scoreText({ score: null }), null);
  assert.equal(scoreShare({ score: 2.5, scale: 10 }), 25);
  assert.deepEqual(tileExtras({ extras: { backlinks: 41, spam_score: 3, page_authority: null } }), [
    { key: 'spam_score', label: 'Spam Score', text: '3%' },
    { key: 'backlinks', label: 'Backlinks', text: '41' },
  ]);
  assert.deepEqual(tileCredit({ attribution: { text: 'Domain Rating by Ahrefs', url: 'https://ahrefs.com/x' } }), {
    text: 'Domain Rating by Ahrefs',
    url: 'https://ahrefs.com/x',
  });
  assert.equal(tileCredit({ attribution: { text: 'x', url: 'http://a' } }), null, 'a link is never built from http');
  assert.match(tileNote({ label: 'Moz', status: 'not_connected' }), /once it is available/);
  assert.equal(tileNote({ label: 'Moz', status: 'waiting' }), 'Connected. The next read brings the score.');
  const { outside, connected } = outsideSources({ sources: [{ own: true }, { connected: true }, { connected: false }] });
  assert.equal(outside.length, 2);
  assert.equal(connected.length, 1);
});

test('the first analysis: whether it is going, how far it is, what the panel says', async () => {
  const { seoFirstRunGoing, setupPercent, runningNote, startRefusal } = await load();
  assert.equal(seoFirstRunGoing({ onboarding: { status: 'auditing' } }), true);
  assert.equal(seoFirstRunGoing('plan'), true);
  assert.equal(seoFirstRunGoing({ onboarding: { status: 'done' } }), false);
  assert.equal(seoFirstRunGoing({ onboarding: null }), false);
  assert.equal(setupPercent({}), 0);
  assert.equal(setupPercent({ crawl: 'done', analyse: 'running' }), 38);
  assert.equal(setupPercent({ crawl: 'done', analyse: 'done', keywords: 'skipped', plan: 'done' }), 100);
  assert.match(runningNote('queued'), /Waiting for a free crawler/);
  assert.match(runningNote('queued', 2), /Resuming/);
  assert.match(runningNote('auditing'), /minute or two/);
  assert.equal(startRefusal(null), null);
  assert.equal(startRefusal({ status: 409 }).title, 'Plan limit reached');
  assert.match(startRefusal({ code: 'SEO_SITE_LIMIT', details: { limit: 1 } }).words, /1 website, and another of your brands/);
  assert.equal(startRefusal({ code: 'OWN_DOMAIN_REQUIRED', message: 'x' }).go, 'hosting-domains');
  assert.equal(startRefusal({ status: 402, message: 'short' }).title, 'Not enough credits');
});

test('the words of an audit: sections, results, counts, the queue, a bot wall, a page', async () => {
  const { auditSectionLabel, auditStatusLabel, auditCounts, groupChecks, auditQueueNote, auditWalledNote, wallWords, pageStatus } =
    await load();
  assert.equal(auditSectionLabel('meta'), 'Titles and descriptions');
  assert.equal(auditSectionLabel('core_web_vitals'), 'Core web vitals', 'a key no table has reads as words');
  assert.equal(auditStatusLabel('warn'), 'Warning');
  assert.deepEqual(
    auditCounts([{ status: 'pass' }, { status: 'fail' }, { status: 'pass' }]).map((c) => c.label),
    ['1 fail', '2 pass'],
  );
  const grouped = groupChecks(
    [{ category: 'content' }, { category: 'technical', weight: 3 }, { category: 'content', weight: 2 }],
    ['technical'],
  );
  assert.deepEqual(
    grouped.map((g) => [g.category, g.checks.length, g.weight]),
    [
      ['technical', 1, 3],
      ['content', 2, 2],
    ],
  );
  assert.equal(auditQueueNote('queued', { ahead: 2 }), 'In the queue: 2 audits ahead of yours.');
  assert.equal(auditQueueNote('running', { attempts: 1 }), 'Reading and checking the pages.');
  assert.equal(auditQueueNote('queued', null), 'In the queue. It starts within a few seconds.');
  assert.equal(auditWalledNote({ pages: 0 }), '');
  assert.match(auditWalledNote({ pages: 2 }), /^2 pages answered/);
  const wall = wallWords({ kind: 'cloudflare', name: 'Cloudflare', host: 'a.test', user_agent: 'OrkosiSEOBot' });
  assert.equal(wall.title, 'Cloudflare on a.test blocked the scan');
  assert.equal(wall.steps.length, 4);
  assert.match(wall.guide, /^https:\/\/developers\.cloudflare\.com/);
  assert.equal(wallWords({ kind: 'refused', host: 'a.test', status: 403 }).steps.length, 4);
  assert.equal(wallWords(null), null);
  assert.equal(pageStatus({ issues: [{ status: 'warn' }] }), 'warn');
  assert.equal(pageStatus({ ok: false }), 'fail');
  assert.equal(pageStatus({ issues: [] }), 'pass');
});
