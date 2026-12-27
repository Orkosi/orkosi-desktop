'use strict';

/**
 * orkosi-look.test.js — rules of the look of Orkosi's screens that a stylesheet can break quietly: no tabular
 * figures (Onest pads its tabular 1, so "11 Dec" reads "1 1 Dec"), one floor for the size of a chart's ticks, a
 * removing button outlined and never filled, a dialog that never grows past the window, and the one place of money
 * and of counters (no second formatter in a screen).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', 'src', 'renderer', 'src', 'orkosi');
const files = (dir, ext, out = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files(full, ext, out);
    else if (ext.test(entry.name)) out.push(full);
  }
  return out;
};
const read = (file) => fs.readFileSync(file, 'utf8');
const kitCss = () => read(path.join(root, 'orkosi.css'));

test('no tabular figures anywhere in the stylesheets of the app', () => {
  // (the whole interface, the window and the Build place too: the face is the same one)
  const all = path.join(root, '..');
  const wrong = files(all, /\.css$/).filter((f) => /font-variant-numeric:\s*tabular-nums/.test(read(f)));
  assert.deepEqual(
    wrong.map((f) => path.relative(all, f)),
    [],
  );
});

test('the ticks of a chart have one floor: 11 px, and no screen draws them smaller', async () => {
  const { AXIS_FONT_PX } = await import('../src/renderer/src/orkosi/chart-scale.js');
  assert.equal(AXIS_FONT_PX, 11);
  const rule = /\.ok-chart-axis\s*\{[^}]*font-size:\s*([\d.]+)px/.exec(kitCss());
  assert.ok(rule, 'the kit sets the size of a tick');
  assert.equal(Number(rule[1]), AXIS_FONT_PX);
  for (const f of files(root, /\.css$/)) {
    const own = /\.ok-chart-axis[^{]*\{[^}]*font-size/.exec(read(f));
    assert.ok(!own || f.endsWith('orkosi.css'), `${path.relative(root, f)} sets its own tick size`);
  }
});

test('a chart is drawn at its real width: every chart figure measures its box', () => {
  // (an SVG scaled from a fixed width shrinks its ticks with the panel)
  for (const f of files(root, /\.jsx$/)) {
    const s = read(f);
    if (!/className=\{?["'`]ok-chart\b/.test(s) && !/className="ok-chart /.test(s)) continue;
    assert.ok(/useChartWidth\(/.test(s), `${path.relative(root, f)} draws a chart without measuring its width`);
    assert.ok(!/const W = 720;/.test(s), `${path.relative(root, f)} draws a chart 720 units wide`);
  }
});

test('a removing button is outlined in the danger colour, never filled', () => {
  const css = kitCss();
  const rule = /\.btn-danger\s*\{([^}]*)\}/.exec(css);
  assert.ok(rule);
  assert.match(rule[1], /background:\s*transparent/);
  assert.match(rule[1], /color:\s*var\(--danger\)/);
});

test('a dialog has one footer row, a body that scrolls, and sizes for small and wide content', () => {
  const css = kitCss();
  assert.match(css, /\.ok-modal-body\s*\{[^}]*overflow-y:\s*auto/);
  assert.match(css, /\.ok-modal-body\.is-scroll/);
  assert.match(css, /data-size='narrow'\]\)\s*\{\s*width:\s*420px/);
  assert.match(css, /data-size='wide'\]\)\s*\{\s*width:\s*760px/);
  // Close / Cancel stays at the left, also in a footer row a screen gives the Modal itself
  assert.match(
    css,
    /\.ok-modal-foot > \.btn-ghost:first-child,\s*\.dialog \.ok-modal-body \+ \.row > \.btn-ghost:first-child\s*\{\s*margin-right:\s*auto/,
  );
  const kit = read(path.join(root, 'kit.jsx'));
  assert.match(kit, /wide=\{shape === 'full'\}/, 'only "full" takes the window-wide dialog');
});

test('money and counters have one home: no screen writes its own currency format or a slash counter', () => {
  // "{used}/{limit}" in JSX, or a template with a count on both sides of the slash (a path `${base}/${id}` is not one)
  const figure = '(count|num\\(|used|limit|total|length|size|members?|shown|done)';
  const counter = new RegExp(
    `(?<!\\$)\\{[^}\\n]+\\}/\\{[^}\\n]+\\}|\\$\\{[^}\\n]*${figure}[^}\\n]*\\}/\\$\\{[^}\\n]*${figure}[^}\\n]*\\}`,
    'i',
  );
  for (const f of files(root, /\.(jsx|js)$/)) {
    if (f.endsWith('format.js')) continue;
    const s = read(f);
    assert.ok(!/style:\s*'currency'/.test(s), `${path.relative(root, f)} formats money on its own`);
    assert.ok(
      !counter.test(s.replace(/[^\n]*\/\/[^\n]*/g, '')) || /repo\.owner/.test(s),
      `${path.relative(root, f)} writes a counter with a slash`,
    );
  }
});

test('the browser’s own boxes look like the app’s fields: no spinner, no resize grip, a muted calendar glyph', () => {
  const css = kitCss();
  assert.match(css, /::-webkit-inner-spin-button[^{]*\{[^}]*-webkit-appearance:\s*none/);
  assert.match(css, /textarea\.input\s*\{\s*resize:\s*none/);
  assert.match(css, /::-webkit-calendar-picker-indicator\s*\{[^}]*opacity/);
});

test('a table wider than its window says so at the edge that hides more, and never with a gradient ground', () => {
  const css = kitCss();
  assert.match(css, /\.ok-table-edge\[data-edge=(?:'|")?right(?:'|")?\]/);
  assert.match(css, /\.ok-table-edge\[data-edge=(?:'|")?left(?:'|")?\]/);
  assert.match(css, /\.ok-table-edge::before,\s*\.ok-table-edge::after\s*\{[^}]*pointer-events:\s*none/);
  // the shade is an overlay on the edge box, never the table's own background (the contrast check reads text on it)
  const wrap = css.match(/\.ok-table-wrap\s*\{([^}]*)\}/)?.[1] || '';
  assert.doesNotMatch(wrap, /gradient/);
});

test('one menu of actions: the kit’s Menu, and no screen keeps a styling of its own', () => {
  const css = kitCss();
  assert.match(css, /\.ok-more-list\s*\{/);
  assert.match(css, /\.ok-more-list \.is-danger\s*\{[^}]*var\(--danger\)/);
  for (const file of files(root, /\.css$/)) {
    const own = read(file).match(/\.(hm|sc|ada)-menu(?:-list)?\s*[{,]/g);
    assert.equal(own, null, `${path.relative(root, file)} styles a menu of its own: ${own?.join(' ')}`);
  }
  for (const file of files(root, /\.jsx$/)) {
    const local = read(file).match(/^(?:export )?function Menu\(/m);
    assert.ok(!local || file.endsWith('kit.jsx'), `${path.relative(root, file)} declares a Menu of its own`);
  }
});

test('a filled button that repeats per row is outlined; a disabled main button has a flat look of its own', () => {
  const css = kitCss();
  assert.match(css, /\.ok-table \.btn-primary,\s*\.ok-rows \.btn-primary,\s*\.ok-repeat \.btn-primary\s*\{/);
  assert.match(css, /\.btn-primary:disabled\s*\{[^}]*background:\s*var\(--soft\)/);
  assert.match(css, /\.ok-slot\s*\{[^}]*width:\s*30px/);
});
