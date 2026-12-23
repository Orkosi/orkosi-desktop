/**
 * _econ.jsx — the Economics tab of Ads: what one view, one click and one result cost and what came back, over the
 * last 7, 30 or 90 days against the same days before; the month's ad spend for each new paying customer; the
 * spend beside what came back by day, the cost of a view and of a click by day; and the same figures per campaign
 * and per network (_econ-table.jsx). Every figure is the server's or a plain ratio of two of its fields
 * (_econ-model.js); one that cannot be measured says what would measure it.
 *
 *   GET /api/marketing/ads/metrics/overview?product&from&to   (twice: the period and the one before)
 *   GET /api/marketing/ads/campaigns?product                   GET /api/marketing/ads/business?product
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Chart, Empty, Icon, Load, Panel, Skeleton, Tabs, useLoad } from '../../kit.jsx';
import {
  PERIODS,
  campaignRows,
  currencyOf,
  daySeries,
  deltaText,
  emptyOf,
  hasNumbers,
  monthTilesOf,
  networkRows,
  tilesOf,
  windowsOf,
} from './_econ-model.js';
import FiguresTable from './_econ-table.jsx';
import { money, roundMoney } from './_parts.jsx';
import { comparedText } from './_results-model.js';
import './ads-econ.css';

/** The change against the days before, said with its direction and whether that is the good way. */
function Change({ tile, against }) {
  if (tile.delta === null || tile.delta === undefined) return null;
  const tone = tile.good === null ? '' : tile.good ? 'is-good' : 'is-worse';
  return (
    <span className={`ade-change ${tone}`}>
      {tile.delta !== 0 && <Icon name={tile.delta > 0 ? 'trending-up' : 'trending-down'} size={12} />} {deltaText(tile.delta, against)}
      {tile.good !== null && <span className="muted">{tile.good ? ', better' : ', worse'}</span>}
    </span>
  );
}

/** One figure: its short name with the plain words, the value or why there is none, the definition, the change. */
function Tile({ tile, against }) {
  return (
    <div className={`ok-stat ade-tile ${tile.measured ? '' : 'is-unmeasured'}`} data-tile={tile.id} title={tile.define}>
      <span className="ok-stat-label">
        <strong>{tile.short}</strong> · {tile.plain}
      </span>
      <strong className="ade-value">{tile.value}</strong>
      <span className="ade-under">{tile.measured ? tile.define : tile.needs}</span>
      {tile.measured && <Change tile={tile} against={against} />}
    </div>
  );
}

/** `against`: the days the change is measured against, "the 30 days before", "1 to 23 November". */
function Tiles({ tiles, against }) {
  return (
    <div className="ok-stats ade-tiles">
      {tiles.map((t) => (
        <Tile key={t.id} tile={t} against={against} />
      ))}
    </div>
  );
}

/** The month from payments, beside the period: the server's own cost of a new customer and the blended return. */
function Month({ business, go }) {
  const tiles = monthTilesOf(business, money);
  const from = business?.period?.from;
  const when = from ? new Date(`${String(from).slice(0, 7)}-15T12:00:00`).toLocaleDateString(undefined, { month: 'long' }) : 'This month';
  return (
    <Panel
      title={`${when}, from payments`}
      hint="The month so far, against the same days of the month before. Lifetime value is not shown: nothing measures yet what a customer pays over time."
      actions={
        <button type="button" className="btn btn-sm" onClick={() => go('ads', { tab: 'results' })}>
          Results
        </button>
      }
    >
      <Tiles tiles={tiles} against={comparedText(business) || 'the month before'} />
    </Panel>
  );
}

/** What was spent beside what came back, and the cost of a view and of a click, by day. */
function Charts({ series, currency }) {
  const s = daySeries(series);
  if (series.length < 2 || !s.anySpend) return null;
  const asMoney = (v) => roundMoney(v, currency);
  return (
    <div className="ade-charts">
      <Panel
        title="Spent and results by day"
        hint={
          s.anyValue
            ? 'What the ads cost and the purchase value the networks reported.'
            : 'What the ads cost each day, and the results counted.'
        }
      >
        <Chart
          label="Spent by day"
          height={160}
          format={asMoney}
          series={[{ label: 'Spent on ads', points: s.spend }, ...(s.anyValue ? [{ label: 'Came back', points: s.value }] : [])]}
        />
        {!s.anyValue && <Chart label="Results by day" kind="bars" height={110} series={[{ label: 'Results', points: s.results }]} />}
      </Panel>
      <Panel
        title="Cost of a view and of a click by day"
        hint="CPM is the cost per 1,000 times shown; CPC the cost per click. Each has its own scale. A day with no views or clicks has no line."
      >
        <div className="ade-two">
          {[
            ['CPM', 'cost per 1,000 times shown', s.cpm],
            ['CPC', 'cost per click', s.cpc],
          ].map(([short, plain, points]) => (
            <div key={short} className="ade-small">
              <span className="ok-stat-label">
                <strong>{short}</strong> · {plain}
              </span>
              <Chart label={`${short} by day`} height={120} format={(v) => money(v, currency)} series={[{ label: short, points }]} />
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

export default function EconomicsTab({ show }) {
  const { product, go } = useOrkosi();
  const [days, setDays] = useState(30);
  const { current, previous } = windowsOf(days);
  const read = useLoad(
    () =>
      Promise.all([
        api.get('/marketing/ads/metrics/overview', { product: product.slug, from: current.from, to: current.to }),
        api.get('/marketing/ads/metrics/overview', { product: product.slug, from: previous.from, to: previous.to }),
        api.get('/marketing/ads/campaigns', { product: product.slug, limit: 100 }),
        api.get('/marketing/ads/business', { product: product.slug }),
      ]).then(([now, before, campaigns, business]) => ({ now, before, campaigns: listOf(campaigns), business })),
    [product.slug, current.from, current.to, previous.from, previous.to],
  );
  return (
    <div className="ok-stack">
      <Panel
        title="What the ads cost, one by one"
        hint="What one view, one click and one result cost over the period, each spend divided by what the networks counted, beside what came back."
        actions={<Tabs items={PERIODS} value={days} onChange={setDays} label="Period" />}
      >
        <Load
          state={read}
          skeleton={
            <div className="ok-stack">
              <Skeleton tiles={5} />
              <Skeleton height={160} />
            </div>
          }
        >
          {({ now, before, campaigns }) => {
            const totals = now?.totals || {};
            if (!hasNumbers(totals)) {
              const why = emptyOf(campaigns, days);
              return (
                <Empty
                  icon="coins"
                  title={why.title}
                  action={
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => show?.('campaigns')}>
                      <Icon name="megaphone" /> Campaigns
                    </button>
                  }
                >
                  {why.words}
                </Empty>
              );
            }
            const currency = currencyOf(campaigns, read.data?.business);
            return <Tiles tiles={tilesOf(totals, before?.totals || {}, currency, money)} against={`the ${days} days before`} />;
          }}
        </Load>
      </Panel>
      {read.data && hasNumbers(read.data.now?.totals) && (
        <>
          <Month business={read.data.business} go={go} />
          <Charts series={read.data.now?.series || []} currency={currencyOf(read.data.campaigns, read.data.business)} />
          <Tables data={read.data} days={days} />
        </>
      )}
    </div>
  );
}

function Tables({ data, days }) {
  const currency = currencyOf(data.campaigns, data.business);
  const { rows, quiet } = campaignRows(data.now, data.campaigns);
  const nets = networkRows(rows);
  return (
    <>
      <Panel
        title="By campaign"
        hint={`The last ${days} days. Press a heading to sort by it; the best and the worst on that figure are named.${
          quiet > 0
            ? ` ${quiet} ${quiet === 1 ? 'campaign' : 'campaigns'} with nothing counted in these days ${quiet === 1 ? 'is' : 'are'} left out.`
            : ''
        }`}
        flush
      >
        <FiguresTable rows={rows} currency={currency} label="Figures by campaign" nameOf={(r) => r.name} withNetwork />
      </Panel>
      {nets.length > 0 && (
        <Panel title="By network" hint="The same figures, every campaign of a network added together." flush>
          <FiguresTable rows={nets} currency={currency} label="Figures by network" nameOf={null} />
        </Panel>
      )}
    </>
  );
}
