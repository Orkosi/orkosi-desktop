/**
 * r2-home-mission.js — the pure half of the top of the Mission page, as the website's mission/missionStatus.js and
 * missionSpending.js: how fast the mission spends, its limits as rows with the one that holds it, and the two lines
 * that name what it is at (what it asks the owner, what it builds right now).
 *
 * Nothing here decides or counts anything the server did not send (GET …/mission): the pace is `spent_credits`
 * over the time between `started_at` and its end; a limit's row is `mission.spending.<period>`; what holds the
 * mission is `mission.waiting_on`. One credit is one US cent; money is said by the screen (money() of _words.js),
 * this file returns cents.
 */

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const PERIODS = ['day', 'month'];

const whole = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : 0);

/** "3 h" · "1 h 20 min" · "45 min" of a span in milliseconds. */
export function spanWords(ms) {
  const minutes = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/**
 * How fast it spent: the average over the time it worked, from its start to its end (a mission that ended), to the
 * moment it paused or used its allowance (`state_since`), or to now (one that works). By the hour, and by the day
 * once it has worked for two days. Nothing of less than an hour, of no spend, or of a pause nobody dated.
 * @returns {{ cents: number, per: 'hour'|'day', over: string }|null}
 */
export function paceOf(mission, now = Date.now()) {
  const spent = whole(mission?.spent_credits);
  const lasting = mission?.state === 'running' || mission?.state === 'waiting_for_owner';
  const start = Date.parse(mission?.started_at || '');
  const end = mission?.ended_at ? Date.parse(mission.ended_at) : lasting ? now : Date.parse(mission?.state_since || '');
  const ran = end - start;
  if (!Number.isFinite(ran) || ran < HOUR_MS || spent <= 0) return null;
  if (ran < 2 * DAY_MS) return { cents: Math.round(spent / (ran / HOUR_MS)), per: 'hour', over: spanWords(ran) };
  const days = Math.round(ran / DAY_MS);
  return { cents: Math.round(spent / (ran / DAY_MS)), per: 'day', over: `${days.toLocaleString()} days` };
}

/** The limit of a period that holds a running mission, or null. */
export function heldBy(mission) {
  if (mission?.state !== 'running') return null;
  const on = mission.waiting_on || {};
  return on.kind === 'limit' && PERIODS.includes(on.period) ? on.period : null;
}

/**
 * The limits of a mission as rows: the day's, then the month's. Each says what is used of it, whether it is used
 * up, and whether it is the one that holds the mission now. A period the server did not send is no row.
 * @returns {Array<{ key: 'day'|'month', label: string, used: number, limit: number, percent: number, full: boolean, holds: boolean, resets_at: string|null }>}
 */
export function spendingRows(mission) {
  const sent = mission?.spending;
  if (!sent || typeof sent !== 'object') return [];
  const holding = heldBy(mission);
  return PERIODS.map((key) => {
    const p = sent[key];
    const limit = whole(p?.limit_credits);
    if (!limit) return null;
    const used = whole(p.used_credits);
    return {
      key,
      label: key === 'day' ? 'In one day' : 'In one month',
      used,
      limit,
      percent: Math.min(100, Math.round((used / limit) * 100)),
      full: used >= limit,
      holds: holding === key,
      resets_at: typeof p.resets_at === 'string' && p.resets_at ? p.resets_at : null,
    };
  }).filter(Boolean);
}

/**
 * The allowance in figures: what was spent of it, the percent, what the planner's own calls took (a part of the
 * spend, never more), what is held for tasks in progress and what is left.
 */
export function allowanceOf(mission) {
  const allowance = whole(mission?.allowance_credits);
  const spent = whole(mission?.spent_credits);
  const planning = Math.min(spent, whole(mission?.planner_credits));
  return {
    allowance,
    spent,
    percent: allowance > 0 ? Math.min(100, Math.round((spent / allowance) * 100)) : 0,
    work: spent - planning,
    planning,
    held: whole(mission?.held_credits),
    left: whole(mission?.left_credits),
  };
}

/**
 * The two lines of a mission that works: the first question it asks its owner and the first task it builds right
 * now, each with how many more. A mission that ended asks nothing and works on nothing.
 * @param {object} view GET …/mission { mission, waiting_for_you, running }
 * @returns {{ asks: { title: string, task_id: any, more: number }|null, now: { title: string, task_id: any, more: number }|null }}
 */
export function atWork(view) {
  const m = view?.mission;
  const ended = !m || m.state === 'reached' || m.state === 'stopped';
  const first = (list) => {
    const rows = Array.isArray(list) ? list : [];
    return rows.length ? { title: rows[0].title, task_id: rows[0].task_id, more: rows.length - 1 } : null;
  };
  if (ended) return { asks: null, now: null };
  return {
    asks: first(view.waiting_for_you),
    now: first((view.running || []).filter((t) => !t.held_on_our_side)),
  };
}
