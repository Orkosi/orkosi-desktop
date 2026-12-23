'use strict';

/** menu.js — the application menu: the system's usual items, plus the places of the app (Orkosi, Build, settings). */

const { Menu } = require('electron');
const { ACTIONS } = require('./keys');

const isMac = process.platform === 'darwin';

/** @param {any} ctx the wiring of index.js */
function buildMenu(ctx) {
  const web = () => ctx.window.web();
  /** An action of the Build tab, done by the interface (it knows which task and terminal are in front). */
  const act = (action) => {
    ctx.setTab('build');
    ctx.window.send('menu:action', action);
  };
  /** @type {import('electron').MenuItemConstructorOptions[]} */
  const template = [
    ...(isMac
      ? [
          {
            label: 'Orkosi',
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { label: 'Settings…', accelerator: 'Cmd+,', click: () => ctx.setTab('settings') },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: 'File',
      submenu: [
        ...(isMac ? [] : [{ label: 'Settings', accelerator: 'Ctrl+,', click: () => ctx.setTab('settings') }, { type: 'separator' }]),
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'Build',
      // its shortcuts are the person's own where they chose one (keys.js); none at all while one is being chosen
      submenu: ACTIONS.flatMap((a) => [
        ...(a.sep ? [{ type: 'separator' }] : []),
        {
          label: a.label,
          ...(ctx.keysPaused || !ctx.keys?.of(a.id) ? {} : { accelerator: ctx.keys.of(a.id) }),
          click: () => (a.main ? ctx[a.id]?.() : a.stay ? ctx.window.send('menu:action', a.id) : act(a.id)),
        },
      ]),
    },
    {
      label: 'View',
      submenu: [
        { label: 'Orkosi', accelerator: 'CmdOrCtrl+1', click: () => ctx.setTab('orkosi') },
        { label: 'Build on this computer', accelerator: 'CmdOrCtrl+2', click: () => ctx.setTab('build') },
        { type: 'separator' },
        { label: 'Reload Orkosi', accelerator: 'CmdOrCtrl+R', click: () => web()?.reload() },
        { label: 'Back', accelerator: 'CmdOrCtrl+[', click: () => web()?.navigationHistory.goBack() },
        { label: 'Forward', accelerator: 'CmdOrCtrl+]', click: () => web()?.navigationHistory.goForward() },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        {
          label: 'Developer tools',
          accelerator: isMac ? 'Alt+Cmd+I' : 'Ctrl+Shift+I',
          click: () => ctx.window.win.webContents.toggleDevTools(),
        },
      ],
    },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        { label: 'Orkosi help', click: () => ctx.shell.openExternal(`${ctx.env().origin}/docs`) },
        { label: 'Building with your own coding tool', click: () => ctx.shell.openExternal(`${ctx.env().origin}/docs/ai-agents`) },
      ],
    },
  ];
  return Menu.buildFromTemplate(/** @type {any} */ (template));
}

module.exports = { buildMenu };
