'use strict';

/**
 * git-isolation.cjs — the git settings a test run holds, whatever the computer's own are.
 *
 * The tests make repositories of their own and read the files git writes into them. A computer's own git
 * configuration must not reach them: Git for Windows (and GitHub's Windows runners) turn `core.autocrlf` on in the
 * system configuration, so every checkout would end its lines in CR LF and no file would read as it was written; a
 * person's global configuration may sign commits, run hooks or rewrite URLs. So a test run leaves the system
 * configuration unread and sets what it needs on top of the global one. The same is given to the app a real-app run
 * starts (test/e2e/launch.mjs), which runs git for the person.
 */
const GIT_ISOLATION = Object.freeze({
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: require('node:path').join(__dirname, 'fixtures', 'empty.gitconfig'),
  GIT_CONFIG_COUNT: '1',
  GIT_CONFIG_KEY_0: 'core.autocrlf',
  GIT_CONFIG_VALUE_0: 'false',
});

/** Puts the settings into this process, for everything it starts. */
function isolateGit(env = process.env) {
  Object.assign(env, GIT_ISOLATION);
}

module.exports = { GIT_ISOLATION, isolateGit };
