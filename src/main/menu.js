'use strict';

/** menu.js — the application menu: the system's usual items, plus the places of the app (Orkosi, Build, settings). */

const { Menu } = require('electron');
const { ACTIONS } = require('./keys');

const isMac = process.platform === 'darwin';

/** @param {any} ctx the wiring of index.js */
function buildMenu(ctx) {
  const contents = () => ctx.window.win?.webContents;
  /** An action of the Build tab, done by the interface (it knows which task and terminal are in front). */
  const act = (action) => {
    ctx.setTab('build');
    ctx.window.send('menu:action', action);
  };
  /** What the main process itself does for an action (keys.js `main`); the window hears the rest. */
  const does = {
    settings: () => ctx.setTab('settings'),
    'view-orkosi': () => ctx.setTab('orkosi'),
    'view-build': () => ctx.setTab('build'),
    reload: () => contents()?.reload(),
    devtools: () => contents()?.toggleDevTools(),
    customize: () => {
      // the person's coding tool's setup lives in Settings (Customize.jsx): shown, then told to open
      ctx.setTab('settings');
      ctx.window.send('menu:action', 'customize');
    },
  };
  /** One item of a menu, with the person's own shortcut (keys.js); none at all while one is being chosen. */
  const item = (a) => {
    const keys = ctx.keysPaused ? null : ctx.keys?.of(a.id);
    const accelerator = keys ? { accelerator: keys } : {};
    // (a standard item of the system keeps its own shortcut unless the person chose another; while one is being
    // chosen it is a plain item, so the keys reach the page)
    if (a.role && !ctx.keysPaused) return { role: a.role, ...accelerator };
    if (a.role) return { label: a.label, enabled: false };
    return {
      label: a.label,
      ...accelerator,
      click: () => (does[a.id] ? does[a.id]() : a.main ? ctx[a.id]?.() : a.stay ? ctx.window.send('menu:action', a.id) : act(a.id)),
    };
  };
  const items = (menu) => ACTIONS.filter((a) => a.menu === menu).flatMap((a) => [...(a.sep ? [{ type: 'separator' }] : []), item(a)]);
  const settings = item(ACTIONS.find((a) => a.id === 'settings'));
  /** @type {import('electron').MenuItemConstructorOptions[]} */
  const template = [
    ...(isMac
      ? [
          {
            label: 'Orkosi',
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              settings,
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
        ...(isMac ? [] : [{ ...settings, label: 'Settings' }, { type: 'separator' }]),
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    { label: 'Build', submenu: items('build') },
    { label: 'View', submenu: items('view') },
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
