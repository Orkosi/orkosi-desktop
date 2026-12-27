'use strict';

/**
 * chat-loop-ipc.js — what the window may ask about the loop of a chat with a coding tool beyond one message: the
 * queue of messages written while the tool works (chat-queue.js), what "/" offers in the message box
 * (slash-commands.js), and a conversation saved as a Markdown file where the person chooses. Registered from
 * ipc.js with one line; the queue is told of each turn's end through `heard` (index.js, beside the other listeners
 * of `terminal:activity`).
 */

const fs = require('node:fs');
const path = require('node:path');
const { createChatQueue } = require('./chat-queue');
const { listCommands } = require('./slash-commands');

const MOST_FILE = 20 * 1024 * 1024;

/**
 * @param {{
 *   ctx: any,
 *   handle: (channel: string, fn: (...args: any[]) => any) => void,
 *   direct: ReturnType<typeof import('./direct-chat').createDirectChats>,
 *   terminals: any, workspaces: any, store: any, app: any, dialog: any, main: any,
 * }} deps
 */
function registerChatLoopIpc({ ctx, handle, direct, terminals, workspaces, store, app, dialog, main }) {
  const emit = (channel, payload) => main?.send(channel, payload);
  const toolOf = (id) => (direct.has(id) ? direct.get(id) : terminals.list().find((t) => t.id === id));
  // A pending question may have arrived while preparing the checkpoint. Never
  // let a queued instruction become an answer to a tool's permission request.
  const working = (id) => {
    const tool = toolOf(id);
    return tool?.activity === 'working' || (tool?.activity === 'waiting' && tool.why === 'asks');
  };
  /** One message given to the tool of a chat, the way chat:send does it. */
  const verify = (id, revision) => require('./chat-input').verifyRevision(toolOf(id), workspaces, revision);
  const send = (id, text, revision) => {
    verify(id, revision);
    if (direct.has(id)) {
      direct.say(id, text);
      const at = direct.get(id);
      if (at) workspaces.used(at.workspaceId);
      ctx.keepDirect?.();
      return true;
    }
    return terminals.say(id, text);
  };
  const queue = createChatQueue({ store, beforeSend: (id) => ctx.beforeMessage(id), send, working, emit });
  ctx.chatQueue = queue;
  // queues of chats that are no longer there (a closed chat, a terminal that ended) are dropped once everything of
  // the last time has been brought back
  const sweep = setTimeout(() => queue.sweep([...direct.list(), ...terminals.list()].map((t) => t.id)), 45000);
  sweep.unref?.();

  handle('chat:queue', async (input) => {
    const id = String(input?.id || '');
    const op = String(input?.op || 'list');
    if (!id) throw new Error('Which chat?');
    if (op === 'list') return queue.list(id);
    if (['add', 'edit', 'release', 'send-now'].includes(op)) verify(id, input.revision);
    if (op === 'add') return queue.add(id, input.text, input.revision);
    if (op === 'edit') return queue.edit(id, String(input.messageId || ''), input.text, input.revision);
    if (op === 'remove') return queue.remove(id, String(input.messageId || ''));
    if (op === 'move') return queue.move(id, String(input.messageId || ''), Number(input.by) || 1);
    if (op === 'hold') return queue.hold(id);
    if (op === 'release') return queue.release(id);
    if (op === 'send-now') {
      const got = await queue.sendNow(id, String(input.messageId || ''));
      // the tool is at work: stopped only because the person chose so; the message goes the moment it has stopped
      if (
        !got.sent &&
        input.interrupt === true &&
        !got.queue.held &&
        got.queue.list[0]?.id === input.messageId &&
        toolOf(id)?.activity === 'working'
      ) {
        if (direct.has(id)) await direct.interrupt(id);
        else terminals.interrupt(id);
      }
      return queue.list(id);
    }
    throw new Error('Not a thing the queue does.');
  });

  // what "/" offers: the tool's own list (a chat of the app, once the tool has spoken) and the folders on this computer
  handle('chat:commands', async (input) => {
    const id = String(input?.id || '');
    const where = direct.has(id) ? direct.whereOf(id) : null;
    const term = where ? null : terminals.startOf(id);
    const agent = where?.agent || term?.agent || null;
    const cwd = where?.cwd || (term && workspaces.byId(term.workspaceId)?.dir) || null;
    if (!agent || !cwd) return [];
    return listCommands({ agent, cwd, toolCommands: direct.has(id) ? direct.commandsOf(id) : [] });
  });

  // a conversation as a Markdown file, where the person says (a test run names a folder instead of a dialog)
  handle('chat:save', async (input) => {
    const text = String(input?.text || '');
    if (!text.trim()) throw new Error('There is nothing to save yet.');
    if (Buffer.byteLength(text) > MOST_FILE) throw new Error('This conversation is too long to save in one file.');
    const plain = path.basename(String(input?.name || 'conversation.md')).replace(/[\\/:*?"<>|]/g, '_') || 'conversation.md';
    const testDir = process.env.ORKOSI_DESKTOP_USER_DATA && process.env.ORKOSI_DESKTOP_SAVE_DIR;
    if (testDir) {
      await fs.promises.mkdir(testDir, { recursive: true });
      await fs.promises.writeFile(path.join(testDir, plain), text);
      return path.join(testDir, plain);
    }
    const picked = await dialog.showSaveDialog(main.win, {
      defaultPath: path.join(app.getPath('downloads'), plain),
      filters: [{ name: 'Markdown', extensions: ['md'] }],
    });
    if (picked.canceled || !picked.filePath) return null;
    await fs.promises.writeFile(picked.filePath, text);
    return picked.filePath;
  });

  return { queue };
}

module.exports = { registerChatLoopIpc };
