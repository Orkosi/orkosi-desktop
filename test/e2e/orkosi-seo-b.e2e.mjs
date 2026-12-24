/**
 * orkosi-seo-b.e2e.mjs — the research tabs of Organic SEO done by hand in the real app: Keywords (the cells that say
 * what is known, the three ways of finding keywords with a pick, the paid presses that state their price and ask,
 * a position check running and ended, one keyword's detail).
 *
 *   node --test --test-concurrency=1 test/e2e/orkosi-seo-b.e2e.mjs      SHOTS=<dir> keeps the pictures, SCHEME=dark the dark look
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
    // (what is under the fold is looked at too)
    const more = await place.evaluate((el) => {
      const box = el.closest('main') ?? el.parentElement;
      const left = box.scrollHeight > box.clientHeight + 200;
      box.scrollTop = box.scrollHeight;
      return left;
    });
    if (more) await run.shot(`${name}-end`);
  };
  const tab = async (words, name) => {
    await place.getByRole('tab', { name: words, exact: true }).first().click();
    await shell.waitForTimeout(80);
    await look(name);
  };
  // a tab that holds more than one part: the tab, then the view in the row under it
  const at = async (group, words, name) => {
    await place.getByRole('tab', { name: group, exact: true }).first().click();
    await place.locator('.se-views').getByRole('tab', { name: words, exact: true }).click();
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
  return { shell, place, modal, press, field, says, look, tab, at, agree, asked, quiet, settled };
}

test('Organic SEO, Keywords: what is known of each, three ways to find more, paid presses that state their price', timeout, async () => {
  const run = await signedIn({ name: 'seo-b' });
  try {
    const { shell, place, modal, press, field, says, look, tab, agree, asked, quiet } = hands(run);
    const state = run.standIn.api.state;
    await run.open('g-seo', 'seo');
    await tab('Keywords', 'kw-table');

    // the cells say what is known: a position with its move, "not in the top 100", "not checked yet", a figure or none read
    const text = await place.innerText();
    assert.match(text, /9 credits for the 3 followed now/, 'the sentence under the title states the price for the count followed');
    assert.match(text, /Not in the top 100/);
    assert.match(text, /Not checked yet/);
    assert.match(text, /Not read yet/);
    assert.equal(await place.locator('.se-delta.is-up').count(), 1, 'brunch by the harbor moved up 3');
    await shell.waitForTimeout(100);
    run.asked();

    // "Update search data" states its price, asks with it, and "no" asks the server nothing
    await press(/^Update search data/);
    await modal.getByText('Update the search data?').waitFor();
    await modal.getByText('You have 900 credits.').waitFor();
    await run.shot('kw-ask-metrics');
    await agree('Cancel');
    quiet();
    await press(/^Update search data/);
    await modal.locator('button[type="submit"]').click();
    await says('Search data read for 3 keywords.');
    asked('POST /marketing/seo/sites/7/keywords/metrics');

    // research from a word: the button carries its price, the rows are picked, the ones followed already are not
    await press('Research');
    await field('A word to start from').fill('brunch');
    await run.shot('kw-research-ask');
    run.asked();
    await agree(/^Research/);
    await modal.getByText('brunch menu').waitFor();
    assert.equal(await modal.locator('[data-status="estimate"]').count(), 1, 'a figure the assistant guessed is marked');
    assert.equal(await modal.getByText('Followed already').count(), 1, 'brunch by the harbor is followed already');
    await run.shot('kw-research-pick');
    await agree(/^Follow 2 keywords/);
    await says('2 keywords followed.');
    const sent = run.asked();
    for (const route of ['POST /marketing/seo/sites/7/keywords/research', 'POST /marketing/seo/sites/7/keywords'])
      assert.ok(sent.includes(route), `${route} was not asked: ${sent.join(', ')}`);

    // ideas from a competitor's website
    await press('Find ideas');
    await modal.getByRole('tab', { name: 'From a website' }).click();
    await field('A website, for example a competitor').fill('https://www.pier-kitchen.test/menu');
    await agree(/^Find ideas/);
    await modal.getByText('pier-kitchen.test for two').waitFor();
    await modal.getByLabel('Pick pier-kitchen.test for two').check();
    await run.shot('kw-ideas-pick');
    await agree(/^Follow 1 keyword/);
    await says('1 keyword followed.');
    asked('POST /marketing/seo/sites/7/keywords/ideas');

    // from the website's own pages: nothing starts when the window opens; the recommended ones are picked in advance
    await press('Find from the website');
    await modal.locator('[data-state="idle"]').waitFor();
    quiet();
    await agree(/^Find keywords/);
    await modal.getByText('cafe with a view').waitFor();
    assert.ok(await modal.getByLabel('Pick cafe with a view').isChecked(), 'the recommended one is picked');
    assert.ok(!(await modal.getByLabel('Pick harbor coffee roastery').isChecked()));
    await run.shot('kw-discover-pick');
    await agree(/^Follow 1 keyword/);
    await says('1 keyword followed.');
    asked('POST /marketing/seo/sites/7/keywords/discover');
    await look('kw-table-after');

    // a position check under way, then ended: the words come from the server's run
    state.saRun = {
      id: 'r1',
      status: 'running',
      active: true,
      total: 7,
      done: 3,
      charged_cents: 300,
      since: new Date(Date.now() - 120000).toISOString(),
      finished_at: null,
      message: null,
      result: null,
    };
    await tab('Overview', 'kw-away');
    await tab('Keywords', 'kw-running');
    await place.locator('[data-state="running"]').waitFor();
    assert.match(await place.innerText(), /Checking positions: 3 of 7 keywords/);
    assert.ok(await place.getByRole('button', { name: 'Checking positions' }).isDisabled());
    state.saRun = {
      ...state.saRun,
      status: 'done',
      active: false,
      done: 7,
      charged_cents: 600,
      finished_at: new Date().toISOString(),
      result: { updated: 6, failed: 1, capped: false },
    };
    await place.locator('[data-state="done"]').waitFor({ timeout: 8000 });
    assert.match(await place.innerText(), /6 of 7 keywords checked, 1 could not be checked and was not charged, 6 credits used/);
    await run.shot('kw-done');

    // one keyword opened: its position over time, the searches of the last year, who is in the results
    await place.getByText('brunch by the harbor', { exact: true }).first().click();
    await place.getByText('Who is in the results').waitFor();
    await look('kw-detail');
    assert.match(await place.innerText(), /Up 12% over the last three months/);
    await place.getByText('Who is in the results').scrollIntoViewIfNeeded();
    await run.shot('kw-detail-panels');
    run.clean();
  } finally {
    await run.done();
  }
});

test(
  'Organic SEO, the other research tabs: reports bought with a stated price, a comparison, the assistants asked, meta tags, site files',
  timeout,
  async () => {
    // (the files the Backlinks tab keeps go to a folder of this test's own)
    const kept = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-seo-b-'));
    process.env.ORKOSI_DESKTOP_SAVE_DIR = kept;
    const run = await signedIn({ name: 'seo-b-tabs' }).finally(() => delete process.env.ORKOSI_DESKTOP_SAVE_DIR);
    try {
      const { shell, place, modal, press, says, look, tab, at, agree, asked, quiet } = hands(run);
      const state = run.standIn.api.state;
      await run.open('g-seo', 'seo');

      // Backlinks: nothing is read until "Read it", which states its price; the kept report says when it was read
      // (Authority holds Backlinks and Competitors, and opens on Backlinks)
      await tab('Authority', 'links-unread');
      await place.locator('.se-tabs[data-tab="authority"][data-view="backlinks"]').waitFor();
      assert.equal(await place.locator('[data-state="empty"]').count(), 3, 'the summary, the history and the first list are not read yet');
      run.asked();
      await press(/^Read it · 4 credits/);
      await modal.getByText('You have 900 credits.').waitFor();
      await run.shot('links-ask');
      await agree('Cancel');
      quiet();
      await press(/^Read it · 4 credits/);
      await agree(/^Read it/);
      await says('Websites linking');
      await look('links-summary');
      assert.match(await place.innerText(), /Read (just now|a moment ago|\d+ seconds? ago)/);
      assert.equal(await place.getByRole('button', { name: /^Read again · 4 credits/ }).count(), 1);
      assert.equal(await place.locator('[data-state="empty"]').count(), 2, 'the history and the list below are still not read');

      // the disavow file: asked with its price, then kept where the person says; the history bought and drawn as two lines
      run.asked();
      await press(/^Disavow file · 4 credits/);
      await modal.getByText(/up to 1,000 rows/).waitFor();
      await agree('Cancel');
      quiet();
      await press(/^Disavow file · 4 credits/);
      await agree('Keep the file');
      await says('Saved on this computer.');
      const saved = fs.readdirSync(kept);
      assert.equal(saved.filter((f) => f.startsWith('disavow-') && f.endsWith('.txt')).length, 1, saved.join(', '));
      assert.match(fs.readFileSync(path.join(kept, saved[0]), 'utf8'), /^domain:site-\d+\.test$/m);
      await place
        .getByRole('button', { name: /^Read it · 4 credits/ })
        .first()
        .click();
      await agree(/^Read it/);
      await says(/new and \d+ lost links in the last 6 months/);
      await place.getByRole('tab', { name: '12 months', exact: true }).click();
      await says(/lost links in the last 12 months/);
      await look('links-history');

      // the websites that link here: bought once, sorted and paged by the server; the links filtered by their state
      await place
        .getByRole('button', { name: /^Read it · 4 credits/ })
        .first()
        .click();
      await agree(/^Read it/);
      await says('1 to 25 of 30');
      assert.match(await place.innerText(), /morning\.test/);
      run.asked();
      await place.getByLabel('Sort').last().selectOption('spam');
      await shell.waitForTimeout(300);
      await press('Next');
      await says('26 to 30 of 30');
      const lists = run.asked().filter((r) => r.endsWith('/referring-domains'));
      assert.equal(lists.length, 2, 'sorted, then the next page, each one read of what is kept');
      await look('links-domains');
      await place.getByRole('tab', { name: 'Links', exact: true }).click();
      await place.getByRole('tab', { name: 'Lost', exact: true }).waitFor();
      assert.equal(await place.getByLabel('Sort').count(), 1, 'the sort of a list not read yet is still offered');
      await place.getByRole('tab', { name: 'Lost', exact: true }).click();
      assert.equal(await place.getByLabel('Sort').count(), 0, 'lost links have no sort order');

      // Competitors: the gate, the country, the kept competitors with a suggestion, the overview bought with its price
      await at('Authority', 'Competitors', 'rivals');
      const rivals = await place.innerText();
      assert.match(rivals, /Search results in/);
      assert.match(rivals, /dock-bakery\.test/, 'a suggested competitor is offered');
      assert.match(rivals, /From your setup|Ranks for your keywords|From your competitor report|Suggested/);
      assert.match(rivals, /Pick a competitor above first/);
      assert.equal(await place.getByLabel('Country of the search results').inputValue(), 'pt');
      run.asked();
      await press(/^Read it · 4 credits/);
      await agree(/^Read it/);
      await says('Where your keywords rank');
      const overview = await place.innerText();
      assert.match(overview, /Visits a month\s+420/);
      assert.match(overview, /7 of 23 keywords are on the first page, which is 30%/);
      assert.match(overview, /The largest group sits in positions 21 to 100/);
      await look('rivals-overview');

      // one press puts a competitor in the comparison; Compare states two look-ups for each, asks, then the gap with picks
      await place.getByRole('button', { name: 'Compare', exact: true }).first().click();
      await says('In the comparison');
      await press(/^Compare · 8 credits/);
      await modal.getByText(/Two look-ups for each competitor/).waitFor();
      await run.shot('rivals-ask');
      await agree(/^Compare/);
      await says('pier brunch');
      asked('POST /marketing/seo/explorer/gap');
      assert.match(await place.innerText(), /48 keywords you are not found for, 14 you both are/);
      await place.getByLabel('Pick pier brunch').check();
      await says('1 keyword picked.');
      await press('Follow the picked keywords');
      await place.locator('[data-status="followed"]').first().waitFor();
      await look('rivals-gap');

      // AI visibility: the score is a share; Ask now re-reads the price, states the answers, and the run is followed only while it asks
      await tab('AI visibility', 'ai');
      const ai = await place.innerText();
      assert.match(ai, /Visibility score\s+34%/, 'the score is a percentage, as the website prints it');
      assert.ok((await place.locator('[data-mark]').count()) >= 2, 'each assistant has its mark');
      run.asked();
      await press(/^Ask now · (at most |up to )?12 credits/);
      await modal.getByText(/4 answers/).waitFor();
      await agree('Cancel');
      quiet();
      await press(/^Ask now/);
      await agree(/^Ask now/);
      await place.locator('[data-state="running"]').waitFor();
      assert.match(await place.innerText(), /Asking the assistants: 0 of 4 answers read/);
      assert.ok(await place.getByRole('button', { name: 'Asking now' }).isDisabled());
      const sent = run.asked();
      assert.ok(sent.includes('POST /marketing/seo/ai/sites/7/run'), sent.join(', '));
      await run.shot('ai-running');
      state.saAiRun = { ...state.saAiRun, done: 3 };
      await place.getByText(/3 of 4 answers read/).waitFor({ timeout: 8000 });
      state.saAiRun = null;
      await place.locator('[data-state="running"]').waitFor({ state: 'detached', timeout: 8000 });
      await shell.waitForTimeout(300);
      run.asked(); // (the reads while it ran, and the reads of the summary and questions once it ended)
      await shell.waitForTimeout(3500);
      const after = run.asked().filter((r) => r.endsWith('/run'));
      assert.deepEqual(after, [], 'the run is not read again once it ended');
      await look('ai-done');

      // the answers of one question, with the assistant's mark
      await place.getByText('Where can I have brunch by the water?', { exact: true }).first().click();
      await modal.getByText('What each assistant answered.').waitFor();
      await run.shot('ai-answers');
      await agree('Close');

      // the assistants asked are named; a question made from the keywords is added with one press and offered no more;
      // typed ones are whole, each once, none too short
      assert.match(ai, /Asked: ChatGPT, Perplexity\./);
      run.asked();
      await place.getByRole('button', { name: /^Which cafe has the best view of the harbor\?$/ }).click();
      await place.getByRole('cell', { name: 'Which cafe has the best view of the harbor?' }).waitFor();
      assert.ok(run.asked().includes('POST /marketing/seo/ai/sites/7/prompts'), 'the press adds the question');
      assert.equal(
        await place.getByRole('button', { name: /^Which cafe has the best view/ }).count(),
        0,
        'a question watched is not offered again',
      );
      await place.getByLabel(/Add questions your customers/).fill('Where to eat cake in Porto?\nshort\nwhere to eat cake in Porto?');
      await place.getByRole('button', { name: 'Add question' }).click();
      await place.getByRole('cell', { name: 'Where to eat cake in Porto?' }).waitFor();
      assert.equal(await place.getByText(/eat cake in Porto/).count(), 1, 'the line typed twice is added once');
      await look('ai-questions');

      // Meta tags: "Write for me" states its price on the button and in the dialog's own button; nothing is sent until it is pressed
      await at('Site health', 'Meta tags', 'meta');
      run.asked();
      await press(/^Write for me · about 2 credits|^Write for me · 2 credits/);
      await modal.getByRole('button', { name: /^Write them · (about )?2 credits/ }).waitFor();
      await run.shot('meta-write');
      quiet();
      await agree('Close');

      // Sitemap and site files: one read, the sitemap, the score, who may read it
      await at('Site health', 'Sitemap and site files', 'files');
      const files = await place.innerText();
      assert.match(files, /sitemap\.xml/);
      assert.match(files, /70 \/ 100\s+Partly ready/, 'the score comes with its verdict');
      assert.match(files, /PerplexityBot \(Perplexity\)[^]*Today: Kept out\./);
      assert.equal(await place.locator('[data-status="blocked"]').count(), 1);
      run.asked();
      await press('Check again');
      await place.getByText('Partly ready').waitFor();
      assert.ok(run.asked().includes('GET /marketing/seo/sites/7/site-files'), 'Check again reads the website again');
      // the switches start from robots.txt; one turned off goes into the files written, there to copy
      const gpt = place.getByRole('switch', { name: /^GPTBot/ });
      assert.equal(await gpt.isChecked(), true);
      assert.equal(await place.getByRole('switch', { name: /^PerplexityBot/ }).isChecked(), false);
      await place.getByText('GPTBot (OpenAI)', { exact: true }).click();
      assert.equal(await gpt.isChecked(), false);
      await place.getByLabel('What the business does').fill('Brunch by the harbor, every day.');
      run.asked();
      await press('Write the three files');
      const robots = await place.getByLabel('The written robots.txt').innerText();
      assert.ok(run.asked().includes('POST /marketing/seo/sites/7/site-files/build'));
      assert.match(robots, /User-agent: GPTBot\nDisallow: \//, 'the reader switched off is kept out');
      assert.match(robots, /User-agent: PerplexityBot\nDisallow: \//, 'the one robots.txt keeps out stays out');
      assert.doesNotMatch(robots, /User-agent: ClaudeBot/);
      await look('files-written');
      await place.getByRole('tab', { name: 'llms.txt' }).click();
      assert.match(await place.getByLabel('The written llms.txt').innerText(), /Brunch by the harbor, every day\./);
      run.clean();
    } finally {
      await run.done();
      fs.rmSync(kept, { recursive: true, force: true });
    }
  },
);

test(
  'Organic SEO, Opportunities and Search Console: what is within reach, who loses people, the connection card, the history',
  timeout,
  async () => {
    const run = await signedIn({ name: 'seo-b-console' });
    try {
      const { shell, place, modal, press, says, look, at, agree, quiet } = hands(run);
      const state = run.standIn.api.state;
      await run.open('g-seo', 'seo');

      // Opportunities: a quick win with its advice and figures, followed with one press; the loss of a page with its badge; the shares
      await at('Keywords', 'Opportunities', 'opps');
      const opps = await place.innerText();
      assert.match(opps, /harbor brunch menu/);
      assert.match(opps, /Position 11\.4 · 640 searches a month · 1\.4% pressed \(2\.1% is usual\)/);
      assert.match(opps, /\+38\s+clicks in the top 3/);
      assert.equal(await place.locator('[data-status="followed"]').count(), 1, 'brunch by the harbor is followed already');
      assert.match(opps, /90 clicks before, 51 now · position 6\.1 to 8\.2/);
      assert.match(opps, /-43%/);
      assert.equal(await place.locator('[data-status="medium"]').count(), 1);
      assert.match(opps, /own share is 21%/);
      assert.match(opps, /Keywords in the top 10/);
      run.asked();
      await press('Follow harbor brunch menu');
      await says('"harbor brunch menu" is now followed.');
      assert.equal(await place.locator('[data-status="followed"]').count(), 2);
      await place.getByRole('tab', { name: 'Searches', exact: true }).click();
      await says('harbor cafe menu');
      const sent = run.asked();
      assert.ok(sent.includes('POST /marketing/seo/sites/7/keywords'), sent.join(', '));
      assert.ok(
        sent.some((r) => r.endsWith('/content-decay')),
        `the searches losing people are asked: ${sent.join(', ')}`,
      );
      await run.shot('opps-searches');

      // Search Console, not connected: the card says what to do, the button opens Google, the history is not asked
      await at('Keywords', 'Search Console', 'sc-off');
      await place.locator('.se-tabs[data-tab="keywords"][data-view="console"]').waitFor();
      assert.equal(await place.locator('.se-views [aria-selected="true"]').innerText(), 'Search Console');
      assert.equal(await place.locator('[data-state="disconnected"]').count(), 1);
      assert.match(await place.innerText(), /Sign in with the Google account that owns this property/);
      assert.deepEqual(
        run.asked().filter((r) => /performance/.test(r)),
        [],
        'nothing about the history is asked while it is not connected',
      );

      // connected (the person agreed at Google and came back): the card with the property, the account and the last read; the history
      Object.assign(state.saSites[0], {
        gsc_connected: true,
        gsc_property: 'sc-domain:harborcafe.test',
        gsc: { connected: true, mode: 'oauth', property: 'sc-domain:harborcafe.test', email: 'ana@harborcafe.test', last_sync_at: null },
      });
      await press('Look again');
      await place.locator('[data-state="connected"]').waitFor();
      await look('sc-on');
      const on = await place.innerText();
      assert.match(on, /sc-domain:harborcafe\.test · ana@harborcafe\.test · not read yet/);
      assert.match(on, /Up 12% on the 28 days before/);
      assert.match(on, /Down 1\.4 places on the 28 days before/);
      assert.match(on, /Times shown by day/);
      assert.match(on, /1 to 25 of 30/);
      assert.match(on, /Ten breakfasts by the water/);
      run.asked();

      // the next page of the rows, then the searches sorted by their loss
      await press('Next');
      await says('26 to 30 of 30');
      await place.getByRole('tab', { name: 'Searches', exact: true }).click();
      await place.getByLabel('Sort').selectOption('change');
      await shell.waitForTimeout(300);
      const rows = run.asked().filter((r) => r.endsWith('/performance/rows'));
      assert.equal(rows.length, 3, `the rows are asked for the next page, for the searches and sorted: ${rows.length}`);
      await run.shot('sc-rows');

      // Sync now reads Google, says what it read, and lists the top searches: each followed with one press
      await press('Sync now');
      await says('Read from Search Console · 2 keywords updated · 3 checked, 1 skipped · nothing charged.');
      await says('cafe with a terrace');
      assert.equal(await place.locator('[data-status="followed"]').count(), 1, 'brunch by the harbor is followed already');
      await look('sc-synced');
      await press('Follow cafe with a terrace');
      await says('"cafe with a terrace" is now followed.');
      assert.equal(await place.locator('[data-status="followed"]').count(), 2);
      assert.match(await place.innerText(), /last read (just now|a moment ago|\d+ seconds? ago)/);

      // Disconnect asks first; "no" changes nothing
      run.asked();
      await press('Disconnect');
      await modal.getByText(/The keywords you follow are kept/).waitFor();
      await agree('Cancel');
      quiet();
      await press('Disconnect');
      await agree('Disconnect');
      await place.locator('[data-state="disconnected"]').waitFor();
      await look('sc-disconnected');
      run.clean();
    } finally {
      await run.done();
    }
  },
);
