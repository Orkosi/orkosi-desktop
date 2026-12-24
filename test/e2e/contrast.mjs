// contrast.mjs — what a person cannot read: every piece of text and every small icon of the window whose colour
// stands too close to what is behind it (WCAG 2: 4.5 to 1 for text, 3 to 1 for large text and for icons).
//
// Two uses:
//   lowContrast(page)            what the window shows right now: a check asserts it is empty
//   watchContrast(app, file)     while a run goes on, every finding of every screen it visits is written to `file`
//                                (one JSON line each). launch.mjs starts it when CONTRAST names a file, so the whole
//                                suite walks the app once in each look: `npm run contrast`.
import fs from 'node:fs';

/**
 * In the page. Defines window.__lowContrast(): the findings of what is shown now. A colour is read by painting it
 * (so any way of writing a colour is understood), the ground behind a thing is every background from it up to the
 * first one that is not see-through, laid over each other. A ground that is a picture or a gradient is not judged.
 */
function install() {
  if (window.__lowContrast) return;
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  const read = new Map();
  /** A colour as [red, green, blue, how solid], or null for none. */
  const colourOf = (text) => {
    if (!text || text === 'none') return null;
    if (read.has(text)) return read.get(text);
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = 'rgba(0, 0, 0, 0)';
    pen.fillStyle = text;
    pen.fillRect(0, 0, 1, 1);
    const d = pen.getImageData(0, 0, 1, 1).data;
    const colour = [d[0], d[1], d[2], d[3] / 255];
    read.set(text, colour);
    return colour;
  };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const light = ([r, g, b]) => {
    const part = (v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    return 0.2126 * part(r) + 0.7152 * part(g) + 0.0722 * part(b);
  };
  const ratioOf = (a, b) => {
    const [more, less] = [light(a), light(b)].sort((x, y) => y - x);
    return (more + 0.05) / (less + 0.05);
  };
  const hex = (c) =>
    `#${c
      .slice(0, 3)
      .map((v) => Math.round(v).toString(16).padStart(2, '0'))
      .join('')}`;
  const parentOf = (node) => node.parentElement || node.getRootNode()?.host || null;

  /** The ground behind an element and how see-through the element is drawn; null when the ground is a picture. */
  const groundOf = (el) => {
    const layers = [];
    let seen = 1;
    for (let node = el; node; node = parentOf(node)) {
      const style = getComputedStyle(node);
      seen *= Number(style.opacity);
      if (style.backgroundImage !== 'none') return null;
      const colour = colourOf(style.backgroundColor);
      if (colour && colour[3] > 0) {
        layers.push(colour);
        if (colour[3] > 0.995) break;
      }
    }
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    let ground = dark ? [0, 0, 0, 1] : [255, 255, 255, 1];
    for (const colour of layers.reverse()) ground = over(colour, ground);
    return { ground, seen };
  };

  /** Shown to the person now: drawn, a size of its own, and on top at its middle (not under a dialog, not scrolled away). */
  const shown = (el) => {
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    const box = el.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) return false;
    const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return Boolean(top) && (el.contains(top) || top.contains(el));
  };
  /** A control painted in a colour of its own that stands out of what it lies on (a primary button). */
  const filled = (control) => {
    if (!control) return false;
    const own = colourOf(getComputedStyle(control).backgroundColor);
    if (!own || own[3] < 0.9 || getComputedStyle(control).backgroundImage !== 'none') return false;
    const under = control.parentElement && groundOf(control.parentElement);
    return Boolean(under) && ratioOf(over(own, under.ground), under.ground) >= 1.5;
  };
  const off = (el) => Boolean(el.closest(':disabled, [aria-disabled="true"], [inert]'));
  const whereOf = (el) => {
    const names = [];
    for (let node = el, i = 0; node && i < 4; node = node.parentElement, i += 1) {
      const classes = typeof node.className === 'string' ? node.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
      names.unshift(`${node.tagName.toLowerCase()}${classes.map((c) => `.${c}`).join('')}`);
    }
    return names.join(' > ');
  };
  const judge = (kind, el, paint, need, words) => {
    const colour = colourOf(paint);
    if (!colour || colour[3] === 0) return null;
    const behind = groundOf(el);
    if (!behind) return null;
    const drawn = over([colour[0], colour[1], colour[2], colour[3] * behind.seen], behind.ground);
    const ratio = ratioOf(drawn, behind.ground);
    if (ratio >= need) return null;
    const where = whereOf(el);
    return {
      key: `${kind}|${where}|${hex(drawn)}|${hex(behind.ground)}`,
      kind,
      words: String(words || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 60),
      ratio: Math.round(ratio * 100) / 100,
      need,
      colour: hex(drawn),
      ground: hex(behind.ground),
      where,
    };
  };

  window.__lowContrast = () => {
    const found = new Map();
    const keep = (finding) => finding && !found.has(finding.key) && found.set(finding.key, finding);
    // text: every element that holds words of its own
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const held = new Set();
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      if (node.nodeValue.trim().length < 1 || !node.parentElement) continue;
      held.add(node.parentElement);
    }
    for (const el of held) {
      if (el.closest('svg, script, style, noscript, option') || off(el) || !shown(el)) continue;
      const style = getComputedStyle(el);
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      const own = [...el.childNodes]
        .filter((n) => n.nodeType === 3)
        .map((n) => n.nodeValue)
        .join(' ');
      keep(judge('text', el, style.color, large ? 3 : 4.5, own));
    }
    // what is typed into a field, and the words a field shows while empty
    for (const el of document.querySelectorAll('input, textarea')) {
      if (/^(checkbox|radio|range|color|file|hidden|button|submit)$/.test(el.type) || off(el) || !shown(el)) continue;
      if (el.value) keep(judge('typed', el, getComputedStyle(el).color, 4.5, el.value));
      else if (el.placeholder) keep(judge('placeholder', el, getComputedStyle(el, '::placeholder').color, 4.5, el.placeholder));
    }
    // small icons: drawn in one colour, they must stand out of their ground like large text; on a filled button
    // (one whose own colour stands out of the page) an icon is read with the words beside it and needs what they need
    for (const svg of document.querySelectorAll('svg')) {
      const box = svg.getBoundingClientRect();
      if (box.width > 40 || box.height > 40 || off(svg) || !shown(svg)) continue;
      const shapes = [...svg.querySelectorAll('path, circle, rect, line, polyline, polygon, ellipse')].slice(0, 24);
      if (!shapes.length) continue;
      const paints = shapes.map((shape) => {
        const style = getComputedStyle(shape);
        return style.fill !== 'none' && colourOf(style.fill)?.[3] > 0 ? style.fill : style.stroke;
      });
      // drawn in several colours it is a picture (a face, a logo in its colours), not an icon: not judged
      if (new Set(paints).size > 1) continue;
      const paint = paints[0];
      const control = svg.closest('button, a, [role="button"]');
      // a logo in its maker's own colour is that maker's to choose; on a filled button it is drawn in the
      // button's text colour instead (styles.css) and is judged like any icon there
      if (svg.dataset.mark === 'own' && !filled(control)) continue;
      const label = svg.getAttribute('aria-label') || control?.textContent || svg.closest('[title]')?.title;
      keep(judge('icon', svg, paint, filled(control) ? 4.5 : 3, label || 'icon'));
    }
    return [...found.values()];
  };
}

/** What the window shows now that cannot be read. */
export async function lowContrast(page) {
  await page.evaluate(install);
  return page.evaluate(() => window.__lowContrast());
}

/** One line a finding, for a failed check's message. */
export const said = (findings) =>
  findings.map((f) => `  ${f.kind} "${f.words}" ${f.colour} on ${f.ground} = ${f.ratio} (needs ${f.need}) at ${f.where}`).join('\n');

/**
 * Watches every window of a run: each time a screen settles, what cannot be read on it is written to `file`.
 * @param {import('playwright-core').ElectronApplication} app
 * @param {string} file one JSON line a finding, with the look ('light' | 'dark') and the run's name
 */
export async function watchContrast(app, file, { look = 'light', run = '' } = {}) {
  const told = new Set();
  await app.context().exposeBinding('__contrastFound', (_source, findings) => {
    const fresh = findings.filter((f) => !told.has(f.key));
    for (const f of fresh) told.add(f.key);
    if (fresh.length) fs.appendFileSync(file, fresh.map((f) => `${JSON.stringify({ look, run, ...f })}\n`).join(''));
  });
  const watch = () => {
    // (the app's own page only: a document drawn in a frame, an e-mail in its brand, is not a screen of the app,
    // and a frame that runs no script has no document yet when this is put into it)
    if (window.top !== window || !document.documentElement) return;
    if (window.__contrastWatched) return;
    window.__contrastWatched = true;
    let timer = 0;
    const tell = () => window.__lowContrast && window.__contrastFound?.(window.__lowContrast());
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(tell, 450); // after the screen settled: a colour on its way in is not a finding
    };
    new MutationObserver(soon).observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'hidden', 'open', 'aria-expanded', 'aria-selected', 'aria-current'],
    });
    soon();
  };
  const start = async (page) => {
    await page.evaluate(install).catch(() => {});
    await page.evaluate(watch).catch(() => {});
  };
  await app.context().addInitScript(install);
  await app.context().addInitScript(watch);
  for (const page of app.windows()) await start(page);
  app.on('window', start);
}
