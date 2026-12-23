/**
 * orkosi-r2-mail.e2e.mjs: the marketing side of Email at the website's level, in the real app against the stand-in:
 * the Overview as a dashboard (funnel, audience bar, sender health, the last campaigns with opens and clicks), the
 * campaigns list (credits, the pause line, the New campaign window), a campaign's report (the eight figures, the
 * funnel, what came back, each recipient's outcome), contacts (the lists strip and the check counts that narrow the
 * table) and templates (the shelves, a paper per template, the look at two widths).
 *
 *   node --test test/e2e/orkosi-r2-mail.e2e.mjs      SHOTS=<dir> keeps the pictures; SCHEME=dark takes them dark
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

/** The hands of a test: a button by its words, the window in front, a look at the page that also judges it. */
function hands(run) {
  const { shell } = run;
  shell.setDefaultTimeout(10000);
  const place = shell.locator('.ok-place');
  const modal = shell.locator('[role="dialog"]').last();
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
    return text;
  };
  const asked = (route) => {
    const all = run.asked();
    assert.ok(
      all.some((r) => r.startsWith(route)),
      `${route} was not asked: ${all.join(', ')}`,
    );
  };
  return { shell, place, modal, press, says, look, asked, settled };
}

test('Email (marketing): overview dashboard, campaigns, a report, contacts, templates', { timeout: 240000 }, async () => {
  const run = await signedIn({ name: 'r2-mail' });
  const { state } = run.standIn.api;
  const { shell, place, modal, press, says, look, asked } = hands(run);
  try {
    // ── the Overview ────────────────────────────────────────────────────────────────────────────────────────────
    await run.open('g-email', 'email');
    await place.locator('.rm-funnel').waitFor();
    await place.getByText('Harbor lights evening').waitFor();
    await shell.waitForFunction(() => !document.querySelector('.ok-place .ok-skeleton'), null, { timeout: 15000 });
    const overview = await look('overview');
    assert.match(overview, /Subscribed contacts\s+268/, "the subscribed count is the server's");
    assert.match(overview, /312 in total · 28 not subscribed · 19 new in 30 days/, 'the hint says the whole audience');
    assert.match(overview, /Open rate\s+44%/, '322 of 731 delivered');
    assert.match(overview, /Click rate\s+9\.7%/, '71 of 731 delivered');
    assert.equal(await place.locator('.rm-funnel-step').count(), 4, 'sent, delivered, opened, clicked');
    assert.equal(await place.locator('.rm-stack > span').count(), 4, 'four parts of the audience');
    assert.match(overview, /Sending on your behalf as .* until your address is confirmed/);
    assert.match(overview, /120 of 500 e-mails sent in the last 24 hours; 380 can still leave today/);
    assert.match(overview, /2 drafts/);
    // the last campaigns read their opens and clicks from their own report: 238 sent → 119 opened, 30 clicked
    const lights = place.locator('tr', { hasText: 'Harbor lights evening' });
    assert.match(await lights.innerText(), /238 of 240[\s\S]*119[\s\S]*50%[\s\S]*30[\s\S]*13%[\s\S]*24/);
    const draft = place.locator('tr', { hasText: /Winter menu/ });
    assert.match(await draft.innerText(), /—\s+—\s+—\s+—/, 'a draft measured nothing: dashes, not zeros');
    // a row opens the campaign
    await lights.click();
    await place.getByRole('heading', { level: 1, name: 'Harbor lights evening' }).waitFor();

    // ── the report ──────────────────────────────────────────────────────────────────────────────────────────────
    await place.locator('.rm-funnel').waitFor();
    await place.getByText('marta@example.com').waitFor();
    const report = await look('report');
    assert.match(report, /Recipients\s+240\s+2 still queued/);
    assert.match(report, /Delivered\s+236\s+99% of 238 sent/);
    assert.match(report, /Opened\s+119\s+50% · 143 opens/);
    assert.match(report, /Clicked\s+30\s+13% · 38 clicks/);
    assert.equal(await place.locator('.rm-funnel-step').count(), 5, 'recipients, sent, delivered, opened, clicked');
    assert.match(report, /Bounced\s+2 · 0\.8%/);
    assert.match(report, /Unsubscribed\s+1 · 0\.4%/);
    assert.match(report, /24 credits charged/);
    const marta = place.locator('tr', { hasText: 'marta@example.com' });
    assert.equal(await marta.locator('.ok-badge').innerText(), 'Clicked', 'the strongest word first');
    const nina = place.locator('tr', { hasText: 'nina@exampel.com' });
    assert.match(await nina.innerText(), /Bounced[\s\S]*Permanent/, 'the outcome and its detail');
    run.asked();
    await press('Read again');
    asked('GET /email-marketing/campaigns/12/stats');
    await place.getByLabel('Show', { exact: true }).selectOption('failed');
    await says('No recipient in this state.');
    await press('Campaigns');

    // ── the list ────────────────────────────────────────────────────────────────────────────────────────────────
    await place.getByText('New opening hours').waitFor();
    const list = await look('campaigns');
    assert.equal(await place.locator('.em-note').count(), 0, 'the workspace has a sender: no notice');
    const paused = place.locator('tr', { hasText: 'New opening hours' });
    assert.match(await paused.innerText(), /Paused: daily limit\s+Continues by itself\./);
    assert.match(await paused.innerText(), /500 of 900/);
    assert.match(await place.locator('tr', { hasText: 'Harbor lights evening' }).innerText(), /238 of 240\s+24/, 'credits charged');
    assert.match(await place.locator('tr', { hasText: /Winter menu/ }).innerText(), /Draft\s+Everyone subscribed\s+—\s+—/);
    assert.ok(list.includes('Credits'));
    await press('New campaign');
    await modal.getByLabel('Name', { exact: true }).fill('Spring opening');
    await modal.getByLabel('Start from').selectOption({ label: 'Ready-made: Welcome' });
    await modal.getByText('The first e-mail to a new subscriber.').waitFor();
    await modal.getByLabel('Who it goes to').selectOption('workspace');
    await run.shot('new-campaign');
    run.asked();
    await press('Write it', modal);
    asked('POST /email-marketing/campaigns');
    const made = state.emCampaigns.find((c) => c.name === 'Spring opening');
    assert.ok(made, 'the draft is made');
    await place.getByRole('heading', { level: 1, name: 'Spring opening' }).waitFor();
    await press('Campaigns');
    await place.getByText('Spring opening').waitFor();

    // ── contacts: the lists strip and the check figures narrow the table ────────────────────────────────────────
    await run.open('g-email', 'email-contacts');
    await place.getByText('marta@example.com').waitFor();
    const contacts = await look('contacts');
    assert.match(contacts, /Regulars\s+2\/3/, "subscribed of members, the server's own counts");
    assert.match(contacts, /Deliverable\s+2\s+Press to show/);
    assert.ok(await place.getByLabel('Unsubscribe marta@example.com').isVisible(), 'a subscribed contact can be unsubscribed from its row');
    run.asked();
    await place.getByRole('button', { name: /^Risky/ }).click();
    asked('GET /email-marketing/contacts');
    await place.getByText('marta@example.com').waitFor({ state: 'detached' });
    await place.getByText('info@example.org').waitFor();
    assert.equal(await place.locator('tbody tr').count(), 1, 'only the risky address is shown');
    await place.getByRole('button', { name: /^Risky/ }).click();
    await place.getByText('marta@example.com').waitFor();
    await place.getByRole('button', { name: /^Events/ }).click();
    await says('Nobody matches these filters.');
    await run.shot('contacts-list-empty');
    await place.getByRole('button', { name: /^Events/ }).click();
    await place.getByText('marta@example.com').waitFor();

    // ── templates: two shelves, a paper per template, the look at two widths ────────────────────────────────────
    await run.open('g-email', 'email-templates');
    await place.getByText('Ready-made designs').waitFor();
    await shell.waitForFunction(() => !document.querySelector('.ok-place .rm-paper[data-state="loading"]'), null, { timeout: 15000 });
    const templates = await look('templates');
    assert.match(templates, /Your templates[\s\S]*Season news[\s\S]*Ready-made designs[\s\S]*Welcome/);
    assert.ok((await place.locator('.rm-paper').count()) >= 4, 'every card shows its e-mail');
    // (each paper is the server's own drawing, in a frame that runs no script; the page around it stays the app's)
    const paper = place.locator('.em-card', { hasText: 'Season news' }).locator('iframe[data-testid="template-thumb"]');
    assert.equal(await paper.getAttribute('sandbox'), '', 'the drawing runs no script and reaches nothing of the app');
    await place
      .locator('.em-card', { hasText: 'Season news' })
      .frameLocator('iframe[data-testid="template-thumb"]')
      .getByRole('heading', { name: 'A table by the window' })
      .waitFor();
    await press('Look at Season news');
    await modal.getByRole('tab', { name: 'Phone' }).click();
    const drawn = modal.locator('iframe[data-testid="kit-preview-frame"]');
    await drawn.waitFor();
    assert.equal(await drawn.getAttribute('sandbox'), '');
    assert.equal(await drawn.getAttribute('data-device'), 'phone');
    await modal.frameLocator('iframe[data-testid="kit-preview-frame"]').getByText('A table by the window is waiting.').waitFor();
    await run.shot('template-look-phone');
    assert.ok(await modal.locator('.rm-look.is-phone').isVisible());
    await press('Close', modal);

    run.clean();
  } finally {
    await run.done();
  }
});
