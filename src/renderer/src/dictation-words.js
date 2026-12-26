/**
 * dictation-words.js — how the words heard by the recogniser join what was typed. A dictation starts from the text
 * the box holds; the recogniser then sends the words of a stretch of speech as they are heard (partial, changing)
 * and once settled (final), and may close one stretch and begin another after a pause. The box always shows: what
 * was typed, then every final stretch, then the partial words of the current one. Nothing heard is lost on stop.
 */

/** @typedef {{ typed: string, committed: string[], partial: string }} Draft */

/** @param {string} typed what the box held when the microphone was pressed */
export const startDraft = (typed) => ({ typed: typed || '', committed: [], partial: '' });

/**
 * A result of the recogniser: a final stretch is kept and the partial words start over; partial words replace the
 * last partial words (the recogniser rewrites them as it hears more).
 * @param {Draft} draft @param {string} text @param {boolean} isFinal
 */
export function applyResult(draft, text, isFinal) {
  const words = (text || '').trim();
  if (isFinal) return { ...draft, committed: words ? [...draft.committed, words] : draft.committed, partial: '' };
  return { ...draft, partial: words };
}

/** When the listening ends, words heard but not yet settled are kept as if they were. */
export const settle = (draft) => (draft.partial ? { ...draft, committed: [...draft.committed, draft.partial], partial: '' } : draft);

/** The text of the box: typed words, a space, the heard words. */
export function composed(draft) {
  const heard = [...draft.committed, draft.partial].filter(Boolean).join(' ');
  if (!heard) return draft.typed;
  if (!draft.typed) return heard;
  return /\s$/.test(draft.typed) ? `${draft.typed}${heard}` : `${draft.typed} ${heard}`;
}
