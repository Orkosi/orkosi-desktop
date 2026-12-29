// mac-signing.mjs — how the Mac build is signed: with the Developer ID of this computer when there is one, and
// checked by Apple (notarized) when the sign-in for that is stored too. Without them the build is sealed locally
// as before, and macOS then refuses a downloaded copy on its first open ("Apple could not verify ...").
//
//   a Developer ID Application certificate in the keychain   → the app is signed with it, hardened runtime on
//   + a notarytool keychain profile (default "orkosi-notary") → the app and the .dmg are sent to Apple's notary
//                                                               and its answer is stapled to both
//
// ORKOSI_MAC_IDENTITY names another identity; ORKOSI_NOTARY_PROFILE another profile. docs/RELEASE.md, "Signing",
// says how the two are made. This file only asks the keychain what is there: it never reads or stores a password.
import { execFileSync } from 'node:child_process';

export const NOTARY_PROFILE = 'orkosi-notary';

/**
 * The Developer ID Application identity in what `security find-identity -v -p codesigning` says, or null. An
 * identity that was revoked or expired is not listed by `-v`, so what is found here can sign.
 * @param {string} text
 * @param {string} [wanted] a required, unambiguous part of the name (ORKOSI_MAC_IDENTITY)
 * @returns {{ name: string, team: string } | null} name: "Developer ID Application: Orkosi Lda (AB12CD34EF)"
 */
export function identityFrom(text, wanted = '') {
  const found = [];
  for (const line of String(text || '').split('\n')) {
    const m = /^\s*\d+\)\s+[0-9A-F]{40}\s+"(Developer ID Application: .+ \(([A-Z0-9]{10})\))"\s*$/.exec(line);
    if (m) found.push({ name: m[1], team: m[2] });
  }
  if (!found.length) return null;
  const matches = wanted ? found.filter((f) => f.name.includes(wanted)) : found;
  if (matches.length > 1) throw new Error('Multiple Developer IDs match. Select one signing team with ORKOSI_MAC_IDENTITY.');
  return matches[0] || null;
}

/**
 * What electron-builder is told for the Mac build.
 * @param {{ name: string, team: string } | null} identity
 * @param {boolean} notary whether Apple's notary can be reached with a stored profile
 * @returns {string[]} without an identity: no signing by electron-builder (the local seal is made after it)
 */
export function builderArgs(identity, notary) {
  if (!identity) return ['-c.mac.identity=null'];
  return [
    // (electron-builder wants the name without its kind)
    `-c.mac.identity=${identity.name.replace(/^Developer ID Application: /, '')}`,
    '-c.mac.hardenedRuntime=true',
    '-c.forceCodeSigning=true',
    `-c.mac.notarize=${notary ? 'true' : 'false'}`,
  ];
}

const quiet = (file, args) => {
  try {
    return execFileSync(file, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
};

/**
 * What this computer can sign with, asked once per build.
 * @returns {{ identity: { name: string, team: string } | null, profile: string, notary: boolean }}
 */
export function macSigning(env = process.env) {
  const profile = env.ORKOSI_NOTARY_PROFILE || NOTARY_PROFILE;
  if (process.platform !== 'darwin') return { identity: null, profile, notary: false };
  const identity = identityFrom(quiet('security', ['find-identity', '-v', '-p', 'codesigning']), env.ORKOSI_MAC_IDENTITY || '');
  if (env.ORKOSI_MAC_IDENTITY && !identity) throw new Error('The requested Developer ID Application certificate was not found.');
  // (the profile is there when the notary answers a question asked with it)
  const notary = Boolean(identity) && quiet('xcrun', ['notarytool', 'history', '--keychain-profile', profile]) !== null;
  return { identity, profile, notary };
}

/** One line for the person who builds: how the Mac files of this build will open on another Mac. */
export function says({ identity, notary, profile }) {
  if (!identity) return 'Mac: no Developer ID on this computer. Sealed locally: macOS refuses a downloaded copy on its first open.';
  if (!notary)
    return `Mac: signed as ${identity.name}, NOT checked by Apple (no notarytool profile "${profile}"): macOS still refuses a downloaded copy.`;
  return `Mac: will sign as ${identity.name} and submit to Apple with profile "${profile}".`;
}

// Check the signature against the selected team as well as asking Gatekeeper to validate the notarization.
export function developerRequirement(team) {
  if (!/^[A-Z0-9]{10}$/.test(team)) throw new Error('Invalid Apple team.');
  return `-R=anchor apple generic and certificate leaf[field.1.2.840.113635.100.6.1.13] exists and certificate leaf[subject.OU] = "${team}"`;
}
