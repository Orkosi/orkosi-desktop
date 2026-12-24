/**
 * api/r2-brand.mjs — the stand-in's side of what round two of Brand, Creative and Files (branch r2-brand) reads and
 * that no other file answers. Shapes are the server's (backend/routes/media.js).
 */

/** services/media/social-kit.js VARIANTS, the default set only, as GET /api/media/variants lists them (media.js:73) */
const VARIANTS = [
  { variant: 'og', kind: 'og', width: 1200, height: 630, label: 'Open Graph', scope: 'og' },
  { variant: 'x_card', kind: 'social_card', width: 1600, height: 900, label: 'X card', scope: 'og' },
  { variant: 'linkedin_card', kind: 'social_card', width: 1200, height: 627, label: 'LinkedIn card', scope: 'og' },
  { variant: 'square', kind: 'social_card', width: 1080, height: 1080, label: 'Square post', scope: 'social' },
  { variant: 'story', kind: 'social_card', width: 1080, height: 1920, label: 'Story', scope: 'social' },
  { variant: 'thumbnail', kind: 'thumbnail', width: 400, height: 400, label: 'Thumbnail', scope: 'brand' },
  { variant: 'thumbnail_wide', kind: 'thumbnail', width: 800, height: 418, label: 'Wide thumbnail', scope: 'brand' },
  { variant: 'favicon', kind: 'thumbnail', width: 512, height: 512, label: 'App icon', scope: 'brand' },
];

export const routes = {
  // the catalogue answers flat, not under `data` (the server's own shape)
  'GET /media/variants': () => ({
    items: VARIANTS,
    defaults: ['og', 'x_card', 'linkedin_card', 'square', 'thumbnail', 'thumbnail_wide', 'favicon'],
    subject_types: ['product', 'page', 'post', 'custom'],
    themes: ['auto', 'brand', 'light', 'dark'],
  }),
};
