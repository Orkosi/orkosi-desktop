import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { remotePath, gitCmd } from '../fixtures/posix-host.cjs';

// On Windows the stand-in ssh runs under Git Bash. Give the other computer a private login shell
// so /etc/profile does not substitute the Windows user's HOME or PATH, or change its working folder.
export function remoteEnvironment(home) {
  const posix = remotePath(home);
  if (process.platform !== 'win32') return `export HOME="${posix}" SHELL=/bin/sh PATH="${posix}/bin:/usr/bin:/bin"`;
  const write = (name, body) => fs.writeFileSync(path.join(home, 'bin', name), '#!/bin/sh\n' + body + '\n', { mode: 0o755 });
  // Keep the login wrapper out of PATH so 'sh -c' reads the SSH command in Git's shell directly.
  fs.mkdirSync(path.join(home, 'login'), { recursive: true });
  write(
    '../login/sh',
    `export PS1='$ '
case "$1" in
  -lic) shift; exec /bin/sh -ic "$@" ;;
  -l) shift; exec /bin/sh -i "$@" ;;
  *) exec /bin/sh "$@" ;;
esac`,
  );
  // The host speaks POSIX over ssh. Provide the few machine queries Git Bash lacks.
  write('getconf', `[ "$1" = _NPROCESSORS_ONLN ] && echo ${os.availableParallelism()}`);
  write('sysctl', `case "$2" in vm.loadavg) echo '0.50 0.25 0.15';; hw.memsize) echo ${os.totalmem()};; esac`);
  write(
    'vm_stat',
    `echo 'page size of 4096 bytes'
echo 'Anonymous pages: ${Math.floor((os.totalmem() - os.freemem()) / 4096)}'
echo 'Pages wired down: 0'`,
  );
  // Use real TCP listeners. As the Windows process table lacks working directories, the
  // server fixture records its own PID and folder alongside its home for the cwd query.
  const netstat = remotePath(path.join(process.env.SystemRoot, 'System32', 'netstat.exe'));
  write(
    'lsof',
    `case "$*" in
  *"-d cwd"*) cat "$HOME/server-cwd" ;;
  *) "${netstat}" -ano -p tcp | awk '$1 == "TCP" && $4 == "LISTENING" { gsub(/[^0-9]/,"",$5); print "p"$5; print "cnode"; print "n"$2 }' ;;
esac`,
  );
  // Use the same Git that initialized the project, including installations where /mingw64 is absent.
  const git = gitCmd(process.env);
  if (!git) throw new Error('Tests with shell fixtures need Git for Windows');
  return `export HOME="${posix}" SHELL="${posix}/login/sh" PATH="${posix}/bin:/usr/bin:/bin:${remotePath(git)}"`;
}
