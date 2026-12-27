'use strict';

/**
 * tool-models-ipc.js — what the message box asks about models: the list each installed tool offers (tool-models.js,
 * asked of the tool itself and kept for a while), and the choice of tool, model, level and fast mode remembered per
 * folder, which is what the next new conversation in that folder starts with.
 *
 *   tool:models  { tool, again?, kept? }                   → { models, source, current, fast, line, at } (`kept`: only
 *                                                            what the tool answered earlier, whatever its age, or null:
 *                                                            the tool is not started)
 *   tool:choice  { workspaceId }                           → { agent, model, effort, fast } | null
 *   tool:choose  { workspaceId, agent, model, effort, fast } → the same, kept
 */

const os = require('node:os');
const path = require('node:path');
const { listModels } = require('./tool-models');
const { codexHome } = require('./sessions');

const KEEP_MS = 10 * 60 * 1000; // a list asked of a tool holds this long before it is asked again
const NAME = /^[\w.[\]:/-]{1,80}$/;
const plain = (v, re = NAME) => (typeof v === 'string' && re.test(v) ? v : null);

/**
 * @param {{ handle: Function, store: { get: Function, set: Function }, installed: () => Promise<{ id: string, path: string|null }[]>,
 *   env: () => Promise<NodeJS.ProcessEnv> }} deps `installed`: the tools found on this computer with the program of each
 */
function registerToolModelsIpc({ handle, store, installed, env }) {
  const asking = new Map(); // one question a tool at a time
  const lists = () => (store.get('toolLists') && typeof store.get('toolLists') === 'object' ? store.get('toolLists') : {});

  const ask = async (tool) => {
    const found = (await installed()).find((a) => a.id === tool);
    const e = await env();
    const got = await listModels({
      tool,
      file: found?.path || null,
      env: e,
      homes: {
        codex: codexHome(e),
        gemini: e.ORKOSI_DESKTOP_GEMINI_HOME || process.env.ORKOSI_DESKTOP_GEMINI_HOME || path.join(os.homedir(), '.gemini'),
        opencode:
          e.ORKOSI_DESKTOP_OPENCODE_HOME ||
          process.env.ORKOSI_DESKTOP_OPENCODE_HOME ||
          path.join(e.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'opencode'),
      },
    });
    const answer = { ...got, at: Date.now() };
    // a list the tool gave is kept; a tool that could not answer keeps the list it gave last time, marked as old
    if (got.models.length || !lists()[tool]) store.set({ toolLists: { ...lists(), [tool]: answer } });
    else return { ...lists()[tool], line: got.line, stale: true };
    return answer;
  };

  handle('tool:models', async (input) => {
    const tool = plain(input?.tool, /^[a-z][\w-]{0,40}$/);
    if (!tool) throw new Error('Which tool?');
    const kept = lists()[tool];
    if (input?.kept) return kept?.models?.length ? kept : null;
    if (kept && !input?.again && Date.now() - (kept.at || 0) < KEEP_MS && kept.models?.length) return kept;
    if (!asking.has(tool))
      asking.set(
        tool,
        ask(tool).finally(() => asking.delete(tool)),
      );
    return asking.get(tool);
  });

  const choices = () => (store.get('folderChoices') && typeof store.get('folderChoices') === 'object' ? store.get('folderChoices') : {});
  const choiceOf = (workspaceId) => {
    const c = choices()[String(workspaceId || '')];
    if (!c || typeof c !== 'object') return null;
    return {
      agent: plain(c.agent, /^[a-z][\w-]{0,40}$/),
      model: plain(c.model),
      effort: plain(c.effort, /^[a-z]{2,12}$/),
      fast: c.fast === true,
    };
  };
  handle('tool:choice', (input) => choiceOf(input?.workspaceId));
  handle('tool:choose', (input) => {
    const id = String(input?.workspaceId || '');
    if (!id) throw new Error('Which folder?');
    const next = {
      agent: plain(input?.agent, /^[a-z][\w-]{0,40}$/),
      model: plain(input?.model),
      effort: plain(input?.effort, /^[a-z]{2,12}$/),
      fast: input?.fast === true,
    };
    if (!next.agent) throw new Error('Which tool?');
    store.set({ folderChoices: { ...choices(), [id]: next } });
    return next;
  });

  return { choiceOf, listOf: (tool) => lists()[tool] || null };
}

module.exports = { registerToolModelsIpc, KEEP_MS };
