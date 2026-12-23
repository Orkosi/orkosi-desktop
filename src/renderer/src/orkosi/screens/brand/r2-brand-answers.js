/**
 * r2-brand-answers.js — the answer of a route that removes something, read the way the server writes it. Pure, so a
 * test can read it with plain Node.
 *
 * `DELETE` routes of Orkosi answer `{ data: { id }, meta: { deleted: true } }` (backend/lib/response.js `deleted()`):
 * nothing of what was removed from comes back with it. A screen that holds a whole (the desk of the ads' look, the
 * list of design references) reads it again after one of these, instead of taking the answer as the whole.
 */

/** Is this the server saying only that something is gone, and not the thing it was removed from? */
export function isDeleted(body) {
  if (!body || typeof body !== 'object') return false;
  if (body.meta && body.meta.deleted === true) return true;
  // (an older shape some routes still write: `{ data: { deleted: true } }`, `{ deleted: true }`, `{ ok, id, key }`)
  const inner = body.data && typeof body.data === 'object' ? body.data : body;
  if (inner.deleted === true) return true;
  const keys = Object.keys(inner);
  return keys.length > 0 && keys.every((k) => ['ok', 'id', 'key', 'deleted'].includes(k));
}
