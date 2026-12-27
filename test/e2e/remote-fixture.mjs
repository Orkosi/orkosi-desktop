import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { remotePath } from '../fixtures/posix-host.cjs';

// On Windows the stand-in ssh runs under Git Bash. Give the other computer a private login shell
// so /etc/profile does not substitute the Windows user's HOME or PATH, or change its working folder.
export function remoteEnvironment(home) {
  const posix = remotePath(home);
  if (process.platform !== 'win32') return `export HOME="${posix}" SHELL=/bin/sh PATH="${posix}/bin:/usr/bin:/bin"`;
  const write = (name, body) => fs.writeFileSync(path.join(home, 'bin', name), '#!/bin/sh\n' + body + '\n', { mode: 0o755 });
  write(
    'sh',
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
  return `export HOME="${posix}" SHELL="${posix}/bin/sh" PATH="${posix}/bin:/usr/bin:/bin:/mingw64/bin:/clangarm64/bin"`;
}
