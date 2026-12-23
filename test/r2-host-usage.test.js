'use strict';

/**
 * r2-host-usage.test.js — the pure part of the Usage panel of Hosting (screens/hosting/r2-host-usage.js): what a
 * hosting type measures, the six tiles with their reason when there is no reading, the rows of the four charts, and
 * the gathering of a long series into the points a chart can show.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/hosting/r2-host-usage.js');

const at = (i) => new Date(Date.UTC(2026, 11, 22, 0, 5 * i)).toISOString();
const serie = (values) => values.map((v, i) => ({ t: at(i), v }));

test('what a hosting type measures: an answer without measures reads as fully measured', async () => {
  const { usageMeasures } = await load();
  assert.deepEqual(usageMeasures({}), { statusSplit: true, cpuMemory: true, concurrency: false, instanceLimit: null });
  assert.deepEqual(
    usageMeasures({ measures: { statusSplit: false, cpuMemory: false, instances: 'concurrent_executions', instanceLimit: '3' } }),
    {
      statusSplit: false,
      cpuMemory: false,
      concurrency: true,
      instanceLimit: 3,
    },
  );
});

test('the six tiles: a figure nobody read is null with its reason, never 0', async () => {
  const { usageReadings, NO_READING, errorTone } = await load();
  const quiet = usageReadings({ totals: { requests: 0, errorRate: 0 } });
  assert.equal(quiet.traffic, false);
  assert.equal(quiet.why.requests, NO_READING.noTraffic);
  assert.equal(quiet.why.errorRate, NO_READING.noTraffic);
  assert.equal(quiet.why.latencyP50, NO_READING.noTraffic);
  assert.equal(quiet.why.cpu, NO_READING.noTraffic);

  const runner = usageReadings({
    totals: {
      requests: 843,
      statusOk: 800,
      status4xx: 40,
      status5xx: 3,
      errorRate: 3 / 843,
      latencyP50: 31,
      latencyP95: 244,
      instancesMax: 2,
      cpuAvg: 12.5,
      memoryAvg: 40,
    },
    measures: { statusSplit: true, cpuMemory: true, instances: 'instances', instanceLimit: 3 },
  });
  assert.equal(runner.ok, 800);
  assert.equal(runner.status4xx, 40);
  assert.equal(runner.failed, null);
  assert.ok(Math.abs(runner.errorPct - 0.356) < 0.001, 'the error rate is read as percent');
  assert.deepEqual(runner.why, {});
  assert.equal(runner.measures.instanceLimit, 3);

  const lambda = usageReadings({
    totals: {
      requests: 843,
      statusOk: null,
      status4xx: null,
      status5xx: null,
      failed: 6,
      errorRate: 6 / 843,
      latencyP50: 90,
      latencyP95: 700,
      instancesMax: 6,
      cpuAvg: null,
      memoryAvg: null,
    },
    measures: { statusSplit: false, cpuMemory: false, instances: 'concurrent_executions', instanceLimit: null },
  });
  assert.equal(lambda.ok, null, 'no status classes where they are not measured');
  assert.equal(lambda.failed, 6);
  assert.equal(lambda.why.cpu, NO_READING.notMeasured);
  assert.equal(lambda.measures.concurrency, true);

  assert.equal(errorTone(null), undefined);
  assert.equal(errorTone(0.3), undefined);
  assert.equal(errorTone(1.2), 'warn');
  assert.equal(errorTone(5), 'bad');
});

test('the rows of the requests chart follow what is measured', async () => {
  const { requestRows, mergeSeries } = await load();
  const split = requestRows(
    { requests: serie([10, 12]), statusOk: serie([9, 12]), status4xx: serie([1, 0]), status5xx: serie([0, 0]) },
    true,
  );
  assert.deepEqual(split, [
    { t: at(0), ok: 9, status4xx: 1, status5xx: 0 },
    { t: at(1), ok: 12, status4xx: 0, status5xx: 0 },
  ]);
  const plain = requestRows({ requests: serie([10, 12]), failed: serie([2, 0]) }, false);
  assert.deepEqual(plain, [
    { t: at(0), served: 8, failed: 2 },
    { t: at(1), served: 12, failed: 0 },
  ]);
  // the 2xx series stands in for statusOk when the server answered only that one
  assert.equal(requestRows({ status2xx: serie([5]), status4xx: [], status5xx: [] }, true)[0].ok, 5);
  // merged rows are sorted oldest first whatever order the series came in
  const merged = mergeSeries(
    {
      a: [
        { t: at(2), v: 1 },
        { t: at(0), v: 2 },
      ],
      b: [{ t: at(1), v: 3 }],
    },
    ['a', 'b'],
  );
  assert.deepEqual(
    merged.map((r) => r.t),
    [at(0), at(1), at(2)],
  );
});

test('the four charts: rows to draw, or the reason nothing is drawn', async () => {
  const { usageCharts, NO_READING } = await load();
  const none = usageCharts({}, { statusSplit: false, cpuMemory: false });
  assert.equal(none.requests.why, NO_READING.noTraffic);
  assert.equal(none.resources.why, NO_READING.notMeasured);
  assert.equal(none.instances.why, NO_READING.noTraffic);
  const some = usageCharts(
    {
      requests: serie([3]),
      statusOk: serie([3]),
      status4xx: [],
      status5xx: [],
      latencyP50: serie([30]),
      latencyP95: serie([200]),
      cpu: serie([10]),
      memory: serie([40]),
      instances: serie([1]),
    },
    {},
  );
  assert.equal(some.requests.why, null);
  assert.deepEqual(some.latency.rows, [{ t: at(0), latencyP50: 30, latencyP95: 200 }]);
  assert.deepEqual(some.resources.rows, [{ t: at(0), cpu: 10, memory: 40 }]);
  assert.equal(some.instances.rows[0].instances, 1);
});

test('gathering keeps a gap a gap and reads a run the way its figure asks', async () => {
  const { gather, axisWord } = await load();
  const rows = Array.from({ length: 120 }, (_v, i) => ({ t: at(i), n: i % 2 ? 2 : null, ms: 100 + i }));
  const counted = gather(rows, ['n'], 'sum', 60);
  assert.equal(counted.length, 60);
  assert.equal(counted[0].n, 2, 'a run with one value sums to it');
  const mean = gather(rows, ['ms'], 'mean', 60);
  assert.equal(mean[0].ms, 100.5);
  const peak = gather(rows, ['ms'], 'max', 60);
  assert.equal(peak[0].ms, 101);
  const empty = gather(
    [
      { t: at(0), n: null },
      { t: at(1), n: null },
    ],
    ['n'],
    'sum',
    1,
  );
  assert.equal(empty[0].n, null, 'nothing measured stays null, not 0');
  assert.deepEqual(gather([], ['n']), []);
  assert.match(axisWord(at(0), '24h'), /^\d\d:\d\d$/);
  assert.match(axisWord(at(0), '7d'), /Dec/);
  assert.equal(axisWord('not a date', '7d'), 'not a date');
});
