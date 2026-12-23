/**
 * orkosi-ads-b.e2e.mjs — the measuring side of Paid Ads done by hand in the real app: the Budget tab with its cards,
 * chart, events and allowance; the Results tab with its figures, goals and best ad; the rules with their sentence
 * as it is typed; the Comments tab; Pixel & tracking with the workspace's figures and event log; the guides.
 *
 *   node --test test/e2e/orkosi-ads-b.e2e.mjs      SHOTS=<dir> keeps the pictures; LOOK=dark takes them in the dark look
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

const timeout = { timeout: 240000 };

/** The hands of a test: a button by its words, a field by its label, the window in front, and a look at the page. */
function hands(run) {
  const { shell } = run;
  shell.setDefaultTimeout(8000);
  const place = shell.locator('.ok-place');
  const modal = shell.locator('[role="dialog"]').last();
  const settled = () =>
    shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, { timeout: 15000 });
  const press = (words, within = place) => within.getByRole('button', { name: words }).first().click();
  const field = (label, within = modal) => within.getByLabel(label).first();
  const says = (words) => shell.getByText(words).first().waitFor({ timeout: 8000 });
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
    const more = await place.evaluate((el) => {
      const all = [el, ...el.querySelectorAll('*')].find(
        (e) => e.scrollHeight > e.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(e).overflowY),
      );
      const box = all || (el.closest('main') ?? el.parentElement);
      const left = box.scrollHeight > box.clientHeight + 200;
      box.scrollTop = box.scrollHeight;
      return left;
    });
    if (more) await run.shot(`${name}-end`);
    await place.evaluate((el) => {
      const box = [el, ...el.querySelectorAll('*')].find((e) => e.scrollTop > 0) || el.closest('main') || el.parentElement;
      if (box) box.scrollTop = 0;
    });
  };
  const tab = async (words, name) => {
    await place.getByRole('tab', { name: words, exact: true }).first().click();
    await shell.waitForTimeout(80);
    await look(name);
  };
  const agree = (words) => press(words, modal);
  const asked = (route) => {
    const all = run.asked();
    assert.ok(all.includes(route), `${route} was not asked: ${all.filter((r) => !r.startsWith('GET')).join(', ')}`);
  };
  const quiet = () => {
    const changed = run.asked().filter((r) => !r.startsWith('GET'));
    assert.deepEqual(changed, [], 'nothing is changed before the person agrees');
  };
  return { shell, place, modal, press, field, says, look, tab, agree, asked, quiet, settled };
}

test('Paid Ads, the measuring side: budget, results, rules, comments', timeout, async () => {
  const run = await signedIn({ name: 'ads-b' });
  try {
    const { place, modal, press, field, says, look, tab, agree, asked, quiet } = hands(run);
    await run.open('g-ads', 'ads');

    // the budget: the figures of the period, a card per campaign with its bars, the chart, what happened, the allowance
    await tab('Budget and rules', 'budget');
    await place.getByText('Spring brunch').first().waitFor();
    await place.getByText('Spent of the cap').first().waitFor();
    await place.getByText('What happened').first().waitFor();
    await place.getByText('Cap changed', { exact: false }).first().waitFor(); // (the event timeline is drawn)
    await place.getByText('Ad allowance today').waitFor();
    await place
      .getByText(/left today/)
      .first()
      .waitFor();
    assert.ok((await place.getByText('Not live yet').count()) >= 1, 'a draft never says it spent nothing');
    await place.getByRole('tab', { name: '30 days' }).click();
    await look('budget-30');
    // the cap of a running campaign is changed only after a question
    run.asked();
    await press('Cap of Spring brunch');
    await field('Never spend more than').fill('400');
    await field('Tell me at this share of the cap').fill('90');
    await run.shot('budget-cap');
    await modal.locator('button[type="submit"]').click();
    await modal.getByText(/never spends more than/).waitFor();
    quiet();
    await agree('Change it');
    await says('Saved.');
    asked('PATCH /marketing/ads/campaigns/201');
    // a pause asks, and stops the spending at once
    await press('Pause Spring brunch');
    await modal.getByText('It stops spending at once.').waitFor();
    quiet();
    await agree('Pause it');
    await says('Paused. It has stopped spending.');
    asked('POST /marketing/ads/campaigns/201/pause');
    await place.getByRole('button', { name: 'Resume Spring brunch' }).waitFor();

    // a rule: its sentence as it is typed, kept switched off, changed, switched on after it was read
    run.asked();
    await press('New rule');
    await field('Name').fill('Stop at thirty');
    await field('Number to watch').selectOption('cpa');
    await field(/^Amount/).fill('30');
    await modal.getByText(/When a result costs more than 30.00 EUR over the last 7 days, the campaign is paused\./).waitFor();
    await run.shot('rule-sentence');
    asked('POST /marketing/ads/rules/preview');
    await modal.locator('button[type="submit"]').click();
    await says('The rule is kept, switched off. Read it, then switch it on.');
    asked('POST /marketing/ads/rules');
    await place.getByText('Waiting for your OK').first().waitFor();
    await press('Change Stop at thirty');
    await field(/^Amount/).fill('35');
    await modal.locator('button[type="submit"]').click();
    await says('Saved. It stays off until you read its new sentence and switch it on.');
    asked('PATCH /marketing/ads/rules/901');
    await press('Switch on Stop what costs too much');
    await modal.getByText(/It acts on its own/).waitFor();
    quiet();
    await agree('Switch it on');
    await says('The rule is on.');
    asked('POST /marketing/ads/rules/601/enable');
    await place.getByText('Has not triggered yet.').first().waitFor();
    await press('Check now Stop what costs too much');
    await modal
      .getByText(/Would do nothing/)
      .first()
      .waitFor();
    await modal.getByText(/no result yet/).waitFor(); // (a draft is never said to cost nothing)
    await run.shot('rule-check');
    await agree('Close');
    await look('rules');

    // the results: the month in a sentence, the four figures with their change, the goals and their pace, the best ad
    await tab('Results', 'results');
    await place.getByText(/came in and the ads cost/).waitFor();
    await place.getByText('Changes are against').waitFor();
    await place.getByText('On track').first().waitFor();
    await place.getByText('At this pace the month ends at', { exact: false }).first().waitFor();
    await place.getByText('Your best ad').waitFor();
    await place.getByText('Running in 1 ad').waitFor();
    await place.getByRole('button', { name: 'Make more like this' }).waitFor();
    await place.getByLabel('Period').selectOption('7');
    await place.getByText('Your best ad').waitFor();
    assert.ok(
      run.asked().some((r) => r === 'GET /marketing/ads/creatives/insights'),
      'the period is read again',
    );
    await press('Goals');
    await field('Return').fill('4');
    await run.shot('results-goals');
    await modal.locator('button[type="submit"]').click();
    await says('Goals saved.');
    asked('PUT /marketing/ads/business/goals');

    // the ads of others: which library, how long one ran, its facts, a note with tags, one's own version
    await tab('Competitors', 'competitors');
    await place.getByText(/Had run for \d+ days when you saved it/).waitFor(); // (a kept ad was last seen when it was saved)
    await place.getByText('A question first.').waitFor();
    await press('Note and tags of the ad from Pier Kitchen');
    await field('Tags').fill('question first, booking');
    await modal.locator('button[type="submit"]').click();
    await says('Saved.');
    asked('PATCH /marketing/ads/competitors/saved/721');
    await place.getByText('question first', { exact: true }).waitFor();
    await place.getByLabel('Words in the ad').fill('bread');
    await press('Search');
    await place.getByText('Warm bread from seven in the morning.').waitFor();
    await place
      .getByText(/Running for \d+ days/)
      .first()
      .waitFor();
    await place
      .getByText(/Seen by 12,400 people/)
      .first()
      .waitFor();
    await look('competitors-found');
    await place.getByRole('button', { name: 'Make my own version' }).first().click();
    // (the generator of Creatives opens with the brief written in; nothing is spent until it is asked and agreed)
    await place.getByRole('tab', { name: 'Creatives', exact: true, selected: true }).waitFor();
    const brief = modal.locator('textarea').first();
    await brief.waitFor();
    assert.ok((await brief.inputValue()).length > 20, 'the brief of the competitor ad is in the generator');
    await modal.getByRole('button', { name: 'Cancel' }).click();
    await place.getByRole('tab', { name: 'Competitors', exact: true }).first().click();

    // the comments: a row with its problem and the way to fix it, the guard, the look-again
    await tab('Comments', 'comments');
    await place.getByText('Comment guard', { exact: true }).first().waitFor();
    await place.getByText('2 waiting for an answer').waitFor();
    await place.getByText(/Connect this Page under Social/).waitFor();
    await place.getByRole('button', { name: 'Open in the inbox' }).first().waitFor();
    await place
      .getByText(/cannot be read/)
      .first()
      .waitFor();
    run.asked();
    await press('Check now');
    await says(/Checked\./);
    asked('POST /marketing/ads/comments/refresh');
    run.clean();
  } finally {
    await run.done();
  }
});

test('Paid Ads, the measuring side: pixel & tracking and the guides', timeout, async () => {
  const run = await signedIn({ name: 'ads-b-tracking' });
  try {
    const { place, press, look } = hands(run);
    await run.open('g-ads', 'ads-tracking');
    await look('tracking');
    // the workspace's figures, the tags one by one, the event log across the pixels with its filters
    await place.getByText('Events, 14 days').waitFor();
    await place.getByText('Tracked revenue').waitFor();
    await place.getByText('Tag by tag').waitFor();
    await place
      .getByText(/83% sent from the server/)
      .first()
      .waitFor();
    await place.getByText('Event log').waitFor();
    await place.getByText('Harbor website', { exact: true }).first().waitFor();
    await place.getByLabel('Which events').selectOption('failed');
    await place.getByText('The network said the time of the event is too old.').first().waitFor();
    await place.getByLabel('Which pixel').selectOption('801');
    await place.getByText('Purchase').first().waitFor();
    await look('tracking-filtered');
    // one pixel: its worth as money, never a bare number
    await press('See the refused events');
    await place.getByText('Worth').waitFor();
    await place
      .getByText(/€294\.00|294\.00/)
      .first()
      .waitFor();
    await look('tracking-pixel');
    await press('Pixels');
    // the guides, each with its mark and how many are connected
    await run.open('g-ads', 'ads-guides');
    await place.getByText('Connected (1)').waitFor();
    await look('guides');
    run.clean();
  } finally {
    await run.done();
  }
});
