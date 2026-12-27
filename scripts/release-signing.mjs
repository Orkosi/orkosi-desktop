// Signing is optional on a developer machine. A runner configured to sign must fail closed if preparation failed.
export function signingArgs(system, signing, env = process.env, host = process.platform) {
  if (system === 'mac' && env.ORKOSI_REQUIRE_MAC_SIGNING === 'true' && !(signing.identity && signing.notary)) {
    throw new Error('This release requires a Developer ID Application certificate and a working notary profile.');
  }
  if (system !== 'win') return [];
  const configured = Boolean(env.WIN_CSC_LINK);
  if (!configured && env.ORKOSI_REQUIRE_WIN_SIGNING !== 'true') return [];
  if (host !== 'win32' || !configured) throw new Error('Signing Windows packages requires WIN_CSC_LINK on a Windows runner.');
  return ['-c.win.signAndEditExecutable=true', '-c.forceCodeSigning=true'];
}
