/**
 * nav.js — the left bar of Orkosi as data (nav.json: a copy of the web app's own bar, made by scripts/sync-nav.mjs):
 * its sections, their groups in order, and under each group its pages. The bar the app draws and the bar of the
 * website are the same list, so a page is found in the same place in both. The few pages that only make sense on
 * the website are left out, each with its reason (nav-desktop.json); a group left with no page goes with them.
 */
import data from './nav.json';
import desktop from './nav-desktop.json';

/** What the desktop app leaves out of the website's bar: `[{ id, reason }]`. */
export const LEFT_OUT = desktop.leftOut;
/**
 * Pages of the website's bar whose content the app shows inside another page: `[{ id, into, tab?, reason }]`. The
 * row leaves the bar; the page's id still leads somewhere (`placeOf`), to the page that holds it now, at its tab.
 */
export const MERGED = desktop.merged || [];
const mergedById = new Map(MERGED.map((m) => [m.id, m]));
const gone = new Set([...LEFT_OUT.map((p) => p.id), ...mergedById.keys()]);
/** A page that holds more than its website name says is named for what it holds (nav-desktop.json `labels`). */
const named = desktop.labels || {};

export const PAGES = data.pages.filter((p) => !gone.has(p.id)).map((p) => (named[p.id] ? { ...p, label: named[p.id] } : p));
export const GROUPS = data.groups.filter((g) => PAGES.some((p) => p.group === g.id));
export const SECTIONS = data.sections.filter((s) => GROUPS.some((g) => g.section === s.id));
/** What a search finds by name: the pages of the bar and the merged ones, each under the name the website gives it. */
export const FINDABLE = [...PAGES, ...data.pages.filter((p) => mergedById.has(p.id))];

/**
 * Where a page id leads: itself, or for a merged page the page that holds it, at the tab that holds it.
 * @param {string} id
 * @param {Record<string, any>} [params]
 * @returns {{ page: string, params: Record<string, any> }}
 */
export function placeOf(id, params = {}) {
  const m = mergedById.get(id);
  if (!m) return { page: id, params };
  return { page: m.into, params: m.tab ? { tab: m.tab, ...params } : params };
}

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

/**
 * Where a page the app leaves out (nav-desktop.json) is on the website: the door a screen keeps to it opens that
 * page in the person's browser. `/app` when the id is not a page of the website's bar.
 */
export function webPathOfLeftOut(id, product) {
  const page = data.pages.find((p) => p.id === id);
  return page ? webPathOf(page, product) : '/app';
}
