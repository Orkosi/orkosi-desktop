'use strict';

/**
 * schedules.js — a message a coding tool is started on, in a folder, at set times ("every weekday at 09:00, read
 * what changed on main and tell me what breaks"). The person writes each one; the app starts the tool in a
 * terminal of the folder as it does when a button is pressed, so the work is the person's own tool with the
 * person's own sign-in, in front of them when they look.
 *
 * It runs while the app is open. A time that passed while it was closed is run on opening when it is less than an
 * hour late, and is otherwise skipped and said so: a week of missed mornings never starts seven tools at once.
 *
 * When: every day, every weekday, chosen days of the week, every so many hours, or a cron expression
 * (schedule-cron.js). Each schedule keeps its last runs: when, in which folder, and what became of the tool.
 */

const crypto = require('node:crypto');
const { nextCron, usualOf, closestMinutes } = require('./schedule-cron');

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const KINDS = ['daily', 'weekdays', 'days', 'hours', 'cron'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const LATE_MS = 60 * 60 * 1000;
const MOST = 20; // schedules a folder may have
const RUNS = 30; // the last runs kept of each
const CLOSEST = 5; // minutes: a tool is not started more often than that (each run is the person's own use of it)

/** When it runs, as the app keeps it; throws with plain words on what is no time. @param {any} input @param {Date} [now] */
function cleanWhen(input, now = new Date()) {
  const kind = String(input?.kind || '');
  if (!KINDS.includes(kind)) throw new Error('Choose when it runs.');
  const when = { kind };
  if (kind === 'hours') {
    const every = Number(input.every);
    if (!Number.isInteger(every) || every < 1 || every > 168) throw new Error('Every how many hours? A number from 1 to 168.');
    when.every = every;
  } else if (kind === 'cron') {
    const cron = String(input.cron || '')
      .trim()
      .replace(/\s+/g, ' ');
    if (!cron) throw new Error('Write the expression, for example 0 9 * * 1-5.');
    if (closestMinutes(cron) < CLOSEST) throw new Error(`Runs are at least ${CLOSEST} minutes apart.`);
    if (!nextCron(cron, now)) throw new Error('That expression names a day that never comes.');
    when.cron = cron;
  } else {
    if (kind === 'days') {
      const days = [...new Set(Array.isArray(input.days) ? input.days : [])].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
      if (!days.length) throw new Error('Choose at least one day of the week.');
      when.days = days.sort((a, b) => a - b);
    }
    const at = String(input.at || '');
    if (!TIME.test(at)) throw new Error('A time of day is written as 09:00.');
    when.at = at;
  }
  return when;
}

/** What a person wrote, as the app keeps it; throws with plain words on what cannot be kept. @param {any} input @param {Date} [now] */
function clean(input, now = new Date()) {
  const message = String(input?.message || '').trim();
  if (!message) throw new Error('Write what the tool is asked to do.');
  if (message.length > 4000) throw new Error('That message is too long: 4,000 characters at most.');
  const when = cleanWhen(input?.when, now);
  const agent = String(input?.agent || '');
  if (!/^[a-z0-9-]{1,40}$/.test(agent)) throw new Error('Choose a coding tool first.');
  return { message, when, agent, ...(input?.branch === true ? { branch: true } : {}) };
}

/**
 * The next time a schedule runs, strictly after `after` (the computer's own clock and time zone).
 * @param {{ kind: string, at?: string, every?: number, days?: number[], cron?: string }} when @param {Date} after
 */
function nextOf(when, after) {
  if (when.kind === 'hours') return new Date(after.getTime() + when.every * 60 * 60 * 1000);
  if (when.kind === 'cron') return nextCron(when.cron, after);
  const [h, m] = when.at.split(':').map(Number);
  const next = new Date(after.getFullYear(), after.getMonth(), after.getDate(), h, m, 0, 0);
  if (next <= after) next.setDate(next.getDate() + 1);
  const days = when.kind === 'weekdays' ? [1, 2, 3, 4, 5] : when.kind === 'days' ? when.days : null;
  while (days && !days.includes(next.getDay())) next.setDate(next.getDate() + 1);
  return next;
}

/** The next few times of a schedule. @param {any} when @param {Date} after @param {number} [many] */
function nextTimes(when, after, many = 3) {
  const times = [];
  for (let at = nextOf(when, after); at && times.length < many; at = nextOf(when, at)) times.push(at);
  return times;
}

/** "Every Monday and Thursday at 09:00": some days of the week (0 is Sunday), the week read from Monday on. */
function daysWords(days, at) {
  const week = [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  if (week.length === 7) return `Every day at ${at}`;
  if (week.join() === '1,2,3,4,5') return `Every weekday at ${at}`;
  const names = week.map((d) => DAYS[d]);
  return `Every ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]} at ${at}`;
}

/** A cron expression in words when it is a usual one, else the expression itself. */
function cronWords(cron) {
  const two = (n) => String(n).padStart(2, '0');
  const usual = usualOf(cron);
  if (!usual) return `At the times of the cron expression ${cron}`;
  return usual.days ? daysWords(usual.days, `${two(usual.hour)}:${two(usual.minute)}`) : `Every hour at :${two(usual.minute)}`;
}

/** "Every day at 09:00", for the list. @param {{ kind: string, at?: string, every?: number, days?: number[], cron?: string }} when */
function wordsOf(when) {
  if (when.kind === 'hours') return when.every === 1 ? 'Every hour' : `Every ${when.every} hours`;
  if (when.kind === 'cron') return cronWords(when.cron);
  if (when.kind === 'days') return daysWords(when.days, when.at);
  return `${when.kind === 'weekdays' ? 'Every weekday' : 'Every day'} at ${when.at}`;
}

/**
 * @param {{
 *   store: { get: (k: string) => any, set: (v: object) => void },
 *   run: (schedule: any) => Promise<{ id: string, folder?: string, branch?: string }>,   starts the tool; answers its
 *     terminal, and the branch folder made for this run when there is one
 *   exists: (workspaceId: string) => boolean,
 *   canBranch?: (workspaceId: string) => boolean,   whether a folder can have branch folders
 *   isOpen?: (terminalId: string) => boolean,       whether a run's terminal can still be shown
 *   now?: () => Date,
 *   onRun?: (schedule: any, result: any) => void,
 * }} deps
 */
function createSchedules({ store, run, exists, canBranch = () => false, isOpen = () => false, now = () => new Date(), onRun = () => {} }) {
  const all = () => (Array.isArray(store.get('schedules')) ? store.get('schedules') : []);
  const save = (list) => store.set({ schedules: list });
  const put = (schedule) => {
    save(all().map((s) => (s.id === schedule.id ? schedule : s)));
    return schedule;
  };
  const must = (id) => {
    const found = all().find((s) => s.id === id);
    if (!found) throw new Error('That schedule is no longer there.');
    return found;
  };
  const shown = (s) => ({
    ...s,
    words: wordsOf(s.when),
    runs: (s.runs || []).map((r) => ({ ...r, open: Boolean(r.terminal && isOpen(r.terminal)) })),
  });
  /** A schedule with one more run: the last one, and the first of the ones it keeps. */
  const ran = (schedule, last) => ({ ...schedule, last, runs: [last, ...(schedule.runs || [])].slice(0, RUNS) });
  const busy = new Set();

  /** Starts the tool on a schedule's message now, and notes how that went. */
  async function fire(schedule, at) {
    if (busy.has(schedule.id)) return must(schedule.id);
    busy.add(schedule.id);
    let last;
    try {
      const terminal = await run(schedule);
      last = { at: at.toISOString(), state: 'started', terminal: terminal?.id || null };
      if (terminal?.folder) Object.assign(last, { folder: terminal.folder, branch: terminal.branch });
    } catch (err) {
      last = { at: at.toISOString(), state: 'failed', why: String(err?.message || err).slice(0, 300) };
    } finally {
      busy.delete(schedule.id);
    }
    const still = all().find((s) => s.id === schedule.id);
    if (!still) return null; // removed while its tool was starting
    const kept = put(ran(still, last));
    onRun(kept, last);
    return kept;
  }

  return {
    /** @param {string} workspaceId */
    list: (workspaceId) =>
      all()
        .filter((s) => s.workspaceId === workspaceId)
        .map(shown),
    /** @param {string} workspaceId @param {any} input */
    add(workspaceId, input) {
      if (!exists(workspaceId)) throw new Error('That folder is no longer on this computer.');
      if (all().filter((s) => s.workspaceId === workspaceId).length >= MOST) {
        throw new Error(`A folder has ${MOST} schedules at most.`);
      }
      const kept = clean(input, now());
      if (kept.branch && !canBranch(workspaceId)) {
        throw new Error('This folder has no branches: a new branch folder for each run needs a git repository on this computer.');
      }
      const schedule = {
        id: crypto.randomUUID(),
        workspaceId,
        ...kept,
        on: true,
        madeAt: now().toISOString(),
        last: null,
      };
      schedule.next = nextOf(schedule.when, now()).toISOString();
      save([...all(), schedule]);
      return shown(schedule);
    },
    /** What a time would come to, before it is kept: its words and its next times. @param {any} when */
    preview(when) {
      const kept = cleanWhen(when, now());
      return { words: wordsOf(kept), next: nextTimes(kept, now()).map((d) => d.toISOString()) };
    },
    /**
     * What a terminal says of itself: when a run started it, the run keeps what became of it (it asks, it finished, it
     * ended). A run that finished stays so, whatever the person goes on to ask of the tool in the same terminal.
     * @param {{ id: string, activity?: string, why?: string|null, exitCode?: number|null }} said
     */
    heard({ id, activity, why, exitCode }) {
      const came =
        exitCode !== undefined ? 'ended' : activity !== 'waiting' ? null : why === 'done' ? 'finished' : why === 'asks' ? 'asks' : 'waits';
      if (!came) return;
      for (const s of all()) {
        const run = (s.runs || []).find((r) => r.terminal === id);
        if (!run || ['finished', 'ended', came].includes(run.came)) continue;
        const next = { ...run, came };
        put({ ...s, last: s.last?.at === run.at ? next : s.last, runs: s.runs.map((r) => (r === run ? next : r)) });
      }
    },
    /** Turns one on or off; one turned on again counts from now. @param {string} id @param {boolean} on */
    turn(id, on) {
      const schedule = must(id);
      return shown(put({ ...schedule, on: Boolean(on), next: on ? nextOf(schedule.when, now()).toISOString() : schedule.next }));
    },
    /** @param {string} id */
    remove(id) {
      save(all().filter((s) => s.id !== id));
    },
    /** When a folder goes, so do its schedules. @param {string} workspaceId */
    forget(workspaceId) {
      save(all().filter((s) => s.workspaceId !== workspaceId));
    },
    /** Asked for by the person: runs now, and leaves the times as they are. @param {string} id */
    runNow: async (id) => shown((await fire(must(id), now())) || must(id)),
    /**
     * Looks at the clock: every schedule whose time has come is run (or skipped when it is more than an hour late),
     * and its next time is set before its tool starts, so a slow start never runs it twice.
     */
    async tick() {
      const at = now();
      const due = all().filter((s) => s.on && s.next && new Date(s.next) <= at);
      const started = [];
      for (const schedule of due) {
        const late = at.getTime() - new Date(schedule.next).getTime();
        const next = nextOf(schedule.when, at).toISOString();
        if (!exists(schedule.workspaceId)) {
          put(ran({ ...schedule, next }, { at: at.toISOString(), state: 'failed', why: 'Its folder is no longer on this computer.' }));
        } else if (late > LATE_MS) {
          put(ran({ ...schedule, next }, { at: at.toISOString(), state: 'missed' }));
        } else {
          put({ ...schedule, next });
          started.push(fire({ ...schedule, next }, at));
        }
      }
      await Promise.all(started);
      return due.length;
    },
  };
}

module.exports = { createSchedules, clean, nextOf, nextTimes, wordsOf, LATE_MS };
