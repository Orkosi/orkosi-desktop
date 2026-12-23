/**
 * _seo-links.jsx — two tabs of SEO about the web around the website: Backlinks (who links to it) and Competitors
 * (who is found for the same searches, and the keywords they have that it does not). Each list is a report bought
 * once and kept: opening a tab reads what is kept, and only a press that states its price asks for a new one.
 *
 *   GET    /api/marketing/seo/explorer/backlinks/{summary,referring-domains,links,anchors}?site_id=
 *   GET    /api/marketing/seo/explorer/organic/{overview,keywords,competitors}?site_id=
 *          `missing: true` when nothing is kept; `fetch=true` buys it, `refresh=true` buys it anew
 *   POST   /api/marketing/seo/explorer/gap                `{ site_id, competitors }` (spends)
 *   GET|POST /api/marketing/seo/sites/:id/competitors     DELETE …/competitors/:competitorId
 *   POST   /api/marketing/seo/sites/:id/keywords          follows a keyword of the comparison
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import {
  Badge,
  Empty,
  Field,
  Icon,
  Load,
  Modal,
  Out,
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
import { RowButton, numOr, useSeoPrices } from './_parts.jsx';
import { PricedButton, usePaidAsk } from './_price.jsx';
import { sumPrices, times } from './_price-words.js';
import { MAX_COMPETITORS, REFUSAL_WORDS, dofollowPercent, errorKind, freshnessWords } from './_seo-explorer-model.js';
import './seo-b.css';

/** A report the data source refused: the calm words of that refusal, and a retry only when one makes sense. */
function Refused({ error, onRetry }) {
  const kind = errorKind(error);
  const words = REFUSAL_WORDS[kind] || REFUSAL_WORDS.other;
  return (
    <div className="se-refused" role="alert" data-state="error" data-kind={kind}>
      <p>
        <strong>{words.title}</strong>
      </p>
      <p className="muted">{words.words || error?.message || 'Something went wrong while reading it.'}</p>
      {words.retry && (
        <button type="button" className="btn btn-sm" onClick={onRetry}>
          <Icon name="refresh-cw" /> Try again
        </button>
      )}
    </div>
  );
}

/**
 * One bought report: what is kept of it, or the button that buys it. `children(body)` draws it. `prices` and `key`
 * name the price of a new read; the press re-reads the prices and asks with what it read.
 */
function Report({ site, title, hint, path, prices, priceKey, flush = false, skeleton, children }) {
  const read = useLoad(() => api.get(`/marketing/seo/explorer/${path}`, { site_id: site.id }), [site.id, path]);
  const paid = usePaidAsk(prices);
  const { run, busy } = useAct();
  const meta = read.data?.meta || itemOf(read.data) || {};
  const missing = Boolean(meta.missing || itemOf(read.data)?.missing);
  const price = prices.report(priceKey);
  const buy = async () => {
    const what = missing ? 'fetch' : 'refresh';
    const yes = await paid.askAtPress({
      pick: (p) => p.reports?.[priceKey],
      title: `Read ${title.toLowerCase()}?`,
      yes: missing ? 'Read it' : 'Read again',
      effects: [
        'Orkosi asks its search data source once and keeps the answer',
        missing ? 'Opening the report again later is free' : 'The kept report is replaced by the new one; opening it again later is free',
      ],
    });
    if (!yes) return;
    const out = await run(() => api.get(`/marketing/seo/explorer/${path}`, { site_id: site.id, [what]: true }));
    if (!out) return;
    read.setData(out);
    prices.reload(true);
  };
  const old = freshnessWords(meta);
  const when = meta.fetched_at ? `Read ${fmt.ago(meta.fetched_at)}.` : hint;
  return (
    <Panel
      title={title}
      hint={old ? `${when} ${old}` : when}
      flush={flush && !missing && !read.error}
      actions={
        !missing &&
        read.data !== undefined && (
          <PricedButton prices={prices} price={price} label="Read again" icon="refresh-cw" disabled={busy} onPress={buy} />
        )
      }
    >
      {paid.asking}
      {read.error ? (
        <Refused error={read.error} onRetry={() => read.reload()} />
      ) : (
        <Load
          state={read}
          skeleton={skeleton}
          isEmpty={() => missing}
          empty={
            <div className="se-buy" data-state="empty">
              <p className="muted">Not read yet. Nothing is charged until you press the button.</p>
              <PricedButton prices={prices} price={price} label="Read it" primary disabled={busy} onPress={buy} />
            </div>
          }
        >
          {children}
        </Load>
      )}
    </Panel>
  );
}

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

function AddCompetitor({ site, suggestions, onClose, onAdded }) {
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
      {suggestions.length > 0 && (
        <div className="se-inline">
          <span className="muted">Suggested:</span>
          {suggestions.slice(0, 6).map((s) => (
            <button
              key={s.domain}
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setDomain(s.domain);
                setName(s.name || '');
              }}
            >
              {s.domain}
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
}

const SIDES = [
  { id: 'missing', label: 'You are not found' },
  { id: 'weak', label: 'You are lower' },
];

/** The keywords competitors are found for and this website is not, or lower: asked with a press. */
/** The price of one comparison: two look-ups for each competitor, each at its own price. */
const gapPrice = (reports, count) => times(sumPrices([reports?.gap_missing, reports?.gap_shared]), count);

function Gap({ site, competitors, prices }) {
  const [out, setOut] = useState(null);
  const [side, setSide] = useState('missing');
  const paid = usePaidAsk(prices);
  const { run, busy } = useAct();
  const names = competitors.slice(0, MAX_COMPETITORS).map((c) => c.domain);
  const price = gapPrice(prices.data?.reports, names.length);
  const compare = async () => {
    const yes = await paid.askAtPress({
      pick: (p) => gapPrice(p.reports, names.length),
      title: 'Compare the keywords?',
      yes: 'Compare',
      effects: [
        `Orkosi looks up what ${names.join(', ')} ${names.length === 1 ? 'is' : 'are'} found for`,
        'Two look-ups for each competitor: the keywords you are not found for, and the ones you are lower for',
        'The answer is kept for a while, so comparing again soon is answered from it',
      ],
    });
    if (!yes) return;
    const found = await run(() => api.post('/marketing/seo/explorer/gap', { site_id: site.id, competitors: names }));
    if (!found) return;
    setOut(itemOf(found));
    prices.reload(true);
  };
  const follow = (kw) =>
    run(
      () => api.post(`/marketing/seo/sites/${site.id}/keywords`, { keywords: [kw.keyword], source: 'research' }),
      `"${kw.keyword}" is now followed.`,
    );
  const kept = out?.cached && out?.fetched_at ? ` Answered from the comparison kept ${fmt.ago(out.fetched_at)}.` : '';
  return (
    <Panel
      title="Keywords they have and you do not"
      hint={`Compared with the first ${MAX_COMPETITORS} competitors.${kept}`}
      flush={Boolean(out)}
      actions={
        <PricedButton
          prices={prices}
          price={price}
          label="Compare"
          primary
          disabled={busy || !names.length}
          title={names.length ? undefined : 'Add a competitor first'}
          onPress={compare}
        />
      }
    >
      {paid.asking}
      {!out ? (
        <p className="muted" data-state="empty">
          {names.length ? 'Nothing is looked up until you press Compare.' : 'Add a competitor first.'}
        </p>
      ) : (
        <>
          <div className="se-pad">
            <Tabs
              items={SIDES.map((s) => ({ ...s, count: (out[s.id] || []).length }))}
              value={side}
              onChange={setSide}
              label="Which keywords"
            />
          </div>
          <Table
            label="Keywords they have"
            rows={out[side] || []}
            keyOf={(r) => r.keyword}
            empty="None were found."
            cols={[
              { key: 'keyword', label: 'Keyword' },
              { key: 'search_volume', label: 'Searches a month', align: 'right', render: (r) => numOr(r.search_volume, 'Not known') },
              { key: 'difficulty', label: 'Difficulty', align: 'right', render: (r) => numOr(r.difficulty) },
              ...(side === 'weak' ? [{ key: 'site_position', label: 'You', align: 'right' }] : []),
              { key: 'best', label: 'Them', render: (r) => (r.competitors || []).map((c) => `${c.domain} at ${c.position}`).join(', ') },
              {
                key: 'follow',
                label: '',
                align: 'right',
                render: (r) => <RowButton icon="plus" label={`Follow ${r.keyword}`} disabled={busy} onClick={() => follow(r)} />,
              },
            ]}
          />
        </>
      )}
    </Panel>
  );
}

export function CompetitorsTab({ site }) {
  const prices = useSeoPrices(site.id);
  const [adding, setAdding] = useState(false);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const read = useLoad(() => api.get(`/marketing/seo/sites/${site.id}/competitors`), [site.id]);
  const rows = listOf(read.data);
  const remove = async (c) => {
    if (!(await confirm({ title: `Remove ${c.domain}?`, body: 'It is no longer compared with you.', yes: 'Remove', danger: true }))) return;
    if (await run(() => api.del(`/marketing/seo/sites/${site.id}/competitors/${c.id}`), 'Competitor removed.')) read.reload(true);
  };
  return (
    <div className="ok-stack">
      {asking}
      {adding && (
        <AddCompetitor
          site={site}
          suggestions={read.data?.meta?.suggestions || []}
          onClose={() => setAdding(false)}
          onAdded={() => read.reload(true)}
        />
      )}
      <Panel
        title="Competitors"
        hint={read.data?.meta?.max ? `Up to ${read.data.meta.max}.` : undefined}
        flush
        actions={
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setAdding(true)}>
            <Icon name="plus" /> Add a competitor
          </button>
        }
      >
        <Load
          state={read}
          skeleton={<Skeleton rows={3} cols={3} />}
          isEmpty={() => !rows.length}
          empty={
            <Empty icon="users" title="No competitor yet">
              Add the websites that compete for the same customers, to compare keywords and AI answers with them.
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
                  key: 'x',
                  label: '',
                  align: 'right',
                  render: (c) => <RowButton icon="trash-2" label={`Remove ${c.domain}`} disabled={busy} onClick={() => remove(c)} />,
                },
              ]}
            />
          )}
        </Load>
      </Panel>
      <Gap site={site} competitors={rows} prices={prices} />
      <Report
        site={site}
        title="Found for the same searches"
        hint="Websites that show up in the same results as this one."
        path="organic/competitors"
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
            ]}
          />
        )}
      </Report>
      <Report
        site={site}
        title="Everything you are found for"
        hint="Every search this website shows up in, not only the ones you follow."
        path="organic/keywords"
        prices={prices}
        priceKey="organic_keywords"
        skeleton={<Skeleton rows={6} cols={4} />}
        flush
      >
        {(body) => (
          <Table
            label="Everything you are found for"
            rows={listOf(body)}
            keyOf={(r) => r.keyword}
            empty="It is not in any result yet."
            cols={[
              { key: 'keyword', label: 'Search' },
              { key: 'position', label: 'Position', align: 'right', render: (r) => numOr(r.position) },
              { key: 'search_volume', label: 'Searches a month', align: 'right', render: (r) => numOr(r.search_volume) },
              { key: 'traffic', label: 'Visits a month', align: 'right', render: (r) => numOr(r.traffic) },
            ]}
          />
        )}
      </Report>
    </div>
  );
}
