'use strict';

const fs = require('node:fs');
const { SESSION_ID, findSession } = require('./sessions');
const { cursorSessions } = require('./transcript-cursor');
const { opencodeSessions } = require('./transcript-opencode');
const { sessionMeta } = require('./transcript-codex');
const { geminiSessionMeta } = require('./transcript-gemini');
const { verifyRevision } = require('./chat-input');

function launchContext(ws, { model, effort, fast }) {
  return {
    dir: fs.realpathSync(ws.dir),
    product: ws.product || null,
    task: ws.taskId || null,
    branch: ws.branch || null,
    model,
    effort,
    fast,
  };
}

// Only bind a store made during this process's lifetime. In particular a newer
// chat in the same folder must never silently become the target of Send.
function storeOf(t, cwd, home, file) {
  const stores = t.agent === 'cursor' ? cursorSessions({ cwd, home, requireCreatedAt: !t.sessionId }) : opencodeSessions({ cwd, home });
  const candidates = stores.filter((s) =>
    t.sessionId ? s.id === t.sessionId : s.createdAt >= t.startedAt && s.createdAt <= (t.endedAt || Date.now()),
  );
  const only = candidates.length === 1 && candidates[0];
  return only && (!file || file === only.file) && SESSION_ID.test(only.id) ? only : null;
}

function bindingOf(t, cwd, home, file) {
  if (['cursor', 'opencode'].includes(t.agent)) return storeOf(t, cwd, home, file);
  if (t.agent === 'claude') return SESSION_ID.test(t.sessionId || '') ? { id: t.sessionId, file } : null;
  if (!file) file = findSession(t.agent, { cwd, home, since: t.startedAt });
  if (!file || !fs.existsSync(file)) return null;
  const meta = t.agent === 'codex' ? sessionMeta(file) : geminiSessionMeta(file);
  if (!meta || !SESSION_ID.test(meta.id || '')) return null;
  if (t.agent === 'codex' && (!meta.cwd || fs.realpathSync(meta.cwd) !== fs.realpathSync(cwd))) return null;
  const created = fs.statSync(file).birthtimeMs;
  if (t.sessionId ? meta.id !== t.sessionId : created < t.startedAt || created > t.endedAt) return null;
  return { id: meta.id, file };
}

function continuation({ terminals, workspaces, accounts, transcripts }, request) {
  const { id, workspaceId, revision, startedAt, product } = request;
  const t = terminals.continuationOf(id);
  verifyRevision(t, workspaces, revision);
  const ws = workspaces.byId(t.workspaceId);
  const old = t.context;
  if (
    startedAt !== t.startedAt ||
    workspaceId !== ws.id ||
    ws.remote ||
    product !== old.product ||
    (ws.product || null) !== old.product ||
    (ws.taskId || null) !== old.task ||
    (ws.branch || null) !== old.branch ||
    (ws.kind === 'task' && ws.state !== 'building') ||
    !fs.existsSync(ws.dir) ||
    fs.realpathSync(ws.dir) !== old.dir
  )
    throw new Error('The task or folder changed. Open the current task before sending.');
  const account = accounts.current(t.agent);
  if ((account?.id || null) !== t.account) throw new Error('Switch back to the original coding tool account to continue.');
  const match = bindingOf(t, ws.dir, account?.dir, terminals.transcriptOf(id));
  if (
    match &&
    terminals
      .list(ws.id)
      .some(
        (other) =>
          other.running &&
          other.agent === t.agent &&
          other.account === t.account &&
          (other.sessionId === match.id || (match.file && terminals.transcriptOf(other.id) === match.file)),
      )
  )
    throw new Error('This conversation is already running in another tab.');
  if (match?.file) {
    terminals.setTranscript(id, match.file);
    transcripts.follow(id, match.file, t.agent);
  }
  return { id, startedAt, session: match?.id || null, file: match?.file || null, agent: t.agent, context: old, uiWork: t.uiWork };
}
module.exports = { continuation, launchContext, storeOf };
