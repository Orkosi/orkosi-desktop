/**
 * Paid Ads › Ads — the product's advertising: its campaigns and what they spend, the ads themselves, what came back,
 * who they are shown to, the limits that stop them, the comments under them, and what competitors run. Nothing
 * spends before a question that says how much and from where.
 *
 *   Each tab names its own routes in its file: _campaigns.jsx (and _campaign.jsx for one), _creatives.jsx,
 *   _results.jsx, _econ.jsx, _audiences.jsx, _budget.jsx, _rules.jsx, _comments.jsx, _competitors.jsx, _accounts.jsx.
 *   The tab in front is kept in the page's own params (`useTab`), so a reload and a "go to" land on the same one.
 */
import { useState } from 'react';
import { useOrkosi } from '../../context.js';
import { Page, Tabs, useTab } from '../../kit.jsx';
import AccountsTab from './_accounts.jsx';
import AudiencesTab from './_audiences.jsx';
import BudgetTab from './_budget.jsx';
import Campaign from './_campaign.jsx';
import CampaignsTab from './_campaigns.jsx';
import CommentsTab from './_comments.jsx';
import CompetitorsTab from './_competitors.jsx';
import CreativesTab from './_creatives.jsx';
import EconomicsTab from './_econ.jsx';
import PerformanceTab from './_performance.jsx';
import ResultsTab from './_results.jsx';
import './ads.css';
import './ads-a.css';

const TABS = [
  ['performance', 'Performance', PerformanceTab],
  ['campaigns', 'Campaigns', CampaignsTab],
  ['creatives', 'Creatives', CreativesTab],
  ['results', 'Results', ResultsTab],
  ['economics', 'Economics', EconomicsTab],
  ['audiences', 'Audiences', AudiencesTab],
  ['budget', 'Budget and rules', BudgetTab],
  ['comments', 'Comments', CommentsTab],
  ['competitors', 'Competitors', CompetitorsTab],
  ['accounts', 'Ad accounts', AccountsTab],
];

export default function Ads() {
  const { product, params } = useOrkosi();
  const [tab, setTab] = useTab(TABS, 'campaigns');
  const [open, setOpen] = useState(params?.campaign ?? null);
  // (what another tab hands the generator of Creatives to start from: "make more like this", "make my own version")
  const [seed, setSeed] = useState(null);
  const show = (id, more = null) => {
    setSeed(more?.brief ? more : null);
    setTab(id);
  };
  if (open !== null) return <Campaign key={`${product.slug}-${open}`} id={open} onBack={() => setOpen(null)} onOpen={setOpen} />;
  const Tab = (TABS.find(([id]) => id === tab) || TABS[0])[2];
  return (
    <Page>
      <div className="ad-tabs">
        <Tabs items={TABS.map(([id, label]) => ({ id, label }))} value={tab} onChange={setTab} label="Part of Ads" />
      </div>
      <Tab key={product.slug} onOpen={setOpen} show={show} seed={tab === 'creatives' ? seed : null} onSeedUsed={() => setSeed(null)} />
    </Page>
  );
}
