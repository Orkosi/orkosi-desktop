const test = require('node:test');
const assert = require('node:assert/strict');

test('places: a new place follows the one in front, the arrows move, a move keeps no place on its way', async () => {
  const { startPlaces, seen, moved, settled, canBack, canForward, MOST } = await import('../src/renderer/src/places.js');
  const home = { tab: 'orkosi', page: 'home', params: {} };
  const tasks = { tab: 'orkosi', page: 'tasks', params: {} };
  const folder = { tab: 'build', folder: 'w1' };
  let h = startPlaces();
  assert.equal(canBack(h), false);
  h = seen(h, home);
  h = seen(h, home);
  assert.equal(h.list.length, 1, 'the same place twice is one place');
  h = seen(seen(h, tasks), folder);
  assert.deepEqual([h.list.length, h.at, canBack(h), canForward(h)], [3, 2, true, false]);

  // back to the tasks: the app passes through "the work with no folder" on its way and that is not kept
  h = moved(h, -1);
  assert.deepEqual(h.to, tasks);
  h = seen(h, { tab: 'orkosi', page: 'home', params: {} });
  assert.equal(h.list.length, 3);
  assert.ok(h.to, 'still on its way');
  h = seen(h, tasks);
  assert.deepEqual([h.to, h.at, canBack(h), canForward(h)], [null, 1, true, true]);

  // forward again, then a new place from the middle drops what was ahead
  h = seen(moved(h, 1), folder);
  assert.equal(h.at, 2);
  h = seen(moved(h, -1), tasks);
  h = seen(moved(h, -1), home);
  h = seen(h, { tab: 'settings' });
  assert.deepEqual(h.list, [home, { tab: 'settings' }]);
  assert.equal(canForward(h), false);

  // nowhere to go: the same history; a move that never arrives is let go and places are kept again
  assert.equal(moved(h, 1), h);
  const stuck = moved(h, -1);
  assert.deepEqual(seen(stuck, folder).list, h.list);
  assert.equal(seen(settled(stuck), folder).list.length, 2, 'a new place after the one gone back to');
  assert.equal(seen(h, null), h);

  // the list has an end
  let long = startPlaces();
  for (let i = 0; i < MOST + 20; i += 1) long = seen(long, { tab: 'build', folder: `w${i}` });
  assert.deepEqual([long.list.length, long.at], [MOST, MOST - 1]);
});
