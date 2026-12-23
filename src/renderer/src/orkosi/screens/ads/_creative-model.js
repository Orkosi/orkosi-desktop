/**
 * _creative-model.js — what the Creatives tab decides without React: a creative's frame, whether it is a video, the
 * families (one creative in several formats, the children carrying `parent_id`), how the ads of a family stand on
 * Meta, and the short words on a card. Ported from the website (CreativesGallery.jsx, ad-launch.js,
 * ad-copy-model.js). No JSX: a test reads it with plain Node (test/ads-a-model.test.js).
 */

/** A creative's frame in words: the ratio people know it by. */
export const FORMAT_LABEL = Object.freeze({ square: '1:1', portrait: '9:16', landscape: '16:9' });

/** The format of a row, square when it names none. */
export const formatOf = (creative) => (FORMAT_LABEL[creative?.format] ? creative.format : 'square');

/** @param {{ kind?: string|null, video_url?: string|null } | null | undefined} creative */
export const isVideoCreative = (creative) => creative?.kind === 'video' && Boolean(creative.video_url);

/** The name a creative is known by. */
export const creativeLabel = (creative) => String(creative?.headline || creative?.name || `Creative #${creative?.id}`).trim();

/**
 * The rows grouped into families: a master (no parent, or a parent not in the list) with its other formats, the
 * newest family first.
 * @returns {{ master: object, children: object[] }[]}
 */
export function groupFamilies(items) {
  const rows = items || [];
  const byId = new Map(rows.map((c) => [String(c.id), c]));
  const families = new Map();
  for (const c of rows) {
    const masterId = c.parent_id && byId.has(String(c.parent_id)) ? String(c.parent_id) : String(c.id);
    if (!families.has(masterId)) families.set(masterId, { master: byId.get(masterId) || c, children: [] });
    if (masterId !== String(c.id)) families.get(masterId).children.push(c);
  }
  return [...families.values()].sort((a, b) => new Date(b.master.created_at || 0) - new Date(a.master.created_at || 0));
}

/** The ads of a creative on Meta, every format together: `{ on_network, behind, refused, campaigns }`. */
export function adsOfFamily(formats) {
  const out = { on_network: 0, behind: 0, refused: 0, campaigns: 0 };
  for (const c of formats || []) {
    out.on_network += Number(c?.ads?.on_network) || 0;
    out.behind += Number(c?.ads?.behind) || 0;
    out.refused += Number(c?.ads?.refused) || 0;
    out.campaigns = Math.max(out.campaigns, Number(c?.ads?.campaigns) || 0);
  }
  return out;
}

/** "SIGN_UP" → "Sign up", as the button reads; "NO_BUTTON" → "No button". */
export function ctaLabel(cta) {
  if (!cta) return '';
  if (cta === 'NO_BUTTON') return 'No button';
  const words = String(cta).replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * The short words on a card, each `{ id, words, tone }`: what the creative is (a video, its template), how it was
 * made (its angle, the picture's maker), and how its ads stand on Meta.
 */
export function badgesOf(master, all = [master]) {
  const out = [];
  const shownVideo = all.some(isVideoCreative);
  if (shownVideo) out.push({ id: 'video', words: 'Video', tone: 'info' });
  if (master?.template) out.push({ id: 'template', words: String(master.template).replace(/_/g, ' '), tone: 'muted' });
  if (master?.generation_meta?.angle) out.push({ id: 'angle', words: String(master.generation_meta.angle), tone: 'muted' });
  if (master?.generation_meta?.image?.provider)
    out.push({ id: 'provider', words: String(master.generation_meta.image.provider), tone: 'muted' });
  const onMeta = adsOfFamily(all);
  if (onMeta.on_network > 0)
    out.push({ id: 'on-meta', words: `${onMeta.on_network} ${onMeta.on_network === 1 ? 'ad' : 'ads'} on Meta`, tone: 'ok' });
  if (onMeta.behind > 0) out.push({ id: 'behind', words: `${onMeta.behind} showing an earlier version`, tone: 'warn' });
  if (onMeta.refused > 0) out.push({ id: 'refused', words: `${onMeta.refused} refused by Meta`, tone: 'bad' });
  const refs = Array.isArray(master?.reference_image_urls) ? master.reference_image_urls.length : 0;
  if (refs > 0) out.push({ id: 'refs', words: `${refs} reference ${refs === 1 ? 'photo' : 'photos'}`, tone: 'muted' });
  return out;
}

/** What is under a frame that has no picture: the maker's own refusal, or that none was made. */
export const noPictureWords = (creative) => (creative?.generation_meta?.image_error ? 'The picture could not be made' : 'No picture yet');
