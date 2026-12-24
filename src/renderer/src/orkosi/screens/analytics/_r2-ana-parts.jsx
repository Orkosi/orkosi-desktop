/**
 * _r2-ana-parts.jsx — what the four number pages (Visitors, Users, Revenue, Performance) share beyond _parts.jsx:
 * the skeleton in the shape of a page of numbers, a change said against the period before, and a breakdown of the
 * visits (devices, browsers) drawn as ranked bars with the share each holds.
 *
 *   GET /api/customer-apps/:appId/insights/stats/breakdown?dimension=&period=&limit=      (Shares)
 */
import { api, itemOf } from '../../api.js';
import { Load, Panel, Skeleton, useLoad } from '../../kit.jsx';
import { Change, Ranked } from './_parts.jsx';
import { has, queryOf, rangeWords, short, valueWords } from './_words.js';
import { shares } from './r2-ana-model.js';
import './r2-ana.css';

/** A page of numbers while its first read is under way: the tiles, a chart, two lists side by side. */
export const NumbersSkeleton = ({ tiles = 4, chart = 240, lists = 2 }) => (
  <div className="ok-stack" data-state="loading">
    <Skeleton tiles={tiles} />
    <Skeleton card height={chart} />
    {lists > 0 && (
      <div className="ok-columns">
        {Array.from({ length: lists }, (_, i) => (
          <Skeleton key={i} rows={5} cols={2} />
        ))}
      </div>
    )}
  </div>
);

/**
 * The words under a tile: its change against the period before, when there is one; otherwise `words` alone.
 * `before` names the earlier period ("last month"); without it, it is the same length of days before `range`.
 * `compared` false: no comparison was asked, so nothing is said about one.
 */
export function Since({ delta, range, before = null, bad = false, words = null, compared = true }) {
  const earlier = before || `the ${String(rangeWords(range)).replace(/^last /, '')} before`;
  if (!compared || !has(delta))
    return (
      <span className="r2a-since">
        {compared && <span className="r2a-same">Nothing in {earlier} to compare with</span>}
        {words && <span className="r2a-words">{words}</span>}
      </span>
    );
  const n = Number(delta);
  return (
    <span className="r2a-since">
      <Change delta={n} bad={bad} />
      <span>{n === 0 ? `Same as ${earlier}` : `against ${earlier}`}</span>
      {words && <span className="r2a-words">{words}</span>}
    </span>
  );
}

/**
 * The visits by one thing (device, browser, …), biggest first, each bar with its count and the share it holds of
 * every visitor of the period. `range` is the page's period (7d, 30d, 90d).
 */
export function Shares({ base, dimension, title, hint, range, empty, limit = 8 }) {
  const query = { ...queryOf({ period: range, compare: 'none', filters: [] }), dimension, limit };
  const read = useLoad(() => api.get(`${base}/stats/breakdown`, query), [base, dimension, range]);
  return (
    <Panel title={title} hint={hint}>
      <Load state={read} skeleton={<Skeleton rows={4} cols={2} />}>
        {(body) => {
          const rows = shares(itemOf(body).rows || []);
          return (
            <Ranked
              label={title}
              empty={empty}
              items={rows.map((r) => ({
                key: String(r.value),
                label: valueWords(dimension, r.value),
                value: r.visitors,
                words: (
                  <>
                    {short(r.visitors)} <span className="muted">{Math.round(r.share * 100)}%</span>
                  </>
                ),
              }))}
            />
          );
        }}
      </Load>
    </Panel>
  );
}
