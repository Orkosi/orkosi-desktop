'use strict';

/**
 * needs.js — the tasks of the person's Orkosi products that wait for the person: a question a task asks, or a piece
 * of work that waits for a yes. They are read from the public API (`GET /tasks?status=…`) once a minute while this
 * computer is connected, shown in the Build place, and one that is new is said by the system wherever the person is.
 * The person's answer goes back through the same door the web app and the assistants use (`POST /tasks/:id/decide`);
 * what Orkosi says of it (it continues, or why it does not) is shown in Orkosi's own words.
 */

// the states of a task that waits for its person (backend/lib/task-status.js)
const WAITING = Object.freeze(['waiting_for_user', 'pending_approval']);
const MOST = 40;

const oneLine = (text, max) =>
  String(text ?? '')
    .replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
const words = (text, max) =>
  String(text ?? '')
    .replace(/\r/g, '')
    .replace(/[^\P{C}\n\t]/gu, '') // line breaks stay: a question may be a short list
    .trim()
    .slice(0, max);

/**
 * The choices a waiting task offers: a list, or the same as text (the column holds either). Each is
 * `{ id, label }` and, when the service says so, `recommended` (the one Orkosi would take), `free_text` (a choice
 * that asks for the person's words) and `description` (what the choice means).
 */
function optionsOf(value) {
  let list = value;
  if (typeof value === 'string') {
    try {
      list = JSON.parse(value || '[]');
    } catch {
      list = [];
    }
  }
  return (Array.isArray(list) ? list : [])
    .map((o) => ({
      id: oneLine(o?.id, 120),
      label: oneLine(o?.label || o?.id, 200),
      ...(o?.recommended === true ? { recommended: true } : {}),
      ...(o?.free_text === true ? { free_text: true } : {}),
      ...(typeof o?.description === 'string' && oneLine(o.description, 300) ? { description: oneLine(o.description, 300) } : {}),
    }))
    .filter((o) => o.id && o.label)
    .slice(0, 8);
}

/**
 * One task that waits, in the few facts the window shows. Null for a row that is not one.
 * `kind`: question (answered in words or by a choice), approval (yes or no), credits or budget (waits for neither:
 * for a payment, or for a spending limit; said, never answered from here).
 * @param {any} row a task as the public API lists it
 */
function needOf(row) {
  const id = Number(row?.id);
  if (!Number.isInteger(id) || id <= 0 || !WAITING.includes(String(row?.status))) return null;
  // a task its owner took to build with their own coding tool waits for their branch, not for words
  if (row.built_by && typeof row.built_by === 'object' && /you/i.test(String(row.built_by.state || ''))) return null;
  const question = words(row.waiting_for_user_question || row.blocked_reason, 2000);
  const kind = row.held_for_credits ? 'credits' : row.budget_hold ? 'budget' : row.status === 'pending_approval' ? 'approval' : 'question';
  return {
    id,
    title: oneLine(row.title, 300) || `Task ${id}`,
    product: oneLine(row.product_slug, 80) || null,
    status: String(row.status),
    kind,
    question,
    options: kind === 'question' ? optionsOf(row.waiting_for_user_options) : [],
    credits: Number.isInteger(row.needed_credits) && row.needed_credits > 0 ? row.needed_credits : null,
  };
}

/** @param {any[]} rows @returns {NonNullable<ReturnType<typeof needOf>>[]} */
const needsOf = (rows) => {
  const seen = new Set();
  const out = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const need = needOf(row);
    if (!need || seen.has(need.id)) continue;
    seen.add(need.id);
    out.push(need);
  }
  return out.slice(0, MOST);
};

/** What tells one asking from the next of the same task: a task that asks again is news again. */
const markOf = (need) => `${need.id}\n${need.kind}\n${need.question}`;

/**
 * @param {{ api: { listTasks: (q: object) => Promise<any[]>, decide: (id: number, body: object) => Promise<any> },
 *   connected: () => boolean, onChange: (change: { needs: any[], fresh: any[] }) => void, everyMs?: number }} deps
 */
function createNeeds({ api, connected, onChange, everyMs = 60000 }) {
  let timer = null;
  let looking = null;
  let needs = [];
  let known = null; // the askings already seen; null until the first look, which announces nothing
  let turn = 0; // moves on with each answer the person gives: what was asked of Orkosi before it is out of date

  /** Asks Orkosi once which tasks wait. @returns {Promise<any[]>} */
  function look() {
    if (!connected()) {
      turn++; // an in-flight response from the previous workspace is stale
      if (needs.length) {
        needs = [];
        onChange({ needs, fresh: [] });
      }
      known = null;
      return Promise.resolve(needs);
    }
    if (looking) return looking;
    looking = (async () => {
      const mine = turn;
      let again = false;
      try {
        const rows = [];
        for (const status of WAITING) rows.push(...(await api.listTasks({ status, limit: 50 })));
        // an answer was given while Orkosi was being asked: this list is from before it, and is asked for anew
        if (mine !== turn) {
          again = true;
          return needs;
        }
        const now = needsOf(rows);
        const marks = new Set(now.map(markOf));
        const fresh = known ? now.filter((n) => !known.has(markOf(n))) : [];
        const changed = JSON.stringify(now) !== JSON.stringify(needs);
        needs = now;
        known = marks;
        if (changed || fresh.length) onChange({ needs, fresh });
      } catch {
        // offline, or the key was taken back: what was last known stays, and it is asked again next time
      } finally {
        looking = null;
      }
      return again ? look() : needs;
    })();
    return looking;
  }

  return {
    look,
    list: () => needs,
    /**
     * The person's answer to one of them.
     * @param {number|string} taskId
     * @param {{ decision: 'answer'|'approve'|'reject', answer?: string, option?: string, note?: string }} input
     * @returns {Promise<{ status: string|null, moved: boolean, said: string|null }>} `said`: why nothing moved, in Orkosi's words
     */
    async decide(taskId, input) {
      const need = needs.find((n) => n.id === Number(taskId));
      if (!need) throw new Error('That task no longer waits for you.');
      const decision = String(input?.decision || '');
      const body = { decision };
      if (decision === 'answer') {
        if (need.kind !== 'question') throw new Error('This task does not wait for an answer in words.');
        const option = need.options.find((o) => o.id === String(input?.option || ''));
        const answer = words(input?.answer, 4000);
        if (!option && !answer) throw new Error('Write an answer, or choose one.');
        if (option) body.option_id = option.id;
        // the choice in front of the person's own words, as the web app sends it
        // (cut as a whole: Orkosi takes an answer of 4000 characters at most)
        if (answer || option) body.answer = (option ? (answer ? `${option.label}: ${answer}` : option.label) : answer).slice(0, 4000);
      } else if (decision === 'approve' || decision === 'reject') {
        const note = oneLine(input?.note, 1000);
        if (note) body.note = note;
      } else {
        throw new Error('That is not an answer a task takes.');
      }
      const got = (await api.decide(need.id, body)) || {};
      const refused = Boolean(got.refused);
      const moved = !refused && (got.resumed !== false || decision !== 'answer');
      // what Orkosi was asked before this answer no longer counts, and a task that moved waits no more
      turn += 1;
      if (moved && needs.some((n) => n.id === need.id)) {
        needs = needs.filter((n) => n.id !== need.id);
        onChange({ needs, fresh: [] });
      }
      look().catch(() => {});
      return {
        status: typeof got.status === 'string' ? got.status : null,
        moved,
        said: refused ? words(got.reason, 600) || 'Orkosi did not take that answer.' : null,
      };
    },
    start() {
      if (timer) return;
      timer = setInterval(() => look().catch(() => {}), everyMs);
      timer.unref?.();
      look().catch(() => {});
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}

module.exports = { createNeeds, needOf, needsOf, optionsOf, WAITING };
