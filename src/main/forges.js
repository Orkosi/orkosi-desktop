'use strict';

/**
 * forges.js — the pull requests of a folder whose repository is on Bitbucket, on Azure DevOps or on the Gitea the
 * person connected: which of the three a folder's `origin` names, that repository's open pull requests (places to
 * start a branch from, as GitHub's are), and the pull request of the folder's own branch with what its checks say,
 * in the shape the window draws for GitHub and GitLab (pull-request.js `of`, Side.jsx).
 *
 * Only reading, with the readers' own connections (bitbucket.js, azure.js, gitea-pulls.js): nothing is asked of a
 * service that is not connected, and no pull request is opened from here. The readers list open pull requests only,
 * so a merged one is never found here; the window then shows nothing instead of "merged".
 */

const { checksMessage } = require('./pull-request');

const NAMES = { bitbucket: 'Bitbucket', azure: 'Azure DevOps', gitea: 'Gitea' };
const REPO = /^(?!\.+\/)[\w.-]{1,100}\/(?!\.+$)[\w.-]{1,100}$/;
const ORG = /^[A-Za-z0-9][A-Za-z0-9-]{0,49}$/;
// a project's or repository's name as Azure allows it (azure.js)
const NAME = /^[^\\/:*?"<>|;#$*{},+=[\]\p{C}]{1,64}$/u;

/** The host (with its port when it has one) and the path a git remote names, whatever its form. */
function partsOf(remoteUrl) {
  const url = String(remoteUrl || '').trim();
  const web = /^(https?):\/\/(?:[^@/\s]+@)?([^/\s]+)\/(.+)$/i.exec(url);
  const ssh = /^ssh:\/\/(?:[^@/\s]+@)?([^/:\s]+)(?::\d+)?\/(.+)$/i.exec(url);
  const scp = /^(?:[^@/\s]+@)?([^/:\s]+):(?!\/\/)(.+)$/.exec(url);
  let scheme = null;
  let host = null;
  let rest = null;
  if (web) [, scheme, host, rest] = web;
  else if (ssh) [, host, rest] = ssh;
  else if (scp) [, host, rest] = scp;
  if (!host || !rest) return null;
  const path = rest
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
    .replace(/\.git$/i, '')
    .split('/')
    .map((p) => {
      try {
        return decodeURIComponent(p);
      } catch {
        return p;
      }
    });
  if (path.some((p) => !p || p === '.' || p === '..')) return null;
  return { scheme: scheme ? scheme.toLowerCase() : null, host: host.toLowerCase(), path };
}

const hostOf = (site) => {
  try {
    return new URL(String(site)).host.toLowerCase();
  } catch {
    return null;
  }
};

/**
 * Which of the three a remote names, and the repository on it. Null for any other remote (GitHub, GitLab, a path on
 * the disk). `gitea` and `azure`: the sites connected in Settings, as the app keeps them (gitea.js `giteaSiteOf`,
 * azure.js `azureSiteOf`); a remote on another Gitea or another Azure organization is none of ours.
 * @param {string} remoteUrl @param {{ gitea?: string|null, azure?: string|null }} [sites]
 * @returns {{ host: 'bitbucket', name: string, repo: string } | { host: 'azure', name: string, site: string, project: string, repo: string }
 *   | { host: 'gitea', name: string, repo: string } | null}
 */
function forgeOf(remoteUrl, { gitea = null, azure = null } = {}) {
  const at = partsOf(remoteUrl);
  if (!at) return null;
  const { scheme, host, path } = at;
  const repo = path.length === 2 ? path.join('/') : null;
  if (['bitbucket.org', 'altssh.bitbucket.org'].includes(host)) {
    return repo && REPO.test(repo) ? { host: 'bitbucket', name: NAMES.bitbucket, repo } : null;
  }
  // Azure: https://dev.azure.com/org/project/_git/repo, git@ssh.dev.azure.com:v3/org/project/repo, the older
  // org.visualstudio.com/[DefaultCollection/]project/_git/repo, and in a test run the stand-in on this computer
  let found = null; // [site, org, project, repo]
  const older = /^([a-z0-9][a-z0-9-]{0,49})\.visualstudio\.com$/.exec(host);
  const git = (list) => (list.length === 3 && list[1] === '_git' ? [list[0], list[2]] : null);
  if (host === 'ssh.dev.azure.com' || host === 'vs-ssh.visualstudio.com') {
    if (path.length === 4 && path[0] === 'v3') found = [`https://dev.azure.com/${path[1]}`, path[1], path[2], path[3]];
  } else if (older) {
    const at = git(path[0] === 'DefaultCollection' ? path.slice(1) : path);
    if (at) found = [`https://dev.azure.com/${older[1]}`, older[1], ...at];
  } else if (host === 'dev.azure.com' || (azure && `${scheme}://${host}/${path[0]}` === azure)) {
    const at = git(path.slice(1));
    if (at) found = [host === 'dev.azure.com' ? `https://dev.azure.com/${path[0]}` : azure, path[0], ...at];
  }
  if (found) {
    const [site, org, project, name] = found;
    if (!ORG.test(org) || !NAME.test(project) || !NAME.test(name)) return null;
    return { host: 'azure', name: NAMES.azure, site, project, repo: name };
  }
  if (gitea && hostOf(gitea) === host) {
    return repo && REPO.test(repo) ? { host: 'gitea', name: NAMES.gitea, repo } : null;
  }
  return null;
}

const oneLine = (text) =>
  String(text ?? '')
    .replace(/[\s\p{C}]+/gu, ' ')
    .trim();

/** The first message a coding tool gets in the folder of such a pull request: to read it, not to change it. */
function forgePullMessage(pull) {
  const against = pull.base ? `origin/${pull.base}` : 'the branch it goes into';
  return `Review pull request #${pull.number} of this repository (${oneLine(pull.title)}), on ${pull.host}: ${pull.url}. Its branch is checked out here: read what it changes first with git log and git diff against ${against}. Say what you find. Change nothing unless you are asked to.`;
}

/** What a coding tool is told about the checks that failed on such a pull request (there is no command-line tool to read them with). */
function forgeChecksMessage(pr) {
  if (!pr?.failing?.length) return null;
  const said = (pr.statuses || [])
    .filter((s) => s.state === 'failure')
    .slice(0, 5)
    .map((s) => `${s.name}${s.description ? `: ${oneLine(s.description)}` : ''}${s.link ? ` (${s.link})` : ''}`);
  const how = said.length ? `${pr.host} says: ${said.join('; ')}` : `${pr.host} lists them on the pull request's page, ${pr.url}`;
  return checksMessage(pr, { how });
}

/**
 * @param {{ bitbucket: { pullsOf(repo: string): Promise<any[]>, checks(repo: string, id: number): Promise<any> },
 *   azure: { pullsOf(project: string, repo: string): Promise<any[]>, checks(project: string, repoId: string, number: number): Promise<any> },
 *   gitea: { pullsOf(repo: string): Promise<any[]>, checks(repo: string, number: number): Promise<any> },
 *   connected: { bitbucket: () => boolean, azure: () => string|null, gitea: () => string|null } }} deps
 *   the three readers, and whether each is connected (for Azure and Gitea: the site, as the app keeps it)
 */
function createForges({ bitbucket, azure, gitea, connected }) {
  /** Whether the service a forge is on is connected now: its reader is asked nothing otherwise. */
  const isConnected = (forge) =>
    forge.host === 'bitbucket'
      ? Boolean(connected.bitbucket())
      : forge.host === 'azure'
        ? Boolean(connected.azure()) && connected.azure() === forge.site
        : Boolean(connected.gitea());

  /** The open pull requests of the forge's repository, as its reader lists them. */
  const listOf = (forge) =>
    forge.host === 'bitbucket'
      ? bitbucket.pullsOf(forge.repo)
      : forge.host === 'azure'
        ? azure.pullsOf(forge.project, forge.repo)
        : gitea.pullsOf(forge.repo);

  /** One pull request in the shape the dialog lists GitHub's in (issues.js `pullsOf`), with what the tool is told. */
  const listed = (forge, p) => {
    const pull = {
      number: p.number,
      title: p.title,
      branch: p.branch,
      base: p.base,
      cross: Boolean(p.cross),
      draft: Boolean(p.draft),
      by: p.by || '',
      url: p.url,
      host: forge.name,
      sha: p.sha || null, // the commit at its head: a trigger sees an update by it
      ...(forge.host === 'gitea' ? { head: p.head } : {}),
      ...(forge.host === 'azure' ? { repoId: p.repoId, project: forge.project } : {}),
    };
    return { ...pull, message: forgePullMessage(pull) };
  };

  return {
    /** Which of the three a remote names (forgeOf), against the sites connected now. @param {string} remoteUrl */
    of: (remoteUrl) => forgeOf(remoteUrl, { gitea: connected.gitea(), azure: connected.azure() }),
    /**
     * The open pull requests of the repository, each one the app can open in a folder of its own. On Bitbucket and
     * Azure a pull request from somebody's copy of the repository is left out: neither serves a ref to fetch it by
     * (Gitea does, under pull/N/head). The shape of issues.js `pulls`.
     * @returns {Promise<{ available: boolean, why?: string, host?: string, pulls: any[] }>}
     */
    async pulls(forge) {
      if (!isConnected(forge)) return { available: false, pulls: [] };
      let found;
      try {
        found = await listOf(forge);
      } catch (err) {
        return { available: true, host: forge.name, why: err.message, pulls: [] };
      }
      return {
        available: true,
        host: forge.name,
        pulls: found.filter((p) => p.branch && (forge.host === 'gitea' || !p.cross)).map((p) => listed(forge, p)),
      };
    },
    /**
     * The pull request of a branch, with what its checks say. The shape of pull-request.js `of`; `host` names the
     * service (Side.jsx says so), and neither `github` nor `gitlab` is set: the window offers to open none here.
     * @param {ReturnType<typeof forgeOf>} forge @param {string} branch
     */
    async pullOf(forge, branch) {
      if (!isConnected(forge)) return { available: false, found: false, host: forge.name };
      const none = (why) => ({ available: true, found: false, why, host: forge.name });
      if (!branch) return none('none');
      let found;
      try {
        found = await listOf(forge);
      } catch (err) {
        return none(err.message);
      }
      const p = found.find((one) => one.branch === branch && !one.cross);
      if (!p) return none('none');
      let checks;
      try {
        checks =
          forge.host === 'bitbucket'
            ? await bitbucket.checks(forge.repo, p.number)
            : forge.host === 'azure'
              ? await azure.checks(forge.project, p.repoId, p.number)
              : await gitea.checks(forge.repo, p.number);
      } catch (err) {
        return none(err.message);
      }
      return {
        available: true,
        found: true,
        host: forge.name,
        number: p.number,
        title: p.title,
        state: p.draft ? 'DRAFT' : 'OPEN',
        url: p.url,
        review: null, // what its reviewers wrote is not read on these hosts
        checks: checks.checks,
        failing: checks.failing,
        statuses: checks.statuses,
        threads: [],
        reviews: [],
        said: { threads: [], reviews: [] },
      };
    },
  };
}

module.exports = { createForges, forgeOf, forgePullMessage, forgeChecksMessage, NAMES };
