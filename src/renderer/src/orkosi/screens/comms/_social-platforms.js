/**
 * _social-platforms.js: what each social network takes in a post, as the website's social/platforms.js has it
 * (a mirror of the publisher's PLATFORM_LIMITS; the API is the source of truth and checks again). No React here, so
 * test/social-compose.test.js reads it with plain Node.
 *
 *   id · label · limit (chars) · maxMedia · requiresMedia · requiresVideo · noVideo
 *   linkInText: false = the network has its own link field, so the link does not count as text
 *   hashtagsCountTowardsLimit: false = the network keeps hashtags apart from the text
 */

/** What a network is unless its row says otherwise: text alone posts, hashtags count. */
const DEFAULTS = { requiresMedia: false, requiresVideo: false, noVideo: false, hashtagsCountTowardsLimit: true };
const platform = (row) => ({ ...DEFAULTS, ...row });

export const PLATFORMS = [
  platform({ id: 'instagram', label: 'Instagram', limit: 2200, maxMedia: 10, requiresMedia: true }),
  platform({ id: 'x', label: 'X', limit: 280, maxMedia: 4 }),
  platform({ id: 'tiktok', label: 'TikTok', limit: 2200, maxMedia: 1, requiresMedia: true, requiresVideo: true }),
  platform({ id: 'facebook', label: 'Facebook Page', limit: 63206, maxMedia: 10, hashtagsCountTowardsLimit: false }),
  platform({ id: 'linkedin', label: 'LinkedIn', limit: 3000, maxMedia: 9, noVideo: true }),
  platform({ id: 'bluesky', label: 'Bluesky', limit: 300, maxMedia: 4, noVideo: true }),
  platform({ id: 'threads', label: 'Threads', limit: 500, maxMedia: 20 }),
  platform({ id: 'pinterest', label: 'Pinterest', limit: 800, maxMedia: 5, requiresMedia: true, noVideo: true, linkInText: false }),
  platform({ id: 'youtube', label: 'YouTube', limit: 5000, maxMedia: 1, requiresMedia: true, requiresVideo: true }),
  platform({ id: 'google_business', label: 'Google Business Profile', limit: 1500, maxMedia: 1, noVideo: true, linkInText: false }),
  platform({ id: 'telegram', label: 'Telegram', limit: 4096, maxMedia: 10 }),
  platform({ id: 'discord', label: 'Discord', limit: 2000, maxMedia: 10 }),
  platform({ id: 'slack', label: 'Slack', limit: 3000, maxMedia: 10 }),
  platform({
    id: 'reddit',
    label: 'Reddit',
    limit: 40000,
    maxMedia: 20,
    noVideo: true,
    linkInText: false,
    hashtagsCountTowardsLimit: false,
  }),
  platform({ id: 'mastodon', label: 'Mastodon', limit: 500, maxMedia: 4 }),
  platform({ id: 'devto', label: 'DEV Community', limit: 200000, maxMedia: 1, noVideo: true, hashtagsCountTowardsLimit: false }),
  platform({ id: 'hashnode', label: 'Hashnode', limit: 90000, maxMedia: 1, noVideo: true, hashtagsCountTowardsLimit: false }),
  platform({ id: 'lemmy', label: 'Lemmy', limit: 50000, maxMedia: 1, noVideo: true, linkInText: false, hashtagsCountTowardsLimit: false }),
  platform({ id: 'snapchat', label: 'Snapchat', limit: 160, maxMedia: 1, requiresMedia: true, linkInText: false }),
];

export const PLATFORM_BY_ID = Object.fromEntries(PLATFORMS.map((p) => [p.id, p]));

export function platformLabel(id) {
  return PLATFORM_BY_ID[id]?.label || String(id || '');
}

/**
 * The limits of a network: the server's own row when the catalogue (GET /platforms) carries one, else the
 * table above. `{ maxChars, maxMedia, requiresMedia, requiresVideo, noVideo }`.
 */
export function limitsOf(id, catalogue = []) {
  const own = catalogue.find?.((p) => p.id === id)?.limits;
  const table = PLATFORM_BY_ID[id];
  return {
    maxChars: own?.maxChars ?? table?.limit ?? null,
    maxMedia: own?.maxMedia ?? table?.maxMedia ?? null,
    requiresMedia: own?.requiresMedia ?? table?.requiresMedia ?? false,
    requiresVideo: own?.requiresVideo ?? table?.requiresVideo ?? false,
    noVideo: own?.noVideo ?? table?.noVideo ?? false,
  };
}

export function isVideoUrl(url) {
  return /\.(mp4|mov|webm|m4v)(\?|$)/i.test(String(url || ''));
}

/**
 * Text as it will be published: content + link + hashtags. With a `platform` whose link has its own
 * field (Pinterest, Google Business Profile) the link is left out, as the publisher does.
 */
export function composeText({ content = '', link_url = '', hashtags = [] }, platform = null) {
  const parts = [content.trim()];
  if (link_url?.trim() && platform?.linkInText !== false) parts.push(link_url.trim());
  if (hashtags?.length) parts.push(hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' '));
  return parts.filter(Boolean).join('\n\n');
}

const THREADS_EMOJI = /\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|\u200D|\uFE0F/u;
const utf8 = new TextEncoder();

/**
 * X and Mastodon count every URL as 23 characters regardless of length. Threads counts one per character and an
 * emoji by its UTF-8 bytes (up to 4), the same rule as the publisher. Hashnode limits the size of the whole
 * article in bytes, so its count is the bytes of the text.
 */
export function countChars(platformId, text) {
  if (platformId === 'x' || platformId === 'mastodon') {
    return text.replace(/https?:\/\/\S+/g, 'x'.repeat(23)).length;
  }
  if (platformId === 'hashnode') return utf8.encode(text).length;
  if (platformId === 'threads') {
    let n = 0;
    for (const ch of text) n += THREADS_EMOJI.test(ch) ? utf8.encode(ch).length : 1;
    return n;
  }
  return text.length;
}

/** Networks where a video is the only attachment of its post. */
const VIDEO_ALONE = new Set(['x', 'facebook', 'mastodon']);

/** Client-side mirror of the publisher's validateForPlatform (the API is the source of truth). */
export function mediaIssues(platformId, media = [], catalogue = []) {
  if (!PLATFORM_BY_ID[platformId] && !catalogue.find?.((p) => p.id === platformId)) return [];
  const p = limitsOf(platformId, catalogue);
  const items = media.filter(Boolean);
  const videos = items.filter((m) => (typeof m === 'string' ? isVideoUrl(m) : m.type === 'video'));
  const out = [];
  if (p.requiresMedia && !items.length) out.push('needs at least one image or video');
  if (p.requiresVideo && !videos.length) out.push('needs a video');
  if (p.noVideo && videos.length) out.push('does not accept video yet (images and links only)');
  if (p.maxMedia && items.length > p.maxMedia) out.push(`accepts at most ${p.maxMedia} media items`);
  if (VIDEO_ALONE.has(platformId) && videos.length && items.length > 1) out.push('cannot combine a video with other media');
  return out;
}
