/**
 * _seo-ai-model.js — the words of the AI visibility tab that need no React: the questions typed, the ones offered
 * from the keywords, what the Ask button says and why it cannot be pressed, the notice a press that asked nothing
 * comes back with. Ported from the website's seo/insights/insightsModel.js, AiVisibilityPanel.jsx and
 * suggestedQuestions.js. Tested in test/seo-b-files-ai.test.js.
 */

export const ENGINE_WORDS = Object.freeze({
  chatgpt: 'ChatGPT',
  perplexity: 'Perplexity',
  gemini: 'Gemini',
  claude: 'Claude',
  google_ai_overview: 'Google AI Overview',
  google_ai_mode: 'Google AI Mode',
  copilot: 'Copilot',
});
export const engineWords = (id) => ENGINE_WORDS[id] || String(id || '').replace(/_/g, ' ');

/** "Asked: ChatGPT, Perplexity." — or null when the server named no assistant. */
export function enginesLine(engines) {
  const list = Array.isArray(engines) ? engines.filter(Boolean) : [];
  return list.length ? `Asked: ${list.map(engineWords).join(', ')}.` : null;
}

/** A press that asked nothing says why, in the words of the server's `reason`. */
export const NOTHING_TO_ASK = Object.freeze({
  no_prompts: 'Add a question first.',
  up_to_date: 'Every question was already asked today. The answers below are current.',
  already_running: 'The questions are being asked right now.',
});
export const noticeOf = (result) => (result?.started ? null : NOTHING_TO_ASK[result?.reason] || null);

/** The questions typed, one per line: whole, each once, none shorter than `min` letters. */
export function parseQuestions(text, min = 8) {
  const seen = new Set();
  const out = [];
  for (const line of String(text || '').split('\n')) {
    const q = line.replace(/\s+/g, ' ').trim();
    if (q.length < min || seen.has(q.toLowerCase())) continue;
    seen.add(q.toLowerCase());
    out.push(q);
  }
  return out;
}

/** The suggestions to offer, each once, without the ones the website already watches. */
export function offeredQuestions(suggested, watched) {
  const have = new Set(
    (watched || []).map((p) =>
      String(p?.prompt || '')
        .trim()
        .toLowerCase(),
    ),
  );
  const out = [];
  for (const q of Array.isArray(suggested) ? suggested : []) {
    const said = typeof q === 'string' ? q.trim() : '';
    if (!said || have.has(said.toLowerCase())) continue;
    have.add(said.toLowerCase());
    out.push(said);
  }
  return out;
}

/**
 * What the Ask button says and why it cannot be pressed.
 * @param {{ live?: boolean, active: number, engines: number, due: number|null }} o `due`: answers the price counts
 * @returns {{ label: string, why: string|null }} `why` null when it may be pressed
 */
export function askState({ live = false, active, engines, due }) {
  if (live) return { label: 'Asking now', why: NOTHING_TO_ASK.already_running };
  if (engines === 0) return { label: 'Ask now', why: 'Asking AI assistants is not switched on for this workspace yet.' };
  if (active === 0) return { label: 'Ask now', why: NOTHING_TO_ASK.no_prompts };
  if (due === 0) return { label: 'Asked today', why: NOTHING_TO_ASK.up_to_date };
  return { label: 'Ask now', why: null };
}

/** How much room is left for questions, from the server's `max_prompts`; null when it names no limit. */
export function roomLeft(maxPrompts, count) {
  const max = Number(maxPrompts);
  if (!Number.isFinite(max) || max <= 0) return null;
  return Math.max(0, max - (Number(count) || 0));
}
