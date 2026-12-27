/**
 * plan-limits-store.js — the one reader of the limits answer, shared by the frame, Billing, the Overview and the
 * wall: read once when a screen first asks, read again after something that changes a count (a task, a
 * connection, "look again", another page), and told to whoever listens. A server without the route (404) is
 * remembered as such until the session changes, so an older server is asked once and left alone. No React and
 * no API here: `read` is given, so the store can be tested on its own (use-plan-limits.js wires it to the app).
 */
import { limitsAnswer } from './plan-limits.js';

/**
 * @param {() => Promise<unknown>} read  asks the route; rejects with `{ status, code }` when refused
 */
export function createPlanLimitsStore(read) {
  /** `answer`: undefined before the first read, null when the server has none, else the limits answer. */
  let current = { answer: undefined, absent: false };
  let reading = null;
  let generation = 0;
  const listeners = new Set();
  const tell = () => listeners.forEach((listen) => listen(current));

  /** Reads the route; `force` reads again even when an answer is held. Never rejects: a failed read keeps what is shown. */
  function load({ force = false } = {}) {
    if (current.absent) return Promise.resolve(null);
    if (reading) return reading;
    if (!force && current.answer !== undefined) return Promise.resolve(current.answer);
    const mine = generation;
    let failed = false;
    reading = read()
      .then((body) => {
        if (mine !== generation) return;
        const answer = limitsAnswer(body);
        // (a body in another shape is an older server too: nothing of the plan is drawn from it)
        current = { answer, absent: answer === null };
      })
      .catch((err) => {
        if (mine !== generation) return;
        failed = true;
        const gone = err?.status === 404 || err?.code === 'NOT_FOUND';
        // (a refusal other than "no such route", or no network, keeps what is shown; the next read may succeed)
        current = { answer: gone ? null : (current.answer ?? null), absent: gone };
      })
      .then(() => {
        if (mine !== generation) return null;
        reading = null;
        tell();
        // Keep the last reading on screen, but never timestamp it as a new report.
        return failed ? null : current.answer;
      });
    return reading;
  }

  return {
    /** What is known now: `{ answer, absent }`. */
    get: () => current,
    load,
    /** Reads again, in the background; used after something that may have changed a count. */
    bump: () => void load({ force: true }),
    /** Forgets everything: another person, workspace or stage. */
    reset() {
      generation++;
      current = { answer: undefined, absent: false };
      reading = null;
      tell();
    },
    /** Told at every change; answers the way to stop listening. */
    listen(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
