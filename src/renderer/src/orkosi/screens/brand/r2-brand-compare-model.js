/**
 * r2-brand-compare-model.js — the two scenes of a look change, Now and With <look> (round two, branch r2-brand), drawn
 * from what GET …/brand/look holds and what POST …/brand/look/estimate answers (`typefaces: { own, now, look }`,
 * `free`, `pictures`, `credits`, `low`, `high`, `confidence`), the way the website's LookCard lays them side by side.
 * Pure: no React, no api.
 */

const faces = (t) => ({ heading: t?.heading || t?.display || '', body: t?.body || '' });

/**
 * The look the site wears now, as a scene: its tokens come with `present` (the stand-in's) or with the option marked
 * current; failing both, the ground and the button the server tells.
 */
export function nowScene(look, estimate) {
  const present = look?.present || {};
  const current = (look?.options || []).find((o) => o.current) || null;
  const tokens = present.tokens || current?.tokens || { bg: present.ground, primary: present.button, onPrimary: present.ground };
  const type = estimate?.typefaces?.now ? faces(estimate.typefaces.now) : { heading: present.headline || '', body: present.body || '' };
  return {
    id: 'now',
    label: 'Now',
    name: present.name || current?.name || '',
    tokens,
    heading: type.heading,
    body: type.body,
    weight: current?.typography?.displayWeight,
    radius: present.radius ?? current?.typography?.radius,
    words: current?.tagline || present.tagline || '',
  };
}

/** The picked look as a scene; with `keeping` the person's own typefaces stay on it */
export function nextScene(picked, estimate, keeping, now) {
  const own = keeping && now ? { heading: now.heading, body: now.body } : null;
  const type = own || (estimate?.typefaces?.look ? faces(estimate.typefaces.look) : faces(picked?.typography));
  return {
    id: 'next',
    label: `With ${picked?.name || 'the new look'}`,
    name: picked?.name || '',
    tokens: picked?.tokens || {},
    heading: type.heading,
    body: type.body,
    weight: picked?.typography?.displayWeight,
    radius: picked?.typography?.radius,
    words: picked?.tagline || '',
  };
}

/** Both, in order */
export function scenesOf(look, picked, estimate, keeping) {
  const now = nowScene(look, estimate);
  return [now, nextScene(picked, estimate, keeping, now)];
}

/** What changes between the two, in a few words each: the ground, the button, the typefaces */
export function changedWords(scenes) {
  const [now, next] = scenes;
  const out = [];
  const lower = (v) => String(v || '').toLowerCase();
  if (now.tokens?.bg && next.tokens?.bg && lower(now.tokens.bg) !== lower(next.tokens.bg)) out.push('the ground');
  if (now.tokens?.primary && next.tokens?.primary && lower(now.tokens.primary) !== lower(next.tokens.primary))
    out.push('the button colour');
  const nowFaces = [now.heading, now.body].filter(Boolean).join(' / ');
  const nextFaces = [next.heading, next.body].filter(Boolean).join(' / ');
  if (nowFaces && nextFaces && nowFaces !== nextFaces) out.push(`the typefaces (${nowFaces} to ${nextFaces})`);
  if (!out.length) return '';
  const list = out.length < 2 ? out[0] : `${out.slice(0, -1).join(', ')} and ${out.at(-1)}`;
  return `What changes: ${list}.`;
}

/** How sure the estimate is, as the server grades it (`confidence`), in a word for the price line; '' when not graded */
export function confidenceWords(estimate) {
  const c = String(estimate?.confidence || '').toLowerCase();
  if (c === 'high') return 'A firm figure.';
  if (c === 'medium') return 'A fair guess.';
  if (c === 'low') return 'A rough guess.';
  return '';
}
