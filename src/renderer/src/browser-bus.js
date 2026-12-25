/**
 * browser-bus.js — the browser pane, the terminals and the file pane asking the chat or the workspace for something
 * without holding each other (the way bus.js does for the pages of Orkosi): words put into the message box of a
 * chat, a file opened at a line from a path printed in a terminal.
 */
const bus = new EventTarget();

const tell = (name, detail) => bus.dispatchEvent(new CustomEvent(name, { detail }));
const hear = (name, listener) => {
  const wrapped = (event) => listener(event.detail);
  bus.addEventListener(name, wrapped);
  return () => bus.removeEventListener(name, wrapped);
};

/** Puts words into the message box of the chat `id` (ChatView.jsx), where the person reads them and presses send. */
export const insertInChat = (id, text) => tell('chat-insert', { id, text });
export const onInsertInChat = (listener) => hear('chat-insert', listener);

/** Opens a file of a folder in its file pane, at a line (Workspace.jsx). */
export const openFileAt = (workspaceId, path, line = null, column = null) => tell('open-file', { workspaceId, path, line, column });
export const onOpenFileAt = (listener) => hear('open-file', listener);
export const fileMoved = (id, from, to = null) => tell('file-moved', { id, from, to });
export const onFileMoved = (listener) => hear('file-moved', listener);
