/**
 * Upgrade inside a disposable GitHub-hosted VM. The old program is built here. The installer
 * it downloads is from a separately verified release run. The only server is on loopback.
 * This intentionally performs a real installation and restart. Never run it on a workstation.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const { env } = process;
const win = process.platform === 'win32';
const system = win ? 'win' : 'linux';
const repo = 'Orkosi/orkosi-desktop';
const samePath = (a, b) => assert.equal(path.relative(fs.realpathSync.native(a), fs.realpathSync.native(b)), '');

function requireDisposableRunner() {
  assert.ok(
    env.GITHUB_ACTIONS === 'true' &&
      env.CI === 'true' &&
      env.UPDATER_RUNNER === 'github-hosted' &&
      env.GITHUB_REPOSITORY === repo &&
      env.GITHUB_JOB === 'updater' &&
      ['pull_request', 'workflow_dispatch'].includes(env.GITHUB_EVENT_NAME) &&
      env.GITHUB_WORKFLOW_REF?.startsWith(repo + '/.github/workflows/updater-proof.yml@'),
    'Refusing to install outside the dedicated GitHub-hosted workflow.',
  );
  assert.ok((win || process.platform === 'linux') && process.arch === 'x64');
  assert.equal(os.userInfo().username.toLowerCase(), win ? 'runneradmin' : 'runner');
  assert.equal(path.basename(env.GITHUB_WORKSPACE), 'orkosi-desktop');
  samePath(env.RUNNER_TEMP, path.resolve(env.GITHUB_WORKSPACE, '../../_temp'));
  samePath(process.cwd(), path.join(env.GITHUB_WORKSPACE, 'source'));
  assert.ok(!env.APPIMAGE && !env.ORKOSI_DESKTOP_APP && !env.ORKOSI_DESKTOP_DEV_URL);
  if (win) {
    samePath(env.APPDATA, path.join(os.homedir(), 'AppData', 'Roaming'));
    samePath(env.LOCALAPPDATA, path.join(os.homedir(), 'AppData', 'Local'));
    for (const dir of [path.join(env.LOCALAPPDATA, 'Programs', 'orkosi-desktop'), path.join(env.APPDATA, 'Orkosi')])
      assert.ok(!fs.lstatSync(dir, { throwIfNoEntry: false }), 'Refusing to use an existing installation or profile.');
  }
}
requireDisposableRunner();

const read = (file) => fs.readFileSync(file, 'utf8');
const candidate = JSON.parse(read('../proof/scripts/updater-candidate.json'));
const { version, commit } = candidate;
assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), commit);
assert.match(version, /^\d+\.\d+\.\d+$/);
const nameFor = (v) => `Orkosi-${v}-${win ? 'win-x64.exe' : 'linux-x64.AppImage'}`;
const name = nameFor(version);
const file = path.resolve('../candidate', name);
const { sha256 } = candidate[system];
assert.match(sha256, /^[a-f0-9]{64}$/);

async function digest(filename) {
  assert.ok(fs.lstatSync(filename).isFile());
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(filename)) hash.update(chunk);
  return hash.digest('hex');
}
async function verify(filename) {
  assert.equal(await digest(filename), sha256, 'Installer does not match the pinned candidate.');
}
await verify(file);

const { feedText, sha512Of } = await import('./update-feed.mjs');
const { launch, close } = await import('../test/e2e/launch.mjs');
const { abilityOf } = await import('../src/main/self-update.js');
const root = fs.mkdtempSync(path.join(env.RUNNER_TEMP, 'orkosi-update-'));
// NSIS may restart via Explorer, with none of the original environment. Reserve the pristine
// runner's default profile there. Both launches stay signed out, with automatic checks off.
const userData = win ? path.join(env.APPDATA, 'Orkosi') : path.join(root, 'profile');
const exe = win ? path.join(env.LOCALAPPDATA, 'Programs', 'orkosi-desktop', 'Orkosi.exe') : path.join(root, 'Orkosi.AppImage');
const settings = path.join(userData, 'settings.json');
const marker = randomUUID();

// The app compares three numeric components only. A semver prerelease would never offer an upgrade.
function buildOlder() {
  const [major, minor, patch] = version.split('.').map(Number);
  assert.ok(major || minor || patch);
  const old = (patch ? [major, minor, patch - 1] : minor ? [major, minor - 1, 999] : [major - 1, 999, 999]).join('.');
  const before = read('package.json');
  const pkg = JSON.parse(before);
  assert.equal(pkg.name, 'orkosi-desktop');
  assert.equal(pkg.version, version);
  try {
    fs.writeFileSync('package.json', JSON.stringify({ ...pkg, version: old }, null, 2) + '\n');
    execFileSync(process.execPath, ['scripts/dist.mjs', system, 'x64'], { stdio: 'inherit' });
  } finally {
    fs.writeFileSync('package.json', before);
  }
  return old;
}

function powershell(command, filename) {
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '$ErrorActionPreference = "Stop"; ' + command], {
    env: { ...env, PROOF_FILE: filename },
    encoding: 'utf8',
    timeout: 120000,
  }).trim();
}
function install(old) {
  const from = path.resolve('release', nameFor(old));
  if (win) {
    powershell('$setup = Start-Process -FilePath $env:PROOF_FILE -ArgumentList /S -PassThru -Wait; exit $setup.ExitCode', from);
  } else {
    fs.copyFileSync(from, exe, fs.constants.COPYFILE_EXCL);
    fs.chmodSync(exe, 0o755);
    env.APPIMAGE_EXTRACT_AND_RUN = '1';
  }
  assert.ok(fs.statSync(exe).isFile());
  env.ORKOSI_DESKTOP_APP = exe;
}

async function serveRelease() {
  const size = fs.statSync(file).size;
  const feed = feedText(version, [{ url: name, size, sha512: sha512Of(file) }]);
  const channel = win ? '/feed/latest.yml' : '/feed/latest-linux.yml';
  const releases = 'https://github.com/' + repo + '/releases';
  const page = JSON.stringify({
    tag_name: 'v' + version,
    html_url: releases + '/tag/v' + version,
    assets: [{ name, browser_download_url: releases + '/download/v' + version + '/' + name }],
  });
  const seen = new Set();
  const server = http.createServer((req, res) => {
    const route = req.url.split('?')[0];
    if (req.method !== 'GET' || req.headers.authorization || req.headers.cookie) return res.writeHead(403).end();
    seen.add(route);
    if (route === '/releases/latest') return res.writeHead(200, { 'content-type': 'application/json' }).end(page);
    if (route === channel) return res.writeHead(200, { 'content-type': 'text/yaml' }).end(feed);
    if (route === '/feed/' + name) {
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': size });
      return fs
        .createReadStream(file)
        .on('error', () => res.destroy())
        .pipe(res);
    }
    res.writeHead(404).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    origin: 'http://127.0.0.1:' + server.address().port,
    check: () => assert.ok(['/releases/latest', channel, '/feed/' + name].every((route) => seen.has(route))),
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}

const log = path.join(userData, 'logs', 'app.log');
const appLog = () => (fs.existsSync(log) ? read(log) : '');
const started = (v) => appLog().includes('Orkosi for desktop ' + v + ' started.');
const quit = () => appLog().includes('"message":"Quit."');
const productVersion = () => powershell('(Get-Item -LiteralPath $env:PROOF_FILE).VersionInfo.ProductVersion', exe);

async function restartAndCheck({ app, shell, restart }) {
  const child = app.process();
  const events = [];
  app.on('console', (msg) => {
    if (/^upgrade: (before-quit|will-quit|quit|before-quit-for-update|error [A-Z0-9_]+)$/.test(msg.text())) events.push(msg.text());
  });
  child.stderr.on('data', (chunk) => {
    if (/Waiting for the debugger to disconnect/.test(String(chunk))) events.push('debugger waiting');
  });
  // Observe only. The installer, its arguments and its quit path must be the application's.
  const kind = await app.evaluate(({ app: a, autoUpdater }) => {
    const installer = a.orkosiSelfUpdate.installer;
    installer.on('error', (error) => console.log('upgrade: error ' + (/^[A-Z0-9_]+$/.test(error?.code) ? error.code : 'UNKNOWN')));
    for (const event of ['before-quit', 'will-quit', 'quit']) a.once(event, () => console.log('upgrade: ' + event));
    autoUpdater?.once('before-quit-for-update', () => console.log('upgrade: before-quit-for-update'));
    return installer.constructor.name;
  });
  console.log('The downloaded file matches the release. Requesting restart through ' + kind + '.');
  const gone = () => child.exitCode !== null || child.signalCode !== null;
  try {
    await restart.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await restart.click({ timeout: 15000 }).catch((err) => {
      if (!shell.isClosed()) throw err;
    });
    const limit = Date.now() + 120000;
    while (Date.now() < limit && !(gone() && quit() && started(version))) {
      // Only after Electron has already committed to quitting and closed its window can the
      // driver release a lingering debugger. Never let the test initiate the upgrade itself.
      if (quit() && shell.isClosed() && !gone() && events.includes('debugger waiting')) {
        await delay(500);
        if (!gone()) await app.close();
      }
      await delay(250);
    }
    assert.ok(quit(), 'The baseline did not report shutdown.');
    assert.ok(gone(), 'The baseline process did not exit.');
    assert.ok(started(version), 'The candidate did not restart into the same profile.');
  } catch (error) {
    // Limit output to test lifecycle, native error codes and package metadata.
    let state;
    if (!gone() && !shell.isClosed())
      state = await Promise.race([
        app
          .evaluate(({ app: a }) => ({
            status: a.orkosiSelfUpdate.state().status,
            installCalled: a.orkosiSelfUpdate.installer.quitAndInstallCalled,
          }))
          .catch(() => null),
        delay(1500, null),
      ]);
    const binary = await digest(exe).catch(() => null);
    const errors = (appLog().match(/"level":"error"/g) || []).length;
    console.log('Restart diagnostics', {
      kind,
      events,
      exitCode: child.exitCode,
      signal: child.signalCode,
      shellClosed: shell.isClosed(),
      quit: quit(),
      restarted: started(version),
      errors,
      state,
      binary,
      product: win && binary ? productVersion() : undefined,
    });
    throw error;
  }
}

async function upgrade(old, release) {
  const { origin } = release;
  fs.mkdirSync(userData);
  fs.writeFileSync(
    settings,
    JSON.stringify({ withoutAccount: true, updates: false, tab: 'build', appearance: 'dark', toolOpens: 'terminal', marker }),
  );
  const { app, shell } = await launch({
    userData,
    env: {
      ORKOSI_DESKTOP_WORKSPACES: path.join(root, 'workspaces'),
      ORKOSI_DESKTOP_ORIGIN: origin,
      ORKOSI_DESKTOP_UPDATE_FEED: origin + '/releases/latest',
      ORKOSI_DESKTOP_UPDATE_SELF_FEED: origin + '/feed/',
      ORKOSI_DESKTOP_UPDATE_SELF_CACHE: 'orkosi-proof-' + marker,
    },
  });
  try {
    const actual = await app.evaluate(({ app: a }) => ({
      packaged: a.isPackaged,
      version: a.getVersion(),
      profile: a.getPath('userData'),
      exe: a.getPath('exe'),
      image: process.env.APPIMAGE,
    }));
    assert.ok(actual.packaged && started(old) && !started(version));
    assert.equal(actual.version, old);
    samePath(actual.profile, userData);
    samePath(win ? actual.exe : actual.image, exe);
    // The local feed overrides eligibility. Check it independently without any test overrides.
    const native = await abilityOf({ platform: process.platform, exe: actual.exe, env: { APPIMAGE: actual.image } });
    assert.ok(native.able && native.kind === (win ? 'nsis' : 'appimage'));
    console.log('Installed and launched ' + old + '. Checking for ' + version + ' on loopback.');
    await shell.click('button[aria-label="App settings"]');
    const card = shell.locator('.card[aria-label="Updates"]');
    const button = (text) => card.getByRole('button', { name: text, exact: true });
    await button('Look now').click();
    await button('Download and install').click();
    const restart = button('Restart to update');
    await restart.waitFor({ timeout: 180000 });
    release.check();
    const cached = await app.evaluate(({ app: a }) => a.orkosiSelfUpdate.installer.installerPath);
    await verify(cached);
    await restartAndCheck({ app, shell, restart });
  } finally {
    if (!shell.isClosed()) await close(app);
  }

  if (win) assert.equal(productVersion(), version);
  else await verify(exe);
  const saved = JSON.parse(read(settings));
  assert.equal(saved.marker, marker);
  assert.equal(saved.appearance, 'dark');
  assert.equal(saved.withoutAccount, true);
  assert.equal(saved.updates, false);
  assert.equal(saved.customOrigin, origin);
  assert.equal(saved.updatesKept?.lookedOk, true);
  console.log(`Verified ${win ? 'NSIS' : 'AppImage'} upgrade ${old} -> ${version}, automatic restart and retained profile.`);
}

const old = buildOlder();
install(old);
const release = await serveRelease();
try {
  await upgrade(old, release);
} finally {
  release.close();
}
