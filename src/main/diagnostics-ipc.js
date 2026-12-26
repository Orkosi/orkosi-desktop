'use strict';

/**
 * diagnostics-ipc.js — what the window may ask about the log kept on this computer (diagnostics.js): how big it is
 * and what it last said, the export as one zip the person saves where they choose, a line of its own errors, the
 * notice of the last crash put away, the folder of the log shown, the log emptied. Registered from ipc.js with one
 * line.
 */

const path = require('node:path');

/** `Orkosi-diagnostics-2026-12-26-1432.zip` */
const exportName = (at = new Date()) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `Orkosi-diagnostics-${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}-${pad(at.getHours())}${pad(at.getMinutes())}.zip`;
};

/**
 * @param {{ handle: (channel: string, fn: (...args: any[]) => any) => void, ctx: any }} deps
 *   `ctx`: the wiring of index.js (diagnostics, window, dialog, shell, app)
 */
function registerDiagnosticsIpc({ handle, ctx }) {
  const { diagnostics, window: main, dialog, shell, app } = ctx;
  handle('diag:state', () => diagnostics.state());
  handle('diag:log', (line) => diagnostics.fromWindow(line && typeof line === 'object' ? line : {}));
  handle('diag:dismiss', () => {
    diagnostics.dismissCrash();
    return diagnostics.state();
  });
  handle('diag:clear', () => {
    diagnostics.clear();
    return diagnostics.state();
  });
  handle('diag:reveal', () => {
    // the folder of the log, in the system's own file browser (made first, so there is always something to show)
    require('node:fs').mkdirSync(diagnostics.folder, { recursive: true });
    return shell.openPath(diagnostics.folder);
  });
  /** The zip, saved where the person chooses; null when they choose nothing. */
  handle('diag:export', async () => {
    const downloads = (() => {
      try {
        return app.getPath('downloads');
      } catch {
        return app.getPath('home');
      }
    })();
    const picked = await dialog.showSaveDialog(main.win, {
      title: 'Export diagnostics',
      defaultPath: path.join(downloads, exportName()),
      filters: [{ name: 'Zip file', extensions: ['zip'] }],
    });
    if (picked.canceled || !picked.filePath) return null;
    const file = picked.filePath.toLowerCase().endsWith('.zip') ? picked.filePath : `${picked.filePath}.zip`;
    return diagnostics.exportTo(file);
  });
}

module.exports = { registerDiagnosticsIpc, exportName };
