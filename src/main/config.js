'use strict';

/**
 * config.js — the places this app talks to. One table, read by every module.
 *
 * An environment is one Orkosi stage: its web address is also the address of its API (same origin), and each has
 * its own session and its own stored key, so signing in to dev never touches production.
 */

const ENVIRONMENTS = Object.freeze({
  production: Object.freeze({ id: 'production', label: 'Orkosi', origin: 'https://orkosi.com' }),
  dev: Object.freeze({ id: 'dev', label: 'Orkosi dev', origin: 'https://dev.orkosi.com' }),
});

const DEFAULT_ENVIRONMENT = 'production';

/** The scheme the sign-in of the native apps returns to (a constant of the server: lib/auth/oauth-app-attempt.js). */
const APP_SCHEME = 'orkosi';

/** A custom address must be https, or http on this computer (a local stack). */
function isUsableOrigin(value) {
  try {
    const url = new URL(String(value || ''));
    if (url.protocol === 'https:') return true;
    return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

/**
 * @param {string|undefined|null} id an environment id, or 'custom' with an origin kept in the settings
 * @param {string|undefined|null} [customOrigin]
 * @returns {{ id: string, label: string, origin: string }}
 */
function environment(id, customOrigin) {
  if (id === 'custom' && isUsableOrigin(customOrigin)) {
    return { id: 'custom', label: 'Custom', origin: new URL(String(customOrigin)).origin };
  }
  return ENVIRONMENTS[id === 'dev' ? 'dev' : DEFAULT_ENVIRONMENT];
}

/**
 * The stages Settings offers: Orkosi itself, and another stage only while it is the one in use (the app was started
 * on it with ORKOSI_DESKTOP_ENV, by the people who work on Orkosi). Nobody else is shown a stage that is not for them.
 * @param {string|undefined|null} current the id of the stage in use
 */
const offered = (current) => Object.values(ENVIRONMENTS).filter((e) => e.id === DEFAULT_ENVIRONMENT || e.id === current);

const apiBase = (env) => `${env.origin}/api/v1/public`;
const mcpUrl = (env) => `${env.origin}/api/v1/public/mcp`;

/** The page on GitHub that opens a pull request for a branch, from the address git pushes to (null: not GitHub). */
function pullRequestUrl(remote, branch) {
  const found = /github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(String(remote || '').trim());
  if (!found || !branch) return null;
  return `https://github.com/${found[1]}/${found[2]}/compare/${encodeURIComponent(branch).replace(/%2F/g, '/')}?expand=1`;
}

/** True for an address of this computer (what a coding tool's own server prints). */
function isLocalAddress(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]', '0.0.0.0'].includes(u.hostname);
  } catch {
    return false;
  }
}

module.exports = {
  pullRequestUrl,
  isLocalAddress,
  ENVIRONMENTS,
  offered,
  DEFAULT_ENVIRONMENT,
  APP_SCHEME,
  environment,
  isUsableOrigin,
  apiBase,
  mcpUrl,
};
