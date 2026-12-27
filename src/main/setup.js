'use strict';

/**
 * setup.js — what a project says a new folder of its work needs, read from the project itself:
 *
 *   orca.yaml           `scripts.setup`: the commands that make a fresh folder ready (install, link, generate)
 *                       `scripts.archive`: the commands that run before a folder is removed (stop a server, free a port)
 *                       `issueCommand`: what a coding tool is told when a branch is started from an issue
 *   .worktreeinclude    the files git does not track that a new folder still needs (`.env`, local settings)
 *
 * Both are the files Orca reads (https://github.com/stablyai/orca, MIT License, Copyright (c) 2026 Lovecast
 * Inc.), so a project set up for Orca works here unchanged. The scripts are the project's own programs: the app
 * never runs one by itself, the person is shown it and says so first.
 */

const fs = require('node:fs');
const path = require('node:path');
const YAML = require('yaml');
const { which } = require('./shell-env');

const MAX_FILE = 256 * 1024;

/** A small text file of a folder, or null (missing, too large, not a file). */
function readSmall(file) {
  try {
    const stat = fs.statSync(file);
    return stat.isFile() && stat.size <= MAX_FILE ? fs.readFileSync(file, 'utf8') : null;
  } catch {
    return null;
  }
}

const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);

/**
 * What the project file of a folder says, each part a text or null.
 * @param {string} dir
 * @returns {{ setup: string|null, archive: string|null, issueCommand: string|null }}
 */
function projectOf(dir) {
  const none = { setup: null, archive: null, issueCommand: null };
  const raw = readSmall(path.join(dir, 'orca.yaml'));
  if (!raw) return none;
  try {
    const file = YAML.parse(raw, { uniqueKeys: true });
    if (!file || typeof file !== 'object') return none;
    const scripts = file.scripts && typeof file.scripts === 'object' ? file.scripts : {};
    return { setup: text(scripts.setup), archive: text(scripts.archive), issueCommand: text(file.issueCommand) };
  } catch {
    return none;
  }
}

/**
 * The setup script of the project a folder belongs to, or null.
 * @param {string} dir @returns {string|null}
 */
const setupScriptOf = (dir) => projectOf(dir).setup;

/**
 * What the project wants a coding tool to be told about an issue (`issueCommand`), with the issue filled in:
 * `{{artifact_url}}` is its address, `{{issue}}` its number. Null when the project says nothing.
 * @param {string} dir @param {{ number: number, url?: string|null }} issue
 */
function issueCommandOf(dir, issue) {
  const template = projectOf(dir).issueCommand;
  if (!template || !issue) return null;
  return template
    .replace(/\{\{artifact_url\}\}/g, issue.url || `issue #${issue.number}`)
    .replace(/\{\{issue\}\}/g, String(issue.number))
    .slice(0, 4000);
}

/** The paths `.worktreeinclude` names: literal, relative, inside the folder. */
function includedPaths(dir) {
  const text = readSmall(path.join(dir, '.worktreeinclude'));
  if (!text) return [];
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && !/[*?[\]]/.test(line))
    .map((line) => path.normalize(line))
    .filter((rel) => !path.isAbsolute(rel) && rel !== '.' && !rel.split(path.sep).includes('..') && rel.split(path.sep)[0] !== '.git');
}

/**
 * Copies those files from the project's folder into a new folder of its work. What is already there is kept.
 * @returns {string[]} what was copied
 */
function copyIncluded(fromDir, toDir) {
  const copied = [];
  for (const rel of includedPaths(fromDir)) {
    const from = path.join(fromDir, rel);
    const to = path.join(toDir, rel);
    if (!fs.existsSync(from) || fs.existsSync(to)) continue;
    try {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      // a copy that shares its blocks with the original where the disk can (no extra room until one changes)
      fs.cpSync(from, to, { recursive: true, mode: fs.constants.COPYFILE_FICLONE, verbatimSymlinks: true });
      copied.push(rel);
    } catch {
      /* one unreadable file does not stop the folder from being made */
    }
  }
  return copied;
}

/**
 * The file that runs one of the project's scripts: its commands, stopping at the first that fails.
 * @param {{ script: string, dir: string, name?: string, done?: string }} a `dir`: where the file is written (the
 *   app's own data folder); `done`: the words printed when every command went through
 */
function writeSetupRunner({ script, dir, name = 'setup-run.sh', done = 'Setup finished.' }) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, `set -e\n${script}\necho\necho "${done}"\n`, { mode: 0o700 });
  return file;
}

/**
 * A project script always runs under Bash. On Windows choose the Bash shipped with the
 * selected Git installation, avoiding the unrelated Windows System32 WSL launcher.
 */
function setupInvocation(file, env, { platform = process.platform, find = which, exists = fs.existsSync } = {}) {
  if (platform !== 'win32') return { file: 'bash', args: [file], env };
  const git = find('git', env.PATH);
  const root = git && path.win32.resolve(path.win32.dirname(git), '..');
  const bash = root && path.win32.join(root, 'bin', 'bash.exe');
  if (!bash || !exists(bash)) throw new Error('Install Git for Windows with Git Bash to run this project’s script.');
  return {
    file: bash,
    args: [file.replaceAll('\\', '/')],
    env: { ...env, PATH: path.win32.join(root, 'usr', 'bin') + ';' + env.PATH },
  };
}

module.exports = { projectOf, setupScriptOf, issueCommandOf, includedPaths, copyIncluded, writeSetupRunner, setupInvocation };
