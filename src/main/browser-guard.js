'use strict';

/**
 * browser-guard.js — what a page in the browser pane may and may not do. A page runs with no Node, no preload and
 * no door to the app's requests, in a storage partition of its folder's own (browser-rules.js partitionOf), and:
 *
 * - every permission (camera, microphone, location, notifications, the clipboard's contents, a device…) is asked
 *   of the person in the pane each time, and refused when they do not answer; only writing to the clipboard is
 *   allowed, as a browser does for a copy button;
 * - a download is asked about before a byte is kept, and saved in the Downloads folder only after a yes;
 * - a pop-up never opens a window: a page of the same site loads in the pane, another site opens in the person's
 *   own browser, anything else is refused (browser-rules.js decide);
 * - a navigation away from the site the person asked for goes to their browser, a non-web address nowhere;
 * - the errors the page writes to its console, its requests that fail, and a load that fails are kept as the
 *   "Problems of this page" (and never sent anywhere until the person presses send).
 */

const { session: sessions } = require('electron');
const { decide } = require('./browser-rules');

/** How a permission is named when it is asked for. Unknown ones are refused without a question. */
function permissionWords(permission, details = {}) {
  if (permission === 'media') {
    const types = Array.isArray(details.mediaTypes) ? details.mediaTypes : [];
    const video = types.includes('video');
    const audio = types.includes('audio');
    if (video && audio) return 'use the camera and the microphone';
    if (video) return 'use the camera';
    if (audio) return 'use the microphone';
    return 'use the camera or the microphone';
  }
  return (
    {
      geolocation: 'know where this computer is',
      notifications: 'show notifications',
      midi: 'use a MIDI instrument',
      midiSysex: 'use a MIDI instrument',
      pointerLock: 'take over the mouse pointer',
      keyboardLock: 'take over the keyboard',
      fullscreen: 'fill the whole screen',
      'clipboard-read': 'read what is in your clipboard',
      'display-capture': 'record the screen',
      'idle-detection': 'know when you are away',
      'speaker-selection': 'choose the speakers',
      'window-management': 'know about your screens',
      hid: 'use a device connected to this computer',
      serial: 'use a device connected to this computer',
      usb: 'use a device connected to this computer',
      'storage-access': 'read the storage of another site',
      'top-level-storage-access': 'read the storage of another site',
    }[permission] || null
  );
}

/** A size in words. */
function sizeWords(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} bytes`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(1).replace(/\.0$/, '')} GB`;
}

const guarded = new Set();

/**
 * The rules of one partition (the pages of one folder share it). `pageOf(webContentsId)` answers the page a
 * request comes from: `{ ask(question) → Promise<boolean>, allowed: Set, problem(kind, data), download(url),
 * downloadAllowed(url), savePathFor(name), downloaded(state, name, path) }`, or null for a page that is gone.
 */
function guardSession(partition, { pageOf }) {
  const sess = sessions.fromPartition(partition);
  if (guarded.has(partition)) return sess;
  guarded.add(partition);
  sess.setPermissionRequestHandler((contents, permission, callback, details) => {
    const page = contents && pageOf(contents.id);
    if (!page) return callback(false);
    if (permission === 'clipboard-sanitized-write') return callback(true);
    const words = permissionWords(permission, details);
    if (!words || !details?.isMainFrame || !/^https?:/.test(contents.getURL())) return callback(false);
    return page
      .ask({ kind: 'permission', words: `${new URL(contents.getURL()).origin} asks to ${words}.`, yes: 'Allow this once', no: 'Refuse' })
      .then((yes) => {
        if (yes) page.allowed.add(permission);
        callback(Boolean(yes));
      })
      .catch(() => callback(false));
  });
  sess.setPermissionCheckHandler((contents, permission) => {
    if (permission === 'clipboard-sanitized-write') return true;
    const page = contents && pageOf(contents.id);
    return Boolean(page?.allowed.has(permission));
  });
  sess.setDevicePermissionHandler(() => false);
  sess.on('will-download', (event, item, contents) => {
    const page = contents && pageOf(contents.id);
    if (!page) return event.preventDefault();
    const url = item.getURL();
    const name = item.getFilename() || 'file';
    if (page.downloadAllowed(url)) {
      item.setSavePath(page.savePathFor(name));
      item.once('done', (_event, state) => page.downloaded(state, name, item.getSavePath()));
      return undefined;
    }
    const size = item.getTotalBytes();
    event.preventDefault();
    return page
      .ask({
        kind: 'download',
        words: `This page wants to save a file on this computer: ${name}${size > 0 ? ` (${sizeWords(size)})` : ''}.`,
        yes: 'Save it in Downloads',
        no: 'Refuse',
      })
      .then((yes) => yes && page.download(url))
      .catch(() => {});
  });
  // a request that failed, or was answered with an error: a problem of its page (the page itself failing to load
  // is said by the load, not twice)
  sess.webRequest.onErrorOccurred((details) => {
    const page = pageOf(details.webContentsId);
    if (!page || details.resourceType === 'mainFrame') return;
    if (['net::ERR_ABORTED', 'net::ERR_BLOCKED_BY_CLIENT'].includes(details.error)) return;
    page.problem('request', { url: details.url, method: details.method, error: details.error });
  });
  sess.webRequest.onCompleted((details) => {
    const page = pageOf(details.webContentsId);
    if (!page || !(details.statusCode >= 400)) return;
    const statusText = String(details.statusLine || '')
      .replace(/^HTTP\/[\d.]+\s+\d+\s*/, '')
      .trim();
    page.problem('request', { url: details.url, method: details.method, status: details.statusCode, statusText });
  });
  return sess;
}

/** A console message as Electron 32 and later give it (one event object), or as the older signature did. */
const consoleOf = (event, level, message, line, sourceId) =>
  event && typeof event === 'object' && 'level' in event && event.level !== undefined
    ? { level: event.level, message: event.message, line: event.lineNumber, sourceId: event.sourceId }
    : { level, message, line, sourceId };

/**
 * The rules of one page's web contents. `page` is the pane's record of it: `asked()` the address the person asked
 * for, `load(url)`, `said(words)`, `problem(kind, data)`, `failed(code, url)`, `gone(words)`, `titled(title)`,
 * `changed()`, `menu(params)`, `key(input)`.
 */
function guardPage(contents, page, { origins, openOutside }) {
  const route = (url) => {
    const d = decide(page.asked(), url, origins());
    if (d.action === 'outside') openOutside(url);
    if (d.action !== 'load') page.said(d.words);
    return d.action;
  };
  contents.setWindowOpenHandler(({ url }) => {
    if (route(url) === 'load') page.load(url);
    return { action: 'deny' };
  });
  const navigation = (event, url) => {
    if (route(event.url || url) !== 'load') event.preventDefault();
  };
  contents.on('will-navigate', navigation);
  contents.on('will-redirect', navigation);
  contents.on('will-attach-webview', (event) => event.preventDefault());
  contents.on('console-message', (event, level, message, line, sourceId) => {
    const said = consoleOf(event, level, message, line, sourceId);
    if (said.level === 'error' || said.level === 3)
      page.problem('console', { message: said.message, line: said.line, sourceId: said.sourceId });
  });
  contents.on('did-fail-load', (_event, code, _description, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return; // -3: the load was stopped, by the person or by a newer one
    page.failed(code, url);
  });
  contents.on('render-process-gone', () => page.gone('The page stopped working. Try again to load it afresh.'));
  contents.on('unresponsive', () => page.said('The page is not answering.'));
  contents.on('responsive', () => page.said(null));
  contents.on('page-title-updated', (_event, title) => page.titled(title));
  for (const name of ['did-start-loading', 'did-stop-loading', 'did-navigate', 'did-navigate-in-page', 'did-finish-load'])
    contents.on(name, () => page.changed());
  contents.on('context-menu', (_event, params) => page.menu(params));
  contents.on('before-input-event', (event, input) => {
    if (page.key(input)) event.preventDefault();
  });
}

module.exports = { guardSession, guardPage, permissionWords, sizeWords };
