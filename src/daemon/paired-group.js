'use strict';

const { setTimeout: delay } = require('node:timers/promises');

// Called after npm itself has closed. A negative PID addresses its whole
// process group. Darwin can report EPERM while the last member is being
// reaped. That is neither proof of exit nor a reason to abandon verification.
// Only ESRCH confirms the group is gone. Never retry a signal against a PID
// that may have been reused while we waited.
async function groupExited(pid, kill = process.kill, wait = delay) {
  for (let attempt = 0; attempt <= 50; attempt++) {
    try {
      kill(-pid, 0);
      if (attempt === 0) kill(-pid, 'SIGKILL');
    } catch (error) {
      if (error.code === 'ESRCH') return true;
      if (error.code !== 'EPERM') return false;
    }
    if (attempt < 50) await wait(50);
  }
  return false;
}

module.exports = { groupExited };
