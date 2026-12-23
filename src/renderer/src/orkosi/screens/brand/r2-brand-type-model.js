/**
 * r2-brand-type-model.js — the type that was read from a design reference, as two samples drawn at the read weight
 * (round two, branch r2-brand): headings and running text, each with its family stack, its weight, whether the headings
 * are set in capitals, and the facts in words. A port of the website's designReferenceModel.js typeSamplesOf. Pure.
 *
 * The measures are the server's (services/design-reference): `type: { families, kinds, sizes, weights, heading_case }`.
 */

const GENERIC = { serif: 'serif', sans: 'sans-serif', mono: 'monospace' };
const KIND_WORDS = { serif: 'serif', sans: 'sans', mono: 'monospaced' };
/** below this weight: the word, and the weight the sample is drawn in */
const WEIGHTS = [
  [350, 'light', 300],
  [450, 'regular', 400],
  [550, 'medium', 500],
  [650, 'semibold', 600],
  [1001, 'bold', 700],
];

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const weightOf = (weight) => WEIGHTS.find(([below]) => (weight === null ? 400 : weight) < below) || WEIGHTS[4];

export const SAMPLE_NOTE = 'The typeface of the other site is not loaded here: the samples show its kind, size relation and weight.';

/**
 * The two samples, or fewer when nothing of a row was read:
 *   { key, label, scale: 'display'|'text', sample, family, weight, uppercase, facts }
 * `family` is a CSS stack (the family that was read, then its generic kind); the family itself is not loaded.
 */
export function typeSamplesOf(measures) {
  const t = obj(obj(measures).type);
  const sizes = obj(t.sizes);
  const rows = [
    { key: 'heading', label: 'Headings', size: num(sizes.h1), scale: 'display', sample: 'Aa Bb Cc 123' },
    { key: 'body', label: 'Running text', size: num(sizes.body), scale: 'text', sample: 'Aa Bb Cc Dd Ee 123' },
  ];
  return rows
    .map((row) => {
      const kind = obj(t.kinds)[row.key];
      const family = obj(t.families)[row.key];
      const weight = num(obj(t.weights)[row.key]);
      if (!kind && !family && row.size === null) return null;
      const name = typeof family === 'string' && family ? family.replace(/['"\\;{}<>]/g, '') : '';
      const generic = GENERIC[kind] || 'sans-serif';
      const capitals = row.key === 'heading' && t.heading_case === 'uppercase';
      const facts = [
        name || null,
        KIND_WORDS[kind] || null,
        row.size === null ? null : `${row.size} px`,
        weight === null ? null : weightOf(weight)[1],
        capitals ? 'in capitals' : null,
      ].filter(Boolean);
      return {
        key: row.key,
        label: row.label,
        scale: row.scale,
        sample: row.sample,
        family: name ? `"${name}", ${generic}` : generic,
        weight: weightOf(weight)[2],
        uppercase: capitals,
        facts: facts.join(', '),
      };
    })
    .filter(Boolean);
}
