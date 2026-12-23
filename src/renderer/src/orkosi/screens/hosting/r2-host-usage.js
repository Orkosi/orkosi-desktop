/**
 * r2-host-usage.js — what the Usage panel of Hosting may say about one answer of
 * GET /api/customer-apps/:appId/hosting/environments/:env/metrics (the server's lib/hosting/metrics.js). Pure: no
 * React, tested with `node --test` (test/r2-host-usage.test.js). The same rules as the website's
 * hosting/usageModel.js: a hosting type measures some things and not others (`measures`), and a figure nobody read
 * is null, never 0. This file turns that into what a tile or a chart needs: is there a reading, and if not, which of
 * the two reasons applies (no traffic in the period, or not measured by this hosting type).
 */

/** Why a tile or a chart has no figure. The screen owns the sentence of each. */
export const NO_READING = Object.freeze({ notMeasured: 'not_measured', noTraffic: 'no_traffic' });

const finite = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const reading = (v) => (finite(v) ? Number(v) : null);

/**
 * What the hosting type of the environment measures. An answer without `measures` reads as the shape the page was
 * first written for (every figure measured, instances counted as instances).
 * @param {{ measures?: object }|null|undefined} metrics
 * @returns {{ statusSplit: boolean, cpuMemory: boolean, concurrency: boolean, instanceLimit: number|null }}
 */
export function usageMeasures(metrics) {
  const m = metrics?.measures || {};
  return {
    statusSplit: m.statusSplit !== false,
    cpuMemory: m.cpuMemory !== false,
    concurrency: m.instances === 'concurrent_executions',
    instanceLimit: reading(m.instanceLimit),
  };
}

/**
 * The figures of the six tiles. A figure with no reading is null and `why.<tile>` names the reason; a figure that
 * is there has no entry in `why`.
 * @param {{ totals?: object, measures?: object }|null|undefined} metrics
 */
export function usageReadings(metrics) {
  const t = metrics?.totals || {};
  const measures = usageMeasures(metrics);
  const requests = reading(t.requests) ?? 0;
  const traffic = requests > 0;
  const split = measures.statusSplit;
  // the server's totals.errorRate is a FRACTION (errors ÷ requests); the tile and its thresholds read percent
  const errorPct = traffic && finite(t.errorRate) ? Number(t.errorRate) * 100 : null;
  const cpu = measures.cpuMemory ? reading(t.cpuAvg) : null;
  const memory = measures.cpuMemory ? reading(t.memoryAvg) : null;
  const out = {
    measures,
    traffic,
    requests,
    ok: split ? (reading(t.statusOk) ?? reading(t.status2xx)) : null,
    status4xx: split ? reading(t.status4xx) : null,
    status5xx: split ? reading(t.status5xx) : null,
    failed: split ? null : (reading(t.failed) ?? 0),
    errorPct,
    latencyP50: reading(t.latencyP50),
    latencyP95: reading(t.latencyP95),
    instancesMax: reading(t.instancesMax),
    cpu,
    memory,
    why: {},
  };
  if (!traffic) out.why.requests = NO_READING.noTraffic;
  if (errorPct === null) out.why.errorRate = NO_READING.noTraffic;
  if (out.latencyP50 === null) out.why.latencyP50 = NO_READING.noTraffic;
  if (out.latencyP95 === null) out.why.latencyP95 = NO_READING.noTraffic;
  if (out.instancesMax === null) out.why.instances = NO_READING.noTraffic;
  if (!measures.cpuMemory) out.why.cpu = NO_READING.notMeasured;
  else if (cpu === null && memory === null) out.why.cpu = NO_READING.noTraffic;
  return out;
}

/** The tone of the error-rate tile: 5% and above is bad, 1% and above a warning. */
export function errorTone(pct) {
  if (pct === null || pct === undefined) return undefined;
  if (pct >= 5) return 'bad';
  if (pct >= 1) return 'warn';
  return undefined;
}

/** Merge several `{ t, v }` series into one row per timestamp, oldest first. */
export function mergeSeries(series, keys) {
  const byT = new Map();
  for (const key of keys) {
    for (const p of series?.[key] || []) {
      const row = byT.get(p.t) || { t: p.t };
      row[key] = p.v;
      byT.set(p.t, row);
    }
  }
  return [...byT.values()].sort((a, b) => new Date(a.t) - new Date(b.t));
}

/**
 * The rows of the Requests chart. Where the status classes are measured: `ok`, `status4xx`, `status5xx` per
 * interval (they add up to the requests). Where they are not: `served` and `failed`, the only two things that
 * hosting type counts. Never a row of three zeros under a total that is not zero.
 * @param {Record<string, {t: string, v: number}[]>} series
 * @param {boolean} statusSplit usageMeasures().statusSplit
 * @returns {{ t: string }[]}
 */
export function requestRows(series, statusSplit) {
  if (!statusSplit) {
    return mergeSeries(series, ['requests', 'failed']).map((row) => {
      const failed = Number(row.failed) || 0;
      return { t: row.t, served: Math.max(0, (Number(row.requests) || 0) - failed), failed };
    });
  }
  const okKey = (series?.statusOk || []).length ? 'statusOk' : 'status2xx';
  return mergeSeries(series, [okKey, 'status4xx', 'status5xx']).map((row) => ({
    t: row.t,
    ok: Number(row[okKey]) || 0,
    status4xx: Number(row.status4xx) || 0,
    status5xx: Number(row.status5xx) || 0,
  }));
}

/**
 * What each of the four charts draws, or why it draws nothing: `rows` for the plot and `why` (null when there is
 * something to draw, else a NO_READING reason). The panel is only drawn once the answer has arrived, so "no rows"
 * here is a result, never a read in progress.
 * @param {Record<string, {t: string, v: number}[]>} series
 * @param {object} [measures] the answer's `measures`
 */
export function usageCharts(series, measures) {
  const m = usageMeasures({ measures });
  const chart = (rows, reason = NO_READING.noTraffic) => ({ rows, why: rows.length > 0 ? null : reason });
  return {
    measures: m,
    requests: chart(requestRows(series, m.statusSplit)),
    latency: chart(mergeSeries(series, ['latencyP50', 'latencyP95'])),
    resources: m.cpuMemory ? chart(mergeSeries(series, ['cpu', 'memory'])) : { rows: [], why: NO_READING.notMeasured },
    instances: chart(mergeSeries(series, ['instances'])),
  };
}

/**
 * At most `most` points: the server answers one every few minutes, more than a line this wide can show. Rows are
 * gathered in equal runs; `how` says how a run is read (`'sum'` for counts, `'mean'` for a rate or a latency,
 * `'max'` for a peak). A key with no value in the whole run stays null: nothing was measured there, not zero.
 * @param {{ t: string }[]} rows
 * @param {string[]} keys
 * @param {'sum'|'mean'|'max'} how
 * @param {number} [most]
 */
export function gather(rows, keys, how = 'sum', most = 60) {
  const size = Math.ceil((rows?.length || 0) / most) || 1;
  const out = [];
  for (let i = 0; i < (rows?.length || 0); i += size) {
    const part = rows.slice(i, i + size);
    const row = { t: part[0].t };
    for (const key of keys) {
      const values = part
        .map((p) => p[key])
        .filter(finite)
        .map(Number);
      if (!values.length) row[key] = null;
      else if (how === 'max') row[key] = Math.max(...values);
      else if (how === 'mean') row[key] = values.reduce((a, b) => a + b, 0) / values.length;
      else row[key] = values.reduce((a, b) => a + b, 0);
    }
    out.push(row);
  }
  return out;
}

/** The word under a point of the axis: the hour within a day, the day over a longer range. */
export function axisWord(t, range) {
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return String(t ?? '');
  return /h$/.test(String(range))
    ? d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
