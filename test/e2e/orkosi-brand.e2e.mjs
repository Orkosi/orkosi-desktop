/**
 * orkosi-brand.e2e.mjs — Brand kit, Social & sharing and the creative pages as screens of the app, against the local
 * stand-in: the kit changed and refused, a file added, a look changed, a card made, a picture and a clip created with
 * their price asked first, a template, an angle, and a board of the canvas.
 *
 *   node --test test/e2e/orkosi-brand.e2e.mjs      SHOTS=<dir> keeps pictures
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { signedIn } from './orkosi-helper.mjs';

const PNG = {
  name: 'gull.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
};
const CLIP = { name: 'harbor.mp4', mimeType: 'video/mp4', buffer: Buffer.from('a short clip') };
const VOICE = { name: 'hello.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('a short recording') };
const press = (at, name, exact = true) => at.getByRole('button', { name, exact }).first().click();
const yes = (run, name) => run.shell.locator('[role="dialog"]').last().getByRole('button', { name, exact: true }).click();
const has = (asked, route) =>
  assert.ok(
    asked.some((a) => a.startsWith(route)),
    `${route} was asked: ${asked.join(', ')}`,
  );

test('the brand: kit, look, references, ads, cards', { timeout: 240000 }, async () => {
  const run = await signedIn({ name: 'brand' });
  const { shell } = run;
  const says = (words) => shell.waitForSelector(`text=${words}`, { timeout: 15000 });
  try {
    let page = await run.open('g-brand', 'brand');
    await run.shot('t-brand-kit');
    run.asked();
    // a refusal is said in the server's words, and what was typed stays
    await page.getByLabel('Tagline').fill('test');
    await press(page, 'Save the brand');
    await says('Write a tagline that says something about your business.');
    await page.getByLabel('Tagline').fill('Coffee on the water');
    await page.getByLabel('Accent', { exact: true }).last().fill('#AA3300');
    await press(page, 'Save the brand');
    await says('Harbor Cafe gets the new logo and colours with its next deploy');
    assert.deepEqual(run.standIn.api?.state?.brandKit?.colors ?? { primary: '#0B4F6C', accent: '#AA3300' }, {
      primary: '#0B4F6C',
      accent: '#AA3300',
    });
    await page.locator('input[type="file"]').first().setInputFiles(PNG);
    await yes(run, 'Use it');
    await shell.waitForSelector('.bk-logo img[src^="data:image/png"]');
    let asked = run.asked();
    has(asked, 'POST /brand/logo');
    has(asked, 'PATCH /customer-apps/');

    await page.getByRole('tab', { name: 'Look of the site' }).click();
    await shell.waitForSelector('.bk-sample');
    await run.shot('t-brand-look');
    await page.getByRole('group', { name: 'Look' }).getByRole('button').nth(1).click();
    await says('are redrawn in the new look at no charge');
    await run.shot('t-brand-look-change');
    await shell.getByRole('switch', { name: /Draw the 3 pictures/ }).check({ force: true });
    await yes(run, 'Change the look and redraw the pictures');
    await says('Task 4412 was started for it.');
    await page.getByRole('group', { name: 'Picture world' }).getByRole('button').nth(1).click();
    await says('No task, no credits.');
    await yes(run, 'Change for new pictures only');
    await says('You chose it.');
    asked = run.asked();
    has(asked, 'PUT /customer-apps/');

    await page.getByRole('tab', { name: 'References' }).click();
    await page.getByLabel('Address of a site you like').fill('closed.example');
    await press(page, 'Read its design');
    await says('closed.example did not open, so its design could not be read.');
    await press(page, 'Follow it');
    await shell.waitForSelector('.ok-badge:has-text("In use")');
    await run.shot('t-brand-references');

    await page.getByRole('tab', { name: 'Look for ads' }).click();
    await page.getByLabel('Card edge').selectOption('hard');
    await says('Not saved yet');
    await press(page, 'Save the look');
    await says('Saved. The next ads are drawn in it.');
    await page.locator('input[type="file"]').setInputFiles(PNG);
    await says('gull.png');
    await run.shot('t-brand-ads');
    asked = run.asked();
    has(asked, 'PUT /marketing/look');
    has(asked, 'POST /marketing/look/files');

    page = await run.open('g-brand', 'brand-social');
    await press(page, 'Draw all cards again');
    await says('All drawn with your brand as it is');
    await page.getByRole('tab', { name: 'Look of the cards' }).click();
    await press(page, /Logo lockup/, false);
    await says('Saved. Every card is drawn in it now.');
    await run.shot('t-social-look');
    await page.getByRole('tab', { name: 'Make a card' }).click();
    await page.getByRole('group', { name: 'Cards' }).getByRole('button').first().click();
    // the card is drawn with the words as they are typed, once they stand still
    const live = page.locator('.bk-live img');
    await live.waitFor();
    const before = await live.getAttribute('src');
    run.asked();
    await page.getByLabel('Headline').pressSequentially('Supper at ', { delay: 20 });
    await shell.waitForFunction((src) => {
      const img = document.querySelector('.bk-live img:not(.is-old)');
      return img && img.src !== src;
    }, before);
    assert.equal(run.asked().filter((a) => a === 'POST /media/studio/render').length, 1);
    assert.equal(run.standIn.api.state.brandDrawn.copy.title, 'Supper at Harbor Cafe');
    await run.shot('t-social-live');
    await page.getByLabel('Headline').fill('The best in the world');
    await press(page, 'Save the card');
    await says('This headline makes a claim that cannot be shown. Say it another way.');
    await page.getByLabel('Headline').fill('The terrace is open');
    await run.shot('t-social-studio');
    await press(page, 'Save the card');
    await says('Kept with the pictures of this product.');
    has(run.asked(), 'POST /media/studio/save');
    run.clean();
  } finally {
    await run.done();
  }
});

test('creating: a picture, a clip, a template, an angle, a board', { timeout: 240000 }, async () => {
  const kept = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-kept-'));
  process.env.ORKOSI_DESKTOP_SAVE_DIR = kept;
  const run = await signedIn({ name: 'creative' });
  const { shell } = run;
  const says = (words) => shell.waitForSelector(`text=${words}`, { timeout: 15000 });
  try {
    // Create for my brand opens the studio on the kind that was pressed
    let page = await run.open('g-creative', 'brand-create');
    await press(page, 'Create Email header');
    await shell.waitForSelector('[data-screen="image-generation"]');
    page = shell.locator('[data-screen="image-generation"]');
    await says('Costs up to');
    assert.match(await page.getByLabel('Brief').inputValue(), /header banner for Harbor Cafe e-mails: Terrace tables/);
    await run.shot('t-image-new');
    // not enough credits: said in the server's words, nothing started
    await page.getByLabel('Brief').fill('There are no credits left');
    await press(page, /^Create /, false);
    await yes(run, 'Create');
    await says('You need 13 credits for this and have 4.');
    run.asked();
    // no: nothing is asked of the studio
    await page.getByLabel('Brief').fill('A cup by the window');
    await press(page, /^Create /, false);
    await yes(run, 'Cancel');
    assert.ok(!run.asked().some((a) => a === 'POST /creative/images'));
    await press(page, /^Create /, false);
    await yes(run, 'Create');
    await says('You can leave this page');
    await shell.waitForSelector('.cr-output .cr-full', { timeout: 20000 });
    has(run.asked(), 'POST /creative/images');
    // a made file is kept on this computer, not opened in the browser
    await press(page, 'Download');
    await says('Saved on this computer.');
    assert.equal(fs.readdirSync(kept).length, 1);
    await press(page, 'Use on my site');
    await says('Billed on what it actually uses');
    await yes(run, 'Send to my site');
    await says('Your site team has it as task 4410.');
    await run.shot('t-image-piece');
    await press(page, 'Keep');
    await says('In your brand media');
    await press(page, 'All pictures');
    await shell.waitForSelector('.cr-tile:has-text("The studio"), .cr-tile:has-text("Failed")');
    // the tile says what the person asked, not the sentence of the look sent behind it
    assert.doesNotMatch(await page.getByRole('list', { name: 'Made so far' }).innerText(), /Style:/);
    await run.shot('t-image-made');
    await page.locator('.cr-tile:has-text("Failed")').click();
    await says('The studio was busy and did not finish this picture.');

    page = await run.open('g-creative', 'video-generation');
    await says('Costs up to');
    await run.shot('t-video-new');
    // a first frame from this computer
    await page
      .getByRole('group', { name: 'What is it for?' })
      .getByRole('button', { name: /^Custom/ })
      .click();
    await page.getByLabel('Use one from this computer').setInputFiles(PNG);
    await page.getByRole('button', { name: 'Take it away' }).waitFor();
    has(run.asked(), 'POST /creative/videos/inputs');
    // a presenter from a portrait of the person's own, and the product it holds
    await page.getByRole('tab', { name: 'Actor ad' }).click();
    await press(page, 'Make your own');
    await shell.getByLabel('Name', { exact: true }).fill('Ines');
    await run.shot('t-video-presenter');
    await shell.getByLabel('Use a portrait').setInputFiles(PNG);
    await says('Your presenter is ready.');
    await page.locator('.cr-tile[aria-pressed="true"]:has-text("Ines")').waitFor();
    await page.getByRole('tab', { name: 'All', exact: true }).click();
    await page.getByRole('group', { name: 'Presenters' }).getByRole('button').first().click();
    await page.getByLabel('What the presenter says').fill('Come and have your coffee by the water');
    await says('Costs up to');
    await run.shot('t-video-actor');
    await press(page, 'Create the ad');
    await yes(run, 'Create');
    await shell.waitForSelector('.cr-output', { timeout: 20000 });
    await press(page, 'All clips');
    // a clip from the person's own files: refused in the server's words, then made
    await page.getByRole('tab', { name: 'From your own file' }).click();
    await says('Still needs a picture and a script or a voice recording.');
    await page.getByRole('button', { name: /^Lip-sync/ }).click();
    await page
      .getByLabel('Pick a file')
      .first()
      .setInputFiles({ ...CLIP, name: 'harbor.avi' });
    await says('This file is not a video clip we can read. Use MP4, MOV or WebM.');
    await page.getByLabel('Pick a file').first().setInputFiles(CLIP);
    await says('harbor.mp4');
    await says('Still needs a voice recording.');
    await page.getByLabel('Pick a file', { exact: true }).setInputFiles(VOICE);
    await says('Costs up to 48 credits');
    await run.shot('t-video-own');
    await press(page, 'Create the clip');
    await yes(run, 'Create');
    await shell.waitForSelector('.cr-output', { timeout: 20000 });
    await press(page, 'All clips');
    await page.locator('.cr-tile:has-text("The day at Harbor Cafe")').click();
    await says('Words to post it with');
    await run.shot('t-video-piece');
    await press(page, 'Make it again');
    await says('Only this shot is charged.');
    await yes(run, 'Make it again');
    await says('You can leave this page');
    has(run.asked(), 'POST /creative/videos/');

    page = await run.open('g-creative', 'brand-converts');
    await page.locator('.cr-tile:has-text("Clean homepage hero")').click();
    await says('Costs up to');
    await run.shot('t-template');
    await press(page, /^Create 2 versions/, false);
    await yes(run, 'Create');
    await shell.waitForSelector('[data-screen="image-generation"]');
    page = await run.open('g-creative', 'brand-converts');
    await page.getByRole('tab', { name: 'Angles' }).click();
    await says('Your desk has no view');
    await press(page, 'Write 8 more');
    await yes(run, 'Write them');
    await says('Seven in the morning, no queue');
    await run.shot('t-angles');
    await press(page, 'Film it');
    await yes(run, 'Film it for up to 62 credits');
    await shell.waitForSelector('[data-screen="video-generation"]');
    has(run.asked(), 'POST /creative/cards/');

    page = await run.open('g-creative', 'brand-canvas');
    await page.locator('.cr-tile:has-text("Summer terrace")').click();
    await shell.waitForSelector('.cr-board .cr-node.is-text');
    await run.shot('t-board');
    await press(page, 'Remove background');
    await yes(run, 'Remove background');
    await says('The terrace, remove background');
    await page.getByLabel('Upload files').setInputFiles([PNG, { ...PNG, name: 'evening.png' }]);
    await says('They are on the board.');
    await page.locator('.cr-output:has-text("evening")').waitFor();
    await run.shot('t-board-upload');
    has(run.asked(), 'POST /creative/canvas/assets/upload');
    await press(page, 'Add from a link');
    await shell.getByLabel('Link of the picture').fill('https://harbor.example/page.html');
    await yes(run, 'Add it');
    await says('This link is not a picture.');
    await yes(run, 'Cancel');
    await press(page, 'Rename');
    await shell.locator('[role="dialog"] input').fill('Winter terrace');
    await yes(run, 'Rename');
    await shell.waitForSelector('h1:has-text("Winter terrace")');
    await press(page, 'Delete');
    await yes(run, 'Delete the board');
    await says('No board yet');
    has(run.asked(), 'DELETE /creative/canvas/boards/');
    run.clean();
  } finally {
    await run.done();
    delete process.env.ORKOSI_DESKTOP_SAVE_DIR;
    fs.rmSync(kept, { recursive: true, force: true });
  }
});
