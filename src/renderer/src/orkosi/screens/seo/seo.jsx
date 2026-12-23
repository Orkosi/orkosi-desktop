/**
 * Organic SEO › SEO — the product's one website in search: what an audit found and what to fix, the keywords it is
 * followed for, who links to it, what the AI assistants say, and what search engines are given. As on the website,
 * the page IS the website: until it was analysed, one button that states its price starts the first analysis
 * (_seo-start.jsx); opening the page or a tab spends nothing. The tab is kept in the page's params (useTab), so a
 * deep link and the arrows land on the same tab.
 *
 *   GET  /api/marketing/seo/sites?brand=<slug>   the brand's ONE website (`items` empty until analysed), its
 *                                                `address` and the `source_site` it was brought from
 *   (each tab names its own routes in its file; the prices are in _parts.jsx, the price gate in _price.jsx)
 */
import { useCallback, useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Out, Page, Skeleton, Stats, Tabs, fmt, useLoad, useTab } from '../../kit.jsx';
import { Score, hostOf } from './_parts.jsx';
import { FirstAnalysis, GettingData } from './_seo-start.jsx';
import { seoFirstRunGoing } from './_seo-model.js';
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

const TABS = [
  ['overview', 'Overview', OverviewTab],
  ['audit', 'Audit', AuditTab],
  ['plan', 'Plan', PlanTab],
  ['pages', 'Pages', PagesTab],
  ['keywords', 'Keywords', KeywordsTab],
  ['opportunities', 'Opportunities', OpportunitiesTab],
  ['backlinks', 'Backlinks', BacklinksTab],
  ['competitors', 'Competitors', CompetitorsTab],
  ['ai', 'AI visibility', AiTab],
  ['meta', 'Meta tags', MetaTab],
  ['files', 'Sitemap and site files', FilesTab],
  ['console', 'Search Console', SearchConsoleTab],
  ['history', 'History', HistoryTab],
];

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
  const { product, go } = useOrkosi();
  const [tab, setTab] = useTab(TABS, 'overview');
  const [settings, setSettings] = useState(false);
  // (no reading again on a clock: the first run tells when it ends, and a tab says when it changed something)
  const sites = useLoad(() => api.get('/marketing/seo/sites', { brand: product.slug }), [product.slug]);
  const site = listOf(sites.data)[0] || null;
  const { address, source_site: source } = sites.data || {};
  // the website to analyse: the product's own domain, or the website it was brought over from
  const startUrl = (address?.own_domain && address.url) || source?.url || null;
  const Tab = (TABS.find(([id]) => id === tab) || TABS[0])[2];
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
              <div className="se-tabs">
                <Tabs items={TABS.map(([id, label]) => ({ id, label }))} value={tab} onChange={setTab} label="Part of SEO" />
              </div>
              <Tab key={`${site.id}-${tab}`} site={site} onChanged={changed} show={setTab} />
            </div>
          )
        }
      </Load>
    </Page>
  );
}
