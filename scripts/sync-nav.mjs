/**
 * sync-nav.mjs — the left bar of the Orkosi web app, copied as data: its sections, its groups and its pages, in the
 * web app's own order, with the drawing of each one's icon. The app draws its own bar from this copy, so the two
 * bars say the same thing; nothing of a web page is shown.
 *
 *   node scripts/sync-nav.mjs <path of the Orkosi repository>                  takes the copy from its checkout
 *   node scripts/sync-nav.mjs <path> --ref origin/dev                          from that branch, whatever is checked out
 *   node scripts/sync-nav.mjs <path> [--ref origin/dev] --check                writes nothing: names what the website
 *                                                                              changed since the copy; exit 1 when it did
 *
 * Reads frontend/src/components/CustomerSidebar/navPages.js (plain data, no framework) and the pixel icons of
 * frontend/src/icons/glyphs, and writes src/renderer/src/orkosi/nav.json and src/renderer/src/glyphs-web.json (the
 * whole icon set, by name). nav.json remembers the commit it was taken from. `--check` is a step of every release
 * (docs/RELEASE.md): a page the website gained is a screen to draw or a line of nav-desktop.json saying why not.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { diffNav, diffIcons } from './nav-diff.mjs';

const args = process.argv.slice(2);
const check = args.includes('--check');
const refAt = args.indexOf('--ref');
const ref = refAt >= 0 ? args[refAt + 1] : null;
const given = args.find((a, i) => !a.startsWith('--') && i !== refAt + 1);
const repo = path.resolve(given || '');
const git = (...words) => execFileSync('git', ['-C', repo, ...words], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).trim();

/** With --ref the website's files are read from that branch into a folder of their own, removed at the end. */
let taken = null;
if (given && ref) {
  taken = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-web-'));
  const tar = execFileSync('git', ['-C', repo, 'archive', ref, ':(glob)frontend/src/**/*.js', ':(glob)frontend/src/icons/*.json'], {
    maxBuffer: 256 * 1024 * 1024,
  });
  execFileSync('tar', ['-x', '-C', taken], { input: tar });
  process.on('exit', () => fs.rmSync(taken, { recursive: true, force: true }));
}
const src = path.join(taken || repo, 'frontend', 'src');
const navFile = path.join(src, 'components', 'CustomerSidebar', 'navPages.js');
if (!given || !fs.existsSync(navFile)) {
  console.error('Give the path of the Orkosi repository: node scripts/sync-nav.mjs ~/orkosi [--ref origin/dev] [--check]');
  process.exit(2);
}
/** The commit the copy is taken from, when the folder is a git checkout. */
const source = (() => {
  try {
    const at = ref || 'HEAD';
    return {
      ref: ref || git('rev-parse', '--abbrev-ref', 'HEAD'),
      commit: git('rev-parse', '--short=10', at),
      date: git('log', '-1', '--format=%cI', at),
    };
  } catch {
    return null;
  }
})();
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
  ...(source ? { source } : {}),
  sections: nav.NAV_SECTIONS.map((s) => ({ id: s.id, label: s.label })),
  groups,
  pages,
};
const target = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'renderer', 'src', 'orkosi', 'nav.json');
const glyphsTarget = path.join(path.dirname(target), '..', 'glyphs-web.json');
// every drawing of the web app's icon set, by its name: a screen of the app uses the icon the web page uses
const all = {};
for (const file of fs.readdirSync(path.join(src, 'icons', 'glyphs')).sort()) {
  if (!file.endsWith('.js')) continue;
  const rows = rowsOf(file.slice(0, -3));
  if (rows) all[file.slice(0, -3)] = rows;
}

if (check) {
  const copy = JSON.parse(fs.readFileSync(target, 'utf8'));
  // (through JSON, so a field the website leaves empty compares as the copy holds it: absent)
  const lines = [...diffNav(copy, JSON.parse(JSON.stringify(out))), ...diffIcons(JSON.parse(fs.readFileSync(glyphsTarget, 'utf8')), all)];
  const was = copy.source ? `${copy.source.commit} of ${String(copy.source.date).slice(0, 10)}` : 'a commit that was not written down';
  const now = source ? `${source.commit} of ${String(source.date).slice(0, 10)} (${source.ref})` : 'the folder given';
  if (!lines.length) {
    console.log(
      `IN STEP: the bar (${pages.length} pages) and the icon set (${Object.keys(all).length}) are the website's at ${now}. The copy is from ${was}.`,
    );
    process.exit(0);
  }
  console.log(
    `BEHIND: the website at ${now} has ${lines.length} change${lines.length === 1 ? '' : 's'} the app's copy (from ${was}) lacks:`,
  );
  for (const line of lines) console.log(`  - ${line}`);
  console.log('Take them with the same command without --check, then draw the new screens or say in nav-desktop.json why not.');
  process.exit(1);
}

/** Written the way the repository formats its files, so the copy never fails the format check. */
const formatted = async (file, value) => {
  const text = `${JSON.stringify(value)}\n`;
  try {
    const prettier = await import('prettier');
    return await prettier.format(text, { ...(await prettier.resolveConfig(file)), filepath: file });
  } catch {
    return text;
  }
};
fs.writeFileSync(target, await formatted(target, out));
fs.writeFileSync(glyphsTarget, await formatted(glyphsTarget, all));
console.log(`${Object.keys(all).length} drawings of the icon set → src/renderer/src/glyphs-web.json`);
console.log(
  `${out.sections.length} sections, ${groups.length} groups, ${pages.length} pages, ${Object.keys(icons).length} drawings → ${path.relative(process.cwd(), target)}${source ? ` (from ${source.commit})` : ''}`,
);
