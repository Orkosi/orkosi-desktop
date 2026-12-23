/**
 * _seo-plan-model.js — the words and the order of the SEO action plan, worked out from what the server sent
 * (GET /seo/sites/:id/action-plan), and the reader's own checklist of its fixes, kept on this computer. Ported from
 * the website's plan/planModel.js and plan/planDone.js.
 *
 *   splitSummary(text)            { headline, rest }: the first sentence, and what follows it
 *   howSteps(text)                the "how" of a fix as steps: its lines, its numbered points, else its sentences
 *   planItems(plan)               { quick, steps }: every fix with an id of its own
 *   sortItems(items, mode)        'suggested' · 'impact' (biggest first) · 'effort' (least first)
 *   progressOf(items, done)       { done, total, pct } of the reader's checklist
 *   primaryAction(quick, steps, done, rewrites)   the ONE button of the tab
 *   fixBrief(item, { rewrites })  the plain text "Copy the fix" hands to whoever maintains the website
 *   lengthNote(kind, text)        how long a title or a description is, against what search results show
 *   planStamp / readDone / writeDone / toggleId   the checklist, per website and per audit
 *
 * No React, no network: test/seo-a-plan.test.js loads it as it is.
 */

export const LEVEL_CELLS = Object.freeze({ low: 1, medium: 2, high: 3 });
export const LEVEL_WORDS = Object.freeze({ low: 'Low', medium: 'Medium', high: 'High' });
export const EFFORT_TIME = Object.freeze({ low: 'Under an hour', medium: 'A few hours', high: 'A day or more' });

/** What a title and a description may hold before search results cut them. */
export const TEXT_RANGE = Object.freeze({
  title: Object.freeze({ min: 30, max: 60 }),
  description: Object.freeze({ min: 70, max: 160 }),
});

const META_CHECK = /^(title_|unique_titles|meta_description)/;
const META_WORDS = /\b(titles?|descriptions?|meta tags?)\b/i;
const ABBREVIATION = /(?:^|[\s(])(?:e\.g|i\.e|etc|vs|approx|no|mr|mrs|ms|dr)\.$/i;
const SENTENCE_END = /[.!?]["')\]]?\s+(?=["'([<]?[A-Z0-9])/g;
const NUMBERED = /(?:^|\s)\d{1,2}[.)]\s+(?=\S)/g;
const BULLET = /^(?:[-*•]|\d{1,2}[.)])\s+/;

const clean = (text) =>
  String(text ?? '')
    .replace(/[ \t]+/g, ' ')
    .trim();

export function levelOf(v) {
  const s = String(v ?? '')
    .toLowerCase()
    .trim();
  return s in LEVEL_CELLS ? s : null;
}

export function pathOf(url) {
  try {
    const u = new URL(String(url));
    return `${u.pathname}${u.search}` || '/';
  } catch {
    return String(url || '');
  }
}

/** The model sometimes names a part of its own answer: said in the words the page uses for that part. */
export function plainWords(text) {
  return clean(text)
    .replace(/\bpage_rewrites\b/g, 'the Page rewrites section')
    .replace(/\bquick_wins\b/g, 'the Quick wins');
}

export function splitSentences(text) {
  const out = [];
  let from = 0;
  SENTENCE_END.lastIndex = 0;
  for (let m = SENTENCE_END.exec(text); m; m = SENTENCE_END.exec(text)) {
    const end = m.index + m[0].trimEnd().length;
    const piece = text.slice(from, end).trim();
    if (ABBREVIATION.test(piece) || /^\d{1,2}[.)]$/.test(piece)) continue;
    out.push(piece);
    from = m.index + m[0].length;
  }
  const last = text.slice(from).trim();
  if (last) out.push(last);
  return out;
}

export function splitSummary(summary) {
  const text = plainWords(String(summary ?? '').replace(/\s+/g, ' '));
  if (!text) return { headline: '', rest: '' };
  const [headline, ...rest] = splitSentences(text);
  return { headline, rest: rest.join(' ') };
}

export function howSteps(how) {
  const raw = String(how ?? '').trim();
  if (!raw) return [];
  const lines = raw
    .split(/\r?\n+/)
    .map((l) => plainWords(l).replace(BULLET, ''))
    .filter(Boolean);
  if (lines.length > 1) return lines;
  const text = plainWords(raw);
  NUMBERED.lastIndex = 0;
  if ((text.match(NUMBERED) || []).length > 1 && /^\d{1,2}[.)]\s/.test(text)) {
    return text
      .split(NUMBERED)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return splitSentences(text);
}

/** Is this fix about titles and descriptions: what the Meta tags tab and the page rewrites hold. */
export function isMetaItem(item) {
  const ids = Array.isArray(item?.check_ids) ? item.check_ids : [];
  return ids.some((id) => META_CHECK.test(String(id))) || META_WORDS.test(String(item?.title || ''));
}

function itemsOf(list, group) {
  const seen = new Map();
  return (Array.isArray(list) ? list : [])
    .filter((it) => it && typeof it === 'object' && clean(it.title))
    .map((it, order) => {
      const title = clean(it.title);
      const base = `${group}:${title.toLowerCase()}`;
      const n = seen.get(base) || 0;
      seen.set(base, n + 1);
      return {
        id: n ? `${base}#${n + 1}` : base,
        group,
        order,
        title,
        why: plainWords(it.why),
        steps: howSteps(it.how),
        pages: (Array.isArray(it.pages) ? it.pages : []).filter((u) => typeof u === 'string' && u),
        impact: levelOf(it.impact),
        effort: levelOf(it.effort),
        meta: isMetaItem(it),
      };
    });
}

export function planItems(plan) {
  return { quick: itemsOf(plan?.quick_wins, 'quick'), steps: itemsOf(plan?.plan, 'plan') };
}

export const SORT_MODES = Object.freeze(['suggested', 'impact', 'effort']);
const cells = (level) => LEVEL_CELLS[level] || 2;

export function sortItems(items, mode) {
  const list = [...(Array.isArray(items) ? items : [])];
  if (mode === 'impact')
    return list.sort((a, b) => cells(b.impact) - cells(a.impact) || cells(a.effort) - cells(b.effort) || a.order - b.order);
  if (mode === 'effort')
    return list.sort((a, b) => cells(a.effort) - cells(b.effort) || cells(b.impact) - cells(a.impact) || a.order - b.order);
  return list.sort((a, b) => a.order - b.order);
}

export function progressOf(items, done) {
  const total = items.length;
  const count = items.filter((it) => done.has(it.id)).length;
  return { done: count, total, pct: total ? Math.round((count / total) * 100) : 0 };
}

export function primaryAction(quick, steps, done, rewrites = 0) {
  const all = [...quick, ...steps];
  if (!all.length) return rewrites > 0 ? { kind: 'rewrites', label: 'See the suggested titles and descriptions' } : null;
  const next = all.find((it) => !done.has(it.id));
  if (!next) return { kind: 'audit', label: 'Check your fixes with a new audit' };
  if (all.some((it) => done.has(it.id))) return { kind: 'item', id: next.id, label: 'Continue with the next fix' };
  return { kind: 'item', id: next.id, label: next.group === 'quick' ? 'Start with the first quick win' : 'Start with the first fix' };
}

export function fixBrief(item, { rewrites = [] } = {}) {
  const lines = [item.title];
  const levels = [item.impact ? `Impact: ${item.impact}` : null, item.effort ? `Effort: ${item.effort}` : null].filter(Boolean);
  if (levels.length) lines.push(`${levels.join('. ')}.`);
  if (item.why) lines.push('', 'Why it matters', item.why);
  if (item.steps.length) {
    lines.push('', 'How to do it');
    if (item.steps.length === 1) lines.push(item.steps[0]);
    else item.steps.forEach((s, i) => lines.push(`${i + 1}. ${s}`));
  }
  if (item.pages.length) lines.push('', item.pages.length === 1 ? 'Page' : 'Pages', ...item.pages);
  const suggested = item.meta ? (Array.isArray(rewrites) ? rewrites : []).filter((r) => r && item.pages.includes(r.url)) : [];
  if (suggested.length) {
    lines.push('', 'Suggested titles and descriptions');
    for (const r of suggested) {
      lines.push(pathOf(r.url));
      if (r.title) lines.push(`Title: ${r.title}`);
      if (r.description) lines.push(`Description: ${r.description}`);
    }
  }
  return lines.join('\n');
}

export function lengthNote(kind, text) {
  const count = String(text ?? '').trim().length;
  const range = TEXT_RANGE[kind] || TEXT_RANGE.title;
  if (!count) return { count, fit: 'empty' };
  if (count < range.min) return { count, fit: 'short' };
  if (count > range.max) return { count, fit: 'long' };
  return { count, fit: 'ok' };
}

// ── the reader's checklist, kept on this computer ─────────────────────────────────────────────────────────────────

export const DONE_PREFIX = 'orkosi.seo.plan-done.v1:';

export function browserStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

/** What names one plan: its generated_at, else the audit's finished_at or id. '' when the answer names no plan. */
export function planStamp(answer) {
  const stamp = answer?.action_plan?.generated_at || answer?.finished_at || answer?.audit_id;
  return stamp === null || stamp === undefined ? '' : String(stamp);
}

export function doneKey(siteId, stamp) {
  return `${DONE_PREFIX}${siteId}:${stamp || 'plan'}`;
}

export function readDone(siteId, stamp, store = browserStorage()) {
  if (!store) return [];
  try {
    const parsed = JSON.parse(store.getItem(doneKey(siteId, stamp)) || '[]');
    return Array.isArray(parsed) ? [...new Set(parsed.filter((id) => typeof id === 'string' && id))] : [];
  } catch {
    return [];
  }
}

/** Saves the ticks of this plan and forgets the ticks of this website's earlier audits. False when storage refused. */
export function writeDone(siteId, stamp, ids, store = browserStorage()) {
  if (!store) return false;
  const key = doneKey(siteId, stamp);
  try {
    const mine = `${DONE_PREFIX}${siteId}:`;
    const old = [];
    for (let i = 0; i < store.length; i += 1) {
      const k = store.key(i);
      if (k && k.startsWith(mine) && k !== key) old.push(k);
    }
    old.forEach((k) => store.removeItem(k));
    if (ids.length) store.setItem(key, JSON.stringify([...new Set(ids)]));
    else store.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function toggleId(ids, id) {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}
