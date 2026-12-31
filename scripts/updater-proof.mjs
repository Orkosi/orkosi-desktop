/**
 * Upgrade inside a disposable GitHub-hosted VM. The old program is built here. The installer
 * it downloads is from a separately verified release run. The only server is on loopback.
 * This intentionally performs a real installation and restart. Never run it on a workstation.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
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
const { chromium } = await import('playwright-core');
const { fixtureEnv } = await import('../test/e2e/fixture-env.mjs');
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

// The packaged app and its installer need normal native process semantics. Attach only to the
// renderer via loopback. No Node inspector, Electron launch shim or replacement of installer methods.
function appEnv(origin) {
  const clean = fixtureEnv(userData, {
    LANGUAGE: 'en_GB',
    ORKOSI_DESKTOP_USER_DATA: userData,
    ORKOSI_DESKTOP_WORKSPACES: path.join(root, 'workspaces'),
    ORKOSI_DESKTOP_ORIGIN: origin,
    ORKOSI_DESKTOP_UPDATE_FEED: origin + '/releases/latest',
    ORKOSI_DESKTOP_UPDATE_SELF_FEED: origin + '/feed/',
    ORKOSI_DESKTOP_UPDATE_SELF_CACHE: 'ork-' + marker.slice(0, 8),
  });
  // An NSIS update must see the same user, installation folder and cache as the initial install.
  // Keep the disposable VM's OS variables only. No Actions tokens or user credentials are inherited.
  if (win) {
    for (const key of [
      'APPDATA',
      'LOCALAPPDATA',
      'USERPROFILE',
      'USERNAME',
      'USERDOMAIN',
      'HOMEDRIVE',
      'HOMEPATH',
      'TEMP',
      'TMP',
      'ALLUSERSPROFILE',
      'ProgramData',
      'ProgramFiles',
      'ProgramFiles(x86)',
      'ProgramW6432',
      'CommonProgramFiles',
      'CommonProgramFiles(x86)',
      'SystemDrive',
      'SystemRoot',
      'OS',
      'PROCESSOR_ARCHITECTURE',
      'PROCESSOR_LEVEL',
      'PROCESSOR_IDENTIFIER',
      'PROCESSOR_REVISION',
      'NUMBER_OF_PROCESSORS',
      'CommonProgramW6432',
      'ProgramFiles(Arm)',
      'LOGONSERVER',
      'COMPUTERNAME',
      'DriverData',
      'WindowsSdkDir',
      'PROMPT',
      'PSModulePath',
      'PUBLIC',
      'SESSIONNAME',
      'PATH',
      'PATHEXT',
      'ComSpec',
      'WINDIR',
    ])
      if (env[key]) clean[key] = env[key];
    clean.HOME = os.homedir();
    // NSIS un.atomicRMDir uses Rename to move the old installation to its plugin temp
    // folder. Give this update a fresh temp folder on the installation volume.
    const drive = (location) => path.parse(location).root.slice(0, 2).toUpperCase();
    console.log('Original TEMP drive', drive(env.TEMP), 'installation drive', drive(exe));
    assert.equal(drive(clean.LOCALAPPDATA), drive(exe));
    clean.TMPDIR = clean.TEMP = clean.TMP = fs.mkdtempSync(path.join(clean.LOCALAPPDATA, 'ot-'));
  }
  return clean;
}

async function until(ready, description, ms = 30000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const value = ready();
    if (value) return value;
    await delay(250);
  }
  throw new Error(description);
}

// Wait for the real installer's own processes. Only report numeric exit codes for the
// two known executable names. This observer never launches an installer itself.
async function watchInstaller(pending, vars) {
  const script = String.raw`
    $names=@([IO.Path]::GetFileNameWithoutExtension($env:PROOF_SETUP), 'old-uninstaller')
    $seen=@{}
    $until=[DateTime]::UtcNow.AddSeconds(150)
    [Console]::WriteLine('ready')
    while ([DateTime]::UtcNow -lt $until) {
      foreach ($name in $names) {
        foreach ($task in [Diagnostics.Process]::GetProcessesByName($name)) {
          if ($seen.ContainsKey($task.Id)) { $task.Dispose(); continue }
          try {
            if ($name -eq $names[0] -and $task.MainModule.FileName -ne $env:PROOF_SETUP) { continue }
            if ($name -eq $names[1] -and !$task.MainModule.FileName.StartsWith($env:TEMP,[StringComparison]::OrdinalIgnoreCase)) { continue }
            $null=$task.ProcessName
            $null=$task.Handle
            $seen[$task.Id]=$task
          } catch { $task.Dispose() }
        }
      }
      foreach ($id in @($seen.Keys)) {
        $task=$seen[$id]
        if ($task.HasExited) {
          $kind=if ($task.ProcessName -eq $names[1]) { 'uninstaller' } else { 'installer' }
          [Console]::WriteLine(('{0} exit {1}' -f $kind, $task.ExitCode))
          $seen.Remove($id)
          $task.Dispose()
        }
      }
      Start-Sleep -Milliseconds 50
    }
  `;
  const source = path.join(root, 'observe.ps1');
  fs.writeFileSync(source, script, { flag: 'wx' });
  const observer = spawn(
    path.join(env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-File', source],
    {
      env: { ...vars, PROOF_SETUP: pending },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const reader = createInterface({ input: observer.stdout });
  let ready = false;
  observer.on('error', (err) => console.log('NSIS observer start error', err.code));
  observer.on('exit', (code) => console.log('NSIS observer exit', code));
  createInterface({ input: observer.stderr }).on('line', (line) => {
    const kind = /FullyQualifiedErrorId\s*:\s*([a-zA-Z0-9._,]+)/.exec(line);
    if (kind) console.log('NSIS observer error', kind[1]);
  });
  reader.on('line', (line) => {
    if (line === 'ready') ready = true;
    if (/^(un)?installer exit -?\d+$/.test(line)) console.log('NSIS', line);
  });
  // Diagnostic output is optional. Only the real upgrade and its on-disk results determine success.
  await until(() => ready || observer.exitCode !== null, 'NSIS observer timeout', 10000).catch(() => {});
  if (!ready) console.log('NSIS observer unavailable. Checking the installed file and app log directly.');
  return observer;
}

async function upgrade(old, release) {
  fs.mkdirSync(userData);
  fs.writeFileSync(
    settings,
    JSON.stringify({ withoutAccount: true, updates: false, tab: 'build', appearance: 'dark', toolOpens: 'terminal', marker }),
  );
  const vars = appEnv(release.origin);
  const cache = win ? vars.LOCALAPPDATA : path.join(vars.HOME, '.cache');
  const pending = path.join(cache, vars.ORKOSI_DESKTOP_UPDATE_SELF_CACHE, 'pending', name);
  if (win) {
    assert.equal(productVersion(), old);
    assert.ok(fs.existsSync(path.join(path.dirname(exe), 'Uninstall Orkosi.exe')));
  }
  const child = spawn(exe, ['--lang=en-GB', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0'], {
    env: vars,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  const gone = () => child.exitCode !== null || child.signalCode !== null;
  let endpoint,
    failed,
    browser,
    shell,
    observer,
    phase = 'opening the baseline';
  child.on('error', (error) => {
    failed = error.code;
  });
  createInterface({ input: child.stderr }).on('line', (chunk) => {
    const found = /DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[a-f0-9-]+)/i.exec(String(chunk));
    if (found) endpoint = found[1];
  });
  try {
    await until(() => {
      if (gone() || failed) throw new Error('The baseline exited before it opened.');
      return endpoint;
    }, 'Missing browser endpoint.');
    browser = await chromium.connectOverCDP(endpoint, { timeout: 15000 });
    shell = await until(
      () =>
        browser
          .contexts()
          .flatMap((c) => c.pages())
          .find((p) => /\/renderer\/index\.html$/.test(p.url().split(/[?#]/)[0])),
      'Missing app window.',
    );
    shell.setDefaultTimeout(30000);
    await shell.click('button[aria-label="App settings"]');
    const card = shell.locator('.card[aria-label="Updates"]');
    const button = (text) => card.getByRole('button', { name: text, exact: true });
    await button('Look now').waitFor();
    assert.ok(started(old) && !started(version));
    assert.ok((await card.innerText()).includes('Orkosi for desktop ' + old + '.'));
    phase = 'checking the local feed';
    await button('Look now').click();
    phase = 'downloading the candidate';
    await button('Download and install').click();
    const restart = button('Restart to update');
    await restart.waitFor({ timeout: 180000 });
    release.check();
    await verify(pending);
    console.log('Installed ' + old + ' and checked the downloaded ' + name + '. Requesting restart.');
    if (win) {
      phase = 'starting the installer observer';
      observer = await watchInstaller(pending, vars);
    }
    phase = 'requesting restart';
    await restart.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await restart.click({ timeout: 15000 }).catch((err) => {
      if (!shell.isClosed()) throw err;
    });
    phase = 'waiting for the original process to quit';
    await until(() => gone() && quit(), 'The baseline failed to quit.', 45000);
    assert.equal(child.exitCode, 0);
    console.log('Baseline quit cleanly. Waiting for the replacement to open.');
    phase = 'checking the replacement';
    await until(() => started(version), 'The candidate did not restart into the same profile.', 120000);
    if (win) assert.equal(productVersion(), version);
    else await verify(exe);
    const saved = JSON.parse(read(settings));
    assert.equal(saved.marker, marker);
    assert.equal(saved.appearance, 'dark');
    assert.equal(saved.withoutAccount, true);
    assert.equal(saved.updates, false);
    assert.equal(saved.customOrigin, release.origin);
    assert.equal(saved.updatesKept?.lookedOk, true);
    console.log(`Verified ${win ? 'NSIS' : 'AppImage'} upgrade ${old} -> ${version}, automatic restart and retained profile.`);
  } catch (error) {
    const binary = await digest(exe).catch(() => null);
    const errors = (appLog().match(/"level":"error"/g) || []).length;
    console.log('Upgrade diagnostics', {
      phase,
      name,
      failed,
      baseline: started(old),
      exitCode: child.exitCode,
      signal: child.signalCode,
      shellClosed: shell?.isClosed(),
      quit: quit(),
      restarted: started(version),
      errors,
      cached: fs.existsSync(pending),
      binary,
      product: win && binary ? productVersion() : undefined,
    });
    throw error;
  } finally {
    observer?.kill();
    if (!gone()) child.kill();
    child.stderr.destroy();
    if (browser?.isConnected()) await Promise.race([browser.close().catch(() => {}), delay(3000)]);
  }
}

const old = buildOlder();
install(old);
const release = await serveRelease();
try {
  await upgrade(old, release);
} finally {
  release.close();
}
