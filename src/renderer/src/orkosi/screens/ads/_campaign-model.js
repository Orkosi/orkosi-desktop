/**
 * _campaign-model.js — what the Campaigns list and the campaign page decide without the server or React: why a row
 * has no numbers, how far a campaign is from its limit, which actions its row offers, the words of a pause, the
 * countries by name, and what the campaign form opens with and sends. Ported from the website
 * (pages/Marketing/ads/CampaignsTable.jsx, campaign-form.js, countries.js, ad-launch.js). No JSX: a test reads it
 * with plain Node (test/ads-a-model.test.js).
 */

const NETWORK_NAMES = {
  meta: 'Meta',
  google: 'Google Ads',
  linkedin: 'LinkedIn Ads',
  pinterest: 'Pinterest Ads',
  x: 'X Ads',
  reddit: 'Reddit Ads',
  microsoft: 'Microsoft Advertising',
  tiktok: 'TikTok',
  openai: 'OpenAI Ads',
  snapchat: 'Snapchat Ads',
  amazon: 'Amazon Ads',
  tradedesk: 'The Trade Desk',
};
/** The network in a sentence ("Publish to TikTok"); Meta when a campaign names none. */
export const networkName = (id) => NETWORK_NAMES[String(id || '')] || (id ? String(id) : 'Meta');

/** The networks whose campaigns are made here; the others only import theirs. */
const BUILDS_HERE = new Set(['meta', 'tiktok']);

/** A campaign created on its network and brought in: its ads are managed there. The server says it (`imported`). */
export const isImported = (c) =>
  typeof c?.imported === 'boolean' ? c.imported : Boolean(c?.external_id) && Boolean(c?.provider) && !BUILDS_HERE.has(String(c.provider));

/** The row has numbers worth printing: the server's `metrics_status` is "ok" (or an older answer has none). */
export const hasMetrics = (c) => !c?.metrics_status || c.metrics_status === 'ok';

/**
 * Why a row has no numbers, in a sentence, with the thing that gets them: `{ words, tone, action }` or null.
 * `action`: 'sync' (read the numbers again), 'accounts' (connect the account again), or null.
 */
export function metricsHint(c) {
  const s = c?.metrics_status;
  if (!s || s === 'ok') return null;
  const network = networkName(c.provider);
  if (isImported(c) && s !== 'sync_error') {
    return s === 'never_synced'
      ? { words: `No numbers yet. ${network} reports with a delay: read them again.`, tone: 'muted', action: 'sync' }
      : { words: 'Its ad account is disconnected. Connect it again under Ad accounts.', tone: 'warn', action: 'accounts' };
  }
  if (s === 'not_published') return { words: 'No numbers: not published yet.', tone: 'muted', action: null };
  if (s === 'never_synced')
    return { words: `No numbers yet. ${network} reports with a delay: read them again.`, tone: 'muted', action: 'sync' };
  if (s === 'sync_error')
    return { words: `The numbers could not be read: ${String(c.sync_error || '').slice(0, 80)}`, tone: 'bad', action: 'sync' };
  return { words: 'No numbers: Meta Ads is not switched on at the moment.', tone: 'warn', action: null };
}

/**
 * How far a campaign is from its limit, from the server's pacing (`budget` of GET /campaigns): the spend against
 * the cap, else against the lifetime budget; `{ kind: 'none', spent }` when it has neither; null without pacing.
 */
export function capMeter(c) {
  const b = c?.budget;
  if (!b || typeof b !== 'object') return null;
  const spent = Number(b.spent_total_cents) || 0;
  const cap = Number(b.spend_cap_cents) || 0;
  const lifetime = Number(b.budget?.lifetime_cents) || 0;
  const total = cap || lifetime;
  if (!total) return { kind: 'none', spent, total: 0, pct: 0, tone: null };
  const pct = Math.max(0, Math.min(100, (spent / total) * 100));
  const alertAt = Number(b.budget_alert_pct) || 80;
  return { kind: cap ? 'cap' : 'lifetime', spent, total, pct, tone: pct >= 100 ? 'bad' : pct >= alertAt ? 'warn' : 'ok' };
}

const known = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));

/** A click rate as a percent number: the server writes 3.5 for 3.5%, an older answer 0.035. Null when unknown. */
export const ctrPercent = (ctr) => (known(ctr) ? (Number(ctr) <= 1 ? Number(ctr) * 100 : Number(ctr)) : null);
/** What came back for one unit spent: "3.20×"; a network that reports no purchase value leaves it empty. */
export const returnWords = (roas) => (known(roas) && Number(roas) > 0 ? `${Number(roas).toFixed(2)}×` : '—');
/** How often one person saw the ad in 7 days. */
export const seenWords = (frequency) => (known(frequency) && Number(frequency) > 0 ? Number(frequency).toFixed(1) : '—');

const RANKINGS = {
  above_average: 'Above average',
  average: 'Average',
  below_average_35: 'Bottom 35%',
  below_average_20: 'Bottom 20%',
  below_average_10: 'Bottom 10%',
};
/** How the ad network rates an ad against the ads shown to the same people. */
export const rankingWords = (ranking) => RANKINGS[String(ranking || '').toLowerCase()] || '—';
export const rankedLow = (ranking) => /^below_average/i.test(String(ranking || ''));

/** `{ from, to }` as YYYY-MM-DD, the last `days` days ending today. */
export function rangeOf(days, now = new Date()) {
  const ymd = (t) => new Date(t).toISOString().slice(0, 10);
  return { from: ymd(now.getTime() - (Math.max(1, Number(days) || 1) - 1) * 86_400_000), to: ymd(now) };
}

/**
 * The actions a campaign's row offers, in order: `[{ id, label, danger?, disabled?, why? }]`. A paused campaign
 * at its limit cannot be resumed before the limit is raised; an imported one is steered, not edited, here.
 */
export function rowActions(c) {
  const status = String(c?.status || 'draft');
  const network = networkName(c?.provider);
  const imported = isImported(c);
  const live = status === 'active' || status === 'pending';
  const paused = status === 'paused';
  const draft = ['draft', 'local'].includes(status) || c?.sync_status === 'local';
  const capBlocked = c?.paused_reason === 'spend_cap' && c?.budget?.cap_reached && c?.budget?.auto_pause_at_cap !== false;
  const out = [];
  if (paused && c?.external_id)
    out.push({
      id: 'resume',
      label: 'Resume',
      disabled: Boolean(capBlocked),
      why: capBlocked ? 'Raise the spending limit or turn the automatic pause off first.' : undefined,
    });
  else if ((draft || paused) && !imported && !live) out.push({ id: 'publish', label: `Publish to ${network}` });
  if (live) out.push({ id: 'pause', label: 'Pause' });
  if (!imported) out.push({ id: 'dry-run', label: `Dry run: what goes to ${network}` });
  if (c?.external_id) out.push({ id: 'sync', label: 'Read the numbers again' });
  out.push({ id: 'edit', label: imported ? 'Budget and limit' : 'Edit' });
  if (!imported) out.push({ id: 'duplicate', label: 'Duplicate as a draft' });
  out.push({ id: 'delete', label: imported ? 'Remove from this list' : 'Delete', danger: true });
  return out;
}

/** Why a campaign is paused, said with its next step, from the server's `paused_reason`. */
export function pausedWords(c) {
  const reason = String(c?.paused_reason || '');
  if (!reason) return '';
  const network = networkName(c?.provider);
  if (reason === 'spend_cap')
    return 'Paused at its spending limit. Raise the limit or turn the automatic pause off under Budget, then resume it.';
  if (reason === 'staged') return `Sent to ${network} paused: it is there, but not running. Resume it when it is ready.`;
  if (reason === 'rule') return 'Paused by one of your rules. Resume it when you want it running again.';
  if (reason === 'manual') return 'Paused by you. Resume it when you want it running again.';
  const words = reason.replace(/[_-]+/g, ' ').trim();
  return `Paused: ${words}.`;
}

/** The ads of a campaign that are not on the ad network yet. */
export const adsNotLive = (ads) => (ads || []).filter((a) => !a.external_id && a.status !== 'archived');

/** Why the network did not take an ad set, in the network's own words; null when it is there or was never sent. */
export function notSentReason(set) {
  if (!set || set.external_id || set.sync_status !== 'error' || !set.sync_error) return null;
  return String(set.sync_error).replace(/^meta:\s*/i, '');
}

/** The label a status of an ad carries in the list, where the word of the database is not the plain one. */
export const AD_STATUS_LABEL = { disapproved: 'Refused by Meta', pending_review: 'In review' };

/** The filters of the list of ads, in order. `test` reads one ad row. */
export const AD_FILTERS = [
  { id: 'all', label: 'All ads', test: () => true },
  { id: 'active', label: 'Running', test: (ad) => ad.status === 'active' },
  { id: 'paused', label: 'Paused', test: (ad) => ad.status === 'paused' },
  { id: 'pending_review', label: 'In review', test: (ad) => ad.status === 'pending_review' },
  { id: 'disapproved', label: 'Refused by Meta', test: (ad) => ad.status === 'disapproved' },
  { id: 'behind', label: 'Showing an earlier version', test: (ad) => Boolean(ad.behind) },
  { id: 'not_live', label: 'Not on the network yet', test: (ad) => !ad.external_id },
];

/** The ads a search and a filter leave. The search reads the name of the ad, of its ad set and of its creative. */
export function filterAds(ads, { q = '', filter = 'all' } = {}) {
  const test = (AD_FILTERS.find((f) => f.id === filter) || AD_FILTERS[0]).test;
  const needle = q.trim().toLowerCase();
  return (ads || []).filter((ad) => {
    if (!test(ad)) return false;
    if (!needle) return true;
    return [ad.name, ad.ad_set_name, ad.creative_headline, ad.creative_name].some((v) =>
      String(v || '')
        .toLowerCase()
        .includes(needle),
    );
  });
}

// ── countries by name ─────────────────────────────────────────────────────────────────────────────────────────────

/** ISO 3166-1 alpha-2, the officially assigned codes. */
export const COUNTRY_CODES = Object.freeze(
  (
    'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
    'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO ' +
    'FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE ' +
    'JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO ' +
    'MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW ' +
    'PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM ' +
    'TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'
  ).split(' '),
);

const namers = new Map();
function namerFor(locale) {
  const key = locale || 'en';
  if (!namers.has(key)) {
    let namer;
    try {
      namer = new Intl.DisplayNames([key, 'en'], { type: 'region', fallback: 'none' });
    } catch {
      namer = null; // a runtime without Intl.DisplayNames shows the code
    }
    namers.set(key, namer);
  }
  return namers.get(key);
}

/** The name of a country in the language of the app ("PT" → "Portugal"); the code itself when it has no name. */
export function countryName(code, locale = 'en') {
  const cc = String(code || '')
    .trim()
    .toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) return cc;
  try {
    return namerFor(locale)?.of(cc) || cc;
  } catch {
    return cc;
  }
}

/** Every country as `{ code, name }`, in the alphabetical order of the language. */
export function countryOptions(locale = 'en') {
  let compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  try {
    compare = new Intl.Collator([locale, 'en']).compare;
  } catch {
    // the plain comparison stays
  }
  return COUNTRY_CODES.map((code) => ({ code, name: countryName(code, locale) })).sort((a, b) => compare(a.name, b.name));
}

/** The countries whose name or code starts with (or holds) the words typed, the chosen ones left out. */
export function findCountries(words, chosen = [], locale = 'en', limit = 8) {
  const q = String(words || '')
    .trim()
    .toLowerCase();
  if (!q) return [];
  const out = countryOptions(locale).filter(
    (o) => !chosen.includes(o.code) && (o.name.toLowerCase().includes(q) || o.code.toLowerCase() === q),
  );
  out.sort((a, b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q)));
  return out.slice(0, limit);
}

// ── the campaign form ─────────────────────────────────────────────────────────────────────────────────────────────

export const AUTO_PIXEL = '__auto__';
export const ON_AD_SETS = 'ad_sets';
export const PIXEL_OBJECTIVES = ['OUTCOME_SALES', 'OUTCOME_LEADS'];
export const GENDERS = [
  { id: 'all', label: 'Everyone' },
  { id: 'female', label: 'Women' },
  { id: 'male', label: 'Men' },
];
const GENDER_IDS = { 1: 'male', 2: 'female', male: 'male', female: 'female' };

/** The API stores genders as 1 | 2; the form works with 'male' | 'female' | 'all'. */
export function genderOf(genders) {
  if (!Array.isArray(genders) || genders.length !== 1) return 'all';
  return GENDER_IDS[String(genders[0]).toLowerCase()] || 'all';
}

const toCentsText = (cents) => (cents === null || cents === undefined || cents === '' ? '' : String(Number(cents) / 100));
const toLocalInput = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** The form a campaign opens with: the campaign's own values on edit, the defaults on create. */
export function initialForm(campaign) {
  const t = campaign?.targeting || {};
  return {
    name: campaign?.name || '',
    account: campaign?.ad_account_id ? String(campaign.ad_account_id) : '',
    icp: campaign?.icp_id ? String(campaign.icp_id) : '',
    objective: campaign?.objective || 'OUTCOME_TRAFFIC',
    kind: campaign?.lifetime_budget_cents ? 'lifetime' : campaign && !Number(campaign.daily_budget_cents) ? ON_AD_SETS : 'daily',
    budget: campaign ? toCentsText(campaign.lifetime_budget_cents || campaign.daily_budget_cents) : '10',
    cap: toCentsText(campaign?.spend_cap_cents),
    alert: String(campaign?.budget_alert_pct || 80),
    stop: campaign ? campaign.auto_pause_at_cap !== false : true,
    pixel: campaign?.tracking_pixel_id ? String(campaign.tracking_pixel_id) : AUTO_PIXEL,
    start: toLocalInput(campaign?.start_at),
    end: toLocalInput(campaign?.end_at),
    countries: (t.countries || []).map((c) => String(c).toUpperCase()),
    from: String(t.age_min ?? 18),
    to: String(t.age_max ?? 65),
    gender: genderOf(t.genders),
    interests: (t.interests || []).map((i) =>
      i && typeof i === 'object' ? { id: String(i.id), name: i.name } : { id: String(i), name: String(i) },
    ),
  };
}

/** "12.5" typed in a money field → 1250; null when it is empty or not a number. */
export function toCents(text) {
  const s = String(text ?? '')
    .replace(',', '.')
    .trim();
  return s && Number.isFinite(Number(s)) ? Math.round(Number(s) * 100) : null;
}

/** What stops the form from being saved: a sentence per problem, `[]` when it can go. */
export function formProblems(form, { minBudgetCents = 100 } = {}) {
  const out = [];
  const cents = toCents(form.budget);
  const perSet = form.kind === ON_AD_SETS;
  if (form.name.trim().length < 2) out.push('Give it a name.');
  if (!perSet && (cents === null || cents < minBudgetCents)) out.push(`The budget is at least ${(minBudgetCents / 100).toFixed(2)}.`);
  if (form.kind === 'lifetime' && !form.end) out.push('A budget in total needs a last day.');
  if (!form.countries.length) out.push('Choose at least one country.');
  if (Number(form.from) > Number(form.to)) out.push('The first age is above the last.');
  const alert = Number(form.alert);
  if (!Number.isInteger(alert) || alert < 1 || alert > 100) out.push('The alert is a percent from 1 to 100.');
  return out;
}

/**
 * The body of POST /ads/campaigns (create) or PATCH /ads/campaigns/:id (edit). The budget not in use is sent as
 * null, so daily and lifetime can be switched on edit; the pixel is fixed on Meta once published, so it is only
 * sent while the campaign is local; the account and the goal cannot change once published.
 */
export function campaignBody(form, { productSlug, published = false, editing = false, provider = 'meta' } = {}) {
  const cents = toCents(form.budget);
  const cap = toCents(form.cap);
  const body = {
    name: form.name.trim(),
    product_slug: productSlug || undefined,
    ad_account_id: form.account ? Number(form.account) : undefined,
    objective: form.objective,
    daily_budget_cents: form.kind === 'daily' ? cents : null,
    lifetime_budget_cents: form.kind === 'lifetime' ? cents : null,
    spend_cap_cents: cap === null || cap === 0 ? null : cap,
    budget_alert_pct: Number(form.alert) || 80,
    auto_pause_at_cap: form.stop,
    start_at: form.start ? new Date(form.start).toISOString() : null,
    end_at: form.end ? new Date(form.end).toISOString() : null,
    icp_id: form.icp ? Number(form.icp) : undefined,
    targeting: {
      countries: form.countries,
      age_min: Number(form.from) || 18,
      age_max: Number(form.to) || 65,
      genders: form.gender === 'all' ? [] : [form.gender],
      interests: form.interests.map((i) => ({ id: i.id, name: i.name })),
    },
  };
  if (provider === 'meta' && !published) body.tracking_pixel_id = form.pixel === AUTO_PIXEL ? null : Number(form.pixel);
  if (editing && published) {
    delete body.ad_account_id;
    delete body.objective;
  }
  return body;
}

/**
 * The form after an ideal customer filled it (GET /ads/icps/:id/targeting): its places and interests are added to
 * those chosen, its ages are taken, and its gender only when it names one.
 */
export function applyIcpTargeting(form, picked) {
  const tg = picked?.targeting || {};
  const countries = [...form.countries];
  for (const c of tg.countries || []) if (!countries.includes(String(c).toUpperCase())) countries.push(String(c).toUpperCase());
  const interests = [...form.interests];
  for (const i of tg.interests || [])
    if (!interests.some((x) => String(x.id) === String(i.id))) interests.push({ id: String(i.id), name: i.name });
  return {
    ...form,
    countries,
    from: tg.age_min !== undefined && tg.age_min !== null ? String(tg.age_min) : form.from,
    to: tg.age_max !== undefined && tg.age_max !== null ? String(tg.age_max) : form.to,
    gender: Array.isArray(tg.genders) && tg.genders.length === 1 ? genderOf(tg.genders) : form.gender,
    interests,
  };
}
