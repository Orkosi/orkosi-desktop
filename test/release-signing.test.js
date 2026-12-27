const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const childProcess = require('node:child_process');
const { syncBuiltinESMExports } = require('node:module');

const publisher = 'Orkosi, Lda';
const pfx = { WIN_CSC_LINK: 'C:\\private\\fixture.pfx', WIN_CSC_KEY_PASSWORD: 'fixture-only', ORKOSI_WIN_PUBLISHER: publisher };
const store = { ORKOSI_WIN_CERT_SHA1: 'ab'.repeat(20), ORKOSI_WIN_PUBLISHER: publisher };
const azure = {
  GITHUB_EVENT_NAME: 'workflow_dispatch',
  GITHUB_WORKFLOW_REF: 'Orkosi/orkosi-desktop/.github/workflows/sign-windows.yml@refs/heads/main',
  GITHUB_RUN_NUMBER: '5',
  GITHUB_RUN_ATTEMPT: '1',
  GITHUB_WORKSPACE: process.cwd(),
  RUNNER_TEMP: os.tmpdir(),
  ORKOSI_WIN_PUBLISHER: publisher,
  ORKOSI_AZURE_ENDPOINT: 'https://weu.codesigning.azure.net/',
  ORKOSI_AZURE_ACCOUNT: 'orkosi-account',
  ORKOSI_AZURE_PROFILE: 'public-profile',
};

test('a configured signing runner cannot silently ship a local seal or an unsigned Windows program', async () => {
  const { signingArgs } = await import('../scripts/release-signing.mjs');
  const mac = { ORKOSI_REQUIRE_MAC_SIGNING: 'true' };
  const win = { ORKOSI_REQUIRE_WIN_SIGNING: 'true' };
  assert.deepEqual(signingArgs('win', {}, {}, 'darwin'), []);
  assert.deepEqual(signingArgs('mac', {}, {}, 'darwin'), []);
  assert.deepEqual(signingArgs('linux', {}, win, 'linux'), []);
  assert.throws(() => signingArgs('mac', {}, mac), /Developer ID/);
  assert.throws(() => signingArgs('mac', { identity: {} }, mac), /notary/);
  assert.deepEqual(signingArgs('mac', { identity: {}, notary: true }, mac), []);
  assert.throws(() => signingArgs('win', {}, win, 'win32'), /WIN_CSC_LINK/);
  assert.throws(() => signingArgs('win', {}, { WIN_CSC_LINK: 'fixture' }, 'darwin'), /Windows runner/);
  assert.throws(() => signingArgs('win', {}, { WIN_CSC_LINK: 'fixture' }, 'win32'), /ORKOSI_WIN_PUBLISHER/);
  assert.deepEqual(signingArgs('win', {}, pfx, 'win32'), [
    '-c.win.signAndEditExecutable=true',
    '-c.forceCodeSigning=true',
    '-c.extends=./scripts/windows-signing.mjs',
  ]);
});

test('incomplete or conflicting signing details cannot produce a Windows build', async () => {
  const { signingArgs } = await import('../scripts/release-signing.mjs');
  for (const env of [
    { ...pfx, ...store },
    { ...pfx, ...azure },
    { ...store, ...azure },
    { ...azure, GITHUB_RUN_NUMBER: '6' },
    { ...azure, GITHUB_RUN_NUMBER: '' },
    { ...azure, GITHUB_RUN_NUMBER: '0' },
    { ...azure, GITHUB_RUN_ATTEMPT: '2' },
    { ...azure, GITHUB_EVENT_NAME: 'pull_request' },
    { ...azure, GITHUB_WORKFLOW_REF: azure.GITHUB_WORKFLOW_REF.replace('/main', '/dev') },
    { ...azure, RUNNER_TEMP: '' },
    { ...azure, GITHUB_WORKSPACE: '' },
    { ...azure, ORKOSI_AZURE_PROFILE: '' },
    { ...azure, ORKOSI_AZURE_ACCOUNT: ' ' },
    { ...azure, ORKOSI_AZURE_ENDPOINT: 'https://weu.codesigning.azure.net.example.com/' },
    { ...azure, ORKOSI_WIN_PUBLISHER: 'CN=unexpected' },
    { ...store, ORKOSI_WIN_CERT_SHA1: 'a'.repeat(39) },
    { ...store, ELECTRON_BUILDER_OFFLINE: 'true' },
    { ...pfx, WIN_CSC_LINK: 'https://files.example.org/cert.pfx' },
    { WIN_CSC_KEY_PASSWORD: 'fixture-only' },
    { CSC_LINK: 'unexpected' },
    { ORKOSI_REQUIRE_WIN_SIGNING: 'yes' },
  ])
    assert.throws(() => signingArgs('win', {}, env, 'win32'));
});

test('electron-builder loads each signing provider for the unpacked program and the NSIS installer', async () => {
  const { signingArgs } = await import('../scripts/release-signing.mjs');
  const builder = require('electron-builder/out/builder');
  const { getConfig, validateConfiguration } = require('app-builder-lib/out/util/config/config');
  const { resolveFunction } = require('app-builder-lib/out/util/resolve');
  const root = require('node:path').resolve(__dirname, '..');
  const original = process.env;
  try {
    for (const env of [azure, store, pfx]) {
      process.env = { ...env, ORKOSI_REQUIRE_WIN_SIGNING: 'true' };
      const args = signingArgs('win', {}, process.env, 'win32');
      assert.doesNotMatch(JSON.stringify(args), /fixture/);
      for (const stage of [
        ['--x64', '--dir'],
        ['--arm64', '--dir'],
        ['nsis', '--x64', '--prepackaged', 'release/win-unpacked'],
        ['nsis', '--arm64', '--prepackaged', 'release/win-arm64-unpacked'],
      ]) {
        const options = builder
          .configureBuildCommand(builder.createYargs())
          .parse(['--win', ...stage, '--publish', 'never', '-c.mac.identity=null', ...args]);
        const config = await getConfig(root, null, builder.normalizeOptions(options).config);
        await validateConfiguration(config, { isEnabled: false });
        assert.equal(config.forceCodeSigning, true);
        assert.equal(config.win.signAndEditExecutable, true);
        assert.equal(config.extraMetadata.orkosiPublisherName, publisher);
        assert.doesNotMatch(JSON.stringify(config), /fixture-only/);
        const opts = config.win.signtoolOptions;
        assert.equal(config.win.azureSignOptions, undefined, 'no path around the signing hook');
        assert.deepEqual(opts.signingHashAlgorithms, ['sha256']);
        assert.equal(opts.publisherName, publisher);
        if (env === store) assert.equal(opts.certificateSha1, env.ORKOSI_WIN_CERT_SHA1);
        else
          assert.equal(await resolveFunction('commonjs', opts.sign, 'sign', root), (await import('../scripts/windows-signing.mjs')).sign);
        if (env === azure) {
          const { WinPackager } = require('app-builder-lib/out/winPackager');
          const shouldSign = WinPackager.prototype.shouldSignFile.bind({ platformSpecificBuildOptions: config.win });
          assert.equal(shouldSign('OpenConsole.exe', true), false);
          assert.equal(shouldSign('Orkosi.exe'), true);
          assert.equal(config.nsis.packElevateHelper, false);
          assert.equal(config.nsis.perMachine, false);
        }
      }
    }
  } finally {
    process.env = original;
  }
});

test('the Windows program and installer must have a trusted timestamped signature from the expected publisher', async () => {
  const { verifyWindowsSignature } = await import('../scripts/release-signing.mjs');
  const usages = ['1.3.6.1.5.5.7.3.3', '1.3.6.1.4.1.311.97.1.0'];
  const signature = { status: 'Valid', timestamped: true, publisher, usages, thumbprint: store.ORKOSI_WIN_CERT_SHA1.toUpperCase() };
  for (const file of ['Orkosi.exe', 'Orkosi-0.16.0-win-arm64.exe']) {
    const verify = (env, change = {}) =>
      verifyWindowsSignature(file, env, (path) => {
        assert.equal(path, file);
        return { ...signature, ...change };
      });
    for (const env of [pfx, store, azure]) {
      verify(env);
      assert.throws(() => verify(env, { status: 'NotTrusted' }), /valid/);
      assert.throws(() => verify(env, { timestamped: false }), /timestamped/);
      assert.throws(() => verify(env, { publisher: 'Another Ltd' }), /publisher/);
      assert.throws(() => verify(env, { usages: [] }), /code signature/);
    }
    assert.throws(() => verify(store, { thumbprint: 'CD'.repeat(20) }), /certificate/);
    assert.throws(() => verify(azure, { usages: [usages[0]] }), /Public Trust/);
  }
});

// Stop the pinned NSIS target just before compilation to read its actual generated uninstaller name.
async function nsisUninstaller(installer) {
  require('electron-builder/out/builder');
  const { NsisTarget } = require('app-builder-lib/out/targets/nsis/NsisTarget');
  const stop = new Error('test compiler');
  const context = {
    outDir: path.dirname(installer),
    options: {},
    packager: { getResource: async () => null },
    computeFinalScript: async () => '',
    executeMakensis: () => {
      throw stop;
    },
  };
  const defines = {};
  await assert.rejects(NsisTarget.prototype.computeScriptAndSignUninstaller.call(context, defines, {}, installer, '', new Map()), stop);
  return path.join(context.outDir, path.win32.basename(defines.UNINSTALLER_OUT_FILE));
}

test('the first five runs permit only six Azure calls each, including failed attempts across packaging processes', async (t) => {
  const { sign } = await import('../scripts/windows-signing.mjs');
  const { expandMacro } = require('app-builder-lib/out/util/macroExpander');
  const { version } = require('../package.json');
  const { artifactName } = require('yaml').parse(fs.readFileSync(path.resolve(__dirname, '../electron-builder.yml'), 'utf8'));
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi signing ')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const files = [];
  for (const arch of ['x64', 'arm64']) {
    const installer = path.join(dir, 'release', expandMacro(artifactName, arch, { version }, { os: 'win', ext: 'exe' }));
    files.push(
      path.join(dir, 'release', arch === 'x64' ? 'win-unpacked' : 'win-arm64-unpacked', 'Orkosi.exe'),
      await nsisUninstaller(installer),
      installer,
    );
  }
  for (const file of files) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'fixture');
  }
  const original = process.env;
  const attempts = [];
  const stub = t.mock.method(childProcess, 'execFileSync', (exe, args, { env }) => {
    if (exe === 'powershell.exe') {
      assert.match(args.at(-1), /Get-AuthenticodeSignature/);
      return JSON.stringify({ status: 'Valid', timestamped: true, publisher, usages: ['1.3.6.1.5.5.7.3.3', '1.3.6.1.4.1.311.97.1.0'] });
    }
    assert.equal(exe, 'pwsh');
    const script = args.at(-1);
    assert.equal(script.match(/Invoke-ArtifactSigning/g).length, 1);
    assert.match(script, /Files = \$env:ORKOSI_VERIFY_FILE/);
    assert.match(script, /TimestampRfc3161 = 'http:\/\/timestamp.acs.microsoft.com'/);
    assert.match(script, /FileDigest = 'SHA256'/);
    assert.match(script, /TimestampDigest = 'SHA256'/);
    attempts.push(env.ORKOSI_VERIFY_FILE);
    if (attempts.length === 1) throw new Error('Timeout');
  });
  syncBuiltinESMExports();
  try {
    process.env = { ...azure, GITHUB_WORKSPACE: dir, RUNNER_TEMP: dir };
    const call = (file) => sign({ path: file, hash: 'sha256' });
    assert.throws(() => sign({ path: files[0], hash: 'sha1' }), /SHA-256/);
    for (const name of ['OpenConsole.exe', 'elevate.exe', 'Orkosi.exe', 'foreign.exe', 'Orkosi-1.0.0-win-x64.exe']) {
      assert.throws(() => call(path.join(dir, 'release', name)), /Unexpected Azure signing target/);
    }
    assert.throws(() => call(files[0]), /Timeout/);
    for (const file of files.slice(1)) call(file);
    for (const file of files) assert.throws(() => call(file), /EEXIST/);
    assert.deepEqual(attempts, files);
  } finally {
    process.env = original;
    stub.mock.restore();
    syncBuiltinESMExports();
  }
});
