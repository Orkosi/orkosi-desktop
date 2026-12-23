'use strict';

/**
 * filled-button-icons.test.js — an icon on a filled button (primary, danger) is drawn in the colour of the button's
 * words. A rule that greys "the icons of the buttons of this bar" also greys the icon of a filled button of that
 * bar, where grey on the fill cannot be read (Hand back above a chat, 0.13.0). So no rule of the app's stylesheets
 * may colour an icon inside `.btn` in general: it names the quiet buttons (`.btn:not(.btn-primary):not(.btn-danger)`,
 * `.btn-ghost`, `.icon-btn`) or the filled ones.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', 'src', 'renderer', 'src');
const sheets = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return sheets(file);
    return entry.name.endsWith('.css') ? [file] : [];
  });

test('no stylesheet colours the icon of every button of a place, the filled ones included', () => {
  const found = [];
  for (const file of sheets(root)) {
    const css = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!/(^|[;\s])(color|fill)\s*:/.test(body)) continue;
      if (/(^|[;\s])(color|fill)\s*:\s*(inherit|currentColor)/i.test(body)) continue;
      for (const selector of selectors.split(',').map((s) => s.trim())) {
        // a plain `.btn` (no kind named, none excluded) followed by an icon
        if (/\.btn(?![-\w])(?!:not\(\.btn-primary\))[^,]*\s(svg|img|\.px-icon|\.tool-icon)/.test(selector))
          found.push(`${path.relative(root, file)}: ${selector}`);
      }
    }
  }
  assert.deepEqual(found, [], 'name the quiet buttons: .btn:not(.btn-primary):not(.btn-danger)');
});
