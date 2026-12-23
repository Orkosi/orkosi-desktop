/**
 * _seo-links.jsx — the Backlinks tab of SEO (who links to the website), and the Competitors tab re-exported from
 * ./_seo-rivals.jsx. Each list is a report bought once and kept (./_seo-report.jsx): opening a tab reads what is
 * kept, and only a press that states its price asks for a new one.
 *
 *   GET    /api/marketing/seo/explorer/backlinks/{summary,referring-domains,links,anchors}?site_id=
 *          `missing: true` when nothing is kept; `fetch=true` buys it, `refresh=true` buys it anew
 */
import { useState } from 'react';
import { itemOf, listOf } from '../../api.js';
import { Badge, Out, Skeleton, Stats, Table, Tabs, fmt } from '../../kit.jsx';
import { numOr, useSeoPrices } from './_parts.jsx';
import { dofollowPercent } from './_seo-explorer-model.js';
import { Report } from './_seo-report.jsx';
import './seo-b.css';

const LISTS = [
  { id: 'referring-domains', label: 'Websites', price: 'referring_domains' },
  { id: 'links', label: 'Links', price: 'backlinks' },
  { id: 'anchors', label: 'Words of the links', price: 'anchors' },
];
const LIST_COLS = {
  'referring-domains': [
    { key: 'domain', label: 'Website', render: (r) => (r.domain ? <Out href={`https://${r.domain}`}>{r.domain}</Out> : 'Not known') },
    { key: 'authority', label: 'Authority', align: 'right', render: (r) => numOr(r.authority) },
    { key: 'spam_score', label: 'Spam score', align: 'right', render: (r) => numOr(r.spam_score) },
    { key: 'backlinks', label: 'Links', align: 'right', render: (r) => numOr(r.backlinks) },
    { key: 'first_seen', label: 'First seen', render: (r) => fmt.date(r.first_seen) },
  ],
  links: [
    {
      key: 'source_url',
      label: 'From',
      render: (r) => (
        <span className="se-two">
          <span>{r.source_title || r.source_domain || 'A page'}</span>
          {r.source_url && <Out href={r.source_url}>{r.source_domain || r.source_url}</Out>}
        </span>
      ),
    },
    { key: 'anchor', label: 'Words of the link', render: (r) => r.anchor || 'No text' },
    {
      key: 'state',
      label: 'State',
      render: (r) => (
        <span className="se-inline">
          {r.dofollow === false ? <Badge>Not counted by Google</Badge> : r.dofollow && <Badge tone="ok">Counted by Google</Badge>}
          {r.is_new && <Badge tone="info">New</Badge>}
          {r.is_lost && <Badge tone="warn">Lost</Badge>}
        </span>
      ),
    },
    { key: 'source_authority', label: 'Authority', align: 'right', render: (r) => numOr(r.source_authority) },
    { key: 'first_seen', label: 'First seen', render: (r) => fmt.date(r.first_seen) },
  ],
  anchors: [
    { key: 'anchor', label: 'Words', render: (r) => r.anchor || 'No text (a picture or an empty link)' },
    { key: 'backlinks', label: 'Links', align: 'right', render: (r) => numOr(r.backlinks) },
    { key: 'referring_domains', label: 'Websites', align: 'right', render: (r) => numOr(r.referring_domains) },
    { key: 'first_seen', label: 'First seen', render: (r) => fmt.date(r.first_seen) },
  ],
};

export function BacklinksTab({ site }) {
  const prices = useSeoPrices(site.id);
  const [list, setList] = useState('referring-domains');
  const chosen = LISTS.find((l) => l.id === list);
  return (
    <div className="ok-stack">
      <Report
        site={site}
        title="Links to the website"
        hint="How many pages of other websites link to this one, and how strong they are."
        path="backlinks/summary"
        prices={prices}
        priceKey="backlinks_summary"
        skeleton={<Skeleton tiles={5} />}
      >
        {(body) => {
          const s = itemOf(body);
          const followed = dofollowPercent(s);
          return (
            <Stats
              items={[
                { label: 'Authority', value: numOr(s.authority, 'Not known') },
                { label: 'Links', value: numOr(s.backlinks, 'Not known') },
                { label: 'Websites linking', value: numOr(s.referring_domains, 'Not known') },
                { label: 'Counted by Google', value: followed === null ? 'Not known' : fmt.pct(followed, true), hint: 'of the links' },
                { label: 'Broken links', value: numOr(s.broken_backlinks, 'Not known') },
                { label: 'Spam score', value: numOr(s.spam_score, 'Not known') },
              ]}
            />
          );
        }}
      </Report>
      <Tabs items={LISTS.map(({ id, label }) => ({ id, label }))} value={list} onChange={setList} label="Which list" />
      <Report
        key={list}
        site={site}
        title={chosen.label}
        hint={list === 'anchors' ? 'The words other websites use when they link here.' : 'Who links to this website.'}
        path={`backlinks/${list}`}
        prices={prices}
        priceKey={chosen.price}
        skeleton={<Skeleton rows={6} cols={LIST_COLS[list].length} />}
        flush
      >
        {(body) => (
          <Table
            label={chosen.label}
            rows={listOf(body)}
            keyOf={(r, n) => `${n}-${r.domain || r.source_url || r.anchor}`}
            cols={LIST_COLS[list]}
            empty="No link was found."
          />
        )}
      </Report>
    </div>
  );
}

export { CompetitorsTab } from './_seo-rivals.jsx';
