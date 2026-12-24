'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { nextTerminalTitle } = require('../src/main/terminal-names');

test('a second terminal is "Terminal 2", and a closed number is taken again', () => {
  assert.equal(nextTerminalTitle([]), 'Terminal');
  assert.equal(nextTerminalTitle(['Claude Code']), 'Terminal', 'a coding tool is not a terminal by name');
  assert.equal(nextTerminalTitle(['Terminal']), 'Terminal 2');
  assert.equal(nextTerminalTitle(['Terminal', 'Terminal 2']), 'Terminal 3');
  assert.equal(nextTerminalTitle(['Terminal 2', 'Terminal 3']), 'Terminal', 'the first name freed is the next one');
  assert.equal(nextTerminalTitle(['Terminal', 'Terminal 3']), 'Terminal 2');
  assert.equal(nextTerminalTitle([' Terminal ', null]), 'Terminal 2');
});
