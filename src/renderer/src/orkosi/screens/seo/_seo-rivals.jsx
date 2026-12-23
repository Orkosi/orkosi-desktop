/**
 * _seo-rivals.jsx — the Competitors tab of SEO: the country of the results, the competitors kept for the website
 * (marked in Share of voice, looked for in AI answers, one press away from the comparison) with the websites it is
 * offered to keep, how the website does in organic search, the keywords it is found for (each pickable), who is
 * found for the same searches, and the keywords one to three competitors have that it does not (./_seo-gap.jsx).
 *
 *   GET    /api/marketing/seo/explorer/organic/{overview,keywords,competitors}?site_id=&country=
 *   POST   /api/marketing/seo/explorer/gap   `{ site_id, competitors (1-3), country }` (spends)
 *   GET|POST /api/marketing/seo/sites/:id/competitors   DELETE …/competitors/:competitorId
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import {
  Badge,
  Empty,
  Field,
  Icon,
  Load,
  Meter,
  Modal,
  Out,
  Panel,
  Skeleton,
  Table,
  Tabs,
  fmt,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import { Choose } from '../analytics/_parts.jsx';
import { RowButton, numOr, useSeoPrices } from './_parts.jsx';
import {
  COMPETITOR_REFUSALS,
  MAX_COMPETITORS,
  countryName,
  organicStanding,
  positionSpread,
  spreadReading,
  toggleCompetitor,
} from './_seo-explorer-model.js';
import { Gap } from './_seo-gap.jsx';
import { TrackBar, pickColumn, usePicks } from './_seo-picks.jsx';
import { ExplorerGate, Report } from './_seo-report.jsx';
import './seo-b.css';

/** Where a suggestion comes from, as the customer reads it (the server's `source`). */
const SOURCE_WORDS = { setup: 'From your setup', search: 'Ranks for your keywords', report: 'From your competitor report' };

function AddCompetitor({ site, onClose, onAdded }) {
  const [domain, setDomain] = useState('');
  const [name, setName] = useState('');
  const { run, busy } = useAct();
  const add = async () => {
    const body = { domain: domain.trim(), ...(name.trim() ? { brand_name: name.trim() } : {}) };
    if (!(await run(() => api.post(`/marketing/seo/sites/${site.id}/competitors`, body), 'Competitor added.'))) return;
    onAdded();
    onClose();
  };
  return (
    <Modal title="Add a competitor" onClose={onClose} onSubmit={add} yes="Add" busy={busy} disabled={!domain.trim()}>
      <Field label="Website" hint="Its address, like example.com.">
        <input className="input" autoFocus value={domain} onChange={(e) => setDomain(e.target.value)} />
      </Field>
      <Field label="Name" hint="What people call it. The AI answers are searched for this name.">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
    </Modal>
  );
}

/** The competitors kept, each with Compare; under them the websites the site is offered to keep. */
function Saved({ site, read, compare, onCompare, refusal }) {
  const [adding, setAdding] = useState(false);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const rows = listOf(read.data);
  const max = read.data?.meta?.max;
  const full = Boolean(max) && rows.length >= max;
  const suggestions = (read.data?.meta?.suggestions || []).filter((s) => !rows.some((r) => r.domain === s.domain));
  const remove = async (c) => {
    if (!(await confirm({ title: `Remove ${c.domain}?`, body: 'It is no longer compared with you.', yes: 'Remove', danger: true }))) return;
    if (await run(() => api.del(`/marketing/seo/sites/${site.id}/competitors/${c.id}`), 'Competitor removed.')) read.reload(true);
  };
  const keep = async (s) => {
    const body = { domain: s.domain, ...(s.name ? { brand_name: s.name } : {}) };
    if (await run(() => api.post(`/marketing/seo/sites/${site.id}/competitors`, body), `${s.domain} is now a competitor.`))
      read.reload(true);
  };
  return (
    <Panel
      title="Your competitors"
      hint={`Marked in Share of voice, looked for in the AI answers, and one press away from the comparison below.${max ? ` Up to ${max}.` : ''}`}
      flush
      actions={
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={full}
          title={full ? 'The list is full.' : undefined}
          onClick={() => setAdding(true)}
        >
          <Icon name="plus" /> Add a competitor
        </button>
      }
    >
      {asking}
      {adding && <AddCompetitor site={site} onClose={() => setAdding(false)} onAdded={() => read.reload(true)} />}
      <Load
        state={read}
        skeleton={<Skeleton rows={3} cols={3} />}
        isEmpty={() => !rows.length}
        empty={
          <Empty icon="users" title="No competitor yet">
            Add a website you compete with. From then on it is marked in Share of voice and looked for in the AI answers, and one press puts
            it in the keyword comparison below.
          </Empty>
        }
      >
        {() => (
          <Table
            label="Competitors"
            rows={rows}
            cols={[
              { key: 'domain', label: 'Website', render: (c) => <Out href={`https://${c.domain}`}>{c.domain}</Out> },
              { key: 'brand_name', label: 'Name', render: (c) => c.brand_name || '' },
              {
                key: 'compare',
                label: 'Comparison',
                render: (c) => {
                  const on = compare.includes(c.domain);
                  return (
                    <button
                      type="button"
                      className={`btn btn-sm ${on ? 'btn-primary' : ''}`}
                      aria-pressed={on}
                      disabled={!on && compare.length >= MAX_COMPETITORS}
                      onClick={() => onCompare(c.domain)}
                    >
                      {on ? 'In the comparison' : 'Compare'}
                    </button>
                  );
                },
              },
              {
                key: 'x',
                label: '',
                align: 'right',
                render: (c) => <RowButton icon="trash-2" label={`Remove ${c.domain}`} disabled={busy} onClick={() => remove(c)} />,
              },
            ]}
          />
        )}
      </Load>
      {refusal && (
        <p className="se-warn se-pad" role="alert">
          {COMPETITOR_REFUSALS[refusal]}
        </p>
      )}
      {read.data !== undefined && !full && (
        <div className="se-suggested" data-state={suggestions.length ? 'ready' : 'none'}>
          <strong>Suggested competitors</strong>
          {suggestions.length ? (
            <ul className="se-list">
              {suggestions.slice(0, 6).map((s) => (
                <li key={s.domain} className="se-list-row">
                  <div className="se-two">
                    <span>{s.name ? `${s.name} · ${s.domain}` : s.domain}</span>
                    <span className="muted">{SOURCE_WORDS[s.source] || 'Suggested'}</span>
                  </div>
                  <button type="button" className="btn btn-sm" disabled={busy} onClick={() => keep(s)}>
                    <Icon name="plus" /> Keep
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">
              Nothing to suggest yet. Follow keywords, or read the "Found for the same searches" report below: the websites that show up for
              the same searches as yours are then offered here.
            </p>
          )}
        </div>
      )}
    </Panel>
  );
}

const STANDING = {
  unseen:
    'Google shows this website for no search yet. Follow the keywords it should be found for and run an audit: the first results come with the first pages Google reads.',
  early:
    'The website is at the start: a few keywords, none or few on the first page. Follow them in the Keywords tab and improve the pages that answer them.',
};

/** How the website does in Google's unpaid results: visits, keywords, the spread over the results pages, and what that means. */
function Overview({ site, prices, country, show }) {
  return (
    <Report
      site={site}
      title="Organic search"
      hint={`How the website does in Google's unpaid results in ${countryName(country)}.`}
      path="organic/overview"
      query={{ country }}
      prices={prices}
      priceKey="organic_overview"
      skeleton={<Skeleton tiles={3} />}
    >
      {(body) => {
        const d = itemOf(body);
        const spread = positionSpread(d.positions);
        const reading = spreadReading(spread);
        const standing = organicStanding(d);
        return (
          <div className="se-overview">
            <div className="se-figures">
              <div className="se-figure is-lead">
                <span>Visits a month</span>
                <strong>{numOr(d.traffic, 'Not known')}</strong>
                <span className="muted">From Google's unpaid results, estimated.</span>
              </div>
              <div className="se-figure">
                <span className="muted">Keywords it is found for</span>
                <strong>{numOr(d.keywords, 'Not known')}</strong>
              </div>
              <div className="se-figure">
                <span className="muted">On the first page</span>
                <strong>{standing.firstPage === null ? 'Not known' : fmt.num(standing.firstPage)}</strong>
              </div>
            </div>
            {spread.known && (
              <div className="se-spread">
                <strong>Where your keywords rank</strong>
                <ul>
                  {spread.bands.map((band) => (
                    <li key={band.key} data-band={band.key}>
                      <span className="muted">{band.label}</span>
                      <Meter value={band.count ? Math.max(band.percent, 2) : 0} of={100} tone="ok" />
                      <span className="se-num">{fmt.num(band.count ?? 0)}</span>
                    </li>
                  ))}
                </ul>
                {reading && (
                  <p className="muted">
                    {reading.firstPage > 0
                      ? `${fmt.num(reading.firstPage)} of ${fmt.num(reading.total)} keyword${reading.total === 1 ? '' : 's'} ${reading.firstPage === 1 ? 'is' : 'are'} on the first page, which is ${reading.share}%.`
                      : reading.total === 1
                        ? `The one keyword counted is not on the first page yet: it sits in ${reading.largest.label.toLowerCase()}.`
                        : `None of the ${fmt.num(reading.total)} keywords is on the first page yet.`}
                    {reading.total > 1 &&
                      ` ${reading.most ? 'Most of them sit' : 'The largest group sits'} in ${reading.largest.label.toLowerCase()}.`}
                  </p>
                )}
              </div>
            )}
            {STANDING[standing.stage] && (
              <p className="se-standing" data-stage={standing.stage}>
                <Icon name="lightbulb" /> <span>{STANDING[standing.stage]}</span>
                <button type="button" className="btn btn-sm" onClick={() => show('keywords')}>
                  Open Keywords
                </button>
              </p>
            )}
          </div>
        );
      }}
    </Report>
  );
}

const SORTS = [
  ['traffic', 'Most visits'],
  ['volume', 'Most searched'],
  ['position', 'Best position'],
];

/** The keywords the website is found for, sorted, each pickable. */
function OrganicKeywords({ site, prices, country, picks }) {
  const [sort, setSort] = useState('traffic');
  return (
    <Report
      site={site}
      title="Everything you are found for"
      hint="Every search this website shows up in, not only the ones you follow."
      path="organic/keywords"
      query={{ country, sort, limit: 50 }}
      prices={prices}
      priceKey="organic_keywords"
      skeleton={<Skeleton rows={6} cols={5} />}
      actions={<Choose label="Sort" value={sort} options={SORTS} onChange={setSort} />}
      flush
    >
      {(body) => {
        const rows = listOf(body);
        return (
          <>
            <Table
              label="Everything you are found for"
              rows={rows}
              keyOf={(r) => r.keyword}
              empty="It is not in any result yet."
              cols={[
                pickColumn(picks, rows),
                { key: 'keyword', label: 'Search' },
                { key: 'position', label: 'Position', align: 'right', render: (r) => numOr(r.position) },
                { key: 'search_volume', label: 'Searches a month', align: 'right', render: (r) => numOr(r.search_volume) },
                { key: 'traffic', label: 'Visits a month', align: 'right', render: (r) => numOr(r.traffic) },
              ]}
            />
            {rows.length > 0 && <TrackBar picks={picks} rows={rows} />}
          </>
        );
      }}
    </Report>
  );
}

function Rivals({ site, options, show }) {
  const prices = useSeoPrices(site.id);
  const picks = usePicks(site);
  const [country, setCountry] = useState(options.site?.country || 'us');
  const [compare, setCompare] = useState([]);
  const [refusal, setRefusal] = useState(null);
  const saved = useLoad(() => api.get(`/marketing/seo/sites/${site.id}/competitors`), [site.id]);
  const own = options.site?.domain || null;
  const toggle = (domain) => {
    const next = toggleCompetitor(compare, domain, { own, max: options.max_competitors || MAX_COMPETITORS });
    setCompare(next.list);
    setRefusal(next.refused);
  };
  const countries = [...new Set([country, ...(options.countries || [])])]
    .map((code) => [code, countryName(code)])
    .sort((a, b) => a[1].localeCompare(b[1]));
  return (
    <div className="ok-stack">
      <div className="se-toolbar">
        <span className="muted">Search results in</span>
        <Choose label="Country of the search results" value={country} options={countries} onChange={setCountry} />
      </div>
      <Saved site={site} read={saved} compare={compare} onCompare={toggle} refusal={refusal} />
      <Overview site={site} prices={prices} country={country} show={show} />
      <OrganicKeywords key={country} site={site} prices={prices} country={country} picks={picks} />
      <Report
        site={site}
        title="Found for the same searches"
        hint="Websites that show up in the same results as this one. Keep one to compare with it."
        path="organic/competitors"
        query={{ country }}
        prices={prices}
        priceKey="organic_competitors"
        skeleton={<Skeleton rows={5} cols={4} />}
        flush
      >
        {(body) => (
          <Table
            label="Found for the same searches"
            rows={listOf(body)}
            keyOf={(r) => r.domain}
            cols={[
              { key: 'domain', label: 'Website', render: (r) => <Out href={`https://${r.domain}`}>{r.domain}</Out> },
              { key: 'shared_keywords', label: 'Keywords in common', align: 'right', render: (r) => numOr(r.shared_keywords) },
              { key: 'keywords', label: 'Keywords', align: 'right', render: (r) => numOr(r.keywords) },
              { key: 'traffic', label: 'Visits a month', align: 'right', render: (r) => numOr(r.traffic) },
              {
                key: 'compare',
                label: '',
                align: 'right',
                render: (r) => {
                  const on = compare.includes(r.domain);
                  return (
                    <button
                      type="button"
                      className={`btn btn-sm ${on ? 'btn-primary' : ''}`}
                      aria-pressed={on}
                      onClick={() => toggle(r.domain)}
                    >
                      {on ? 'In the comparison' : 'Compare'}
                    </button>
                  );
                },
              },
            ]}
          />
        )}
      </Report>
      <Gap site={site} prices={prices} country={country} compare={compare} onCompare={toggle} picks={picks} />
    </div>
  );
}

export function CompetitorsTab({ site, show }) {
  return <ExplorerGate site={site}>{(options) => <Rivals site={site} options={options} show={show} />}</ExplorerGate>;
}
