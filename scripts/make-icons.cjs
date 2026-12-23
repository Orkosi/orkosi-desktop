/**
 * make-icons.cjs — the app icon of every system from Orkosi's own logo (build/logo-mark.svg, the pixel mascot of
 * orkosi.com) on the tile of Orkosi's app icon (the pale blue of the website's own icon):
 *   build/icon.png   macOS and Linux: a rounded square on Apple's icon grid (824 of 1024, a soft shadow under it)
 *   build/icon.icns  cut from it
 *   build/icon.ico   Windows: the sizes Explorer asks for, each drawn at its own size so the pixels of the mark
 *                    stay whole (a small icon is not a large one made smaller)
 *   src/main/tray-iconTemplate.png (+@2x)  macOS menu bar: the mark in one colour, as the bar's other items are
 *                    (a template picture: the system paints it white on a dark bar and black on a light one)
 *   src/main/tray-icon.png (+@2x)          the notification area of Windows and Linux: the mark in its own colours
 * The mark is sixteen cells wide; every size draws a cell as a whole number of pixels. Run by Electron:
 * `npm run icons`.
 */
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const build = path.join(__dirname, '..', 'build');
/** The tile behind the mark: the background of orkosi.com's app icon. */
const TILE = '#e5edff';
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];
const main = path.join(__dirname, '..', 'src', 'main');

/** The cells of the mark, read from its drawing: one per square, with its colour. */
function cellsOf(svg) {
  return [...svg.matchAll(/<rect x="(\d+)" y="(\d+)" width="(\d+)" height="1" fill="(#[0-9A-Fa-f]{6})"/g)].flatMap((m) =>
    Array.from({ length: Number(m[3]) }, (_, i) => ({ x: Number(m[1]) + i, y: Number(m[2]), c: m[4].toUpperCase() })),
  );
}

/**
 * The mark in one colour, for a menu bar: its body filled, the whites of the eyes and the smile left open, the
 * pupils kept. The spark beside the head is left out: at this size it would only make the outline ragged.
 */
function glyphOf(cells) {
  const WHITE = '#FAFAFA';
  const DARK = '#121214';
  const glint = (k) => k.c === '#5289FF' && k.y === 6 && (k.x === 5 || k.x === 10); // the light in each eye
  return cells.filter((k) => k.c !== WHITE && !(k.c === DARK && k.y >= 9) && !glint(k));
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1024, height: 1024, webPreferences: { offscreen: true } });
  const svg = fs.readFileSync(path.join(build, 'logo-mark.svg'));
  const mark = svg.toString('base64');
  const glyph = glyphOf(cellsOf(svg.toString('utf8')));
  await win.loadURL('data:text/html,<canvas id="c"></canvas>');
  const drawn = await win.webContents.executeJavaScript(`(async () => {
    const img = new Image();
    img.src = 'data:image/svg+xml;base64,${mark}';
    await img.decode();
    const c = document.getElementById('c');
    const GLYPH = ${JSON.stringify(glyph)};
    /** One picture: a tile of 'size' at 'at' with corners 'r', the mark on it 'cell' pixels per cell. */
    const draw = (whole, at, size, r, cell, shadow) => {
      c.width = whole; c.height = whole;
      const g = c.getContext('2d');
      g.clearRect(0, 0, whole, whole);
      if (shadow) { g.shadowColor = 'rgba(0,0,0,0.28)'; g.shadowBlur = 22; g.shadowOffsetY = 10; }
      g.beginPath(); g.roundRect(at, at, size, size, r); g.fillStyle = '${TILE}'; g.fill();
      g.shadowColor = 'transparent';
      g.imageSmoothingEnabled = false;
      const side = cell * 16;
      const from = Math.round((whole - side) / 2);
      g.drawImage(img, from, from, side, side);
      return c.toDataURL('image/png').split(',')[1];
    };
    /** The menu bar's picture: the one-colour mark, 'cell' pixels per cell, 'pad' pixels of air around it. */
    const bar = (cell, pad) => {
      c.width = c.height = cell * 16 + pad * 2;
      const g = c.getContext('2d');
      g.clearRect(0, 0, c.width, c.height);
      g.fillStyle = '#000';
      for (const k of GLYPH) g.fillRect(pad + k.x * cell, pad + k.y * cell, cell, cell);
      return c.toDataURL('image/png').split(',')[1];
    };
    /** The notification area's picture: the mark in its colours, nothing behind it. */
    const area = (cell) => {
      c.width = c.height = cell * 16;
      const g = c.getContext('2d');
      g.clearRect(0, 0, c.width, c.height);
      g.imageSmoothingEnabled = false;
      g.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/png').split(',')[1];
    };
    return {
      bar: [bar(1, 1), bar(2, 2)],
      area: [area(1), area(2)],
      mac: draw(1024, 100, 824, 185, 34, true),
      ico: ${JSON.stringify(ICO_SIZES)}.map((s) => {
        const cell = Math.max(1, Math.min(Math.floor(s / 16), Math.round((s * 0.8) / 16)));
        return draw(s, 0, s, s >= 48 ? Math.round(s * 0.18) : 0, cell, false);
      }),
    };
  })()`);
  fs.writeFileSync(path.join(build, 'icon.png'), Buffer.from(drawn.mac, 'base64'));
  ['', '@2x'].forEach((scale, i) => {
    fs.writeFileSync(path.join(main, `tray-iconTemplate${scale}.png`), Buffer.from(drawn.bar[i], 'base64'));
    fs.writeFileSync(path.join(main, `tray-icon${scale}.png`), Buffer.from(drawn.area[i], 'base64'));
  });

  // Windows: one .ico holding each size as a PNG
  const images = drawn.ico.map((b64) => Buffer.from(b64, 'base64'));
  const head = Buffer.alloc(6 + 16 * ICO_SIZES.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(ICO_SIZES.length, 4);
  let offset = head.length;
  ICO_SIZES.forEach((s, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(s === 256 ? 0 : s, at);
    head.writeUInt8(s === 256 ? 0 : s, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(images[i].length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += images[i].length;
  });
  fs.writeFileSync(path.join(build, 'icon.ico'), Buffer.concat([head, ...images]));

  if (process.platform === 'darwin') {
    const set = path.join(build, 'icon.iconset');
    fs.rmSync(set, { recursive: true, force: true });
    fs.mkdirSync(set);
    for (const s of [16, 32, 128, 256, 512]) {
      for (const scale of [1, 2]) {
        const name = `icon_${s}x${s}${scale === 2 ? '@2x' : ''}.png`;
        execFileSync('sips', ['-z', String(s * scale), String(s * scale), path.join(build, 'icon.png'), '--out', path.join(set, name)], {
          stdio: 'ignore',
        });
      }
    }
    execFileSync('iconutil', ['-c', 'icns', set, '-o', path.join(build, 'icon.icns')]);
    fs.rmSync(set, { recursive: true, force: true });
  }
  app.quit();
});
