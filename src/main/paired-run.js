'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { fork } = require('node:child_process');
const { childEnv, which } = require('./shell-env');

const runner = __dirname.includes('app.asar' + path.sep)
  ? path.join(process.resourcesPath, 'pty-host', 'paired-test.js')
  : path.join(__dirname, '..', 'daemon', 'paired-test.js');

const stopWarning = 'Could not confirm the tests stopped. Check the project on this computer.';
async function stopTest(pair) {
  const run = pair.child;
  if (!run) return true;
  if (!run.stopping) {
    run.stopping = new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), 3500);
      run.stopped = (ok) => {
        clearTimeout(timer);
        resolve(ok);
      };
      if (!run.worker.connected) return;
      run.worker.send('stop', () => {
        /* only a confirmed exit counts */
      });
    }).finally(() => {
      run.stopping = null;
    });
  }
  const stopped = await run.stopping;
  if (!stopped) pair.warning = stopWarning;
  return stopped;
}

async function startTest(pair, valid) {
  if (pair.child) return 'Tests are already running.';
  const source = await childEnv();
  const npm = which('npm', source.PATH);
  if (!npm || !fs.existsSync(path.join(pair.dir, 'package.json'))) return 'This folder needs a package.json and npm to run tests.';
  const env = { ELECTRON_RUN_AS_NODE: '1', CI: 'true', NO_COLOR: '1', npm_config_update_notifier: 'false' };
  for (const key of ['PATH', 'HOME', 'USERPROFILE', 'SystemRoot', 'TEMP', 'TMP', 'TMPDIR', 'APPDATA', 'LOCALAPPDATA', 'PATHEXT', 'LANG']) {
    if (source[key]) env[key] = source[key];
  }
  if (!valid()) return 'Connection closed.';
  // Windows ties ordinary children to the parent's job. Keep the supervisor alive long enough to terminate
  // the npm process tree on IPC disconnect even if the desktop itself is forcibly closed.
  const worker = fork(runner, [npm], {
    cwd: pair.dir,
    env,
    execArgv: [],
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    windowsHide: true,
    detached: process.platform === 'win32',
  });
  const run = { worker };
  pair.child = run;
  pair.warning = null;
  pair.output = 'Running npm test…\n';
  const collect = (chunk) => {
    if (pair.child === run) pair.output = (pair.output + chunk).slice(-16000);
  };
  worker.stdout.on('data', collect);
  worker.stderr.on('data', collect);
  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      void stopTest(pair);
      resolve('The test runner did not start in time.');
    }, 5000);
    worker.on('message', (message) => {
      if (message === 'started') {
        clearTimeout(timeout);
        resolve('Tests started. Choose Test output to read their latest lines.');
      }
      if (message === 'failed') run.stopped?.(false);
    });
    worker.on('error', () => {
      /* wait for close, including failed spawn */
    });
    worker.once('close', (code) => {
      clearTimeout(timeout);
      const message = new Map([
        [0, 'Tests passed.'],
        [5, 'Tests ended without passing.'],
        [2, 'Could not start npm.'],
        [4, 'Tests stopped.'],
      ]).get(code);
      if (pair.child === run) {
        pair.child = null;
        pair.warning = message ? null : stopWarning;
        pair.output += '\n' + (message || stopWarning);
      }
      run.stopped?.(!!message);
      resolve(message || stopWarning);
    });
  });
}
module.exports = { startTest, stopTest, stopWarning };
