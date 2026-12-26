/**
 * orkosi-r2-inbox.e2e.mjs — the conversation screens at the website's level, done by hand in the real app: the
 * Inbox's channel bar (every channel with its mark, the connected ones with their unread count, a switched-off one
 * marked Soon, where a channel not connected yet is connected), the unread pill on the Conversations tab, a row
 * with its mark and count, a conversation's header in the website's words, a review with its stars; then Chats,
 * Leads and the Knowledge base with their figures and states.
 *
 *   node --test --test-concurrency=1 test/e2e/orkosi-r2-inbox.e2e.mjs    SHOTS=<dir> keeps the pictures; SCHEME=dark the dark look
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

const timeout = { timeout: 240000 };

function hands(run) {
  const { shell } = run;
  shell.setDefaultTimeout(8000);
  const place = shell.locator('.ok-place');
  const settled = () =>
    shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, { timeout: 15000 });
  const press = (words, within = place) => within.getByRole('button', { name: words, exact: true }).first().click();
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
  const asked = (route) => {
    const all = run.asked();
    assert.ok(
      all.some((r) => route.test(typeof r === 'string' ? r : JSON.stringify(r))),
      `${route} was asked: ${JSON.stringify(all.slice(-12))}`,
    );
  };
  return { shell, place, press, says, look, asked, settled };
}

test('the Inbox: the channel bar, the counts, a conversation in the website words, a review with its stars', timeout, async () => {
  const run = await signedIn({ name: 'r2-inbox' });
  const { place, press, says, look, asked } = hands(run);
  try {
    await run.open('g-comms', 'marketing-inbox');
    // the tab says how many conversations have something unread (GET /summary): Rosa's
    const tab = place.getByRole('tab', { name: /Conversations/ });
    await tab.locator('.ok-count').waitFor();
    assert.equal(await tab.locator('.ok-count').innerText(), '1');

    // the channel bar: every channel of the catalogue, the connected first, with the real mark and the unread count
    const bar = place.getByRole('region', { name: 'Where conversations come from' });
    await bar.waitFor();
    const chans = bar.getByRole('group', { name: 'Channels' }).getByRole('button');
    const names = await chans.allInnerTexts();
    assert.equal(names[0].trim(), 'All channels');
    assert.match(names[1], /^Instagram/, `Instagram first, it has the unread: ${names.join(' | ')}`);
    assert.ok(
      names.some((n) => /Slack/.test(n) && /Soon/.test(n)),
      `Slack wears Soon: ${names.join(' | ')}`,
    );
    assert.equal(await bar.locator('[data-mark="instagram"]').count(), 1, 'the Instagram mark');
    assert.equal(await bar.locator('[data-mark="googlebusinessprofile"]').count(), 1, 'the Google Business mark');
    assert.equal(
      await bar
        .getByRole('button', { name: /^Instagram/ })
        .locator('.r2i-pill')
        .innerText(),
      '1',
    );
    await says('2 of 4 channels connected.', bar);
    // who writes: the clients and the team, each with its unread
    await bar.getByRole('tab', { name: 'Clients' }).waitFor();
    await look('inbox-bar');

    // a channel not connected yet still filters (the list is read again), and the bar says where it is connected
    run.asked();
    await bar.getByRole('button', { name: /^Google Business/ }).click();
    await says('Nothing is connected on Google Business yet', bar);
    await bar.getByRole('button', { name: 'Connect Google Business' }).waitFor();
    asked(/^GET \/marketing\/inbox\/threads/);
    await look('inbox-not-connected');
    // a team channel the platform switched off: its own sentence, no connect button
    await bar.getByRole('tab', { name: 'Team' }).click();
    await bar.getByRole('button', { name: /^Slack/ }).click();
    await says('Slack is being finished.', bar);
    assert.equal(await bar.getByRole('button', { name: /^Connect/ }).count(), 0);
    await bar.getByRole('tab', { name: 'Everyone' }).click();
    await bar.getByRole('button', { name: 'All channels' }).click();

    // the row: the mark, the name in bold while unread, the count; the conversation's header in the website's words
    const row = place.getByRole('button', { name: /Rosa Lima/ }).first();
    await row.locator('[data-mark="instagram"]').waitFor({ state: 'attached' });
    assert.equal(await row.locator('strong').innerText(), 'Rosa Lima');
    assert.equal(await row.locator('.r2i-pill').innerText(), '1');
    await row.click();
    const talk = place.getByRole('region', { name: 'Conversation with Rosa Lima' });
    await talk.waitFor();
    await says('Private messages', talk);
    await talk.locator('h2 [data-mark="instagram"]').waitFor({ state: 'attached' });
    await look('inbox-conversation');

    // a review: its stars in the header and under what the person wrote
    await place
      .getByRole('button', { name: /Peter W\./ })
      .first()
      .click();
    const review = place.getByRole('region', { name: 'Conversation with Peter W.' });
    await review.waitFor();
    await says('Review', review.locator('header'));
    assert.ok((await review.getByRole('img', { name: '5 of 5 stars' }).count()) >= 1, 'the stars');
    await look('inbox-review');

    // a comment with nobody's name is "Post on Instagram"
    await place
      .getByRole('button', { name: /coffee\.walks/ })
      .first()
      .click();
    await says('Comments on a post', place.getByRole('region', { name: 'Conversation with coffee.walks' }));
    await press('Close', place.getByRole('region', { name: 'Conversation with coffee.walks' }));
    await says('Closed.', run.shell.locator('body'));

    // ── Chats: the row with its green dot, bold name and count, the small words; the header's badges ───────────
    await run.open('g-comms', 'user-chats');
    const marta = place.getByRole('button', { name: /Marta Reis/ }).first();
    await marta.getByRole('img', { name: 'On your site now' }).waitFor({ state: 'attached' });
    assert.equal(await marta.locator('strong').innerText(), 'Marta Reis');
    assert.equal(await marta.locator('.r2i-pill').innerText(), '1');
    const joel = place.getByRole('button', { name: /joel/ }).first();
    await says('AI', joel.locator('.r2i-meta'));
    await look('chats-list');
    await marta.click();
    const chat = place.getByRole('region', { name: 'Conversation with Marta Reis' });
    await chat.waitFor();
    await says(/^Started /, chat.locator('header'));
    await chat.locator('header').getByText('On your site now').waitFor();
    await chat.locator('header').getByText('Your team').waitFor();
    const side = place.getByRole('complementary', { name: 'Who is writing' });
    await says('First reply', side);
    await says('Not yet', side);
    await look('chats-conversation');

    // ── Leads: a badge only once something was done with it; a filter with nothing behind it offers all ────────
    await run.open('g-comms', 'leads');
    const joana = place.getByRole('row', { name: /Joana Pires/ });
    assert.equal(await joana.locator('.ok-badge').count(), 0, 'a new lead wears no badge');
    await look('leads');
    const readFilter = place.getByRole('tablist', { name: 'Read status of leads', exact: true });
    const allLeads = readFilter.getByRole('tab', { name: 'All', exact: true });
    assert.equal(await allLeads.getAttribute('aria-selected'), 'true');
    await place.getByRole('combobox', { name: 'Status', exact: true }).selectOption('archived');
    assert.equal(await allLeads.getAttribute('aria-selected'), 'true');
    await says('No leads match this filter');
    await press('Show all leads');
    await joana.waitFor();

    // ── Knowledge base: how many are published, what readers said, and that searches are not kept yet ──────────
    await run.open('g-comms', 'knowledge-base');
    await says('1 of 2 published');
    await says('9 found it helpful · 1 did not');
    await says(/Nobody has rated it yet/);
    await says(/does not keep what readers searched for yet/);
    await look('knowledge-base');

    // ── the comment guard: the website's tiles of the last 7 days ───────────────────────────────────────────────
    await run.open('g-comms', 'marketing-inbox');
    await place.getByRole('tab', { name: 'Comment guard' }).click();
    await says('Hidden under your ads');
    await says('Could not be hidden');
    await look('guard');
    run.clean();
  } catch (err) {
    await run.shot('zz-failed-inbox');
    throw err;
  } finally {
    await run.done();
  }
});
