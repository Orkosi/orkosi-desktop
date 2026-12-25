'use strict';

/**
 * customize-files.js — the files of a coding tool's setup the person may open in the app's own editor, and the
 * few the app may make for them: the instruction files (CLAUDE.md, AGENTS.md, a rule), a command, a skill's
 * SKILL.md and Claude Code's settings files. Nothing else is ever read or written from here: a path is answered
 * only when it is one of these, by name and by place, inside the folder in front or inside the tool's own folder.
 * A sign-in or credentials file is never on the list, and a link in place of a file is refused.
 */

const fs = require('node:fs');
const path = require('node:path');

const MOST_TEXT = 1024 * 1024; // a file larger than this is not opened here
const PLAIN = /^[\w .@-]{1,80}$/; // a name a person gave, one level
const COMMAND_NAME = /^[a-z0-9][a-z0-9-]{0,40}$/;

/** The folders a tool's setup lives in. @typedef {{ cwd: string, claude: string, codex: string }} Roots */

/** `file` as it lies under `folder` (its parts), or null when it is not under it or climbs out. */
function under(folder, file) {
  const rel = path.relative(path.resolve(folder), path.resolve(file));
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  const parts = rel.split(path.sep);
  return parts.every((p) => PLAIN.test(p) && p !== '.' && p !== '..') ? parts : null;
}

/**
 * What kind of file of a tool's setup `file` is, or null when it is none the app may touch.
 * @param {string} file an absolute path @param {Roots} roots
 * @returns {'rules'|'command'|'skill'|'settings'|null}
 */
function kindOf(file, roots) {
  if (typeof file !== 'string' || !path.isAbsolute(file)) return null;
  const { cwd, claude, codex } = roots;
  const same = (a, b) => path.resolve(a) === path.resolve(b);
  const mainRules = [
    path.join(cwd, 'CLAUDE.md'),
    path.join(cwd, 'CLAUDE.local.md'),
    path.join(cwd, '.claude', 'CLAUDE.md'),
    path.join(cwd, 'AGENTS.md'),
    path.join(cwd, 'GEMINI.md'),
    path.join(claude, 'CLAUDE.md'),
    path.join(codex, 'AGENTS.md'),
  ];
  if (mainRules.some((f) => same(f, file))) return 'rules';
  const md = (parts, ext = '.md') => parts.length === 1 && parts[0].endsWith(ext) && parts[0].length > ext.length;
  if (md(under(path.join(cwd, '.claude', 'rules'), file) || []) || md(under(path.join(claude, 'rules'), file) || [])) return 'rules';
  if (md(under(path.join(cwd, '.cursor', 'rules'), file) || [], '.mdc')) return 'rules';
  const command = (folder) => {
    const parts = under(folder, file);
    return parts && parts.length <= 3 && parts.at(-1).endsWith('.md') && parts.at(-1).length > 3;
  };
  if (command(path.join(cwd, '.claude', 'commands')) || command(path.join(claude, 'commands'))) return 'command';
  const skill = (folder) => {
    const parts = under(folder, file);
    return parts && parts.length === 2 && parts[1] === 'SKILL.md';
  };
  if (skill(path.join(cwd, '.claude', 'skills')) || skill(path.join(claude, 'skills')) || skill(path.join(codex, 'skills'))) return 'skill';
  const settings = [
    path.join(cwd, '.claude', 'settings.json'),
    path.join(cwd, '.claude', 'settings.local.json'),
    path.join(claude, 'settings.json'),
  ];
  if (settings.some((f) => same(f, file))) return 'settings';
  return null;
}

/** The text a new file of a tool's setup starts with. */
function templateOf(kind, { name = '', tool = 'the coding tool', folder = 'this project' } = {}) {
  if (kind === 'command')
    return [
      '---',
      'description: What this command does, in a few words',
      '---',
      '',
      `What ${tool} should do when you type /${name}. $ARGUMENTS holds what you wrote after the name.`,
      '',
    ].join('\n');
  const title = /^AGENTS/.test(name) ? 'Notes for the coding tool' : /^GEMINI/.test(name) ? 'Notes for Gemini' : 'Notes for Claude Code';
  return [
    `# ${title}`,
    '',
    `What ${tool} should know and keep to in ${folder}: how the code is laid out, what to run before a change is done,`,
    'what never to touch. Short lines; it reads this before every piece of work.',
    '',
  ].join('\n');
}

const plain = (err, words) => Object.assign(new Error(words), { cause: err });

/** @param {Roots} roots */
function createCustomizeFiles(roots) {
  const allowed = (file) => {
    const kind = kindOf(file, roots);
    if (!kind) throw new Error('That file is not one of the coding tool’s setup files this app opens.');
    return kind;
  };
  /** A file of the list that is really a file (no link, no folder). null when it is not there. */
  const stat = (file) => {
    const is = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!is) return null;
    if (is.isSymbolicLink()) throw new Error('That is a link, not the file itself: open it in your editor.');
    if (!is.isFile()) throw new Error('That is not a file.');
    return is;
  };
  return {
    kindOf: (file) => kindOf(file, roots),
    /** @returns {{ file: string, kind: string, missing: boolean, text: string|null, tooLarge: boolean }} */
    read(file) {
      const kind = allowed(file);
      const is = stat(file);
      if (!is) return { file, kind, missing: true, text: null, tooLarge: false };
      if (is.size > MOST_TEXT) return { file, kind, missing: false, text: null, tooLarge: true };
      const data = fs.readFileSync(file);
      if (data.subarray(0, 8000).includes(0)) throw new Error('That file is not text.');
      return { file, kind, missing: false, text: data.toString('utf8'), tooLarge: false };
    },
    /** Saves an edit of a file that is there. @returns {{ file: string, saved: true }} */
    write(file, text) {
      allowed(file);
      if (typeof text !== 'string' || Buffer.byteLength(text) > MOST_TEXT) throw new Error('This file is too large to save here.');
      if (!stat(file)) throw new Error('This file is no longer there.');
      fs.writeFileSync(file, text); // in place: the file keeps its permissions
      return { file, saved: true };
    },
    /** Makes a file that is not there yet, with its template. @returns {{ file: string, created: true }} */
    create(file, { tool, folder } = {}) {
      const kind = allowed(file);
      if (kind === 'settings' || kind === 'skill') throw new Error('That file is made by the tool itself.');
      if (stat(file)) throw new Error('That file is there already.');
      const name = path.basename(file, path.extname(file));
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, templateOf(kind, { name, tool, folder }), { flag: 'wx' });
      } catch (err) {
        throw plain(err, 'The file could not be made there: the folder cannot be written.');
      }
      return { file, created: true };
    },
    /**
     * A new command of Claude Code, from its template. @param {{ name: string, from: 'project'|'yours' }} input
     * @returns {{ file: string, created: true }}
     */
    newCommand({ name, from }, { tool } = {}) {
      const clean = String(name || '')
        .trim()
        .toLowerCase();
      if (!COMMAND_NAME.test(clean)) throw new Error('Name the command with small letters, digits and - (40 at most).');
      const folder =
        from === 'project' ? path.join(roots.cwd, '.claude', 'commands') : from === 'yours' ? path.join(roots.claude, 'commands') : null;
      if (!folder) throw new Error('A command is made for this project, or for you in every folder.');
      return this.create(path.join(folder, `${clean}.md`), { tool });
    },
  };
}

module.exports = { createCustomizeFiles, kindOf, templateOf, under, COMMAND_NAME, MOST_TEXT };
