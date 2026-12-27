'use strict';

// This process owns exactly one approved npm test. Its private IPC pipe is also
// a lifeline. Even a main-process crash closes the pipe and ends the run.
// Never accept arguments or terminal input over that pipe.
const { spawn } = require('node:child_process');
const path = require('node:path');
const { groupExited } = require('./paired-group');
const windows = process.platform === 'win32';
const tool = (name) => path.join(process.env.SystemRoot, 'System32', name);
const npm = process.argv[2];
if (!process.connected || !npm || !path.isAbsolute(npm)) process.exit(2);

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const opts = { env, windowsHide: true, stdio: ['ignore', 'inherit', 'inherit'] };
// On Windows npm is a .cmd, which only the command interpreter runs. The whole command is handed to it verbatim, in
// the one form cmd.exe reads with /s: the outer quotes are taken off, the quoted path inside survives a space in it.
// (Left to Node, an argument with spaces and quotes is quoted again, with backslashes cmd.exe does not understand.)
const tests = windows
  ? spawn(tool('cmd.exe'), ['/d', '/s', '/c', `""${npm}" test --ignore-scripts"`], { ...opts, windowsVerbatimArguments: true })
  : spawn(npm, ['test', '--ignore-scripts'], { ...opts, detached: true });

// Distinct completion codes keep a supervisor crash separate from a test
// failure, which is an ordinary, confirmed exit.
let stopping = false;
let closed = false;
let treePending = false;
let treeFailed = false;
function send(message) {
  if (process.connected)
    process.send(message, (error) => {
      if (error) stop();
    });
}
async function confirmed() {
  if (!closed || treePending) return;
  if (treeFailed) process.exit(3);
  if (!windows && !(await groupExited(tests.pid))) process.exit(3);
  process.exit(stopping ? 4 : tests.exitCode === 0 ? 0 : 5);
}
function stop() {
  if (!tests.pid || closed || treePending) return;
  stopping = true;
  if (!windows) {
    try {
      process.kill(-tests.pid, 'SIGKILL');
    } catch (error) {
      if (error.code !== 'ESRCH') send('failed');
    }
    return;
  }
  treePending = true;
  const kill = spawn(tool('taskkill.exe'), ['/pid', String(tests.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  kill.on('error', () => {
    /* close also fires on a failed spawn */
  });
  kill.once('close', (code) => {
    treePending = false;
    treeFailed = code !== 0;
    if (treeFailed) send('failed');
    confirmed();
  });
}

tests.once('spawn', () => send('started'));
tests.once('error', () => process.exit(2));
tests.once('close', () => {
  closed = true;
  confirmed();
});
process.on('message', (message) => {
  if (message === 'stop') stop();
});
process.once('disconnect', stop);
// If the Windows parent is terminated abruptly its IPC channel can remain open while a descendant still
// has a handle. Watch the original pid as well. This check can only stop this supervisor's own child tree.
if (windows) {
  const parent = process.ppid;
  setInterval(() => {
    try {
      process.kill(parent, 0);
    } catch (error) {
      if (error.code === 'ESRCH') stop();
    }
  }, 250).unref();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
setTimeout(stop, 15 * 60 * 1000).unref();
