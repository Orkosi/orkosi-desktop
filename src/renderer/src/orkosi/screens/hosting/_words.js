/**
 * _words.js — the words of the Hosting pages, and the reading of one line of a server log. The same words as the
 * website's (lib/deployment-title.js, hosting/deployConfirmCopy.js, lib/server-log-line.js): a commit subject is
 * written for a developer's history, a person reads what changed.
 */
import { publishedBy, rollbackHow } from './r2-host-deploy.js';

export const ENV_WORD = { dev: 'Development', prod: 'Production' };
export const envWord = (env) => ENV_WORD[env] || String(env || '');

const capital = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** What one version of the site is called: the task's title, or the commit's subject without its developer's prefix. */
export function versionTitle(d) {
  if (!d) return '';
  if (d.task_title) return String(d.task_title).trim();
  const subject = String(d.commit_message || '')
    .split('\n')[0]
    .trim();
  if (!subject) return '';
  if (/^chore(?:\([^)]*\))?: brand kit\b/i.test(subject)) return 'Brand kit: logos, favicons, social card and guidelines';
  const template = /^chore\(template\): upgrade template to (v[\d.]+)/i.exec(subject);
  if (template) return `Site template updated to ${template[1]}`;
  if (/^chore\(release\): promote dev to main\b/i.test(subject)) return 'Development version published to production';
  if (/^initial commit$/i.test(subject)) return 'First version of the site';
  const words = subject
    .replace(/^(?:feat|fix|chore|docs|refactor|style|test|perf|build|ci|revert)(?:\([^)]*\))?!?:\s*/i, '')
    .replace(/\s+\(#\d+\)$/, '')
    .trim();
  const task = d.task_id ?? (/\btask[-/ ]#?(\d{3,12})\b/i.exec(subject) || [])[1];
  if (task && (!words || /^(?:land|merge)\s+task\/\d+/i.test(words))) return `Task #${task}`;
  return capital(words || subject);
}
/** The name a list or a question uses, never empty. */
export const versionName = (d) =>
  versionTitle(d) || (d?.commit_short ? `Version ${String(d.commit_short).slice(0, 7)}` : `Deployment #${d?.id}`);

export const TRIGGERS = {
  push: 'Push',
  manual: 'Manual',
  promote: 'Promote',
  rollback: 'Rollback',
  provision: 'Provision',
  env_vars: 'Config vars',
  scale: 'Scale',
  reset: 'Reset from production',
  hook: 'Deploy hook',
  deploy_hook: 'Deploy hook',
  repair: 'Template repair',
};

/** A deployment's state: its word and its tone. */
export const DEPLOY_STATES = {
  queued: ['Queued', 'warn'],
  building: ['Building', 'info'],
  pushing: ['Building', 'info'],
  deploying: ['Deploying', 'info'],
  verifying: ['Checking it answers', 'info'],
  live: ['Live', 'ok'],
  failed: ['Failed', 'bad'],
  rolled_back: ['Rolled back', 'muted'],
  cancelled: ['Cancelled', 'muted'],
  superseded: ['Replaced', 'muted'],
};
export const isMoving = (d) => ['queued', 'building', 'pushing', 'deploying', 'verifying'].includes(d?.status);

/** Who started it, in words: a publish names the person or the rule that decided it (r2-host-deploy.js). */
export function startedBy(d) {
  if (d.trigger === 'promote') return publishedBy(d);
  if (d.started_by_name) return d.started_by_name;
  if (d.started_by_actor === 'deploy-hook') return 'A deploy hook';
  return '';
}

/** 5 min 36 s · 48 s · 230 ms */
export function took(ms) {
  if (ms === null || ms === undefined) return '';
  const n = Number(ms);
  if (!Number.isFinite(n)) return '';
  if (n < 1000) return `${Math.round(n)} ms`;
  const s = Math.round(n / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`;
}

/** An environment's state: what the person reads first about it. */
export function siteState(env) {
  if (env.active_deployment) return DEPLOY_STATES[env.active_deployment.status] || ['Updating', 'info'];
  if (env.status === 'paused') return ['Paused', 'warn'];
  if (env.status === 'provisioning' || env.status === 'pending') return ['Being set up', 'info'];
  if (env.status === 'failed') return ['Failed', 'bad'];
  if (!env.current_deployment) return ['Nothing published yet', 'muted'];
  if (env.health === 'unhealthy') return ['Not answering', 'bad'];
  if (env.status === 'running') return ['Live', 'ok'];
  return [capital(String(env.status || 'Unknown')), 'muted'];
}

export const CONFIRM = {
  deploy: (env) => ({
    title: `Deploy ${env.label || envWord(env.env)}?`,
    body: `Builds the latest code of ${env.branch} and puts it on ${env.hostname}, with no downtime. Visitors are moved over only once it answers correctly; until then the current version stays up.`,
    yes: 'Deploy',
  }),
  promote: (dev, prod) => ({
    title: 'Promote to live?',
    body: `${prod.hostname} gets exactly the version ${dev.hostname} is running now${dev.current_deployment?.commit_short ? ` (${dev.current_deployment.commit_short.slice(0, 7)})` : ''}: the same build you tested, nothing is built again. Your main branch is updated to match. You can roll back to an earlier version at any time.`,
    yes: 'Promote to live',
  }),
  reset: (dev) => ({
    title: 'Reset Development from Production?',
    body: `Everything in the development database is deleted and replaced by a copy of production's, in one step, and ${dev.hostname} switches to the version production is running. Production is not touched.`,
    yes: 'Reset Development',
    danger: true,
  }),
  rollback: (d, env) => ({
    title: `Roll back to #${d.id}?`,
    body: `${envWord(env.env)} goes back to the earlier version "${versionName(d)}". ${rollbackHow(d)} Visitors are moved over only once it answers correctly.${env.env === 'prod' ? ' Changes finished after that version stay on your test copy: they are no longer live until you publish again.' : ''}`,
    yes: 'Roll back',
    danger: true,
  }),
  cancel: (d) => ({
    title: 'Cancel this deployment?',
    body: `"${versionName(d)}" is still waiting. It will not be built, and the version that is up stays up.`,
    yes: 'Cancel the deployment',
    danger: true,
  }),
  pause: (env) => ({
    title: `Pause ${envWord(env.env)}?`,
    body: `${env.custom_domain || env.hostname} goes offline and stops using hosting time until you resume it. Its data and settings are kept.`,
    yes: 'Pause',
    danger: true,
  }),
  resume: (env) => ({
    title: `Resume ${envWord(env.env)}?`,
    body: `${env.custom_domain || env.hostname} comes back online.`,
    yes: 'Resume',
  }),
};

// ── one line of a server log ─────────────────────────────────────────────────────────────────────────────────────

// (built from the character's number, so this file carries no control character)
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*[A-Za-z]`, 'g');
const LEADING_TIME = /^\[?\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?\]?\s*[:|-]?\s*/;
const LEVEL =
  /^(?:\[\s*(error|err|warn|warning|info|debug|trace|fatal)\s*\]|(error|err|warn|warning|info|debug|trace|fatal)\s*[:\-|]|level=(error|warn|warning|info|debug|trace|fatal)\b)\s*/i;
// what the runtime and the template write about themselves at every start: noise to the owner of the product
const STARTUP = [
  /^(?:START|END|REPORT) RequestId:\s/,
  /^INIT_START\b/,
  /^EXTENSION\s+Name:/,
  /^\[migrate\]/i,
  /^\[\d{3,4}_[a-z0-9_]+\]/i,
  /\bREDIS_URL\b.*\b(not set|unset|missing|disabled)\b/i,
  /\bSENTRY(?:_DSN)?\b.*\b(not set|unset|missing|disabled|skipp)/i,
  /\bsubreaper\b|\bPID\s*1\b/i,
  /\bnpm warn\b/i,
  /^Database TLS:\s*DATABASE_URL has sslmode=/i,
];
const TROUBLE = /\b(Task timed out|out of memory|error|exception|unhandled|fatal|failed|failure)\b/i;

const levelOf = (word) => {
  const w = String(word || '').toLowerCase();
  if (/^(error|err|fatal)$/.test(w) || Number(w) >= 50) return 'error';
  if (/^warn/.test(w) || Number(w) >= 40) return 'warn';
  if (/^(debug|trace)$/.test(w) || (w && Number(w) < 30)) return 'debug';
  return 'info';
};

/** `{ t, level, message, startup }` of one event `{ t, stream, message }`. */
export function readLine(event) {
  let text = String(event?.message ?? '')
    .replace(ANSI, '')
    .trim()
    .replace(LEADING_TIME, '');
  let level = null;
  const said = LEVEL.exec(text);
  if (said) {
    level = levelOf(said[1] || said[2] || said[3]);
    text = text.slice(said[0].length);
  } else if (text.startsWith('{') && text.endsWith('}')) {
    try {
      const line = JSON.parse(text);
      if (line.level !== undefined) level = levelOf(line.level);
      if (typeof (line.msg ?? line.message) === 'string') text = String(line.msg ?? line.message);
    } catch {
      /* not a structured line: shown as it is */
    }
  }
  const startup = STARTUP.some((re) => re.test(text)) && !/\bTask timed out\b|out of memory/i.test(text);
  return { t: event?.t, level: level || (startup ? 'debug' : TROUBLE.test(text) ? 'error' : 'info'), message: text, startup };
}
