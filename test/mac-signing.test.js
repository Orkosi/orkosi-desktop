// How the Mac build decides to sign (scripts/mac-signing.mjs): with the Developer ID of the computer when there is
// one, checked by Apple when the notary can be reached, and exactly as before when there is neither.
const test = require('node:test');
const assert = require('node:assert/strict');

const ID = 'A'.repeat(40);
const LIST = [
  `  1) ${ID} "Apple Development: someone@example.com (2Q9X8L7K5M)"`,
  `  2) ${ID} "Developer ID Application: Orkosi Lda (AB12CD34EF)"`,
  `  3) ${ID} "Developer ID Application: Another Company (ZZ99YY88XX)"`,
  `  4) ${ID} "Developer ID Installer: Orkosi Lda (AB12CD34EF)"`,
  '     4 valid identities found',
].join('\n');

test('the Developer ID Application identity is found among the others, and no other kind is taken', async () => {
  const { identityFrom } = await import('../scripts/mac-signing.mjs');
  assert.throws(() => identityFrom(LIST), /Multiple Developer IDs/);
  assert.deepEqual(identityFrom(LIST, 'AB12CD34EF'), { name: 'Developer ID Application: Orkosi Lda (AB12CD34EF)', team: 'AB12CD34EF' });
  assert.deepEqual(identityFrom(LIST, 'Another'), { name: 'Developer ID Application: Another Company (ZZ99YY88XX)', team: 'ZZ99YY88XX' });
  assert.equal(identityFrom(LIST, 'Nobody'), null, 'never fall back to another publisher');
  assert.throws(() => identityFrom(LIST, 'Application'), /Multiple/);
  assert.equal(identityFrom('     0 valid identities found\n'), null);
  assert.equal(identityFrom(`  1) ${ID} "Apple Development: someone@example.com (2Q9X8L7K5M)"\n`), null);
  assert.equal(identityFrom(null), null);
});

test('without a Developer ID the build is told what it always was; with one, to sign and to ask Apple', async () => {
  const { builderArgs, says } = await import('../scripts/mac-signing.mjs');
  const identity = { name: 'Developer ID Application: Orkosi Lda (AB12CD34EF)', team: 'AB12CD34EF' };
  assert.deepEqual(builderArgs(null, false), ['-c.mac.identity=null']);
  assert.deepEqual(builderArgs(null, true), ['-c.mac.identity=null'], 'no identity: nothing is sent to Apple');
  assert.deepEqual(builderArgs(identity, true), [
    '-c.mac.identity=Orkosi Lda (AB12CD34EF)',
    '-c.mac.hardenedRuntime=true',
    '-c.forceCodeSigning=true',
    '-c.mac.notarize=true',
  ]);
  assert.deepEqual(builderArgs(identity, false).at(-1), '-c.mac.notarize=false');
  // the person who builds is told, in one line, how the files will open on another Mac
  assert.match(says({ identity: null, notary: false, profile: 'p' }), /refuses a downloaded copy/);
  assert.match(
    says({ identity, notary: false, profile: 'orkosi-notary' }),
    /NOT checked by Apple \(no notarytool profile "orkosi-notary"\)/,
  );
  assert.match(says({ identity, notary: true, profile: 'p' }), /submit to Apple/);
});

test('on this computer the question is answered without reading a password', async () => {
  const { macSigning, NOTARY_PROFILE } = await import('../scripts/mac-signing.mjs');
  const here = macSigning({});
  assert.equal(here.profile, NOTARY_PROFILE);
  assert.equal(typeof here.notary, 'boolean');
  if (!here.identity) assert.equal(here.notary, false, 'no identity: the notary is not asked');
  assert.equal(macSigning({ ORKOSI_NOTARY_PROFILE: 'mine' }).profile, 'mine');
});

test('the chosen team is required on a Developer ID signature', async () => {
  const { developerRequirement } = await import('../scripts/mac-signing.mjs');
  assert.match(developerRequirement('AB12CD34EF'), /^-R=anchor apple generic .*subject.OU.*"AB12CD34EF"/);
  assert.throws(() => developerRequirement('AB12CD34EF" or true'), /Invalid Apple/);
  if (process.platform === 'darwin') {
    // Exit 3 means the signature was valid but failed the team requirement. Exit 1 is a bad expression.
    const { spawnSync } = require('node:child_process');
    const verdict = spawnSync('/usr/bin/codesign', ['--verify', developerRequirement('AB12CD34EF'), '/usr/bin/true']);
    assert.equal(verdict.status, 3, verdict.stderr.toString());
  }
});
test('signed rebuilds reject stale installer files for the same target', async () => {
  const { requireFreshOutput, signingArgs } = await import('../scripts/release-signing.mjs');
  for (const [system, ext] of [
    ['mac', 'dmg'],
    ['mac', 'zip'],
    ['win', 'exe'],
    ['win', 'zip'],
  ]) {
    const files = [`Orkosi-1.0.0-${system}-x64.${ext}`];
    assert.throws(() => requireFreshOutput(files, '1.0.0', system, ['arm64', 'x64']), /clean release/);
    assert.doesNotThrow(() => requireFreshOutput(files, '1.0.0', system, ['arm64']));
  }
  assert.throws(() => signingArgs('mac', {}, { ORKOSI_REQUIRE_MAC_SIGNING: 'yes' }), /true or false/);
});
