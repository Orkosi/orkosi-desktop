/**
 * _draft.js — the working copy of the connect page's settings: what the server last answered and what the person
 * typed since are two things. The quick checks a person should see while typing are here (a colour that is not a
 * colour, a button nobody can read, a link without https); the server runs its own on every save and its words win.
 */
const DESIGN = ['accent', 'button', 'button_text', 'banner', 'icon_one', 'icon_two', 'radius', 'background'];
const COLOUR = /^#[0-9a-f]{6}$/i;
export const isColour = (value) => COLOUR.test(String(value || '').trim());

/** What can be edited of a settings answer, with every text there. */
export function draftOf({ settings: s = {}, catalogue }) {
  const design = { ...catalogue.defaults?.design, ...s.design };
  return {
    welcome_always: s.welcome_always === true,
    app_title: s.app_title || '',
    terms_url: s.terms_url || '',
    privacy_url: s.privacy_url || '',
    design: Object.fromEntries(DESIGN.map((k) => [k, design[k]])),
    texts: Object.fromEntries((catalogue.texts || []).map((f) => [f.key, String(s.texts?.[f.key] ?? f.default ?? '')])),
    redirect_origins: [...(s.redirect_origins || [])],
  };
}

/** What a save sends: all of it, an empty field as "none", empty return sites left out. */
export const bodyOf = (draft) => ({
  welcome_always: draft.welcome_always,
  app_title: draft.app_title.trim() || null,
  terms_url: draft.terms_url.trim() || null,
  privacy_url: draft.privacy_url.trim() || null,
  design: { ...draft.design, radius: Math.round(Number(draft.design.radius)) },
  texts: { ...draft.texts },
  redirect_origins: draft.redirect_origins.map((o) => o.trim()).filter(Boolean),
});
export const sameDraft = (a, b) => JSON.stringify(bodyOf(a)) === JSON.stringify(bodyOf(b));

const light = (colour) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(colour.trim().slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** The colour the server prints a "light" or a "dark" button text in. */
export const labelColour = (catalogue, id) => (catalogue.button_texts || []).find((t) => t.id === id)?.color;

/** How well the button's words can be read on it (1 to 21), or null while a colour is not one. */
export function contrastOf(design, catalogue) {
  const label = labelColour(catalogue, design.button_text);
  if (!isColour(design.button) || !isColour(label)) return null;
  const [a, b] = [light(design.button), light(label)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

const isHttps = (value) => {
  try {
    return new URL(value.trim()).protocol === 'https:';
  } catch {
    return false;
  }
};

/** What is wrong already, by the name the server gives the field (`design.button`, `texts.<key>`, …). */
export function errorsOf(draft, catalogue) {
  const limits = catalogue.limits || {};
  const errors = {};
  const title = draft.app_title.trim().length;
  if (limits.app_title && title > limits.app_title)
    errors.app_title = `The app title can have up to ${limits.app_title} characters. This one has ${title}.`;
  for (const [field, name] of [
    ['terms_url', 'terms link'],
    ['privacy_url', 'privacy link'],
  ])
    if (draft[field].trim() && !isHttps(draft[field])) errors[field] = `The ${name} must be a full address that starts with https://`;
  for (const [field, name] of [
    ['accent', 'accent colour'],
    ['button', 'button colour'],
  ])
    if (!isColour(draft.design[field])) errors[`design.${field}`] = `The ${name} must be a # and six digits or letters A to F.`;
  const contrast = contrastOf(draft.design, catalogue);
  const least = Number(limits.min_button_contrast) || 4.5;
  if (contrast !== null && contrast < least)
    errors['design.button'] =
      `${draft.design.button_text === 'dark' ? 'Black' : 'White'} text on this button colour is hard to read (contrast ${contrast.toFixed(1)} to 1, it needs ${least} to 1). Switch the button text or choose another button colour.`;
  for (const f of catalogue.texts || []) {
    const length = draft.texts[f.key].trim().length;
    if (length > f.max) errors[`texts.${f.key}`] = `This text can have up to ${f.max} characters. It has ${length}.`;
  }
  draft.redirect_origins.forEach((origin, n) => {
    if (origin.trim() && !isHttps(origin))
      errors[`redirect_origins.${n}`] = 'Enter the address of your site with https://, for example https://app.example.com';
  });
  return errors;
}
