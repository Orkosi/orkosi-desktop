'use strict';

// Exact release names from the Orkosi catalogue. The server checks its current
// catalogue again. An alias, a route, or a new release gets no label here.
const labels = new Map([
  ['claude-haiku-4-5', 'Claude Haiku 4.5'],
  ['claude-opus-4-6', 'Claude Opus 4.6'],
  ['claude-opus-5', 'Claude Opus 5'],
  ['claude-sonnet-5', 'Claude Sonnet 5'],
  ['claude-fable-5-1', 'Claude Fable 5.1'],
]);

// In memory for one take. Never infer a model from settings, history or a session's usage display.
function localAnswers(git) {
  const rounds = new Map();
  const discard = (id) => rounds.delete(id);
  async function cleanHead(cwd) {
    try {
      const head = (await git.run(['rev-parse', 'HEAD'], { cwd })).trim();
      if (/^[a-f0-9]{40}$/.test(head) && !(await git.run(['status', '--porcelain'], { cwd }))) return head;
    } catch {
      // Optional evidence must never prevent a take or hand-back.
    }
    return null;
  }

  async function take(ws, taken) {
    discard(ws.id);
    const by = taken.built_by;
    if (
      ws.agent !== 'claude' ||
      ws.remote ||
      taken.task_id !== ws.taskId ||
      by?.builder !== 'own_tool' ||
      by.tool !== 'Claude Code' ||
      !['with_you', 'sent_back'].includes(by.state) ||
      !Number.isSafeInteger(by.rounds) ||
      by.rounds < 0 ||
      !by.taken_at
    )
      return;
    const base = await cleanHead(ws.dir);
    if (base) rounds.set(ws.id, { base, dir: ws.dir, scope: ws.scope, task_id: ws.taskId, taken_at: by.taken_at, round: by.rounds + 1 });
  }

  function attach(s) {
    const id = s.workspaceId;
    const r = rounds.get(id);
    if (!r) return () => discard(id);
    if (r.attached || s.agent !== 'claude' || s.cwd !== r.dir || s.resumable || s.fork) {
      discard(id);
      return () => discard(id);
    }
    r.attached = true;
    return (event) => {
      if (rounds.get(id) !== r) return void discard(id);
      if (event === 'sent' && !r.pending) {
        r.pending = true;
        r.answered = false;
        r.head = null;
        return;
      }
      if (!r.pending || event.session_id !== s.sessionId || event.parent_tool_use_id || event.isReplay || event.error)
        return void discard(id);
      if (event.type === 'assistant') {
        const model = event.message?.model;
        if (!labels.has(model) || (r.model && r.model !== model)) return void discard(id);
        if (r.session && r.session !== event.session_id) return void discard(id);
        r.session = event.session_id;
        r.model = model;
        r.answered =
          Array.isArray(event.message.content) &&
          event.message.content.some((part) => part?.type === 'text' && typeof part.text === 'string' && part.text.trim());
        return;
      }
      const usage = event.modelUsage;
      if (
        !r.answered ||
        event.session_id !== r.session ||
        event.type !== 'result' ||
        event.subtype !== 'success' ||
        event.is_error !== false ||
        !usage ||
        Object.keys(usage).length !== 1 ||
        !Number.isSafeInteger(usage[r.model]?.outputTokens) ||
        usage[r.model].outputTokens <= 0
      )
        return void discard(id);
      r.pending = false;
      r.head = cleanHead(r.dir);
    };
  }

  async function report(ws) {
    const r = rounds.get(ws.id);
    if (!r?.head || ws.scope !== r.scope || ws.dir !== r.dir || ws.taskId !== r.task_id || ws.agent !== 'claude' || ws.remote) return;
    const snapshot = r.head;
    const head = await snapshot;
    if (!head || head === r.base || head !== (await cleanHead(ws.dir)) || rounds.get(ws.id) !== r || snapshot !== r.head) return;
    const label = labels.get(r.model);
    return { task_id: r.task_id, taken_at: r.taken_at, round: r.round, tool: 'Claude Code', head, label };
  }
  return { take, attach, discard, report };
}

module.exports = { localAnswers };
