/**
 * orkosi-r2-brand.e2e.mjs — round two of Brand, Creative and Files as screens of the app, against the local stand-in:
 * the Files page as a library (kinds with their counts, tiles, the level's words, a document's note), the pieces of
 * Image generation in their own frame with the run as stages, the Brand kit's "Your brand, everywhere" tiles, and a
 * file of the ads' look removed without the desk going away.
 *
 *   node --test test/e2e/orkosi-r2-brand.e2e.mjs      SHOTS=<dir> keeps pictures; SCHEME=dark takes them dark
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

const PNG = {
  name: 'gull.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
};
const press = (at, name, exact = true) => at.getByRole('button', { name, exact }).first().click();
const yes = (run, name) => run.shell.locator('[role="dialog"]').last().getByRole('button', { name, exact: true }).click();
const has = (asked, route) =>
  assert.ok(
    asked.some((a) => a.startsWith(route)),
    `${route} was asked: ${asked.join(', ')}`,
  );

test('files: kinds, tiles, the words of the level, a document', { timeout: 180000 }, async () => {
  const run = await signedIn({ name: 'r2-files' });
  const { shell } = run;
  const says = (words) => shell.waitForSelector(`text=${words}`, { timeout: 15000 });
  try {
    const page = await run.open('g-files', 'files');
    // the kinds of file at this level, each with its count; the list is the first view
    const kinds = page.getByRole('tablist', { name: 'Kind of file' });
    await kinds.getByRole('tab', { name: /^All/ }).waitFor();
    assert.match(await kinds.innerText(), /Pictures\s*1/);
    assert.match(await kinds.innerText(), /Documents\s*1/);
    await says('1 folder, 2 files at this level');
    assert.equal(await page.getByRole('row', { name: /menu-winter\.pdf/ }).count(), 1);
    assert.match(await page.getByRole('row', { name: /menu-winter\.pdf/ }).innerText(), /PDF/);
    await run.shot('r2-files-list');
    // as tiles: the folder, the picture in its frame, the document with its glyph
    await press(page, 'Show as tiles');
    await page.locator('.r2f-tile').first().waitFor();
    assert.equal(await page.locator('.r2f-tile').count(), 3);
    await page.locator('.r2f-tile .r2f-face .ok-picture').first().waitFor();
    await run.shot('r2-files-tiles');
    // one kind: only its files, and the folders step aside
    await kinds.getByRole('tab', { name: /^Documents/ }).click();
    assert.equal(await page.locator('.r2f-tile').count(), 1);
    assert.match(await page.locator('.r2f-tile').first().innerText(), /menu-winter\.pdf/);
    await kinds
      .getByRole('tab', { name: /^Clips/ })
      .count()
      .then((n) => assert.equal(n, 0, 'a kind with no file is not offered'));
    // a document says how it opens
    await page.locator('.r2f-tile').first().click();
    await says('A PDF opens on this computer once it is saved here.');
    await run.shot('r2-files-document');
    await press(page, 'Files');
    // back on the level, the kind chosen stays until All is pressed; a folder opens as its own level
    assert.equal(await page.locator('.r2f-tile').count(), 1);
    await kinds.getByRole('tab', { name: /^All/ }).click();
    await page.locator('.r2f-tile', { hasText: 'Reports' }).click();
    await says('1 file at this level');
    has(run.asked(), 'GET /customer-files');
    run.clean();
  } finally {
    await run.done();
  }
});

test('creative: the pieces in their frame, the run as stages, the words of the list', { timeout: 180000 }, async () => {
  const run = await signedIn({ name: 'r2-creative' });
  const { shell } = run;
  const says = (words) => shell.waitForSelector(`text=${words}`, { timeout: 15000 });
  try {
    let page = await run.open('g-creative', 'image-generation');
    await page.getByRole('tab', { name: /^Pictures made/ }).click();
    await says('2 pictures');
    // the finished piece is drawn in its own frame, the output's own size
    const framed = page.locator('.cr-tile .cr-tile-picture.r2-framed').first();
    await framed.waitFor();
    assert.equal(
      await page
        .locator('.cr-tile')
        .first()
        .evaluate((el) => el.style.getPropertyValue('--r2-frame')),
      '1600 / 900',
    );
    await run.shot('r2-pictures-made');
    // a new one: the price first, then the run followed as stages
    await page.getByRole('tab', { name: 'New picture' }).click();
    await says('Costs up to');
    await page.getByLabel('Brief').fill('A cup by the window');
    await press(page, /^Create /, false);
    await yes(run, 'Create');
    await says('Your picture is being made');
    await page.locator('.r2-stages .r2-stage[data-state="live"]').first().waitFor();
    assert.match(await page.locator('.r2-stages').first().innerText(), /In line\s*Generating\s*Saving/);
    await run.shot('r2-picture-run');
    await shell.waitForSelector('.cr-output .cr-full', { timeout: 20000 });
    has(run.asked(), 'POST /creative/images');
    await press(page, 'All pictures');
    await says('3 pictures');
    run.clean();

    page = await run.open('g-creative', 'video-generation');
    await page.getByRole('tab', { name: /^Clips made/ }).click();
    await says('1 clip');
    await page.locator('.cr-tile .cr-tile-picture.r2-framed').first().waitFor();
    assert.equal(
      await page
        .locator('.cr-tile')
        .first()
        .evaluate((el) => el.style.getPropertyValue('--r2-frame')),
      '1280 / 720',
    );
    await run.shot('r2-clips-made');
    run.clean();
  } finally {
    await run.done();
  }
});

test('brand: your brand everywhere, and a file of the ads look removed', { timeout: 180000 }, async () => {
  const run = await signedIn({ name: 'r2-brand' });
  const { shell } = run;
  const says = (words) => shell.waitForSelector(`text=${words}`, { timeout: 15000 });
  try {
    const page = await run.open('g-brand', 'brand');
    await says('Your brand, everywhere');
    const tiles = page.locator('.r2b-tile');
    await tiles.nth(3).waitFor();
    assert.equal(await tiles.count(), 4);
    // the kit tile carries the colour, the heading face and the look; the picture drawn from the kit is not a tool's piece
    const kit = page.locator('.r2b-tile[data-tile="kit"]');
    assert.match(await kit.innerText(), /#0B4F6C/);
    await shell.waitForSelector('.r2b-tile[data-tile="image"][data-render="none"]');
    assert.match(await page.locator('.r2b-tile[data-tile="image"]').innerText(), /No picture made yet[\s\S]*Make the first picture/);
    assert.match(await page.locator('.r2b-tile[data-tile="video"]').innerText(), /No clip made yet/);
    assert.match(await page.locator('.r2b-tile[data-tile="converts"]').innerText(), /No ad made yet/);
    await page.locator('.r2b-tiles').scrollIntoViewIfNeeded();
    await run.shot('r2-brand-everywhere');
    has(run.asked(), 'GET /customer-apps/');
    // the way to the first picture opens its studio
    await page.locator('.r2b-tile[data-tile="image"]').getByRole('button', { name: 'Make the first picture' }).click();
    await shell.waitForSelector('[data-screen="image-generation"]');

    // a file of the ads' look is added, then removed: the desk stays, read again
    const brand = await run.open('g-brand', 'brand');
    await brand.getByRole('tab', { name: 'Look for ads' }).click();
    await brand.locator('input[type="file"]').setInputFiles(PNG);
    await says('gull.png');
    run.asked();
    await press(brand, 'Remove');
    await yes(run, 'Remove');
    await says('Removed.');
    await brand.locator('.bk-media', { hasText: 'gull.png' }).waitFor({ state: 'detached' });
    await brand.getByLabel('Kind of file').waitFor();
    const asked = run.asked();
    has(asked, 'DELETE /marketing/look/files');
    has(asked, 'GET /marketing/look');
    await run.shot('r2-brand-ads-removed');
    run.clean();
  } finally {
    await run.done();
  }
});

test('social: the set as slots with their sizes, one drawn from an empty slot, the Draw cards dialog', { timeout: 180000 }, async () => {
  const run = await signedIn({ name: 'r2-social' });
  const { shell } = run;
  const says = (words) => shell.waitForSelector(`text=${words}`, { timeout: 15000 });
  try {
    const page = await run.open('g-brand', 'brand-social');
    // three groups, each with how many of its slots are filled; an empty slot states its size and the two ways to fill it
    const group = (name) => page.getByRole('region', { name, exact: true });
    await group('Link preview cards').waitFor();
    assert.match(await group('Link preview cards').innerText(), /2 of 2/);
    assert.match(await group('Social cards').innerText(), /2 of 6/);
    assert.match(await group('Thumbnails and icon').innerText(), /1 of 3/);
    const empty = page.locator('[data-slot="linkedin_card:dark"]');
    assert.equal(await empty.getAttribute('data-filled'), 'false');
    assert.match(await empty.innerText(), /LinkedIn card · Dark[\s\S]*Empty[\s\S]*1200 × 627/);
    assert.equal(await page.locator('[data-slot][data-filled="false"]').count(), 6);
    assert.equal(await page.locator('[data-slot][data-filled="true"]').count(), 5);
    has(run.asked(), 'GET /media/variants');
    await group('Social cards').scrollIntoViewIfNeeded();
    await run.shot('r2-social-slots');
    // drawing one empty slot asks for that card only and follows the job
    run.asked();
    await empty.getByRole('button', { name: 'Draw it' }).click();
    await says('The cards were drawn again.');
    let asked = run.asked();
    has(asked, 'POST /media/generate');
    has(asked, 'GET /media/jobs/');
    // the dialog: a page needs a headline before the cards can be drawn; the default set is seven
    await press(page, 'Draw cards…');
    const dialog = shell.locator('[role="dialog"]').last();
    await dialog.getByRole('button', { name: 'Draw 7 cards' }).waitFor();
    await dialog.getByLabel('About').selectOption('page');
    await says('A headline is needed for this subject.');
    assert.equal(await dialog.getByRole('button', { name: 'Draw 7 cards' }).isDisabled(), true);
    await dialog.getByLabel('Path of the page').fill('/menu');
    await dialog.getByLabel('Headline').fill('The winter menu');
    await dialog.getByLabel('Story').check();
    await dialog.getByLabel('Theme').selectOption('dark');
    await run.shot('r2-social-dialog');
    run.asked();
    await dialog.getByRole('button', { name: 'Draw 8 cards' }).click();
    await dialog.waitFor({ state: 'detached' });
    await says('The cards were drawn again.');
    asked = run.asked();
    has(asked, 'POST /media/generate');
    run.clean();
  } finally {
    await run.done();
  }
});

test('look: Now and With the look, side by side, from the estimate', { timeout: 180000 }, async () => {
  const run = await signedIn({ name: 'r2-look' });
  const { shell } = run;
  try {
    const page = await run.open('g-brand', 'brand');
    await page.getByRole('tab', { name: 'Look of the site' }).click();
    await shell.waitForSelector('.bk-sample');
    await page.getByRole('group', { name: 'Look' }).getByRole('button').nth(1).click();
    const dialog = shell.locator('[role="dialog"]').last();
    // two scenes: the look worn now and the one picked, each a preview box with its typefaces under it
    await dialog.locator('.r2c-scene[data-scene="next"]').waitFor();
    assert.equal(await dialog.locator('[data-state="loading"]').count(), 0);
    assert.match(await dialog.locator('.r2c-scene[data-scene="now"]').innerText(), /Now[\s\S]*Manrope \/ Inter/);
    assert.match(await dialog.locator('.r2c-scene[data-scene="next"]').innerText(), /With Canopy[\s\S]*Young Serif \/ Nunito Sans/);
    assert.match(await dialog.innerText(), /What changes: the ground, the button colour and the typefaces/);
    // the person's own typefaces kept: the new scene wears them, and the words say so
    await dialog.getByRole('switch', { name: /Keep my typefaces/ }).check({ force: true });
    assert.match(await dialog.locator('.r2c-scene[data-scene="next"]').innerText(), /Manrope \/ Inter/);
    assert.match(await dialog.innerText(), /What changes: the ground and the button colour\./);
    await run.shot('r2-brand-look-compare');
    has(run.asked(), 'POST /customer-apps/');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    run.clean();
  } finally {
    await run.done();
  }
});

test('references: the type that was read, drawn at its weight', { timeout: 180000 }, async () => {
  const run = await signedIn({ name: 'r2-references' });
  try {
    const page = await run.open('g-brand', 'brand');
    await page.getByRole('tab', { name: 'References' }).click();
    const type = page.locator('.r2t-type').first();
    await type.waitFor();
    // the two samples, each in the family and at the weight that were read, with the facts under them
    const heading = type.locator('.r2t-row[data-type="heading"] .r2t-sample');
    assert.equal(await heading.evaluate((el) => getComputedStyle(el).fontWeight), '600');
    assert.match(await heading.evaluate((el) => getComputedStyle(el).fontFamily), /Playfair Display/);
    assert.equal(await type.locator('.r2t-row[data-type="body"] .r2t-sample').evaluate((el) => getComputedStyle(el).fontWeight), '400');
    assert.match(await type.innerText(), /Headings: Playfair Display, 64 px, semibold[\s\S]*Running text: Lora, 18 px, regular/);
    await type.scrollIntoViewIfNeeded();
    await run.shot('r2-brand-references-type');
    run.clean();
  } finally {
    await run.done();
  }
});

test('create for my brand: the two ways in, and an idea that opens the studio on its brief', { timeout: 180000 }, async () => {
  const run = await signedIn({ name: 'r2-create' });
  const { shell } = run;
  try {
    const page = await run.open('g-creative', 'brand-create');
    // the lead-in cards, then eight ideas per studio written from the product's words
    assert.equal(await page.locator('.r2i-way').count(), 2);
    const pictures = page.getByRole('list', { name: 'Ideas for a picture' });
    await pictures.waitFor();
    assert.equal(await pictures.getAttribute('data-ideas'), '8');
    assert.equal(await page.getByRole('list', { name: 'Ideas for a clip' }).getAttribute('data-ideas'), '8');
    assert.match(await pictures.innerText(), /Homepage hero for Harbor Cafe[\s\S]*Feature visual: Order ahead/);
    await run.shot('r2-create-ideas');
    // an idea opens the studio with its brief and its shape already written
    await pictures.locator('[data-idea="email"]').click();
    await shell.waitForSelector('[data-screen="image-generation"]');
    const studio = shell.locator('[data-screen="image-generation"]');
    await studio.getByLabel('Brief').waitFor();
    assert.match(await studio.getByLabel('Brief').inputValue(), /^A wide header banner for Harbor Cafe e-mails: Terrace tables/);
    // the other way in, the canvas, is a page of the website: its door opens that page in the browser (written down here)
    await run.app.evaluate(({ shell: os }) => {
      globalThis.opened = [];
      os.openExternal = async (url) => void globalThis.opened.push(url);
    });
    const back = await run.open('g-creative', 'brand-create');
    await back.locator('.r2i-way[data-way="canvas"]').getByRole('button', { name: 'Open the canvas in your browser' }).click();
    let opened = [];
    for (let i = 0; i < 50 && opened.length === 0; i += 1) {
      await shell.waitForTimeout(100);
      opened = await run.app.evaluate(() => globalThis.opened.splice(0));
    }
    const [canvas] = opened;
    assert.ok(canvas, 'the door opened the browser');
    assert.ok(canvas.startsWith(run.standIn.origin), `the website's own address: ${canvas}`);
    assert.match(canvas, /\/app\/[^/]+\/canvas$/);
    assert.equal(await shell.locator('[data-screen="brand-canvas"]').count(), 0, 'no screen of the app for it');
    run.clean();
  } finally {
    await run.done();
  }
});

test('converts: a template tile says its kind and its ratio, and the tabs count the templates', { timeout: 180000 }, async () => {
  const run = await signedIn({ name: 'r2-converts' });
  try {
    const page = await run.open('g-creative', 'brand-converts');
    const hero = page.locator('.r2x-tile[data-template="hero-clean"]');
    await hero.waitFor();
    assert.match(await hero.innerText(), /Picture[\s\S]*16:9[\s\S]*Clean homepage hero/);
    const reel = page.locator('.r2x-tile[data-template="reel-bold"]');
    assert.match(await reel.innerText(), /Clip[\s\S]*9:16[\s\S]*Bold reel/);
    assert.match(await page.locator('.r2x-tile[data-template="link-preview"]').innerText(), /1\.91:1/);
    // the stand-in's product meets every need, so no tile says one
    assert.equal(await page.locator('.r2x-tile[data-needs]:not([data-needs="0"])').count(), 0);
    const tabs = page.getByRole('tablist', { name: 'Show' });
    assert.match(await tabs.innerText(), /All templates\s*20[\s\S]*Pictures\s*12[\s\S]*Clips\s*8/);
    await run.shot('r2-converts-tiles');
    await page.getByRole('tab', { name: /^Clips/ }).click();
    assert.equal(await page.locator('.r2x-tile').count(), 8);
    assert.equal(await page.locator('.r2x-tile[data-kind="image"]').count(), 0);
    run.clean();
  } finally {
    await run.done();
  }
});
