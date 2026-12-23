'use strict';

/**
 * r2-brand-everywhere-model.test.js — the "Your brand, everywhere" tiles: which showcase piece is the product's own,
 * the ink that reads on the kit's colour, how a piece fits its tile, and the kit tile's badges.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/brand/r2-brand-everywhere-model.js');

test("the product's own piece: with a picture and not drawn from the kit itself", async () => {
  const { ownPiece, TOOLS } = await load();
  const made = { kind: 'image', src: '/api/x.webp', source: 'generated', width: 1600, height: 900 };
  assert.deepEqual(ownPiece({ image: made }, 'image'), made);
  assert.equal(ownPiece({ image: { ...made, source: 'kit' } }, 'image'), null, 'a social card is not what the tool makes');
  assert.equal(ownPiece({ image: { ...made, src: '' } }, 'image'), null);
  assert.equal(ownPiece({ image: null }, 'image'), null);
  assert.equal(ownPiece(null, 'video'), null);
  assert.deepEqual(
    TOOLS.map((t) => t.id),
    ['converts', 'image', 'video'],
  );
});

test('the ink on a colour, and how a piece fits', async () => {
  const { inkFor, fitOfPiece } = await load();
  assert.equal(inkFor('#0B4F6C'), '#ffffff');
  assert.equal(inkFor('#F4EFE6'), '#111111');
  assert.equal(inkFor('#ffffff'), '#111111');
  assert.equal(inkFor('#000000'), '#ffffff');
  assert.equal(inkFor('red'), '');
  assert.equal(inkFor(null), '');
  assert.equal(fitOfPiece({ width: 1600, height: 900 }), 'cover');
  assert.equal(fitOfPiece({ width: 1080, height: 1080 }), 'contain');
  assert.equal(fitOfPiece({ width: 1080, height: 1920 }), 'contain');
  assert.equal(fitOfPiece({}), 'cover');
});

test("the kit tile's badges: colour, heading face, social look, each only when known", async () => {
  const { kitBadges } = await load();
  assert.deepEqual(kitBadges({ colors: { primary: '#0b4f6c' }, typography: { heading: 'Fraunces' }, social: { label: 'Logo lockup' } }), [
    { id: 'primary', words: '#0B4F6C', colour: '#0b4f6c' },
    { id: 'heading', words: 'Fraunces' },
    { id: 'look', words: 'Logo lockup' },
  ]);
  assert.deepEqual(kitBadges({ colors: { primary: 'blue' }, font: 'Inter' }), [{ id: 'heading', words: 'Inter' }]);
  assert.deepEqual(kitBadges(null), []);
});
