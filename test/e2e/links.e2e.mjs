/**
 * links.e2e.mjs — a link that opens the app on a place, in the real app against the local stand-in: one that opens
 * the app (a cold start: kept through the sign-in), ones that reach the app while it is open (the system's
 * `open-url` of a Mac, the `second-instance` of Windows and Linux), "Copy link" on a task and on a page, a link
 * for another workspace that asks first, and links to what the person cannot see, refused in words.
 *
 *   node --test test/e2e/links.e2e.mjs      SHOTS=<dir> keeps pictures; SCHEME=dark takes them in the dark look
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

const ORG = '6d6962ba-0000-4000-8000-00000000e2e0';
const QUAY = '6d6962ba-0000-4000-8000-00000000e2e1';

test('links: a cold start, warm opens, Copy link, another workspace, and what cannot be seen', { timeout: 240000 }, async () => {
  // the app is started by a link, as the system does when one is opened while the app is closed
  const run = await signedIn({ name: 'links', args: ['orkosi://task/501?workspace=harbor'] });
  const { shell, app } = run;
  shell.setDefaultTimeout(15000);
  const said = (words) => shell.locator('.toast').getByText(words).first().waitFor({ timeout: 10000 });
  const screen = (id) => shell.waitForSelector(`[data-screen="${id}"]`);
  const clipboard = () => app.evaluate(({ clipboard: board }) => board.readText());
  // a link reaching the open app: the Mac's open-url, or the arguments of a second instance (Windows, Linux)
  const openUrl = (url) => app.evaluate(({ app: a }, link) => a.emit('open-url', { preventDefault() {} }, link), url);
  const secondInstance = (url) => app.evaluate(({ app: a }, link) => a.emit('second-instance', {}, [process.execPath, '.', link]), url);
  const front = () => shell.locator('.rail .nav-product .nav-words').innerText();

  try {
    // ── cold: the link waited for the sign-in, then opened the task ─────────────────────────────────────────────
    await screen('tasks');
    await shell.getByRole('heading', { level: 1, name: 'Add opening hours to the home page' }).waitFor();
    assert.equal(await front(), 'Harbor Cafe');
    await run.shot('links-cold-task');

    // ── Copy link on the task: the address of this task, for this workspace ─────────────────────────────────────
    await app.evaluate(({ clipboard: board }) => board.writeText(''));
    await shell.getByRole('button', { name: 'Copy link', exact: true }).click();
    await said('Link copied');
    assert.equal(await clipboard(), 'orkosi://task/501?workspace=harbor');

    // ── warm, open-url: a product at one of its pages; the product switches ─────────────────────────────────────
    await openUrl('orkosi://product/quay-books/brand');
    await screen('brand');
    await shell.waitForFunction(() => document.querySelector('.rail .nav-product .nav-words')?.textContent === 'Quay Books');
    await run.shot('links-warm-product-page');
    // Copy link on the page: the product and the page
    await shell.locator('.ok-place header').getByRole('button', { name: 'Copy link to this page', exact: true }).click();
    await said('Link copied');
    assert.equal(await clipboard(), 'orkosi://product/quay-books/brand?workspace=harbor');

    // ── warm, second-instance: a page of the workspace, and a merged page at its tab ────────────────────────────
    await secondInstance('orkosi://page/plan');
    await screen('plan');
    await secondInstance('orkosi://page/widget-blog?workspace=harbor');
    await screen('widgets');
    await shell.locator('.ok-place header').getByRole('button', { name: 'Copy link to this page', exact: true }).click();
    await said('Link copied');
    assert.equal(await clipboard(), 'orkosi://product/quay-books/widget-blog?workspace=harbor', 'the merged page keeps its own id');

    // ── a conversation of the Orkosi chat ──────────────────────────────────────────────────────────────────────
    const chat = run.standIn.api.state.sharedChats.find((c) => c.title === 'Cafe schedule');
    await openUrl(`orkosi://conversation/${chat.id}`);
    await screen('assistant');
    await shell.getByRole('heading', { level: 2, name: 'Cafe schedule' }).waitFor();
    await run.shot('links-conversation');

    // ── what cannot be seen is refused in words, and the app stays where it was ────────────────────────────────
    await openUrl('orkosi://task/999');
    await said('This link leads to task #999, which is not one you can see in this workspace.');
    await screen('assistant');
    await openUrl('orkosi://page/no-such-page');
    await said('This link leads to a page the app does not have.');
    await openUrl('orkosi://product/nobody/brand');
    await said('This link leads to a product that is not in this workspace.');
    await openUrl('orkosi://conversation/not-a-conversation');
    await said('This link leads to a conversation you cannot see in this workspace.');
    await openUrl('orkosi://task/501?workspace=nowhere');
    await said('This link is for a workspace you are not in.');
    // (an address that is not a link of the app is nothing: no notice, no move)
    await openUrl('orkosi://run/anything');
    await shell.waitForTimeout(500);
    await screen('assistant');
    await run.shot('links-refused');

    // ── a link for another workspace the person is in asks first; nothing is sent, only the page opens ─────────
    run.asked();
    await openUrl(`orkosi://task/501?workspace=${QUAY}`);
    const ask = shell.locator('.dialog');
    await ask.getByText('This link is for', { exact: false }).waitFor();
    await ask.getByText('Quay Street', { exact: true }).waitFor();
    await run.shot('links-ask-workspace');
    await ask.getByRole('button', { name: 'Cancel', exact: true }).click();
    await ask.waitFor({ state: 'detached' });
    assert.ok(!run.asked().includes('POST /auth/active-tenant'), 'a cancelled ask switches nothing');
    assert.equal(run.standIn.api.state.me?.active_tenant_id ?? ORG, ORG);
    await openUrl('orkosi://task/501?workspace=quay');
    await ask.getByRole('button', { name: 'Switch workspace', exact: true }).click();
    await shell.getByRole('heading', { level: 1, name: 'Add opening hours to the home page' }).waitFor();
    assert.ok(run.asked().includes('POST /auth/active-tenant'), 'the workspace was switched once the person said so');
    assert.equal(run.standIn.api.state.me.active_tenant_id, QUAY);
    await shell.waitForFunction(() => document.querySelector('.rail .nav-account')?.textContent.includes('Quay Street'));
    await run.shot('links-switched');

    // nothing a link did was more than a move: no task touched, no message sent
    const writes = run.asked().filter((r) => !r.startsWith('GET ') && r !== 'POST /auth/active-tenant');
    assert.deepEqual(writes, []);
    run.clean();
  } finally {
    await run.done();
  }
});
