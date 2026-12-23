/**
 * _briefs.js — the brief the app writes for the person, so a picture or a clip starts from one press: sentences filled
 * from the brand kit and the product's own words (`idea_seed` of the options), and the looks a brief can be sent in.
 * The sentences are the website's (its one-click page and its templates), word for word: the server reads the look's
 * sentence back out of the brief, and a piece made here must be the piece made there.
 */

const word = (v, fallback = '') =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim() || fallback;
/** A phrase without its closing punctuation: the sentence it is written into sets its own. */
const bare = (s) => String(s || '').replace(/[\s.!?,;:]+$/, '');
const lead = (s) => {
  const t = bare(s).trim();
  return t ? t[0].toUpperCase() + t.slice(1) : t;
};
export const clip = (s, n) => {
  const t = String(s || '').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};
/** No doubled stop where a customer's own sentence ended with one. */
const tidy = (text) =>
  String(text || '')
    .replace(/([!?])\s*\.(?!\.)/g, '$1')
    .replace(/(?<!\.)\.\s*\.(?!\.)/g, '.')
    .replace(/,\s*([,.])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

/** The pieces every brief is written from; each falls back to a plain phrase so the sentence still reads. */
export function seedWords(seed) {
  const brand = seed?.brand || {};
  const product = seed?.product || {};
  const name = word(product.name, word(brand.name, 'the product'));
  const tagline = bare(word(product.tagline, word(brand.tagline)));
  const features = (Array.isArray(product.features) ? product.features : []).map((f) => bare(word(f))).filter(Boolean);
  const { primary, accent } = brand.palette || {};
  const look = word(brand.look);
  return {
    name,
    tagline,
    audience: bare(word(product.audience, 'the people it is for')),
    differentiator: bare(word(product.differentiator, word(tagline, word(product.description)))),
    feature: features[0] || tagline || `what ${name} does`,
    feature2: features[1] || features[0] || `how ${name} works`,
    colours: primary ? `in the brand colours ${primary}${accent && accent !== primary ? ` and ${accent}` : ''}` : 'in the brand colours',
    tone: bare(word(brand.tone, 'calm and confident')),
    look: look ? `in the ${look} look` : '',
    description: bare(word(product.description, tagline || `${name}, a ${word(product.category, 'product')}`)),
  };
}

const VIDEO = {
  product_case: (w) => `${w.name} on a laptop and a phone, ${w.colours}. Open on the product, show ${w.feature}, end on the name.`,
  showcase: (w) => `${w.name}: ${bare(w.tagline || w.description)}. Show ${w.feature}, then ${w.feature2}, then the call to action.`,
  reel: (w) => `One slow push-in on ${w.feature} for ${w.name}, ${w.colours}, ${w.tone} mood, one movement, loops cleanly.`,
  explain: (w) =>
    `The problem ${w.audience} have. ${w.name} answers it: ${w.differentiator}. Two benefits: ${w.feature}; ${w.feature2}. Proof, then the result.`,
  brand_story: (w) =>
    `Why ${w.name} exists: ${w.differentiator}. For ${w.audience}. ${lead(w.tone)} tone, ${[w.look, w.colours].filter(Boolean).join(', ')}, the name at the end.`,
  custom: () => '',
};
const IMAGE = {
  product_case: (w) => `${w.name} on a laptop screen on a real desk, ${w.colours}, soft daylight, ${w.feature} visible.`,
  showcase: (w) =>
    `The big picture behind ${w.name}'s headline: ${bare(w.tagline || w.description)}, ${w.colours}, room for the words on the left.`,
  reel: (w) => `One idea for ${w.name} as a square post and a story: ${w.feature}, ${w.colours}, ${w.tone} mood, bold and readable small.`,
  explain: (w) => `An illustration of ${w.feature} for ${w.name}, ${w.colours}, simple shapes, no text.`,
  brand_story: (w) =>
    `What ${w.name} stands for: ${w.differentiator}. ${lead(w.tone)} feel, ${[w.look, w.colours].filter(Boolean).join(', ')}, one strong visual.`,
  custom: () => '',
};
/** The kinds of piece no goal stands for (Create for my brand and the templates open the page on them). */
const BY_USE_CASE = {
  og_thumbnail: (w) =>
    `A link preview for ${w.name}: one strong visual of ${w.feature}, ${w.colours}, flat background, the left half empty for the title. No small details.`,
  email_header: (w) =>
    `A wide header banner for ${w.name} e-mails: ${w.feature2}, abstract and light, ${w.colours}, nothing touching the edges, no text.`,
  app_walkthrough: (w) => `Walk through ${w.name}: the promise on the home page, ${w.feature}, what it costs, and the call to action.`,
};

/** The brief of a goal (or of a kind of piece no goal stands for), '' for Custom: that one is the person's own. */
export function briefFor(kind, goal, useCase, seed) {
  const w = seedWords(seed);
  if (useCase && useCase.id !== goal?.use_case && BY_USE_CASE[useCase.id]) return tidy(BY_USE_CASE[useCase.id](w));
  const write = (kind === 'video' ? VIDEO : IMAGE)[goal?.id || 'custom'];
  if (write) return clip(tidy(write(w)), 600);
  // (a goal the server adds later still gets a brief about this product, never an empty one)
  return clip(tidy(`${goal.label} for ${w.name}: ${bare(w.tagline || w.description)}. ${lead(w.feature)}, ${w.colours}.`), 600);
}

/** The looks of the website's gallery: what a tile says, and the words the server knows each by. */
export const LOOKS = [
  {
    id: 'clean',
    label: 'Clean',
    short: 'Calm and simple. The product has room to breathe.',
    words: 'clean, minimal, generous white space, one accent colour',
    motion: 'calm',
  },
  {
    id: 'bold',
    label: 'Bold',
    short: 'Loud and direct. Made to stop the scroll.',
    words: 'bold, full-bleed brand colour, the subject large and close, high contrast',
    motion: 'dynamic',
  },
  {
    id: 'cinematic',
    label: 'Cinematic',
    short: 'Moody and premium, like a film still.',
    words: 'cinematic, dark background, shallow depth of field, soft directional light, slow movement',
    still: 'cinematic, dark background, shallow depth of field, soft directional light, framed like a film still',
    motion: 'cinematic',
  },
  {
    id: 'playful',
    label: 'Playful',
    short: 'Friendly and light-hearted.',
    words: 'playful, rounded shapes, bright accent, gentle bounce, friendly',
    still: 'playful, rounded shapes, bright accent, light uneven layout, friendly',
    motion: 'dynamic',
  },
];
export const lookOf = (id) => LOOKS.find((l) => l.id === id) || null;

/** What the person asked for, without the look's sentence `withLook` puts behind it. */
export function askedWords(prompt) {
  const text = String(prompt || '').trim();
  const look = LOOKS.find((l) => [l.words, l.still].some((w) => w && text.endsWith(` Style: ${w}.`)));
  return look ? text.slice(0, text.lastIndexOf(' Style: ')) : text;
}

/** The brief as it is sent: the person's words, then the look in the one sentence the server recognises. */
export function withLook(kind, brief, lookId) {
  const look = lookOf(lookId);
  const text = String(brief || '').trim();
  if (!look || !text) return text;
  return `${text} Style: ${(kind === 'image' && look.still) || look.words}.`;
}

/**
 * Why no look applies: a video made from the live site is the customer's own pages ('site'), and one that shows the
 * product's own screen must not repaint it ('screen'). Null when the look reaches the result.
 */
export function lookSkipped(useCase) {
  if (!useCase) return null;
  if (useCase.compose === true || useCase.capture === true) return 'site';
  return useCase.look === false ? 'screen' : null;
}

/** The shapes a piece can be made in, as a person reads them. */
const FORMATS = {
  hero: ['16:9', 'Wide', 'Websites and slides'],
  square: ['1:1', 'Square', 'Feed posts'],
  ad_portrait: ['4:5', 'Portrait', 'Instagram and Facebook feed'],
  story: ['9:16', 'Vertical', 'Stories and Reels'],
  ad_landscape: ['1.91:1', 'Wide ad', 'Feed and display ads'],
  og: ['1.91:1', 'Link preview', 'Wherever your link is shared'],
  email_header: ['3:1', 'Banner', 'The top of an e-mail'],
  landscape: ['16:9', 'Wide', 'Websites and YouTube'],
  portrait: ['9:16', 'Vertical', 'Reels, TikTok and Shorts'],
};
export function formatOf(id, label = '') {
  const [ratio, name, hint] = FORMATS[id] || ['', label || id, ''];
  return { id, ratio, label: name, hint };
}
