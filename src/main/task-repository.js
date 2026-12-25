'use strict';

const crypto = require('node:crypto');
const path = require('node:path');

// GitHub names are case-insensitive, and the same repository can be cloned
// with SSH or HTTPS. Everything else (including local Git servers) must match.
function repositoryId(value) {
  const url = String(value || '').trim();
  const github = /^(?:https:\/\/github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])([\w.-]+\/[\w.-]+?)\/?$/i.exec(url);
  if (github) return 'github.com/' + github[1].replace(/\.git$/i, '').toLowerCase();
  return path.isAbsolute(url) ? path.normalize(url) : url;
}

function repositoryFolder(name, url) {
  const digest = crypto.createHash('sha256').update(repositoryId(url)).digest('hex').slice(0, 20);
  return name + '-' + digest;
}

// Check every configured destination. With several push URLs Git sends the
// branch to each one. The first matching URL alone cannot authorize a push.
async function checkOrigin(git, dir, expected) {
  const wanted = repositoryId(expected);
  for (const flags of [[], ['--push']]) {
    const urls = await git.run(['remote', 'get-url', ...flags, '--all', 'origin'], { cwd: dir, allowFail: true });
    const names = urls.trim().split(/\r?\n/);
    if (!wanted || names.some((url) => repositoryId(url) !== wanted))
      throw new Error(
        'The Git origin of this folder does not match the repository of the task. Check its fetch and push addresses before continuing.',
      );
  }
}
module.exports = { repositoryId, repositoryFolder, checkOrigin };
