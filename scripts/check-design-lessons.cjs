'use strict';

// Check byte parity against the platform checkout, including the selector and all the lesson data.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = process.argv[2];
if (!root) throw new Error('Pass the path to the Orkosi repository.');
const source = fs.readFileSync(path.join(root, 'infra/docker/worker/design-lessons.cjs'));
const local = fs.readFileSync(path.join(__dirname, '../src/main/design-lessons.cjs'));
assert.ok(source.equals(local), 'Sync infra/docker/worker/design-lessons.cjs into src/main before shipping Desktop.');
for (const name of ['automatic-guidance.cjs', 'visible-guidance.cjs', 'visitor-intent.cjs', 'visitor-steps.cjs']) {
  assert.ok(
    fs.readFileSync(path.join(root, 'infra/docker/worker', name)).equals(fs.readFileSync(path.join(__dirname, '../src/main', name))),
    name + ' differs from the worker',
  );
}
console.log('Desktop selector and lessons match Orkosi.');

// Exercise every supported label combination at the two native handoff boundaries.
// This is a context and completeness check. Natural-language routing has separate tests.
const { types, selectLessons, parseContext } = require('../src/main/design-lessons.cjs');
const { briefFiles } = require('../src/main/brief');
const { providerMessage } = require('../src/main/ui-guidance');
let checked = 0;
let maxLength = 0;
for (const { id: typeId, roles, surfaces } of types) {
  for (const role of roles)
    for (const surface of surfaces) {
      const context = { typeId, role, surface };
      const { brief } = selectLessons(context);
      assert.deepEqual(parseContext(brief), context);
      const task = briefFiles({
        task: { title: 'Move it below the total' },
        brief: { sections: [{ id: 'design_lessons', body: brief }] },
      })[0].text;
      assert.equal(task.split(brief).length, 2);
      const edit = providerMessage('codex', 'Move it below the total', { uiWork: context });
      assert.ok(edit.endsWith(brief));
      assert.equal(edit.split('Design lessons (v1)').length, 2);
      maxLength = Math.max(maxLength, brief.length);
      checked++;
    }
}
console.log(checked, 'type, role and surface combinations passed. Longest lesson in characters', maxLength);
