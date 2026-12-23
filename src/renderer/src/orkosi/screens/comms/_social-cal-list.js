/**
 * _social-cal-list.js — the pure rules of the Posts list and of the coloured tags on posts (no React, no request):
 * the moment a row shows, the words of a post that waits for approval, the networks and the failed targets of a
 * post, what its row menu may do, and the tag filter (the website's `planning.js` and `tags/tags.js`).
 * Tested by test/social-cal-list.test.js.
 */

/** The statuses GET /posts filters by, in the order the website lists them. */
export const POST_STATUSES = ['draft', 'scheduled', 'publishing', 'published', 'partial', 'failed', 'cancelled'];

/** The moment a row shows: when it went out for a published post, else when it is due, else when it was written. */
export function shownTimeOf(post) {
  const went = ['published', 'partial'].includes(String(post?.status)) ? post.published_at : null;
  return went || post?.scheduled_at || post?.published_at || post?.created_at || null;
}

/**
 * The words in place of "Scheduled" for a post nobody sends until a person approves it; null when it is not waiting
 * (approved, or already past the point where approval matters).
 */
export function waitingStatusOf(post) {
  if (!post?.needs_approval || post.approval_status === 'approved') return null;
  if (!['draft', 'scheduled'].includes(String(post.status))) return null;
  return post.approval_status === 'changes_requested' ? 'Changes asked for' : 'Waits for your approval';
}

/** The networks a post goes to, once each: its targets when it has them, else the list it was written for. */
export function postNetworks(post) {
  const ids = (post?.targets || []).map((t) => t.platform).filter(Boolean);
  return [...new Set(ids.length ? ids : post?.platforms || [])];
}

/** The targets that did not go out: `[{ platform, error }]`, the error in the server's words or "failed". */
export function failedTargets(post) {
  return (post?.targets || [])
    .filter((t) => t.error || t.status === 'failed')
    .map((t) => ({ platform: t.platform, error: t.error || 'failed' }));
}

/**
 * What a post's row menu may do, in order: `publish` (also a failed, partial or cancelled post, so a partly
 * published one can go out again), `cancel`, `duplicate`, `delete`. A post being published right now is left alone.
 */
export function rowActions(post) {
  const status = String(post?.status || 'draft');
  const out = [];
  if (['draft', 'scheduled', 'failed', 'partial', 'cancelled'].includes(status)) out.push('publish');
  if (['scheduled', 'failed'].includes(status)) out.push('cancel');
  out.push('duplicate');
  if (status !== 'publishing') out.push('delete');
  return out;
}

/**
 * The rows a filter leaves: by network (one of `postNetworks`) and by tag (ANY of the picked tags, through the
 * `map` of GET /post-tags). Nothing picked passes everything. The status is the server's own filter.
 */
export function filterRows(rows, { network = '', tagIds = [], map = {} } = {}) {
  return (rows || []).filter((p) => (!network || postNetworks(p).includes(network)) && postMatchesTags(p.id, tagIds, map));
}

/** The networks the rows go to, once each and in order of first appearance: the choices of the network filter. */
export const networksOf = (rows) => [...new Set((rows || []).flatMap(postNetworks))];

// ── tags ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The colour keys GET /tags offers (`meta.colors`); the class of each dot is in social-cal.css. */
export const TAG_COLORS = ['blue', 'orange', 'green', 'yellow', 'pink', 'red', 'violet', 'grey'];
/** A key this build does not know (a newer server) is drawn grey, never unstyled. */
export const tagColorClass = (key) => `sc-tag-${TAG_COLORS.includes(key) ? key : 'grey'}`;

const idsOf = (postId, map) => {
  const ids = map?.[postId];
  return Array.isArray(ids) ? ids.map(Number) : [];
};

/**
 * The tags a post carries, in the order of `tags` (the list is sorted by name).
 * @param {number|string} postId
 * @param {Record<string, number[]>} map post id → tag ids (GET /post-tags)
 * @param {{ id: number, name: string, color: string }[]} tags
 */
export function tagsOfPost(postId, map, tags) {
  const ids = new Set(idsOf(postId, map));
  if (!ids.size) return [];
  return (tags || []).filter((tag) => ids.has(Number(tag.id)));
}

/** Does the post pass the tag filter? It does when it carries ANY of the picked tags; nothing picked passes all. */
export function postMatchesTags(postId, selectedTagIds, map) {
  const selected = (selectedTagIds || []).map(Number);
  if (!selected.length) return true;
  const ids = new Set(idsOf(postId, map));
  return selected.some((id) => ids.has(id));
}

/** The picked tags that still exist: a tag deleted while picked must not keep hiding every post. */
export function liveTagIds(selectedTagIds, tags) {
  const known = new Set((tags || []).map((tag) => Number(tag.id)));
  return (selectedTagIds || []).map(Number).filter((id) => known.has(id));
}

/** A list of ids with `id` added when it is missing and removed when it is there. */
export function toggleId(ids, id) {
  const list = (ids || []).map(Number);
  const n = Number(id);
  return list.includes(n) ? list.filter((x) => x !== n) : [...list, n];
}

/** The post ids worth asking GET /post-tags about: whole positive numbers, once each, in order. */
export const postIdsOf = (posts) =>
  [...new Set((posts || []).map((p) => Number(p?.id)).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);
