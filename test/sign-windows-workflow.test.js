'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const YAML = require('yaml');

const source = fs.readFileSync(path.resolve(__dirname, '../.github/workflows/sign-windows.yml'), 'utf8');
const workflow = YAML.parse(source);
const { sign } = workflow.jobs;
const action = (name) => sign.steps.find((s) => s.uses?.startsWith(name + '@'));
const verify = sign.steps.find((s) => s.run?.includes('verifyWindowsSignature'));

test('only a manual main build can use the Windows signing environment, with no release permissions', () => {
  assert.deepEqual(workflow.on, { workflow_dispatch: null });
  assert.deepEqual(workflow.permissions, {});
  assert.deepEqual(Object.keys(workflow.jobs), ['sign']);
  assert.equal(
    sign.if,
    "github.repository == 'Orkosi/orkosi-desktop' && github.ref == 'refs/heads/main' && github.run_attempt == 1 && github.run_number >= 1 && github.run_number <= 5",
  );
  assert.equal(sign.strategy, undefined, 'one runner holds every signing reservation');
  assert.equal(workflow.concurrency['cancel-in-progress'], false);
  const dependency = sign.steps[sign.steps.indexOf(action('Azure/login')) - 1];
  assert.match(dependency.run, /powershellgallery.com\/api\/v2\/package\/ArtifactSigning\/0\.1\.22/);
  assert.match(dependency.run, /Get-FileHash.*SHA256.*'[a-f0-9]{64}'/);
  assert.equal(sign.environment, 'windows-signing');
  assert.equal(sign['runs-on'], 'windows-latest');
  assert.deepEqual(sign.permissions, { contents: 'read', 'id-token': 'write' });
  assert.doesNotMatch(source, /secrets[.[]|gh release|WIN_CSC|client-secret/);
  const uses = sign.steps.filter((step) => step.uses).map((step) => step.uses);
  assert.deepEqual(
    uses.map((name) => name.split('@')[0]),
    ['actions/checkout', 'actions/setup-node', 'Azure/login', 'actions/upload-artifact'],
  );
  for (const name of uses) assert.match(name, /@[a-f0-9]{40}$/);
  assert.deepEqual(action('actions/checkout').with, { ref: '${{ github.sha }}', 'persist-credentials': false });
  assert.equal(action('actions/setup-node').with['package-manager-cache'], false);
  assert.deepEqual(action('Azure/login').with, {
    'client-id': '${{ vars.AZURE_CLIENT_ID }}',
    'tenant-id': '${{ vars.AZURE_TENANT_ID }}',
    'subscription-id': '${{ vars.AZURE_SUBSCRIPTION_ID }}',
  });
});

test('both architectures require Azure signing before the verified files can be uploaded', () => {
  assert.equal(sign.env.ORKOSI_REQUIRE_WIN_SIGNING, 'true');
  for (const key of ['ORKOSI_WIN_PUBLISHER', 'ORKOSI_AZURE_ENDPOINT', 'ORKOSI_AZURE_ACCOUNT', 'ORKOSI_AZURE_PROFILE']) {
    assert.equal(sign.env[key], '${{ vars.' + key + ' }}');
  }
  const upload = action('actions/upload-artifact');
  const build = sign.steps.find((s) => s.run === 'npm run dist -- win x64 arm64 --also-archive');
  assert.deepEqual(sign.steps.slice(-4), [action('Azure/login'), build, verify, upload]);
  for (const step of sign.steps) {
    assert.equal(step.if, undefined);
    assert.equal(step['continue-on-error'], undefined);
  }
  assert.match(verify.run, /verifyWindowsSignature\(process\.argv\[1\]\)/);
  assert.equal(upload.with.name, 'windows-signed-${{ github.sha }}');
  assert.deepEqual(upload.with.path.trim().split('\n'), ['signed/*.exe', 'signed/*.zip']);
  assert.equal(upload.with['if-no-files-found'], 'error');
  assert.equal(upload.with['retention-days'], 7);
});

// Run the actual workflow step on Windows and wherever PowerShell is available. Replace only the
// signature reader with a fixture that records which bytes it sees. No Azure connection or real keys.
if (process.platform === 'win32' || spawnSync('pwsh', ['-Version']).status === 0) {
  test('PowerShell checks the bytes inside both ZIPs and stops on a failed publisher check', (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi signing '));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    fs.mkdirSync(path.join(dir, 'scripts'));
    fs.writeFileSync(path.join(dir, 'package.json'), '{"version":"1.0.0"}');
    fs.writeFileSync(
      path.join(dir, 'scripts/windows-signing.mjs'),
      `import fs from 'node:fs';
       export function verifyWindowsSignature(file) {
         const checked = fs.readFileSync(file, 'utf8').trim();
         fs.appendFileSync('verified', checked + '\\n');
         if (checked === process.env.REJECT) throw new Error('Rejected publisher');
       }`,
    );
    const run = (script, reject = '') =>
      spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', "$ErrorActionPreference = 'Stop'\n" + script], {
        cwd: dir,
        env: { ...process.env, RUNNER_TEMP: dir, REJECT: reject },
        encoding: 'utf8',
      });
    const create = run(`
      New-Item -ItemType Directory -Path release
      foreach ($arch in 'x64', 'arm64') {
        $name = "Orkosi-1.0.0-win-$arch"
        New-Item -ItemType Directory -Path $name
        Set-Content -Path "$name/Orkosi.exe" -Value "app-$arch"
        Set-Content -Path "release/$name.exe" -Value "installer-$arch"
        Compress-Archive -LiteralPath $name -DestinationPath "release/$name.zip"
      }`);
    assert.equal(create.status, 0, create.stderr);
    const ok = run(verify.run);
    assert.equal(ok.status, 0, ok.stderr);
    assert.deepEqual(fs.readFileSync(path.join(dir, 'verified'), 'utf8').trim().split('\n'), [
      'installer-x64',
      'app-x64',
      'installer-arm64',
      'app-arm64',
    ]);
    const staged = path.join(dir, 'signed');
    assert.deepEqual(fs.readdirSync(staged).sort(), fs.readdirSync(path.join(dir, 'release')).sort());
    fs.rmSync(staged, { recursive: true });
    for (const arch of ['x64', 'arm64']) fs.unlinkSync(path.join(dir, 'Orkosi-1.0.0-win-' + arch + '.exe'));
    const bad = run(verify.run, 'app-x64');
    assert.notEqual(bad.status, 0);
    assert.match(bad.stderr, /Publisher verification failed/);
    assert.deepEqual(fs.readdirSync(staged), []);
  });
}
