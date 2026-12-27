'use strict';

/**
 * remote.js — a folder on another computer, reached with the person's own `ssh`.
 *
 * The app starts `ssh` in a terminal exactly as the person would by hand: their keys, their agent, their
 * `~/.ssh/config`. It never asks for, reads or keeps a password or a key; when `ssh` needs one it asks in its own
 * terminal. What the app adds is the command the other computer is asked to run: go to the folder, then the
 * person's shell there, or a coding tool started by that shell (so the tool is found where the person installed it).
 *
 * The other computer is asked in the words of `sh`, and those words travel as one argument of `sh`: the person's
 * own shell there, whichever it is (bash, zsh, fish, tcsh), only has to start `sh`. A coding tool is then started
 * by that shell of theirs, so it is found where they installed it. Checks that must not stop to ask (is the folder
 * there, which tools are there, what changed) run with BatchMode, so they fail instead of waiting for a password.
 */

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const { remoteOf, REMOTE_LINE } = require('./machine');
const path = require('node:path');
const { listenersOfLsof, foldersOfLsof, listenersOfSs, nameOf } = require('./ports');
const { remoteChatLine, remoteChatOf } = require('./remote-chat');

// a host as ssh takes it: a name of the person's config, a machine, or user@machine. Never starts with a dash,
// so it can never be read as an option of ssh.
const HOST = /^(?:[A-Za-z0-9_][A-Za-z0-9._-]{0,63}@)?[A-Za-z0-9][A-Za-z0-9._-]{0,252}$/;
const BIN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,60}$/;
const FOUND = 'orkosi-has:';
// what a login prints before an answer is never taken for the answer: each answer starts at a mark of its own
const CHANGES = 'orkosi-changes:';
const DIFF = 'orkosi-diff:';
const PORTS = 'orkosi-ports:';
const FILES = 'orkosi-files:';
const FILE = 'orkosi-file:';
const PART = 'orkosi-part:';
const SAVED = 'orkosi-saved:';
const SEARCH = 'orkosi-search:';
const TAKEN = 'orkosi-taken:';
const MOST_FOUND = 200;
const MOST_LISTED = 5000;
const MOST_FILE = 512 * 1024; // a larger file is opened in a terminal there, not here
const FOLDERS = 'orkosi-folders:';
const MOST_FILES = 400;
const MOST_DIFF = 300000;

/** One argument in the words of a POSIX shell, whatever it holds. */
const quote = (text) => `'${String(text).replace(/'/g, `'\\''`)}'`;

/**
 * One argument in words a POSIX shell, fish and csh all read the same: inside the quotes there is only plain text,
 * and a quote or a backslash stands outside them (fish reads a backslash inside single quotes its own way).
 */
const quoteAny = (text) =>
  String(text)
    .split(/(['\\])/)
    .filter(Boolean)
    .map((part) => (part === "'" ? "\\'" : part === '\\' ? '\\\\' : `'${part}'`))
    .join('') || "''";

/** What the other computer is asked, as one argument of `sh`. */
const forSh = (line) => `sh -c ${quoteAny(line)}`;

// the shells that take "-lic": a login shell that also reads what an interactive one reads, where most people set
// their PATH. fish is one of them and has words of its own; any other shell is not asked, and `sh` does it plainly
const POSIX = 'sh|bash|zsh|dash|ksh|ash';
const bySh = (fish, posix) =>
  `s="\${SHELL:-/bin/sh}"; case "\${s##*/}" in fish) ${fish};; ${POSIX}) ${posix('"$s" -lic')};; *) ${posix('/bin/sh -lc')};; esac`;

/** A folder of the other computer as the person wrote it: from its top, or from their home there ("~"). */
function cleanDir(dir) {
  const text = String(dir ?? '').trim();
  if (!text || text.length > 400 || /[\p{Cc}\p{Cf}\u2028\u2029]/u.test(text)) return null;
  if (text === '~' || text.startsWith('~/') || text.startsWith('/')) return text.length > 1 ? text.replace(/\/+$/, '') : text;
  return null;
}

/** "cd" to it: the "~" stays outside the quotes, where the shell reads it as the home folder. */
function cdTo(dir) {
  if (dir === '~') return 'cd';
  if (dir.startsWith('~/')) return `cd ~/${quote(dir.slice(2))}`;
  return `cd ${quote(dir)}`;
}

/** The person's own shell there, in the folder. */
const shellLine = (dir) => `${cdTo(dir)} && exec "\${SHELL:-/bin/sh}" -l`;

/**
 * A program started in the folder by the person's own shell there, as that shell would start it when they type
 * its name (their PATH, wherever they set it). The program and its arguments travel as arguments, never as text
 * that shell reads again.
 */
const toolLine = (dir, bin, args = []) => {
  const words = [bin, ...args].map(quote).join(' ');
  return `${cdTo(dir)} && { ${bySh(`exec "$s" -lic 'exec $argv' ${words}`, (sh) => `exec ${sh} 'exec "$@"' orkosi ${words}`)}; }`;
};

/**
 * A command the person kept for the folder, read by their own shell there as they would type it; their shell
 * stays open after it, in the folder.
 */
const commandLine = (dir, line) =>
  `${cdTo(dir)} && { s="\${SHELL:-/bin/sh}"; case "\${s##*/}" in fish|${POSIX}) "$s" -lic ${quote(line)};; *) "$s" -c ${quote(line)};; esac; exec "$s" -l; }`;

/** Where the folder is and which branch it has, on two lines (the second empty when it is no repository). */
const checkLine = (dir) => `${cdTo(dir)} && pwd && { git symbolic-ref --short -q HEAD 2>/dev/null || true; }`;

/** Which of some programs the person's shell there finds: one line for each, marked so nothing else is taken for it. */
const toolsLine = (bins) => {
  const words = bins.map(quote).join(' ');
  return bySh(
    `exec "$s" -lic 'for t in $argv; command -v $t >/dev/null 2>&1; and echo "${FOUND}$t"; end; true' ${words}`,
    (sh) => `exec ${sh} 'for t in "$@"; do command -v "$t" >/dev/null 2>&1 && echo "${FOUND}$t"; done; true' orkosi ${words}`,
  );
};

/** A file of the folder as git names it: inside the folder, and nothing a shell or a terminal could read as more. */
function cleanFile(file) {
  const text = String(file ?? '');
  if (!text || text.length > 400 || /[\p{Cc}\p{Cf}\u2028\u2029]/u.test(text)) return null;
  if (text.startsWith('/') || text.split('/').includes('..')) return null;
  return text;
}

/** A name as git writes it in its short list: in quotes, with its own escapes, when it holds a space or more. */
function unquoted(name) {
  if (!/^".*"$/.test(name)) return name;
  const bytes = [];
  const inner = Buffer.from(name.slice(1, -1), 'utf8');
  const plain = { n: 10, t: 9, r: 13, a: 7, b: 8, f: 12, v: 11, '"': 34, '\\': 92 };
  for (let i = 0; i < inner.length; i += 1) {
    if (inner[i] !== 92 || i + 1 >= inner.length) {
      bytes.push(inner[i]);
      continue;
    }
    const next = String.fromCharCode(inner[i + 1]);
    const octal = /^[0-3][0-7]{2}/.exec(inner.subarray(i + 1, i + 4).toString('latin1'));
    if (octal) {
      bytes.push(parseInt(octal[0], 8));
      i += 3;
    } else {
      bytes.push(plain[next] ?? inner[i + 1]);
      i += 1;
    }
  }
  return Buffer.from(bytes).toString('utf8');
}

/** What changed in the folder, in git's own short words; no more than a list a person can read. */
const changesLine = (dir) =>
  `${cdTo(dir)} && echo ${CHANGES} && { git -c core.quotepath=off status --porcelain=v1 --branch --untracked-files=all 2>/dev/null | head -n ${MOST_FILES + 2}; }`;

/** The change of one file since the last commit (a new file: all of it), cut at a size a window can show. */
const diffLine = (dir, file, fresh) =>
  `${cdTo(dir)} && echo ${DIFF} && { ${
    fresh
      ? `git -c core.quotepath=off diff --no-color --no-index -- /dev/null ${quote(file)} 2>/dev/null`
      : `{ git -c core.quotepath=off diff --no-color HEAD -- ${quote(file)} 2>/dev/null || git -c core.quotepath=off diff --no-color --cached -- ${quote(file)} 2>/dev/null; }`
  } | head -c ${MOST_DIFF}; }`;

/** The files of the folder there: what git knows and what is new, never what the project ignores; without git, all. */
const filesLine = (dir) =>
  `${cdTo(dir)} && echo ${FILES} && { if git rev-parse --is-inside-work-tree >/dev/null 2>&1; ` +
  `then git -c core.quotepath=off ls-files --cached --others --exclude-standard 2>/dev/null; ` +
  `else find . -type f -not -path './.git/*' 2>/dev/null | sed 's#^\\./##'; fi | head -n ${MOST_LISTED + 1}; }`;

/**
 * The lines of the files there that hold a piece of text (letters of either case): what git knows and what is new,
 * never what the project ignores or a file that is not text; without git, every file but git's own.
 */
const searchLine = (dir, words) =>
  `${cdTo(dir)} && echo ${SEARCH} && { if git rev-parse --is-inside-work-tree >/dev/null 2>&1; ` +
  `then git -c core.quotepath=off grep -n -I -i --untracked --fixed-strings --max-count=5 -e ${quote(words)} -- . 2>/dev/null; ` +
  `else grep -rnIiF --exclude-dir=.git -m 5 -e ${quote(words)} . 2>/dev/null | sed 's#^\\./##'; fi | cut -c1-600 | head -n ${MOST_FOUND + 1}; }`;

/** What a search there found: only lines of files that can be asked for again. @returns {{ path: string, line: number, text: string }[] | null} */
function foundOf(out) {
  const text = String(out || '');
  const n = text.lastIndexOf(SEARCH);
  if (n === -1) return null;
  const found = [];
  for (const row of text.slice(n + SEARCH.length).split('\n')) {
    // (the first ":number:" ends the name: a name with one of its own is rare, and then simply not offered)
    const m = /^(.+?):(\d+):(.*)$/.exec(row.replace(/\r$/, ''));
    if (!m || cleanFile(m[1]) !== m[1] || found.length >= MOST_FOUND) continue;
    found.push({ path: m[1], line: Number(m[2]), text: m[3].trim().slice(0, 200) });
  }
  return found;
}

/**
 * Takes the uncommitted change of one file there back, as on this computer (files.js): a file of the last commit
 * returns to it, a new file is removed. Commits are never touched, and nothing outside the folder is.
 */
const takeBackLine = (dir, file) => {
  const f = quote(`./${file}`); // (never read as an option, whatever its first letter)
  return (
    `${cdTo(dir)} || exit 0; echo ${TAKEN}; ${insideLine(f)} ` +
    `if [ -z "$inside" ]; then echo outside; ` +
    `elif ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then echo nohistory; ` +
    `elif [ -z "$(git status --porcelain=v1 -- ${f} 2>/dev/null | head -n 1)" ]; then echo same; ` +
    `elif git cat-file -e HEAD:${f} 2>/dev/null; then ` +
    `{ git restore --source=HEAD --staged --worktree -- ${f} 2>/dev/null || { git reset -q HEAD -- ${f} 2>/dev/null; git checkout -q HEAD -- ${f}; }; } && echo back; ` +
    `else git rm -q --cached --force --ignore-unmatch -- ${f} >/dev/null 2>&1; rm -f -- ${f} && echo removed; fi; true`
  );
};

/** The names a list of files there holds: only ones that can be asked for again. */
function filesOf(out) {
  const text = String(out || '');
  const n = text.lastIndexOf(FILES);
  if (n === -1) return null;
  const names = text
    .slice(n + FILES.length)
    .split('\n')
    .map((l) => l.replace(/\r$/, ''))
    .filter((l) => l && cleanFile(l) === l);
  return { files: [...new Set(names)].slice(0, MOST_LISTED).sort(), more: names.length > MOST_LISTED };
}

/**
 * Whether the folder a file is in is really inside the folder the person opened (a link that leads out of it is
 * not followed): sets $inside for the words after it.
 */
const insideLine = (f) =>
  `inside=; top=$(pwd -P); at=$(cd "$(dirname ${f})" 2>/dev/null && pwd -P); if [ -n "$top" ] && [ -n "$at" ]; then case "$at/" in */.git/*) ;; "$top"/*) inside=1;; esac; fi;`;

/**
 * One file there, as it is now and as its last commit has it. Its bytes travel as base64, so that what a login
 * prints and what a terminal would do to a line never touch them.
 */
const readLine = (dir, file) => {
  const f = quote(`./${file}`); // (never read as an option, whatever its first letter)
  const part = (what) => `echo ${PART}${what}`;
  return (
    `${cdTo(dir)} || exit 0; echo ${FILE}; ${insideLine(f)} ` +
    `if [ ! -e ${f} ] && [ ! -L ${f} ]; then echo missing; elif [ -z "$inside" ] || [ -L ${f} ] || [ ! -f ${f} ]; then echo other; else echo file; wc -c < ${f}; ` +
    `${part('now')}; head -c ${MOST_FILE + 1} ${f} | base64; fi; ` +
    `if [ -n "$inside" ] && git cat-file -e HEAD:${f} 2>/dev/null; then ${part('base')}; git show HEAD:${f} 2>/dev/null | head -c ${MOST_FILE + 1} | base64; fi; ${part('end')}; true`
  );
};

/** What the other computer said of one file (size: null when it did not say one). @returns {{ kind: string, size: number|null, now: Buffer|null, base: Buffer|null } | null} */
function fileOf(out) {
  const text = String(out || '');
  const n = text.lastIndexOf(FILE);
  const end = text.lastIndexOf(`${PART}end`);
  if (n === -1 || end < n) return null;
  const body = text.slice(n + FILE.length, end);
  const parts = body.split(PART);
  const head = parts[0]
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const kind = head[0] || '';
  if (!['missing', 'other', 'file'].includes(kind)) return null;
  const bytes = (name) => {
    const found = parts.find((p) => p.startsWith(`${name}\n`) || p.startsWith(`${name}\r\n`) || p === name);
    if (found === undefined) return null;
    return Buffer.from(found.slice(name.length).replace(/[^A-Za-z0-9+/=]/g, ''), 'base64');
  };
  const size = /^\d+$/.test(head[1] || '') ? Number(head[1]) : null;
  return { kind, size, now: kind === 'file' ? bytes('now') : null, base: bytes('base') };
}

/**
 * What is typed in here becomes the file there, in place (it keeps its permissions); only a file that is there.
 * Stage the original bytes followed by the replacement on stdin. Check the whole transfer, then
 * compare against the original on the remote host immediately before writing the replacement.
 * No file content goes on the command line. A missing original (-1) never authorizes a save.
 */
const writeLine = (dir, file, bytes, original) => {
  const f = quote(`./${file}`);
  const prefix = original > 0 ? `head -c ${original} "$t/input"` : ':'; // BSD head rejects a zero byte count
  return (
    // (a folder that is no longer there: nothing after it may run, or a file of that name in the home folder would be written)
    `${cdTo(dir)} || { echo ${SAVED}gone; cat > /dev/null; exit 0; }; ` +
    `t=$(mktemp -d) || exit 1; trap 'rm -f "$t/input" "$t/old" "$t/new"; rmdir "$t"' EXIT; trap 'exit 1' HUP INT TERM PIPE; ` +
    `cat > "$t/input" || exit 1; ${insideLine(f)} ` +
    `if [ -z "$inside" ] || [ -L ${f} ] || [ ! -f ${f} ]; then echo ${SAVED}gone; ` +
    `elif [ "$(wc -c < "$t/input" | tr -d '[:space:]')" != "${bytes}" ]; then echo ${SAVED}cut; ` +
    `elif [ ${original} -lt 0 ]; then echo ${SAVED}conflict; ` +
    `else ${prefix} > "$t/old" && tail -c +${original + 1} "$t/input" > "$t/new" || exit 1; ` +
    `if cmp -s "$t/old" ${f}; then cat "$t/new" > ${f} && echo ${SAVED}yes; else echo ${SAVED}conflict; fi; fi`
  );
};

/**
 * The programs of the person that listen on a port there, and the folder each runs in: Linux says it with `ss` and
 * /proc, macOS with `lsof` (the same two the Ports list of this computer reads: ports.js). Read only.
 */
const portsLine = (dir) =>
  // (ss and lsof are often in a folder a command over ssh does not look in: asked for by name, then where they usually are)
  `${cdTo(dir)} && echo ${PORTS} && pwd -P && s=$(command -v ss 2>/dev/null || ls /usr/sbin/ss /sbin/ss 2>/dev/null | head -n 1); ` +
  `l=$(command -v lsof 2>/dev/null || ls /usr/sbin/lsof /usr/bin/lsof 2>/dev/null | head -n 1); ` +
  `if [ -n "$s" ]; then echo ss; "$s" -H -ltnp 2>/dev/null; echo ${FOLDERS}; ` +
  // (one line with the folder a program runs in, one with the program's own file: ports.js nameOf says why)
  `for p in $("$s" -H -ltnp 2>/dev/null | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u); do echo "$p $(readlink /proc/$p/cwd 2>/dev/null)"; ` +
  `echo "file $p $(readlink /proc/$p/exe 2>/dev/null)"; done; ` +
  `elif [ -n "$l" ]; then echo lsof; "$l" -b -w -nP -iTCP -sTCP:LISTEN -F pcn 2>/dev/null; echo ${FOLDERS}; ` +
  `pids=$("$l" -b -w -nP -iTCP -sTCP:LISTEN -F p 2>/dev/null | sed -n 's/^p//p' | sort -u | paste -sd, -); ` +
  `if [ -n "$pids" ]; then "$l" -b -w -a -p "$pids" -d cwd -Fn 2>/dev/null; fi; ` +
  `else echo none; echo ${FOLDERS}; fi; true`;

/**
 * What the other computer said of its listeners, read into the ports of the programs that run in the folder (or in
 * a folder inside it). @param {string} out
 * @returns {{ port: number, command: string }[] | null} null: it did not answer in the words that were asked for
 */
function portsOf(out) {
  const text = String(out || '');
  const n = text.lastIndexOf(PORTS);
  const m = text.indexOf(FOLDERS, n);
  if (n === -1 || m === -1) return null;
  const [top, how, ...said] = text
    .slice(n + PORTS.length, m)
    .replace(/^\r?\n/, '')
    .split('\n');
  const folder = String(top || '').trim();
  if (!folder.startsWith('/')) return null;
  const rest = text.slice(m + FOLDERS.length);
  let listeners;
  let folders;
  const files = new Map();
  if (how.trim() === 'ss') {
    listeners = listenersOfSs(said.join('\n'));
    folders = new Map();
    for (const line of rest.split('\n')) {
      const found = /^(\d+) (\/.*)$/.exec(line.trim());
      if (found) folders.set(Number(found[1]), found[2]);
      const file = /^file (\d+) (\/.*)$/.exec(line.trim());
      if (file) files.set(Number(file[1]), file[2]);
    }
  } else {
    listeners = listenersOfLsof(said.join('\n'));
    folders = foldersOfLsof(rest);
  }
  const inside = (at) => at === folder || at.startsWith(folder === '/' ? '/' : `${folder}/`);
  const seen = new Set();
  const ports = [];
  for (const l of listeners) {
    const at = folders.get(l.pid);
    if (!at || !inside(at) || seen.has(l.port)) continue;
    seen.add(l.port);
    ports.push({ port: l.port, command: nameOf(String(l.command || ''), files.get(l.pid)).slice(0, 60) });
  }
  return ports.sort((a, b) => a.port - b.port).slice(0, 40);
}

/**
 * Git's short status read into a list. @param {string} out
 * @returns {{ repo: boolean, branch: string|null, ahead: number, behind: number, more: boolean,
 *   files: { path: string, status: string, fresh: boolean, shown: boolean }[] } | null}
 *   `shown`: its change can be asked for (a name with a line break or another control character in it cannot)
 */
function changesOf(out) {
  const text = String(out || '');
  const at = text.lastIndexOf(CHANGES);
  if (at === -1) return null;
  const lines = text
    .slice(at + CHANGES.length)
    .split('\n')
    .map((l) => l.replace(/\r$/, ''))
    .filter((l) => l.trim());
  const read = { repo: false, branch: null, ahead: 0, behind: 0, more: false, files: [] };
  for (const line of lines) {
    if (line.startsWith('## ')) {
      read.repo = true;
      const head = line.slice(3);
      const name = head
        .replace(/^(No commits yet on |Initial commit on )/, '')
        .split('...')[0]
        .split(' ')[0];
      read.branch = name && name !== 'HEAD' && /^[A-Za-z0-9][A-Za-z0-9._/-]{0,120}$/.test(name) ? name : null;
      read.ahead = Number(/ahead (\d+)/.exec(head)?.[1] || 0);
      read.behind = Number(/behind (\d+)/.exec(head)?.[1] || 0);
      continue;
    }
    if (line.length < 4 || line[2] !== ' ') continue;
    const code = line.slice(0, 2);
    let file = line.slice(3);
    if (/[RC]/.test(code) && file.includes(' -> ')) file = file.split(' -> ').pop();
    file = unquoted(file);
    if (read.files.length >= MOST_FILES) {
      read.more = true;
      break;
    }
    const fresh = code === '??';
    read.files.push({
      path: file.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, '').slice(0, 400),
      status: fresh ? '?' : code.trim()[0] || 'M',
      fresh,
      shown: Boolean(cleanFile(file)),
    });
  }
  return read;
}

/** The hosts a person's ssh config names (patterns left out), in its order. @param {string} text */
function hostsOf(text) {
  const out = [];
  for (const line of String(text || '').split('\n')) {
    const m = /^\s*Host\s+(.+?)\s*$/i.exec(line);
    if (!m) continue;
    for (const name of m[1].split(/\s+/)) {
      if (/[*?!]/.test(name) || !HOST.test(name) || out.includes(name)) continue;
      out.push(name);
    }
  }
  return out.slice(0, 50);
}

/**
 * @param {{ find: () => Promise<string|null>, env: () => Promise<NodeJS.ProcessEnv>, run?: typeof execFile,
 *   config?: () => string }} deps  `find`: where `ssh` is on this computer; `config`: the person's ssh config file
 */
function createRemote({ find, env, run = execFile, config = () => path.join(os.homedir(), '.ssh', 'config') }) {
  const saving = new Set();
  const must = (host, dir) => {
    const name = String(host ?? '').trim();
    if (!HOST.test(name)) throw new Error('Name the other computer as ssh knows it: a host of your ssh config, or user@machine.');
    const folder = cleanDir(dir);
    if (!folder) throw new Error('Name the folder from the top of that computer (/srv/site) or from your home there (~/site).');
    return { host: name, dir: folder };
  };

  /** Asks the other computer something that must not stop to ask for a password. */
  async function ask(host, line, timeout = 25000, { input = null, most = 1 << 20, encoding = 'utf8' } = {}) {
    const ssh = await find();
    if (!ssh) throw new Error('ssh is not installed on this computer.');
    const childEnv = await env();
    return new Promise((resolve, reject) => {
      const child = run(
        ssh,
        ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', host, forSh(line)],
        { env: childEnv, timeout, encoding, maxBuffer: most },
        (err, stdout, stderr) => {
          // (asked for bytes, a conversation file is handed over as it is: a character cut by the piece's end
          // is finished by the next piece, which the reader of the mirror knows to do)
          if (!err) return resolve(encoding === 'buffer' ? stdout : String(stdout));
          const said = String(stderr || '')
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)
            .pop();
          // 255 is ssh's own failure (no connection, no sign-in); anything else is what the command there answered
          const own = err.code === 255 || err.killed || typeof err.code !== 'number';
          return reject(Object.assign(new Error(said ? said.slice(0, 200) : 'ssh gave no reason.'), { ssh: own }));
        },
      );
      // what is handed over is read there by the command (a file's new text); otherwise nothing is typed in
      if (input !== null && child?.stdin) {
        child.stdin.on('error', () => {}); // a command that ended before it read: its own answer says why
        child.stdin.end(input);
      }
    });
  }

  /** Why the other computer did not answer, in words a person can act on. */
  const why = (at, err, what) =>
    err.ssh
      ? new Error(
          `ssh could not reach ${at.host} without asking for something (${err.message}). Sign in to it once in a terminal, or add your key to the ssh agent, then try again.`,
          { cause: err },
        )
      : new Error(`${what} (${err.message}).`, { cause: err });

  return {
    /** The hosts the person's own ssh config names. */
    hosts() {
      try {
        return hostsOf(fs.readFileSync(config(), 'utf8'));
      } catch {
        return [];
      }
    },
    /**
     * Whether the folder is there. @returns {Promise<{ host: string, dir: string, branch: string|null }>}
     * `dir`: the folder as that computer names it from its top
     */
    async check(host, dir) {
      const at = must(host, dir);
      let out;
      try {
        out = await ask(at.host, checkLine(at.dir));
      } catch (err) {
        throw why(at, err, `That folder is not on ${at.host}`);
      }
      const lines = out
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      // what a login prints first is not the answer: the folder is the last line that is a path, the branch after it
      const n = lines.findLastIndex((l) => l.startsWith('/'));
      if (n === -1) throw new Error(`${at.host} did not say where that folder is.`);
      const branch = lines[n + 1] && /^[A-Za-z0-9][A-Za-z0-9._/-]{0,120}$/.test(lines[n + 1]) ? lines[n + 1] : null;
      return { host: at.host, dir: cleanDir(lines[n]) || at.dir, branch };
    },
    /**
     * How busy that computer is (machine.js): one read, nothing written there.
     * @returns {Promise<{ system: string|null, cores: number|null, load: number|null, cpu: number|null, memory: object|null }>}
     */
    async machine(host) {
      const at = must(host, '~');
      try {
        return remoteOf(await ask(at.host, REMOTE_LINE, 12000));
      } catch (err) {
        throw why(at, err, `${at.host} did not say how busy it is`);
      }
    },
    /** Which of the named programs the person's shell on that computer finds. @returns {Promise<string[]>} */
    async tools(host, bins) {
      const at = must(host, '~');
      const wanted = bins.filter((b) => BIN.test(b));
      if (!wanted.length) return [];
      const out = await ask(at.host, toolsLine(wanted)).catch(() => '');
      const found = out
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.startsWith(FOUND))
        .map((l) => l.slice(FOUND.length));
      return wanted.filter((b) => found.includes(b));
    },
    /** What changed in the folder there, as git says it. Read only: nothing is written on that computer. */
    async changes(host, dir) {
      const at = must(host, dir);
      let out;
      try {
        out = await ask(at.host, changesLine(at.dir));
      } catch (err) {
        throw why(at, err, `That folder is not on ${at.host}`);
      }
      const read = changesOf(out);
      if (!read) throw new Error(`${at.host} did not say what changed in that folder.`);
      return read;
    },
    /**
     * The change of one file there since its last commit. @param {boolean} fresh  git does not know the file yet
     * @returns {Promise<{ text: string, cut: boolean }>}
     */
    async diff(host, dir, file, fresh = false) {
      const at = must(host, dir);
      const name = cleanFile(file);
      if (!name) throw new Error('That is not a file of the folder.');
      let out;
      try {
        out = await ask(at.host, diffLine(at.dir, name, Boolean(fresh)));
      } catch (err) {
        throw why(at, err, `${at.host} did not show that file`);
      }
      const n = out.lastIndexOf(DIFF);
      if (n === -1) throw new Error(`${at.host} did not show that file.`);
      const text = out.slice(n + DIFF.length).replace(/^\r?\n/, '');
      return { text, cut: Buffer.byteLength(text) >= MOST_DIFF };
    },
    /** The files of the folder there. @returns {Promise<{ files: string[], more: boolean }>} */
    async files(host, dir) {
      const at = must(host, dir);
      let out;
      try {
        out = await ask(at.host, filesLine(at.dir), 25000, { most: 4 << 20 });
      } catch (err) {
        throw why(at, err, `That folder is not on ${at.host}`);
      }
      const read = filesOf(out);
      if (!read) throw new Error(`${at.host} did not list the files of that folder.`);
      return read;
    },
    /**
     * One file there, in the shape the editor reads a file of this computer in (files.js).
     * @returns {Promise<{ path: string, text: string|null, base: string|null, missing: boolean, binary: boolean, tooLarge: boolean, uncommitted: boolean }>}
     */
    async read(host, dir, file) {
      const at = must(host, dir);
      const name = cleanFile(file);
      if (!name || name.split('/').includes('.git')) throw new Error('That is not a file of the folder.');
      let out;
      try {
        out = await ask(at.host, readLine(at.dir, name), 30000, { most: 4 << 20 });
      } catch (err) {
        throw why(at, err, `${at.host} did not show that file`);
      }
      const said = fileOf(out);
      if (!said) throw new Error(`${at.host} did not show that file.`);
      if (said.kind === 'other') throw new Error('That is not a file.');
      const answer = {
        path: name,
        text: null,
        base: null,
        missing: said.kind === 'missing',
        binary: false,
        tooLarge: false,
        uncommitted: false,
      };
      // (bytes that did not arrive are never shown as a file with nothing in it: a save would write that back)
      if (said.kind === 'file' && (said.size === null || !said.now || said.now.length < Math.min(said.size, MOST_FILE + 1))) {
        throw new Error(`${at.host} did not show that file.`);
      }
      const textOf = (bytes) => (bytes.subarray(0, 8000).includes(0) ? null : bytes.toString('utf8'));
      if (said.kind === 'file') {
        if (said.size > MOST_FILE || said.now.length > MOST_FILE) answer.tooLarge = true;
        else if (textOf(said.now) === null) answer.binary = true;
        else answer.text = said.now.toString('utf8');
      }
      if (said.base && !answer.binary && !answer.tooLarge) {
        // (a committed copy too large to bring here: the file is not a new one, the change is just not drawn)
        if (said.base.length > MOST_FILE) answer.baseCut = true;
        else answer.base = textOf(said.base);
      }
      // a file that differs from its last commit, or is in none: its change can be taken back (discard, below)
      if (said.kind === 'file' && !answer.binary && !answer.tooLarge && !answer.baseCut) {
        answer.uncommitted = said.base ? answer.base !== answer.text : true;
      }
      return answer;
    },
    /**
     * The lines of the files there that hold a piece of text, at most 200 of them. Read only.
     * @returns {Promise<{ path: string, line: number, text: string }[]>}
     */
    async search(host, dir, words) {
      const at = must(host, dir);
      const wanted = [...String(words || '')]
        .filter((c) => c.charCodeAt(0) >= 32)
        .join('')
        .trim();
      if (wanted.length < 2 || wanted.length > 200) return [];
      let out;
      try {
        out = await ask(at.host, searchLine(at.dir, wanted), 30000, { most: 2 << 20 });
      } catch (err) {
        throw why(at, err, `${at.host} did not search that folder`);
      }
      const found = foundOf(out);
      if (!found) throw new Error(`${at.host} did not search that folder.`);
      return found;
    },
    /**
     * Takes the uncommitted change of one file there back. @returns {Promise<{ path: string, discarded: boolean }>}
     */
    async discard(host, dir, file) {
      const at = must(host, dir);
      const name = cleanFile(file);
      if (!name || name.split('/').includes('.git')) throw new Error('That is not a file of the folder.');
      let out;
      try {
        out = await ask(at.host, takeBackLine(at.dir, name), 30000);
      } catch (err) {
        throw why(at, err, `${at.host} did not take that change back`);
      }
      const n = out.lastIndexOf(TAKEN);
      const said =
        n === -1
          ? ''
          : out
              .slice(n + TAKEN.length)
              .trim()
              .split(/\s+/)
              .pop();
      if (said === 'outside') throw new Error('That is not a file of the folder.');
      if (said === 'nohistory') throw new Error('That folder has no history to return to.');
      if (said === 'same') return { path: name, discarded: false };
      if (said !== 'back' && said !== 'removed') throw new Error(`${at.host} did not take that change back.`);
      return { path: name, discarded: true };
    },
    /** Saves the text of a file there, in place. Only a file that is there already. */
    async write(host, dir, file, text, expected) {
      const at = must(host, dir);
      const name = cleanFile(file);
      if (!name || name.split('/').includes('.git')) throw new Error('That is not a file of the folder.');
      if (typeof text !== 'string' || Buffer.byteLength(text) > MOST_FILE) throw new Error('This file is too large to save from here.');
      const original = typeof expected === 'string' && Buffer.byteLength(expected) <= MOST_FILE ? Buffer.byteLength(expected) : -1;
      const input = original < 0 ? text : expected + text;
      const key = JSON.stringify([at.host, at.dir, name]);
      if (saving.has(key)) throw new Error('This file is already being saved. Try again when the save finishes.');
      saving.add(key);
      let out;
      try {
        out = await ask(at.host, writeLine(at.dir, name, Buffer.byteLength(input), original), 30000, { input });
      } catch (err) {
        throw why(at, err, `${at.host} did not save that file`);
      } finally {
        saving.delete(key);
      }
      if (out.includes(`${SAVED}conflict`))
        throw Object.assign(new Error('The file changed on disk. Your edits are still open.'), { code: 'FILE_CONFLICT' });
      if (out.includes(`${SAVED}gone`)) throw new Error('This file is no longer there.');
      if (out.includes(`${SAVED}cut`)) throw new Error(`Not all of the file reached ${at.host}, so it is there as it was. Save again.`);
      if (!out.includes(`${SAVED}yes`)) throw new Error(`${at.host} did not save that file.`);
      return { path: name, saved: true }; // (what was saved is a change in no commit: the editor offers to take it back)
    },
    /**
     * The ports the programs of that folder listen on, there. Read only. @returns {Promise<{ port: number, command: string }[]>}
     */
    async ports(host, dir) {
      const at = must(host, dir);
      let out;
      try {
        out = await ask(at.host, portsLine(at.dir), 20000);
      } catch (err) {
        throw why(at, err, `${at.host} did not say which programs listen there`);
      }
      const read = portsOf(out);
      if (!read) throw new Error(`${at.host} did not say which programs listen there.`);
      return read;
    },
    /**
     * A piece of the conversation file a coding tool writes in that folder there, read only (remote-chat.js
     * says which file and how): the file, its size, and its bytes from `offset` on.
     * @param {string} host @param {string} dir @param {string} agent
     * @param {{ since: number, file?: string|null, offset?: number }} at
     * @returns {Promise<{ file: string|null, size: number, bytes: Buffer }>}
     */
    async chatPiece(host, dir, agent, { since, file = null, offset = 0 }) {
      const at = must(host, dir);
      const line = remoteChatLine({ dir: at.dir, agent: String(agent), since: Number(since) || 0, file, offset });
      try {
        return remoteChatOf(await ask(at.host, line, 20000, { most: 4 << 20, encoding: 'buffer' }));
      } catch (err) {
        throw why(at, err, `${at.host} did not hand over the conversation`);
      }
    },
    /** What a terminal runs for the person's shell in that folder. */
    async shell(host, dir) {
      const at = must(host, dir);
      const ssh = await find();
      if (!ssh) throw new Error('ssh is not installed on this computer.');
      return { file: ssh, args: ['-t', at.host, forSh(shellLine(at.dir))] };
    },
    /** What a terminal runs for a coding tool in that folder. */
    async tool(host, dir, bin, args = []) {
      const at = must(host, dir);
      if (!BIN.test(String(bin))) throw new Error('That is not the name of a program.');
      const ssh = await find();
      if (!ssh) throw new Error('ssh is not installed on this computer.');
      return { file: ssh, args: ['-t', at.host, forSh(toolLine(at.dir, bin, args.map(String)))] };
    },
    /**
     * What a terminal runs to bring a port of that computer here: ssh carries it, and nothing runs there. The
     * port is reached on this computer only (127.0.0.1), for as long as the terminal stays open.
     */
    async forward(host, port, local) {
      const name = String(host ?? '').trim();
      if (!HOST.test(name)) throw new Error('Name the other computer as ssh knows it: a host of your ssh config, or user@machine.');
      const ok = (n) => Number.isInteger(n) && n >= 1 && n <= 65535;
      if (!ok(port)) throw new Error('A port is a number from 1 to 65535.');
      if (!ok(local)) throw new Error('No free port was found on this computer.');
      const ssh = await find();
      if (!ssh) throw new Error('ssh is not installed on this computer.');
      return { file: ssh, args: ['-N', '-o', 'ExitOnForwardFailure=yes', '-L', `127.0.0.1:${local}:127.0.0.1:${port}`, name] };
    },
    /** What a terminal runs for a command the person kept: their shell there reads it, then stays open. */
    async command(host, dir, line) {
      const at = must(host, dir);
      const text = String(line ?? '').trim();
      if (!text || text.length > 500 || /[\p{Cc}\p{Cf}\u2028\u2029]/u.test(text)) throw new Error('That is not a command of one line.');
      const ssh = await find();
      if (!ssh) throw new Error('ssh is not installed on this computer.');
      return { file: ssh, args: ['-t', at.host, forSh(commandLine(at.dir, text))] };
    },
  };
}

module.exports = {
  createRemote,
  portsLine,
  portsOf,
  filesOf,
  fileOf,
  hostsOf,
  cleanDir,
  cleanFile,
  cdTo,
  shellLine,
  toolLine,
  commandLine,
  forSh,
  quoteAny,
  checkLine,
  toolsLine,
  changesLine,
  diffLine,
  changesOf,
  searchLine,
  foundOf,
  takeBackLine,
  quote,
  HOST,
};
