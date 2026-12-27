'use strict';

function messageText(input) {
  const text = String(input ?? '');
  let reason;
  if (text.length > 100000) reason = 'Input exceeds 100000 UTF-16 units. Please shorten it.';
  // eslint-disable-next-line no-control-regex
  else if (!text.isWellFormed() || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/.test(text)) reason = 'Unsupported character. Review your input.';
  if (reason) throw Object.assign(new Error('Message not sent. ' + reason), { code: 'INPUT_REFUSED' });
  return text;
}

// The main process assigns each take a fresh identity, including retries of
// the same task. Neither the old chat nor a new renderer may rebind a draft.
function verifyRevision(tool, workspaces, revision) {
  const workspace = tool && workspaces.list().find((w) => w.id === tool.workspaceId);
  const current = workspace?.revision;
  if (!workspace || current !== tool.revision || current !== revision)
    throw Object.assign(new Error('Message not sent. The task changed. Review it and open a new chat.'), { code: 'STALE_TASK' });
}
module.exports = { messageText, verifyRevision };
