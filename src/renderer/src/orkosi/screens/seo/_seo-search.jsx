/**
 * _seo-search.jsx — two tabs of SEO read from Google Search Console: Opportunities (searches one step from more
 * clicks, pages that lose them, who shares the results) and Search Console itself (connect, read again, disconnect;
 * clicks over time, the searches and the pages).
 *
 *   GET    /api/marketing/seo/sites/:id/quick-wins | content-decay | share-of-voice
 *   GET    /api/marketing/seo/sites/:id/performance?days=        clicks, times shown, position, by day
 *   GET    /api/marketing/seo/sites/:id/performance/rows?dimension=query|page
 *   POST   /api/marketing/seo/sites/:id/performance/sync         reads Search Console now
 *   GET    /api/marketing/seo/sites/:id/gsc/connect              `{ url }`: Google's consent page (the person's browser)
 *   DELETE /api/marketing/seo/sites/:id/gsc                      disconnects it
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { webPathOf } from '../../nav.js';
import { call } from '../../../desktop.js';
import {
  Badge,
  Chart,
  Empty,
  Icon,
  Load,
  Meter,
  Panel,
  Skeleton,
  Stats,
  Table,
  Tabs,
  fmt,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import { numOr } from './_parts.jsx';

const ACTION = {
  improve_snippet: 'Write a better title and description: it is seen, but few press it',
  move_up: 'Improve the page to move up: it is close to the first results',
};
const round1 = (v) => (v === null || v === undefined ? '' : Math.round(Number(v) * 10) / 10);

export function OpportunitiesTab({ site, show }) {
  const base = `/marketing/seo/sites/${site.id}`;
  const wins = useLoad(() => api.get(`${base}/quick-wins`, { limit: 25 }), [site.id]);
  const decay = useLoad(() => api.get(`${base}/content-decay`, { limit: 25 }), [site.id]);
  const voice = useLoad(() => api.get(`${base}/share-of-voice`), [site.id]);
  return (
    <div className="ok-stack">
      <Panel title="Within reach" hint="Searches where a small change can bring more people." flush>
        <Load
          state={wins}
          skeleton={<Skeleton rows={5} cols={6} />}
          isEmpty={(b) => !listOf(b).length}
          empty={
            <Empty
              icon="lightbulb"
              title="Nothing within reach yet"
              action={
                !site.gsc?.connected && (
                  <button type="button" className="btn btn-sm" onClick={() => show('console')}>
                    Connect Search Console
                  </button>
                )
              }
            >
              These come from Google Search Console, or from the positions of the keywords you follow.
            </Empty>
          }
        >
          {(body) => (
            <Table
              label="Within reach"
              rows={listOf(body)}
              keyOf={(r) => r.keyword}
              cols={[
                { key: 'keyword', label: 'Search' },
                { key: 'position', label: 'Position', align: 'right', render: (r) => round1(r.position) },
                { key: 'impressions', label: 'Times shown', align: 'right', render: (r) => numOr(r.impressions) },
                { key: 'clicks', label: 'Clicks', align: 'right', render: (r) => numOr(r.clicks) },
                {
                  key: 'potential_clicks',
                  label: 'Could bring',
                  align: 'right',
                  render: (r) => (r.potential_clicks ? `${fmt.num(r.potential_clicks)} more` : ''),
                },
                {
                  key: 'action',
                  label: 'What to do',
                  render: (r) => <span className="se-wrap">{ACTION[r.action] || fmt.words(r.action)}</span>,
                },
              ]}
            />
          )}
        </Load>
      </Panel>
      <Panel title="Losing people" hint="Pages that got fewer clicks in the last 28 days than in the 28 before." flush>
        <Load
          state={decay}
          skeleton={<Skeleton rows={4} cols={4} />}
          isEmpty={(b) => !listOf(b).length}
          empty={<p className="ok-none muted">No page is losing clicks, or Search Console has not been read yet.</p>}
        >
          {(body) => (
            <Table
              label="Losing people"
              rows={listOf(body)}
              keyOf={(r) => r.key}
              cols={[
                { key: 'key', label: 'Page' },
                { key: 'previous_clicks', label: 'Before', align: 'right', render: (r) => numOr(r.previous_clicks) },
                { key: 'clicks', label: 'Now', align: 'right', render: (r) => numOr(r.clicks) },
                { key: 'position', label: 'Position', align: 'right', render: (r) => round1(r.position) },
              ]}
            />
          )}
        </Load>
      </Panel>
      <Panel title="Who gets the clicks" hint="For the keywords you follow, from the results of the last check.">
        <Load
          state={voice}
          skeleton={<Skeleton lines={5} />}
          isEmpty={(b) => !itemOf(b)?.domains?.length}
          empty={<p className="muted">Known once the positions of the followed keywords were checked.</p>}
        >
          {(body) => (
            <div className="se-cats">
              {itemOf(body)
                .domains.slice(0, 10)
                .map((d) => (
                  <div key={d.domain} className="se-cat">
                    <span className="se-inline">
                      {d.domain} {d.own && <Badge tone="ok">Yours</Badge>}
                      {d.competitor && <Badge tone="warn">Competitor</Badge>}
                    </span>
                    <Meter value={d.share_pct} of={100} tone="ok" />
                    <span className="num">{fmt.pct(d.share_pct, true)}</span>
                  </div>
                ))}
            </div>
          )}
        </Load>
      </Panel>
    </div>
  );
}

const DAYS = [
  { id: 7, label: '7 days' },
  { id: 28, label: '28 days' },
  { id: 90, label: '90 days' },
];
const SEEN = [
  { id: 'query', label: 'Searches' },
  { id: 'page', label: 'Pages' },
];

/** Google's consent page opens in the browser; "look again" reads the website once the person is back. */
function Connect({ site, onChanged }) {
  const { product, page } = useOrkosi();
  const [opened, setOpened] = useState(false);
  const { run, busy } = useAct();
  const open = async () => {
    const back = webPathOf(page, product);
    const out = await run(() => api.get(`/marketing/seo/sites/${site.id}/gsc/connect`, back ? { return_to: back } : undefined));
    if (!out?.url) return;
    await call('open:external', out.url).catch(() => {});
    setOpened(true);
  };
  return (
    <Empty
      icon="search"
      title="See what Google knows about the website"
      action={
        <div className="row">
          <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={open}>
            Connect with Google (opens in the browser) <Icon name="external-link" size={12} />
          </button>
          {opened && (
            <button type="button" className="btn btn-sm" onClick={onChanged}>
              I am done, look again
            </button>
          )}
        </div>
      }
    >
      Google Search Console tells which searches show the website, how often it is pressed and where it stands. It is free. Google asks you
      to agree on its own page.
    </Empty>
  );
}

export function SearchConsoleTab({ site, onChanged }) {
  const base = `/marketing/seo/sites/${site.id}`;
  const connected = Boolean(site.gsc?.connected);
  const [days, setDays] = useState(28);
  const [seen, setSeen] = useState('query');
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const perf = useLoad(() => api.get(`${base}/performance`, { days }), [site.id, days], { skip: !connected });
  const rows = useLoad(() => api.get(`${base}/performance/rows`, { dimension: seen, limit: 50 }), [site.id, seen], { skip: !connected });
  if (!connected) return <Connect site={site} onChanged={onChanged} />;

  const sync = async () => {
    if (!(await run(() => api.post(`${base}/performance/sync`, {}), 'Read from Google.'))) return;
    perf.reload(true);
    rows.reload(true);
  };
  const disconnect = async () => {
    const body = 'Orkosi stops reading it. Nothing changes at Google, and you can connect it again.';
    if (!(await confirm({ title: 'Disconnect Search Console?', body, yes: 'Disconnect', danger: true }))) return;
    if (await run(() => api.del(`${base}/gsc`), 'Search Console disconnected.')) onChanged();
  };
  return (
    <div className="ok-stack">
      {asking}
      <Panel
        title="Found on Google"
        hint={site.gsc?.property || undefined}
        actions={
          <>
            <Tabs items={DAYS} value={days} onChange={setDays} label="Period" />
            <button type="button" className="btn btn-sm" disabled={busy} onClick={sync}>
              <Icon name="refresh-cw" /> Read again
            </button>
            <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={disconnect}>
              Disconnect
            </button>
          </>
        }
      >
        <Load state={perf} skeleton={<Skeleton tiles={4} />}>
          {(body) => {
            const { points = [], totals, synced_at: at } = itemOf(body) || {};
            const now = totals?.current || {};
            return (
              <>
                <Stats
                  items={[
                    { label: 'Clicks', value: numOr(now.clicks, '0') },
                    { label: 'Times shown', value: numOr(now.impressions, '0') },
                    { label: 'Clicked when shown', value: now.ctr === undefined ? 'Not known' : fmt.pct(now.ctr) },
                    { label: 'Average position', value: round1(now.position) || 'Not known' },
                  ]}
                />
                <Chart label="Clicks by day" series={[{ label: 'Clicks', points: points.map((p) => ({ x: p.date, y: p.clicks })) }]} />
                {at && <p className="se-note">Read {fmt.ago(at)}.</p>}
              </>
            );
          }}
        </Load>
      </Panel>
      <Panel
        title={seen === 'query' ? 'What people searched' : 'The pages they found'}
        hint="The last 28 days."
        actions={<Tabs items={SEEN} value={seen} onChange={setSeen} label="Show" />}
        flush
      >
        <Load state={rows} skeleton={<Skeleton rows={8} cols={5} />}>
          {(body) => (
            <Table
              label="Found on Google"
              rows={listOf(body)}
              keyOf={(r) => r.key}
              empty="Google has nothing to show for these days yet."
              cols={[
                { key: 'key', label: seen === 'query' ? 'Search' : 'Page' },
                { key: 'clicks', label: 'Clicks', align: 'right', render: (r) => numOr(r.clicks) },
                { key: 'impressions', label: 'Times shown', align: 'right', render: (r) => numOr(r.impressions) },
                { key: 'ctr', label: 'Clicked when shown', align: 'right', render: (r) => fmt.pct(r.ctr) },
                { key: 'position', label: 'Position', align: 'right', render: (r) => round1(r.position) },
              ]}
            />
          )}
        </Load>
      </Panel>
    </div>
  );
}
