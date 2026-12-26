'use strict';

/**
 * visual-editor-ipc.js — what the window may ask of the page editor (visual-editor.js): a product's page opened in
 * the pane and held, the tool it works with, a kept change put on it again or taken back, and the page let go.
 * The pane's own requests (`browser:act` for back, forward and reload; `browser:bounds` for where the page is
 * drawn) serve the page editor as they serve every page of the pane.
 */

const { createVisualEditor } = require('./visual-editor');

/**
 * @param {{ handle: (channel: string, fn: (...args: any[]) => any) => void, pane: any, main: { send: (channel: string, payload: any) => void } }} deps
 */
function registerVisualEditorIpc({ handle, pane, main }) {
  const editor = createVisualEditor({ pane, emit: (channel, payload) => main.send(channel, payload) });
  handle('visual:open', ({ appId, url }) => editor.open(String(appId || ''), String(url || '')));
  handle('visual:tool', ({ id, tool }) => editor.tool(String(id), String(tool || 'off')));
  handle('visual:apply', ({ id, change, revert }) => editor.apply(String(id), change, Boolean(revert)));
  handle('visual:close', ({ id }) => editor.close(String(id)));
  return editor;
}

module.exports = { registerVisualEditorIpc };
