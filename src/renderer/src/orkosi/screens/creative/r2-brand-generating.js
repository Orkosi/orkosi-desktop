/**
 * r2-brand-generating.js — what a piece being made looks like while it is made, and what the list of pieces says
 * about itself. Pure, no DOM, so a test reads it with plain Node. Ported from the website's
 * `tools/results/generating.js` and `tools/results/tabs.js` (the frame, the stages, the hint, the counts), with the
 * finished output's own size preferred over the preset's.
 *
 *   frameOf('image', row, presets)   → { width, height }: the frame the piece takes, so a tile is drawn in it
 *   stagesOf('video', row)           → [{ id, label, state: 'done'|'live'|'todo' }]
 *   waitHint('image', row)           → one sentence: what to expect
 *   resultCounts(rows, total)        → { total, shown, active }; summaryLine('image', counts) → "31 pictures, 1 in progress"
 */

/** The frame of a preset nobody sized: the studios' own names (server image-presets and video-catalog). */
const PRESET_ASPECT = Object.freeze({
  landscape: [16, 9],
  portrait: [9, 16],
  square: [1, 1],
  hero: [16, 9],
  og: [1200, 630],
  story: [9, 16],
  ad_landscape: [16, 9],
  ad_portrait: [4, 5],
  email_header: [21, 9],
});

const size = (w, h) => {
  const width = Number(w);
  const height = Number(h);
  return width > 0 && height > 0 ? { width, height } : null;
};

/**
 * The frame a piece takes: the finished output's own size, else the preset's pixels as the options list them, else
 * the preset's known shape, else wide for a clip and square for a picture.
 * @param {'image'|'video'} kind
 * @param {{ preset?: string, outputs?: { width?: number, height?: number }[] }|null} row
 * @param {Array<{ id: string, width?: number, height?: number }>} [presets]  `GET …/options` presets
 * @returns {{ width: number, height: number }}
 */
export function frameOf(kind, row, presets = []) {
  const out = (row?.outputs || []).find((o) => o && size(o.width, o.height));
  if (out) return size(out.width, out.height);
  const id = String(row?.preset || '');
  const listed = (Array.isArray(presets) ? presets : []).find((p) => p && p.id === id);
  if (listed && size(listed.width, listed.height)) return size(listed.width, listed.height);
  const known = PRESET_ASPECT[id];
  if (known) return { width: known[0], height: known[1] };
  return kind === 'video' ? { width: 16, height: 9 } : { width: 1, height: 1 };
}

/** The frame as CSS writes it: `aspect-ratio: 16 / 9`. */
export const ratioOf = (frame) => `${frame.width} / ${frame.height}`;

/** A frame at least as wide as it is tall fills a tile; a tall one is shown whole. */
export const fitOf = (frame) => (frame.width >= frame.height ? 'cover' : 'contain');

const LABELS = Object.freeze({
  queued: 'In line',
  generating: 'Generating',
  stitching: 'Assembling',
  saving: 'Saving',
  capturing: 'Screenshots',
  composing: 'Scenes',
  rendering: 'Rendering',
  recording: 'Site recording',
  voiceover: 'Voice',
  still: 'Presenter',
});

/** The runs a piece can be on, each as the order of its stages (the server's `options.progress.stage`). */
const RUNS = Object.freeze({
  image: ['queued', 'generating', 'saving'],
  clip: ['queued', 'generating', 'stitching', 'saving'],
  composed: ['queued', 'capturing', 'composing', 'rendering', 'saving'],
  actor: ['queued', 'recording', 'voiceover', 'still', 'generating', 'stitching', 'saving'],
});
const COMPOSED = new Set(['capturing', 'composing', 'rendering']);
const ACTOR = new Set(['recording', 'voiceover', 'still']);
const COMPOSED_USE_CASES = new Set(['product_showcase', 'feature_ad']);

function runOf(kind, row) {
  if (kind !== 'video') return RUNS.image;
  const o = row?.options || {};
  const stage = o.progress?.stage;
  if (COMPOSED.has(stage) || COMPOSED_USE_CASES.has(o.use_case)) return RUNS.composed;
  if (ACTOR.has(stage) || o.actor_ad) return RUNS.actor;
  return RUNS.clip;
}

/**
 * The stages of the run with where it is: every stage before the live one is done, the ones after are to come.
 * A running piece that has not said its stage yet is on the first one after the queue.
 * @returns {Array<{ id: string, label: string, state: 'done'|'live'|'todo' }>}
 */
export function stagesOf(kind, row) {
  const run = runOf(kind, row);
  const said = row?.options?.progress?.stage;
  const at = row?.status === 'queued' ? 0 : Math.max(1, run.indexOf(said));
  return run.map((id, i) => ({ id, label: LABELS[id], state: i < at ? 'done' : i === at ? 'live' : 'todo' }));
}

/** What to expect, in one line under the stages. */
export function waitHint(kind, row) {
  if (row?.status === 'queued') return 'Starts as soon as a slot is free. You can leave this page; it keeps going.';
  if (kind === 'image') return 'Usually under two minutes. You can leave this page; it keeps going.';
  return runOf(kind, row) === RUNS.clip
    ? 'A clip takes one to a few minutes. You can leave this page; it keeps going.'
    : 'This one takes a few minutes. You can leave this page; it keeps going.';
}

const ACTIVE = ['queued', 'running'];
const WORDS = Object.freeze({ image: ['picture', 'pictures'], video: ['clip', 'clips'] });

/**
 * The counts over a list of pieces: all there are (the server's total, never less than what is shown), the ones
 * shown, the ones still being made.
 */
export function resultCounts(rows, total) {
  const list = Array.isArray(rows) ? rows.filter(Boolean) : [];
  const known = Number(total);
  return {
    total: Math.max(list.length, Number.isFinite(known) ? known : 0),
    shown: list.length,
    active: list.filter((r) => ACTIVE.includes(r.status)).length,
  };
}

/** "31 pictures" / "1 clip": the number with its noun. */
export function countWords(kind, n) {
  const [one, many] = WORDS[kind] || WORDS.image;
  return `${n} ${n === 1 ? one : many}`;
}

/** The line over the list: "31 pictures, 1 in progress" (the second half only while something is being made). */
export function summaryLine(kind, counts) {
  const base = countWords(kind, counts.total);
  return counts.active > 0 ? `${base}, ${counts.active} in progress` : base;
}
