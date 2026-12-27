import { windowsSigning } from './windows-signing.mjs';
export { verifyWindowsSignature } from './windows-signing.mjs';

// Signing is optional on a developer machine. A runner configured to sign must fail closed if preparation failed.
export function signingArgs(system, signing, env = process.env, host = process.platform) {
  if (system === 'mac' && env.ORKOSI_REQUIRE_MAC_SIGNING && !['true', 'false'].includes(env.ORKOSI_REQUIRE_MAC_SIGNING)) {
    throw new Error('ORKOSI_REQUIRE_MAC_SIGNING must be true or false.');
  }
  if (system === 'mac' && env.ORKOSI_REQUIRE_MAC_SIGNING === 'true' && !(signing.identity && signing.notary)) {
    throw new Error('This release requires a Developer ID Application certificate and a working notary profile.');
  }
  if (system !== 'win') return [];
  if (!windowsSigning(env, host)) return [];
  return ['-c.win.signAndEditExecutable=true', '-c.forceCodeSigning=true', '-c.extends=./scripts/windows-signing.mjs'];
}

// Never let a previous artifact of this architecture be mistaken for a newly signed installer.
export function requireFreshOutput(existing, version, system, archs) {
  for (const arch of archs) {
    const prefix = `Orkosi-${version}-${system}-${arch}.`;
    if (existing.some((name) => name.startsWith(prefix)))
      throw new Error(`Start with a clean release directory before signing ${system} ${arch}.`);
  }
}
