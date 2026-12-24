'use strict';

/**
 * format.test.js — the words for numbers of every screen (orkosi/format.js): the one money formatter (the plain
 * sign, the account's currency when an amount has none, rounded for a scale), the one counter shape "33 of 4,000",
 * a share with no stray decimal, and a count.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/format.js');

test('money: the plain sign, cents to units, rounded for a scale, a dash for nothing', async () => {
  const { fmt } = await load();
  assert.equal(fmt.money(1290, 'EUR'), '€12.90');
  assert.equal(fmt.money(2000, 'USD'), '$20.00');
  assert.equal(fmt.money(2000, 'usd', { round: true }), '$20');
  assert.equal(fmt.money(28320, 'eur', { round: true }), '€283');
  assert.equal(fmt.money(null, 'EUR'), '—');
  assert.equal(fmt.money('', 'EUR'), '—');
  assert.equal(fmt.money('x', 'EUR'), '—');
  assert.equal(fmt.money(0, 'EUR'), '€0.00');
  assert.ok(!fmt.money(2000, 'USD').includes('US$'), 'never "US$"');
});

test('an amount without a currency is written in the account’s, never in dollars by habit', async () => {
  const { fmt, setCurrency } = await load();
  assert.equal(fmt.currency, 'USD');
  setCurrency('eur');
  assert.equal(fmt.currency, 'EUR');
  assert.equal(fmt.money(29400), '€294.00');
  assert.equal(fmt.money(29400, undefined), '€294.00');
  assert.equal(fmt.money(29400, null, { round: true }), '€294');
  assert.equal(fmt.money(4900, 'GBP'), '£49.00', 'an amount with its own currency keeps it');
  setCurrency('not a code');
  assert.equal(fmt.currency, 'USD');
  setCurrency(undefined);
  assert.equal(fmt.money(29400), '$294.00');
});

test('a counter has one shape: "33 of 4,000"', async () => {
  const { fmt } = await load();
  assert.equal(fmt.of(33, 4000), '33 of 4,000');
  assert.equal(fmt.of(0, 63206), '0 of 63,206');
  assert.equal(fmt.of(36, 8000), '36 of 8,000');
  assert.equal(fmt.of(0, 80), '0 of 80');
  assert.equal(fmt.of(4, 6), '4 of 6');
  assert.equal(fmt.of(12, null), '12', 'no limit: the count alone');
  assert.equal(fmt.of(12, 0), '12 of 0');
  assert.equal(fmt.of(null, 80), '0 of 80');
});

test('a share: one format, no decimal on a whole number', async () => {
  const { fmt } = await load();
  assert.equal(fmt.pct(0), '0%');
  assert.equal(fmt.pct(0.25), '25%');
  assert.equal(fmt.pct(0.025), '2.5%');
  assert.equal(fmt.pct(0.02), '2%');
  assert.equal(fmt.pct(0.124), '12%');
  assert.equal(fmt.pct(12.4, true), '12%');
  assert.equal(fmt.pct(0, true), '0%');
  assert.equal(fmt.pct(null), '—');
});

test('a count and words', async () => {
  const { fmt } = await load();
  assert.equal(fmt.num(12480), '12,480');
  assert.equal(fmt.num(1200000, true), '1.2M');
  assert.equal(fmt.num(null), '—');
  assert.equal(fmt.words('in_progress'), 'In progress');
  assert.equal(fmt.words('manual'), 'Manual');
});
