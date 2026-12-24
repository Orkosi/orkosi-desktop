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
  // `stored` on a page that shows database values as they are stored, where a raw timestamp is the truth
  const look = async (name, { stored = false } = {}) => {
    await settled();
    const text = await place.innerText();
    const never = stored ? /undefined|\[object|NaN|Invalid Date/ : /undefined|\[object|NaN|Invalid Date|\d{4}-\d\d-\d\dT/;
    assert.ok(!never.test(text), `${name}: ${text.match(new RegExp(`.{0,60}(${never.source}).{0,40}`, 's'))?.[0]}`);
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
    const { shell, place, says, look, tab, open } = hands(run);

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

    // ── deploys: the recent versions of production, a failed version's steps and its one line, a queued one ─────
    await open('deploys');
    const recent = place.getByRole('region', { name: 'Recent production versions' });
    await says('Roll back to any of the last 2 in one press.', recent);
    assert.equal(await recent.locator('.r2h-recent-card').count(), 2);
    assert.equal(await recent.locator('.r2h-recent-card.is-live').count(), 1, 'the live version is marked');
    await recent.getByRole('button', { name: 'Roll back, instant' }).waitFor();
    await look('deploys');
    await tab('Development');
    const failed = place.getByRole('row', { name: /Add prices/ });
    await says('The build stopped: a file the menu page needs is missing.', failed);
    await failed.click();
    await place.getByRole('list', { name: 'Steps of the deployment' }).waitFor();
    assert.equal(await place.locator('.r2h-step[data-state="failed"]').count(), 1);
    await says('Failed');
    await look('deployment-failed');
    await place.getByRole('button', { name: 'All deploys', exact: true }).click();
    await tab('Development');
    await place.getByRole('button', { name: 'Deploy the latest code', exact: true }).click();
    await shell.getByRole('dialog').last().getByRole('button', { name: 'Deploy', exact: true }).click();
    await says('The deploy has started.', shell);
    const queued = place.locator('.r2h-steps.is-small').first();
    await queued.waitFor();
    assert.equal(await queued.locator('[data-step="queued"][data-state="now"]').count(), 1, 'a queued version stands at its first step');
    await look('deploys-queued');

    // ── database: the rows said as counted, the size of each table beside the whole ────────────────────────────
    await open('database');
    await says('Every table counted');
    await says('428');
    assert.equal(await place.getByRole('meter').count(), 3, 'one meter per table');
    const first = place.getByRole('table', { name: 'Tables' }).getByRole('row').nth(1);
    await first.getByText('bookings').waitFor();
    await first.getByText('318 rows').waitFor();
    assert.equal(await first.getByRole('meter').getAttribute('aria-valuenow'), '100', 'the largest table fills its meter');
    await look('database');
    // a table with a column stored encrypted: the note names the column, read from the server's { columns, readable }
    await first.click();
    await says('Stored encrypted and shown as stored ("enc:…"): email.');
    assert.equal(await place.getByText(/columns, readable/).count(), 0, 'the keys of the answer are never read as columns');
    await look('database-table-encrypted', { stored: true });

    // ── jobs: a background job's row reads the server's queued_at, when it started and how long it took ─────────
    await open('jobs');
    const work = place.getByRole('table', { name: 'Background work' });
    const picture = work.getByRole('row', { name: /resize-picture/ });
    await picture.getByText('12 s').waitFor();
    assert.match(await picture.innerText(), /ago/, 'when it was put aside is a time, not blank');
    await work
      .getByRole('row', { name: /send-weekly-digest/ })
      .getByText('Not started')
      .waitFor();
    // the scheduled jobs as the website says them: the schedule in words over its stored form, Off, the next run,
    // a cron part of the code that nothing fires yet, and a job's recorded runs with who started each
    const scheduled = place.getByRole('table', { name: 'Scheduled jobs' });
    const reminders = scheduled.getByRole('row', { name: /send-reminders/ });
    await reminders.getByText('Every day at 09:00', { exact: true }).waitFor();
    await reminders.getByText('cron(0 9 * * ? *)').waitFor();
    await reminders.getByText('/jobs/send-reminders').waitFor();
    assert.match(await reminders.innerText(), /Succeeded[\s\S]*ago[\s\S]*\d{1,2} \w{3}, \d\d:\d\d/, 'the last run and the next one');
    const carts = scheduled.getByRole('row', { name: /clean-old-carts/ });
    await carts.locator('.ok-badge[data-status="off"]').waitFor();
    await carts.getByText('Switched off').waitFor();
    await carts.getByText('No runs recorded yet').waitFor();
    const nightly = scheduled.getByRole('row', { name: /nightly-report/ });
    await nightly.getByText('Every day at 02:00 (starts with the next deploy)').waitFor();
    await nightly.getByText('Not scheduled').waitFor();
    await look('jobs');
    await reminders.getByRole('button', { name: 'send-reminders', exact: true }).click();
    await says('Runs are kept for 30 days.');
    const runs = place.getByRole('table', { name: 'Runs' });
    await runs.getByText('On schedule').first().waitFor();
    assert.equal(await runs.getByText('On schedule').count(), 2, 'who started each run');
    await runs
      .getByRole('row', { name: /The mail server did not answer/ })
      .getByText('Failed')
      .waitFor();
    await look('job-runs');
    await place.getByRole('button', { name: 'All jobs', exact: true }).click();

    // ── logs: a log viewer with the level in its column, a search that marks its hit, the window's word ────────
    await open('logs');
    await says('GET /menu 200');
    await place.locator('.ok-badge[data-status="live"]').waitFor();
    // (api/analytics.mjs is the one home of this route: an INIT_START note, a request, a warning and an error)
    assert.ok((await place.locator('.ho-level[data-level="info"]').count()) >= 1, 'a line carries its level code');
    assert.equal(await place.locator('.ho-level[data-level="warn"]').count(), 1, 'the warning is read as one');
    assert.equal(await place.locator('.ho-level[data-level="error"]').count(), 1, 'the error is read as one');
    const before = Number(await place.locator('[data-log-count]').getAttribute('data-log-count'));
    assert.equal(before, 3, `the lines are counted, the startup note hidden (${before})`);
    await look('logs');
    await place.getByLabel('Find in the log').fill('MENU');
    await place.locator('.ho-log mark').first().waitFor();
    assert.equal(await place.locator('.ho-log mark').first().innerText(), 'menu', 'the hit is marked as written, whatever the case typed');
    await place.getByLabel('Find in the log').fill('pelican');
    await says('No line holds those words.');
    await place.getByLabel('Find in the log').fill('');
    await look('logs-search');
    await place.getByRole('button', { name: 'Pause', exact: true }).click();
    await place.locator('.ok-badge[data-status="paused"]').waitFor();

    // ── config vars: a secret is shown only when asked for, and hidden again ─────────────────────────────────────
    await open('config-vars');
    const secret = place.getByRole('row', { name: /NEWSLETTER_API_KEY/ });
    await secret.getByLabel('A secret, not shown').waitFor();
    assert.equal(await place.getByText('nl_live_7f3a9c0d2e').count(), 0, 'the list never carries the value');
    assert.equal(await place.getByRole('button', { name: /^Reveal / }).count(), 1, 'only the custom secret can be revealed');
    await secret.getByRole('button', { name: 'Reveal NEWSLETTER_API_KEY' }).click();
    await secret.locator('[data-revealed="clear"]').waitFor();
    assert.equal(await secret.locator('[data-revealed="clear"]').innerText(), 'nl_live_7f3a9c0d2e');
    assert.ok(
      run.asked().some((r) => /^GET .*\/env-vars\/NEWSLETTER_API_KEY\/reveal$/.test(r)),
      'the value is asked of the server, on request',
    );
    await secret.getByRole('button', { name: 'Copy' }).waitFor();
    await look('config-vars-revealed');
    await secret.getByRole('button', { name: 'Hide NEWSLETTER_API_KEY' }).click();
    await secret.getByLabel('A secret, not shown').waitFor();
    assert.equal(await place.getByText('nl_live_7f3a9c0d2e').count(), 0, 'hidden again');
    await place.getByRole('button', { name: 'Show 2', exact: true }).click();
    const managed = place.getByRole('table', { name: 'Managed by Orkosi' });
    await managed
      .getByRole('row', { name: /DATABASE_URL/ })
      .getByLabel('A secret, not shown')
      .waitFor();
    assert.equal(await managed.getByRole('button', { name: /^Reveal / }).count(), 0, 'a secret Orkosi manages is never revealed');

    // ── domains: the steps named for what is being done with their states, and the state of every record ───────
    await open('hosting-domains');
    const shop = place.getByRole('region', { name: 'shop.harbor.example', exact: true });
    const shopSteps = shop.getByRole('list', { name: 'Steps to connect shop.harbor.example' });
    await shopSteps.waitFor();
    assert.equal(await shopSteps.locator('[data-step="dns_validation"][data-state="done"]').count(), 1);
    assert.equal(await shopSteps.locator('[data-step="certificate"][data-state="failed"]').count(), 1, 'it stopped at the certificate');
    assert.equal(await shopSteps.locator('[data-state="waiting"]').count(), 2, 'the steps after it wait');
    await shop.getByText('Ownership check').waitFor();
    await shop.getByText('Certificate failed.').waitFor();
    await shop.getByText('The certificate could not be issued', { exact: false }).waitFor();
    await shop.getByText('1 of 3 records found').waitFor();
    const shopRecords = shop.getByRole('table', { name: 'DNS records to set' });
    assert.equal(await shopRecords.locator('.ok-badge[data-status="found"]').count(), 1);
    assert.equal(await shopRecords.locator('.ok-badge[data-status="waiting"]').count(), 2);
    assert.equal(
      await shopRecords
        .getByRole('row', { name: /_orkosi\.shop/ })
        .getByRole('button', { name: 'Copy' })
        .count(),
      0,
      'a record found needs no copying',
    );
    const live = place.getByRole('region', { name: 'harborcafe.example', exact: true });
    await live.locator('.ok-badge').getByText('Live', { exact: true }).waitFor();
    assert.equal(await live.getByRole('list', { name: /Steps to connect/ }).count(), 0, 'a live domain shows no steps');
    await look('domains');

    // ── builds: the header counts what the server answered; one in progress since the deploy above ──────────────
    await open('builds');
    const head = place.locator('.r2h-builds-head');
    await head.waitFor();
    const buildRows = await place.getByRole('table', { name: 'Builds' }).getByRole('row').count();
    assert.equal(Number(await head.getAttribute('data-builds-total')), buildRows - 1, 'the count is the rows answered');
    await head.locator('.ok-badge[data-status="in_progress"]').waitFor();
    assert.ok(Number(await head.getAttribute('data-builds-failed')) >= 1, 'the failed build is counted');
    await head.getByText(/failed/).waitFor();
    await head.getByText(/Last passed/).waitFor();
    await look('builds');

    // ── architecture: the diagram drawn from the edges, a connector per relation, a box that opens its part ─────
    await open('architecture');
    const diagram = place.locator('.r2h-diagram');
    await diagram.waitFor();
    assert.equal(await diagram.getAttribute('data-diagram-nodes'), '5', 'the network, two parts, the database and the rented machine');
    assert.equal(await diagram.getAttribute('data-diagram-links'), '3', 'the route, the edge, the tie of the database');
    await diagram.locator('[data-link="depends:327:328"]').waitFor({ state: 'attached' });
    await says('app depends on mailer.');
    await says('Traffic to harbor-cafe.orkosi.app reaches app at / :3000.');
    await says('app reads the Postgres 16 database.');
    await look('architecture');
    await diagram.getByRole('button', { name: 'Open mailer' }).click();
    await says('Background job of your product');
    await place.getByRole('button', { name: 'The whole product', exact: true }).click();
    await diagram.waitFor();
    await tab('Development');
    await diagram.locator('[data-link="depends:327:328"]').waitFor({ state: 'attached' });
  } catch (err) {
    await run.shot('failed');
    throw err;
  } finally {
    await run.done();
  }
});
