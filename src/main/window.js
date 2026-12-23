'use strict';

/**
 * window.js — the one window of the app. It draws the app's own interface (the left bar, Orkosi's pages as screens
 * of the app, the work on this computer, the settings) from local files only: no page of a website is shown in it,
 * and it navigates nowhere. Beside it, a plain preview window for a site a coding tool runs on this computer.
 */

const path = require('node:path');
const { BrowserWindow, Menu, shell, nativeTheme } = require('electron');
const { isLocalAddress } = require('./config');
const { pickScript, factsOf, clipOf } = require('./point');

const isMac = process.platform === 'darwin';
const PRELOAD_SHELL = path.join(__dirname, '..', 'preload', 'shell.js');

/** Only web addresses are ever handed to the system's browser. */
function openOutside(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:') shell.openExternal(u.toString());
  } catch {
    /* not an address */
  }
}

/** The colour of the window before anything is drawn in it: the app's own background, light or dark. */
const paper = () => (nativeTheme.shouldUseDarkColors ? '#121214' : '#f7f6f3');

/**
 * @param {{ store: { get(key: string): any, set(patch: object): any }, devUrl?: string|null }} deps
 */
function createMainWindow({ store, devUrl }) {
  const saved = store.get('window') || {};
  const win = new BrowserWindow({
    width: saved.width || 1360,
    height: saved.height || 860,
    x: saved.x,
    y: saved.y,
    minWidth: 960,
    minHeight: 600,
    show: false,
    title: 'Orkosi',
    backgroundColor: paper(),
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: isMac ? { x: 16, y: 15 } : undefined,
    autoHideMenuBar: !isMac,
    webPreferences: {
      preload: PRELOAD_SHELL,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });
  if (saved.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());

  const remember = () => {
    if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
    store.set({ window: { ...win.getNormalBounds(), maximized: win.isMaximized() } });
  };
  win.on('close', remember);

  // the app's own interface never navigates anywhere and opens nothing by itself
  win.webContents.on('will-navigate', (event, url) => {
    if (devUrl && url.startsWith(devUrl)) return;
    event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });

  if (devUrl) win.loadURL(devUrl);
  else win.loadFile(path.join(__dirname, '..', '..', 'dist', 'renderer', 'index.html'));

  // light to dark or back (the system's choice, or the person's in Settings): what shows before the interface has drawn
  const repaint = () => {
    if (!win.isDestroyed()) win.setBackgroundColor(paper());
  };
  nativeTheme.on('updated', repaint);
  win.on('closed', () => nativeTheme.off('updated', repaint));

  return {
    win,
    send(channel, payload) {
      if (!win.isDestroyed()) win.webContents.send(channel, payload);
    },
    focus() {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    },
  };
}

/**
 * A window of the app for an address of this computer (the site a coding tool just started): a plain browser page
 * with no door to the computer and a cookie jar of its own. Anything else it links to goes to the system's browser.
 */
let preview = null;
let previewFrom = null; // the folder whose terminal the page was opened from
let onPreviewPoint = null; // what "Point at something" in the page's own menu does (ipc.js)
/** @param {string} url @param {{ workspaceId: string }|null} [from] @param {(() => void)|null} [onPoint] */
function openPreview(url, from = null, onPoint = null) {
  if (!isLocalAddress(url)) return openOutside(url);
  previewFrom = from || previewFrom;
  onPreviewPoint = onPoint || onPreviewPoint;
  if (!preview || preview.isDestroyed()) {
    preview = new BrowserWindow({
      width: 1180,
      height: 800,
      title: 'Preview',
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, partition: 'preview' },
    });
    preview.setMenuBarVisibility(false);
    preview.webContents.setWindowOpenHandler(({ url: next }) => {
      if (isLocalAddress(next)) preview.loadURL(next);
      else openOutside(next);
      return { action: 'deny' };
    });
    preview.webContents.on('will-navigate', (event, next) => {
      if (isLocalAddress(next)) return;
      event.preventDefault();
      openOutside(next);
    });
    preview.webContents.on('page-title-updated', (event, title) => {
      event.preventDefault();
      preview.setTitle(`Preview: ${title}`);
    });
    // the page's own menu: what a browser offers, and pointing at a part of the page for the coding tool
    preview.webContents.on('context-menu', () => {
      const page = preview.webContents;
      Menu.buildFromTemplate([
        { label: 'Point at something for the coding tool', click: () => onPreviewPoint?.() },
        { type: 'separator' },
        { label: 'Back', enabled: page.navigationHistory.canGoBack(), click: () => page.navigationHistory.goBack() },
        { label: 'Reload', click: () => page.reload() },
        { label: 'Open in the browser', click: () => openOutside(page.getURL()) },
      ]).popup({ window: preview });
    });
    preview.on('closed', () => {
      preview = null;
      previewFrom = null;
    });
  }
  preview.loadURL(url.replace('//0.0.0.0', '//localhost'));
  preview.show();
  preview.focus();
  return undefined;
}

/**
 * Lets the person choose one part of the page in the preview (point.js): the page shows what the mouse is over, a
 * click chooses it, Escape leaves. Answers what was chosen with a picture of it, or why nothing was.
 * @returns {Promise<{ open: boolean, facts?: any, picture?: Buffer|null, from?: any }>}
 */
async function pointInPreview() {
  if (!preview || preview.isDestroyed()) return { open: false };
  preview.show();
  preview.focus();
  const page = preview.webContents;
  const facts = factsOf(await page.executeJavaScript(pickScript(), true).catch(() => null));
  if (!facts || !preview || preview.isDestroyed()) return { open: true, facts: null };
  const [width, height] = preview.getContentSize();
  const clip = clipOf(facts.rect, { width, height });
  let picture = null;
  if (clip) {
    const image = await page.capturePage(clip).catch(() => null);
    if (image && !image.isEmpty()) picture = (image.getSize().width > 1600 ? image.resize({ width: 1600 }) : image).toPNG();
  }
  return { open: true, facts, picture, from: previewFrom };
}

/** Whether the page in the preview is showing its frame for a choice right now. */
async function pointingInPreview() {
  if (!preview || preview.isDestroyed()) return false;
  return Boolean(await preview.webContents.executeJavaScript("Boolean(document.querySelector('[data-orkosi-point]'))").catch(() => false));
}

module.exports = { createMainWindow, openOutside, openPreview, pointInPreview, pointingInPreview };
