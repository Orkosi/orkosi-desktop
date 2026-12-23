/**
 * _plot.jsx — the chart of the Analytics pages. The kit's own chart is right for a few whole numbers; these pages
 * need what it does not draw: a gap where nothing was measured (never a zero), bars stacked by kind, a scale that
 * does not start at nought (the share of time a site was up), and hours, days and months under the axis. It is as
 * wide as its panel, so its letters keep their size.
 *
 *   <Plot rows={daily} x="day" series={[{ key: 'visitors', label: 'Visitors' }]} words={dayWords} />
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { has, short } from './_words.js';

/**
 * A round number at or over `top`, in steps small enough that a chart is not mostly empty. `whole`: things that are
 * counted, so half of it (the line in the middle) is a whole number too.
 */
function roundUp(top, whole) {
  const pow = 10 ** Math.floor(Math.log10(top));
  const steps = [1, 1.5, 2, 3, 4, 5, 6, 8, 10, 20].map((m) => m * pow);
  return steps.find((v) => v >= top * 0.999 && (!whole || Number.isInteger(v / 2))) || top;
}

export function Plot({
  rows,
  x = 't',
  series,
  kind = 'line',
  words = String,
  write = short,
  height = 200,
  from = 0,
  to,
  label = 'Chart',
  empty = 'No numbers for this period yet.',
}) {
  const box = useRef(null);
  const [W, setW] = useState(720);
  const [at, setAt] = useState(null);
  const some = rows.some((r) => series.some((s) => has(r[s.key])));
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const fit = () => setW(Math.max(260, Math.round(el.clientWidth)));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [some]);
  if (!some) return <p className="ok-none muted">{empty}</p>;

  const H = height;
  const pad = { l: 52, r: 12, t: 10, b: 24 };
  const wide = W - pad.l - pad.r;
  const tall = H - pad.t - pad.b;
  const n = rows.length;
  const sum = (r) => series.reduce((t, s) => t + (Number(r[s.key]) || 0), 0);
  const most = Math.max(...rows.map((r) => (kind === 'bars' ? sum(r) : Math.max(...series.map((s) => Number(r[s.key]) || 0)))));
  const whole = write === short && rows.every((r) => series.every((s) => Number.isInteger(Number(r[s.key] || 0))));
  const top = to ?? roundUp(most > 0 ? most : 1, whole);
  const band = wide / n;
  const xOf = (i) => pad.l + band * (i + 0.5);
  const yOf = (v) => pad.t + (1 - (Math.max(from, Number(v)) - from) / (top - from)) * tall;
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(wide / 74))));

  // (a line is drawn piece by piece: where nothing was measured it stops, and a lone moment is a dot)
  const pieces = (key) => {
    const out = [];
    let piece = [];
    rows.forEach((r, i) => {
      if (has(r[key])) return piece.push([xOf(i), yOf(r[key])]);
      if (piece.length) out.push(piece);
      piece = [];
      return undefined;
    });
    if (piece.length) out.push(piece);
    return out;
  };
  const shown = at !== null && at < n ? rows[at] : null;
  return (
    <figure className="ok-chart an-plot" aria-label={label} ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} onMouseLeave={() => setAt(null)}>
        {[0, 0.5, 1].map((part) => {
          const v = from + (top - from) * part;
          return (
            <g key={part}>
              <line className="ok-chart-grid" x1={pad.l} x2={W - pad.r} y1={yOf(v)} y2={yOf(v)} />
              <text className="ok-chart-axis" x={pad.l - 8} y={yOf(v) + 3} textAnchor="end">
                {write(v)}
              </text>
            </g>
          );
        })}
        {rows.map((r, i) =>
          i % every === 0 ? (
            <text key={r[x]} className="ok-chart-axis" x={xOf(i)} y={H - 6} textAnchor="middle">
              {words(r[x])}
            </text>
          ) : null,
        )}
        {kind === 'bars'
          ? rows.map((r, i) => {
              let floor = 0;
              return (
                <g key={r[x]} className={at === null || at === i ? '' : 'an-plot-dim'}>
                  {series.map((s, k) => {
                    const v = Number(r[s.key]) || 0;
                    const y = yOf(floor + v);
                    const h = yOf(floor) - y;
                    floor += v;
                    const w = Math.min(34, Math.max(1, band * 0.7));
                    return h > 0 ? (
                      <rect key={s.key} className={`an-plot-bar is-${s.tone ?? k}`} x={xOf(i) - w / 2} width={w} y={y} height={h} />
                    ) : null;
                  })}
                </g>
              );
            })
          : series.map((s, k) =>
              pieces(s.key).map((piece) =>
                piece.length === 1 ? (
                  <circle
                    key={`${s.key}${piece[0][0]}`}
                    className={`an-plot-dot is-${s.tone ?? k}`}
                    cx={piece[0][0]}
                    cy={piece[0][1]}
                    r="3"
                  />
                ) : (
                  <polyline
                    key={`${s.key}${piece[0][0]}`}
                    className={`ok-chart-line is-${s.tone ?? k} ${s.dashed ? 'an-plot-dashed' : ''}`}
                    points={piece.map((p) => p.join(',')).join(' ')}
                  />
                ),
              ),
            )}
        {shown && kind !== 'bars' && <line className="ok-chart-at" x1={xOf(at)} x2={xOf(at)} y1={pad.t} y2={H - pad.b} />}
        {rows.map((r, i) => (
          <rect key={r[x]} className="ok-chart-hit" x={xOf(i) - band / 2} width={band} y={0} height={H} onMouseEnter={() => setAt(i)} />
        ))}
      </svg>
      <figcaption className={series.length > 1 ? '' : 'an-plot-float'} hidden={series.length === 1 && !shown}>
        {shown && <strong>{words(shown[x])}</strong>}
        {(shown || series.length > 1) &&
          series.map((s, k) => (
            <span key={s.key} className={`ok-chart-key is-${s.tone ?? k}`}>
              {s.label}
              {shown && `: ${has(shown[s.key]) ? (s.write || write)(shown[s.key]) : 'not measured'}`}
            </span>
          ))}
      </figcaption>
    </figure>
  );
}
