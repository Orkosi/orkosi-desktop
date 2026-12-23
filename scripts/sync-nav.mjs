/**
 * sync-nav.mjs — the left bar of the Orkosi web app, copied as data: its sections, its groups and its pages, in the
 * web app's own order, with the drawing of each one's icon. The app draws its own bar from this copy, so the two
 * bars say the same thing; nothing of a web page is shown.
 *
 *   node scripts/sync-nav.mjs <path of the Orkosi repository>
 *
 * Reads frontend/src/components/CustomerSidebar/navPages.js (plain data, no framework) and the pixel icons of
 * frontend/src/icons/glyphs, and writes src/renderer/src/orkosi/nav.json and src/renderer/src/glyphs-web.json (the
 * whole icon set, by name). Run it again when the web bar changes.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const repo = path.resolve(process.argv[2] || '');
const src = path.join(repo, 'frontend', 'src');
const navFile = path.join(src, 'components', 'CustomerSidebar', 'navPages.js');
if (!process.argv[2] || !fs.existsSync(navFile)) {
  console.error('Give the path of the Orkosi repository: node scripts/sync-nav.mjs ~/orkosi');
  process.exit(2);
}
const nav = await import(pathToFileURL(navFile).href);
const aliases = JSON.parse(fs.readFileSync(path.join(src, 'icons', 'aliases.json'), 'utf8'));

/** `LayoutDashboard` → `layout-dashboard`, `BarChart3` → its alias `chart-column`, `Building2` → `building-2`. */
const slugOf = (name) =>
  aliases[name] ||
  String(name)
    .replace(/Icon$/, '')
    .replace(/([a-z])([A-Z0-9])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();
const rowsOf = (slug) => {
  const file = path.join(src, 'icons', 'glyphs', `${slug}.js`);
  if (!fs.existsSync(file)) return null;
  const rows = [...fs.readFileSync(file, 'utf8').matchAll(/'([.#]{15})'/g)].map((m) => m[1]);
  return rows.length === 15 ? rows : null;
};

const icons = {};
const missing = [];
const iconOf = (name) => {
  if (!name) return null;
  const slug = slugOf(name);
  if (!icons[slug]) {
    const rows = rowsOf(slug);
    if (!rows) {
      missing.push(`${name} (${slug})`);
      return null;
    }
    icons[slug] = rows;
  }
  return slug;
};

const plain = (v) => (typeof v === 'string' && v ? v : undefined);
const groups = nav.NAV_GROUPS.map((g) => ({ id: g.id, label: g.label, section: g.section, icon: iconOf(g.icon), hint: plain(g.hint) }));
const groupIds = new Set(groups.map((g) => g.id));
/** The group a page belongs to: the end of its chain of parents. */
const byId = new Map(nav.NAV_PAGES.map((p) => [p.id, p]));
const groupOf = (page) => {
  let at = page;
  for (let n = 0; at && n < 6; n += 1) {
    if (groupIds.has(at.parent)) return at.parent;
    at = byId.get(at.parent);
  }
  return null;
};
const pages = nav.NAV_PAGES.filter((p) => p.kind !== 'group').map((p) => ({
  id: p.id,
  label: p.label,
  group: groupOf(p),
  parent: groupIds.has(p.parent) ? undefined : plain(p.parent),
  icon: iconOf(p.icon),
  scope: p.scope === 'organization' ? 'organization' : 'product',
  path: typeof p.path === 'string' ? p.path : '',
  webPath: plain(p.accountPath),
  roles: Array.isArray(p.roles) ? p.roles : undefined,
  hint: plain(p.hint),
  keywords: plain(p.keywords),
}));
const lost = pages.filter((p) => !p.group).map((p) => p.id);
if (lost.length) {
  console.error(`These pages have no group: ${lost.join(', ')}`);
  process.exit(1);
}
if (missing.length) {
  console.error(`No drawing was found for: ${missing.join(', ')}`);
  process.exit(1);
}
const out = {
  from: 'frontend/src/components/CustomerSidebar/navPages.js',
  sections: nav.NAV_SECTIONS.map((s) => ({ id: s.id, label: s.label })),
  groups,
  pages,
};
const target = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'renderer', 'src', 'orkosi', 'nav.json');
fs.writeFileSync(target, `${JSON.stringify(out)}\n`);
// every drawing of the web app's icon set, by its name: a screen of the app uses the icon the web page uses
const all = {};
for (const file of fs.readdirSync(path.join(src, 'icons', 'glyphs')).sort()) {
  if (!file.endsWith('.js')) continue;
  const rows = rowsOf(file.slice(0, -3));
  if (rows) all[file.slice(0, -3)] = rows;
}
fs.writeFileSync(path.join(path.dirname(target), '..', 'glyphs-web.json'), `${JSON.stringify(all)}\n`);
console.log(`${Object.keys(all).length} drawings of the icon set → src/renderer/src/glyphs-web.json`);
console.log(
  `${out.sections.length} sections, ${groups.length} groups, ${pages.length} pages, ${Object.keys(icons).length} drawings → ${path.relative(process.cwd(), target)}`,
);
