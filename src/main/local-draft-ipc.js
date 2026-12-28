'use strict';

const { compose, types } = require('./local-draft');

async function pdf(text) {
  const { BrowserWindow } = require('electron');
  const win = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, javascript: false, contextIsolation: true, nodeIntegration: false },
  });
  try {
    const escaped = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    const page = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>@page{margin:22mm}body{font:12pt/1.5 system-ui;color:#162238;white-space:pre-wrap;overflow-wrap:anywhere}body::first-line{font-weight:bold;font-size:16pt}</style><body>${escaped}</body>`;
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(page));
    return await win.webContents.printToPDF({ pageSize: 'A4' });
  } finally {
    win.destroy();
  }
}

function registerLocalDraft({ handle, session, env, saveAs, turn, fetch, port = process.env.ORKOSI_DESKTOP_DRAFT_PORT }) {
  const enabled = () =>
    (env().id === 'dev' || (env().id === 'custom' && /^http:\/\/127\.0\.0\.1:\d+$/.test(env().origin))) &&
    /^\d{4,5}$/.test(port) &&
    Number(port) >= 1024 &&
    Number(port) <= 65535 &&
    session.signedIn();
  handle('draft:available', () => enabled());
  let busy = false;
  handle('draft:save', async (id) => {
    if (!enabled() || !Number.isSafeInteger(id) || id < 1 || busy) throw new Error('Local drafting is unavailable.');
    busy = true;
    const generation = turn(),
      origin = env().origin;
    const current = () => {
      if (!enabled() || turn() !== generation || origin !== env().origin) throw new Error('The active workspace changed.');
    };
    try {
      const body = await session.request({ method: 'GET', path: '/tasks/' + id });
      const task = body?.task || body?.data?.task || body?.data || body;
      current();
      if (Number(task?.id) !== id || !types.has(task?.output_type)) throw new Error('Choose a document task.');
      const text = await compose(task, async (instruction, ask, json) => {
        const model = 'local/qwen-coder';
        const response = await fetch('http://127.0.0.1:' + port + '/v1/chat/completions', {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(90000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: instruction },
              { role: 'user', content: ask },
            ],
            temperature: 0.4,
            seed: 287,
            max_tokens: 600,
            ...(json ? { response_format: { type: 'json_object' } } : {}),
          }),
        });
        if (!response.ok) throw new Error('The local model did not respond.');
        const reply = await response.json();
        const choice = reply?.choices?.[0];
        if (reply.model !== model || choice?.finish_reason !== 'stop' || typeof choice.message?.content !== 'string')
          throw new Error('The local model did not finish the draft.');
        return choice.message.content;
      });
      current();
      const ext =
        task.output_type === 'data'
          ? /\bjson\b/i.test(task.title + ' ' + task.description)
            ? 'json'
            : 'csv'
          : ['report', 'pdf'].includes(task.output_type)
            ? 'pdf'
            : 'md';
      const data = ext === 'pdf' ? await pdf(text) : Buffer.from(text);
      current();
      const path = await saveAs('draft-' + id + '.' + ext, data);
      return { saved: Boolean(path) };
    } finally {
      busy = false;
    }
  });
}
module.exports = { registerLocalDraft };
