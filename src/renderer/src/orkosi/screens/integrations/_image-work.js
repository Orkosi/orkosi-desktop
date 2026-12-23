/**
 * _image-work.js — work on a picture of this computer, in the app and nowhere else: its size, its weight, its colours
 * and the icons of a website. The rules are the website's (its lib/canvas-image.js, lib/palette.js, lib/ico.js).
 */

const TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** The picture upright, as a photo of a phone is meant to be seen. */
export async function decode(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(`${file.name || 'This file'} could not be read as a picture.`);
  }
}

const canvasOf = (width, height) => {
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
};

/** The size asked for, and the part of the picture that fills it. */
function placed({ width: w, height: h }, { width, height, fit = 'inside', enlarge = false }) {
  const all = { sx: 0, sy: 0, sw: w, sh: h };
  if (!width && !height) return { ...all, w, h };
  let scale = !width ? height / h : !height ? width / w : Math.min(width / w, height / h);
  if (width && height && fit !== 'inside') {
    if (!enlarge && (width > w || height > h)) return { ...all, w, h };
    if (fit === 'fill') return { ...all, w: width, h: height };
    scale = Math.max(width / w, height / h);
    const sw = width / scale;
    const sh = height / scale;
    return { sx: (w - sw) / 2, sy: (h - sh) / 2, sw, sh, w: width, h: height };
  }
  if (!enlarge) scale = Math.min(scale, 1);
  return { ...all, w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

async function drawn(source, at, type, quality) {
  const { canvas, ctx } = canvasOf(at.w, at.h);
  if (type === 'image/jpeg') {
    ctx.fillStyle = 'white'; // a JPG has no transparency
    ctx.fillRect(0, 0, at.w, at.h);
  }
  ctx.drawImage(source, at.sx, at.sy, at.sw, at.sh, 0, 0, at.w, at.h);
  return canvas.convertToBlob(type === 'image/png' ? { type } : { type, quality: quality / 100 });
}

const named = (name, type, tail = '') => `${String(name || 'picture').replace(/\.[^.]+$/, '')}${tail}.${EXT[type]}`;
const typeOf = (file, format) => TYPES[format] || (EXT[file.type] ? file.type : 'image/png');

/** A picture made smaller or larger: `{ width, height, fit, enlarge, format, quality }`. */
export async function resize(file, options) {
  const source = await decode(file);
  const type = typeOf(file, options.format);
  const at = placed(source, options);
  const blob = await drawn(source, at, type, options.quality || 85);
  const before = `${source.width} x ${source.height}`;
  source.close();
  return { name: named(file.name, type, `-${at.w}x${at.h}`), blob, before, after: `${at.w} x ${at.h}` };
}

/** A picture made lighter: `{ quality, max_dimension, format }`. It is kept as it was when nothing is gained. */
export async function compress(file, options) {
  const source = await decode(file);
  const type = typeOf(file, options.format);
  const most = options.max_dimension;
  const at = placed(source, { width: most, height: most });
  const blob = await drawn(source, at, type, options.quality || 80);
  const same = blob.size >= file.size && type === file.type && at.w === source.width;
  source.close();
  return { name: named(file.name, type, '-small'), blob: same ? file : blob, saved: same ? 0 : (1 - blob.size / file.size) * 100 };
}

// ── the colours of a picture ──────────────────────────────────────────────────────────────────────────────────────

const spreadOf = (box) => {
  const ranges = [0, 1, 2].map((c) => {
    let low = 255;
    let high = 0;
    for (const p of box) {
      low = Math.min(low, p[c]);
      high = Math.max(high, p[c]);
    }
    return high - low;
  });
  const widest = Math.max(...ranges);
  return { channel: ranges.indexOf(widest), widest };
};

/** Median cut: the box that is large and spread out is split until there are enough. */
function boxesOf(pixels, count) {
  const list = [pixels];
  while (list.length < count) {
    const scored = list.map((box, at) => {
      const spread = box.length < 2 ? { widest: 0 } : spreadOf(box);
      return { at, ...spread, score: spread.widest * Math.log(box.length + 1) };
    });
    const best = scored.reduce((a, b) => (b.score > a.score ? b : a));
    if (!best.score) break;
    const sorted = [...list[best.at]].sort((a, b) => a[best.channel] - b[best.channel]);
    const middle = Math.floor(sorted.length / 2);
    list.splice(best.at, 1, sorted.slice(0, middle), sorted.slice(middle));
  }
  return list;
}

const hexOf = (rgb) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();

function hslOf(rgb) {
  const [r, g, b] = rgb.map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, Math.round(l * 100)];
  const s = d / (l > 0.5 ? 2 - max - min : max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round(h * 60), Math.round(s * 100), Math.round(l * 100)];
}

const NAMES = ['primary', 'secondary', 'tertiary', 'quaternary', 'quinary', 'senary'];

/** The most used colours of a picture, its accent, and the same as CSS: what the server's own tool answers. */
export async function palette(file, count) {
  const source = await decode(file);
  const at = placed(source, { width: 200, height: 200 });
  const { ctx } = canvasOf(at.w, at.h);
  ctx.drawImage(source, 0, 0, at.w, at.h);
  source.close();
  const { data } = ctx.getImageData(0, 0, at.w, at.h);
  const pixels = [];
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] >= 128) pixels.push([data[i], data[i + 1], data[i + 2]]);
  if (!pixels.length) throw new Error('This picture has no colour to read.');
  const found = boxesOf(pixels, Math.max(count * 4, 16))
    .map((box) => ({
      rgb: [0, 1, 2].map((c) => Math.round(box.reduce((sum, p) => sum + p[c], 0) / box.length)),
      share: box.length / pixels.length,
    }))
    .sort((a, b) => b.share - a.share);
  const apart = (a, b) => Math.hypot(...a.rgb.map((v, c) => v - b.rgb[c])) >= 18;
  const kept = [];
  for (const c of found) {
    const like = kept.find((k) => !apart(k, c));
    if (like)
      like.share += c.share; // (the cut splits one flat colour into several boxes: they are one colour)
    else if (kept.length < count) kept.push({ ...c });
  }
  const strong = (list) => [...list].sort((a, b) => hslOf(b.rgb)[1] - hslOf(a.rgb)[1])[0];
  const other = strong(found.filter((c) => c.share >= 0.002 && kept.every((k) => apart(k, c))));
  const accent = hexOf((other && hslOf(other.rgb)[1] > 15 ? other : strong(kept)).rgb);
  const colors = kept.map((c, n) => {
    const [h, s, l] = hslOf(c.rgb);
    return {
      name: NAMES[n] || `color-${n + 1}`,
      hex: hexOf(c.rgb),
      rgb: `rgb(${c.rgb.join(', ')})`,
      hsl: `hsl(${h}, ${s}%, ${l}%)`,
      share: c.share * 100,
    };
  });
  const lines = [...colors.map((c) => `  --color-${c.name}: ${c.hex};`), `  --color-accent: ${accent};`];
  return { colors, accent, css: `:root {\n${lines.join('\n')}\n}` };
}

// ── the icons of a website ────────────────────────────────────────────────────────────────────────────────────────

function icon(source, size, { shape, background }) {
  const { canvas, ctx } = canvasOf(size, size);
  ctx.beginPath();
  if (shape === 'circle') ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  else ctx.roundRect(0, 0, size, size, shape === 'rounded' ? size * 0.22 : 0);
  ctx.clip();
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, size, size);
  }
  const box = shape === 'square' ? size : size * 0.8;
  const scale = Math.min(box / source.width, box / source.height);
  const w = source.width * scale;
  const h = source.height * scale;
  ctx.drawImage(source, (size - w) / 2, (size - h) / 2, w, h);
  return canvas.convertToBlob({ type: 'image/png' });
}

/** An .ico: a short directory, then the pictures as PNG. */
function icoOf(frames) {
  const head = 6 + 16 * frames.length;
  const out = new Uint8Array(frames.reduce((n, f) => n + f.data.length, head));
  const view = new DataView(out.buffer);
  view.setUint16(2, 1, true);
  view.setUint16(4, frames.length, true);
  let offset = head;
  frames.forEach((f, i) => {
    const at = 6 + i * 16;
    out[at] = f.size;
    out[at + 1] = f.size;
    view.setUint16(at + 4, 1, true);
    view.setUint16(at + 6, 32, true);
    view.setUint32(at + 8, f.data.length, true);
    view.setUint32(at + 12, offset, true);
    out.set(f.data, offset);
    offset += f.data.length;
  });
  return new Blob([out], { type: 'image/x-icon' });
}

const PNGS = [
  [16, 'favicon-16x16.png'],
  [32, 'favicon-32x32.png'],
  [180, 'apple-touch-icon.png'],
  [192, 'icon-192.png'],
  [512, 'icon-512.png'],
];

/** The files a website's icon needs, and the lines for the head of its pages: `{ shape, background, site_name }`. */
export async function favicon(file, options) {
  const source = await decode(file);
  const files = [];
  for (const [size, name] of PNGS) files.push({ name, blob: await icon(source, size, options) });
  const frames = [];
  for (const size of [16, 32, 48]) frames.push({ size, data: new Uint8Array(await (await icon(source, size, options)).arrayBuffer()) });
  source.close();
  const name = options.site_name || '';
  const colour = options.background ? { theme_color: options.background, background_color: options.background } : {};
  const icons = [192, 512].map((size) => ({ src: `/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png' }));
  const manifest = JSON.stringify({ name, short_name: name, icons, ...colour, display: 'standalone' }, null, 2);
  files.unshift({ name: 'favicon.ico', blob: icoOf(frames) });
  files.push({ name: 'site.webmanifest', blob: new Blob([manifest], { type: 'application/manifest+json' }) });
  const snippet = [
    '<link rel="icon" href="/favicon.ico" sizes="48x48">',
    '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">',
    '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">',
    '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">',
    '<link rel="manifest" href="/site.webmanifest">',
    ...(options.background ? [`<meta name="theme-color" content="${options.background}">`] : []),
  ].join('\n');
  return { files, snippet };
}
