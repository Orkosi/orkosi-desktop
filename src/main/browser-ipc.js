'use strict';

/**
 * browser-ipc.js — what the window may ask about the browser pane (browser-pane.js) and about what a terminal
 * offers to open (link-targets.js): the pages of a folder, one opened, an address typed, a button pressed, where
 * a page may be drawn, a question answered, a picture or a chosen part of a page for the coding tool, a message
 * put in a terminal's own input, and which paths printed in a terminal are files of its folder.
 */

const fs = require('node:fs');
const { ENVIRONMENTS } = require('./config');
const { createBrowserPane } = require('./browser-pane');
const { targetsOf } = require('./link-targets');
const { messageOf } = require('./point');

/**
 * @param {{
 *   handle: (channel: string, fn: (...args: any[]) => any) => void,
 *   on: (channel: string, fn: (...args: any[]) => void) => void,
 *   main: { win: import('electron').BrowserWindow, send: (channel: string, payload: any) => void },
 *   app: import('electron').App,
 *   env: () => { origin: string },
 *   workspaces: { byId: (id: string) => any },
 *   terminals: { list: () => any[], cwdOf: (id: string) => string|null, startOf: (id: string) => any, write: (id: string, data: string) => void },
 *   direct: { has: (id: string) => boolean },
 *   files: { place: (id: string, rel: string) => { full: string } },
 *   attachments: { save: (id: string, type: string, data: Uint8Array) => string },
 *   openOutside: (url: string) => void,
 *   openPreviewWindow: (url: string, from: any, onPoint: any) => void,
 *   setPane: (hooks: any) => void,
 *   setFileInFront: (yes: boolean) => void,
 *   point: () => Promise<void>,
 * }} deps `point`: what the Build menu's "Point at something" does (ipc.js), used when a terminal, not a chat, is in front
 */
function registerBrowserIpc({
  handle,
  on,
  main,
  app,
  env,
  workspaces,
  terminals,
  direct,
  files,
  attachments,
  openOutside,
  openPreviewWindow,
  setPane,
  setFileInFront,
  point,
}) {
  const origins = () => [...new Set([env().origin, ...Object.values(ENVIRONMENTS).map((e) => e.origin)])];
  const pane = createBrowserPane({
    win: main.win,
    origins,
    openOutside,
    emit: (channel, payload) => main.send(channel, payload),
    downloadsDir: () => app.getPath('downloads'),
    onPoint: () => point().catch(() => {}),
  });
  const folder = (id) => {
    const ws = workspaces.byId(String(id));
    if (!ws || ws.remote) throw new Error('This folder is not on this computer.');
    return ws;
  };
  // the preview of window.js opens here first; "Point at something" looks at the page drawn here first
  setPane({
    open: (workspaceId, url) => {
      try {
        pane.open(workspaceId, url);
      } catch {
        return false;
      }
      main.send('workspace:show', { workspaceId });
      return true;
    },
    shownPage: () => {
      const p = pane.shownPage();
      return p ? { point: () => pane.point(p.id), pointing: () => pane.pointing(p.id) } : null;
    },
  });

  handle('browser:list', (workspaceId) => pane.list(String(workspaceId)));
  handle('browser:open', ({ workspaceId, url, inWindow }) => {
    const ws = folder(workspaceId);
    if (inWindow) {
      openPreviewWindow(String(url), { workspaceId: ws.id }, () => point().catch(() => {}));
      return null;
    }
    return pane.open(ws.id, String(url || ''));
  });
  handle('browser:go', ({ id, address }) => pane.go(String(id), String(address || '')));
  handle('browser:act', ({ id, action }) => {
    if (action === 'close') return pane.close(String(id));
    if (action === 'window') {
      const p = pane.describe(String(id));
      openPreviewWindow(p.url, { workspaceId: p.workspaceId }, () => point().catch(() => {}));
      return p;
    }
    if (action === 'show-saved') {
      const p = pane.describe(String(id));
      if (p.saved?.path && fs.existsSync(p.saved.path)) require('electron').shell.showItemInFolder(p.saved.path);
      return p;
    }
    return pane.act(String(id), String(action));
  });
  on('browser:bounds', ({ id, rect }) => pane.bounds(String(id), rect || null, main.win.webContents.getZoomFactor()));
  handle('browser:answer', ({ ask, yes }) => pane.answer(String(ask), Boolean(yes)));

  /** The session (a chat of the app or a terminal) a picture is kept for, and that it is still there. */
  const alive = (session, pageId) => {
    const id = String(session || '');
    if (!id) throw new Error('Start a coding tool in this folder first.');
    if (!direct.has(id) && !terminals.startOf(id)?.running) throw new Error('This session has ended.');
    const owner = direct.get(id) || terminals.list().find((t) => t.id === id);
    if (owner?.workspaceId !== pane.describe(String(pageId)).workspaceId) throw new Error('Choose a chat of this folder.');
    return id;
  };
  handle('browser:problems', ({ id }) => {
    const page = pane.describe(String(id));
    return require('./browser-rules').problemsMessage(page.url, page.problems);
  });
  handle('browser:picture', async ({ id, whole, session }) => {
    const owner = alive(session, id);
    const png = await pane.capture(String(id), Boolean(whole));
    return attachments.save(owner, 'image/png', png);
  });
  // a chat in front: what the tool is told goes into its message box, with the picture kept as a file; a terminal
  // in front: the dialog of the preview (ipc.js), which collects the words and sends them
  handle('browser:point', async ({ id, session, chat }) => {
    if (!chat) {
      await point();
      return null;
    }
    const owner = alive(session, id);
    const got = await pane.point(String(id));
    if (!got) return null;
    const picture = got.picture ? attachments.save(owner, 'image/png', got.picture) : null;
    return { text: messageOf(got.facts, '', picture), picture };
  });
  // which of the paths a terminal shows are files of its folder (link-targets.js), from the terminal's own folder
  handle('links:check', ({ terminal, paths }) => {
    const term = terminals.list().find((t) => t.id === String(terminal));
    if (!term) return [];
    const ws = workspaces.byId(term.workspaceId);
    if (!ws || ws.remote || !fs.existsSync(ws.dir)) return [];
    const root = fs.realpathSync(ws.dir);
    const answers = targetsOf(paths, { cwd: terminals.cwdOf(term.id), root, locate: (rel) => files.place(ws.id, rel).full });
    return answers.map((a) => (a.exists ? { ...a, workspaceId: ws.id } : a));
  });
  on('files:front', (yes) => setFileInFront(Boolean(yes)));

  return pane;
}

module.exports = { registerBrowserIpc };
