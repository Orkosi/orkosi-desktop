/**
 * r2-brand-everywhere-model.js — what the "Your brand, everywhere" tiles of the Brand kit say, in pure functions:
 * which piece of the showcase is the product's own, the ink that reads on the kit's colour, and the words of a tile.
 * The showcase is the server's (`GET /api/customer-apps/:app/brand/showcase`: `{ image, video, converts }`, each
 * `{ kind, src, poster, width, height, source, made_at }` or null).
 */

/** The three tools, in the order of the website, with their page in the app and their words. */
export const TOOLS = Object.freeze([
  {
    id: 'converts',
    label: 'Creative that converts',
    page: 'brand-converts',
    icon: 'megaphone',
    pitch: 'Short ads and clips, hook to call to action, in your look.',
    empty: 'No ad made yet',
    first: 'Make the first ad',
  },
  {
    id: 'image',
    label: 'Image generation',
    page: 'image-generation',
    icon: 'image',
    pitch: 'Heroes, posts, ads and e-mail headers from an idea.',
    empty: 'No picture made yet',
    first: 'Make the first picture',
  },
  {
    id: 'video',
    label: 'Video generation',
    page: 'video-generation',
    icon: 'clapperboard',
    pitch: 'Explainers, demos and social clips from an idea.',
    empty: 'No clip made yet',
    first: 'Make the first clip',
  },
]);

/**
 * The product's own piece made with a tool: the showcase's item with a picture, unless it was drawn from the kit
 * itself (a social card is not what the tool makes). Null when there is none.
 */
export function ownPiece(showcase, toolId) {
  const item = showcase && typeof showcase === 'object' ? showcase[toolId] : null;
  if (!item || !item.src || item.source === 'kit') return null;
  return item;
}

/** A piece at least as wide as it is tall fills its tile; a square or tall one is shown whole. */
export const fitOfPiece = (item) => (item?.width && item?.height && item.width <= item.height ? 'contain' : 'cover');

/** The ink that reads on a colour: dark on a light ground, light on a dark one; empty when the colour is not one. */
export function inkFor(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return '';
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.4 ? '#111111' : '#ffffff';
}

/** The badges of the kit tile: the primary colour, the heading face and the social look, each only when known. */
export function kitBadges(brand) {
  const out = [];
  const primary = brand?.colors?.primary;
  if (/^#[0-9a-f]{6}$/i.test(String(primary || ''))) out.push({ id: 'primary', words: String(primary).toUpperCase(), colour: primary });
  const heading = brand?.typography?.heading || brand?.font;
  if (heading) out.push({ id: 'heading', words: String(heading) });
  const look = brand?.social?.label;
  if (look) out.push({ id: 'look', words: String(look) });
  return out;
}
