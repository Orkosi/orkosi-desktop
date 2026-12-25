'use strict';

/**
 * kit.js — what the coding tools have to work with in a folder, read from the tools' own files and shown as a list:
 * the skills they were given (a folder with a SKILL.md) and the servers they may call (MCP servers), each with
 * where it comes from: the project, or the person's own settings. Claude Code and Codex.
 *
 * Read only. Of a server only its name and how it is reached are shown (the program's name, or the host of its
 * address): never its arguments, its environment or its headers, which may hold a key.
 * Of a tool's settings file only the list of servers is taken; nothing else in it is kept, shown or sent anywhere.
 * (After the idea of Orca's skills and MCP servers pages: stablyai/orca, MIT: NOTICE.md.)
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { claudeHome, codexHome } = require('./sessions');

const MOST = 200; // of each kind, listed
const MOST_SETTINGS = 30 * 1024 * 1024; // a settings file larger than this is not read
const NAME = /^[\w.@ -]{1,80}$/;

const oneLine = (text, most = 200) =>
  String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, most);

/**
 * The text of a file, at most `most` bytes of it; null when it is not there, is larger than that (unless `cut`), or
 * is no ordinary file. A project can hold a link named like a settings file that leads to a device or a pipe, which
 * never ends or never answers: it is opened without waiting and only an ordinary file is read, to a known length.
 */
function textOf(file, most, { cut = false } = {}) {
  let fd = null;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0));
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || (stat.size > most && !cut)) return null;
    const size = Math.min(stat.size, most);
    const buffer = Buffer.alloc(size);
    let got = 0;
    while (got < size) {
      const n = fs.readSync(fd, buffer, got, size - got, got);
      if (!n) break;
      got += n;
    }
    return buffer.subarray(0, got).toString('utf8');
  } catch {
    return null;
  } finally {
    if (fd !== null) fs.closeSync(fd);
  }
}

/** The start of a file, as text; null when it is not there. */
const head = (file) => textOf(file, 8192, { cut: true });

/** A skill's own words about itself: the `name` and `description` at the top of its SKILL.md. */
function aboutSkill(text, folder) {
  const top = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text || '');
  const said = (key) => {
    const found = top ? new RegExp(`^${key}:[ \\t]*(.*)$`, 'm').exec(top[1]) : null;
    return found ? oneLine(found[1].replace(/^(['"])(.*)\1$/, '$2')) : '';
  };
  return { name: oneLine(said('name'), 80) || folder, about: said('description') };
}

/** The skills of one folder of skills: each folder in it that holds a SKILL.md. */
function skillsIn(dir) {
  let names;
  try {
    names = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const entry of names) {
    if (out.length >= MOST) break;
    if (entry.name.startsWith('.') || !(entry.isDirectory() || entry.isSymbolicLink())) continue;
    const text = head(path.join(dir, entry.name, 'SKILL.md'));
    if (text !== null) out.push(aboutSkill(text, entry.name));
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** How a server is reached, in a few words that hold no secret: the program's name, or the host of its address. */
function howOf(server) {
  if (!server || typeof server !== 'object') return null;
  if (typeof server.url === 'string') {
    try {
      return `at ${new URL(server.url).host}`;
    } catch {
      return 'at an address';
    }
  }
  if (typeof server.command === 'string' && server.command.trim())
    return `the program ${path.basename(server.command.trim().split(/\s+/)[0]).slice(0, 60)}`;
  return null;
}

/** How many values a server is given that may hold a key (its environment, its headers): counted, never read. */
const setOf = (server) => {
  const count = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.keys(o).length : 0);
  return count(server?.env) + count(server?.headers);
};

/** The servers a settings object names (`mcpServers`: name → how it is started or where it is). */
function serversOf(servers) {
  if (!servers || typeof servers !== 'object' || Array.isArray(servers)) return [];
  const out = [];
  for (const [name, server] of Object.entries(servers)) {
    const how = howOf(server);
    if (how && NAME.test(name) && out.length < MOST) out.push({ name, how, set: setOf(server) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** A JSON settings file; null when it is not there, too large, no ordinary file or not JSON. */
function json(file) {
  const text = textOf(file, MOST_SETTINGS);
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** The servers Codex's settings name: `[mcp_servers.<name>]` with a `command` or a `url` under it. */
function codexServersOf(text) {
  const found = Object.create(null); // (a section named like a part of every object is only a name here)
  let name = null;
  let env = false;
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    const section = /^\[([^\]]+)\]$/.exec(line);
    if (section) {
      const mine = /^mcp_servers\.(?:"([^"]+)"|([\w-]+))(\.env)?$/.exec(section[1].trim());
      name = mine ? mine[1] || mine[2] : null;
      if (name) found[name] = found[name] || {};
      // `[mcp_servers.<name>.env]`: each line under it is a value that may hold a key, counted and never read
      env = Boolean(mine && mine[3]);
      continue;
    }
    if (name && env && /^[\w-]+\s*=/.test(line)) found[name].env = { ...(found[name].env || {}), [line.split('=')[0].trim()]: true };
    const inline = name && !env ? /^env\s*=\s*\{([^}]*)\}/.exec(line) : null;
    if (inline)
      found[name].env = Object.fromEntries(
        inline[1]
          .split(',')
          .filter((p) => p.includes('='))
          .map((p, n) => [`${n}`, true]),
      );
    const pair = name && !env ? /^(command|url)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)')/.exec(line) : null;
    if (pair) found[name][pair[1]] = pair[2] ?? pair[3];
  }
  return serversOf(found);
}

/**
 * What the tools have in a folder. @param {{ cwd: string, env?: NodeJS.ProcessEnv, home?: string }} input
 * @returns {{ skills: { tool: string, from: 'project'|'yours', name: string, about: string }[],
 *   servers: { tool: string, from: 'project'|'yours'|'yours, for this folder', name: string, how: string }[] }}
 */
function readKit({ cwd, env = process.env, home = os.homedir() }) {
  const skills = [];
  const servers = [];
  const add = (list, tool, from, found) => list.push(...found.map((one) => ({ tool, from, ...one })));
  const real = (dir) => {
    try {
      return fs.realpathSync(dir);
    } catch {
      return dir;
    }
  };

  // Claude Code: the project's own, then the person's (in the folder of the account they chose, when they chose one)
  const claude = claudeHome(env);
  add(skills, 'Claude Code', 'project', skillsIn(path.join(cwd, '.claude', 'skills')));
  add(skills, 'Claude Code', 'yours', skillsIn(path.join(claude, 'skills')));
  add(servers, 'Claude Code', 'project', serversOf(json(path.join(cwd, '.mcp.json'))?.mcpServers));
  // its own settings are beside its folder, or inside it when the folder is not the usual one
  const usual = path.join(home, '.claude');
  const own = json(real(claude) === real(usual) ? path.join(home, '.claude.json') : path.join(claude, '.claude.json'));
  if (own) {
    const here = own.projects && typeof own.projects === 'object' ? own.projects[cwd] || own.projects[real(cwd)] : null;
    add(servers, 'Claude Code', 'yours, for this folder', serversOf(here?.mcpServers));
    add(servers, 'Claude Code', 'yours', serversOf(own.mcpServers));
  }

  // Codex
  const codex = codexHome(env);
  add(skills, 'Codex', 'yours', skillsIn(path.join(codex, 'skills')));
  add(servers, 'Codex', 'yours', codexServersOf(textOf(path.join(codex, 'config.toml'), 2 * 1024 * 1024)));
  return { skills: skills.slice(0, MOST * 2), servers: servers.slice(0, MOST * 2) };
}

module.exports = { readKit, aboutSkill, skillsIn, serversOf, codexServersOf, howOf, textOf };
