'use strict';

const { setTimeout: sleep } = require('node:timers/promises');

// ssh can still be connecting when a person opens its port. Retry only a refused initial navigation,
// and only while this terminal owns the forward and this preview still shows the requested address.
async function loadForwardedPreview(win, url, forwarding, pause = sleep) {
  for (const delay of [150, 300, 600, 1200, 2400, 0]) {
    try {
      await win.loadURL(url);
      return;
    } catch (error) {
      if (!delay || error.code !== 'ERR_CONNECTION_REFUSED' || error.url !== url) return;
      await pause(delay);
      if (win.isDestroyed() || win.webContents.isLoadingMainFrame() || win.webContents.getURL() !== url || !forwarding()) return;
    }
  }
}

module.exports = { loadForwardedPreview };
