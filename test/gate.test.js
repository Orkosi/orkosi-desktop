'use strict';

/**
 * gate.test.js — a product's checks run on this computer the way Orkosi's build container runs them (gate.js): its
 * three settings, the client built before the browser check, a Playwright `test:e2e` on one Chromium project. Run
 * plainly, the template's browser tests walk three screen sizes and fail in tests the container never runs: the
 * person was told of seven failures that were not theirs, and their coding tool was sent to fix them
 * (Pitchlane on dev, 24 December 2026). npm is a stand-in script here, so the tests are quick and spend nothing.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { GATE_ENV, browserArgs, gateSteps, commandOf, gateEnvWords } = require('../src/main/gate');
const { createCheckRuns, planOf, failuresMessage } = require('../src/main/own-checks');
const { briefOf, declaredChecks } = require('../src/main/brief');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-gate-')));
const write = (file, text) => (fs.mkdirSync(path.dirname(file), { recursive: true }), fs.writeFileSync(file, text));
const json = (file, value) => write(file, JSON.stringify(value, null, 2));

const SHAPE = ['--', '--project=chromium', '--retries=0', '--reporter=line'];
const RUNNER = "const { spawnSync } = require('node:child_process')\n// runs @playwright/test\nconst args = process.argv.slice(2)\n";
const CONFIG = "export default {\n  projects: [\n    { name: 'chromium', use: {} },\n    { name: 'mobile-chrome', use: {} },\n  ],\n}\n";

/** A folder laid out like a product of the SaaS template: checks at the root, a client that builds, browser tests. */
function template({
  ciMirror = ['.:lint', 'client:test', '.:test:e2e'],
  e2e = 'node scripts/e2e-run.js',
  client = { test: 'true', build: 'true' },
} = {}) {
  const root = tmp();
  json(path.join(root, 'package.json'), { name: 'p', scripts: { lint: 'true', 'test:e2e': e2e }, orkosi: { ciMirror } });
  write(path.join(root, 'scripts', 'e2e-run.js'), RUNNER);
  write(path.join(root, 'playwright.config.js'), CONFIG);
  if (client) json(path.join(root, 'client', 'package.json'), { name: 'c', scripts: client });
  return root;
}

test('the steps of a template product: the declared checks in their order, the client built before the browser check', () => {
  const root = template();
  assert.deepEqual(gateSteps(root, declaredChecks(root)), [
    { dir: '.', script: 'lint', more: [] },
    { dir: 'client', script: 'test', more: [] },
    { dir: 'client', script: 'build', more: [], added: true },
    { dir: '.', script: 'test:e2e', more: SHAPE },
  ]);
  assert.deepEqual(
    planOf(root, declaredChecks(root)).map((i) => [i.key, i.added]),
    [
      ['check:.:lint', false],
      ['check:client:test', false],
      ['check:client:build', true],
      ['check:.:test:e2e', false],
    ],
  );
  assert.equal(commandOf({ script: 'test:e2e', more: SHAPE }), 'npm run test:e2e -- --project=chromium --retries=0 --reporter=line');
  assert.equal(commandOf({ script: 'lint' }), 'npm run lint');
  assert.equal(gateEnvWords(), 'CI=true, NODE_ENV=test and ORKOSI_CI_MIRROR=1');
});

test('the build is not added twice, not without a build script, and goes last when there is no browser check', () => {
  let root = template({ ciMirror: ['client:build', '.:test:e2e'] });
  assert.deepEqual(
    gateSteps(root, declaredChecks(root)).map((s) => [s.dir, s.script, Boolean(s.added)]),
    [
      ['client', 'build', false],
      ['.', 'test:e2e', false],
    ],
  );
  root = template({ client: { test: 'true' } });
  assert.equal(
    gateSteps(root, declaredChecks(root)).some((s) => s.script === 'build'),
    false,
  );
  root = template({ client: null });
  assert.equal(
    gateSteps(root, declaredChecks(root)).some((s) => s.script === 'build'),
    false,
  );
  root = template({ ciMirror: ['.:lint'] });
  assert.deepEqual(
    gateSteps(root, declaredChecks(root)).map((s) => `${s.dir}:${s.script}`),
    ['.:lint', 'client:build'],
  );
  // a repository that declares nothing gets nothing: this app runs only what the list names, and what follows from it
  assert.deepEqual(gateSteps(template({ ciMirror: [] }), []), []);
});

test("the browser check's words: Playwright only, the Chromium project only when the configuration names it", () => {
  let root = template();
  assert.deepEqual(browserArgs(root, 'test:e2e'), SHAPE);
  assert.deepEqual(browserArgs(root, 'lint'), [], 'only the browser check');
  assert.deepEqual(browserArgs(template({ e2e: 'playwright test' }), 'test:e2e'), SHAPE);
  assert.deepEqual(browserArgs(template({ e2e: 'cypress run' }), 'test:e2e'), [], 'another runner is left as it is');
  // a runner of the template's name that does not hand its arguments on is left as it is
  root = template();
  write(path.join(root, 'scripts', 'e2e-run.js'), "require('@playwright/test')\n");
  assert.deepEqual(browserArgs(root, 'test:e2e'), []);
  // no project of that name: Playwright would refuse the option
  root = template();
  write(path.join(root, 'playwright.config.js'), "export default { projects: [{ name: 'desktop', use: {} }] }\n");
  assert.deepEqual(browserArgs(root, 'test:e2e'), ['--', '--retries=0', '--reporter=line']);
  // a project named only in a comment is not a project
  write(path.join(root, 'playwright.config.js'), "export default {\n  // { name: 'chromium' }\n}\n");
  assert.deepEqual(browserArgs(root, 'test:e2e'), ['--', '--retries=0', '--reporter=line']);
  root = template();
  fs.rmSync(path.join(root, 'playwright.config.js'));
  write(path.join(root, 'playwright.config.ts'), CONFIG);
  assert.deepEqual(browserArgs(root, 'test:e2e'), SHAPE, 'a TypeScript configuration is read too');
});

// a stand-in npm that hands the words after the script on, as npm does
const FAKE_NPM = `#!/bin/sh
case "$1" in
  run)
    script="$2"; shift 2; [ "$1" = "--" ] && shift
    cmd=$("${process.execPath}" -e 'console.log(require(process.cwd()+"/package.json").scripts[process.argv[1]]||"")' "$script")
    [ -n "$cmd" ] || { echo "npm error Missing script: $script" >&2; exit 1; }
    PATH="${path.dirname(process.execPath)}:$PATH" exec sh -c "$cmd \\"\\$@\\"" sh "$@";;
  ci|install) echo "installed with mirror=\${ORKOSI_CI_MIRROR:-unset}"; mkdir -p node_modules; exit 0;;
esac
exit 2
`;
const says = `"${process.execPath}" -e 'console.log([process.env.CI, process.env.NODE_ENV, process.env.ORKOSI_CI_MIRROR, ...process.argv.slice(1)].join(" "))'`;

function runsOver(root) {
  const bin = path.join(tmp(), 'bin');
  write(path.join(bin, 'npm'), FAKE_NPM);
  fs.chmodSync(path.join(bin, 'npm'), 0o755);
  return createCheckRuns({
    workspaces: { byId: () => ({ id: 'w1', kind: 'task', dir: root, taskId: 1 }) },
    env: async () => ({ PATH: [bin, path.dirname(process.execPath), '/usr/bin', '/bin'].join(path.delimiter), NODE_ENV: 'production' }),
    emit: () => {},
    timeLimit: 60_000,
  });
}

// (the stand-in npm below is a POSIX shell script: on Windows, where npm is a .cmd run by the command interpreter,
// these two runs cannot happen; the real npm there is checked by the Windows runner's real-app suites)
const needsSh = { skip: process.platform === 'win32' && 'the stand-in npm is a POSIX shell script, which Windows cannot run' };

test('each check runs with the three settings of the builder and its own words; an install keeps this computer’s', needsSh, async () => {
  const root = template({ client: { test: says, build: says } });
  json(path.join(root, 'package.json'), {
    name: 'p',
    scripts: { lint: says, 'test:e2e': `${says} scripts/e2e-run.js` },
    orkosi: { ciMirror: ['.:lint', 'client:test', '.:test:e2e'] },
  });
  json(path.join(root, 'client', 'package.json'), { name: 'c', dependencies: { left: '1.0.0' }, scripts: { test: says, build: says } });
  const runs = runsOver(root);
  const run = await (runs.start('w1'), runs.finished('w1'));
  assert.deepEqual(
    run.items.map((i) => [i.key, i.state, i.tail.join('|')]),
    [
      ['check:.:lint', 'passed', 'true test 1'],
      ['install:client', 'passed', 'installed with mirror=unset'],
      ['check:client:test', 'passed', 'true test 1'],
      ['check:client:build', 'passed', 'true test 1'],
      ['check:.:test:e2e', 'passed', 'true test 1 scripts/e2e-run.js --project=chromium --retries=0 --reporter=line'],
    ],
  );
  assert.equal(run.words, '4 of 4 passed', 'the build is a check of its own');
  assert.deepEqual({ ...GATE_ENV }, { CI: 'true', NODE_ENV: 'test', ORKOSI_CI_MIRROR: '1' });
});

test(
  'a client that does not build: the browser check is not run on an older build, and the tool is told the real commands',
  needsSh,
  async () => {
    const root = template({
      client: { test: 'true', build: `"${process.execPath}" -e 'console.error("Module not found: ./Search"); process.exit(1)'` },
    });
    const runs = runsOver(root);
    const run = await (runs.start('w1'), runs.finished('w1'));
    assert.deepEqual(
      run.items.map((i) => [i.key, i.state]),
      [
        ['check:.:lint', 'passed'],
        ['check:client:test', 'passed'],
        ['check:client:build', 'failed'],
        ['check:.:test:e2e', 'could_not_run'],
      ],
    );
    assert.equal(run.items[3].words, 'the client did not build.');
    const message = runs.message('w1');
    assert.match(message, /this one failed: `npm run build` in client\./);
    assert.match(message, /with CI=true, NODE_ENV=test and ORKOSI_CI_MIRROR=1 set: set the same three when you run them again\./);
    assert.match(message, /--- npm run build \(client\) ---\nModule not found: \.\/Search/);
    // a failed browser check is named with the words it ran with, so the tool runs the same thing again
    const browser = failuresMessage({
      items: [{ kind: 'check', dir: '.', script: 'test:e2e', more: SHAPE, state: 'failed', code: 1, tail: ['1 failed'] }],
    });
    assert.match(browser, /`npm run test:e2e -- --project=chromium --retries=0 --reporter=line` at the root/);
    assert.match(browser, /--- npm run test:e2e -- --project=chromium --retries=0 --reporter=line \(the root\) ---/);
  },
);

test('the brief names each check as the builder runs it, and the three settings', () => {
  const root = template();
  const text = briefOf({ task: { id: 1, title: 'T' }, branches: {} }, gateSteps(root, declaredChecks(root)));
  assert.match(text, /- `npm run lint` at the root of the repository\n- `npm run test` in `client`\n- `npm run build` in `client`\n/);
  assert.match(text, /- `npm run test:e2e -- --project=chromium --retries=0 --reporter=line` at the root of the repository\n/);
  assert.match(text, /Orkosi's builder sets CI=true, NODE_ENV=test and ORKOSI_CI_MIRROR=1 when it runs them: set the same three/);
  // a product that declares no check is told nothing about settings
  assert.doesNotMatch(briefOf({ task: { id: 1, title: 'T' }, branches: {} }, []), /ORKOSI_CI_MIRROR/);
});
