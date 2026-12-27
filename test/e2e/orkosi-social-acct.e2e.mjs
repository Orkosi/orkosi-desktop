/**
 * orkosi-social-acct.e2e.mjs — the Accounts tab of Social, the page of one post and the autopilot strip, done by a
 * person in the real app against the stand-in: every state read, the marks and figures on the page, the actions
 * the post's state allows and no other, the account connected through the browser and noticed by the app itself,
 * the autopilot switched on and run.
 *
 *   node --test --test-concurrency=1 test/e2e/orkosi-social-acct.e2e.mjs      SHOTS=<dir> keeps the pictures, SCHEME=dark the dark look
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

test('Social: the accounts, one post and the autopilot', { timeout: 240000 }, async () => {
  const run = await signedIn({ name: 'social-acct' });
  const { shell } = run;
  shell.setDefaultTimeout(10000);
  const place = shell.locator('.ok-place');
  const modal = shell.locator('[role="dialog"]').last();
  const settled = () =>
    shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, { timeout: 15000 });
  const press = (words, within = place) => within.getByRole('button', { name: words, exact: true }).first().click();
  const says = (words) => shell.getByText(words).first().waitFor({ timeout: 10000 });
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
      all.includes(route),
      `${route} was not asked: ${all.filter((r) => !r.startsWith('GET')).join(', ') || all.slice(-8).join(', ')}`,
    );
    return all;
  };
  try {
    await run.open('g-comms', 'social');

    // ── the autopilot strip above Posts: off, with the price; switched on in its dialog; run now ──────────────────
    await place.getByRole('tab', { name: /^Posts/ }).click();
    const strip = place.getByRole('region', { name: 'Social autopilot' });
    await strip.getByText('Social autopilot is off').waitFor();
    await strip.getByText(/Each post costs \$0\.02 to write and \$0\.01/).waitFor();
    await look('autopilot-off');
    run.asked();
    await press('Autopilot settings', strip);
    await modal.getByRole('switch').click({ force: true });
    await modal.getByRole('radio', { name: /Drafts wait for my approval/ }).check();
    await modal.getByRole('button', { name: 'Turn on autopilot' }).click();
    await strip.getByText('Social autopilot is on').waitFor();
    asked('PUT /marketing/social/autopilot');
    await strip.locator('[data-fact="month"]').getByText('4 of 30').waitFor();
    await strip
      .locator('[data-fact="next"]')
      .getByText(/waits for your approval/)
      .waitFor();
    await look('autopilot-on');
    await press('Run now', strip);
    await modal.getByText(/Each post costs/).waitFor(); // the price is said before anything is written
    assert.deepEqual(
      run.asked().filter((r) => !r.startsWith('GET')),
      [],
      'nothing is written before the person agrees',
    );
    await modal.getByRole('button', { name: 'Write it' }).click();
    await strip.getByText('A post was written and waits for your approval').waitFor();
    asked('POST /marketing/social/autopilot/run-now');
    await strip.locator('[data-fact="today"]').getByText('1 of 1').waitFor();
    await look('autopilot-ran');

    // ── the page of a published post: the result per network with its numbers, the follow-up retried ───────────
    await place
      .getByRole('list', { name: 'Posts' })
      .getByRole('button', { name: /The terrace is open again/ })
      .first()
      .click();
    await place.getByRole('heading', { name: 'The terrace is open again' }).waitFor();
    await settled();
    const targets = place.getByRole('region', { name: 'Where it went', exact: true });
    await targets.locator('[data-mark="instagram"]').first().waitFor();
    await targets.getByText('@harborcafe').waitFor();
    await targets.getByText('1,840').waitFor(); // seen
    await targets.getByText('6.5%').waitFor(); // engagement
    await targets.getByText('Instagram refused the comment: too many links.').waitFor();
    assert.equal(await place.getByRole('button', { name: 'Publish now' }).count(), 0, 'a published post is not published again');
    assert.equal(await place.getByRole('button', { name: 'Make a review link' }).count(), 0, 'no review link on a published post');
    await place
      .getByRole('region', { name: 'Plugs', exact: true })
      .getByText(/When a post reaches 50 likes within 24 hours/)
      .waitFor();
    // (the runs of this post: its own plug's and the account-wide plugs' of api/social-auto.mjs)
    await place.getByRole('region', { name: 'Plugs', exact: true }).getByText('Commented').first().waitFor();
    asked('GET /marketing/social/post-tags');
    await look('post-published');
    await press('Try the failed ones again', targets);
    await says('Sent again.');
    asked('POST /marketing/social/posts/2/targets/20/followups/retry');
    await targets.getByText(/Goes out at/).waitFor();
    await press('Read again', targets);
    await says('Read again from the networks.');
    asked('POST /marketing/social/posts/2/metrics/sync');
    await targets.getByText('1,852').waitFor();
    // a tag ticked on the post goes to PUT /posts/:id/tags, never to the post itself
    const beans = place.getByLabel('Tags').getByRole('checkbox', { name: 'Beans' });
    await beans.click();
    await shell.waitForFunction(() => document.querySelector('[aria-label="Tags"] input:checked'), null, { timeout: 5000 });
    asked('PUT /marketing/social/posts/2/tags');
    await look('post-published-after');

    // ── a scheduled post offers its own actions: publish, edit, move, cancel, a review link ──────────────────────
    await press('Social');
    await place.getByRole('tab', { name: /^Posts/ }).click();
    await place
      .getByRole('list', { name: 'Posts' })
      .getByRole('button', { name: /New beans this week/ })
      .first()
      .click();
    await place.getByRole('heading', { name: /New beans this week/ }).waitFor();
    await settled();
    for (const words of ['Publish now', 'Edit', 'Move', 'Cancel it', 'Make a review link', 'More'])
      await place.getByRole('button', { name: words, exact: true }).waitFor();
    // (what is done seldom sits under More; the head keeps one filled button, the next real action)
    await press('More');
    for (const words of ['Duplicate', 'Delete']) await place.getByRole('menuitem', { name: words }).waitFor();
    await shell.keyboard.press('Escape');
    await place.getByRole('menu').waitFor({ state: 'detached' });
    assert.equal(await place.locator('.ok-head .btn-primary').count(), 1, 'one filled button in the head of a post');
    await press('Make a review link');
    await modal.getByText(/review\/\d+\/k9s2/).waitFor();
    asked('POST /marketing/social/posts/1/approval-links');
    await modal.getByRole('button', { name: 'Close' }).click();
    await place.getByText(/Works until/).waitFor();
    await look('post-scheduled');

    // ── the Accounts tab: a block per network with its mark, the accounts with followers and state ─────────────
    await press('Social');
    await place.getByRole('tab', { name: /Accounts/ }).click();
    const facebook = place.getByRole('region', { name: 'Facebook Page', exact: true });
    await facebook.locator('[data-mark="facebook"]').waitFor();
    await facebook.getByText('@harborcafe').waitFor();
    await facebook.getByText('340 followers').waitFor();
    await facebook.getByText('Connected').waitFor();
    const x = place.getByRole('region', { name: 'X', exact: true });
    await x.getByText('Connect again').waitFor();
    await x.getByText('The login is no longer accepted.').waitFor();
    const threads = place.getByRole('region', { name: 'Threads', exact: true });
    await threads.getByText('Soon').waitFor();
    await threads.getByText('Meta is reviewing it.').waitFor();
    assert.equal(await threads.getByRole('button').count(), 0, 'a network that is soon has no Connect button');
    await place.getByText(/Threads is marked Soon\. It waits on its own approval of Orkosi/).waitFor();
    await look('accounts');

    // an account paused: asked first, then the server, then the row says so
    await facebook.getByRole('button', { name: 'Pause @harborcafe' }).click();
    await modal.getByRole('button', { name: 'Pause' }).click();
    await says('Nothing goes out here until you resume it.');
    asked('POST /marketing/social/accounts/16/pause');
    await facebook.getByText('Paused. Nothing is published to this account until you resume it.').waitFor();
    await facebook.getByRole('button', { name: 'Resume @harborcafe' }).click();
    asked('POST /marketing/social/accounts/16/resume');

    // ── connecting Instagram: the network's own page opens in the browser; the app notices the account by itself ─
    // Record the browser handoff without opening the test domain in the person's browser.
    await run.app.evaluate(({ shell: system }) => {
      globalThis.connectionLinks = [];
      system.openExternal = async (url) => void globalThis.connectionLinks.push(url);
    });
    await place.getByRole('region', { name: 'Instagram', exact: true }).getByRole('button', { name: 'Connect Instagram' }).click();
    await modal.getByText(/Orkosi never sees your password/).waitFor();
    await modal.getByRole('button', { name: /Continue in the browser/ }).click();
    asked('POST /white-label/links');
    await modal.getByText(/Finish in your browser/).waitFor();
    await look('connect-waiting');
    assert.deepEqual(await run.app.evaluate(() => globalThis.connectionLinks), ['https://connect.orkosi.test/c/abc']);
    // (the stand-in answers "still signing in" once, then "completed": the second look, three seconds later, finds it)
    await says('Instagram is connected.');
    const looks = run.asked().filter((r) => /^GET \/white-label\/links\/link-\d+$/.test(r));
    assert.ok(looks.length >= 2, 'looked more than once while under way');
    await place.getByRole('region', { name: 'Instagram', exact: true }).getByText('Harbor on Instagram').waitFor();
    await shell.waitForTimeout(3500);
    assert.deepEqual(
      run.asked().filter((r) => r.startsWith('GET /white-label')),
      [],
      'no more looks once the connection settled',
    );
    await look('accounts-connected');

    run.clean();
  } catch (err) {
    await run.shot('zz-failed');
    throw err;
  } finally {
    await run.done();
  }
});
