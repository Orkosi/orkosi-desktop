'use strict';

/**
 * awake.test.js — the computer is kept awake only while it is asked for and a coding tool works, and the hold is
 * given back at once when either ends. Electron's blocker is a stand-in that counts.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { createAwake } = require('../src/main/awake');

test('held while a coding tool works and Settings asks for it; given back the moment either ends', () => {
  const started = new Set();
  const log = [];
  let next = 0;
  const blocker = {
    start(type) {
      next += 1;
      started.add(next);
      log.push(`start ${type}`);
      return next;
    },
    stop(id) {
      started.delete(id);
      log.push('stop');
    },
    isStarted: (id) => started.has(id),
  };
  let wanted = false;
  let working = 0;
  const awake = createAwake({ blocker, wanted: () => wanted, working: () => working });

  working = 2;
  assert.equal(awake.look(), false, 'never without the person asking for it');
  wanted = true;
  assert.equal(awake.look(), true);
  assert.equal(awake.look(), true);
  assert.deepEqual(log, ['start prevent-app-suspension'], 'one hold, however often it is looked at');
  working = 0; // the tools wait for the person, or ended
  assert.equal(awake.look(), false);
  assert.equal(started.size, 0);
  working = 1;
  awake.look();
  wanted = false; // the switch is turned off while a tool works
  assert.equal(awake.look(), false);
  assert.equal(started.size, 0);
  // the app quits while it holds: given back; and a hold the system took back already is no error
  wanted = true;
  awake.look();
  started.clear();
  awake.stop();
  assert.equal(awake.held(), false);
  assert.deepEqual(log, ['start prevent-app-suspension', 'stop', 'start prevent-app-suspension', 'stop', 'start prevent-app-suspension']);
});
