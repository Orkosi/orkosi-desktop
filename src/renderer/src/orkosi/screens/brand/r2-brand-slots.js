/**
 * r2-brand-slots.js — the default set of sharing cards as slots (round two, branch r2-brand), the way the website's
 * Brand media section lays it out (BrandMediaSection.jsx buildSlots): every card variant has a light and a dark slot,
 * a thumbnail one slot; a product picture outside the set still has a place; the pictures of pages and posts are
 * listed apart. Pure: no React, no api.
 *
 * The catalogue is GET /api/media/variants (`{ items: [{ variant, kind, width, height, label, scope }], defaults,
 * subject_types, themes }`, backend/routes/media.js:73); when it has not answered, the sizes of
 * services/media/social-kit.js VARIANTS stand in.
 */

export const KIND_ORDER = ['og', 'social_card', 'thumbnail'];
export const KIND_LABELS = { og: 'Link preview cards', social_card: 'Social cards', thumbnail: 'Thumbnails and icon' };
export const CARD_THEMES = ['light', 'dark'];
export const DEFAULT_VARIANTS = ['og', 'x_card', 'linkedin_card', 'square', 'thumbnail', 'thumbnail_wide', 'favicon'];
export const SUBJECT_TYPES = ['product', 'page', 'post', 'custom'];
export const THEMES = ['auto', 'brand', 'light', 'dark'];

/** services/media/social-kit.js VARIANTS: the kind and size of each default variant, for before the catalogue answers */
export const VARIANTS = {
  og: { kind: 'og', width: 1200, height: 630, label: 'Link preview' },
  x_card: { kind: 'social_card', width: 1600, height: 900, label: 'X card' },
  linkedin_card: { kind: 'social_card', width: 1200, height: 627, label: 'LinkedIn card' },
  square: { kind: 'social_card', width: 1080, height: 1080, label: 'Square post' },
  story: { kind: 'social_card', width: 1080, height: 1920, label: 'Story' },
  thumbnail: { kind: 'thumbnail', width: 400, height: 400, label: 'Thumbnail' },
  thumbnail_wide: { kind: 'thumbnail', width: 800, height: 418, label: 'Wide thumbnail' },
  favicon: { kind: 'thumbnail', width: 512, height: 512, label: 'App icon' },
};

const SUBJECT_WORDS = { product: 'The product', page: 'A page', post: 'A post', custom: 'My own words' };
const THEME_WORDS = { auto: 'As the brand kit says', brand: 'Brand colours', light: 'Light', dark: 'Dark' };
export const subjectWords = (type) => SUBJECT_WORDS[type] || type;
export const themeWords = (theme) => THEME_WORDS[theme] || theme;

/** The catalogue row of a variant, or what the kit knows of it */
export function variantOf(variant, catalogue) {
  const row = (catalogue?.items || []).find((v) => v.variant === variant);
  const known = VARIANTS[variant] || {};
  return {
    variant,
    kind: row?.kind || known.kind || 'social_card',
    width: row?.width || known.width || 1200,
    height: row?.height || known.height || 630,
    label: row?.label || known.label || variant.replace(/_/g, ' '),
  };
}

/** `1200 × 630` */
export const sizeWords = (w, h) => (w && h ? `${w} × ${h}` : '');

/**
 * The slots of the default set, by kind, each with what fills it. `items` is GET /api/media's list; `defaults` is
 * the catalogue's default set (the kit's when it has not answered).
 *   { groups: [{ kind, label, slots: [{ id, variant, theme, width, height, label, item }], filled, total }], others }
 */
export function buildSlots(items, catalogue) {
  const rows = Array.isArray(items) ? items : [];
  const defaults = Array.isArray(catalogue?.defaults) && catalogue.defaults.length ? catalogue.defaults : DEFAULT_VARIANTS;
  const product = rows.filter((it) => it.subject_type === 'product' && !String(it.kind || '').startsWith('generated'));
  const groups = KIND_ORDER.map((kind) => ({ kind, label: KIND_LABELS[kind], slots: [], filled: 0, total: 0 }));
  const slot = (v, theme, item) => ({
    id: theme ? `${v.variant}:${theme}` : v.variant,
    variant: v.variant,
    theme: theme || item?.theme || null,
    width: v.width,
    height: v.height,
    label: v.label,
    item: item || null,
  });
  for (const variant of defaults) {
    const v = variantOf(variant, catalogue);
    const group = groups.find((g) => g.kind === v.kind);
    if (!group) continue;
    if (v.kind === 'thumbnail')
      group.slots.push(
        slot(
          v,
          null,
          product.find((it) => it.variant === variant),
        ),
      );
    else
      for (const theme of CARD_THEMES)
        group.slots.push(
          slot(
            v,
            theme,
            product.find((it) => it.variant === variant && it.theme === theme),
          ),
        );
  }
  // a product picture outside the default set (a story, say) still has its place
  for (const it of product) {
    const group = groups.find((g) => g.kind === it.kind);
    if (group && !group.slots.some((s) => s.item && s.item.id === it.id)) {
      const v = variantOf(it.variant, catalogue);
      group.slots.push({
        id: it.id,
        variant: it.variant,
        theme: it.theme,
        width: it.width || v.width,
        height: it.height || v.height,
        label: v.label,
        item: it,
      });
    }
  }
  for (const g of groups) {
    g.total = g.slots.length;
    g.filled = g.slots.filter((s) => s.item).length;
  }
  const others = rows.filter((it) => it.subject_type !== 'product' && !String(it.kind || '').startsWith('generated'));
  return { groups, others };
}

/** `3 of 8` and the badge's tone */
export const filledWords = (group) => `${group.filled} of ${group.total}`;
export const filledTone = (group) => (group.total && group.filled === group.total ? 'ok' : group.filled ? 'info' : undefined);

/** The words under an empty slot: the two ways to fill it (its size stands beside the Empty badge) */
export const emptyHint = () => 'Draw it from your brand kit, or use a picture of your own.';

/**
 * What stands in the way of the Generate dialog's form, in words; '' when it can go. The server's rules
 * (socialKit.normaliseSubject / normaliseVariants): at least one variant, and a title for any subject but the product.
 */
export function generateProblem(form) {
  if (!Array.isArray(form.variants) || !form.variants.length) return 'Pick at least one card.';
  if (form.subject !== 'product' && !String(form.title || '').trim()) return 'A headline is needed for this subject.';
  if (form.subject === 'page' && !/^\//.test(String(form.path || '').trim())) return 'The path of the page starts with /.';
  return '';
}

/** The body of POST /api/media/generate from the dialog's form */
export function generateBody(productSlug, form) {
  const subject = { type: form.subject };
  const title = String(form.title || '').trim();
  const subtitle = String(form.subtitle || '').trim();
  if (title) subject.title = title.slice(0, 120);
  if (subtitle) subject.subtitle = subtitle.slice(0, 160);
  if (form.subject === 'page') subject.path = String(form.path || '').trim() || '/';
  return { product_slug: productSlug, subject, variants: [...form.variants], theme: form.theme || 'auto' };
}

/** What a 201 answer of POST /api/media/generate says was done */
export function generatedWords(answer) {
  const n = Number(answer?.generated) || 0;
  const same = Number(answer?.unchanged) || 0;
  const kept = Number(answer?.kept) || 0;
  const parts = [];
  if (n) parts.push(`${n} drawn`);
  if (same) parts.push(`${same} already up to date`);
  if (kept) parts.push(`${kept} of your own kept`);
  return parts.length ? `${parts.join(', ')}.` : 'Nothing needed drawing.';
}
