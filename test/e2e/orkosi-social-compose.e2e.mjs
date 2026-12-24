/**
 * orkosi-social-compose.e2e.mjs — the Social composer done by a person in the real app: no account to post with,
 * then a post written for Facebook Page with its own words for that network, a preview, pictures from the library,
 * an address and this computer (alt text, order), a thread part and a first comment with their waits, a tag, a link
 * shortened, a network option, a plug, the next free posting time read live, the approval gate honoured, and the
 * post added to the queue with its plug saved after it.
 *
 *   node --test test/e2e/orkosi-social-compose.e2e.mjs        SHOTS=<dir> keeps the pictures, SCHEME=dark the dark look
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

const PNG = {
  name: 'cup.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
};

test('Social: the composer as a screen of the app', { timeout: 240000 }, async () => {
  const run = await signedIn({ name: 'social-compose' });
  const { shell } = run;
  shell.setDefaultTimeout(8000);
  const place = shell.locator('.ok-place');
  const modal = shell.locator('[role="dialog"]').last();
  const settled = () =>
    shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, { timeout: 15000 });
  const press = (words, within = place) => within.getByRole('button', { name: words, exact: true }).first().click();
  const tab = (words) => place.getByRole('tab', { name: words }).first().click();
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
      const box =
        [el, ...el.querySelectorAll('*')].find(
          (e) => e.scrollHeight > e.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(e).overflowY),
        ) ||
        el.closest('main') ||
        el.parentElement;
      const left = box.scrollHeight > box.clientHeight + 200;
      box.scrollTop = box.scrollHeight;
      return left;
    });
    if (more) await run.shot(`${name}-end`);
    await place.evaluate((el) => {
      for (const e of [el, ...el.querySelectorAll('*')]) e.scrollTop = 0;
      (el.closest('main') || el.parentElement).scrollTop = 0;
    });
  };
  const asked = (route) => {
    const all = run.asked();
    assert.ok(
      all.some((r) => route.test(r)),
      `${route} was asked: ${all.filter((r) => !r.startsWith('GET')).join(', ')}`,
    );
    return all;
  };
  try {
    await run.open('g-comms', 'social');

    // ── no account to post with: the networks that can be connected, and the way to Accounts ───────────────────
    await tab('Accounts');
    await place
      .getByRole('button', { name: /^Pause / })
      .first()
      .click();
    await press('Pause', modal); // (asked first: what stops and what stays)
    await says('Nothing goes out here until you resume it.');
    await tab('Compose');
    await place.getByText('Connect an account to start writing').waitFor();
    assert.ok((await place.locator('.sc-marks [data-mark-tile]').count()) >= 3, 'the networks that can be connected show their marks');
    await look('compose-no-account');
    await tab('Accounts');
    await place
      .getByRole('button', { name: /^Resume / })
      .first()
      .click();
    await says('Posts go out here again.');

    // ── the networks as chips with their marks, the live counter counting the way the network counts ────────────
    await tab('Compose');
    await settled();
    const facebook = place.getByRole('button', { name: 'Facebook Page', exact: true }).first();
    assert.equal(await facebook.getAttribute('aria-pressed'), 'true', 'the connected network is picked from the start');
    assert.equal(await place.locator('.sc-chip [data-mark="facebook"]').count(), 1, 'the chip carries the network mark');
    await place.getByText('Connect Instagram').waitFor();
    await look('compose-start');
    await place
      .getByRole('textbox', { name: 'Text', exact: true })
      .fill('Fresh beans at the harbor this weekend. https://harbor.cafe/beans');
    const counter = place.locator('[data-network="facebook"] .sc-num');
    assert.match(await counter.innerText(), / of 63,206$/);

    // ── words of its own for one network, and the preview of what that network receives ────────────────────────
    await place.locator('.sc-help .sc-link', { hasText: 'Facebook Page' }).click();
    await place.getByLabel('Text for Facebook Page').fill('Beans! Come by.');
    await says(/characters on Facebook Page, with link, hashtags and signature/);
    await press('Preview');
    const preview = place.locator('[data-preview="facebook"]');
    await preview.waitFor();
    assert.match(await preview.locator('.sc-preview-text').first().innerText(), /^Beans! Come by\./);
    assert.equal(await preview.locator('.sc-preview-head [data-mark="facebook"]').count(), 1);

    // ── media: the library, an address, a file of this computer; alt text and the order ────────────────────────
    await press('Pick from your media');
    await modal.getByRole('listitem').first().click();
    await place.locator('[data-media-type]').first().waitFor();
    assert.equal(await place.getByLabel('Alt text of picture 1').inputValue(), 'The bar');
    await place.getByLabel('Pictures and videos: address').fill('https://harbor.cafe/pictures/cups.jpg');
    await press('Add the address');
    await place.getByLabel('Upload').setInputFiles(PNG);
    await place.locator('[data-media-type]').nth(2).waitFor();
    asked(/^POST \/marketing\/social\/media/);
    assert.equal(await place.getByLabel('Alt text of picture 3').inputValue(), 'cup.png');
    await press('Move picture 3 up');
    assert.equal(await place.getByLabel('Alt text of picture 2').inputValue(), 'cup.png');
    await place.getByLabel('Alt text of picture 2').fill('A cup on the bar');
    await says(/Alt text says what a picture shows/);

    // ── the thread and the first comment, each with its wait, as this network carries them ─────────────────────
    await press('Add a part');
    await says(/Facebook Page: posted as comments under the post/);
    await place.getByRole('textbox', { name: 'Part 2', exact: true }).fill('And the pastries are fresh from six.');
    await place.getByLabel('Wait before sending part 2').selectOption('5');
    await press('Add a first comment');
    await place.getByRole('textbox', { name: 'First comment', exact: true }).fill('Book a table at https://harbor.cafe/book');

    // ── a tag, the links shortened in one call, a network option ────────────────────────────────────────────────
    await press('Beans');
    assert.equal(await place.getByRole('button', { name: 'Beans', exact: true }).getAttribute('aria-pressed'), 'true');
    await press('Shorten links');
    asked(/^POST \/marketing\/social\/links\/shorten/);
    await says('2 links shortened.');
    assert.match(await place.getByRole('textbox', { name: 'Text', exact: true }).inputValue(), /\/l\/s0000\d/);
    assert.match(await place.getByRole('textbox', { name: 'First comment', exact: true }).inputValue(), /\/l\/s0000\d/);
    await place.locator('details[data-options="facebook"] summary').click();
    await place.getByLabel(/Link title/).fill('Beans at the harbor');
    await says(/1 set/);

    // ── a plug: a comment that follows once the post does well, kept with the draft ────────────────────────────
    await press('Add a plug');
    await modal.waitFor();
    await modal.getByLabel('The comment').fill('Thanks, everyone! More beans next week.');
    await modal.locator('button[type="submit"]').click();
    await says(/When a post reaches 100 likes within 1 day, add the comment/);

    // ── the plan: the next free posting time read live, and the approval gate ───────────────────────────────────
    await place.getByRole('radio', { name: 'Next posting time' }).click();
    await place.locator('[data-next-slot]').waitFor();
    asked(/^POST \/marketing\/social\/queue\/next-slot/);
    const publishNow = place.getByRole('button', { name: 'Publish now', exact: true });
    assert.equal(await publishNow.isDisabled(), true, 'a queued post is not published right away');
    await place.getByRole('switch', { name: 'Needs approval before it goes out' }).click({ force: true });
    await says('A post that needs approval is not published right away');
    await look('compose-filled');

    // ── saved: the post goes to the queue, waits for approval, and its plug is saved after it ──────────────────
    run.asked();
    await press('Add to queue');
    await modal.getByText('Add it to the queue?').waitFor();
    await modal.getByRole('button', { name: 'Add to queue' }).click();
    await says(/Added to the queue\. It waits for approval before it goes out\./);
    const all = asked(/^POST \/marketing\/social\/posts$/);
    assert.ok(
      all.some((r) => r === 'POST /marketing/social/plugs'),
      'the plug is saved once the post exists',
    );
    const { state } = run.standIn.api;
    // (the plugs are kept by api/social-auto.mjs, the newest first)
    const made = state.saPlugs[0];
    assert.equal(made.post_id, state.cmPosts[0].id, 'the plug names the post it watches');
    assert.equal(made.comment_text, 'Thanks, everyone! More beans next week.');
    await run.shot('compose-saved');

    // (the composer's own routes are all answered; what the page that opens after asks is its own business)
    assert.deepEqual(
      run.standIn.missing.filter((r) => /compose|capabilities|next-slot|network-options|links\/shorten|plugs|\/media$|generate/.test(r)),
      [],
    );
  } catch (err) {
    await run.shot('zz-failed');
    throw err;
  } finally {
    await run.done();
  }
});
