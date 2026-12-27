/**
 * kit-chart.jsx — the small chart and the meter of the kit (kit.jsx exports them). A chart is drawn as wide as its
 * box so its ticks keep their size (chart-size.js), on one scale for every screen (chart-scale.js): whole ticks for
 * counts, at most as many as the height takes, one legend only when there is more than one series. `spark`: a
 * small line or bars with no axes, for a figure's trend beside it.
 */
import { useMemo, useState } from 'react';
import { asDate, fmt } from './format.js';
import { allWhole, labelEvery, tickCountFor, ticksOf } from './chart-scale.js';
import { useChartWidth } from './chart-size.js';

const has = (p) => p && p.y !== null && p.y !== undefined && p.y !== '' && Number.isFinite(Number(p.y));
const wordOf = (x) =>
  asDate(x) && !/^\d{1,4}$/.test(String(x)) ? asDate(x).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : String(x);

/**
 * A small chart of values over time or by name. `series`: `[{ label, points: [{ x, y }] }]` (`x` a date or a name);
 * `kind`: 'line' (one line per series) or 'bars' (the first series). A point without a value (`y: null`) is a gap:
 * nothing was measured there, which is not zero. The values under the pointer are read out under the chart.
 */
export function Chart({ series, kind = 'line', height, spark = false, format = (v) => fmt.num(v, true), label = 'Chart' }) {
  const shown = useMemo(() => (series || []).filter((s) => s?.points?.length), [series]);
  const [at, setAt] = useState(null);
  const [box, W] = useChartWidth(shown.length > 0);
  if (!shown.length) return <p className="ok-none muted">No numbers for this period yet.</p>;
  const H = height ?? (spark ? 40 : 180);
  const xs = shown[0].points.map((p) => p.x);
  const ys = shown.flatMap((s) => s.points.map((p) => p.y));
  const top = Math.max(1, ...ys.map((y) => Number(y) || 0));
  const pad = spark ? { l: 2, r: 2, t: 3, b: 3 } : { l: 44, r: 10, t: 10, b: 22 };
  const ticks = ticksOf(top, { whole: allWhole(ys), count: spark ? 1 : tickCountFor(H - pad.t - pad.b) });
  const nice = ticks[ticks.length - 1];
  // (the left edge gives the longest word of the scale its room: an amount with its currency is longer than a count)
  if (!spark) pad.l = Math.max(36, Math.min(96, 14 + Math.max(...ticks.map((t) => String(format(t)).length)) * 6.6));
  const n = xs.length;
  const plot = W - pad.l - pad.r;
  const xOf = (i) => pad.l + (n === 1 ? plot / 2 : (i * plot) / (n - 1));
  const yOf = (v) => pad.t + (1 - (Number(v) || 0) / nice) * (H - pad.t - pad.b);
  const band = plot / n;
  // a line is drawn in the runs that have values: it does not fall to zero where nothing was measured
  const runsOf = (points) => {
    const runs = [];
    let run = [];
    points.forEach((p, i) => {
      if (has(p)) run.push(`${xOf(i)},${yOf(p.y)}`);
      else if (run.length) {
        runs.push(run);
        run = [];
      }
    });
    if (run.length) runs.push(run);
    return runs;
  };
  const every = labelEvery(n, plot);
  return (
    <figure className={`ok-chart ${spark ? 'is-spark' : ''}`} aria-label={label} ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={label} onMouseLeave={() => setAt(null)}>
        {!spark &&
          ticks.map((t) => (
            <g key={t}>
              <line className="ok-chart-grid" x1={pad.l} x2={W - pad.r} y1={yOf(t)} y2={yOf(t)} />
              <text className="ok-chart-axis" x={pad.l - 6} y={yOf(t) + 4} textAnchor="end">
                {format(t)}
              </text>
            </g>
          ))}
        {!spark &&
          xs.map((x, i) =>
            i % every === 0 ? (
              // (the first and the last word of a line start and end with the plot, so neither is cut at its edge)
              <text
                key={i}
                className="ok-chart-axis"
                x={kind === 'bars' ? pad.l + band * (i + 0.5) : xOf(i)}
                y={H - 6}
                textAnchor={kind === 'bars' || n === 1 ? 'middle' : i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}
              >
                {wordOf(x)}
              </text>
            ) : null,
          )}
        {kind === 'bars'
          ? shown[0].points.map((p, i) =>
              !has(p) ? null : (
                <rect
                  key={i}
                  className={`ok-chart-bar ${at === i ? 'is-at' : ''}`}
                  x={pad.l + band * i + band * 0.15}
                  width={Math.max(1, band * 0.7)}
                  y={yOf(p.y)}
                  height={Math.max(0, H - pad.b - yOf(p.y))}
                  onMouseEnter={() => setAt(i)}
                />
              ),
            )
          : shown.flatMap((s, k) =>
              runsOf(s.points).map((run, r) =>
                run.length === 1 ? (
                  <circle
                    key={`${s.label || k}:${r}`}
                    className={`ok-chart-dot is-${k % 4}`}
                    cx={run[0].split(',')[0]}
                    cy={run[0].split(',')[1]}
                    r="2"
                  />
                ) : (
                  <polyline key={`${s.label || k}:${r}`} className={`ok-chart-line is-${k % 4}`} points={run.join(' ')} />
                ),
              ),
            )}
        {kind !== 'bars' &&
          !spark &&
          xs.map((x, i) => (
            <rect key={i} className="ok-chart-hit" x={xOf(i) - band / 2} width={band} y={0} height={H} onMouseEnter={() => setAt(i)} />
          ))}
        {kind !== 'bars' && at !== null && <line className="ok-chart-at" x1={xOf(at)} x2={xOf(at)} y1={pad.t} y2={H - pad.b} />}
      </svg>
      {!spark && (
        <figcaption style={{ paddingLeft: pad.l }}>
          {at !== null ? (
            <>
              <strong>{wordOf(xs[at])}</strong>
              {shown.map((s, k) => (
                <span key={s.label || k} className={`ok-chart-key is-${k % 4}`}>
                  {s.label ? `${s.label}: ` : ''}
                  {has(s.points[at]) ? format(s.points[at].y) : 'not measured'}
                </span>
              ))}
            </>
          ) : (
            // (one series needs no legend: the chart's title says what it is)
            shown.length > 1 &&
            shown.map((s, k) =>
              s.label ? (
                <span key={s.label} className={`ok-chart-key is-${k % 4}`}>
                  {s.label}
                </span>
              ) : null,
            )
          )}
        </figcaption>
      )}
    </figure>
  );
}

/**
 * A share of a whole as a bar: `<Meter value={320} of={1000} />`. Without a limit (`of` not above nought) there is
 * no bar: an empty bar would say "nothing used" of something that has no limit or was not measured.
 */
export function Meter({ value, of, tone, label, valueText }) {
  const limit = Number(of);
  if (!(limit > 0)) return null;
  const part = Math.max(0, Math.min(1, (Number(value) || 0) / limit));
  return (
    <span
      className={`ok-meter ${tone ? `is-${tone}` : part > 0.9 ? 'is-bad' : part > 0.7 ? 'is-warn' : ''}`}
      role="meter"
      aria-label={label}
      aria-valuetext={valueText}
      aria-valuenow={Math.round(part * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <span style={{ width: `${part * 100}%` }} />
    </span>
  );
}
