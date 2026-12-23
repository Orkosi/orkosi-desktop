// linux-sandbox.mjs — how a checkout starts Electron on Linux (`npm run dev`, the end-to-end runs).
//
// Some systems (Ubuntu 24.04 and later, so GitHub's Linux runners too) do not let a program in a person's own
// folder build the sandbox Electron's windows run in, and Electron then stops before it shows anything. The
// installed app has a launcher for this (build/linux-launcher.sh); a checkout starts Electron itself, so it asks
// the same question here.
import fs from 'node:fs';

/** What the system says of itself in one small file, or '' when the file is not there. */
const says = (file) => {
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    return '';
  }
};

/**
 * The arguments Electron needs before the app's own, on this system: `--no-sandbox` where the sandbox cannot be
 * built, nothing anywhere else.
 * @param {{ platform?: string, proc?: string }} [where] for the tests: the system, and the folder that stands for /proc
 * @returns {string[]}
 */
export function sandboxArgs({ platform = process.platform, proc = '/proc' } = {}) {
  if (platform !== 'linux') return [];
  const restricted =
    says(`${proc}/sys/kernel/apparmor_restrict_unprivileged_userns`) === '1' ||
    says(`${proc}/sys/kernel/unprivileged_userns_clone`) === '0' ||
    says(`${proc}/sys/user/max_user_namespaces`) === '0';
  return restricted ? ['--no-sandbox'] : [];
}
