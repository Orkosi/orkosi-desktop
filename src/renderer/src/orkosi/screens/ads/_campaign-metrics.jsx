/**
 * _campaign-metrics.jsx — what a campaign did: its headline numbers, three small charts (shown, clicks, spent) over
 * the last 7, 14 or 30 days, and what each ad did on Meta (spent, results, their cost, the return, the click rate,
 * how often one person saw it, Meta's rating). A campaign never published says so instead of showing zeros.
 *
 *   GET /api/marketing/ads/campaigns/:id/metrics?from&to&granularity=day     `{ series, totals, last_synced_at }`
 *   GET /api/marketing/ads/campaigns/:id/metrics/breakdown?level=ad&from&to  `{ rows: [{ …numbers, creative }] }`
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { Badge, Chart, Load, Panel, Picture, Skeleton, Stats, StatusBadge, Tabs, fmt, useLoad } from '../../kit.jsx';
import { AD_STATUS_LABEL, ctrPercent, rangeOf, rankedLow, rankingWords, returnWords, seenWords } from './_campaign-model.js';
import { count, money } from './_parts.jsx';

const RANGES = [
  { id: 7, label: '7 days' },
  { id: 14, label: '14 days' },
  { id: 30, label: '30 days' },
];

const CHARTS = [
  { key: 'impressions', label: 'Shown', total: (t) => count(t.impressions) },
  { key: 'clicks', label: 'Clicks', total: (t) => count(t.clicks) },
  { key: 'spend_cents', label: 'Spent', money: true },
];

/** One small chart with its total in the corner. */
function Small({ chart, series, totals, currency }) {
  const points = series.map((d) => ({ x: d.date, y: d[chart.key] ?? null }));
  const total = chart.money ? money(totals[chart.key] ?? 0, currency) : chart.total(totals);
  const format = chart.money ? (v) => money(v, currency) : undefined;
  return (
    <div className="ada-chart" data-chart={chart.key}>
      <div className="ada-chart-head">
        <span className="muted">{chart.label}</span>
        <strong>{total}</strong>
      </div>
      <Chart label={`${chart.label} by day`} height={140} series={[{ label: chart.label, points }]} format={format} />
    </div>
  );
}

/** What each ad did over the range: only on Meta, only once the campaign is there. */
function AdNumbers({ campaign, range }) {
  const read = useLoadBreakdown(campaign, range);
  const currency = campaign.currency;
  return (
    <Panel title="What each ad did" hint={`The last ${range.days} days, as Meta counted them.`} flush>
      <Load state={read} skeleton={<Skeleton rows={3} cols={6} />}>
        {(body) => {
          const rows = body?.rows || [];
          if (!rows.length) return <p className="ok-none muted">Nothing counted yet. The numbers come with the next read.</p>;
          return (
            <div className="ok-table-wrap">
              <table className="ok-table" aria-label="What each ad did">
                <thead>
                  <tr>
                    <th>Ad</th>
                    <th>State</th>
                    <th className="num">Spent</th>
                    <th className="num">Results</th>
                    <th className="num">Cost per result</th>
                    <th className="num">Return</th>
                    <th className="num">Click rate</th>
                    <th className="num">Seen per person</th>
                    <th>Rating</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const ctr = ctrPercent(r.ctr);
                    return (
                      <tr key={r.id} data-ad-numbers={r.id}>
                        <td>
                          <span className="ad-inline">
                            <Picture src={r.creative?.image_url} size={28} fit="contain" />
                            <span className="ad-two">
                              <span>{r.name}</span>
                              {r.creative?.headline && r.creative.headline !== r.name && (
                                <span className="muted">{r.creative.headline}</span>
                              )}
                            </span>
                          </span>
                        </td>
                        <td>
                          <StatusBadge status={r.status} label={AD_STATUS_LABEL[r.status]} />
                        </td>
                        <td className="num">{money(r.spend_cents ?? 0, currency)}</td>
                        <td className="num">{count(r.conversions)}</td>
                        <td className="num">{r.cpa_cents > 0 ? money(r.cpa_cents, currency) : '—'}</td>
                        <td className="num">{returnWords(r.roas)}</td>
                        <td className="num">{ctr === null ? '—' : fmt.pct(ctr, true)}</td>
                        <td className="num">{seenWords(r.frequency_7d)}</td>
                        <td>
                          {r.quality_ranking ? (
                            <Badge tone={rankedLow(r.quality_ranking) ? 'warn' : 'muted'}>{rankingWords(r.quality_ranking)}</Badge>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        }}
      </Load>
    </Panel>
  );
}

function useLoadBreakdown(campaign, range) {
  const query = { level: 'ad', from: range.from, to: range.to };
  return useLoad(
    () => api.get(`/marketing/ads/campaigns/${campaign.id}/metrics/breakdown`, query),
    [campaign.id, campaign.last_synced_at, range.from, range.to],
  );
}

export default function Metrics({ campaign }) {
  const [days, setDays] = useState(7);
  const { from, to } = rangeOf(days);
  const range = { days, from, to };
  const published = Boolean(campaign.external_id);
  const read = useLoad(
    () => api.get(`/marketing/ads/campaigns/${campaign.id}/metrics`, { from, to, granularity: 'day' }),
    [campaign.id, campaign.last_synced_at, from, to],
  );
  const onMeta = published && campaign.provider === 'meta';
  if (!published)
    return (
      <Panel title="Numbers">
        <p className="ok-none muted">No numbers yet: the campaign is not published. They come from the network once it runs.</p>
      </Panel>
    );
  return (
    <>
      <Panel title="Numbers" actions={<Tabs items={RANGES} value={days} onChange={setDays} label="Over" />}>
        <Load state={read} skeleton={<Skeleton tiles={4} />}>
          {(body) => {
            const t = body?.totals || {};
            const series = body?.series || [];
            const any = series.length > 0 || Object.keys(t).length > 0;
            if (!any) return <p className="ok-none muted">Nothing counted in these days yet. The numbers come with the next read.</p>;
            return (
              <div className="ok-stack">
                <Stats
                  items={[
                    { label: 'Spent', value: money(t.spend_cents ?? 0, campaign.currency) },
                    { label: 'Times shown', value: count(t.impressions) },
                    {
                      label: 'Clicks',
                      value: count(t.clicks),
                      hint: t.cpc_cents ? `${money(t.cpc_cents, campaign.currency)} each` : undefined,
                    },
                    {
                      label: 'Results',
                      value: count(t.conversions),
                      hint: t.cpa_cents ? `${money(t.cpa_cents, campaign.currency)} each` : undefined,
                    },
                  ]}
                />
                {series.length > 1 && (
                  <div className="ada-charts">
                    {CHARTS.map((chart) => (
                      <Small key={chart.key} chart={chart} series={series} totals={t} currency={campaign.currency} />
                    ))}
                  </div>
                )}
              </div>
            );
          }}
        </Load>
      </Panel>
      {onMeta && <AdNumbers campaign={campaign} range={range} />}
    </>
  );
}
