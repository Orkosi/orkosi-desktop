/**
 * r2-host-vars.js — the pure part of the Config vars page: whether a variable's value can be shown on request, and
 * what its value cell says. The server lists a secret without its value; GET …/env-vars/:key/reveal answers one
 * custom secret in clear to an owner or admin (credentials:write, routes/customer-apps/_secret-access.js) and logs
 * who asked. A secret Orkosi manages is never revealed (the server refuses it). No React; tested in
 * test/r2-host-vars.test.js.
 */

/** The key a revealed value is kept under on the screen: a part's variable is its own. */
export const revealKey = (v) => `${v?.component || ''}:${v?.key || ''}`;

/**
 * Whether a Reveal button stands by this variable: a secret of the customer's own, with a value of its own (not a
 * reference to another variable, not one generated at the deploy), of the product itself (the route reveals the
 * environment's variables; a part's are written through their part and not read back), to a caller who may act.
 * @param {{ is_secret?: boolean, managed?: boolean, source?: string|null, component?: string|null }} v
 * @param {boolean} can the caller is an owner or an admin
 */
export function revealable(v, can) {
  if (!can || !v?.is_secret || v.managed || v.component) return false;
  return !v.source || v.source === 'literal';
}

/**
 * What the value cell says: `dots` for a secret not asked for, `clear` with the value once revealed (`empty` when
 * the value revealed is blank), `reference`, `generated`, or `plain` with the value.
 * @param {{ is_secret?: boolean, value?: string|null, source?: string|null, reference?: string|null, generated?: string|null }} v
 * @param {string|undefined} revealed the value answered by the reveal route, undefined when not asked
 * @returns {{ kind: 'dots'|'clear'|'empty'|'reference'|'generated'|'plain', text: string }}
 */
export function valueCell(v, revealed) {
  if (v?.source === 'reference') return { kind: 'reference', text: `from ${v.reference || ''}`.trim() };
  if (v?.source === 'generated')
    return { kind: 'generated', text: v.generated === 'minted' ? 'Generated' : 'Generated at the first deploy' };
  if (v?.is_secret) {
    if (revealed === undefined) return { kind: 'dots', text: '••••••••' };
    return revealed === '' ? { kind: 'empty', text: '(empty)' } : { kind: 'clear', text: String(revealed) };
  }
  return { kind: 'plain', text: v?.value == null ? '' : String(v.value) };
}
