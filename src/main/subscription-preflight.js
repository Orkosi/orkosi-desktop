'use strict';

const { isAbsolute } = require('node:path');
const { KNOWN } = require('./ready');

const plans = {
  claude: new Set(['pro', 'max', 'ultra', 'team', 'enterprise']),
  codex: new Set(['go', 'plus', 'pro', 'team', 'business', 'enterprise', 'edu']),
};

function deny(reason) {
  return { allowed: false, reason };
}

// Accept a single unambiguous status response. Never forward diagnostics, identity or raw CLI output.
function checkStatus(id, result, desktop = false) {
  if (result?.code !== 0 || result.failed || result.signal || result.timedOut) return deny('status-unavailable');
  const { stdout = '', stderr = '' } = result;
  if (typeof stdout !== 'string' || typeof stderr !== 'string' || stdout.length + stderr.length > 16384) return deny('invalid-status');
  if (id === 'codex') {
    // The Rust CLI can write its status to stderr.
    if (stdout.trim() && stderr.trim()) return deny('ambiguous-status');
    const line = stdout.trim() || stderr.trim();
    if (/api[ _-]?key/i.test(line)) return deny('api-key');
    return line === 'Logged in using ChatGPT' ? { auth: 'chatgpt' } : deny('unknown-auth');
  }
  if (stderr.trim()) return deny('ambiguous-status');
  let status;
  try {
    status = JSON.parse(stdout);
  } catch {
    return deny('invalid-status');
  }
  if (status?.authMethod === 'api_key' || status?.authMethod === 'api_key_helper') return deny('api-key');
  if (status?.loggedIn !== true || status.authMethod !== 'claude.ai' || status.apiProvider !== 'firstParty') return deny('unknown-auth');
  const fields = new Set([
    'loggedIn',
    'authMethod',
    'apiProvider',
    'apiKeySource',
    'subscriptionType',
    'email',
    'orgId',
    'orgName',
    'configDirectory',
    'loginExpiresAt',
  ]);
  // The desktop CLI also reports profile metadata. Keep the isolated preflight schema unchanged.
  if (desktop) {
    for (const key of [
      'analyticsDisabled',
      'projectsDirectory',
      'consoleProfileSignInOffered',
      'consoleProfileSignInFirst',
      'storedClaudeAiLogin',
      'planTier',
      'storedLoginOrganizationUuid',
    ])
      fields.add(key);
    if (status.storedClaudeAiLogin !== undefined && status.storedClaudeAiLogin !== true) return deny('unknown-auth');
  }
  // The supported status is flat. JSON.parse alone silently accepts duplicate keys.
  const keys = Object.keys(status);
  if (keys.some((key) => !fields.has(key)) || stdout.match(/"(?:[^"\\]|\\.)*"\s*:/g)?.length !== keys.length)
    return deny('ambiguous-status');
  if (status.loginExpiresAt != null && !(typeof status.loginExpiresAt === 'string' && Date.parse(status.loginExpiresAt) > Date.now()))
    return deny('expired-login');
  if (status.apiKeySource != null || !plans.claude.has(status.subscriptionType)) return deny('unknown-billing');
  return { auth: 'claude.ai', plan: status.subscriptionType };
}

// Main process only. No default command runner, environment reads, sign-in or inference.
// Both dependencies must be supplied by the trusted launcher, never by renderer IPC.
async function subscriptionPreflight(request, { run, verify } = {}) {
  const { tool, model, provider, mode, fallback, envNames } = request ?? {};
  const id = tool?.id;
  if (id !== 'codex' && id !== 'claude') return deny('unsupported-tool');
  const path = tool.path;
  if (typeof path !== 'string' || !isAbsolute(path) || typeof model !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,99}$/i.test(model))
    return deny('invalid-route');
  if (
    /^(auto|default|fallback)$/i.test(model) ||
    mode !== 'local' ||
    provider !== (id === 'codex' ? 'openai' : 'anthropic') ||
    fallback !== false
  )
    return deny('route-not-pinned');
  // A deliberately minimal child environment. Never inspect values or accept a new provider switch implicitly.
  const safeName =
    /^(PATH|HOME|USER|LOGNAME|TMPDIR|TEMP|TMP|SHELL|LANG|LC_ALL|TERM|SYSTEMROOT|WINDIR|USERPROFILE|APPDATA|LOCALAPPDATA|PATHEXT|COMSPEC)$/i;
  if (!Array.isArray(envNames) || !envNames.length || Array.from(envNames).some((name) => typeof name !== 'string' || !safeName.test(name)))
    return deny('environment-unverified');

  const route = Object.freeze({ id, path, provider, model, mode, fallback });
  try {
    const result = await run(path, [...KNOWN[id].auth.args], { timeout: 15000 });
    const status = checkStatus(id, result);
    if (status.reason) return status;
    // Sign-in, remaining quota and a plan name cannot establish a hard spend ceiling.
    if (typeof verify !== 'function') return deny('unknown-billing');
    const proof = await verify(route, Object.freeze(status));
    if (!proof || !Object.keys(route).every((key) => proof[key] === route[key]) || proof.auth !== status.auth)
      return deny('route-mismatch');
    if (
      !plans[id].has(proof.plan) ||
      (status.plan && status.plan !== proof.plan) ||
      proof.billing !== 'included' ||
      proof.paidUsageDisabled !== true ||
      proof.overridesDisabled !== true ||
      proof.stopAtLimit !== true ||
      !Number.isSafeInteger(proof.expiresAt) ||
      proof.expiresAt <= Date.now()
    )
      return deny('unknown-billing');
    return { allowed: true, auth: status.auth, plan: proof.plan, billing: 'included', expiresAt: proof.expiresAt };
  } catch {
    return deny('verification-failed');
  }
}

module.exports = { subscriptionPreflight, checkStatus };
