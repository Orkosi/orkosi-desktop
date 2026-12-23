/**
 * Organic SEO › Blog — the articles of the product's blog: written here or drafted by Orkosi, then published on
 * its website and on the connected blogs; the calendar, the autopilot, where articles go and how they are written.
 *
 *   GET /api/marketing/blog?product_slug&status&q&limit&offset   the articles (_blog-articles.jsx)
 *   (the article: _blog-editor.jsx · calendar and autopilot: _blog-plan.jsx · where they go: _blog-publishing.jsx ·
 *    how they are written: _blog-settings.jsx; each names its own routes)
 */
import { useState } from 'react';
import { useOrkosi } from '../../context.js';
import { Icon, Page, Tabs } from '../../kit.jsx';
import ArticlesTab from './_blog-articles.jsx';
import Article from './_blog-editor.jsx';
import GenerateDialog from './_blog-generate.jsx';
import { AutopilotTab, CalendarTab } from './_blog-plan.jsx';
import PublishingTab from './_blog-publishing.jsx';
import SettingsTab from './_blog-settings.jsx';
import './seo.css';

const TABS = [
  ['articles', 'Articles', ArticlesTab],
  ['calendar', 'Calendar', CalendarTab],
  ['autopilot', 'Autopilot', AutopilotTab],
  ['publishing', 'Where they go', PublishingTab],
  ['settings', 'How they are written', SettingsTab],
];

export default function Blog() {
  const { product, params } = useOrkosi();
  const [tab, setTab] = useState('articles');
  const [open, setOpen] = useState(params?.article ?? null); // an article's id, or 'new'
  const [drafting, setDrafting] = useState(false);
  if (open !== null) return <Article key={`${product.slug}-${open}`} id={open} onBack={() => setOpen(null)} onCreated={setOpen} />;
  const Tab = TABS.find(([id]) => id === tab)[2];
  return (
    <Page
      actions={
        <>
          <button type="button" className="btn btn-sm" onClick={() => setOpen('new')}>
            <Icon name="pencil" /> Write an article
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setDrafting(true)}>
            <Icon name="sparkles" /> Draft it for me
          </button>
        </>
      }
    >
      {drafting && (
        <GenerateDialog
          onClose={() => setDrafting(false)}
          onStarted={() => {
            setDrafting(false);
            setTab('articles');
          }}
        />
      )}
      <Tabs items={TABS.map(([id, label]) => ({ id, label }))} value={tab} onChange={setTab} label="Part of the blog" />
      <Tab key={product.slug} onOpen={setOpen} />
    </Page>
  );
}
