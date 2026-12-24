/**
 * orkosi-r2-prod.e2e.mjs — Product health as a dashboard and Connections as one list with the real marks: the dial
 * and the one count, a score per section that filters the list, the runs before, what Google measured; the marks,
 * the family strip and the figures of Connections. Every figure is checked against the stand-in's own numbers.
 *
 *   node --test --test-concurrency=1 test/e2e/orkosi-r2-prod.e2e.mjs      SHOTS=<dir> keeps the pictures, SCHEME=dark the dark look
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

function hands(run) {
  const { shell } = run;
  shell.setDefaultTimeout(8000);
  const place = shell.locator('.ok-place');
  const settled = () =>
    shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, { timeout: 15000 });
  const press = (words, within = place) => within.getByRole('button', { name: words }).first().click();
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
  return { shell, place, press, says, look, settled };
}

test('Product health is a dashboard of the last run', { timeout: 150000 }, async () => {
  const run = await signedIn({ name: 'r2-prod-health' });
  const { place, press, says, look } = hands(run);
  try {
    await run.open('g-editor', 'launch-readiness');
    // the dial: 3 ready of the 5 the run judged (the platform's row and the skipped one are counted apart)
    const dial = place.locator('.ph-dial');
    assert.equal(await dial.getAttribute('data-percent'), '60');
    await says('3 of 5 checks ready');
    await says('Needs work');
    await says('1 to fix');
    await says('1 worth a look');
    await says('1 ours to fix');
    await says('1 not checked');
    await says('7 checks in all');
    await says(/Checked .* ago, by itself\. The run took 34 s and read 793 KB\./);
    await says(/short one of setup: it held 6 of the 7 checks/);
    // a score per section, from the same rules
    const section = (id) => place.locator(`.ph-section[data-section="${id}"]`);
    assert.match(await section('launch').innerText(), /50%\s+1 of 2 ready · 1 open/);
    assert.match(await section('speed').innerText(), /0%\s+0 of 1 ready · 1 open · 1 ours/);
    assert.match(await section('accessibility').innerText(), /100%/);
    assert.match(await section('code').innerText(), /Not checked/);
    // the runs before: four bars, every one with something to fix, and the newest said in words
    assert.equal(await place.locator('.ph-strip li').count(), 4);
    assert.equal(await place.locator('.ph-strip li[data-tone="fail"]').count(), 4);
    await says(/Newest run, .*: 3 ready, 2 to fix, 1 worth a look\./);
    // what Google measured
    await says('Fast');
    assert.match(await place.locator('[data-figure="main-content-shows-in"]').innerText(), /1\.9 s/);
    assert.match(await place.locator('[data-figure="answers-a-tap-in"]').innerText(), /120 ms/);
    assert.match(await place.locator('[data-figure="click-rate"]').innerText(), /3\.6%/);
    assert.match(await place.locator('[data-figure="average-position"]').innerText(), /11\.2/);
    await says('harbor cafe');
    await says('41 clicks');
    await look('health-dashboard');
    // a section tile narrows the list to its rules, and says so when it has none for the tab
    await place.getByRole('tab', { name: 'All' }).click();
    await section('speed').click();
    assert.equal(await place.locator('.pd-rule').count(), 2);
    assert.equal(await place.locator('.pd-rule[data-rule="launch_privacy_page"]').count(), 0);
    await look('health-section');
    await section('speed').click();
    assert.equal(await place.locator('.pd-rule').count(), 7);
    await place.getByRole('tab', { name: 'For you' }).click();
    await section('code').click();
    await says('Nothing for you to fix');
    await press('Show every section');
    assert.equal(await place.locator('.pd-rule').count(), 2);
    // the check runs and the dial says so meanwhile
    await press('Check now');
    await says('Opening the site on a phone.');
    assert.equal(await place.locator('.ph-head[data-state="checking"]').count(), 1);
    run.clean();
  } catch (err) {
    await run.shot('zz-health-failed');
    throw err;
  } finally {
    await run.done();
  }
});

test('Connections is one list with the real mark of every service', { timeout: 150000 }, async () => {
  const run = await signedIn({ name: 'r2-prod-conn' });
  const { place, says, look } = hands(run);
  try {
    await run.open('g-connections', 'marketing-connections');
    // the figures: Harbor Cafe on Facebook, Gmail and the Google ad account are connected; the X login expired and
    // LinkedIn Ads waits for its accounts; the rest can be connected from here
    const tile = (label) => place.locator('.ok-stat', { hasText: label }).locator('strong');
    assert.equal(await tile('Connected').innerText(), '3');
    assert.equal(await tile('Needs attention').innerText(), '2');
    assert.ok(Number(await tile('To connect').innerText()) >= 8, 'the networks, ad networks, messaging and apps still to connect');
    // the strip: every family with its count, All first
    const strip = place.locator('.cn2-strip');
    assert.match(await strip.locator('[data-family="all"]').innerText(), /All\s+\d+/);
    assert.match(await strip.locator('[data-family="social"]').innerText(), /Social media\s+7/);
    assert.match(await strip.locator('[data-family="ads"]').innerText(), /Ad accounts\s+4/);
    // the real marks: the network's own drawing, not a generic icon
    const mark = (id) => place.locator(`[data-connection] [data-mark="${id}"]`);
    assert.ok((await mark('instagram').count()) >= 1, 'Instagram carries its mark');
    assert.ok((await mark('x').count()) >= 1, 'X carries its mark');
    assert.ok((await mark('googleads').count()) >= 1, 'the Google ad account carries the Google Ads mark');
    // (WhatsApp is not open on this stand-in and so not listed: LINE and Slack carry their marks)
    assert.ok((await mark('line').count()) >= 1, 'LINE carries its mark');
    assert.ok((await mark('slack').count()) >= 1, 'Slack carries its mark');
    assert.ok((await mark('stripe').count()) >= 1, 'Stripe, set up on its own page, carries its mark');
    await look('connections-list');
    // a family of the strip narrows the list; the figures stay those of the whole list
    await strip.locator('[data-family="ads"]').click();
    await says('Harbor Cafe');
    assert.equal(await place.locator('.ok-panel').count(), 1);
    assert.equal(await tile('Connected').innerText(), '3');
    await look('connections-ads');
    await strip.locator('[data-family="developers"]').click();
    // (GitHub's row carries GitHub's own mark, painted in the text colour, never a letter and never a generic icon)
    assert.equal(await place.locator('[data-connection="developers:GitHub"] [data-mark-tile="github"]').count(), 1);
    assert.equal(await place.locator('[data-connection="developers:GitHub"] [data-mark-tile="letter"]').count(), 0);
    await look('connections-developers');
    run.clean();
  } catch (err) {
    await run.shot('zz-conn-failed');
    throw err;
  } finally {
    await run.done();
  }
});
