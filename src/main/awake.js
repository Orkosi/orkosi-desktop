'use strict';

/**
 * awake.js — the computer kept awake while a task is being built here (a coding tool at work in an Orkosi task's
 * folder; on unless turned off in Settings), and while any coding tool works when the person asked for that too:
 * a long piece of work is not cut by the computer going to sleep. The screen may still turn off; the hold is given
 * back the moment no such tool works any more, and it is never taken for a tool that only waits for the person.
 * (After the idea of Orca's "keep computer awake": stablyai/orca, MIT: NOTICE.md.)
 */

const { holdWanted } = require('./ready');

/**
 * @param {{ blocker: { start: (type: string) => number, stop: (id: number) => void, isStarted: (id: number) => boolean },
 *   wanted: () => boolean, working: () => number, tasksWanted?: () => boolean, tasksWorking?: () => number }} deps
 *   `blocker`: Electron's powerSaveBlocker; `wanted`: the switch "while a coding tool works" in Settings; `working`:
 *   how many coding tools work now; `tasksWanted`: the switch "while a task is being built"; `tasksWorking`: how
 *   many of those tools work in a task's folder
 */
function createAwake({ blocker, wanted, working, tasksWanted = () => false, tasksWorking = () => 0 }) {
  let held = null;
  const give = () => {
    if (held === null) return;
    try {
      if (blocker.isStarted(held)) blocker.stop(held);
    } catch {
      // a hold the system took back already
    }
    held = null;
  };
  return {
    /** Looks at what is asked and what works, and holds or gives back. @returns {boolean} whether it is held now */
    look() {
      if (holdWanted({ always: wanted(), tasks: tasksWanted(), working: working(), tasksWorking: tasksWorking() })) {
        if (held === null) held = blocker.start('prevent-app-suspension');
      } else give();
      return held !== null;
    },
    held: () => held !== null,
    stop: give,
  };
}

module.exports = { createAwake };
