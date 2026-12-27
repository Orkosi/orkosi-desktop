const assert = require('node:assert/strict');
const test = require('node:test');

const publisher = 'Orkosi, Lda';
const pfx = { WIN_CSC_LINK: 'C:\\private\\fixture.pfx', WIN_CSC_KEY_PASSWORD: 'fixture-only', ORKOSI_WIN_PUBLISHER: publisher };
const store = { ORKOSI_WIN_CERT_SHA1: 'ab'.repeat(20), ORKOSI_WIN_PUBLISHER: publisher };
const azure = {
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
        if (env === azure) {
          assert.deepEqual(config.win.azureSignOptions, {
            endpoint: env.ORKOSI_AZURE_ENDPOINT,
            codeSigningAccountName: env.ORKOSI_AZURE_ACCOUNT,
            certificateProfileName: env.ORKOSI_AZURE_PROFILE,
            publisherName: publisher,
          });
          assert.equal(config.win.signtoolOptions, undefined);
        } else {
          const opts = config.win.signtoolOptions;
          assert.equal(config.win.azureSignOptions, undefined);
          assert.deepEqual(opts.signingHashAlgorithms, ['sha256']);
          assert.equal(opts.publisherName, publisher);
          if (env === store) assert.equal(opts.certificateSha1, env.ORKOSI_WIN_CERT_SHA1);
          else
            assert.equal(await resolveFunction('commonjs', opts.sign, 'sign', root), (await import('../scripts/windows-signing.mjs')).sign);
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
