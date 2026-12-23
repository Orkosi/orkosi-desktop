/**
 * Paid Ads › Ads — the product's advertising: its campaigns and what they spend, the ads themselves, what came back,
 * who they are shown to, the limits that stop them, the comments under them, and what competitors run. Nothing
 * spends before a question that says how much and from where.
 *
 *   Each tab names its own routes in its file: _campaigns.jsx (and _campaign.jsx for one), _creatives.jsx,
 *   _results.jsx, _audiences.jsx, _budget.jsx, _rules.jsx, _comments.jsx, _competitors.jsx, _accounts.jsx.
 */
import { useState } from 'react';
import { useOrkosi } from '../../context.js';
import { Page, Tabs } from '../../kit.jsx';
import AccountsTab from './_accounts.jsx';
import AudiencesTab from './_audiences.jsx';
import BudgetTab from './_budget.jsx';
import Campaign from './_campaign.jsx';
import CampaignsTab from './_campaigns.jsx';
import CommentsTab from './_comments.jsx';
import CompetitorsTab from './_competitors.jsx';
import CreativesTab from './_creatives.jsx';
import ResultsTab from './_results.jsx';
import './ads.css';

const TABS = [
  ['campaigns', 'Campaigns', CampaignsTab],
  ['creatives', 'Creatives', CreativesTab],
  ['results', 'Results', ResultsTab],
  ['audiences', 'Audiences', AudiencesTab],
  ['budget', 'Budget and rules', BudgetTab],
  ['comments', 'Comments', CommentsTab],
  ['competitors', 'Competitors', CompetitorsTab],
  ['accounts', 'Ad accounts', AccountsTab],
];

export default function Ads() {
  const { product, params } = useOrkosi();
  const [tab, setTab] = useState(params?.tab && TABS.some(([id]) => id === params.tab) ? params.tab : 'campaigns');
  const [open, setOpen] = useState(params?.campaign ?? null);
  if (open !== null) return <Campaign key={`${product.slug}-${open}`} id={open} onBack={() => setOpen(null)} />;
  const Tab = TABS.find(([id]) => id === tab)[2];
  return (
    <Page>
      <div className="ad-tabs">
        <Tabs items={TABS.map(([id, label]) => ({ id, label }))} value={tab} onChange={setTab} label="Part of Ads" />
      </div>
      <Tab key={product.slug} onOpen={setOpen} show={setTab} />
    </Page>
  );
}
