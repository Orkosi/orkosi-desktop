/**
 * Organic SEO › SEO — the product's one website in search: what an audit found and what to fix, the keywords it is
 * followed for, who links to it, what the AI assistants say, and what search engines are given. As on the website,
 * the page IS the website: until it was analysed, one button that states its price starts the first analysis
 * (_seo-start.jsx); opening the page or a tab spends nothing. Seven tabs hold the thirteen parts (_seo-tabs.js): a
 * tab with more than one part shows its views as a second row (_seo-views.jsx). The tab and the view are kept in
 * the page's params (`tab`, `view`, the way useTab keeps a tab), so a deep link and the arrows land on the same
 * view; an old tab id (`go('seo', { tab: 'console' })`) still lands on its part.
 *
 *   GET  /api/marketing/seo/sites?brand=<slug>   the brand's ONE website (`items` empty until analysed), its
 *                                                `address` and the `source_site` it was brought from
 *   (each part names its own routes in its file; the prices are in _parts.jsx, the price gate in _price.jsx)
 */
import { useCallback, useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Out, Page, Skeleton, Stats, fmt, useLoad } from '../../kit.jsx';
import { Score, hostOf } from './_parts.jsx';
import { FirstAnalysis, GettingData } from './_seo-start.jsx';
import { seoFirstRunGoing } from './_seo-model.js';
import { SEO_HOME, seoPlace, seoPlaceOf } from './_seo-tabs.js';
import { SeoTabs } from './_seo-views.jsx';
import OverviewTab from './_seo-overview.jsx';
import AuditTab from './_seo-audit.jsx';
import { HistoryTab, PagesTab, PlanTab } from './_seo-pages.jsx';
import KeywordsTab from './_seo-keywords.jsx';
import { OpportunitiesTab, SearchConsoleTab } from './_seo-search.jsx';
import { BacklinksTab, CompetitorsTab } from './_seo-links.jsx';
import AiTab from './_seo-ai.jsx';
import { FilesTab, MetaTab } from './_seo-files.jsx';
import SiteSettings from './_seo-settings.jsx';
import './seo.css';
import './seo-a.css';
import './seo-a-overview.css';
import './seo-a-plan.css';

/** The part each view shows, by the view's id (the old tab id; the tabs that hold them are in _seo-tabs.js). */
const VIEWS = {
  overview: OverviewTab,
  history: HistoryTab,
  audit: AuditTab,
  meta: MetaTab,
  files: FilesTab,
  plan: PlanTab,
  pages: PagesTab,
  keywords: KeywordsTab,
  opportunities: OpportunitiesTab,
  console: SearchConsoleTab,
  backlinks: BacklinksTab,
  competitors: CompetitorsTab,
  ai: AiTab,
};

/** The headline figures of the website: a figure when it was measured, else what brings it. */
function Headline({ site }) {
  const firstRun = seoFirstRunGoing(site);
  const waiting = (
    <span className="muted">
      <Icon name="loader-circle" className="spin" size={12} /> On its way
    </span>
  );
  const pages = site.settings?.crawled_urls_count ?? site.onboarding?.pages_crawled;
  return (
    <div className="se-top">
      <Score value={site.last_score} />
      <Stats
        items={[
          { label: 'Audits', value: Number(site.audits_count) > 0 ? fmt.num(site.audits_count) : firstRun ? waiting : 'None yet' },
          {
            label: 'Keywords followed',
            value: Number(site.tracked_keywords) > 0 ? fmt.num(site.tracked_keywords) : firstRun ? waiting : 'None yet',
          },
          { label: 'Pages read', value: Number(pages) > 0 ? fmt.num(pages) : firstRun ? waiting : 'Not read yet' },
          {
            label: 'Search Console',
            value: <Badge tone={site.gsc?.connected ? 'ok' : 'muted'}>{site.gsc?.connected ? 'Connected' : 'Not connected'}</Badge>,
          },
        ]}
      />
    </div>
  );
}

export default function Seo() {
  const { product, go, page, params } = useOrkosi();
  const { tab, view } = seoPlace(params);
  const pageId = page?.id;
  // a tab's id, a view's id or an old tab id: the tab and the view are written to the place the page is at
  const show = useCallback((id) => pageId && go(pageId, { ...params, ...(seoPlaceOf(id) || SEO_HOME) }), [go, pageId, params]);
  const [settings, setSettings] = useState(false);
  // (no reading again on a clock: the first run tells when it ends, and a tab says when it changed something)
  const sites = useLoad(() => api.get('/marketing/seo/sites', { brand: product.slug }), [product.slug]);
  const site = listOf(sites.data)[0] || null;
  const { address, source_site: source } = sites.data || {};
  // the website to analyse: the product's own domain, or the website it was brought over from
  const startUrl = (address?.own_domain && address.url) || source?.url || null;
  const View = VIEWS[view];
  const changed = useCallback(() => sites.reload(true), [sites]);
  // a website analysed on its orkosi.app name: everything here works, ranking needs a domain of its own
  const onAppName = site && address && !address.own_domain && hostOf(site.url).endsWith('.orkosi.app');

  return (
    <Page
      title={site ? site.name || hostOf(site.url) : undefined}
      hint={site ? undefined : null}
      actions={
        site && (
          <>
            <Out href={site.url}>{hostOf(site.url)}</Out>
            <button type="button" className="btn btn-sm" onClick={() => setSettings(true)}>
              <Icon name="settings" /> Settings
            </button>
          </>
        )
      }
    >
      {settings && site && (
        <SiteSettings site={site} onClose={() => setSettings(false)} onSaved={changed} onRemoved={() => sites.reload()} />
      )}
      <Load
        state={sites}
        skeleton={
          <div className="ok-stack">
            <Skeleton tiles={4} />
            <Skeleton height={36} />
            <Skeleton card />
          </div>
        }
      >
        {() =>
          !site ? (
            startUrl ? (
              <FirstAnalysis url={startUrl} onStarted={() => sites.reload()} />
            ) : (
              <Empty
                icon="globe"
                title="SEO starts with a domain of your own"
                action={
                  <button type="button" className="btn btn-sm" onClick={() => go('hosting-domains')}>
                    Connect a domain
                  </button>
                }
              >
                Search engines rank a website on its own address, not on its orkosi.app name. Connect a domain and the analysis can start
                here.
              </Empty>
            )
          ) : (
            <div className="ok-stack">
              <GettingData site={site} onChanged={changed} />
              {onAppName && (
                <p className="se-note">
                  <Icon name="globe" size={12} /> Everything here works on {hostOf(site.url)}. To rank in search, the website needs a domain
                  you own:{' '}
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => go('hosting-domains')}>
                    connect yours or get one in Domains
                  </button>
                </p>
              )}
              <Headline site={site} />
              <SeoTabs tab={tab} view={view} show={show} />
              <View key={`${site.id}-${view}`} site={site} onChanged={changed} show={show} />
            </div>
          )
        }
      </Load>
    </Page>
  );
}
