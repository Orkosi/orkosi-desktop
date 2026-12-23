/**
 * _seo-links.jsx — the Backlinks tab of SEO (who links to the website), and the Competitors tab re-exported from
 * ./_seo-rivals.jsx. Each list is a report bought once and kept (./_seo-report.jsx): opening a tab reads what is
 * kept, and only a press that states its price asks for a new one.
 *
 *   GET    /api/marketing/seo/explorer/backlinks/{summary,referring-domains,links,anchors}?site_id=&sort&status&limit&offset
 *   GET    /api/marketing/seo/explorer/backlinks/history?months=3|6|12   `{ points: [{ date, new_backlinks, lost_backlinks }] }`
 *   GET    /api/marketing/seo/explorer/backlinks/export?kind&format&min_spam_score   a file, kept on this computer
 *          `missing: true` when nothing is kept; `fetch=true` buys it, `refresh=true` buys it anew
 */
import { useState } from 'react';
import { api, itemOf, listOf, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Chart, Out, Skeleton, Stats, Table, Tabs, fmt, useAct } from '../../kit.jsx';
import { Choose, Pager } from '../analytics/_parts.jsx';
import { numOr, useSeoPrices } from './_parts.jsx';
import { PricedButton, usePaidAsk } from './_price.jsx';
import { PAGE_SIZE, dofollowPercent, historySeries } from './_seo-explorer-model.js';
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

const SORTS = {
  'referring-domains': [
    ['authority', 'Strongest first'],
    ['backlinks', 'Most links first'],
    ['newest', 'Newest first'],
    ['spam', 'Highest spam score first'],
  ],
  links: [
    ['authority', 'Strongest first'],
    ['newest', 'Newest first'],
    ['spam', 'Highest spam score first'],
  ],
  anchors: [
    ['backlinks', 'Most links first'],
    ['referring_domains', 'Most websites first'],
  ],
};
const STATUSES = [
  { id: 'all', label: 'All' },
  { id: 'new', label: 'New' },
  { id: 'lost', label: 'Lost' },
];
const EMPTY = {
  all: 'No link was found. When another page links to this website, it shows here.',
  new: 'No new link: nothing new has been seen since the last check.',
  lost: 'No lost link: no link to this website has gone away recently.',
};
const MONTHS = [
  { id: 3, label: '3 months' },
  { id: 6, label: '6 months' },
  { id: 12, label: '12 months' },
];
const SPAM_LEVELS = [
  ['40', 'Spam score 40 or more'],
  ['60', 'Spam score 60 or more'],
  ['80', 'Spam score 80 or more'],
];

/** The lists as files: the websites or the links as a spreadsheet, and the disavow file Google accepts. */
function Export({ site, prices }) {
  const { toast } = useOrkosi();
  const [level, setLevel] = useState('60');
  const paid = usePaidAsk(prices);
  const { run, busy } = useAct();
  const save = async (what, label, priceKey) => {
    const yes = await paid.askAtPress({
      pick: (p) => p.reports?.[priceKey],
      title: `Keep ${label} on this computer?`,
      yes: 'Keep the file',
      effects: [
        'The full list is read from the data source, up to 1,000 rows',
        'A list read lately is answered from what is kept, and nothing is charged for it',
        'You choose where the file goes',
      ],
    });
    if (!yes) return;
    const day = new Date().toISOString().slice(0, 10);
    const name = what.format === 'disavow' ? `disavow-${day}.txt` : `${what.kind.replace('_', '-')}-${day}.csv`;
    const out = await run(() => api.save('/marketing/seo/explorer/backlinks/export', { site_id: site.id, ...what }, name));
    if (out?.saved) toast('Saved on this computer.', 'ok');
    prices.reload(true);
  };
  return (
    <div className="se-export">
      <span className="muted">Keep as a file</span>
      <PricedButton
        prices={prices}
        price={prices.report('referring_domains')}
        label="Websites (CSV)"
        icon="download"
        disabled={busy}
        onPress={() => save({ kind: 'referring_domains', format: 'csv' }, 'the websites that link here', 'referring_domains')}
      />
      <PricedButton
        prices={prices}
        price={prices.report('backlinks')}
        label="Links (CSV)"
        icon="download"
        disabled={busy}
        onPress={() => save({ kind: 'links', format: 'csv' }, 'the links', 'backlinks')}
      />
      <span className="se-inline">
        <Choose label="Which websites go into the disavow file" value={level} options={SPAM_LEVELS} onChange={setLevel} />
        <PricedButton
          prices={prices}
          price={prices.report('referring_domains')}
          label="Disavow file"
          icon="download"
          disabled={busy}
          title="The file Google Search Console accepts: the websites with that spam score or more"
          onPress={() =>
            save({ kind: 'referring_domains', format: 'disavow', min_spam_score: Number(level) }, 'the disavow file', 'referring_domains')
          }
        />
      </span>
      {paid.asking}
    </div>
  );
}

/** Links gained and links lost over time, two lines on one axis. */
function History({ site, prices }) {
  const [months, setMonths] = useState(6);
  return (
    <Report
      site={site}
      title="New and lost links"
      hint="How many links to this website appeared and how many went away, month by month."
      path="backlinks/history"
      query={{ months }}
      prices={prices}
      priceKey="backlinks_history"
      skeleton={<Skeleton height={180} />}
      actions={<Tabs items={MONTHS} value={months} onChange={setMonths} label="Period" />}
    >
      {(body) => {
        const series = historySeries(itemOf(body)?.points);
        if (series.empty) return <p className="muted">New and lost links show here once they have been seen for this website.</p>;
        return (
          <>
            <p className="muted se-chart-name">
              {fmt.num(series.gained)} new and {fmt.num(series.lost)} lost links in the last {months} months.
            </p>
            <Chart
              label="New and lost links"
              series={[
                { label: 'New links', points: series.rows.map((r) => ({ x: r.date, y: r.new_backlinks })) },
                { label: 'Lost links', points: series.rows.map((r) => ({ x: r.date, y: r.lost_backlinks })) },
              ]}
            />
          </>
        );
      }}
    </Report>
  );
}

/** One of the three lists, sorted, filtered by state for the links, and paged by the server. */
function List({ site, prices, list }) {
  const chosen = LISTS.find((l) => l.id === list);
  const [sort, setSortState] = useState(SORTS[list][0][0]);
  const [status, setStatusState] = useState('all');
  const [offset, setOffset] = useState(0);
  const setSort = (next) => {
    setSortState(next);
    setOffset(0);
  };
  const setStatus = (next) => {
    setStatusState(next);
    setSortState(next === 'new' ? 'newest' : 'authority');
    setOffset(0);
  };
  const query = { limit: PAGE_SIZE, offset, ...(list === 'links' ? { status } : {}), ...(status === 'lost' ? {} : { sort }) };
  return (
    <Report
      site={site}
      title={chosen.label}
      hint={list === 'anchors' ? 'The words other websites use when they link here.' : 'Who links to this website.'}
      path={`backlinks/${list}`}
      query={query}
      prices={prices}
      priceKey={chosen.price}
      skeleton={<Skeleton rows={6} cols={LIST_COLS[list].length} />}
      actions={
        <>
          {list === 'links' && <Tabs items={STATUSES} value={status} onChange={setStatus} label="Which links" />}
          {status !== 'lost' && <Choose label="Sort" value={sort} options={SORTS[list]} onChange={setSort} />}
        </>
      }
      flush
    >
      {(body) => {
        const rows = listOf(body);
        return (
          <>
            <Table
              label={chosen.label}
              rows={rows}
              keyOf={(r, n) => `${n}-${r.domain || r.source_url || r.anchor}`}
              cols={LIST_COLS[list]}
              empty={list === 'links' ? EMPTY[status] : EMPTY.all}
            />
            <Pager offset={offset} limit={PAGE_SIZE} total={totalOf(body)} shown={rows.length} onOffset={setOffset} thing="row" />
          </>
        );
      }}
    </Report>
  );
}

export function BacklinksTab({ site }) {
  const prices = useSeoPrices(site.id);
  const [list, setList] = useState('referring-domains');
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
            <>
              <Stats
                items={[
                  { label: 'Authority', value: numOr(s.authority, 'Not known'), hint: 'out of 100' },
                  { label: 'Links', value: numOr(s.backlinks, 'Not known') },
                  { label: 'Websites linking', value: numOr(s.referring_domains, 'Not known') },
                  { label: 'Counted by Google', value: followed === null ? 'Not known' : fmt.pct(followed, true), hint: 'of the links' },
                  { label: 'Broken links', value: numOr(s.broken_backlinks, 'Not known') },
                  { label: 'Spam score', value: numOr(s.spam_score, 'Not known') },
                ]}
              />
              <Export site={site} prices={prices} />
            </>
          );
        }}
      </Report>
      <History site={site} prices={prices} />
      <Tabs items={LISTS.map(({ id, label }) => ({ id, label }))} value={list} onChange={setList} label="Which list" />
      <List key={list} site={site} prices={prices} list={list} />
    </div>
  );
}

export { CompetitorsTab } from './_seo-rivals.jsx';
