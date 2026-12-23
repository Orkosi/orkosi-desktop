/**
 * r2-crm-stats.jsx: the drawings of Bookings › Statistics that the kit has no part for: a donut of shares with its
 * key (plain SVG, the figures also in words beside it), and a ranking with a bar of each row's share of the busiest.
 */
import { Meter, fmt } from '../../kit.jsx';
import { donutArcs } from './r2-crm-model.js';
import './r2-crm.css';

const R = 42;
const ROUND = 2 * Math.PI * R;

/**
 * A ring cut into the shares of `rows` (`[{ key, name, value, slot }]`), the total in the middle and one line per
 * row beside it. `total` is the server's (or the sum of the rows); nothing is drawn for a 0.
 */
export function Donut({ rows, total, word = 'appointments', label }) {
  const arcs = donutArcs(rows, total);
  return (
    <div className="bk-donut" role="img" aria-label={`${label}: ${rows.map((r) => `${r.name} ${fmt.num(r.value)}`).join(', ')}`}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="bk-donut-ring" cx="50" cy="50" r={R} />
        {arcs.map((a) => (
          <circle
            key={a.key}
            className={`bk-donut-arc is-${a.slot}`}
            cx="50"
            cy="50"
            r={R}
            transform={`rotate(${-90 + a.from * 360} 50 50)`}
            strokeDasharray={`${Math.max(0, a.share * ROUND - 1.5)} ${ROUND}`}
          />
        ))}
        <text className="bk-donut-total" x="50" y="46" textAnchor="middle" dominantBaseline="central">
          {fmt.num(total, true)}
        </text>
        <text className="bk-donut-word" x="50" y="63" textAnchor="middle">
          {word}
        </text>
      </svg>
      <ul>
        {rows.map((r) => (
          <li key={r.key} data-slice={r.key}>
            <span className={`bk-key is-${r.slot}`} aria-hidden="true" />
            <span>{r.name}</span>
            <span className="num">{fmt.num(r.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The busiest rows of a ranking, each with a bar of its share of the busiest one. */
export function Rank({ rows, currency, label, keyOf }) {
  const top = Number(rows[0]?.count) || 0;
  return (
    <ul className="bk-rank" aria-label={label}>
      {rows.map((row) => (
        <li key={keyOf(row)} data-rank-row>
          <span className="bk-rank-line">
            <span>{row.name || 'No longer here'}</span>
            <span className="muted">
              {fmt.num(row.count)} · {fmt.money(Number(row.revenue_cents || 0), currency)}
            </span>
          </span>
          <Meter value={Number(row.count) || 0} of={top} tone="info" />
        </li>
      ))}
    </ul>
  );
}
