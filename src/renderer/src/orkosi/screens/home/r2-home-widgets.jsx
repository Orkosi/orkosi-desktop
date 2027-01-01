/**
 * r2-home-widgets.jsx — the dashboard cards of Home › Widgets drawn as the website draws them: figure tiles that are
 * doors, the ring of the five task states, the four tiles of the app's health, and the one chart of visitors and
 * sales of the current month. Every figure is the server's (GET /api/customer-apps/:appId/insights, …/insights/traffic,
 * …/insights/revenue); what nobody measured says so. The pure part is r2-home-model.js.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, Panel, Skeleton, fmt, useLoad } from '../../kit.jsx';
import { labelEvery, tickCountFor, ticksOf } from '../../chart-scale.js';
import { useChartWidth } from '../../chart-size.js';
import { creditsFigure, money, pageOf } from './_words.js';
import { healthWords, homeChartSeries, taskBuckets, tasksCounted, uptimeTone } from './r2-home-model.js';
import './r2-home.css';

/** A figure that is a door: the kit's tile look, pressed to open the page the figure is about. */
export function Tile({ label, value, hint, tone, icon, page, params, testId }) {
  const { go } = useOrkosi();
  const inside = (
    <>
      <span className="ok-stat-label">
        {icon && <Icon name={icon} size={13} />} {label}
      </span>
      <strong className={tone && tone !== 'muted' && tone !== 'neutral' ? `is-${tone}` : ''}>{value ?? '—'}</strong>
      {hint && <span className="muted">{hint}</span>}
      {page && <Icon name="arrow-up-right" size={12} className="r2-tile-go" />}
    </>
  );
  if (!page)
    return (
      <div className="ok-stat r2-tile" data-testid={testId}>
        {inside}
      </div>
    );
  return (
    <button type="button" className="ok-stat r2-tile is-door" onClick={() => go(page, params)} data-testid={testId}>
      {inside}
    </button>
  );
}

/** The kit's row of tiles, with doors. `items`: the props of `Tile`. */
export const Tiles = ({ items }) => (
  <div className="ok-stats">
    {items.filter(Boolean).map((t) => (
      <Tile key={t.label} {...t} />
    ))}
  </div>
);

// ── the ring of the five task states ──────────────────────────────────────────────────────────────────────────────

/** A ring of shares: `slices`: `[{ key, count, tone }]`; the whole in the middle. Plain SVG, no library. */
export function Ring({ slices, total, word = 'tasks', label }) {
  const R = 40;
  const C = 2 * Math.PI * R;
  const gap = total > 1 ? 2 : 0;
  let at = 0;
  return (
    <svg className="r2-ring" viewBox="0 0 100 100" role="img" aria-label={label}>
      <circle className="r2-ring-track" cx="50" cy="50" r={R} />
      {total > 0 &&
        slices
          .filter((s) => s.count > 0)
          .map((s) => {
            const len = Math.max(0, (s.count / total) * C - gap);
            const dash = `${len} ${C - len}`;
            const offset = C / 4 - at;
            at += (s.count / total) * C;
            return (
              <circle
                key={s.key}
                className={`r2-ring-arc is-${s.tone}`}
                cx="50"
                cy="50"
                r={R}
                strokeDasharray={dash}
                strokeDashoffset={offset}
              />
            );
          })}
      <text className="r2-ring-total" x="50" y="48" textAnchor="middle">
        {fmt.num(total)}
      </text>
      <text className="r2-ring-word" x="50" y="62" textAnchor="middle">
        {word}
      </text>
    </svg>
  );
}

/** Tasks: every task of the product in one of five states that sum to the total, each row a door to that state. */
export function TasksRing({ data }) {
  const { go } = useOrkosi();
  const tasks = data?.tasks;
  if (!tasksCounted(tasks))
    return (
      <Panel title="Tasks">
        <p className="muted">The task count could not be read just now.</p>
      </Panel>
    );
  const { total, buckets } = taskBuckets(tasks.statuses, tasks.counts?.total ?? tasks.total, tasks.board);
  const running = buckets.find((b) => b.key === 'running')?.count ?? 0;
  const hint = total
    ? `${fmt.num(total)} ${total === 1 ? 'task' : 'tasks'} · ${fmt.num(running)} running`
    : 'Everything you ask for becomes a task here';
  return (
    <Panel
      title="Tasks"
      hint={hint}
      actions={
        <button type="button" className="btn btn-sm" onClick={() => go('tasks')}>
          Board
        </button>
      }
    >
      {total === 0 ? (
        <p className="muted">No task yet. Describe what you want built or changed and it shows up here.</p>
      ) : (
        <div className="r2-ring-row" data-total={total}>
          <Ring slices={buckets} total={total} label={`${total} tasks: ${buckets.map((b) => `${b.label} ${b.count}`).join(', ')}`} />
          <ul className="r2-legend" aria-label="Tasks by state">
            {buckets.map((b) => (
              <li key={b.key} data-bucket={b.key} data-count={b.count}>
                <button type="button" className="r2-legend-row" title={b.hint} onClick={() => go('tasks', { state: b.state })}>
                  <span className={`r2-dot is-${b.tone}`} aria-hidden="true" />
                  <span className="r2-legend-label">{b.label}</span>
                  {b.failed > 0 && <span className="is-bad r2-small">{b.failed} failed</span>}
                  <span className="r2-legend-n">
                    <strong>{fmt.num(b.count)}</strong>
                    <span className="muted">{b.pct}%</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

// ── key numbers and health ────────────────────────────────────────────────────────────────────────────────────────

const whole = (v) => Number.isFinite(Number(v)) && v !== null && v !== undefined && v !== '';

/** The second line of the Tasks tile: the board's columns, the same numbers as the board's chips. */
export function tasksTileSub(tasks) {
  const b = tasks?.board;
  if (!b) return undefined;
  const n = (v) => Number(v) || 0;
  const waiting = n(b.needs_you ?? b.attention);
  return `${n(b.running)} running · ${n(b.done)} done · ${waiting} ${waiting === 1 ? 'needs' : 'need'} you`;
}

/**
 * Key numbers: credits, tasks, spend and health at a glance, each a door. `without`: the figures the page shows above
 * already (the Overview's own tiles), left out here so none is shown twice.
 */
export function KeyNumbers({ data, without }) {
  const credits = data?.credits;
  const spend = data?.spend;
  const tasks = data?.tasks;
  const total = tasks?.counts?.total ?? tasks?.total;
  const health = healthWords(data?.health, data?.environments?.production);
  return (
    <Panel title="Key numbers">
      <Tiles
        items={[
          !without?.has('credits') && {
            label: 'Credit balance',
            icon: 'wallet',
            value: whole(credits?.balance_cents) ? creditsFigure(credits.balance_cents) : 'Not read yet',
            hint: whole(credits?.deposited_in_range_cents) && credits.deposited_in_range_cents > 0 ? `${creditsFigure(credits.deposited_in_range_cents)} added in this period` : money(credits?.balance_cents), // prettier-ignore
            page: 'credits',
          },
          {
            label: 'Tasks',
            icon: 'list-checks',
            value: tasksCounted(tasks) && whole(total) ? fmt.num(total) : 'Not counted yet',
            hint: tasksTileSub(tasks),
            page: 'tasks',
          },
          {
            label: 'Monthly spend',
            icon: 'coins',
            value: whole(spend?.current_month_cents) ? money(spend.current_month_cents) : 'Not read yet',
            hint: whole(spend?.previous_month_cents) ? `${money(spend.previous_month_cents)} last month` : undefined,
            page: 'credits',
          },
          {
            label: 'App health',
            icon: 'heart-pulse',
            value: data?.health ? health.label : 'No signal',
            tone: health.tone,
            hint: data?.health?.last_check_at ? `Last check ${fmt.ago(data.health.last_check_at)}` : 'No health check has reported yet',
            page: 'app-health',
          },
        ]}
      />
    </Panel>
  );
}

/** App health: is the product up? Four tiles, every value a fact; "No signal" is said, never painted green. */
export function HealthTiles({ data }) {
  const h = data?.health;
  const production = data?.environments?.production;
  const copy = healthWords(h, production);
  const uptime = h?.uptime_30d_pct;
  const hasUptime = uptime !== null && uptime !== undefined;
  const checksTotal = Number(h?.checks_total) || 0;
  const failing = Number(h?.checks_failing) || 0;
  const lastDeploy = production?.last_deploy_at || null;
  return (
    <Panel title="App health">
      <Tiles
        items={[
          {
            label: 'Status',
            icon: 'heart-pulse',
            value: h ? copy.label : 'No signal',
            tone: copy.tone,
            hint: h?.last_check_at ? `Last check ${fmt.ago(h.last_check_at)}` : 'No health check has reported yet',
            page: 'app-health',
            testId: 'r2-health-status',
          },
          {
            label: 'Uptime',
            icon: 'timer',
            value: hasUptime ? fmt.pct(uptime, true) : 'No checks',
            tone: uptimeTone(hasUptime ? uptime : null),
            hint: hasUptime ? 'Last 30 days' : 'Uptime checks are not set up for this product yet',
            page: pageOf('analytics/performance'),
          },
          {
            label: 'Last deploy',
            icon: 'rocket',
            value: lastDeploy ? fmt.ago(lastDeploy) : 'Never',
            hint: production?.commit_sha ? `Production · version ${String(production.commit_sha).slice(0, 7)}` : lastDeploy ? 'Production' : 'Production has not been deployed yet', // prettier-ignore
            page: 'deploys',
          },
          {
            label: 'Errors',
            icon: 'triangle-alert',
            value: checksTotal === 0 ? 'No checks' : failing === 0 ? 'None' : fmt.num(failing),
            tone: checksTotal === 0 ? 'muted' : failing > 0 ? 'bad' : 'ok',
            hint: checksTotal === 0 ? 'No health checks are reporting yet' : `${failing} of ${checksTotal} health checks failing`,
            page: 'app-health',
          },
        ]}
      />
    </Panel>
  );
}

// ── visitors and sales this month ─────────────────────────────────────────────────────────────────────────────────

const dayWord = (day) => new Date(`${String(day).slice(0, 10)}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' }); // prettier-ignore

/**
 * Two series over the same days in two units: visitors as a line on the left scale, sales as bars on the right
 * scale in money. Plain SVG; the values are read out in the caption under the pointer.
 */
export function DualChart({ rows, visitors, sales, currency, height = 200, label }) {
  const [at, setAt] = useState(null);
  const [box, W] = useChartWidth();
  const H = height;
  const pad = { l: 48, r: sales ? 64 : 12, t: 10, b: 22 };
  const n = rows.length;
  const count = tickCountFor(H - pad.t - pad.b);
  const ticksV = ticksOf(Math.max(1, ...rows.map((r) => Number(r.visitors) || 0)), { whole: true, count });
  // (a month with no sale yet is drawn on a scale of one unit of money, not of one cent; the two scales share
  // their lines, so the money ticks are the visitor ticks' share of the money top)
  const topV = ticksV[ticksV.length - 1];
  const topS = ticksOf(Math.max(100, ...rows.map((r) => Number(r.sales_cents) || 0)), { whole: true, count }).pop();
  const band = (W - pad.l - pad.r) / Math.max(1, n);
  const xOf = (i) => pad.l + band * (i + 0.5);
  const yV = (v) => pad.t + (1 - (Number(v) || 0) / topV) * (H - pad.t - pad.b);
  const yS = (v) => pad.t + (1 - (Number(v) || 0) / topS) * (H - pad.t - pad.b);
  const moneyOf = (c, round = false) => fmt.money(c, currency, { round });
  const every = labelEvery(n, W - pad.l - pad.r);
  return (
    <figure className="ok-chart r2-dual" aria-label={label} ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={label} onMouseLeave={() => setAt(null)}>
        {ticksV.map((t) => (
          <g key={t}>
            <line className="ok-chart-grid" x1={pad.l} x2={W - pad.r} y1={yV(t)} y2={yV(t)} />
            {visitors && (
              <text className="ok-chart-axis" x={pad.l - 6} y={yV(t) + 4} textAnchor="end">
                {fmt.num(t, true)}
              </text>
            )}
            {sales && (
              <text className="ok-chart-axis" x={W - pad.r + 6} y={yV(t) + 4} textAnchor="start">
                {moneyOf((topS * t) / topV, true)}
              </text>
            )}
          </g>
        ))}
        {rows.map((r, i) =>
          i % every === 0 ? (
            <text key={r.day} className="ok-chart-axis" x={xOf(i)} y={H - 6} textAnchor="middle">
              {dayWord(r.day)}
            </text>
          ) : null,
        )}
        {sales &&
          rows.map((r, i) => (
            <rect
              key={r.day}
              className={`ok-chart-bar is-1 ${at === i ? 'is-at' : ''}`}
              x={xOf(i) - band * 0.3}
              width={Math.max(1, band * 0.6)}
              y={yS(r.sales_cents)}
              height={Math.max(0, H - pad.b - yS(r.sales_cents))}
            />
          ))}
        {/* a line needs two days: on the first day of a month the one figure is a point, as the kit's charts draw it */}
        {visitors && n === 1 && <circle className="ok-chart-dot is-0" cx={xOf(0)} cy={yV(rows[0].visitors)} r="2" />}
        {visitors && n > 1 && <polyline className="ok-chart-line" points={rows.map((r, i) => `${xOf(i)},${yV(r.visitors)}`).join(' ')} />}
        {rows.map((r, i) => (
          <rect key={r.day} className="ok-chart-hit" x={xOf(i) - band / 2} width={band} y={0} height={H} onMouseEnter={() => setAt(i)} />
        ))}
        {at !== null && <line className="ok-chart-at" x1={xOf(at)} x2={xOf(at)} y1={pad.t} y2={H - pad.b} />}
      </svg>
      <figcaption>
        {at !== null ? (
          <>
            <strong>{dayWord(rows[at].day)}</strong>
            {visitors && <span className="ok-chart-key">Visitors: {fmt.num(rows[at].visitors)}</span>}
            {sales && <span className="ok-chart-key is-1">Sales: {moneyOf(rows[at].sales_cents)}</span>}
          </>
        ) : (
          <>
            {visitors && <span className="ok-chart-key">Visitors</span>}
            {sales && <span className="ok-chart-key is-1">Sales</span>}
          </>
        )}
      </figcaption>
    </figure>
  );
}

/** The two facts the chart stands on, in one line. */
export function chartSubtitle({ visitors7d, salesMonthCents, currency, reading }) {
  const v = visitors7d === null ? 'No visitor data yet' : `${fmt.num(visitors7d, true)} visitors in 7 days`;
  const s = reading
    ? 'sales being read'
    : salesMonthCents === null
      ? 'no sales data yet'
      : `${fmt.money(salesMonthCents, currency)} in sales this month`;
  return `${v} · ${s}`;
}

/** Visitors and sales this month: visitors per day as a line, sales per day as bars, in one chart. */
export function VisitorsSales({ base, data }) {
  const { go } = useOrkosi();
  const traffic = useLoad(() => api.get(`${base}/insights/traffic`, { range: '30d' }), [base]);
  const revenue = useLoad(() => api.get(`${base}/insights/revenue`), [base]);
  const chart = homeChartSeries({ traffic: itemOf(traffic.data), revenue: itemOf(revenue.data), insights: data });
  const links = [];
  // (a product Orkosi hosts counts its visitors itself: the page of the visitors says when the first one comes)
  if (!chart.visitorsKnown && !traffic.loading) links.push(['analytics-visitors', 'See visitors']);
  if (!chart.paymentsConnected) links.push(['payments', chart.paymentsCta]);
  else if (!chart.salesKnown && !chart.reading) links.push(['analytics-revenue', 'See sales']);
  const first = traffic.loading && revenue.loading && !traffic.data && !revenue.data;
  return (
    <Panel title="Visitors and sales this month" hint={first ? undefined : chartSubtitle(chart)}>
      {first ? (
        <Skeleton height={200} />
      ) : (
        <>
          {(chart.visitorsKnown || chart.salesKnown) && (
            <DualChart
              rows={chart.rows}
              visitors={chart.visitorsKnown}
              sales={chart.salesKnown}
              currency={chart.currency}
              label="Visitors and sales per day this month"
            />
          )}
          {!chart.visitorsKnown && !chart.salesKnown && (
            <p className="muted">Nothing is counted yet. Connect what counts, and the chart fills by itself.</p>
          )}
          {revenue.error && (
            <p className="muted r2-small">
              The sales could not be read just now.{' '}
              <button type="button" className="hm-link" onClick={() => revenue.reload()}>
                Try again
              </button>
            </p>
          )}
          {links.length > 0 && (
            <div className="row r2-links">
              {links.map(([page, words]) => (
                <button key={page} type="button" className="hm-link" onClick={() => go(page)}>
                  {words}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
