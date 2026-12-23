/**
 * _results-creatives.jsx — which creatives bring the results: the best one first, with the one button that makes
 * more of it, then every creative with its numbers over the chosen period, then what the ones that work have in
 * common (each kind's share of the money beside its share of the results).
 *
 *   GET /api/marketing/ads/creatives/insights?product&from&to
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Meter, Panel, Picture, Skeleton, Table, useLoad } from '../../kit.jsx';
import { money } from './_parts.jsx';
import { rangeOf } from './_budget-model.js';
import {
  PERIODS,
  bestText,
  countText,
  groupVerdict,
  rateText,
  returnText,
  runningText,
  seenText,
  shareText,
  valueText,
  wearOf,
} from './_results-model.js';

/** The ad's picture, or a neutral tile when it has none. */
export function Thumb({ src, size = 40 }) {
  return (
    <Picture
      src={src}
      size={size}
      className="adb-thumb"
      fallback={
        <span className="adb-thumb is-none" style={{ width: size, height: size }}>
          <Icon name="image" size={14} />
        </span>
      }
    />
  );
}

function Best({ creative, onMore }) {
  return (
    <div className="adb-best" data-best={creative.id}>
      <div>
        <Thumb src={creative.image_url} size={56} />
        <div className="adb-best-words">
          <span className="is-ok">
            <Icon name="trophy" size={12} /> Your best ad
          </span>
          <strong>{creative.name || creative.headline}</strong>
          <span>{bestText(creative, money)}</span>
        </div>
      </div>
      {onMore && (
        <button type="button" className="btn btn-sm btn-primary" onClick={() => onMore(creative)}>
          <Icon name="sparkles" /> Make more like this
        </button>
      )}
    </div>
  );
}

function Group({ group }) {
  return (
    <div className="adb-goals" data-group={group.attribute}>
      <strong>{group.label}</strong>
      {group.values.map((v) => {
        const verdict = groupVerdict(v);
        return (
          <div key={v.value} className="adb-share is-two">
            <span>
              <span>
                {valueText(v.value)}{' '}
                <span className="muted">
                  · {v.creatives} {v.creatives === 1 ? 'ad' : 'ads'}
                </span>
              </span>
            </span>
            <div className="adb-two-bars">
              <div>
                <span className="muted">Of the money</span>
                <Meter value={v.spend_share_pct} of={100} tone="warn" />
                <span>{shareText(v.spend_share_pct)}</span>
              </div>
              <div>
                <span className="muted">Of the results</span>
                <Meter value={v.result_share_pct} of={100} tone="ok" />
                <span>{shareText(v.result_share_pct)}</span>
              </div>
              {verdict && (
                <div>
                  <Badge tone={verdict[0]}>{verdict[1]}</Badge>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** @param {{ onMake?: (creative: any, why: 'more'|'fresh') => void }} props */
export default function Creatives({ onMake }) {
  const { product } = useOrkosi();
  const [days, setDays] = useState(30);
  const read = useLoad(
    () => api.get('/marketing/ads/creatives/insights', { product: product.slug, ...rangeOf(days) }),
    [product.slug, days],
  );
  const period = (
    <select className="input select select-sm" aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))}>
      {PERIODS.map((p) => (
        <option key={p.days} value={p.days}>
          {p.label}
        </option>
      ))}
    </select>
  );
  return (
    <Load
      state={read}
      skeleton={
        <Panel title="What works" actions={period}>
          <Skeleton card />
          <Skeleton rows={3} cols={5} />
        </Panel>
      }
    >
      {(body) => {
        const creatives = body?.creatives || [];
        const best = creatives.find((c) => String(c.id) === String(body.best_id)) || null;
        const cur = body.currency;
        const t = body.totals || {};
        return (
          <>
            <Panel
              title="What works"
              hint={
                creatives.length
                  ? body.one_currency !== false
                    ? `${money(t.spend_cents ?? creatives.reduce((n, c) => n + Number(c.spend_cents || 0), 0), cur)} spent and ${countText(t.results ?? creatives.reduce((n, c) => n + Number(c.results || 0), 0))} results in this period, the most spent first.${body.complete === false ? ' Only the 200 ads that spent the most are listed.' : ''}`
                    : `${countText(t.results)} results in this period. Your campaigns are billed in more than one currency, so the amounts are not added up.`
                  : undefined
              }
              actions={period}
              flush={creatives.length > 0}
            >
              {!creatives.length ? (
                <Empty icon="gauge" title="No ad numbers in this period">
                  Numbers per ad appear here a day after an ad made in Orkosi starts running. Widen the period to see earlier days.
                </Empty>
              ) : (
                <>
                  {best && (
                    <div className="ad-more">
                      <Best creative={best} onMore={onMake ? (c) => onMake(c, 'more') : null} />
                    </div>
                  )}
                  <Table
                    label="Creatives by result"
                    rows={creatives}
                    cols={[
                      {
                        key: 'name',
                        label: 'Ad',
                        render: (c) => {
                          const wear = wearOf(c.fatigue);
                          return (
                            <span className="adb-ad">
                              <Thumb src={c.image_url} />
                              <span>
                                <span>{c.name || c.headline}</span>
                                <span className="ad-inline muted">
                                  {runningText(c.active_ads)}
                                  {wear && <Badge tone={wear[0]}>{wear[1]}</Badge>}
                                </span>
                              </span>
                            </span>
                          );
                        },
                      },
                      { key: 'spend_cents', label: 'Spent', align: 'right', render: (c) => money(c.spend_cents, c.currency || cur) },
                      { key: 'results', label: 'Results', align: 'right', render: (c) => countText(c.results) },
                      {
                        key: 'cost',
                        label: 'Cost per result',
                        align: 'right',
                        render: (c) => (c.results > 0 ? money(c.cost_per_result_cents, c.currency || cur) : '—'),
                      },
                      { key: 'roas', label: 'Return', align: 'right', render: (c) => returnText(c.roas) },
                      { key: 'ctr', label: 'Click rate', align: 'right', render: (c) => rateText(c.ctr) },
                      { key: 'seen', label: 'Seen per person', align: 'right', render: (c) => seenText(c.frequency_7d) },
                      {
                        key: 'x',
                        label: '',
                        align: 'right',
                        render: (c) =>
                          onMake && c.fatigue?.state === 'fatigued' ? (
                            <button type="button" className="btn btn-sm" onClick={() => onMake(c, 'fresh')}>
                              Make a fresh version
                            </button>
                          ) : null,
                      },
                    ]}
                  />
                </>
              )}
            </Panel>
            {(body.groups || []).length > 0 && (
              <Panel
                title="What the ones that work have in common"
                hint="For each kind of ad: its share of the money beside its share of the results. A kind that takes a small share of the money and brings a large share of the results is the one to make more of."
              >
                <div className="ok-stack">
                  {body.groups.map((g) => (
                    <Group key={g.attribute} group={g} />
                  ))}
                </div>
              </Panel>
            )}
          </>
        );
      }}
    </Load>
  );
}
