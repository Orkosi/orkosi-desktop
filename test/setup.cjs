'use strict';

// setup.cjs — loaded before every unit test file (`npm test`: node --test --require ./test/setup.cjs): the test run
// holds its own git settings, whatever this computer's are (git-isolation.cjs).
require('./git-isolation.cjs').isolateGit();
