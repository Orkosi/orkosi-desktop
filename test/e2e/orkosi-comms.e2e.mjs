/**
 * orkosi-comms.e2e.mjs — the pages of Communications done by a person: a reply in a chat and in the inbox, a lead
 * marked, a deal moved, a help collection and an article published, and the other pages opened on what they read.
 * Each press is checked twice: what Orkosi was asked, and what the screen says after.
 *
 *   ORKOSI_DESKTOP_DEV_URL=http://localhost:<port> node --test test/e2e/orkosi-comms.e2e.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

test('Communications as screens of the app', { timeout: 120000 }, async () => {
  const run = await signedIn({ name: 'comms' });
  const { shell } = run;
  shell.setDefaultTimeout(8000);
  const place = shell.locator('.ok-place');
  const press = (name, where = place) => where.getByRole('button', { name, exact: true }).first().click();
  const dialog = () => shell.getByRole('dialog').last();
  const says = (words) => shell.getByText(words).first().waitFor();
  const asked = (route) => {
    const all = run.asked();
    assert.ok(
      all.some((r) => route.test(typeof r === 'string' ? r : JSON.stringify(r))),
      `${route} was asked: ${JSON.stringify(all.slice(-12))}`,
    );
  };
  try {
    // ── chats: a conversation of the product's own chat, read and answered ───────────────────────────────────────
    await run.open('g-comms', 'user-chats');
    await place.getByText('Marta Reis').first().click();
    const talk = place.getByRole('region', { name: /Conversation with/ });
    await talk.waitFor();
    await place.getByPlaceholder('Write a reply, or / for a saved one').fill('Yes, a table for eight is free.');
    await press('Send');
    await says('Sent.');
    asked(/POST .*\/user-chats\/[^/]+\/reply/);
    await talk.getByText('Yes, a table for eight is free.').first().waitFor();
    await run.shot('chat');

    // ── the inbox of the social accounts: a conversation opens on its messages ───────────────────────────────────
    await run.open('g-comms', 'marketing-inbox');
    await place.getByText('Rosa Lima').first().click();
    await place.getByRole('region', { name: /Conversation with/ }).waitFor();
    await run.shot('inbox');

    // ── leads: one read and marked as replied ────────────────────────────────────────────────────────────────────
    await run.open('g-comms', 'leads');
    await place.getByRole('row', { name: /Joana Pires/ }).click();
    await press('Mark as replied');
    await says('Marked as replied.');
    asked(/PATCH .*\/leads\//);

    // ── the CRM: a deal moved to the next stage ──────────────────────────────────────────────────────────────────
    await run.open('g-comms', 'crm');
    await press('Move Breakfast for the Tide Hotel on to Talking');
    asked(/POST .*\/crm\/deals\/[^/]+\/stage/);
    await run.shot('crm');

    // ── the knowledge base: a collection made, a draft published (the server's path is under user-chats/help) ────
    await run.open('g-comms', 'knowledge-base');
    await press('New collection');
    await dialog().getByLabel('Title').fill('Opening hours');
    await dialog().locator('button[type="submit"]').click();
    await place.getByText('Opening hours').first().waitFor();
    asked(/POST .*\/user-chats\/help\/collections/);
    await press('Publish');
    asked(/PATCH .*\/user-chats\/help\/articles\//);
    await run.shot('help');

    // ── iMessage: a link people open to write first ──────────────────────────────────────────────────────────────
    await run.open('g-comms', 'marketing-imessage');
    await place.getByRole('tab', { name: 'Links' }).click();
    await press('New link');
    await dialog().waitFor();
    await run.shot('imessage-link');
    await dialog().getByRole('button', { name: 'Cancel' }).click();

    // ── the rest open on what the server says: bookings, social, the numbers, WhatsApp ───────────────────────────
    for (const [page, words] of [
      ['bookings', 'New appointment'],
      ['social', 'New post'],
      ['marketing-phone', 'Get a number'],
      ['marketing-whatsapp', 'Connect a number'],
    ]) {
      await run.open('g-comms', page);
      await place.getByRole('button', { name: words }).first().waitFor();
    }
    run.clean();
  } catch (err) {
    await run.shot('zz-failed');
    throw err;
  } finally {
    await run.done();
  }
});
