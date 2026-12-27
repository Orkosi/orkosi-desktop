/**
 * orkosi-experiments.e2e.mjs — Analytics › Experiments as a screen of the app: the running one with its numbers
 * and its verdict, a new one made (page, goal, the words B shows instead), B kept on the running one, the new one
 * started, an ended one deleted; and the screen while the service keeps the feature closed.
 *
 *   node --test test/e2e/orkosi-experiments.e2e.mjs      (SCHEME=dark, CONTRAST=<file>, SHOTS=<dir> as the others)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

function hands(run) {
  const { shell } = run;
  shell.setDefaultTimeout(8000);
  const place = shell.locator('.ok-place');
  const dialog = () => shell.getByRole('dialog').last();
  /** The box of a field of the app's own form, by the words over it. */
  const box = (label, within = dialog()) =>
    within.locator(`.ok-field:has(> .ok-field-label:text-is("${label}")) :is(input, select, textarea)`).first();
  const press = (name, within = place) => within.getByRole('button', { name, exact: true }).first().click();
  const says = (words, within = place) => within.getByText(words).first().waitFor();
  const asked = (route) => {
    const all = run.asked();
    assert.ok(
      all.some((r) => route.test(r)),
      `${route} was asked: ${JSON.stringify(all.slice(-12))}`,
    );
  };
  const look = async (name) => {
    await shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, {
      timeout: 15000,
    });
    const text = await place.innerText();
    assert.ok(
      !/undefined|\[object|NaN|Invalid Date|\d{4}-\d\d-\d\dT/.test(text),
      `${name}: ${text.match(/.{0,60}(undefined|\[object|NaN|Invalid Date).{0,40}/s)?.[0]}`,
    );
    assert.equal(await place.locator('.ok-failed').count(), 0, `${name}: something was refused`);
    const wide = await place.evaluate((el) => el.scrollWidth - el.clientWidth);
    assert.ok(wide <= 1, `${name}: wider than the window by ${wide}`);
    await run.shot(name);
  };
  return { place, dialog, box, press, says, asked, look };
}

test('Experiments as a screen of the app', { timeout: 150000 }, async () => {
  const run = await signedIn({ name: 'experiments' });
  const { place, dialog, box, press, says, asked, look } = hands(run);
  try {
    await run.open('g-analytics', 'analytics-experiments');
    run.asked();
    await look('experiments');

    // ── the running one: both versions, their numbers, the verdict in the website's words ───────────────────────
    const running = place.locator('[data-experiment-status="running"]');
    assert.equal(await running.count(), 1, 'one experiment runs');
    await running.getByText('A, the page as it is').waitFor();
    await running.getByText('B, your changes').waitFor();
    await running.getByText('61').first().waitFor();
    await running.locator('[data-verdict="not_enough_data"]').getByText('Not enough data', { exact: true }).waitFor();
    await running.getByText(/Not enough data yet\. Each version needs at least 100 visitors/).waitFor();
    await running.getByRole('button', { name: 'Keep A' }).waitFor();
    assert.equal(await place.getByRole('button', { name: 'New experiment' }).count(), 1, 'one New experiment button');

    // ── a new one: the page, the goal, what B shows instead, a name ─────────────────────────────────────────────
    await press('New experiment');
    await dialog().waitFor();
    await box('Page').fill('/menu');
    await box('Goal').selectOption({ index: 1 });
    await box('Text now on the page').fill('See the menu');
    await box('Show instead').fill('Taste the menu');
    await box('Name (optional)').fill('Menu button words');
    await run.shot('experiments-new');
    await dialog().getByRole('button', { name: 'Create experiment' }).click();
    await says('Menu button words');
    asked(/^POST \/customer-apps\/[^/]+\/experiments$/);
    const made = place.locator('article[aria-label="Menu button words"]');
    await made.getByText('Draft', { exact: true }).waitFor();
    await made.getByText('Text: "See the menu" becomes "Taste the menu"').waitFor();

    // ── B kept on the running one: it ends, and B is what every visitor sees ────────────────────────────────────
    await running.getByRole('button', { name: 'Keep B' }).click();
    await place.getByText('Ended, kept B').first().waitFor();
    asked(/^POST \/customer-apps\/[^/]+\/experiments\/12\/end$/);
    await says('Every visitor now sees B through your site tag.');

    // ── the new one started: half of the visitors see B from now on ─────────────────────────────────────────────
    await made.getByRole('button', { name: 'Start' }).click();
    await made.getByText('Running', { exact: true }).waitFor();
    asked(/^POST \/customer-apps\/[^/]+\/experiments\/\d+\/start$/);
    await look('experiments-after');

    // ── an ended one deleted, after the question ────────────────────────────────────────────────────────────────
    await press('Delete experiment Menu words on /menu');
    await dialog().getByRole('button', { name: 'Delete' }).click();
    await place.locator('article[aria-label="Menu words on /menu"]').waitFor({ state: 'detached' });
    asked(/^DELETE \/customer-apps\/[^/]+\/experiments\/9$/);
    run.clean();
  } catch (err) {
    await run.shot('zz-experiments-failed');
    throw err;
  } finally {
    await run.done();
  }
});

test('Experiments while the service keeps them closed: the list stays, nothing starts', { timeout: 120000 }, async () => {
  const run = await signedIn({
    name: 'experiments-off',
    before: (s) => {
      s.api.state.anExpOn = false;
    },
  });
  const { place, says, look } = hands(run);
  try {
    await run.open('g-analytics', 'analytics-experiments');
    await says('Experiments are not switched on for this workspace yet. Ask Orkosi to open them.');
    assert.equal(await place.getByRole('button', { name: 'New experiment' }).count(), 0, 'nothing to create');
    const start = place.locator('[data-experiment-status="draft"]').getByRole('button', { name: 'Start' });
    assert.equal(await start.isDisabled(), true, 'a draft cannot start');
    await place.getByRole('button', { name: 'Keep A' }).waitFor();
    await look('experiments-off');
    run.clean();
  } catch (err) {
    await run.shot('zz-experiments-off-failed');
    throw err;
  } finally {
    await run.done();
  }
});
