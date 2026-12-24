/**
 * r2-brand-templates-model.js — what a template tile of Creative that converts says beside its picture (round two,
 * branch r2-brand): its kind, the ratio of its first format, and what it still needs from the product. The needs are
 * the server's `requirements` on each use case of the studios' options (services/creative/template-needs.js:
 * `{ id, ok, required, line, action: { label, target } | null }`), read the way the website's
 * lib/template-requirements.js reads them. Pure.
 */
import { formatOf } from './_briefs.js';

export const kindWords = (template) => (template.kind === 'video' ? 'Clip' : 'Picture');

/** The ratio of the template's first format, '' when the kit does not know it */
export const ratioOf = (template) => formatOf(template.formats?.[0] || '').ratio || '';

/** The same sentence, whatever its case, spacing or last full stop */
const sentenceKey = (s) =>
  String(s ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.!]+$/, '')
    .toLowerCase();

/** The requirements of one use case of a studio, [] when the list does not hold it */
export function requirementsOfUseCase(useCases, id) {
  if (!id || !Array.isArray(useCases)) return [];
  const row = useCases.find((u) => u && u.id === id);
  return Array.isArray(row?.requirements) ? row.requirements : [];
}

/** The requirements a template does not meet, the required ones first, no sentence twice */
export function unmet(requirements) {
  if (!Array.isArray(requirements)) return [];
  const heard = new Set();
  const open = requirements.filter((r) => {
    if (!r || r.ok === true) return false;
    const key = sentenceKey(r.line);
    if (!key || heard.has(key)) return false;
    heard.add(key);
    return true;
  });
  return [...open.filter((r) => r.required === true), ...open.filter((r) => r.required !== true)];
}

/** The studio's options a template is made with: `studios = { image, video }` */
export const optionsFor = (template, studios) => (template.kind === 'video' ? studios?.video : studios?.image) || null;

/** What a tile says: kind, ratio, and the needs the product does not meet */
export function tileOf(template, studios) {
  return {
    kind: kindWords(template),
    ratio: ratioOf(template),
    needs: unmet(requirementsOfUseCase(optionsFor(template, studios)?.use_cases, template.use_case)),
  };
}

/**
 * The page of the app where a missing thing is added, or null when it has no page of its own (a product photo is
 * given in the request; a picture is selected on the board the person is on).
 */
export function pageFor(action) {
  const target = action?.target;
  if (target === 'brand_look') return { page: 'brand', params: { view: 'ads' } };
  if (target === 'publish') return { page: 'deploys' };
  if (target === 'board') return { page: 'brand-canvas' };
  return null;
}
