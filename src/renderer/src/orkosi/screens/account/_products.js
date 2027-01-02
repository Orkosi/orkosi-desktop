/**
 * _products.js — what starting a product sends, in one place: the answers as the website's own start keeps them (so a
 * start left half way opens there too), the launch itself, and the words of how it is paid.
 */
/** The two colours and the typeface a product starts with when nobody picked one (the website's own first values). */
export const START = { primary: '#B45309', accent: '#10B981', font: 'Inter' };
const REVIEW_STEP = 6; // the last of the website's seven steps, where a saved start opens again
const STEPS_VERSION = 4;
export const DESCRIPTION = { min: 12, max: 1000 };
export const OWN_SITE = 'I own or am authorised to use this website and its content';

const HEX = /^#[0-9a-f]{6}$/i;
export const hexOr = (value, or) => (HEX.test(String(value || '')) ? String(value) : or);
export const clip = (text, most) =>
  String(text || '')
    .trim()
    .slice(0, most);
const CATEGORY = { saas: 'saas', informational: 'agency', shopify: 'ecommerce' };

/** The answers of a start: what the review shows and lets the person change. */
export const answersOf = (from = {}) => ({
  country: '',
  language: '',
  goals: ['hosting'],
  preset: '',
  layout: '',
  name: '',
  tagline: '',
  description: '',
  audience: '',
  category: '',
  type: '',
  typeSource: null,
  primary: START.primary,
  accent: START.accent,
  headingFont: START.font,
  bodyFont: START.font,
  logoUrl: null,
  brandId: '',
  importId: null,
  sourceUrl: '',
  cloneMode: null,
  ...from,
});

export const GOALS = {
  hosting: 'Website and hosting',
  seo: 'SEO',
  blog: 'Blog',
  social: 'Social media',
  ads: 'Ads',
  email: 'Email',
  phone: 'Phone',
  radar: 'Brand radar',
};
export const LANGUAGES = {
  en: 'English',
  pt: 'European Portuguese (pt-PT)',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  it: 'Italian',
  nl: 'Dutch',
};

export const marketOf = (a, catalogue) => {
  const rows = catalogue?.markets || [];
  return rows.find((row) => row.code === a.country) || rows.find((row) => row.code === catalogue?.default_market) || rows[0];
};

// Keep automatic defaults distinct from an explicit language choice, even when both currently read English.
export function reviewed(a, catalogue) {
  const market = marketOf(a, catalogue);
  const country = a.country || (!a.importId && market?.code);
  const language = a.language || (!a.importId && market?.locale);
  return {
    ...a,
    explicitLanguage: Boolean(a.language),
    ...(country && { country, countrySource: a.country ? 'user' : 'default' }),
    ...(language && { language, languageSource: a.language || a.country ? 'user' : 'suggested' }),
  };
}

export function presetPatch(row, from) {
  return {
    preset: row?.slug || '',
    mode: row?.mode || undefined,
    primary: hexOr(row?.palette?.primary, from.primary),
    accent: hexOr(row?.palette?.accent, from.accent),
    headingFont: row?.typography?.display || from.headingFont,
    bodyFont: row?.typography?.body || from.bodyFont,
  };
}
export function layoutFacts(a) {
  return {
    product_type: a.type,
    name: clip(a.name, 60),
    description: clip(a.description, 400),
    category: clip(a.category, 40),
    look_family: a.preset || undefined,
    ...(!a.importId && { brief: clip(a.description, 4000) }),
  };
}

/** The answers under the names Orkosi keeps them by. */
export const stateOf = (a, completed = false) => ({
  ...(a.country && { country: a.country, country_source: a.countrySource || 'user' }),
  ...(a.language && {
    site_locale: a.language,
    site_locale_source: a.languageSource || 'user',
    site_locale_explicit: a.explicitLanguage ?? true,
  }),
  ...(a.preset && { brand_preset: a.preset, brand_mode: a.mode, brand_look_source: 'user' }),
  ...(a.layout && { landing_template: a.layout, landing_template_source: 'user' }),
  ...(!a.importId && a.description.trim() && { wizard_brief: { text: clip(a.description, 4000) } }),
  plan_features: a.goals,
  features_done: true,
  brand_name: clip(a.name, 60),
  tagline: clip(a.tagline, 120),
  brand_color: a.primary,
  accent_color: a.accent,
  heading_font: a.headingFont,
  body_font: a.bodyFont,
  business_category: a.category || CATEGORY[a.type] || '',
  business_description: a.description,
  idea_description: a.description,
  target_audience: a.audience,
  logo_url: a.logoUrl,
  start_mode: a.importId ? 'import' : 'scratch',
  product_type: a.type || null,
  product_type_source: a.importId ? a.typeSource || 'detected' : null,
  website_import_id: a.importId,
  source_url: a.sourceUrl,
  clone_mode: a.importId ? a.cloneMode || 'faithful' : null,
  brand_id: a.brandId || null,
  steps_version: STEPS_VERSION,
  step: REVIEW_STEP,
  completed,
});
export const draftOf = (a) => ({ draft_state: stateOf(a), draft_step: REVIEW_STEP });

export const launchOf = (a, draftId) => ({
  project_type: a.category || CATEGORY[a.type] || 'saas',
  product_type: a.type || undefined,
  website_import_id: a.importId || undefined,
  clone_mode: a.importId ? a.cloneMode || 'faithful' : undefined,
  product_type_source: a.importId ? a.typeSource || 'detected' : undefined,
  draft_id: draftId || undefined,
  description: a.description,
  company_name: clip(a.name, 60),
  brand_id: a.brandId || undefined,
  features: ['auth'],
  brand: {
    ...(a.language && a.languageSource !== 'suggested' && { site_locale: a.language }),
    ...(a.preset && { preset: a.preset, mode: a.mode, look_source: 'user' }),
    palette: [
      { name: 'Primary', hex: a.primary, role: 'primary brand color' },
      { name: 'Accent', hex: a.accent, role: 'accent / highlights' },
    ],
    typography: { display: { family: a.headingFont, weight: '700' }, body: { family: a.bodyFont, weight: '400' } },
    tagline: clip(a.tagline, 120),
    accent_color: a.accent,
  },
});

/** What the finished reading of a website fills in. */
export function answersOfImport(job, mode) {
  const b = job.brand || {};
  const unsure = Boolean(job.signals?.lowConfidence);
  return answersOf({
    name: clip(b.name, 60),
    tagline: clip(b.tagline || b.description, 120),
    description: clip(b.description, 600),
    type: unsure ? '' : job.detected_type || '',
    primary: hexOr(b.primaryColor, START.primary),
    accent: hexOr(b.accentColor, START.accent),
    headingFont: b.headingFont || START.font,
    bodyFont: b.bodyFont || START.font,
    logoUrl: /^(https?:|\/)/.test(b.logoUrl || '') ? b.logoUrl : null,
    importId: job.id,
    sourceUrl: job.source_url || '',
    cloneMode: mode,
  });
}

/** The first pages are in: the product can be started while the rest of the site is still read. */
export const importReady = (job) => ['ready', 'applying', 'applied'].includes(job?.status) || Boolean(job?.stats?.setupCaptured);

/** What a product is doing, from its setup and its hosting. */
export function productState(p) {
  if (p.provisioning_status === 'failed') return ['Setup needs a decision', 'bad'];
  if (['running', 'queued', 'pending', 'provisioning'].includes(p.provisioning_status)) return ['Being set up', 'info'];
  if (p.hosting_status === 'running') return ['Live', 'ok'];
  if (p.status === 'paused' || p.hosting_status === 'paused') return ['Paused', 'warn'];
  if (p.provisioning_status === 'not_started') return ['Not started', 'muted'];
  return p.status === 'active' ? ['Active', 'ok'] : [String(p.status || 'Not hosted').replace(/_/g, ' '), 'muted'];
}
