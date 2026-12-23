'use strict';

/**
 * awake.js — the computer kept awake while a coding tool works, when the person asked for that in Settings: a long
 * piece of work is not cut by the computer going to sleep. The screen may still turn off; the hold is given back
 * the moment no tool works any more, and it is never taken for a tool that only waits for the person.
 * (After the idea of Orca's "keep computer awake": stablyai/orca, MIT: NOTICE.md.)
 */

/**
 * @param {{ blocker: { start: (type: string) => number, stop: (id: number) => void, isStarted: (id: number) => boolean },
 *   wanted: () => boolean, working: () => number }} deps
 *   `blocker`: Electron's powerSaveBlocker; `wanted`: the switch in Settings; `working`: how many coding tools work now
 */
function createAwake({ blocker, wanted, working }) {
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
      if (wanted() && working() > 0) {
        if (held === null) held = blocker.start('prevent-app-suspension');
      } else give();
      return held !== null;
    },
    held: () => held !== null,
    stop: give,
  };
}

module.exports = { createAwake };
