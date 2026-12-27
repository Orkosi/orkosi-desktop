/**
 * chat-ask.js — the rules of a question card (ChatAsk.jsx), without React. The tool marks the answer it
 * recommends by convention, not by a field: it puts that option first and ends its label with "(Recommended)".
 * The card shows the label without that tail and says "Recommended" in its own words; the tool gets back the
 * label exactly as it wrote it, because the tool reads its own words in the answer.
 */

const TAIL = /\s*\(\s*recommended\s*\)\s*$/i;

/** The label as the tool wrote it, how it is shown, and whether it is the recommended one. */
export function optionOf(o) {
  const label = String(o?.label ?? '');
  const recommended = TAIL.test(label);
  const shown = recommended ? label.replace(TAIL, '').trim() || label : label;
  const description = typeof o?.description === 'string' ? o.description.trim() : '';
  return { label, shown, description, recommended };
}

/**
 * The questions of an ask as the card draws them: each option with its shown words and the recommended mark, and
 * `recommendedAt`, the place of the recommended option (the first one so marked), or -1.
 */
export function questionsOf(ask) {
  return (Array.isArray(ask?.questions) ? ask.questions : [])
    .filter((q) => q && typeof q.question === 'string')
    .map((q) => {
      const options = (Array.isArray(q.options) ? q.options : []).map(optionOf);
      return {
        question: q.question,
        header: typeof q.header === 'string' ? q.header.trim() : '',
        multi: q.multi === true,
        options,
        recommendedAt: options.findIndex((o) => o.recommended),
      };
    });
}

/**
 * The answer to one question as the tool is given it: the chosen labels as the tool wrote them (the tail
 * included), then the person's own words, joined with a comma. Empty when nothing was chosen or written.
 * @param {string[]} picked the ORIGINAL labels chosen @param {string} typed the person's own words
 */
export function answerOf(picked, typed) {
  const words = String(typed || '').trim();
  return [...(Array.isArray(picked) ? picked : []), ...(words ? [words] : [])].join(', ');
}

/**
 * Every question's answer, keyed by the question's words (the key the tool itself reads its answers by).
 * @param {{ question: string }[]} questions
 * @param {Record<string, string[]>} picked by question @param {Record<string, string>} typed by question
 */
export function answersOf(questions, picked, typed) {
  return Object.fromEntries(questions.map((q) => [q.question, answerOf(picked[q.question] || [], typed[q.question] || '')]));
}

/** What the conversation keeps of an answer once it is given: the chosen words, without the recommended tail. */
export function chosenWords(answer) {
  return String(answer || '')
    .split(', ')
    .map((part) => optionOf({ label: part }).shown)
    .join(', ');
}

/** The option a number key chooses: "1" to "9" for the first nine. Null for any other key. */
export function optionAtKey(key, count) {
  if (!/^[1-9]$/.test(String(key))) return null;
  const at = Number(key) - 1;
  return at < count ? at : null;
}
