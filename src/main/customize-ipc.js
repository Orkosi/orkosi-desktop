'use strict';

/**
 * customize-ipc.js — what the window may ask about the person's own setup of their coding tool (customize.js),
 * the few files of it the app opens in its own editor (customize-files.js), the shortcuts reset in one go
 * (keys.js) and what Settings says of a newer version (updates.js). Registered from ipc.js with one line.
 */

const path = require('node:path');
const { readCustomize, TOOLS } = require('./customize');
const { createCustomizeFiles } = require('./customize-files');
const { claudeHome, codexHome } = require('./sessions');
const { mcpUrl } = require('./config');
const { childEnv, resolvePath } = require('./shell-env');
const { detectAgents } = require('./agents');

/**
 * @param {{ handle: (channel: string, fn: (...args: any[]) => any) => void, ctx: any }} deps
 *   `ctx`: the wiring of index.js (workspaces, store, env, key, hooks, shell, keys, updates, rebuildMenu)
 */
function registerCustomizeIpc({ handle, ctx }) {
  const { workspaces, store, env, key, shell } = ctx;

  /** The folder a request is about, on this computer. */
  const folderOf = (id) => {
    const ws = workspaces.byId(String(id));
    if (!ws || ws.remote) throw new Error('This folder is not on this computer.');
    return ws;
  };
  /** The tool a folder uses, by what it was opened with, else the one that starts first here. */
  const toolOf = (ws, asked) => {
    const wanted = typeof asked === 'string' && TOOLS[asked] ? asked : ws.agent && TOOLS[ws.agent] ? ws.agent : store.get('defaultAgent');
    return TOOLS[wanted] ? wanted : 'claude';
  };
  /** What this app itself hands a tool for a task, listed apart and marked as Orkosi's. */
  const orkosiOwn = () => {
    const hooks = ctx.hooks?.();
    let server = null;
    if (key()) {
      try {
        server = { name: 'orkosi', how: `at ${new URL(mcpUrl(env())).host}` };
      } catch {
        server = { name: 'orkosi', how: 'at Orkosi' };
      }
    }
    return { hooksFile: hooks?.claudeSettings || null, server, codexNotify: Boolean(hooks?.script) && process.platform !== 'win32' };
  };
  const filesOf = async (ws) => {
    const e = await childEnv();
    return createCustomizeFiles({ cwd: ws.dir, claude: claudeHome(e), codex: codexHome(e) });
  };

  // ── the setup of the coding tool, for the folder in front and the person's account ────────────────────────────
  handle('customize:read', async ({ id, tool } = {}) => {
    const ws = folderOf(id);
    const e = await childEnv();
    const which = toolOf(ws, tool);
    const found = readCustomize({ cwd: ws.dir, tool: which, env: e, orkosi: orkosiOwn() });
    // the tools on this computer the person may look at instead, by name
    const here = await detectAgents({ searchPath: await resolvePath(), env: e });
    const tools = Object.keys(TOOLS).map((t) => ({ id: t, name: TOOLS[t].name, installed: here.some((a) => a.id === t && a.installed) }));
    return { ...found, folder: { id: ws.id, title: ws.title }, tools };
  });
  handle('customize:file-read', async ({ id, file }) => (await filesOf(folderOf(id))).read(String(file)));
  handle('customize:file-write', async ({ id, file, text }) => (await filesOf(folderOf(id))).write(String(file), text));
  handle('customize:file-create', async ({ id, file, tool }) => {
    const ws = folderOf(id);
    return (await filesOf(ws)).create(String(file), { tool: TOOLS[toolOf(ws, tool)]?.name, folder: ws.title });
  });
  handle('customize:new-command', async ({ id, name, from, tool }) => {
    const ws = folderOf(id);
    return (await filesOf(ws)).newCommand({ name, from }, { tool: TOOLS[toolOf(ws, tool)]?.name });
  });
  // shown in the file manager: only a file of the list, by the same rule as the editor; a folder's path never leaves here
  handle('customize:reveal', async ({ id, file }) => {
    const files = await filesOf(folderOf(id));
    const kind = files.kindOf(String(file));
    if (!kind && !/[/\\](config\.toml|\.mcp\.json)$/.test(String(file)))
      throw new Error('That file is not one of the coding tool’s setup files.');
    shell.showItemInFolder(path.resolve(String(file)));
    return true;
  });

  // ── the shortcuts, all back to their standard ones ────────────────────────────────────────────────────────────
  handle('keys:reset-all', () => {
    const now = ctx.keys.resetAll();
    ctx.rebuildMenu();
    return now;
  });

  // ── a newer version: what Settings says, and the notice put away ──────────────────────────────────────────────
  // (`self`: whether this copy puts the newer version in place itself, and how far that is: self-update.js)
  const updatesState = () => (ctx.updates ? { ...ctx.updates.state(), self: ctx.selfUpdate?.state() || null } : null);
  handle('updates:state', updatesState);
  handle('updates:dismiss', (version) => {
    ctx.updates?.dismiss(String(version));
    return updatesState();
  });
  // the download of the newer version, its stop, and the restart that puts it in place
  const selfUpdate = () => {
    if (!ctx.selfUpdate) throw new Error('This copy does not update itself yet.');
    return ctx.selfUpdate;
  };
  handle('updates:download', () => selfUpdate().download());
  handle('updates:cancel', () => selfUpdate().cancel());
  handle('updates:restart', () => selfUpdate().restart());
}

module.exports = { registerCustomizeIpc };
