/**
 * _radar-model.js — what the Brand radar's figures and sentences are made of, as the website makes them
 * (frontend brand-radar/radar-helpers.js and radar-scan-price.js): whether a first scan is still due, what the last
 * scan found and which places did not answer, the share of each tone, what one scan can cost with the places billed
 * on top, what a schedule can cost in a month, and the facts of a website's public records. Pure: no React, so
 * test/radar-model.test.js reads it with plain Node.
 */
import { placeWords } from './_radar-words.js';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const number = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

// ── the scans ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** What a scan says about itself, in one sentence. `scan.error` is the server's own sentence. */
export function scanSentence(scan) {
  if (!scan) return 'No scan has run yet.';
  if (scan.status === 'running') return 'Reading the places you picked. This takes a few minutes.';
  if (scan.status === 'failed') return scan.error || 'The last scan did not finish. Nothing was charged.';
  const added = Number(scan.added) || 0;
  const harmful = Number(scan.harmful) || 0;
  if (!added) return 'The last scan found nothing new.';
  const tail = harmful ? `, ${harmful} of them harmful` : '';
  return `The last scan found ${plural(added, 'new mention', 'new mentions')}${tail}.`;
}

/**
 * The radar has no result yet: no scan of it ever finished. null once one did (also one that failed, or found
 * nothing: those are results). Otherwise what the first one is doing: reading now (`busy`), scheduled (`byItself`,
 * with `nextAt` when the server named the time), or waiting for somebody to press Scan now (scans by hand, a radar
 * that is off or paused). A figure that was never read is not a 0.
 */
export function firstScanDue(radar) {
  if (!radar) return null;
  const scans = Array.isArray(radar.scans) ? radar.scans : [];
  if (scans.some((s) => s && s.status !== 'running')) return null;
  if (radar.running) return { busy: true, byItself: true, nextAt: null };
  const monitor = radar.monitor || {};
  const byItself = Boolean(monitor.is_active) && monitor.schedule !== 'manual' && !monitor.paused_reason;
  return { busy: false, byItself, nextAt: byItself ? monitor.next_scan_at || null : null };
}

/** What the empty list of mentions says while no scan ever finished (`when`: the next run, already in words). */
export function firstScanWords(due, when) {
  const listed = 'What it finds is listed here with its tone and whether it can hurt you.';
  if (due.busy) return { title: 'Reading the places you picked', hint: `This takes a few minutes. ${listed}` };
  if (!due.byItself) return { title: 'The first scan has not run yet', hint: `Press Scan now to read the places you picked. ${listed}` };
  if (when) return { title: 'The first scan has not run yet', hint: `It runs ${when}, or press Scan now. ${listed}` };
  return { title: 'The first scan has not run yet', hint: `It runs on its schedule, or press Scan now. ${listed}` };
}

/** The places of a scan that did not answer or were skipped, as sentences. */
export function scanGaps(scan) {
  return (Array.isArray(scan?.sources) ? scan.sources : [])
    .filter((p) => p && p.status !== 'ok')
    .map((p) => `${p.label || placeWords(p.id)}: ${p.reason || (p.status === 'skipped' ? 'skipped' : 'did not answer')}`);
}

/** The share of each tone among the mentions that have one, as whole percents that add up to 100 (or all 0). */
export function toneShares(sentiment) {
  const parts = ['positive', 'neutral', 'negative'].map((k) => Math.max(0, Number(sentiment?.[k]) || 0));
  const total = parts.reduce((a, b) => a + b, 0);
  if (!total) return { positive: 0, neutral: 0, negative: 0, total: 0 };
  const positive = Math.round((parts[0] / total) * 100);
  const negative = Math.round((parts[2] / total) * 100);
  return { positive, negative, neutral: Math.max(0, 100 - positive - negative), total };
}

// ── the price ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** "25 credits", "1 credit". */
export const credits = (n) => `${Number(n).toLocaleString()} credit${Number(n) === 1 ? '' : 's'}`;

/**
 * What ONE scan of this radar can cost, with the places billed on top counted in (the page once said "A scan costs
 * 25 credits" and the scan took 62, because X was switched on and every post it reads is billed on top).
 *   { scan, places: [{ id, label, credits, basis, units }], most, open } | null
 * `scan` is the flat price, charged only when the scan finds something new; `places` the places billed on top that
 * are switched on and can be read; `most` the most one scan can cost when every on-top price is a ceiling, null when
 * one of them is "from" or unknown (`open`). `chosen` replaces the saved radar's places (the form, before a save).
 */
export function scanPrice(radar, chosen) {
  const scan = number(radar?.price?.credits);
  if (scan === null || scan < 0) return null;
  const on = Array.isArray(chosen) ? chosen : radar?.monitor?.sources || [];
  const places = (Array.isArray(radar?.sources) ? radar.sources : [])
    .filter((s) => s && s.paid && s.available !== false && on.includes(s.id))
    .map((s) => ({
      id: s.id,
      label: s.label || s.id,
      credits: number(s.price?.credits),
      basis: s.price?.basis || null,
      units: number(s.price?.units),
    }));
  const open = places.some((p) => p.credits === null || p.basis !== 'at_most');
  const most = open ? null : places.reduce((sum, p) => sum + p.credits, scan);
  return { scan, places, most, open };
}

/** The most scans a schedule can run in one month: a day has one, a week has one (five Mondays at most). */
const MOST_SCANS_A_MONTH = Object.freeze({ daily: 31, weekly: 5 });

/**
 * What a schedule can cost in a month at most: every scheduled scan charged (a scan that finds nothing new is free,
 * so the real figure is this or less). null for a radar scanned by hand, or while the price is unknown.
 */
export function monthlyMost(schedule, creditsPerScan) {
  const scans = MOST_SCANS_A_MONTH[schedule];
  const each = number(creditsPerScan);
  if (!scans || each === null || each < 0) return null;
  return { scans, credits: scans * each };
}

/** What the places billed on top add to one scan, in one sentence; '' when no such place is switched on. */
export function onTopWords(full) {
  if (!full || !full.places.length) return '';
  const names = full.places.map((p) => p.label).join(' and ');
  const are = full.places.length === 1 ? 'is' : 'are';
  if (full.most === null)
    return `${names} ${are} billed on top for what a scan reads there, new or not, so a scan can cost more than that.`;
  return `${names} ${are} billed on top for what a scan reads there, new or not: one scan costs at most ${credits(full.most)}.`;
}

/** What a scan costs, in one sentence, with what the places billed on top add. */
export function scanCostWords(price, full = null) {
  const each = number(price?.credits);
  if (each === null) return 'A scan is charged only when it finds something new.';
  return [`A scan costs ${credits(each)}, and only when it finds something new.`, onTopWords(full)].filter(Boolean).join(' ');
}

/** The same for a schedule: what a scan costs and the most a month of it can cost. */
export function scheduleCostWords(price, schedule, full = null) {
  const each = number(price?.credits);
  if (each === null) return 'A scan is charged only when it finds something new.';
  const first = scanCostWords(price, full);
  const onTop = full && full.places.length > 0;
  const most = monthlyMost(schedule, onTop && full.most !== null ? full.most : each);
  if (!most) return `${first} Nothing is charged until you start one.`;
  const every = schedule === 'daily' ? 'Every day' : 'Every week';
  if (onTop && full.most === null) return `${first} ${every} is at most ${most.scans} scans a month.`;
  return `${first} ${every} is at most ${most.scans} scans a month: ${credits(most.credits)} a month at most.`;
}

/** What a place billed on top adds to one scan, from the server's price (`basis` at_most | from). '' when unknown. */
export function placePriceWords(price) {
  const each = number(price?.credits);
  if (each === null || each <= 0) return '';
  if (price.basis === 'at_most' && price.units)
    return `At most ${credits(each)} a scan on top (${Number(price.units).toLocaleString()} posts).`;
  if (price.basis === 'at_most') return `At most ${credits(each)} a scan on top.`;
  return `From ${credits(each)} a scan on top.`;
}

/**
 * The price of one scan as the area's price gate states it (_price-words.js): a ceiling ("at most 70 credits") when
 * every part has one, since a scan that finds nothing new is free; open ("from 25 credits") when a place billed on
 * top has no ceiling. Null while the price is not read: the gate then lets nothing through.
 */
export function gatePrice(full) {
  if (!full) return null;
  if (full.most !== null) return { credits: full.most, ceiling: true };
  return { credits: full.scan, open: true };
}

/** The effects a press of Scan now has, listed before the question is answered. */
export function scanEffects(full) {
  if (!full) return ['It runs in the background and takes a few minutes'];
  const names = full.places.map((p) => p.label).join(' and ');
  return [
    `The scan itself costs ${credits(full.scan)}, and only when it finds something new`,
    full.places.length ? `${names}: billed on top for what the scan reads there, new or not` : null,
    'It runs in the background and takes a few minutes',
  ].filter(Boolean);
}

// ── a website's public records ────────────────────────────────────────────────────────────────────────────────────

/** Is this website still being read, with nothing held to show meanwhile? */
export const siteBeingRead = (site) => Boolean(site?.pending) && !site.checked_at;

/** The reading once nobody waits for it any more: as it is; one held from before without its `pending`; or null. */
export function siteSettled(site) {
  if (!site?.pending) return site || null;
  if (!site.checked_at) return null;
  const held = { ...site };
  delete held.pending;
  return held;
}

/** How often a website still being read is asked for again, and how many times (about a minute). */
export const SITE_ASK_AGAIN_MS = 5000;
export const SITE_ASK_AGAIN_TRIES = 12;

/** How old a registration is, in a person's words. */
export function ageWords(days) {
  const n = number(days);
  if (n === null) return null;
  if (n < 60) return plural(n, 'day', 'days');
  if (n < 730) return plural(Math.floor(n / 30), 'month', 'months');
  return plural(Math.floor(n / 365), 'year', 'years');
}

/** Whether the public lists of malware and phishing websites carry a website. Null when no list answered. */
export function threatWords(threats) {
  const asked = Array.isArray(threats?.asked) ? threats.asked : [];
  const by = Array.isArray(threats?.by) ? threats.by : [];
  if (!threats || !asked.length) return null;
  return threats.flagged && by.length ? `Listed by ${by.join(' and ')}` : `Not listed (${asked.join(', ')})`;
}

/** The facts of a website worth a row, in reading order: [label, value]. A part that was not read is left out. */
export function siteFacts(site) {
  if (!site) return [];
  const reg = site.registration || {};
  const net = site.network || {};
  const cert = site.certificate || null;
  const mail = site.mail || null;
  const rows = [
    ['Registered', ageWords(reg.age_days) ? `${ageWords(reg.age_days)} ago` : null],
    ['Registrar', reg.registrar || null],
    ['Hosted by', net.hosting_provider || net.network_name || null],
    ['Country', net.country || null],
    ['Certificate', cert ? (cert.trusted ? 'Valid' : `Not valid${cert.error ? `: ${cert.error}` : ''}`) : null],
    ['Threat lists', threatWords(site.threats)],
    [
      'E-mail protection',
      mail
        ? mail.spf && mail.dmarc && mail.dmarc !== 'none'
          ? 'SPF and DMARC'
          : [mail.spf ? 'SPF' : 'no SPF', mail.dmarc ? `DMARC ${mail.dmarc}` : 'no DMARC'].join(', ')
        : null,
    ],
    [
      'Built with',
      (Array.isArray(site.technologies) ? site.technologies : [])
        .map((t) => (t && typeof t === 'object' ? t.name : t))
        .filter(Boolean)
        .slice(0, 6)
        .join(', ') || null,
    ],
  ];
  return rows.filter(([, value]) => value);
}
