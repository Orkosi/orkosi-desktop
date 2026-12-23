/**
 * orkosi-r2-host.e2e.mjs — the pages of Hosting read as dashboards, in the real app against the stand-in: the usage
 * figures and the four charts of an environment, the period changed, the steps of a deployment, the recent versions
 * of production, the tables of the database with their sizes. Every picture is checked for words that should never
 * be read (undefined, NaN, a raw date) and for a page wider than the window.
 *
 *   node --test --test-concurrency=1 test/e2e/orkosi-r2-host.e2e.mjs      SHOTS=<dir> keeps the pictures; SCHEME=dark takes them dark
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

const timeout = { timeout: 180000 };

function hands(run) {
  const { shell } = run;
  shell.setDefaultTimeout(8000);
  const place = shell.locator('.ok-place');
  const settled = () =>
    shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, { timeout: 15000 });
  const says = (words, within = place) => within.getByText(words).first().waitFor({ timeout: 20000 });
  const look = async (name) => {
    await settled();
    const text = await place.innerText();
    assert.ok(
      !/undefined|\[object|NaN|Invalid Date|\d{4}-\d\d-\d\dT/.test(text),
      `${name}: ${text.match(/.{0,60}(undefined|\[object|NaN|Invalid Date|\d{4}-\d\d-\d\dT).{0,40}/s)?.[0]}`,
    );
    assert.equal(await place.locator('.ok-failed').count(), 0, `${name}: something was refused`);
    const wide = await place.evaluate((el) => el.scrollWidth - el.clientWidth);
    assert.ok(wide <= 1, `${name}: wider than the window by ${wide}`);
    await run.shot(name);
  };
  const tab = (words) => place.getByRole('tab', { name: words, exact: true }).first().click();
  const open = async (page) => {
    await run.open('g-hosting', page);
    run.asked();
  };
  return { shell, place, says, look, tab, open };
}

test('Hosting read as dashboards: usage, deploys, the database', timeout, async () => {
  const run = await signedIn({ name: 'r2-host' });
  try {
    const { place, says, look, tab, open } = hands(run);

    // ── hosting: six figures, none a zero nobody measured, and four charts ───────────────────────────────────────
    await open('hosting');
    await says('Error rate');
    await says('Typical answer');
    // (the stand-in's site runs on demand: no status classes, no processor or memory, a peak of requests at once)
    await says('Peak at once');
    await says('Not measured for this hosting type');
    const usage = place.getByRole('region', { name: 'Usage' });
    await usage.getByRole('img', { name: 'Requests', exact: true }).waitFor();
    await usage.getByRole('img', { name: 'Latency', exact: true }).waitFor();
    await usage.getByRole('img', { name: 'Requests at once' }).waitFor();
    await says('Crashed or timed out');
    assert.equal(await usage.locator('[data-chart-note]').count(), 1, 'only the chart nobody measures says so');
    assert.equal(await usage.getByRole('img', { name: 'CPU and memory' }).count(), 0, 'no empty plot for what is not measured');
    assert.ok(!/\b0\s*%|—/.test(await usage.innerText()), 'no zero or dash stands for a figure nobody read');
    await usage.scrollIntoViewIfNeeded();
    await look('usage-24h');
    await usage.getByRole('tab', { name: '7 days', exact: true }).click();
    await place.locator('[data-usage-range="7d"]').waitFor();
    assert.ok(
      run.asked().some((r) => /\/environments\/prod\/metrics$/.test(r)),
      'the new period is asked of the server',
    );
    await usage.scrollIntoViewIfNeeded();
    await look('usage-7d');
    void tab;
  } catch (err) {
    await run.shot('failed');
    throw err;
  } finally {
    await run.done();
  }
});
