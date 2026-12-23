/**
 * _social-planning.js: the pure rules behind the composer (no React, no API), as the website's social/planning.js,
 * threadDelays.js and writing.js have them: what one network receives (its own text, the signature), how many
 * characters that is the way the network counts, the limits of a thread part, the waits before a part, the order
 * and alt text of media, and the body sent to POST /marketing/social/posts. Tested by test/social-compose.test.js.
 *
 * The API owns every limit: `capabilities` is GET /capabilities
 * (`{ platforms: { x: { comment, repost, thread, part_max_chars, part_max_media } }, max_parts, max_repeat_days, max_delay_minutes }`).
 */
import { PLATFORM_BY_ID, composeText, countChars, isVideoUrl, limitsOf, platformLabel } from './_social-platforms.js';
import { pruneOptions, optionsFromPost } from './_social-compose-rules.js';

/** How a post is sent: saved as a draft, at a chosen time, at the next posting time, or right away. */
export const TIMING = { DRAFT: 'draft', SCHEDULE: 'schedule', QUEUE: 'queue', NOW: 'now' };

export function normaliseMedia(m) {
  if (!m) return null;
  if (typeof m === 'string') return { type: isVideoUrl(m) ? 'video' : 'image', url: m };
  if (!m.url) return null;
  const out = { type: m.type === 'video' || (!m.type && isVideoUrl(m.url)) ? 'video' : 'image', url: m.url };
  if (m.alt) out.alt = m.alt;
  if (m.thumbnail_url) out.thumbnail_url = m.thumbnail_url;
  return out;
}

// ── What one network receives ─────────────────────────────────────────────────────────────────────────────────────

/** The signature a post carries on a set of accounts: 'none' switches it off, an id picks one, '' = each account's default. */
export function signatureBodyFor(signatures, choice, accountIds = []) {
  if (choice === 'none') return '';
  const list = signatures || [];
  if (choice) return list.find((s) => String(s.id) === String(choice))?.body || '';
  const ids = new Set(accountIds.map(Number));
  return list.find((s) => (s.default_account_ids || []).some((id) => ids.has(Number(id))))?.body || '';
}

/**
 * The text one network gets, as the publisher builds it: the text written for that network when there is one
 * (else the shared caption), the signature after a blank line, then link and hashtags.
 */
export function textForNetwork(post, platformId, { override = '', signature = '' } = {}) {
  const platform = PLATFORM_BY_ID[platformId] || null;
  const own = String(override || '').trim() ? String(override) : String(post.content || '');
  const sign = String(signature || '').trim();
  const content = sign ? (own.trim() ? `${own.trimEnd()}\n\n${sign}` : sign) : own;
  return composeText({ content, link_url: post.link_url || '', hashtags: post.hashtags || [] }, platform);
}

/** The media one network gets: its own list when one was set (an empty list = none), else the shared media. */
export function mediaForNetwork(media, mediaOverrides, platformId) {
  const own = mediaOverrides?.[platformId];
  return Array.isArray(own) ? own : media || [];
}

/** Characters used / allowed on one network, counted the way that network counts. */
export function networkCount(post, platformId, opts = {}) {
  const limit = limitsOf(platformId, opts.catalogue).maxChars ?? Infinity;
  const used = countChars(platformId, textForNetwork(post, platformId, opts));
  return { used, limit, over: used > limit };
}

/** One network of the post being written, in the shape the preview draws: its text and its media. */
export function previewNetwork(post, platformId, { override = '', signature = '', media = [], mediaOverrides } = {}) {
  return {
    platform: platformId,
    text: textForNetwork(post, platformId, { override, signature }),
    media: mediaForNetwork(media, mediaOverrides, platformId),
  };
}

// ── Threads and the first comment ─────────────────────────────────────────────────────────────────────────────────

const THREAD_MODE_TEXT = {
  reply: 'posted as a thread: each part answers the one before',
  comment: 'posted as comments under the post',
  none: 'not posted here: this network has no comments',
};
export const threadModeText = (mode) => THREAD_MODE_TEXT[mode] || THREAD_MODE_TEXT.none;

/** Networks of the post grouped by how they carry the parts: `{ reply: [...ids], comment: [...], none: [...] }`. */
export function threadModes(platformIds, capabilities) {
  const out = { reply: [], comment: [], none: [] };
  for (const id of platformIds) out[capabilities?.platforms?.[id]?.thread || 'none'].push(id);
  return out;
}

/** Why a part (or the first comment) cannot go out on the selected networks: one line per network over its limit. */
export function partProblems(text, platformIds, capabilities) {
  const out = [];
  for (const id of platformIds) {
    const cap = capabilities?.platforms?.[id];
    if (!cap || cap.thread === 'none' || !cap.part_max_chars) continue;
    const used = countChars(id, String(text || ''));
    if (used > cap.part_max_chars) out.push(`${platformLabel(id)}: ${used} of ${cap.part_max_chars} characters`);
  }
  return out;
}

/** The tightest part limit among the selected networks that carry parts (null when none does). */
export function tightestPartLimit(platformIds, capabilities) {
  const limits = platformIds
    .map((id) => capabilities?.platforms?.[id])
    .filter((cap) => cap && cap.thread !== 'none' && cap.part_max_chars)
    .map((cap) => cap.part_max_chars);
  return limits.length ? Math.min(...limits) : null;
}

export const emptyPart = () => ({ text: '', media: [] });
const partIsEmpty = (part) => !String(part?.text || '').trim() && !(part?.media || []).length;

// ── The wait before a part or the first comment ───────────────────────────────────────────────────────────────────

/** The waits the composer offers, in minutes. */
export const DELAY_CHOICES = [0, 1, 2, 5, 10, 15, 30, 60, 120];

/** A wait as whole minutes; anything else is "right away". */
export function cleanDelay(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : 0;
}
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "Right away", "5 minutes", "1 hour", "1 hour 30 minutes". */
export function delayLabel(minutes) {
  const n = cleanDelay(minutes);
  if (n === 0) return 'Right away';
  const hours = Math.floor(n / 60);
  const rest = n % 60;
  return [hours ? plural(hours, 'hour') : '', rest ? plural(rest, 'minute') : ''].filter(Boolean).join(' ');
}

/**
 * The choices of a "Wait before sending" select: the offered waits no longer than the API allows (`maxMinutes`),
 * plus the wait the item already has when it is not one of them, so opening a post never changes its wait.
 */
export function delayOptions(maxMinutes, current = 0) {
  const max = cleanDelay(maxMinutes);
  const offered = DELAY_CHOICES.filter((minutes) => !max || minutes <= max);
  const now = cleanDelay(current);
  const all = offered.includes(now) ? offered : [...offered, now].sort((a, b) => a - b);
  return all.map((minutes) => ({ value: minutes, label: delayLabel(minutes) }));
}

export const FIRST_COMMENT_WAIT_HELP = 'Counted from the moment your post is published. It does not hold back the thread.';
export const partWaitHelp = (index) =>
  index === 0 ? 'Counted from the moment your post is published.' : `Counted from the moment part ${index + 1} is posted.`;

/** A wait under `key`, only when there is one (0 or nothing = right away). */
const waitOf = (minutes, key) => (cleanDelay(minutes) ? { [key]: cleanDelay(minutes) } : {});

// ── Media: order and alt text ─────────────────────────────────────────────────────────────────────────────────────

/** The list with the item at `from` moved to `to`; the same list when either place does not exist. */
export function moveItem(list, from, to) {
  const items = list || [];
  const inRange = (i) => Number.isInteger(i) && i >= 0 && i < items.length;
  if (!inRange(from) || !inRange(to) || from === to) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** The longest alt text the API keeps. */
export const ALT_MAX = 500;

/** The media list with the alt text of one item set; an empty text takes the alt off the item. */
export function setAlt(list, url, alt) {
  const text = String(alt ?? '').slice(0, ALT_MAX);
  return (list || []).map((item) => {
    if (item.url !== url) return item;
    const next = { ...item };
    delete next.alt;
    if (text) next.alt = text;
    return next;
  });
}

/** The networks whose publisher sends a picture's alt text with the post (the website's writing.js list). */
export const ALT_TEXT_NETWORKS = ['facebook', 'linkedin', 'bluesky', 'threads', 'pinterest', 'slack', 'mastodon', 'lemmy'];

/** "Facebook Page, LinkedIn, … and Mastodon". */
export function altTextNetworkNames(ids = ALT_TEXT_NETWORKS) {
  const names = ids.map(platformLabel);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '';
}

// ── The body of POST /posts ───────────────────────────────────────────────────────────────────────────────────────

/**
 * @param {object} draft  the composer's state: content, link, hashtags (array), media, platforms, accountIds,
 *   parts, firstComment, firstCommentDelay, overrides ({ [platform]: text }), mediaOverrides ({ [platform]: media[] },
 *   an empty list = no media on that network), signature ('' | 'none' | id), timing, when (local datetime string),
 *   repeatDays, repeatUntil (yyyy-mm-dd), needsApproval, tagIds, networkOptions, productSlug
 */
export function buildPostBody(draft) {
  const platforms = draft.platforms || [];
  const parts = (draft.parts || [])
    .filter((p) => !partIsEmpty(p))
    .map((p) => ({ text: p.text.trim(), media: p.media || [], ...waitOf(p.delayMinutes, 'delay_minutes') }));
  const overrides = {};
  for (const id of platforms) {
    const text = String(draft.overrides?.[id] || '');
    const ownMedia = draft.mediaOverrides?.[id];
    if (text.trim()) overrides[id] = { content: text };
    if (Array.isArray(ownMedia)) overrides[id] = { ...overrides[id], media: ownMedia };
  }
  const body = {
    content: String(draft.content || '').trim(),
    media: draft.media || [],
    link_url: String(draft.link || '').trim() || undefined,
    hashtags: (draft.hashtags || []).map((h) => String(h).replace(/^#/, '')),
    platforms,
    product_slug: draft.productSlug || undefined,
  };
  if (draft.accountIds?.length) body.account_ids = draft.accountIds;
  if (parts.length) body.thread_parts = parts;
  if (String(draft.firstComment || '').trim()) body.first_comment = draft.firstComment.trim();
  if (body.first_comment) body.first_comment_delay_minutes = cleanDelay(draft.firstCommentDelay);
  if (Object.keys(overrides).length) body.network_overrides = overrides;
  if (draft.signature === 'none') body.signature_off = true;
  else if (draft.signature) body.signature_id = Number(draft.signature);
  if (draft.needsApproval) body.needs_approval = true;
  if (draft.tagIds?.length) body.tag_ids = draft.tagIds.map(Number);
  const networkOptions = pruneOptions(draft.networkOptions, platforms);
  if (Object.keys(networkOptions).length) body.network_options = networkOptions;

  // a post that needs approval is never published right away: it is kept, and goes out once approved
  const timing = draft.needsApproval && draft.timing === TIMING.NOW ? TIMING.DRAFT : draft.timing;
  if (timing === TIMING.NOW) body.publish_now = true;
  else if (timing === TIMING.QUEUE) body.add_to_queue = true;
  else if (timing === TIMING.SCHEDULE && draft.when) body.scheduled_at = new Date(draft.when).toISOString();

  // a repeat needs a moment to count from: a scheduled, queued or published post, never a draft
  const repeatDays = Number(draft.repeatDays);
  if (Number.isInteger(repeatDays) && repeatDays > 0 && timing !== TIMING.DRAFT) {
    body.repeat_every_days = repeatDays;
    if (draft.repeatUntil) body.repeat_until = new Date(`${draft.repeatUntil}T23:59:59`).toISOString();
  }
  return body;
}

/** The composer's state for a post being changed or duplicated (its thread, first comment, text per network, signature). */
export function draftFromPost(post) {
  const overrides = {};
  const mediaOverrides = {};
  for (const [id, value] of Object.entries(post?.network_overrides || {})) {
    if (value?.content) overrides[id] = value.content;
    if (Array.isArray(value?.media)) mediaOverrides[id] = value.media.map(normaliseMedia).filter(Boolean);
  }
  return {
    content: post?.content || '',
    link: post?.link_url || '',
    hashtags: post?.hashtags || [],
    media: (post?.media || []).map(normaliseMedia).filter(Boolean),
    parts: (post?.thread_parts || []).map((p) => ({
      text: p.text || '',
      media: (p.media || []).map(normaliseMedia).filter(Boolean),
      ...waitOf(p.delay_minutes, 'delayMinutes'),
    })),
    firstComment: post?.first_comment || '',
    ...waitOf(post?.first_comment ? post.first_comment_delay_minutes : 0, 'firstCommentDelay'),
    overrides,
    mediaOverrides,
    signature: post?.signature_off ? 'none' : post?.signature_id ? String(post.signature_id) : '',
    needsApproval: Boolean(post?.needs_approval),
    repeatDays: post?.repeat_every_days ? String(post.repeat_every_days) : '',
    repeatUntil: post?.repeat_until ? String(post.repeat_until).slice(0, 10) : '',
    ...(post?.network_options ? { networkOptions: optionsFromPost(post) } : {}),
  };
}

// ── Account sets and accounts ─────────────────────────────────────────────────────────────────────────────────────

/**
 * Picking a saved set: the networks of its accounts that are still connected, those accounts, and its caption
 * template when the caption is still empty (a caption already written is never replaced).
 */
export function applyAccountSet(set, accounts, currentContent = '') {
  const active = (accounts || []).filter((a) => !a.status || a.status === 'active');
  const byId = new Map(active.map((a) => [Number(a.id), a]));
  const picked = (set?.account_ids || []).map((id) => byId.get(Number(id))).filter(Boolean);
  const missing = (set?.account_ids || []).length - picked.length;
  return {
    platforms: [...new Set(picked.map((a) => a.platform))],
    accountIds: picked.map((a) => Number(a.id)),
    content: String(currentContent || '').trim() ? currentContent : set?.caption_template || currentContent || '',
    missing,
  };
}

/**
 * The accounts a post goes to once some are pinned: for each selected network the pinned accounts of that network,
 * else its first connected account. Undefined when nothing is pinned (the API then picks the first connected
 * account of each network itself).
 */
export function accountIdsForPlatforms(accounts, platforms, pinnedIds) {
  if (!pinnedIds?.length) return undefined;
  const active = (accounts || []).filter((a) => !a.status || a.status === 'active');
  const pinned = new Set(pinnedIds.map(Number));
  const out = [];
  for (const platform of platforms || []) {
    const ofPlatform = active.filter((a) => a.platform === platform);
    const chosen = ofPlatform.filter((a) => pinned.has(Number(a.id)));
    for (const a of chosen.length ? chosen : ofPlatform.slice(0, 1)) out.push(Number(a.id));
  }
  return out.length ? out : undefined;
}

/**
 * What happened on each network after "Publish now", from the targets the server answered: one line per network,
 * and whether every one went out. `{ lines: ['Facebook Page: published', 'X: refused: …'], ok, failed }`.
 */
export function publishOutcome(targets = []) {
  const lines = [];
  let failed = 0;
  for (const t of targets) {
    const name = platformLabel(t.platform);
    if (t.status === 'published') lines.push(`${name}: published.`);
    else if (t.status === 'failed') {
      failed += 1;
      lines.push(`${name} refused it${t.error ? `: ${t.error}` : '.'}`);
    } else lines.push(`${name}: ${String(t.status || 'waiting').replace(/_/g, ' ')}.`);
  }
  return { lines, failed, ok: targets.length > 0 && failed === 0 };
}
