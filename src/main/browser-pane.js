'use strict';

/**
 * browser-pane.js — the pages of the browser pane: each one a WebContentsView of the main process laid over the
 * window where the interface leaves room for it (the interface says where, and when nothing of it may show: a
 * dialog over it, another tab in front, the window's other screens). The interface never holds the page: the
 * page has no Node, no preload and no request of the app it could make, and its storage is its folder's own
 * (browser-guard.js has the rules it lives under). Several pages of one folder are its tabs; the one drawn is the
 * one the interface asks for.
 *
 * Orca draws its browser pane with a <webview> tag inside its own page. This app keeps every web page out of its
 * own page (AGENTS.md: the window shows local files only, index.js refuses any webview): a view of the main
 * process keeps that rule and the sandbox of the interface as they are.
 */

const net = require('node:net');
const path = require('node:path');
const fs = require('node:fs');
const { WebContentsView, Menu, nativeImage } = require('electron');
const { addressOf, decide, failWords, partitionOf, nextZoom, problemOf, addProblem, isLocal, shownAddress } = require('./browser-rules');
const { guardSession, guardPage } = require('./browser-guard');
const { pickScript, factsOf, clipOf } = require('./point');

const ASK_MS = 90000; // a question nobody answers is a no
const WATCH_MS = 1500; // how often a server that refused is tried again
const WATCH_FOR_MS = 10 * 60 * 1000; // and for how long
const MOST_PAGES = 12; // per folder
const MOST_PICTURE_WIDTH = 1600;

const same = (a, b) => {
  try {
    const x = new URL(a);
    const y = new URL(b);
    return x.origin === y.origin && x.pathname.replace(/\/$/, '') === y.pathname.replace(/\/$/, '') && x.search === y.search;
  } catch {
    return a === b;
  }
};

/**
 * @param {{ win: import('electron').BrowserWindow, origins: () => string[], openOutside: (url: string) => void,
 *   emit: (channel: string, payload: any) => void, downloadsDir: () => string, onPoint?: (() => void)|null,
 *   now?: () => number }} deps
 *   `emit`: tells the interface (`browser:pages`: the pages of a folder as they are now); `onPoint`: what the
 *   page's own menu does for "Point at something" (ipc.js: the same as the Build menu)
 */
function createBrowserPane({ win, origins, openOutside, emit, downloadsDir, onPoint = null, now = Date.now }) {
  /** @type {Map<string, any>} */
  const pages = new Map();
  const byContents = new Map(); // webContents id → page
  let n = 0;
  let askN = 0;
  const pending = new Map(); // ask id → { page, resolve, timer }
  const front = new Map(); // workspaceId → the page id the interface draws
  const telling = new Map(); // workspaceId → timer: the interface is told once per moment, not per event

  const describe = (p) => ({
    id: p.id,
    workspaceId: p.workspaceId,
    url: p.url,
    shown: shownAddress(p.url),
    title: p.title || '',
    loading: p.loading,
    canBack: !p.contents.isDestroyed() && p.contents.navigationHistory.canGoBack(),
    canForward: !p.contents.isDestroyed() && p.contents.navigationHistory.canGoForward(),
    zoom: p.zoom,
    failed: p.failed,
    said: p.said,
    asks: p.asks.map(({ id, kind, words, yes, no }) => ({ id, kind, words, yes, no })),
    problems: p.problems,
    saved: p.saved,
    waiting: Boolean(p.watch),
  });
  const list = (workspaceId) => [...pages.values()].filter((p) => p.workspaceId === workspaceId).map(describe);
  const tell = (workspaceId) => {
    if (telling.has(workspaceId)) return;
    telling.set(
      workspaceId,
      setTimeout(() => {
        telling.delete(workspaceId);
        emit('browser:pages', { workspaceId, pages: list(workspaceId) });
      }, 20),
    );
  };

  const refuseAsks = (p) => {
    for (const [id, ask] of pending) {
      if (ask.page !== p) continue;
      clearTimeout(ask.timer);
      pending.delete(id);
      ask.resolve(false);
    }
    p.asks = [];
  };
  const stopWatch = (p) => {
    if (!p.watch) return;
    clearInterval(p.watch.timer);
    p.watch = null;
  };
  /** A local server that refused is tried again until it answers; then the page is loaded afresh by itself. */
  const watch = (p, url) => {
    stopWatch(p);
    let at;
    try {
      at = new URL(url);
    } catch {
      return;
    }
    if (!isLocal(url)) return;
    const port = Number(at.port || (at.protocol === 'https:' ? 443 : 80));
    const host = at.hostname === 'localhost' ? '127.0.0.1' : at.hostname.replace(/^\[|\]$/g, '');
    const began = now();
    const timer = setInterval(() => {
      if (p.contents.isDestroyed() || now() - began > WATCH_FOR_MS) return stopWatch(p);
      const probe = net.connect({ port, host });
      probe.setTimeout(1000);
      probe.once('connect', () => {
        probe.destroy();
        if (!p.watch || p.contents.isDestroyed()) return;
        stopWatch(p);
        p.failed = null;
        p.contents.loadURL(url).catch(() => {});
        tell(p.workspaceId);
      });
      probe.once('error', () => probe.destroy());
      probe.once('timeout', () => probe.destroy());
      return undefined;
    }, WATCH_MS);
    timer.unref?.();
    p.watch = { timer, url };
    tell(p.workspaceId);
  };

  /** What browser-guard.js is given of a page. */
  const hooksOf = (p) => ({
    asked: () => p.asked,
    load: (url) => {
      p.failed = null;
      p.said = null;
      p.contents.loadURL(url).catch(() => {});
    },
    said: (words) => {
      p.said = words || null;
      tell(p.workspaceId);
    },
    problem: (kind, data) => {
      p.problems = addProblem(p.problems, problemOf(kind, data, now()));
      tell(p.workspaceId);
    },
    failed: (code, url) => {
      const words = failWords(code, url || p.url);
      p.failed = { words, url: url || p.url };
      p.problems = addProblem(p.problems, problemOf('load', { words, url: url || p.url }, now()));
      if ([-102, -104].includes(Number(code))) watch(p, url || p.url);
      tell(p.workspaceId);
    },
    gone: (words) => {
      p.failed = { words, url: p.url };
      tell(p.workspaceId);
    },
    titled: (title) => {
      p.title = String(title || '').slice(0, 200);
      tell(p.workspaceId);
    },
    changed: () => {
      if (p.contents.isDestroyed()) return;
      const url = p.contents.getURL();
      if (url && url !== p.url) {
        p.url = url;
        p.problems = p.problems.filter((x) => x.kind !== 'load' || x.where === url);
        p.hooks.allowed.clear();
        refuseAsks(p);
        p.said = null;
      }
      const loading = p.contents.isLoading();
      if (loading && !p.loading) p.failed = null;
      p.loading = loading;
      if (!loading && !p.failed) stopWatch(p);
      tell(p.workspaceId);
    },
    ask: (question) => ask(p, question),
    allowed: new Set(),
    downloadAllowed: (url) => p.downloads.delete(url),
    download: (url) => {
      p.downloads.add(url);
      p.contents.downloadURL(url);
    },
    savePathFor: (name) => {
      const dir = downloadsDir();
      const clean =
        String(name)
          .replace(/[/\\:\0]/g, '_')
          .slice(0, 150) || 'file';
      let file = path.join(dir, clean);
      for (let k = 2; fs.existsSync(file) && k < 1000; k += 1) {
        const ext = path.extname(clean);
        file = path.join(dir, `${clean.slice(0, clean.length - ext.length)} ${k}${ext}`);
      }
      return file;
    },
    downloaded: (state, name, file) => {
      p.saved = state === 'completed' ? { name, path: file } : null;
      if (state !== 'completed') p.said = `${name} was not saved.`;
      tell(p.workspaceId);
    },
    menu: (params) => {
      if (p.contents.isDestroyed()) return;
      const items = [
        { label: 'Point at something for the coding tool', click: () => onPoint?.(), enabled: Boolean(onPoint) },
        { type: 'separator' },
        { label: 'Back', enabled: p.contents.navigationHistory.canGoBack(), click: () => p.contents.navigationHistory.goBack() },
        { label: 'Forward', enabled: p.contents.navigationHistory.canGoForward(), click: () => p.contents.navigationHistory.goForward() },
        { label: 'Reload', click: () => p.contents.reload() },
        { type: 'separator' },
        ...(params?.linkURL
          ? [{ label: 'Open the link in your browser', click: () => openOutside(params.linkURL) }, { type: 'separator' }]
          : []),
        ...(params?.selectionText ? [{ role: 'copy' }] : []),
        ...(params?.isEditable ? [{ role: 'cut' }, { role: 'paste' }, { role: 'selectAll' }] : []),
        { label: 'Open in your browser', click: () => openOutside(p.url) },
      ];
      Menu.buildFromTemplate(items).popup({ window: win });
    },
    // a key pressed while the page has the keyboard: the app's own tab keys stay the app's
    key: (input) => {
      if (input.type !== 'keyDown') return false;
      const cmd = process.platform === 'darwin' ? input.meta : input.control;
      if (!cmd || input.alt) return false;
      const key = String(input.key || '').toLowerCase();
      if (key === 'l' && !input.shift) return (emit('browser:key', { id: p.id, key: 'address' }), true);
      if (key === 'w' && !input.shift) return (close(p.id), true);
      if (key === 'r' && !input.shift) return (p.contents.reload(), true);
      if (key === '[' && !input.shift) return (p.contents.navigationHistory.goBack(), true);
      if (key === ']' && !input.shift) return (p.contents.navigationHistory.goForward(), true);
      return false;
    },
  });

  /** A question for the person, answered in the pane (answer()), or no after a while. */
  function ask(p, { kind, words, yes, no }) {
    if (p.contents.isDestroyed()) return Promise.resolve(false);
    const id = `ask${(askN += 1)}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => answer(id, false), ASK_MS);
      timer.unref?.();
      pending.set(id, { page: p, resolve, timer });
      p.asks = [...p.asks, { id, kind, words, yes, no }];
      tell(p.workspaceId);
    });
  }
  function answer(id, yes) {
    const ask_ = pending.get(id);
    if (!ask_) return false;
    clearTimeout(ask_.timer);
    pending.delete(id);
    ask_.page.asks = ask_.page.asks.filter((a) => a.id !== id);
    tell(ask_.page.workspaceId);
    ask_.resolve(Boolean(yes));
    return true;
  }

  /** Opens an address in a page of the folder: the page that already shows it, else a new one. */
  function open(workspaceId, url) {
    const wanted = addressOf(url, origins());
    if (!wanted.url) throw new Error(wanted.refused);
    const had = [...pages.values()].find((p) => p.workspaceId === workspaceId && same(p.url, wanted.url));
    if (had) {
      if (had.failed) had.hooks.load(wanted.url);
      front.set(workspaceId, had.id);
      emit('browser:pages', { workspaceId, pages: list(workspaceId), opened: had.id, front: had.id });
      return describe(had);
    }
    const mine = [...pages.values()].filter((p) => p.workspaceId === workspaceId);
    if (mine.length >= MOST_PAGES) throw new Error(`${MOST_PAGES} pages of this folder are open already: close one first.`);
    const partition = partitionOf(workspaceId);
    guardSession(partition, { pageOf: (contentsId) => byContents.get(contentsId)?.hooks || null });
    const view = new WebContentsView({
      webPreferences: {
        partition,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        webviewTag: false,
        safeDialogs: true,
        spellcheck: false,
        disableHtmlFullscreenWindowResize: true,
      },
    });
    const contents = view.webContents;
    const p = {
      id: `page${(n += 1)}`,
      workspaceId,
      view,
      contents,
      asked: wanted.url,
      url: wanted.url,
      title: '',
      loading: true,
      failed: null,
      said: null,
      asks: [],
      problems: [],
      saved: null,
      zoom: 1,
      downloads: new Set(),
      watch: null,
      visible: false,
      hooks: null,
    };
    p.hooks = hooksOf(p);
    pages.set(p.id, p);
    byContents.set(contents.id, p);
    win.contentView.addChildView(view);
    view.setVisible(false);
    view.setBounds({ x: 0, y: 0, width: 0, height: 0 });
    guardPage(contents, p.hooks, { origins, openOutside });
    contents.on('destroyed', () => forget(p));
    contents.loadURL(wanted.url).catch(() => {});
    front.set(workspaceId, p.id);
    emit('browser:pages', { workspaceId, pages: list(workspaceId), opened: p.id, front: p.id });
    tell(workspaceId);
    return describe(p);
  }

  function forget(p) {
    if (!pages.has(p.id)) return;
    pages.delete(p.id);
    byContents.delete(p.contents.id);
    refuseAsks(p);
    stopWatch(p);
    if (front.get(p.workspaceId) === p.id) front.delete(p.workspaceId);
    try {
      win.contentView.removeChildView(p.view);
    } catch {
      /* the window is going */
    }
    tell(p.workspaceId);
  }
  function close(id) {
    const p = pages.get(id);
    if (!p) return false;
    forget(p);
    if (!p.contents.isDestroyed()) p.contents.close({ waitForBeforeUnload: false });
    return true;
  }

  win.on('closed', () => {
    for (const p of pages.values()) close(p.id);
  });
  win.webContents.on('did-start-loading', () => {
    for (const p of pages.values()) {
      p.view.setVisible(false);
      p.visible = false;
    }
  });
  const must = (id) => {
    const p = pages.get(String(id));
    if (!p || p.contents.isDestroyed()) throw new Error('That page is closed.');
    return p;
  };

  return {
    list,
    open,
    close,
    answer,
    describe: (id) => describe(must(id)),
    /** The web contents of a page, for the page editor (visual-editor.js) that puts its bridge into it. */
    contentsOf: (id) => must(id).contents,
    /** The person typed an address: loaded, or refused with the reason in the pane. */
    go(id, typed) {
      const p = must(id);
      const wanted = addressOf(typed, origins());
      if (!wanted.url) {
        p.said = wanted.refused;
        tell(p.workspaceId);
        return describe(p);
      }
      const d = decide(null, wanted.url, origins());
      if (d.action !== 'load') {
        p.said = d.words;
        tell(p.workspaceId);
        return describe(p);
      }
      p.asked = wanted.url;
      p.url = wanted.url;
      p.hooks.load(wanted.url);
      tell(p.workspaceId);
      return describe(p);
    },
    /** One of the buttons of the pane. */
    act(id, action) {
      const p = must(id);
      const history = p.contents.navigationHistory;
      switch (action) {
        case 'back':
          if (history.canGoBack()) history.goBack();
          break;
        case 'forward':
          if (history.canGoForward()) history.goForward();
          break;
        case 'reload':
        case 'try-again':
          p.failed = null;
          stopWatch(p);
          if (p.contents.getURL() && p.contents.getURL() !== 'about:blank') p.contents.reload();
          else p.hooks.load(p.url);
          break;
        case 'stop':
          p.contents.stop();
          break;
        case 'zoom-in':
        case 'zoom-out':
        case 'zoom-reset':
          p.zoom = nextZoom(p.zoom, action === 'zoom-in' ? 1 : action === 'zoom-out' ? -1 : 0);
          p.contents.setZoomFactor(p.zoom);
          break;
        case 'outside':
          openOutside(p.url);
          break;
        case 'clear-problems':
          p.problems = [];
          break;
        case 'forget-saved':
          p.saved = null;
          break;
        case 'focus':
          p.contents.focus();
          break;
        default:
          throw new Error('That is nothing the pane does.');
      }
      tell(p.workspaceId);
      return describe(p);
    },
    /**
     * Where the interface leaves room for a page, in its own pixels (`scale` turns them into the window's), or
     * null when nothing of it may show now. The page shown is the one in front of its folder.
     */
    bounds(id, rect, scale = 1) {
      const p = pages.get(String(id));
      if (!p || p.contents.isDestroyed()) return;
      const show = Boolean(rect && rect.width > 8 && rect.height > 8);
      if (show) {
        p.view.setBounds({
          x: Math.round(rect.x * scale),
          y: Math.round(rect.y * scale),
          width: Math.round(rect.width * scale),
          height: Math.round(rect.height * scale),
        });
        front.set(p.workspaceId, p.id);
      }
      if (show !== p.visible) {
        p.visible = show;
        p.view.setVisible(show);
      }
    },
    /** The page the interface draws for a folder (null: none, or none shown now). */
    frontOf(workspaceId) {
      const p = pages.get(front.get(workspaceId));
      return p && !p.contents.isDestroyed() ? p : null;
    },
    /** The page that is drawn in the window right now, if one is. */
    shownPage: () => [...pages.values()].find((p) => p.visible && !p.contents.isDestroyed()) || null,
    /** A picture of a page: what shows of it, or the whole of it (PNG, at most 1600 wide). */
    async capture(id, whole = false) {
      const p = must(id);
      let image = null;
      if (whole) {
        const dbg = p.contents.debugger;
        try {
          dbg.attach('1.3');
          const metrics = await dbg.sendCommand('Page.getLayoutMetrics');
          const size = metrics.cssContentSize || metrics.contentSize;
          const { data } = await dbg.sendCommand('Page.captureScreenshot', {
            format: 'png',
            captureBeyondViewport: true,
            clip: { x: 0, y: 0, width: Math.ceil(size.width), height: Math.min(Math.ceil(size.height), 12000), scale: 1 },
          });
          image = nativeImage.createFromBuffer(Buffer.from(data, 'base64'));
        } catch {
          image = null;
        } finally {
          try {
            dbg.detach();
          } catch {
            /* was not attached */
          }
        }
      }
      if (!image || image.isEmpty()) image = await p.contents.capturePage();
      if (!image || image.isEmpty()) throw new Error('The page could not be pictured. Is it shown?');
      const sized = image.getSize().width > MOST_PICTURE_WIDTH ? image.resize({ width: MOST_PICTURE_WIDTH }) : image;
      return sized.toPNG();
    },
    /**
     * Lets the person choose one part of the page (point.js): answers its facts with a picture of it, or null when
     * nothing was chosen.
     */
    async point(id) {
      const p = must(id);
      p.contents.focus();
      const facts = factsOf(await p.contents.executeJavaScript(pickScript(), true).catch(() => null));
      if (!facts || p.contents.isDestroyed()) return null;
      const { width, height } = p.view.getBounds();
      const clip = clipOf(facts.rect, { width, height });
      let picture = null;
      if (clip) {
        const image = await p.contents.capturePage(clip).catch(() => null);
        if (image && !image.isEmpty())
          picture = (image.getSize().width > MOST_PICTURE_WIDTH ? image.resize({ width: MOST_PICTURE_WIDTH }) : image).toPNG();
      }
      return { facts, picture, workspaceId: p.workspaceId };
    },
    /** Whether a page is asking the person to choose a part of it right now. */
    pointing: async (id) => {
      const p = pages.get(String(id));
      if (!p || p.contents.isDestroyed()) return false;
      return Boolean(await p.contents.executeJavaScript("Boolean(document.querySelector('[data-orkosi-point]'))").catch(() => false));
    },
    /** Every page of a folder that is gone. */
    closeAll(workspaceId) {
      for (const p of [...pages.values()]) if (p.workspaceId === workspaceId) close(p.id);
    },
  };
}

module.exports = { createBrowserPane, MOST_PAGES };
