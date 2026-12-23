/**
 * _econ-table.jsx — the figures of the Economics tab per campaign or per network: a sortable table whose columns
 * are the sums and the five ratios of _econ-model.js. The best and the worst row on the sorted figure are named in
 * words beside their value, so the mark is read without its colour.
 */
import { useState } from 'react';
import { Badge, Icon, StatusBadge } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import { FIGURES, figureText, sortRows, standingOf } from './_econ-model.js';
import { count, money, networkWords } from './_parts.jsx';

const COUNTS = [
  { id: 'spend_cents', label: 'Spent', money: true },
  { id: 'impressions', label: 'Shown' },
  { id: 'clicks', label: 'Clicks' },
  { id: 'conversions', label: 'Results' },
];

/** A heading that sorts its column; the arrow says which way. */
function Sorter({ col, sort, onSort }) {
  const on = sort.key === col.id;
  return (
    <th className="num" aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        className={`ade-sort ${on ? 'is-on' : ''}`}
        onClick={() => onSort({ key: col.id, dir: on && sort.dir === 'desc' ? 'asc' : 'desc' })}
        title={col.define || `Sort by ${col.label.toLowerCase()}`}
      >
        {col.short || col.label}
        {on && <Icon name={sort.dir === 'asc' ? 'arrow-up' : 'arrow-down'} size={11} />}
      </button>
    </th>
  );
}

/**
 * @param {{ rows: any[], currency: string, label: string, nameOf: ((row: any) => string)|null, withNetwork?: boolean }} props
 *   `nameOf` names a row (a campaign); null means the row is a network and its mark and name are the first cell.
 */
export default function FiguresTable({ rows, currency, label, nameOf, withNetwork = false }) {
  const [sort, setSort] = useState({ key: 'spend_cents', dir: 'desc' });
  if (!rows?.length) return <p className="ok-none muted">No campaign spent or was shown in these days.</p>;
  const sorted = sortRows(rows, sort.key, sort.dir);
  const standing = standingOf(rows, sort.key);
  const figure = FIGURES.find((f) => f.id === sort.key);
  const cur = (r) => r.currency || currency;
  return (
    <div className="ok-table-wrap">
      <table className="ok-table ade-table" aria-label={label}>
        <thead>
          <tr>
            <th>{nameOf ? 'Campaign' : 'Network'}</th>
            {nameOf && withNetwork && <th>Network</th>}
            {nameOf && <th>State</th>}
            {COUNTS.map((c) => (
              <Sorter key={c.id} col={c} sort={sort} onSort={setSort} />
            ))}
            {FIGURES.map((f) => (
              <Sorter
                key={f.id}
                col={{ id: f.id, label: f.short, short: f.short, define: `${f.short}: ${f.plain}. ${f.define}` }}
                sort={sort}
                onSort={setSort}
              />
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.id} data-row={r.id}>
              <td>
                {nameOf ? (
                  nameOf(r)
                ) : (
                  <span className="ad-inline">
                    <NetworkMark id={r.id} size={16} />
                    <span>{networkWords(r.id)}</span>
                    <span className="muted">{`${r.campaigns} ${r.campaigns === 1 ? 'campaign' : 'campaigns'}`}</span>
                  </span>
                )}
              </td>
              {nameOf && withNetwork && (
                <td>
                  {r.provider ? (
                    <span className="ad-inline">
                      <NetworkMark id={r.provider} size={16} />
                      <span>{networkWords(r.provider)}</span>
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
              )}
              {nameOf && <td>{r.status ? <StatusBadge status={r.status} /> : '—'}</td>}
              {COUNTS.map((c) => (
                <td key={c.id} className="num">
                  {c.money ? money(r[c.id] ?? 0, cur(r)) : count(r[c.id])}
                </td>
              ))}
              {FIGURES.map((f) => (
                <td key={f.id} className={`num ${r[f.id] === null ? 'muted' : ''}`}>
                  <span className="ade-cell">
                    {r[f.id] === null ? '—' : figureText(f, r[f.id], cur(r), money)}
                    {figure && f.id === sort.key && standing.best === r.id && <Badge tone="ok">Best</Badge>}
                    {figure && f.id === sort.key && standing.worst === r.id && <Badge tone="warn">Worst</Badge>}
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
