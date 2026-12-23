'use strict';

/**
 * tray.js — Orkosi in the menu bar (macOS) or in the notification area (Windows, Linux): how many coding tools ask
 * for the person and how many work, the ones that ask listed by their folder, one press to be taken to one. It is
 * there while the app runs and the person wants it (a switch in Settings, on unless turned off).
 * (After the idea of Orca's system tray: stablyai/orca, MIT: NOTICE.md.)
 */

const MOST = 8; // the tools that ask for the person, listed; more are counted

const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;

/**
 * The file of the item's picture (beside this one, each also at twice the size). macOS: the mark in one colour,
 * a template the system paints white on a dark bar and black on a light one, as the bar's other items are.
 * Windows and Linux: the mark in its own colours.
 */
const trayPictureOf = (platform = process.platform) => (platform === 'darwin' ? 'tray-iconTemplate.png' : 'tray-icon.png');

/** What a tool that waits is waiting for, in words. */
const wordsOf = (why) => (why === 'done' ? 'has finished' : why === 'asks' ? 'asks for you' : 'is waiting for you');

/**
 * What the item says, from the terminals as they are now.
 * @param {{ id: string, workspaceId: string, title: string, kind: string, running: boolean, activity: string, why?: string|null }[]} sessions
 * @param {(workspaceId: string) => string|null} titleOf the name of a folder of the list
 */
function trayOf(sessions, titleOf = () => null) {
  const tools = sessions.filter((s) => s.running && s.kind === 'agent');
  const waiting = tools.filter((s) => s.activity === 'waiting');
  const working = tools.filter((s) => s.activity === 'working').length;
  const parts = [];
  if (waiting.length) parts.push(many(waiting.length, 'coding tool waits for you', 'coding tools wait for you'));
  if (working) parts.push(many(working, 'coding tool at work', 'coding tools at work'));
  const line = parts.length ? parts.join(', ') : 'No coding tool at work';
  return {
    tooltip: `Orkosi: ${line}`,
    title: waiting.length ? String(waiting.length) : '', // beside the picture, on macOS
    line,
    asking: waiting.slice(0, MOST).map((s) => ({
      id: s.id,
      workspaceId: s.workspaceId,
      label: `${titleOf(s.workspaceId) || 'A folder'} · ${s.title} ${wordsOf(s.why)}`.slice(0, 90),
    })),
    more: Math.max(0, waiting.length - MOST),
  };
}

/** The menu under the item. `on`: what each press does. */
function trayMenuOf(said, on) {
  return [
    { label: said.line, enabled: false },
    ...said.asking.map((a) => ({ label: a.label, click: () => on.show(a) })),
    ...(said.more ? [{ label: `and ${said.more} more`, enabled: false }] : []),
    { type: 'separator' },
    { label: 'Open Orkosi', click: () => on.open() },
    { label: 'Settings…', click: () => on.settings() },
    { type: 'separator' },
    { label: 'Quit Orkosi', click: () => on.quit() },
  ];
}

/**
 * @param {{ make: () => any, menu: (template: any[]) => any, wanted: () => boolean, sessions: () => any[],
 *   titleOf: (workspaceId: string) => string|null, platform?: string,
 *   on: { show: (asking: { id: string, workspaceId: string }) => void, open: () => void, settings: () => void, quit: () => void } }} deps
 *   `make`: a new item of the system (Electron's Tray with the app's picture); `menu`: Electron's Menu.buildFromTemplate
 */
function createTray({ make, menu, wanted, sessions, titleOf, on, platform = process.platform }) {
  let item = null;
  let said = null;
  let template = [];
  const gone = () => {
    if (!item) return;
    try {
      if (!item.isDestroyed()) item.destroy();
    } catch {
      // an item the system took away already
    }
    item = null;
    said = null;
    template = [];
  };
  return {
    /** Looks at what is wanted and at the terminals, and shows, changes or takes away the item. */
    look() {
      if (!wanted()) return gone();
      try {
        item ||= make();
      } catch {
        item = null; // a system without a place for it: the app goes on without
        return undefined;
      }
      const next = trayOf(sessions(), titleOf);
      if (said && JSON.stringify(said) === JSON.stringify(next)) return undefined;
      said = next;
      template = trayMenuOf(said, on);
      item.setToolTip(said.tooltip);
      if (platform === 'darwin') item.setTitle(said.title ? ` ${said.title}` : '');
      item.setContextMenu(menu(template));
      return undefined;
    },
    /** What it says now: for the checks. */
    state: () => ({
      shown: Boolean(item),
      tooltip: said?.tooltip || null,
      title: said?.title || '',
      labels: template.map((t) => t.label || null),
    }),
    /** Presses the line of the menu that says so: for the checks (a system's own menu cannot be pressed from one). */
    press(label) {
      const line = template.find((t) => t.label === label);
      if (!line?.click) return false;
      line.click();
      return true;
    },
    stop: gone,
  };
}

module.exports = { createTray, trayOf, trayMenuOf, trayPictureOf };
