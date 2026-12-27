'use strict';

const process = require('node:process');
const path = require('node:path');
const fs = require('node:fs');

// The other computer in the SSH tests speaks POSIX, even when the desktop runs on Windows.
// Git Bash and its utilities see local drive D: as /d. Keep host paths out of their shell commands.
function remotePath(local) {
  return process.platform === 'win32'
    ? local.replace(/^([A-Za-z]):/, (_, drive) => '/' + drive.toLowerCase()).replaceAll('\\', '/')
    : local;
}

function gitCmd(host) {
  return [...(host.PATH || '').split(path.delimiter), path.join(host.ProgramFiles || 'C:\\Program Files', 'Git', 'cmd')].find(
    (dir) => /[\\/]Git[\\/]cmd[\\/]?$/i.test(dir) && fs.existsSync(path.join(dir, 'git.exe')),
  );
}

function posixShell() {
  if (process.platform !== 'win32') return '/bin/sh';
  const git = gitCmd(process.env);
  if (!git) throw new Error('Tests with shell fixtures need Git for Windows');
  return path.resolve(git, '..', 'bin', 'sh.exe');
}

module.exports = { remotePath, gitCmd, posixShell };
