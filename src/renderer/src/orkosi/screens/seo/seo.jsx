/**
 * Organic SEO › SEO — the product's one website in search: what an audit found and what to fix, the keywords it is
 * followed for, who links to it, what the AI assistants say, and what search engines are given. As on the website,
 * the page IS the website: until it was analysed, one button that states its price starts the first analysis;
 * opening the page or a tab spends nothing.
 *
 *   GET  /api/marketing/seo/sites?brand=<slug>   the brand's ONE website (`items` empty until analysed), its
 *                                                `address` and the `source_site` it was brought from
 *   POST /api/marketing/seo/onboard              the first analysis: site, audit, keywords (spends; 402 when short)
 *   (each tab names its own routes in its file; the prices are in _parts.jsx)
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Page, Stats, Tabs, fmt, useAct, useLoad } from '../../kit.jsx';
import { Score, creditWords, hostOf, useSeoPrices, useSpend } from './_parts.jsx';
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

/** The website is known but not analysed yet: one button, with the price of what it starts. */
function FirstAnalysis({ url, onStarted }) {
  const { product } = useOrkosi();
  const [ask, asking] = useSpend();
  const { run, busy } = useAct();
  const prices = useSeoPrices();
  const price = prices.action('first_analysis');
  const start = async () => {
    const yes = await ask({
      title: `Analyse ${hostOf(url)}?`,
      body: 'Orkosi reads the website, scores it and finds the keywords it should be found for.',
      yes: 'Start the analysis',
      price,
      balance: prices.balance,
    });
    if (!yes) return;
    const body = { url, product_slug: product.slug, track_keywords: true };
    if (await run(() => api.post('/marketing/seo/onboard', body), 'The analysis has started.')) onStarted();
  };
  return (
    <div className="se-hero">
      {asking}
      <h2>See how {hostOf(url)} is found</h2>
      <p className="muted">
        A first analysis reads the pages, scores the website on what search engines look at, and picks the keywords to follow. Nothing is
        spent until you press the button.
      </p>
      <div className="row">
        <button type="button" className="btn btn-primary" disabled={busy || !prices.ready} onClick={start}>
          <Icon name="search-check" /> Analyse the website{creditWords(price) ? ` (${creditWords(price)})` : ''}
        </button>
      </div>
    </div>
  );
}

const ONBOARDING = { crawl: 'reading the pages', analyse: 'scoring them', keywords: 'finding keywords', plan: 'writing the plan' };

/** The first analysis while it runs, or what stopped it. */
function Progress({ onboarding }) {
  if (!onboarding || onboarding.status === 'done') return null;
  if (onboarding.status === 'failed' || onboarding.error)
    return (
      <p className="se-banner is-bad">
        <Icon name="circle-alert" /> The first analysis stopped: {onboarding.error || 'the website could not be read.'}
      </p>
    );
  const step = Object.keys(ONBOARDING).find((key) => ['pending', 'running'].includes(onboarding.steps?.[key]));
  return (
    <p className="se-banner">
      <Icon name="loader-circle" className="spin" /> The first analysis is under way{step ? `: ${ONBOARDING[step]}` : ''}. You can leave
      this page.
    </p>
  );
}

export default function Seo() {
  const { product, go } = useOrkosi();
  const [tab, setTab] = useState('overview');
  const [settings, setSettings] = useState(false);
  // (read again quietly while the page is in front: an analysis or an audit finishes on its own)
  const sites = useLoad(() => api.get('/marketing/seo/sites', { brand: product.slug }), [product.slug], { every: 20000 });
  const site = listOf(sites.data)[0] || null;
  const { address, source_site: source } = sites.data || {};
  // the website to analyse: the product's own domain, or the website it was brought over from
  const startUrl = (address?.own_domain && address.url) || source?.url || null;
  const Tab = TABS.find(([id]) => id === tab)[2];
  const changed = () => sites.reload(true);

  return (
    <Page
      hint={site ? site.url : undefined}
      actions={
        site && (
          <button type="button" className="btn btn-sm" onClick={() => setSettings(true)}>
            <Icon name="settings" /> Settings
          </button>
        )
      }
    >
      {settings && site && <SiteSettings site={site} onClose={() => setSettings(false)} onSaved={changed} />}
      <Load state={sites}>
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
              <Progress onboarding={site.onboarding} />
              <div className="se-top">
                <Score value={site.last_score} />
                <Stats
                  items={[
                    { label: 'Audits', value: fmt.num(site.audits_count ?? 0) },
                    { label: 'Keywords followed', value: fmt.num(site.tracked_keywords ?? 0) },
                    { label: 'Pages read', value: fmt.num(site.settings?.crawled_urls_count ?? site.onboarding?.pages_crawled ?? 0) },
                    {
                      label: 'Search Console',
                      value: (
                        <Badge tone={site.gsc?.connected ? 'ok' : 'muted'}>{site.gsc?.connected ? 'Connected' : 'Not connected'}</Badge>
                      ),
                    },
                  ]}
                />
              </div>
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
