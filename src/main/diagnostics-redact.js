'use strict';

/**
 * diagnostics-redact.js — what may never leave this computer in a diagnostics export, taken out of any text before
 * it is written to the log or into the zip: keys and tokens (Orkosi's, GitHub's, Linear's, Atlassian's, OpenAI's,
 * Slack's, AWS's, a JWT, a private key), a bearer header, a `password=` or `token:` pair, cookies, e-mail addresses,
 * the sign-in part and the query of an address, long hex or base64 strings, and the person's home folder.
 *
 * `redactSettings` goes the other way round: the settings of the export are an allowlist of plain switches and
 * choices, so a key, a token, a workspace title or a note the settings file holds is not even considered.
 */

const KEY_NAMES =
  '(?:access[_-]?token|refresh[_-]?token|id[_-]?token|token|secret|password|passwd|pwd|api[_-]?key|apikey|access[_-]?key|private[_-]?key|client[_-]?secret|auth(?:orization)?|cookie|session[_-]?id|set-cookie)';

/** Each pattern, in the order they are applied; the replacement names what was there. */
const PATTERNS = [
  // a private key block, whole
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[private key]'],
  // a JWT: three base64url parts
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[token]'],
  // a bearer header, whatever follows it
  [/\b(bearer)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [token]'],
  // tokens by their known prefixes: Orkosi (ak_, st_), GitHub, GitLab, Linear, Slack, OpenAI/Anthropic, npm, Atlassian, AWS
  [
    /\b(?:ak|ghp|gho|ghu|ghs|ghr|github_pat|glpat|lin_api|lin_oauth|npm|sk|sk_live|sk_test|rk_live|rk_test|xox[abprs])[_-][A-Za-z0-9_-]{8,}\b/g,
    '[token]',
  ],
  [/\b(?:ATATT|AKIA|ASIA)[A-Za-z0-9_-]{8,}\b/g, '[token]'],
  // the session tokens of Orkosi (and of the stand-in of the tests), whatever their length
  [/\bst_(?:access|refresh)_[A-Za-z0-9_-]+\b/g, '[token]'],
  // `password=…`, `token: "…"`, `Authorization=…` in text, a query string or a JSON line (its quotes kept)
  [new RegExp(`(["']?${KEY_NAMES}["']?\\s*[=:]\\s*)(["']?)(?!bearer\\b)[^\\s"',;&}\\]]{1,}\\2`, 'gi'), '$1$2[redacted]$2'],
  // an address: the sign-in before its host, then its query
  [/(\bhttps?:\/\/)[^\s/@"']+@/gi, '$1'],
  [/(\bhttps?:\/\/[^\s"'?#]+)\?[^\s"'#]*/gi, '$1?[redacted]'],
  // an e-mail address
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[e-mail]'],
  // a long hex string (a hash, a hook word, a session id), then a long run of base64-looking characters
  [/\b[0-9a-f]{32,}\b/gi, '[hex]'],
  [/(?<![\w/.-])[A-Za-z0-9+=_-]{40,}(?![\w/.-])/g, '[redacted]'],
];

/**
 * @param {string} text
 * @param {{ home?: string|null }} [opts] `home`: the person's home folder, written as `~` wherever it appears
 */
function redact(text, { home = null } = {}) {
  let out = String(text ?? '');
  for (const [pattern, replacement] of PATTERNS) out = out.replace(pattern, replacement);
  if (home && home.length > 3) {
    // as it is, as JSON writes it (a Windows path with its backslashes doubled), and with the other slashes
    const forms = new Set([home, JSON.stringify(home).slice(1, -1), home.replace(/\\/g, '/')]);
    for (const form of forms) if (form.length > 3) out = out.split(form).join('~');
  }
  return out;
}

/** The settings an export may hold: switches and choices, nothing a person wrote and nothing that opens anything. */
const SETTINGS_ALLOWED = Object.freeze([
  'environment',
  'customOrigin',
  'appearance',
  'tab',
  'toolOpens',
  'defaultAgent',
  'orchestrate',
  'keepAwake',
  'keepAwakeTasks',
  'ownFixRounds',
  'updates',
  'menuBar',
  'notices',
  'noticeSound',
  'terminalSize',
  'withoutAccount',
  'crashReports',
  'window',
  'workspaceRoot',
]);

/**
 * The settings as the export carries them: only the allowed keys, every string passed through `redact`, the
 * folders of the work counted (by kind) and never named.
 * @param {Record<string, any>} settings @param {{ home?: string|null }} [opts]
 */
function redactSettings(settings, opts = {}) {
  const out = {};
  const all = settings && typeof settings === 'object' ? settings : {};
  for (const key of SETTINGS_ALLOWED) {
    if (all[key] === undefined) continue;
    const value = all[key];
    if (typeof value === 'string') out[key] = redact(value, opts);
    else if (value === null || ['boolean', 'number'].includes(typeof value)) out[key] = value;
    else if (typeof value === 'object') out[key] = JSON.parse(redact(JSON.stringify(value), opts));
  }
  const folders = Array.isArray(all.workspaces) ? all.workspaces : [];
  out.folders = { count: folders.length };
  for (const f of folders) {
    const kind = typeof f?.kind === 'string' ? f.kind : 'other';
    out.folders[kind] = (out.folders[kind] || 0) + 1;
  }
  return out;
}

module.exports = { redact, redactSettings, PATTERNS, SETTINGS_ALLOWED };
