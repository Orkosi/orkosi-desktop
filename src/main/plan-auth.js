'use strict';

const { execFile } = require('node:child_process');
const { KNOWN } = require('./ready');

// Return a category only. A CLI may include email, organization or diagnostics in its output.
// This checks the sign-in method, never quota or whether a particular request will be included.
// A named Claude profile must never inherit the launching shell's billing route.
function profileEnv(base, profile) {
  if (!profile) return base;
  const env = { ...base };
  for (const key of Object.keys(env)) {
    if (/^(ANTHROPIC_(API_KEY|AUTH_TOKEN|BASE_URL)|CLAUDE_CONFIG_DIR|CLAUDE_CODE_(OAUTH_TOKEN.*|USE_.*|API_KEY_HELPER.*))$/i.test(key))
      delete env[key];
  }
  env.CLAUDE_CONFIG_DIR = profile.dir;
  env.ORKOSI_ACCOUNT_CLAUDE = profile.dir;
  return env;
}

function method(tool, code, stdout, stderr, home) {
  if (tool === 'codex') {
    const line = [stdout.trim(), stderr.trim()].filter(Boolean).join('\n');
    if (/api[ _-]?key/i.test(line)) return 'key';
    if (code === 0 && line === 'Logged in using ChatGPT') return 'account';
    return /^not logged in$/i.test(line) ? 'out' : 'unknown';
  }
  if (tool !== 'claude') return 'unknown';
  try {
    const data = JSON.parse(stdout);
    if (home && data.configDirectory != null && data.configDirectory !== home) return 'unknown';
    if (data.loggedIn === false) return 'out';
    if (data.apiKeySource || ['api_key', 'api_key_helper'].includes(data.authMethod)) return 'key';
    if (require('./subscription-preflight').checkStatus(tool, { code, stdout, stderr }, true).plan) return 'account';
  } catch {
    // Older versions may have no structured status.
  }
  return 'unknown';
}

function cursorMethod(status, about) {
  try {
    const data = JSON.parse(status);
    if (data.isAuthenticated === false) return 'out';
    if (data.isAuthenticated !== true || data.status !== 'authenticated' || data.hasAccessToken !== true) return 'unknown';
    const plan = require('./limits').planOfAbout(about);
    return /^(pro[+]?|pro plus|ultra|teams?|business|enterprise)$/i.test(plan || '') ? 'account' : 'unknown';
  } catch {
    return 'unknown';
  }
}
/**
 * The sign-in method and, only for a verified subscription, the tier the tool itself names.
 * Codex names no tier in its status. Never forward the CLI payload.
 * @returns {Promise<{ method: 'account'|'key'|'out'|'unknown', plan: string|null }>}
 */
async function status(tool, file, env, cwd) {
  const shim = process.platform === 'win32' && /\.(cmd|bat)$/i.test(file);
  if (tool === 'cursor') {
    if (Object.keys(env).some((k) => /^CURSOR_API_KEY$/i.test(k) && env[k])) return { method: 'key', plan: null };
    const read = (args) =>
      new Promise((resolve) => {
        execFile(
          shim ? '"' + file + '"' : file,
          args,
          { env, cwd, windowsHide: true, shell: shim, timeout: 10000, maxBuffer: 16384, encoding: 'utf8' },
          (error, stdout) => resolve(error ? '' : stdout),
        );
      });
    const about = await read(['about']);
    const found = cursorMethod(await read(['status', '--format', 'json']), about);
    return { method: found, plan: found === 'account' ? require('./limits').planOfAbout(about) : null };
  }
  return new Promise((resolve) => {
    execFile(
      shim ? '"' + file + '"' : file,
      KNOWN[tool].auth.args,
      { env, cwd, windowsHide: true, shell: shim, timeout: 8000, maxBuffer: 16384, encoding: 'utf8' },
      (error, stdout, stderr) => {
        const found =
          error && typeof error.code !== 'number' ? 'unknown' : method(tool, error?.code ?? 0, stdout, stderr, env.ORKOSI_ACCOUNT_CLAUDE);
        // method() answers 'account' for Claude only after the status parsed and named a known tier
        resolve({ method: found, plan: tool === 'claude' && found === 'account' ? JSON.parse(stdout).subscriptionType : null });
      },
    );
  });
}

/** The sign-in method alone. */
async function check(tool, file, env, cwd) {
  return (await status(tool, file, env, cwd)).method;
}

async function requireClaudePlan(file, env, cwd, probe = check) {
  const alternate = Object.keys(env).some(
    (k) => env[k] && /^(ANTHROPIC_(API_KEY|AUTH_TOKEN|BASE_URL)|CLAUDE_CODE_(OAUTH_TOKEN|USE_.*))$/i.test(k),
  );
  if (alternate || (await probe('claude', file, env, cwd)) !== 'account')
    throw new Error('Claude subscription could not be verified. Open Plan use → Claude Code to check sign-in. No message was sent.');
}
module.exports = { profileEnv, check, status, method, requireClaudePlan, cursorMethod };
