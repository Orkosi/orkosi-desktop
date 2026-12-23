/**
 * nav.js — the left bar of Orkosi as data (nav.json: a copy of the web app's own bar, made by scripts/sync-nav.mjs):
 * five sections, their groups in order, and under each group its pages. The bar the app draws and the bar of the
 * website are the same list, so a page is found in the same place in both.
 */
import data from './nav.json';

export const SECTIONS = data.sections;
export const GROUPS = data.groups;
export const PAGES = data.pages;

const byId = new Map(PAGES.map((p) => [p.id, p]));
const groupById = new Map(GROUPS.map((g) => [g.id, g]));

export const pageOf = (id) => byId.get(id) || null;
export const groupOf = (id) => groupById.get(id) || null;
/** The file a page's screen lives in: `settings:profile` → `settings-profile`. */
export const fileOf = (id) => String(id).replace(/:/g, '-');

/** The role a page is shown to: the person's role in the workspace they act for (an owner sees everything). */
export const maySee = (page, role) => !page.roles || !role || page.roles.includes(role);

/**
 * The bar for a role: sections → groups → pages, a group left out when none of its pages is shown, exactly as
 * the website's bar does.
 * @param {string|null} role
 * @param {{ hasProduct: boolean }} have
 */
export function barFor(role, { hasProduct }) {
  return SECTIONS.map((section) => ({
    ...section,
    groups: GROUPS.filter((g) => g.section === section.id)
      .map((g) => ({ ...g, pages: PAGES.filter((p) => p.group === g.id && maySee(p, role) && (hasProduct || p.scope !== 'product')) }))
      .filter((g) => g.pages.length > 0),
  })).filter((section) => section.groups.length > 0);
}

/** The first page a person lands on. */
export const HOME = 'dashboard';

/** Where a page is on the website (for the few things the app hands to the browser, said as such on the screen). */
export function webPathOf(page, product) {
  if (page.webPath && !product) return page.webPath;
  if (String(page.path).startsWith('/')) return page.path;
  if (!product) return '/app';
  // (the website names a product's pages by the id of its app; a product that has none yet has only the list)
  if (!product.appId) return '/app';
  return `/app/${encodeURIComponent(product.appId)}${page.path ? `/${page.path}` : ''}`;
}
