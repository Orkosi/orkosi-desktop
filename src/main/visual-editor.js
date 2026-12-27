'use strict';

/**
 * visual-editor.js — the page editor's hold on a page of the browser pane: the person's own product site, shown in
 * the pane (browser-pane.js), with the bridge of visual-bridge.js put into it so a text can be clicked and changed
 * in place. The saving itself is the interface's: it sends the change to Orkosi's own routes (the ones the website's
 * editor uses) and tells the page to put it on again or take it back.
 *
 * A page the editor holds is read for the bridge's console lines, which become `visual:event` messages to the
 * interface ({ id, event }); after every load of the page the bridge is put in again and the tool set as it was.
 * Nothing of the page is read but what the bridge says of the element the person clicked.
 */

const { bridgeScript, eventOf, TOOLS } = require('./visual-bridge');

/** The pane's name for the pages of one product: a folder of its own, apart from every folder of work. */
const siteOf = (appId) => `site-${String(appId)}`;
const APP_ID = /^[A-Za-z0-9_-]{1,80}$/;

/**
 * @param {{ pane: { open: (workspaceId: string, url: string) => any, contentsOf: (id: string) => import('electron').WebContents, close: (id: string) => boolean },
 *   emit: (channel: string, payload: any) => void }} deps
 */
function createVisualEditor({ pane, emit }) {
  /** @type {Map<string, { tool: string, contents: import('electron').WebContents, off: () => void }>} */
  const held = new Map();

  const inject = async (id) => {
    const h = held.get(id);
    if (!h || h.contents.isDestroyed()) return false;
    await h.contents.executeJavaScript(bridgeScript(), true).catch(() => null);
    if (h.tool !== 'off')
      await h.contents
        .executeJavaScript(`window.__orkosiVisual && window.__orkosiVisual.setTool(${JSON.stringify(h.tool)})`, true)
        .catch(() => null);
    return true;
  };

  /** Holds a page: its console is read for the bridge from now on, and the bridge is put in after each load. */
  function hold(id) {
    if (held.has(id)) return;
    const contents = pane.contentsOf(id);
    const onConsole = (event, _level, message) => {
      const text = typeof event?.message === 'string' ? event.message : message;
      const said = eventOf(text);
      if (!said) return;
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      emit('visual:event', { id, event: said });
    };
    const onLoad = () => {
      inject(id);
    };
    const onGone = () => release(id);
    contents.on('console-message', onConsole);
    contents.on('did-finish-load', onLoad);
    contents.once('destroyed', onGone);
    held.set(id, {
      tool: 'off',
      contents,
      off: () => {
        if (contents.isDestroyed()) return;
        contents.off('console-message', onConsole);
        contents.off('did-finish-load', onLoad);
        contents.off('destroyed', onGone);
      },
    });
    if (!contents.isLoading()) inject(id);
  }

  function release(id) {
    const h = held.get(id);
    if (!h) return;
    h.off();
    held.delete(id);
  }

  return {
    siteOf,
    /** Opens the product's page in the pane (the one that already shows it, else a new one) and holds it. */
    open(appId, url) {
      if (!APP_ID.test(String(appId))) throw new Error('This product has no page to edit yet.');
      const page = pane.open(siteOf(appId), String(url || ''));
      hold(page.id);
      return page;
    },
    /** The tool the page works with: off, select or text. */
    async tool(id, tool) {
      const h = held.get(String(id));
      if (!h || h.contents.isDestroyed()) throw new Error('That page is closed.');
      h.tool = TOOLS.includes(tool) ? tool : 'off';
      await h.contents.executeJavaScript(`Boolean(window.__orkosiVisual)`, true).then(
        (there) =>
          there ? h.contents.executeJavaScript(`window.__orkosiVisual.setTool(${JSON.stringify(h.tool)})`, true) : inject(String(id)),
        () => null,
      );
      return h.tool;
    },
    /** Puts a kept text change on the page again, or takes it back (`revert`): whether the element was found. */
    async apply(id, change, revert = false) {
      const h = held.get(String(id));
      if (!h || h.contents.isDestroyed()) throw new Error('That page is closed.');
      if (!change || change.kind !== 'text' || !change.locator) return false;
      const safe = { kind: 'text', locator: change.locator, old: String(change.old ?? ''), new: String(change.new ?? '') };
      return Boolean(
        await h.contents
          .executeJavaScript(
            `window.__orkosiVisual ? window.__orkosiVisual.apply(${JSON.stringify(safe)}, ${revert ? 'true' : 'false'}) : false`,
            true,
          )
          .catch(() => false),
      );
    },
    /** Lets the page go: the pane closes it. */
    close(id) {
      release(String(id));
      return pane.close(String(id));
    },
    held: () => [...held.keys()],
  };
}

module.exports = { createVisualEditor, siteOf };
