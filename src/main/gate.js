'use strict';

/**
 * gate.js — how Orkosi's build container runs the checks a product declares, so that a task built on this computer
 * is checked the same way and a red here is a red there.
 *
 * The container (infra/docker/worker of the platform) does three things this file repeats:
 *   - every check runs with CI=true, NODE_ENV=test and ORKOSI_CI_MIRROR=1 (a product's scripts read the last one:
 *     the template's browser tests then run on one Chromium project against the built client, with no database);
 *   - the client is built once before the checks (`npm run build` in client/), so the browser check tests this
 *     tree and not an older build, and a build that fails is a red of its own;
 *   - a Playwright `test:e2e` is run as one Chromium project, with no retries and the line reporter, whatever the
 *     product's own configuration says.
 *
 * Run plainly, the same `npm run test:e2e` walks three screen sizes and fails in tests the container never runs:
 * the person is then told of failures that are not theirs and their coding tool is sent to fix them.
 */

const fs = require('node:fs');
const path = require('node:path');

/** What the container sets for every check. */
const GATE_ENV = Object.freeze({ CI: 'true', NODE_ENV: 'test', ORKOSI_CI_MIRROR: '1' });
const BROWSER_SCRIPT = 'test:e2e';
const BUILD = Object.freeze({ dir: 'client', script: 'build' });

const textOf = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};
const scriptsOf = (dir) => {
  try {
    const scripts = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))?.scripts;
    return scripts && typeof scripts === 'object' ? scripts : {};
  } catch {
    return {};
  }
};

/**
 * The words that follow `npm run test:e2e` when the script is Playwright's (`playwright test`, or the template's
 * scripts/e2e-run.js, which hands its arguments on): `--project=chromium` only when the configuration declares a
 * project of that name (an unknown project is an error in Playwright). Nothing for any other script or runner.
 * @param {string} cwd where the check runs @param {string} script
 * @returns {string[]}
 */
function browserArgs(cwd, script) {
  if (script !== BROWSER_SCRIPT) return [];
  const command = String(scriptsOf(cwd)[script] || '');
  if (!command.includes('playwright test')) {
    if (!command.includes('scripts/e2e-run.js')) return [];
    const runner = textOf(path.join(cwd, 'scripts', 'e2e-run.js'));
    if (!runner.includes('@playwright/test') || !runner.includes('process.argv.slice(2)')) return [];
  }
  const config = ['js', 'mjs', 'cjs', 'ts'].map((ext) => textOf(path.join(cwd, `playwright.config.${ext}`))).find(Boolean) || '';
  const chromium = /^[^/#*\n]*name:\s*['"]chromium['"]/m.test(config);
  return ['--', ...(chromium ? ['--project=chromium'] : []), '--retries=0', '--reporter=line'];
}

/**
 * The checks of a task folder as the container runs them: the declared ones in their order, each with the words
 * that follow its command (`more`), and the client's build placed before the first browser check (at the end when
 * there is none). The build is left out when the client has no build script or the list already names it.
 * @param {string} root the folder of the task
 * @param {{ dir: string, script: string }[]} declared the checks the repository declares
 * @returns {{ dir: string, script: string, more: string[], added?: boolean }[]}
 */
function gateSteps(root, declared) {
  const steps = (declared || []).map((c) => ({ dir: c.dir, script: c.script, more: browserArgs(path.resolve(root, c.dir), c.script) }));
  if (!steps.length) return steps;
  const named = steps.some((s) => s.dir === BUILD.dir && s.script === BUILD.script);
  if (!named && typeof scriptsOf(path.join(root, BUILD.dir))[BUILD.script] === 'string') {
    const at = steps.findIndex((s) => s.script === BROWSER_SCRIPT);
    steps.splice(at < 0 ? steps.length : at, 0, { ...BUILD, more: [], added: true });
  }
  return steps;
}

/** A step's command as a person would type it: "npm run test:e2e -- --project=chromium --retries=0 --reporter=line". */
const commandOf = (step) => ['npm', 'run', step.script, ...(step.more || [])].join(' ');

/** "CI=true, NODE_ENV=test and ORKOSI_CI_MIRROR=1" */
const gateEnvWords = () => {
  const pairs = Object.entries(GATE_ENV).map(([name, value]) => `${name}=${value}`);
  return `${pairs.slice(0, -1).join(', ')} and ${pairs[pairs.length - 1]}`;
};

module.exports = { GATE_ENV, BROWSER_SCRIPT, browserArgs, gateSteps, commandOf, gateEnvWords };
