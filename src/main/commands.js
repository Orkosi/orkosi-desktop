'use strict';

/**
 * commands.js — the command lines a person runs again and again in a project: kept by name, run in a terminal of
 * the folder with one press. The scripts the project itself names (`package.json`) are offered beside them, run
 * with the package manager the folder uses.
 *
 * A command is the person's own line, typed into a terminal exactly as they would; the app adds nothing to it.
 * The window never sends a line to run: it names a kept command or a script, and the line is looked up here.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { textOf } = require('./kit');

const MOST = 30; // of one project
const MOST_SCRIPTS = 40;
const MOST_PACKAGE = 2 * 1024 * 1024;
const SCRIPT = /^[A-Za-z0-9][A-Za-z0-9:_.-]{0,60}$/;

/** One line of plain text, or '' when it is not that. */
const oneLine = (text, most) => {
  const line = String(text ?? '').trim();
  return line && line.length <= most && !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(line) ? line : '';
};

/** The package manager a folder uses, by the lock file it has (npm when none says). */
function managerOf(dir, files = fs) {
  const has = (name) => files.existsSync(path.join(dir, name));
  if (has('pnpm-lock.yaml')) return 'pnpm';
  if (has('yarn.lock')) return 'yarn';
  if (has('bun.lock') || has('bun.lockb')) return 'bun';
  return 'npm';
}

/**
 * The scripts a folder's `package.json` names, each with the line that runs it.
 * @returns {{ name: string, line: string, does: string }[]} `does`: what the project wrote for it
 */
function scriptsOf(dir, files = fs) {
  let scripts;
  try {
    // (read as kit.js reads a project's files: a link to a device or a pipe named like it never stalls the app)
    const text =
      files === fs ? textOf(path.join(dir, 'package.json'), MOST_PACKAGE) : files.readFileSync(path.join(dir, 'package.json'), 'utf8');
    scripts = JSON.parse(text).scripts;
  } catch {
    return [];
  }
  if (!scripts || typeof scripts !== 'object' || Array.isArray(scripts)) return [];
  const manager = managerOf(dir, files);
  return Object.keys(scripts)
    .filter((name) => SCRIPT.test(name) && typeof scripts[name] === 'string')
    .slice(0, MOST_SCRIPTS)
    .map((name) => ({ name, line: `${manager} run ${name}`, does: scripts[name].replace(/\s+/g, ' ').trim().slice(0, 160) }));
}

/**
 * @param {{ store: { get(key: string): any, set(patch: object): any } }} deps
 * `project`: what the commands belong to — the repository a folder is of, so every branch folder has the same ones
 */
function createCommands({ store }) {
  const all = () => {
    const kept = store.get('commands');
    return kept && typeof kept === 'object' && !Array.isArray(kept) ? kept : {};
  };
  const of = (project) => (Array.isArray(all()[project]) ? all()[project] : []);
  const save = (project, list) => {
    const next = { ...all() };
    if (list.length) next[project] = list;
    else delete next[project];
    store.set({ commands: next });
  };

  return {
    /** @returns {{ id: string, name: string, line: string }[]} */
    list: (project) => of(project).map((c) => ({ id: c.id, name: c.name, line: c.line })),
    byId: (project, id) => of(project).find((c) => c.id === id) || null,
    /** Keeps one more; a second one of the same name replaces the first. */
    add(project, input) {
      const name = oneLine(input?.name, 40);
      const line = oneLine(input?.line, 500);
      if (!name) throw new Error('Give the command a short name, on one line.');
      if (!line) throw new Error('Write the command as one line of at most 500 characters.');
      const rest = of(project).filter((c) => c.name.toLowerCase() !== name.toLowerCase());
      if (rest.length >= MOST) throw new Error(`A project keeps at most ${MOST} commands. Remove one first.`);
      const made = { id: crypto.randomUUID(), name, line };
      save(project, [...rest, made]);
      return made;
    },
    remove(project, id) {
      const rest = of(project).filter((c) => c.id !== id);
      if (rest.length === of(project).length) return false;
      save(project, rest);
      return true;
    },
  };
}

module.exports = { createCommands, scriptsOf, managerOf };
