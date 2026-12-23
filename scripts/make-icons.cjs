/**
 * make-icons.cjs — the app icon of every system from one drawing (build/icon-source.png, the Orkosi app icon):
 * the macOS shape (a rounded square on Apple's icon grid, 824 of 1024 with a soft shadow) as build/icon.png, from
 * which build/icon.icns is cut. Linux uses the same picture, Windows the full square as build/icon.ico (its icons
 * have no margin). Run by Electron: `npm run icons`.
 */
const { app, BrowserWindow, nativeImage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const build = path.join(__dirname, '..', 'build');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1024, height: 1024, webPreferences: { offscreen: true } });
  const source = fs.readFileSync(path.join(build, 'icon-source.png')).toString('base64');
  await win.loadURL('data:text/html,<canvas id="c" width="1024" height="1024"></canvas>');
  const png = await win.webContents.executeJavaScript(`(async () => {
    const img = new Image();
    img.src = 'data:image/png;base64,${source}';
    await img.decode();
    const c = document.getElementById('c');
    const g = c.getContext('2d');
    const size = 824, at = (1024 - size) / 2, r = 185;
    g.shadowColor = 'rgba(0,0,0,0.28)'; g.shadowBlur = 22; g.shadowOffsetY = 10;
    g.beginPath(); g.roundRect(at, at, size, size, r); g.fillStyle = '#0052ff'; g.fill();
    g.shadowColor = 'transparent';
    g.save(); g.beginPath(); g.roundRect(at, at, size, size, r); g.clip();
    g.imageSmoothingEnabled = false;
    g.drawImage(img, at, at, size, size);
    g.restore();
    return c.toDataURL('image/png').split(',')[1];
  })()`);
  fs.writeFileSync(path.join(build, 'icon.png'), Buffer.from(png, 'base64'));

  // Windows: one .ico holding the sizes Explorer asks for, each as a PNG, cut from the full-square drawing
  const square = nativeImage.createFromPath(path.join(build, 'icon-source.png'));
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const images = sizes.map((s) => square.resize({ width: s, height: s, quality: s < 64 ? 'good' : 'best' }).toPNG());
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(sizes.length, 4);
  let offset = head.length;
  sizes.forEach((s, i) => {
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
