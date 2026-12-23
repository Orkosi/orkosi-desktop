/**
 * _blog-settings.js — the pure part of "How they are written": what the form starts from, what is wrong with it,
 * what is sent, and how a social account is named. Mirrors the website's settings-form.js and AccountChecklist.
 */
export const TEXTS = ['blog_title', 'blog_description', 'default_author', 'tone_instructions', 'image_style_instructions', 'fact_sheet'];
export const PICKS = ['article_length', 'tone', 'language', 'image_style'];

/** The limit the server gave for a text, by the name the settings answer uses for it. */
export const LIMIT_OF = {
  blog_title: 'blog_title',
  blog_description: 'blog_description',
  default_author: 'author_name',
  tone_instructions: 'tone_instructions',
  image_style_instructions: 'image_style_instructions',
  fact_sheet: 'fact_sheet',
};

const PLATFORMS = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  x: 'X',
  twitter: 'X',
  linkedin: 'LinkedIn',
  bluesky: 'Bluesky',
  threads: 'Threads',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  pinterest: 'Pinterest',
  mastodon: 'Mastodon',
  reddit: 'Reddit',
};

/** The network's name as people write it. */
export function platformWords(id) {
  const key = String(id || '').toLowerCase();
  if (PLATFORMS[key]) return PLATFORMS[key];
  return key ? key[0].toUpperCase() + key.slice(1) : 'Account';
}

/** "@handle", else the display name, else the account's number. */
export function accountName(account) {
  if (account?.handle) return String(account.handle).startsWith('@') ? account.handle : `@${account.handle}`;
  return account?.display_name || account?.external_id || `Account #${account?.id}`;
}

export const accountUsable = (account) => (account?.status || 'active') === 'active';

/** Whether the blog page of an outside website is part of the form. */
export const showsPage = (settings) => settings?.external === true || Boolean(settings?.blog_page_url);

/** The form as it starts from the settings answer. */
export function startOf(data, switches) {
  const form = Object.fromEntries([...TEXTS, ...PICKS].map((k) => [k, data[k] ?? '']));
  for (const k of switches) form[k] = data[k] === true;
  form.auto_share_account_ids = Array.isArray(data.auto_share_account_ids) ? data.auto_share_account_ids.map(Number) : [];
  form.blog_page_url = data.blog_page_url || '';
  return form;
}

/** Whether the form differs from what is stored; the order of the ticked accounts does not count. */
export function sameSettings(a, b) {
  const sorted = (f) => ({ ...f, auto_share_account_ids: [...(f.auto_share_account_ids || [])].sort((x, y) => x - y) });
  return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
}

const webAddress = (value) => {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

/** What is wrong with the form, by field; empty when it can be saved. */
export function settingsProblems(form, { limits = {}, showPage = false } = {}) {
  const out = {};
  for (const key of TEXTS) {
    const most = limits[LIMIT_OF[key]];
    if (most && (form[key] || '').length > most) out[key] = `At most ${most} characters.`;
  }
  if (form.auto_share && !(form.auto_share_account_ids || []).length)
    out.auto_share_account_ids = 'Tick at least one account, or switch this off.';
  if (limits.share_accounts && (form.auto_share_account_ids || []).length > limits.share_accounts)
    out.auto_share_account_ids = `Choose ${limits.share_accounts} accounts at most.`;
  if (showPage && form.blog_page_url.trim() && !webAddress(form.blog_page_url.trim()))
    out.blog_page_url = 'Use a full web address that starts with https://.';
  return out;
}

/** The body of the save: texts trimmed and empty ones null, the page only when it is part of the form. */
export function settingsBody(form, { productSlug, showPage = false }) {
  const body = { product_slug: productSlug, ...form };
  for (const key of TEXTS) body[key] = (form[key] || '').trim() || null;
  body.auto_share_account_ids = (form.auto_share_account_ids || []).map(Number);
  if (showPage) body.blog_page_url = form.blog_page_url.trim() || null;
  else delete body.blog_page_url;
  return body;
}

/** The ticked ids after one account is ticked or unticked. */
export function ticked(ids, id, on) {
  const next = new Set((ids || []).map(Number));
  if (on) next.add(Number(id));
  else next.delete(Number(id));
  return [...next];
}
