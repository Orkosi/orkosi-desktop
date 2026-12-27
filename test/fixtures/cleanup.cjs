'use strict';

const fs = require('node:fs');

// On Windows ConPTY can keep the working directory open briefly even after both
// the shell and its host have exited. Retry removal and surface any lasting error.
function removeFixture(dir) {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

module.exports = { removeFixture };
