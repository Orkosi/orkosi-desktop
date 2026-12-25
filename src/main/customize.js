'use strict';

/**
 * customize.js — what shapes how the person's coding tool works, for the folder in front and for their account on
 * this computer: the instruction files it reads, the commands and skills they gave it, the hooks it runs, the
 * servers it is connected to and what it may do without asking. Each item says where it comes from (this folder,
 * or every folder of theirs) and which file holds it, so it can be opened in the app's own editor
 * (customize-files.js). This is the person's own setup; what Orkosi hands a tool for a task (the hooks that
 * report its state, the connection to Orkosi) is listed apart and marked as Orkosi's.
 *
 * Read only, from the tools' own files, by their known names; the tool itself is never run to list anything.
 * Settings are read through customize-settings.js, which hides anything that looks like a key. A sign-in or
 * credentials file is never opened. (After the idea of Orca's rules, commands and MCP pages: stablyai/orca, MIT.)
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { claudeHome, codexHome } = require('./sessions');
const { readKit, aboutSkill, textOf } = require('./kit');
const { hooksOf, permissionsOf, codexPermissionsOf } = require('./customize-settings');

const MOST = 100;
const MOST_SETTINGS = 4 * 1024 * 1024;
const HEAD = 16 * 1024;

/** The tools whose setup is read, and how each is told what to do. */
const TOOLS = Object.freeze({
  claude: { name: 'Claude Code', rules: 'claude', commands: true, settings: true },
  codex: { name: 'Codex', rules: 'agents', commands: false, settings: false },
  gemini: { name: 'Gemini CLI', rules: 'gemini', commands: false, settings: false },
  cursor: { name: 'Cursor Agent', rules: 'cursor', commands: false, settings: false },
  opencode: { name: 'opencode', rules: 'agents', commands: false, settings: false },
});

/** A file's lines and its first heading, from its start; null when it is not there. */
function aboutFile(file) {
  const text = textOf(file, HEAD, { cut: true });
  if (text === null) return null;
  let size = 0;
  try {
    size = fs.statSync(file).size;
  } catch {
    /* read a moment ago: a size of 0 is said */
  }
  const lines = size > HEAD ? null : text.split('\n').filter((l) => l.trim()).length;
  return { lines, size };
}

/** The `description:` at the top of a command's file, or its first line of text. */
function aboutCommand(text) {
  const top = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text || '');
  const said = top ? /^description:[ \t]*(.*)$/m.exec(top[1]) : null;
  const words = said
    ? said[1].replace(/^(['"])(.*)\1$/, '$2')
    : (text || '')
        .replace(/^---[\s\S]*?\n---/, '')
        .trim()
        .split('\n')[0] || '';
  return words.replace(/\s+/g, ' ').trim().slice(0, 160);
}

/** The .md files of a folder of commands, two levels deep (`dir/name.md` is the command dir:name). */
function commandsIn(dir, prefix = '', depth = 0, out = []) {
  let names;
  try {
    names = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of names) {
    if (out.length >= MOST || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory() && depth < 2) commandsIn(full, `${prefix}${entry.name}:`, depth + 1, out);
    else if (entry.isFile() && entry.name.endsWith('.md')) {
      const text = textOf(full, HEAD, { cut: true });
      if (text !== null) out.push({ name: `${prefix}${entry.name.slice(0, -3)}`, about: aboutCommand(text), file: full });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** The rule files of a folder of rules (`.md`, or `.mdc` for Cursor). */
function rulesIn(dir, ext = '.md') {
  let names;
  try {
    names = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return names
    .filter((e) => e.isFile() && e.name.endsWith(ext) && !e.name.startsWith('.'))
    .slice(0, MOST)
    .map((e) => path.join(dir, e.name))
    .sort();
}

/** A JSON settings file; null when it is not there or not JSON. */
function json(file) {
  const text = textOf(file, MOST_SETTINGS);
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * @param {{ cwd: string, tool: string, env?: NodeJS.ProcessEnv, home?: string,
 *   orkosi?: { hooksFile?: string|null, server?: { name: string, how: string }|null, codexNotify?: boolean } }} input
 *   `orkosi`: what this app itself hands a tool for a task, to be listed apart
 */
function readCustomize({ cwd, tool, env = process.env, home = os.homedir(), orkosi = {} }) {
  const kind = TOOLS[tool] || { name: tool, rules: 'agents', commands: false, settings: false };
  const claude = claudeHome(env);
  const codex = codexHome(env);
  const rules = [];
  const rule = (from, file, { folder = false } = {}) => {
    const about = aboutFile(file);
    rules.push({ from, name: path.basename(file), file, exists: about !== null, lines: about?.lines ?? null, folder });
  };
  // the instruction files, the main one of each place first (said even when it is not there, so it can be made)
  if (kind.rules === 'claude') {
    rule('project', path.join(cwd, 'CLAUDE.md'));
    if (aboutFile(path.join(cwd, 'CLAUDE.local.md'))) rule('project', path.join(cwd, 'CLAUDE.local.md'));
    if (aboutFile(path.join(cwd, '.claude', 'CLAUDE.md'))) rule('project', path.join(cwd, '.claude', 'CLAUDE.md'));
    for (const f of rulesIn(path.join(cwd, '.claude', 'rules'))) rule('project', f, { folder: true });
    rule('yours', path.join(claude, 'CLAUDE.md'));
    for (const f of rulesIn(path.join(claude, 'rules'))) rule('yours', f, { folder: true });
  } else if (kind.rules === 'gemini') {
    rule('project', path.join(cwd, 'GEMINI.md'));
    if (aboutFile(path.join(cwd, 'AGENTS.md'))) rule('project', path.join(cwd, 'AGENTS.md'));
  } else {
    rule('project', path.join(cwd, 'AGENTS.md'));
    if (kind.rules === 'cursor') for (const f of rulesIn(path.join(cwd, '.cursor', 'rules'), '.mdc')) rule('project', f, { folder: true });
    if (tool === 'codex') rule('yours', path.join(codex, 'AGENTS.md'));
  }

  // the commands and the skills the person gave the tool
  const commands = kind.commands
    ? [
        ...commandsIn(path.join(cwd, '.claude', 'commands')).map((c) => ({ from: 'project', ...c })),
        ...commandsIn(path.join(claude, 'commands')).map((c) => ({ from: 'yours', ...c })),
      ]
    : [];
  const kit = readKit({ cwd, env, home });
  const skills = kit.skills
    .filter((s) => s.tool === kind.name)
    .map((s) => {
      const base =
        s.from === 'project'
          ? path.join(cwd, '.claude', 'skills')
          : tool === 'codex'
            ? path.join(codex, 'skills')
            : path.join(claude, 'skills');
      // (the folder of a skill is its name unless its SKILL.md names it otherwise: the folder is found by that file)
      let entries = [];
      try {
        entries = fs.readdirSync(base, { withFileTypes: true });
      } catch {
        /* gone since it was listed a moment ago */
      }
      const folder = entries.find((e) => {
        const text = textOf(path.join(base, e.name, 'SKILL.md'), 8192, { cut: true });
        return text !== null && aboutSkill(text, e.name).name === s.name;
      });
      return { from: s.from, name: s.name, about: s.about, file: folder ? path.join(base, folder.name, 'SKILL.md') : null };
    });

  // hooks and permissions, from the tool's settings files; Orkosi's own hooks apart
  const hooks = [];
  const permissions = [];
  const files = [];
  if (kind.settings) {
    const places = [
      ['project', path.join(cwd, '.claude', 'settings.json')],
      ['yours, for this folder', path.join(cwd, '.claude', 'settings.local.json')],
      ['yours', path.join(claude, 'settings.json')],
    ];
    for (const [from, file] of places) {
      const settings = json(file);
      if (!settings) continue;
      files.push({ from, file, name: path.basename(file) });
      hooks.push(...hooksOf(settings, { from }).map((h) => ({ ...h, file })));
      const found = permissionsOf(settings, { from });
      if (found) permissions.push({ ...found, file });
    }
    if (orkosi.hooksFile) {
      const own = json(orkosi.hooksFile);
      hooks.push(
        ...hooksOf(own, { from: 'orkosi', orkosi: true }).map((h) => ({
          ...h,
          command: 'Tells this app what the tool is doing',
          file: null,
        })),
      );
    }
  }
  if (tool === 'codex') {
    const config = path.join(codex, 'config.toml');
    const text = textOf(config, 2 * 1024 * 1024);
    const found = text === null ? null : codexPermissionsOf(text, cwd);
    if (found) permissions.push({ ...found, file: config });
    if (orkosi.codexNotify)
      hooks.push({
        tool: 'Codex',
        from: 'orkosi',
        event: 'TurnComplete',
        matcher: null,
        command: 'Tells this app the turn is finished',
        timeout: null,
        orkosi: true,
        file: null,
      });
  }

  // the servers (MCP), with Orkosi's own connection marked
  const servers = kit.servers.filter((s) => s.tool === kind.name).map((s) => ({ ...s, orkosi: false }));
  if (orkosi.server && (tool === 'claude' || tool === 'codex'))
    servers.push({ tool: kind.name, from: 'orkosi', ...orkosi.server, set: 1, orkosi: true });

  return { tool: { id: tool, name: kind.name }, rules, commands, skills, hooks, servers, permissions, files, cwd };
}

module.exports = { readCustomize, aboutCommand, commandsIn, rulesIn, TOOLS };
