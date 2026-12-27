'use strict';

// Run against an Orkosi checkout when updating Desktop's offline copy. No network or provider access.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { defaults } = require('../src/main/ui-guidance');
const root = process.argv[2];
if (!root) throw new Error('Pass the path to the Orkosi repository.');
const canonical = fs.readFileSync(path.join(root, 'infra/config/ui-defaults.md'), 'utf8').replace(/\r\n/g, '\n').trim();
assert.equal(defaults(), canonical, 'Desktop UI defaults differ from Orkosi. Sync the source file and its pinned digest.');
console.log(canonical.split('\n')[0], 'matches Orkosi.');
