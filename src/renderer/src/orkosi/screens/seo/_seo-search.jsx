/**
 * _seo-search.jsx — two tabs of SEO read from Google Search Console: Opportunities (./_seo-sc-opps.jsx) and Search
 * Console itself: the connection card (./_seo-sc-card.jsx) always, and once connected the clicks and times shown
 * against the period before, by day, the searches and the pages sorted and paged, and the blog's articles in search.
 *
 *   GET    /api/marketing/seo/sites/:id/performance?days=        `{ connected, synced_at, points, totals: { current, previous, change } }`
 *   GET    /api/marketing/seo/sites/:id/performance/rows?dimension=query|page&sort&limit&offset
 *   GET    /api/marketing/seo/sites/:id/performance/articles?limit&offset   `{ linked, total, items }`
 *   POST   /api/marketing/seo/sites/:id/performance/sync         reads Search Console now (free)
 */
import { useState } from 'react';
import { api, itemOf, listOf, totalOf } from '../../api.js';
import { Chart, Columns, Empty, Icon, Load, Panel, Skeleton, Stats, Table, Tabs, fmt, useAct, useLoad } from '../../kit.jsx';
import { Choose, Pager } from '../analytics/_parts.jsx';
import { ConsoleCard } from './_seo-sc-card.jsx';
import { DIMENSIONS, PAGE_SIZE, SORTS, changeWords, percent, positionText } from './_seo-sc-model.js';
import './seo-b.css';

export { OpportunitiesTab } from './_seo-sc-opps.jsx';

const DAYS = [
  { id: 7, label: '7 days' },
  { id: 28, label: '28 days' },
  { id: 90, label: '90 days' },
];

/** A figure of the period with how it moved against the period before, when there is one. */
const tile = (label, value, change, days, extra) => {
  const moved = changeWords(change, days, extra);
  return { label, value, hint: moved?.text, tone: moved?.tone === 'muted' ? undefined : moved?.tone };
};

/** The searches or the pages Google showed, sorted and paged. */
function Rows({ site, stamp }) {
  const [dimension, setDimension] = useState('page');
  const [sort, setSort] = useState('clicks');
  const [offset, setOffset] = useState(0);
  const rows = useLoad(
    () => api.get(`/marketing/seo/sites/${site.id}/performance/rows`, { dimension, sort, limit: PAGE_SIZE, offset }),
    [site.id, dimension, sort, offset, stamp],
  );
  const pick = (set) => (value) => {
    set(value);
    setOffset(0);
  };
  const items = listOf(rows.data);
  return (
    <Panel
      title={dimension === 'page' ? 'The pages they found' : 'What people searched'}
      hint="The last 28 days, against the 28 before."
      actions={
        <>
          <Tabs items={DIMENSIONS} value={dimension} onChange={pick(setDimension)} label="Group by" />
          <Choose label="Sort" value={sort} options={SORTS} onChange={pick(setSort)} />
        </>
      }
      flush
    >
      <Load state={rows} skeleton={<Skeleton rows={8} cols={6} />}>
        {(body) => (
          <>
            <Table
              label="Found on Google"
              rows={items}
              keyOf={(r) => r.key}
              empty={`Google reported no ${dimension === 'page' ? 'page' : 'search'} for the last 28 days.`}
              cols={[
                { key: 'key', label: dimension === 'query' ? 'Search' : 'Page', render: (r) => <span className="se-wrap">{r.key}</span> },
                { key: 'clicks', label: 'Clicks', align: 'right', render: (r) => fmt.num(r.clicks) },
                {
                  key: 'before',
                  label: 'Before',
                  align: 'right',
                  render: (r) => (r.previous ? <span className="muted">{fmt.num(r.previous.clicks)}</span> : ''),
                },
                { key: 'impressions', label: 'Times shown', align: 'right', render: (r) => fmt.num(r.impressions) },
                { key: 'ctr', label: 'Pressed', align: 'right', render: (r) => percent(r.ctr) },
                { key: 'position', label: 'Position', align: 'right', render: (r) => positionText(r.position) },
              ]}
            />
            <Pager offset={offset} limit={PAGE_SIZE} total={totalOf(body)} shown={items.length} onOffset={setOffset} thing="row" />
          </>
        )}
      </Load>
    </Panel>
  );
}

/** The blog's published articles and what Google makes of them. */
function Articles({ site, stamp }) {
  const read = useLoad(() => api.get(`/marketing/seo/sites/${site.id}/performance/articles`, { limit: 20 }), [site.id, stamp]);
  const data = itemOf(read.data);
  if (read.data !== undefined && data && data.linked === false) return null; // no product, no blog to read
  return (
    <Panel
      title="Articles in search"
      hint="The blog's published articles: how often Google showed them and how often they were pressed."
      flush
    >
      <Load
        state={read}
        skeleton={<Skeleton rows={3} cols={4} />}
        isEmpty={(b) => !itemOf(b)?.items?.length}
        empty={<p className="ok-none muted">No published article yet.</p>}
      >
        {(body) => (
          <Table
            label="Articles in search"
            rows={itemOf(body).items}
            cols={[
              { key: 'title', label: 'Article', render: (a) => <span className="se-wrap">{a.title}</span> },
              { key: 'primary_keyword', label: 'Keyword', render: (a) => a.primary_keyword || '' },
              {
                key: 'clicks',
                label: 'Clicks',
                align: 'right',
                render: (a) =>
                  Number(a.impressions) > 0 || Number(a.clicks) > 0 ? fmt.num(a.clicks) : <span className="muted">Not shown yet</span>,
              },
              { key: 'impressions', label: 'Times shown', align: 'right', render: (a) => fmt.num(a.impressions) },
              { key: 'position', label: 'Position', align: 'right', render: (a) => positionText(a.position) },
            ]}
          />
        )}
      </Load>
    </Panel>
  );
}

export function SearchConsoleTab({ site, onChanged }) {
  const base = `/marketing/seo/sites/${site.id}`;
  const connected = Boolean(site.gsc?.connected || site.gsc_connected);
  const [days, setDays] = useState(28);
  const [stamp, setStamp] = useState(0);
  const { run, busy } = useAct();
  const perf = useLoad(() => api.get(`${base}/performance`, { days }), [site.id, days, stamp], { skip: !connected });
  const again = () => setStamp((n) => n + 1);
  const sync = async () => {
    if (await run(() => api.post(`${base}/performance/sync`, {}), 'Read from Google.')) again();
  };
  const data = itemOf(perf.data);
  return (
    <div className="ok-stack">
      <ConsoleCard site={site} onChanged={onChanged} onSynced={again} />
      {connected && (
        <Panel
          title="Found on Google"
          hint={
            data?.synced_at
              ? `Read from Google ${fmt.ago(data.synced_at)}. Google reports with a delay of about two days.`
              : 'Clicks and times shown from Google, kept day by day.'
          }
          actions={
            <>
              <Tabs items={DAYS} value={days} onChange={setDays} label="Period" />
              <button type="button" className="btn btn-sm" disabled={busy} onClick={sync}>
                <Icon name="refresh-cw" /> Read now
              </button>
            </>
          }
        >
          <Load
            state={perf}
            skeleton={<Skeleton tiles={4} />}
            isEmpty={(b) => !itemOf(b)?.points?.length}
            empty={
              <Empty
                icon="search"
                title="No history yet"
                action={
                  <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={sync}>
                    Read now
                  </button>
                }
              >
                Press Read now to fetch the last 90 days from Google. After that the history is read every day.
              </Empty>
            }
          >
            {(body) => {
              const { points = [], totals } = itemOf(body);
              const now = totals?.current || {};
              const change = totals?.change || {};
              return (
                <>
                  <Stats
                    items={[
                      tile('Clicks', fmt.num(now.clicks), change.clicks, days),
                      tile('Times shown', fmt.num(now.impressions), change.impressions, days),
                      tile('Pressed when shown', percent(now.ctr) || 'Not known', change.ctr, days),
                      tile('Average position', positionText(now.position) || 'Not known', change.position, days, {
                        lowerIsBetter: true,
                        places: true,
                      }),
                    ]}
                  />
                  <Columns>
                    <div>
                      <p className="muted se-chart-name">Clicks by day</p>
                      <Chart
                        label="Clicks by day"
                        series={[{ label: 'Clicks', points: points.map((p) => ({ x: p.date, y: p.clicks })) }]}
                      />
                    </div>
                    <div>
                      <p className="muted se-chart-name">Times shown by day</p>
                      <Chart
                        label="Times shown by day"
                        series={[{ label: 'Times shown', points: points.map((p) => ({ x: p.date, y: p.impressions })) }]}
                      />
                    </div>
                  </Columns>
                </>
              );
            }}
          </Load>
        </Panel>
      )}
      {connected && <Rows site={site} stamp={stamp} />}
      {connected && <Articles site={site} stamp={stamp} />}
    </div>
  );
}
