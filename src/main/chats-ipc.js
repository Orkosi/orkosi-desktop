'use strict';

/**
 * chats-ipc.js — what the window may ask about the chats of the left list and the conversations of a folder beyond
 * what the tools' own files say (chat-marks.js): pin one and order the pinned, give one a name, and continue a
 * conversation in a new chat (a fork: the tool's own `--resume <id> --fork-session`, which copies the conversation
 * so far into a new one of its own and leaves the first untouched).
 *
 * A fork goes into the same folder, or into a branch and folder of its own (workspaces.addWorktree) so that two
 * tools never edit one folder at once. The new conversation's id is the tool's to choose: it is heard from the
 * chat (direct-chat.js, `chat:session`) or from the tool's own hook in a terminal (index.js), and the fork is
 * recorded under it then.
 */

const { createChatMarks, sessionKey, forkName, cleanName } = require('./chat-marks');
const { agentById } = require('./agents');
const { aboutSession, sessionFiles } = require('./sessions');
const { childEnv } = require('./shell-env');

/**
 * @param {{
 *   handle: (channel: string, fn: (...args: any[]) => any) => void,
 *   store: { get(key: string): any, set(patch: object): any },
 *   workspaces: any,
 *   main: { send(channel: string, payload: any): void },
 *   startDirect: (input: object) => Promise<any>,
 *   startTerminal: (input: object) => Promise<any>,
 *   pastFile: (workspaceId: string, agent: string, id: string) => string|null,
 *   ctx: any,
 * }} deps `startDirect`, `startTerminal` and `pastFile` are the ones of ipc.js; `ctx` is the wiring of index.js
 */
function registerChatsIpc({ handle, store, workspaces, main, startDirect, startTerminal, pastFile, ctx }) {
  const marks = createChatMarks({
    get: () => store.get('chatMarks'),
    set: (next) => store.set({ chatMarks: next }),
    // a row of a folder that is no longer in the list is gone; a task's row and a conversation are kept as they are
    exists: (key) => (key.startsWith('w') ? Boolean(workspaces.byId(key.slice(1))) : true),
  });
  ctx.chatMarks = marks; // heard: a fork's new conversation id, from the chat or from the tool's hook (index.js)
  const tell = (now) => {
    main.send('chats:changed', now);
    return now;
  };

  handle('chats:marks', () => marks.all());
  handle('chats:pin', (input) => tell(marks.pin(String(input?.key || ''), input?.on !== false)));
  handle('chats:pin-move', (input) => tell(marks.placePin(String(input?.key || ''), input?.before ? String(input.before) : null)));
  handle('chats:name', (input) => tell(marks.setName(String(input?.key || ''), input?.name)));
  handle('chats:forget', (key) => tell(marks.forget(String(key || ''))));
  // the rows and conversations whose given name holds the words (the search of what was said is session-search.js):
  // each with the folder it is of, so the window can open it there
  handle('chats:find', async (query, ids) => {
    const named = marks.findNamed(String(query || '').slice(0, 200));
    if (!named.length) return [];
    const folders = workspaces
      .list()
      .filter((w) => ids.includes(w.id))
      .map((w) => ({ id: w.id, dir: w.dir }));
    let files = null; // the conversation files of every folder, read once and only when a conversation is named
    const out = [];
    for (const { key, name } of named) {
      if (key.startsWith('w')) {
        if (folders.some((w) => w.id === key.slice(1))) out.push({ key, name, workspaceId: key.slice(1), agent: null, id: null });
        continue;
      }
      const [, agent, id] = key.split(':');
      files = files || sessionFiles({ folders, env: await childEnv() });
      const found = files.find((f) => f.agent === agent && f.id === id);
      if (found) out.push({ key, name, workspaceId: found.folder, agent, id, at: found.at });
    }
    return out;
  });

  /**
   * Continues a conversation in a new chat. `branch`: a branch and folder of its own for the new chat, made from the
   * folder of the conversation; without it the new chat shares the folder. `inTerminal`: the tool's own terminal.
   * @returns {Promise<{ workspaceId: string, terminalId: string, folder: boolean }>}
   */
  handle('chats:fork', async (input) => {
    const fromWorkspaceId = String(input?.workspaceId || '');
    const agent = String(input?.agent || '');
    const session = String(input?.session || '');
    const tool = agentById(agent);
    if (!tool) throw new Error('Choose a coding tool first.');
    if (!tool.canFork) throw new Error(`${tool.name} cannot continue a conversation as a new one.`);
    const file = await pastFile(fromWorkspaceId, agent, session);
    if (!file) throw new Error('That conversation is no longer on this computer.');
    const from = sessionKey(agent, session);
    const about = aboutSession(file, agent);
    const fromName = marks.nameOf(from) || about?.title || about?.first || '';
    let target = fromWorkspaceId;
    let folder = false;
    const branch = cleanName(input?.branch);
    if (branch) {
      const made = await workspaces.addWorktree({ fromId: fromWorkspaceId, branch });
      target = made.id;
      folder = true;
      main.send('workspace:task', {}); // the list of folders is read again
    }
    const common = { workspaceId: target, agent, session, fromWorkspaceId, fork: true, first: false };
    const made =
      tool.direct && !input?.inTerminal
        ? await startDirect({ ...common, topic: forkName(fromName) })
        : await startTerminal({ ...common, kind: 'agent', cols: 110, rows: 32 });
    marks.expectFork(made.id, { from, fromName });
    main.send('terminal:started', { workspaceId: target, id: made.id });
    main.send('workspace:show', { workspaceId: target, terminalId: made.id });
    return { workspaceId: target, terminalId: made.id, folder };
  });

  return marks;
}

module.exports = { registerChatsIpc };
