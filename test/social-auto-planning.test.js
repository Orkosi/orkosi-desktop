'use strict';

/**
 * social-auto-planning.test.js — the pure rules of Social > Settings and Analytics (_social-planning.js): the weekly
 * posting-times editor, the server's tag colours and the words of a tag, the rows of the best-times table, and a
 * number nobody measured never shown as zero.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const model = () => import('../src/renderer/src/orkosi/screens/comms/_social-planning.js');

test('posting times: slots are added Monday-first without doubles, removed, copied from Monday, and compared', async () => {
  const { addSlot, removeSlot, slotsByWeekday, copyToWeekdays, slotsChanged, daysOf } = await model();
  let slots = addSlot([], 0, '18:00');
  slots = addSlot(slots, 1, '09:00');
  slots = addSlot(slots, 1, '09:00');
  slots = addSlot(slots, 1, '9:00'); // not a time: ignored
  slots = addSlot(slots, 9, '10:00'); // not a weekday: ignored
  assert.deepEqual(slots, [
    { weekday: 1, time: '09:00' },
    { weekday: 0, time: '18:00' },
  ]);
  assert.deepEqual(removeSlot(slots, 0, '18:00'), [{ weekday: 1, time: '09:00' }]);
  const week = slotsByWeekday(slots);
  assert.equal(week[0].label, 'Monday');
  assert.deepEqual(week[0].times, ['09:00']);
  assert.deepEqual(week[6].times, ['18:00']);
  const copied = copyToWeekdays(addSlot(slots, 1, '14:00'), 1);
  assert.equal(copied.filter((s) => s.weekday >= 1 && s.weekday <= 5).length, 10);
  assert.ok(copied.some((s) => s.weekday === 0 && s.time === '18:00'));
  assert.equal(slotsChanged(slots, [...slots].reverse()), false);
  assert.equal(slotsChanged(slots, removeSlot(slots, 0, '18:00')), true);
  assert.deepEqual(daysOf('weekdays'), [1, 2, 3, 4, 5]);
  assert.equal(daysOf('all').length, 7);
  assert.deepEqual(daysOf('3'), [3]);
});

test('posting times: the time zones offered hold UTC, this computer and the current one', async () => {
  const { timezoneChoices } = await model();
  const zones = timezoneChoices('Mars/Olympus', 'Europe/Lisbon');
  assert.ok(zones.includes('UTC'));
  assert.ok(zones.includes('Europe/Lisbon'));
  assert.equal(zones[0], 'Mars/Olympus');
});

test('tags: the colours are the server keys with a name, the swatches follow the server, and a name is checked', async () => {
  const { TAG_COLOR_KEYS, tagColorName, tagColorClass, swatchKeys, postCountLabel, deleteTagWords, cleanTagName, tagNameProblem } =
    await model();
  assert.deepEqual(TAG_COLOR_KEYS, ['blue', 'orange', 'green', 'yellow', 'pink', 'red', 'violet', 'grey']);
  assert.equal(tagColorName('violet'), 'Violet');
  assert.equal(tagColorName('teal'), 'Grey');
  assert.equal(tagColorClass('teal'), 'is-grey');
  assert.deepEqual(swatchKeys(['red', 'teal', 'blue']), ['red', 'blue']);
  assert.deepEqual(swatchKeys(null), TAG_COLOR_KEYS);
  assert.equal(postCountLabel(0), 'Not on a post yet');
  assert.equal(postCountLabel(1), 'On 1 post');
  assert.equal(postCountLabel(4), 'On 4 posts');
  assert.match(deleteTagWords(0), /nothing else changes/);
  assert.match(deleteTagWords(1), /the post that carries it/);
  assert.match(deleteTagWords(3), /the 3 posts that carry it/);
  assert.equal(cleanTagName('  Summer   sale '), 'Summer sale');
  assert.match(tagNameProblem(''), /Give the tag a name/);
  assert.match(tagNameProblem('a'.repeat(41)), /at most 40/);
  assert.match(tagNameProblem('beans', [{ id: 1, name: 'Beans' }]), /already have/);
  assert.equal(tagNameProblem('Beans', [{ id: 1, name: 'Beans' }], 1), '');
});

test('analytics: the best times answer becomes rows per platform and weekday, in any shape the server has answered', async () => {
  const { bestTimeRows } = await model();
  const rows = bestTimeRows({
    source: 'heuristic',
    platforms: [
      {
        platform: 'instagram',
        slots: [
          { weekday: 'mon', times: ['11:00', '14:00'] },
          { weekday: 'tue', times: [] },
        ],
      },
    ],
  });
  assert.deepEqual(rows, [{ platform: 'instagram', day: 'Mon', times: ['11:00', '14:00'] }]);
  assert.deepEqual(bestTimeRows([{ platform: 'x', day: 2, hour: 9 }]), [{ platform: 'x', day: 'Tue', times: ['09:00'] }]);
  assert.deepEqual(bestTimeRows(null), []);
});

test('analytics: a number nobody measured is null, not zero, and the skipped accounts of a sync are counted', async () => {
  const { measured, unsupportedOf } = await model();
  assert.equal(measured([{ latest: null }, { latest: { followers: null } }], 'followers'), null);
  assert.equal(measured([{ latest: { followers: 0 } }], 'followers'), 0);
  assert.equal(measured([{ latest: { reach: 10 } }, { latest: { reach: 5 } }], 'reach'), 15);
  assert.equal(unsupportedOf({ results: [{ ok: true }] }), null);
  assert.deepEqual(unsupportedOf({ results: [{ ok: false, unsupported: true, error: 'No numbers for a person.' }] }), {
    count: 1,
    reason: 'No numbers for a person.',
  });
});
