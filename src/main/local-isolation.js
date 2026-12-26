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

module.exports = { isolatedLaunch, refusal };
