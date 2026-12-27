'use strict';

// A different Electron userData directory does not isolate a provider. NO_CONNECT
// originally suppressed only device pairing. Include the legacy local runner
// before it can read a workspace, resume an existing PTY, or attach to another
// instance. Do not rely on a user-controlled project setting or provider flag.
function isolatedLaunch(env) {
  return Object.hasOwn(env, 'ORKOSI_DESKTOP_ISOLATED_FOLDER') || Boolean(env.ORKOSI_DESKTOP_USER_DATA && env.ORKOSI_DESKTOP_NO_CONNECT);
}

// No native provider currently has a verified boundary for BOTH host reads
// (including descendants) and model-side services. A shell network policy,
// temporary HOME, list of disabled MCP servers or CLI version is insufficient.
// Refuse before discovery. Do not probe a binary or fall back to another one.
const refusal =
  'ORKOSI_ISOLATION_UNAVAILABLE: Desktop cannot enforce project-only reads and disable inherited MCP and connected services. Isolated launch stopped before starting any tools.';

// The native entry has no trusted snapshot importer, status runner or hard
// spending-limit verifier. In particular, never construct them from argv,
// process.env, a project manifest or a renderer request. Without all three,
// stop synchronously, before even loading the readiness module.
function isolatedPreflight(boundary) {
  if (!boundary || typeof boundary.run !== 'function' || typeof boundary.verify !== 'function' || !Array.isArray(boundary.entries))
    return { allowed: false, reason: 'isolation-unavailable' };
  return checkSnapshot(boundary);
}

// Trusted main-process adapter only. A successful subscription check can
// authorize one snapshot capability, never direct tool or service access.
// Recheck for each resume. The runner must itself be contained by the host.
async function checkSnapshot({ entries, request, run, verify }) {
  try {
    const broker = require('./project-broker').projectBroker(entries);
    const result = await require('./subscription-preflight').subscriptionPreflight(request, { run, verify });
    if (result.allowed !== true || result.expiresAt <= Date.now()) return { allowed: false, reason: result.reason || 'expired' };
    const access = broker.open();
    return {
      allowed: true,
      access(message) {
        if (Date.now() >= result.expiresAt) {
          broker.close();
          throw new Error('Subscription verification expired.');
        }
        return access(message);
      },
      close: broker.close,
      changes: broker.changes,
    };
  } catch {
    return { allowed: false, reason: 'verification-failed' };
  }
}

module.exports = { isolatedLaunch, isolatedPreflight, refusal };
