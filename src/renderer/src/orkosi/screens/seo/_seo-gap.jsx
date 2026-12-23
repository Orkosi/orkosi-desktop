/**
 * _seo-gap.jsx — the keyword gap of the Competitors tab: the website against one to three competitors, the keywords
 * they are found for and it is not ("You are not found"), and the ones both are found for with the website lower
 * ("You are lower"). Asked with a press that states its price (two look-ups for each competitor), pickable, paged.
 *
 *   POST /api/marketing/seo/explorer/gap   `{ site_id, competitors, country, refresh? }` →
 *     `{ competitors: [{ domain, missing_total, shared_total }], limit, missing, weak, fetched_at, cached, stale }`
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Icon, Panel, Table, Tabs, fmt, useAct } from '../../kit.jsx';
import { Pager } from '../analytics/_parts.jsx';
import { numOr } from './_parts.jsx';
import { PricedButton, usePaidAsk } from './_price.jsx';
import { sumPrices, times } from './_price-words.js';
import { MAX_COMPETITORS, PAGE_SIZE, countryName } from './_seo-explorer-model.js';
import { TrackBar, pickColumn } from './_seo-picks.jsx';
import './seo-b.css';

const SIDES = [
  { id: 'missing', label: 'You are not found' },
  { id: 'weak', label: 'You are lower' },
];
/** The price of one comparison: two look-ups for each competitor, each at its own price. */
const gapPrice = (reports, count) => times(sumPrices([reports?.gap_missing, reports?.gap_shared]), count);
const ahead = (r) => (r.competitors || []).map((c) => `${c.domain} at ${c.position}`).join(', ');

/** The keywords competitors are found for and this website is not, or lower: asked with a press, pickable, paged. */
export function Gap({ site, prices, country, compare, onCompare, picks }) {
  const [out, setOut] = useState(null);
  const [side, setSideState] = useState('missing');
  const [offset, setOffset] = useState(0);
  const paid = usePaidAsk(prices);
  const { run, busy } = useAct();
  const price = gapPrice(prices.data?.reports, compare.length);
  const setSide = (next) => {
    setSideState(next);
    setOffset(0);
  };
  const compareNow = async (refresh = false) => {
    const yes = await paid.askAtPress({
      pick: (p) => gapPrice(p.reports, compare.length),
      title: refresh ? 'Compare the keywords again?' : 'Compare the keywords?',
      yes: 'Compare',
      effects: [
        `Orkosi looks up what ${compare.join(', ')} ${compare.length === 1 ? 'is' : 'are'} found for in ${countryName(country)}`,
        'Two look-ups for each competitor: the keywords you are not found for, and the ones you are lower for',
        'The answer is kept for a while, so comparing again soon is answered from it',
      ],
    });
    if (!yes) return;
    const found = await run(() => api.post('/marketing/seo/explorer/gap', { site_id: site.id, competitors: compare, country, refresh }));
    if (!found) return;
    setOut(itemOf(found));
    setOffset(0);
    prices.reload(true);
  };
  const rows = out ? out[side] || [] : [];
  const page = rows.slice(offset, offset + PAGE_SIZE);
  const kept = out?.cached && out?.fetched_at ? ` Answered from the comparison kept ${fmt.ago(out.fetched_at)}.` : '';
  return (
    <Panel
      title="Keywords they have and you do not"
      hint={`Up to ${MAX_COMPETITORS} competitors at a time: press Compare on the ones above.${kept}`}
      flush={Boolean(out)}
      actions={
        <PricedButton
          prices={prices}
          price={price}
          label={out ? 'Compare again' : 'Compare'}
          primary
          disabled={busy || !compare.length}
          title={compare.length ? undefined : 'Press Compare on a competitor above first'}
          onPress={() => compareNow(Boolean(out))}
        />
      }
    >
      {paid.asking}
      {compare.length > 0 && (
        <div className={`se-inline ${out ? 'se-pad' : 'se-chosen'}`} aria-label="Competitors to compare with">
          {compare.map((domain) => (
            <Badge key={domain} tone="info">
              {domain}{' '}
              <button
                type="button"
                className="se-unpick"
                aria-label={`Remove ${domain} from the comparison`}
                onClick={() => onCompare(domain)}
              >
                <Icon name="x" size={11} />
              </button>
            </Badge>
          ))}
        </div>
      )}
      {!out ? (
        <p className="muted" data-state="empty">
          {compare.length ? 'Nothing is looked up until you press Compare.' : 'Pick a competitor above first.'}
        </p>
      ) : (
        <>
          <ul className="se-totals se-pad muted" data-state="ready">
            {(out.competitors || []).map((c) => (
              <li key={c.domain}>
                <strong>{c.domain}</strong>: {fmt.num(c.missing_total)} keywords you are not found for, {fmt.num(c.shared_total)} you both
                are.
              </li>
            ))}
            {out.limit && <li>The lists show the {fmt.num(out.limit)} most searched keywords of each competitor.</li>}
          </ul>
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
            rows={page}
            keyOf={(r) => r.keyword}
            empty={
              side === 'missing'
                ? 'No gap: you are found for what they are found for.'
                : 'Nothing to catch up on: you rank at least as high.'
            }
            cols={[
              pickColumn(picks, page),
              { key: 'keyword', label: 'Keyword' },
              { key: 'search_volume', label: 'Searches a month', align: 'right', render: (r) => numOr(r.search_volume, 'Not known') },
              { key: 'difficulty', label: 'Difficulty', align: 'right', render: (r) => numOr(r.difficulty) },
              ...(side === 'weak'
                ? [
                    {
                      key: 'site_position',
                      label: 'You',
                      align: 'right',
                      render: (r) => (
                        <span className="se-two">
                          <span>{numOr(r.site_position)}</span>
                          {Number.isFinite(r.gap) && <span className="muted">{r.gap} behind</span>}
                        </span>
                      ),
                    },
                  ]
                : []),
              {
                key: 'best',
                label: side === 'weak' ? 'Who is ahead' : 'Who is found',
                render: (r) => <span className="se-wrap">{ahead(r)}</span>,
              },
            ]}
          />
          <Pager offset={offset} limit={PAGE_SIZE} total={rows.length} shown={page.length} onOffset={setOffset} thing="keyword" />
          {rows.length > 0 && <TrackBar picks={picks} rows={rows} />}
        </>
      )}
    </Panel>
  );
}
