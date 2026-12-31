'use strict';

/**
 * accounts.js — more than one account of a coding tool on one computer: a work account and a personal one, say.
 *
 * An account here is a folder of the tool's own settings. Claude Code and Codex each read an environment variable
 * that says where that folder is (CLAUDE_CONFIG_DIR, CODEX_HOME); the app makes a folder per account and starts the
 * tool with the variable pointing at the chosen one. The tool signs in there itself, in its own terminal, the first
 * time it starts: the app never asks for a sign-in, never reads one and never copies one between folders. What it
 * does read there is what it reads of the tool's usual folder: the records of its conversations.
 *
 * The account chosen for a tool is the one every terminal of the app starts with from then on; a tool that runs
 * keeps the one it started with. (After the idea of Orca's accounts: stablyai/orca, MIT: NOTICE.md.)
 */

const fs = require('node:fs');
const path = require('node:path');

/** The tools that can be told where their settings are, and how. `mark`: how the app's own readers are told. */
const TOOLS = Object.freeze({
  claude: { name: 'Claude Code', env: 'CLAUDE_CONFIG_DIR', mark: 'ORKOSI_ACCOUNT_CLAUDE' },
  codex: { name: 'Codex', env: 'CODEX_HOME', mark: 'ORKOSI_ACCOUNT_CODEX' },
});
const MOST = 8; // accounts of one tool
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,29}$/u;

const slugOf = (name) =>
  name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24) || 'account';

/**
 * @param {{ get: () => any, set: (next: { accounts: any[], current: Record<string, string> }) => void, root: string }} deps
 *   `get`/`set`: what is kept ({ accounts, current }); `root`: the folder the accounts' folders are made in
 */
function createAccounts({ get, set, root }) {
  const kept = () => {
    const was = get() || {};
    const accounts = (Array.isArray(was.accounts) ? was.accounts : []).filter(
      (a) => a && TOOLS[a.tool] && typeof a.id === 'string' && typeof a.name === 'string' && typeof a.dir === 'string',
    );
    const current = {};
    for (const tool of Object.keys(TOOLS)) {
      const id = was.current?.[tool];
      if (typeof id === 'string' && accounts.some((a) => a.id === id && a.tool === tool)) current[tool] = id;
    }
    return { accounts, current };
  };
  const currentOf = (tool) => {
    const { accounts, current } = kept();
    return accounts.find((a) => a.id === current[tool]) || null;
  };
  const list = () => {
    const { accounts, current } = kept();
    return Object.entries(TOOLS).map(([tool, about]) => ({
      tool,
      name: about.name,
      current: current[tool] || null,
      accounts: accounts.filter((a) => a.tool === tool).map((a) => ({ id: a.id, name: a.name, dir: a.dir })),
    }));
  };

  return {
    list,
    /** The account a tool starts with now; null: the computer's own. */
    current: currentOf,
    byId: (id) => kept().accounts.find((a) => a.id === id) || null,
    /**
     * A new account of a tool: a folder of its own, made here and now, and chosen.
     * @param {string} tool @param {string} name
     */
    add(tool, name, select = true) {
      if (!TOOLS[tool]) throw new Error('Accounts are for Claude Code and Codex.');
      const said = String(name || '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!NAME.test(said)) throw new Error('Give the account a short name: letters, digits, spaces, dots and dashes, at most 30.');
      const was = kept();
      const mine = was.accounts.filter((a) => a.tool === tool);
      if (mine.some((a) => a.name.toLowerCase() === said.toLowerCase()))
        throw new Error(`${TOOLS[tool].name} has an account named ${said} already.`);
      if (mine.length >= MOST) throw new Error(`At most ${MOST} accounts of one tool.`);
      let id = `${tool}-${slugOf(said)}`;
      for (let n = 2; was.accounts.some((a) => a.id === id) || fs.existsSync(path.join(root, id)); n += 1)
        id = `${tool}-${slugOf(said)}-${n}`;
      const dir = path.join(root, id);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); // the tool keeps its sign-in there: the person's alone
      set({ accounts: [...was.accounts, { id, tool, name: said, dir }], current: select ? { ...was.current, [tool]: id } : was.current });
      return list();
    },
    /** Which account a tool starts with from now on. `id` null: the computer's own. */
    choose(tool, id) {
      if (!TOOLS[tool]) throw new Error('Accounts are for Claude Code and Codex.');
      const was = kept();
      const current = { ...was.current };
      if (id === null || id === undefined || id === '') delete current[tool];
      else if (was.accounts.some((a) => a.id === id && a.tool === tool)) current[tool] = id;
      else throw new Error('That account is not in the list any more.');
      set({ accounts: was.accounts, current });
      return list();
    },
    /**
     * Takes an account out of the list. Its folder stays where it is: it holds the tool's sign-in and its
     * conversations, which are the person's to delete.
     */
    remove(id) {
      const was = kept();
      const gone = was.accounts.find((a) => a.id === id);
      if (!gone) return list();
      const current = { ...was.current };
      if (current[gone.tool] === id) delete current[gone.tool];
      set({ accounts: was.accounts.filter((a) => a.id !== id), current });
      return list();
    },
    /** What every child process of the app gets for the accounts chosen now: nothing for a tool on the computer's own. */
    env() {
      const out = {};
      for (const [tool, about] of Object.entries(TOOLS)) {
        const account = currentOf(tool);
        if (!account) continue;
        out[about.env] = account.dir;
        out[about.mark] = account.dir;
      }
      return out;
    },
  };
}

module.exports = { createAccounts, TOOLS };
