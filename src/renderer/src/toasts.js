/**
 * toasts.js — the rule of the notices at the foot of the window (App.jsx draws them). The same words are never shown
 * twice: the one already shown lives on, with its life started over. At most two stand at once: the oldest leaves. A
 * confirmation lives 4 seconds, a refusal 7 (and keeps its close button). When the person goes to another page, the
 * notices of the page they left go with it; one born with the move stays.
 */
export const MOST = 2;
export const LIFE = { ok: 4000, error: 7000 };
/** A notice born this close to a change of page belongs to the page arrived at, not the one left. */
export const WITH_THE_MOVE_MS = 1000;

export const lifeOf = (kind) => LIFE[kind] ?? LIFE.error;

/**
 * The box of notices. `onChange` is told the list after every change; `timer`, `untimer` and `now` can be given by
 * a test.
 */
export function createNoticeBox(onChange, { timer = setTimeout, untimer = clearTimeout, now = Date.now } = {}) {
  let list = [];
  let next = 0;
  const timers = new Map();
  const forget = (id) => {
    untimer(timers.get(id));
    timers.delete(id);
  };
  const tell = () => onChange(list);
  const box = {
    list: () => list,
    /** Shows `message` (a refusal unless `kind` is 'ok'); answers the id of the notice shown, old or new. */
    show(message, kind = 'error') {
      const words = String(message);
      const same = list.find((n) => n.message === words && n.kind === kind);
      const id = same ? same.id : `n${(next += 1)}`;
      if (!same) {
        const kept = [...list, { id, message: words, kind, at: now() }].slice(-MOST);
        for (const gone of list) if (!kept.includes(gone)) forget(gone.id);
        list = kept;
      }
      forget(id);
      timers.set(
        id,
        timer(() => box.close(id), lifeOf(kind)),
      );
      tell();
      return id;
    },
    close(id) {
      if (!list.some((n) => n.id === id)) return;
      forget(id);
      list = list.filter((n) => n.id !== id);
      tell();
    },
    /** The person went to another page: what was shown on the one they left goes. */
    moved() {
      const at = now();
      const gone = list.filter((n) => at - n.at >= WITH_THE_MOVE_MS);
      if (!gone.length) return;
      for (const n of gone) forget(n.id);
      list = list.filter((n) => !gone.includes(n));
      tell();
    },
  };
  return box;
}
