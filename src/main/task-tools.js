'use strict';

const { createHmac, randomBytes } = require('node:crypto');

// A terminal id identifies a process, not its authority. Bind a capability to
// this launch of Desktop, this task and this take. Never accept a task id or
// product from a tool. The server independently checks ownership and policy.
function createTaskTools({ api, workspaces, agents }) {
  const key = randomBytes(32);
  const proof = (ws) =>
    createHmac('sha256', key)
      .update(JSON.stringify([ws.id, ws.revision, ws.scope, ws.taskId]))
      .digest('hex');
  const current = (id, token) => {
    const agent = agents().find((a) => a.id === id && a.kind === 'agent' && a.running);
    const ws = agent && workspaces.list().find((w) => w.id === agent.workspaceId);
    if (!ws || ws.kind !== 'task' || ws.state !== 'building' || !ws.revision || agent.revision !== ws.revision || token !== proof(ws))
      throw new Error('Open the current task with your coding tool to use its connected apps.');
    return ws;
  };
  return {
    env(ws) {
      return ws?.kind === 'task' && ws.revision && ws.state === 'building' ? { ORKOSI_TASK_ACCESS: proof(ws) } : {};
    },
    async ask(id, [token, verb, provider, action, raw, ...extra]) {
      try {
        const ws = current(id, token);
        let result;
        if (verb === 'status' && provider === undefined) result = await api.integrationStatus(ws.taskId);
        else {
          if (verb === 'describe' && action === undefined) action = 'describe';
          else if (verb !== 'call' || !action || extra.length)
            throw new Error('Use integration status, describe <provider>, or call <provider> <action> [JSON].');
          if (!provider || !/^[a-z0-9][a-z0-9-]{1,60}$/.test(provider) || !/^[A-Za-z][A-Za-z0-9_-]{0,80}$/.test(action))
            throw new Error('Choose a provider and action from integration status.');
          let input;
          try {
            input = JSON.parse(raw ?? '{}');
          } catch {
            throw new Error('Give the input as a JSON object.');
          }
          if (!input || Array.isArray(input) || typeof input !== 'object') throw new Error('Give the input as a JSON object.');
          result = await api.integrationCall(ws.taskId, { provider, action, input });
        }
        current(id, token);
        if (!result || typeof result !== 'object') throw new Error('This server did not return a tool result.');
        return { ok: true, text: JSON.stringify(result) };
      } catch (error) {
        return { ok: false, text: JSON.stringify({ error: error.message }) };
      }
    },
  };
}
module.exports = { createTaskTools };
