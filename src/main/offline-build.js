'use strict';

const { randomUUID } = require('node:crypto');

// A fixed offline text builder. No executable, URL, script or paths supplied
// by a project. No preload, IPC bridge or service credentials. This is not a
// way to run native tools. Main process owns the session and snapshot.
async function offlineBuild({ BrowserWindow, session, lease, operation, snapshot, inspect }) {
  if (snapshot?.allowed !== true) throw Error('Verified project snapshot required.');
  let window;
  try {
    return await lease.run(operation, async (valid) => {
      valid();
      const partition = 'offline-' + randomUUID();
      const isolated = session.fromPartition(partition, { cache: false });
      isolated.setPermissionCheckHandler(() => false);
      isolated.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
      isolated.on('will-download', (event) => event.preventDefault());
      isolated.webRequest.onBeforeRequest((request, answer) => answer({ cancel: !request.url.startsWith('data:') }));
      window = new BrowserWindow({
        show: false,
        webPreferences: {
          session: isolated,
          sandbox: true,
          nodeIntegration: false,
          contextIsolation: true,
          webSecurity: true,
          devTools: false,
          webviewTag: false,
          disableDialogs: true,
        },
      });
      const page = window.webContents;
      page.setWindowOpenHandler(() => ({ action: 'deny' }));
      page.on('will-navigate', (event) => event.preventDefault());
      page.on('will-attach-webview', (event) => event.preventDefault());
      const html = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'">`;
      await page.loadURL('data:text/html,' + encodeURIComponent(html));
      const pid = page.getOSProcessId();
      if (!pid || pid === process.pid || (await inspect(pid)) !== true) throw Error('Worker containment unverified.');
      valid();
      const { text, revision } = snapshot.access({ op: 'read', path: 'index.html' });
      if (typeof text !== 'string') throw Error('Expected project text.');
      if (pid !== page.getOSProcessId()) throw Error('Worker replaced.');
      // Only a string literal crosses into the fixed program. The result remains
      // plain text pending review. Never navigate to or evaluate the result.
      const output = await page.executeJavaScript(`(()=>{
 if(typeof process!=="undefined"||typeof require!=="undefined"||typeof desktop!=="undefined"||window.opener)throw Error('Unexpected worker bridge')
 const title=document.createElement('h1')
 title.textContent=${JSON.stringify(text)}
 return '<!doctype html>'+title.outerHTML
 })()`);
      valid();
      if (pid !== page.getOSProcessId()) throw Error('Worker replaced.');
      snapshot.access({ op: 'replace', path: 'index.html', base: revision, text: output });
      return output;
    });
  } finally {
    snapshot?.close?.();
    if (window && !window.isDestroyed()) window.destroy();
  }
}
module.exports = { offlineBuild };
