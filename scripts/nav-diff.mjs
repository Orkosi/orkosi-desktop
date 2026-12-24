/**
 * nav-diff.mjs — what the website's left bar and icon set have changed since the app's copy was taken, in words a
 * person can act on. Pure: two copies in, a list of lines out (`scripts/sync-nav.mjs --check` prints them).
 */

/** The fields of a page that the app's bar draws or routes by. */
const PAGE_FIELDS = ['label', 'group', 'parent', 'icon', 'scope', 'path', 'webPath'];

const byId = (list) => new Map((list || []).map((item) => [item.id, item]));
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * @param {{ sections?: object[], groups?: object[], pages?: object[] }} copy  what the app holds (`nav.json`)
 * @param {{ sections?: object[], groups?: object[], pages?: object[] }} web   what the website says now
 * @returns {string[]} one line a difference; empty when the copy is the website's bar
 */
export function diffNav(copy, web) {
  const lines = [];
  for (const [kind, name] of [
    ['sections', 'section'],
    ['groups', 'group'],
    ['pages', 'page'],
  ]) {
    const had = byId(copy[kind]);
    const has = byId(web[kind]);
    for (const [id, item] of has) {
      if (!had.has(id)) lines.push(`new ${name} on the website: ${id} (${item.label})`);
    }
    for (const [id, item] of had) {
      if (!has.has(id)) lines.push(`${name} gone from the website: ${id} (${item.label})`);
    }
    for (const [id, item] of has) {
      const old = had.get(id);
      if (!old) continue;
      const fields = kind === 'pages' ? PAGE_FIELDS : ['label', 'section', 'icon'];
      const moved = fields.filter((f) => !same(old[f], item[f]));
      if (moved.length) {
        lines.push(`${name} ${id} changed its ${moved.map((f) => `${f} (${old[f] ?? 'none'} → ${item[f] ?? 'none'})`).join(', ')}`);
      }
    }
    const order = (list) => (list || []).map((item) => item.id).filter((id) => had.has(id) && has.has(id));
    if (!same(order(copy[kind]), order(web[kind]))) lines.push(`the ${kind} stand in another order on the website`);
  }
  return lines;
}

/**
 * @param {Record<string, string[]>} copy  the app's icon set (`glyphs-web.json`)
 * @param {Record<string, string[]>} web   the website's icon set now
 * @returns {string[]}
 */
export function diffIcons(copy, web) {
  const lines = [];
  for (const name of Object.keys(web)) {
    if (!(name in copy)) lines.push(`new icon on the website: ${name}`);
    else if (!same(copy[name], web[name])) lines.push(`icon redrawn on the website: ${name}`);
  }
  for (const name of Object.keys(copy)) {
    if (!(name in web)) lines.push(`icon gone from the website: ${name}`);
  }
  return lines;
}
