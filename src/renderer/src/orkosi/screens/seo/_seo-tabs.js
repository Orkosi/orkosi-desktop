/**
 * _seo-tabs.js — the seven tabs of Organic SEO and the views each one holds. The thirteen parts the page once showed
 * as thirteen tabs are grouped by the topic a person looks for; every part keeps its old id as the id of its view,
 * so `go('seo', { tab: 'console' })` from another screen, a next step of the overview or a button of a part still
 * lands on it (inside its tab). The tab and the view are both kept in the page's params (`tab`, `view`), the way
 * `useTab` keeps a tab, so the arrows and a "go to" land on the same view. Pure; a test reads it with plain Node.
 */

const view = (id, label) => ({ id, label });

/** `[{ id, label, views: [{ id, label }] }]`: a tab's first view is what it opens on. */
export const SEO_TABS = [
  { id: 'overview', label: 'Overview', views: [view('overview', 'Overview'), view('history', 'History')] },
  {
    id: 'health',
    label: 'Site health',
    views: [view('audit', 'Audit'), view('meta', 'Meta tags'), view('files', 'Sitemap and site files')],
  },
  { id: 'plan', label: 'Plan', views: [view('plan', 'Plan')] },
  { id: 'pages', label: 'Pages', views: [view('pages', 'Pages')] },
  {
    id: 'keywords',
    label: 'Keywords',
    views: [view('keywords', 'Keywords'), view('opportunities', 'Opportunities'), view('console', 'Search Console')],
  },
  { id: 'authority', label: 'Authority', views: [view('backlinks', 'Backlinks'), view('competitors', 'Competitors')] },
  { id: 'ai', label: 'AI visibility', views: [view('ai', 'AI visibility')] },
];

/** The ids of every view: the thirteen parts, each under its old tab id. */
export const SEO_VIEW_IDS = SEO_TABS.flatMap((tab) => tab.views.map((v) => v.id));

/** The first tab and its first view: where the page opens when nothing names a tab. */
export const SEO_HOME = { tab: SEO_TABS[0].id, view: SEO_TABS[0].views[0].id };

/** The tab of the list with that id, or undefined. */
export const seoTabOf = (id) => SEO_TABS.find((tab) => tab.id === id);

/**
 * Where an id leads: a tab's id opens the tab on its first view, a view's id (an old tab id such as `console`) opens
 * its tab on that view. `{ tab, view }`, or null when the id names neither.
 * @param {any} id
 * @returns {{ tab: string, view: string } | null}
 */
export function seoPlaceOf(id) {
  if (typeof id !== 'string') return null;
  const tab = seoTabOf(id);
  if (tab) return { tab: tab.id, view: tab.views[0].id };
  const holder = SEO_TABS.find((t) => t.views.some((v) => v.id === id));
  return holder ? { tab: holder.id, view: id } : null;
}

/**
 * The tab and view to show from what the page was opened with: `params.tab` as a tab with `params.view` when that
 * is one of its views (else its first), `params.tab` as an old tab id, else the first tab's first view.
 * @param {Record<string, any> | null | undefined} params
 * @returns {{ tab: string, view: string }}
 */
export function seoPlace(params) {
  const tab = seoTabOf(params?.tab);
  if (tab) {
    const wanted = tab.views.find((v) => v.id === params?.view);
    return { tab: tab.id, view: (wanted || tab.views[0]).id };
  }
  return seoPlaceOf(params?.tab) || SEO_HOME;
}
