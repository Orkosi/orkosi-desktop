'use strict';

/**
 * agent-hooks.js — a coding tool tells the app what it is doing, instead of the app guessing from a quiet screen.
 *
 * Claude Code runs a command of the person's settings at the moments of a session ("hooks"). The app gives each
 * session it starts one extra settings file (never the person's own: `claude --settings <file>`), whose hooks run
 * a three-line script that posts the event to this app on the loopback address. The terminal it came from is named
 * by the environment of that terminal, and the post carries a token only this run of the app knows.
 *
 * The way a hook event reads as a state (working, asks for the person, finished) follows Orca's table
 * (https://github.com/stablyai/orca, src/shared/agent-hook-listener, MIT License, Copyright (c) 2026 Lovecast Inc.).
 */

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');

/** The moments of a Claude Code session the app listens to. */
const CLAUDE_EVENTS = Object.freeze([
  'SessionStart',
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'PermissionRequest',
  'Notification',
  'Stop',
  'SessionEnd',
]);
const WITH_MATCHER = new Set(['PreToolUse', 'PostToolUse', 'PermissionRequest']);
const MAX_BODY = 256 * 1024;

// The script never holds the tool back: half a second to reach the app, and it ends well whatever happened.
const HOOK_SCRIPT = `#!/bin/sh
# Orkosi for desktop: tells the app what the coding tool in this terminal is doing. Safe to delete.
[ -n "$ORKOSI_HOOK_PORT" ] || exit 0
curl -s -o /dev/null --connect-timeout 0.5 --max-time 1.5 -X POST \\
  -H "Content-Type: application/json" -H "Authorization: Bearer $ORKOSI_HOOK_TOKEN" \\
  -H "X-Orkosi-Terminal: $ORKOSI_TERMINAL_ID" --data-binary "\${1:-@-}" \\
  "http://127.0.0.1:$ORKOSI_HOOK_PORT/hook" 2>/dev/null
exit 0
`;

/**
 * Writes the script and the settings file into the app's own data folder.
 * @param {string} dir @returns {{ script: string, claudeSettings: string }}
 */
function installHookFiles(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const script = path.join(dir, 'agent-hook.sh');
  fs.writeFileSync(script, HOOK_SCRIPT, { mode: 0o700 });
  fs.chmodSync(script, 0o700);
  const command = `sh ${JSON.stringify(script)}`;
  const hooks = Object.fromEntries(
    CLAUDE_EVENTS.map((name) => [
      name,
      [{ ...(WITH_MATCHER.has(name) ? { matcher: '*' } : {}), hooks: [{ type: 'command', command, timeout: 5 }] }],
    ]),
  );
  const claudeSettings = path.join(dir, 'claude-hooks.json');
  fs.writeFileSync(claudeSettings, `${JSON.stringify({ hooks }, null, 2)}\n`, { mode: 0o600 });
  return { script, claudeSettings };
}

/**
 * What one event says about the session.
 * @param {any} payload the JSON a hook was given
 * @returns {{ activity: 'working'|'waiting'|'idle'|null, why: 'asks'|'done'|null, sessionId: string|null, partial?: boolean }}
 */
function statusOf(payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const sessionId = typeof p.session_id === 'string' && /^[\w-]{6,80}$/.test(p.session_id) ? p.session_id : null;
  const name = p.hook_event_name || p.type || '';
  const say = (activity, why = null) => ({ activity, why, sessionId });
  switch (name) {
    case 'UserPromptSubmit':
    case 'PostToolUse':
      return say('working');
    case 'PreToolUse':
      // a question to the person is a tool too: the session waits on its answer
      return p.tool_name === 'AskUserQuestion' ? say('waiting', 'asks') : say('working');
    case 'PermissionRequest':
      return say('waiting', 'asks');
    case 'Notification':
      // Claude Code also says here that it has been idle ("Claude is waiting for your input", a minute after a turn
      // that is finished): that is no request. Only a request for the person changes the state
      if (p.notification_type === 'idle_prompt' || /waiting for your input|has been idle/i.test(String(p.message || ''))) return say(null);
      return /permission|approv|needs your|waiting for your/i.test(`${p.notification_type || ''} ${p.message || ''}`)
        ? say('waiting', 'asks')
        : say(null);
    case 'Stop':
      return say('waiting', 'done');
    case 'agent-turn-complete':
      // Codex's notice of a finished turn is the only moment it reports this way: the rest of its state is still
      // read from its own output (term-signals.js), so this report does not take the terminal over
      return { ...say('waiting', 'done'), partial: true };
    case 'SessionEnd':
      return say('idle');
    default:
      return say(null); // SessionStart and anything newer: only the session's id is read
  }
}

/**
 * The listener the script posts to. Loopback only, one token per run of the app.
 * @param {{ onEvent: (terminalId: string, payload: any) => void,
 *   onAsk?: null | ((terminalId: string, args: string[]) => Promise<{ ok: boolean, text: string }>) }} deps
 * @returns {Promise<{ port: number, token: string, close: () => void }>}
 */
function createHookServer({ onEvent, onAsk = null, port = 0, token = crypto.randomBytes(24).toString('hex') }) {
  const server = http.createServer((req, res) => {
    const end = (status) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end('{}');
    };
    const terminalId = String(req.headers['x-orkosi-terminal'] || '');
    const asks = req.url === '/do' && Boolean(onAsk); // the command of a terminal (orchestrate.js), answered in words
    if (req.method !== 'POST' || (req.url !== '/hook' && !asks)) return end(404);
    if (req.headers.authorization !== `Bearer ${token}` || !/^[\w-]{8,64}$/.test(terminalId)) return end(403);
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) req.destroy();
      else chunks.push(chunk);
    });
    req.on('end', () => {
      if (asks) {
        const said = (status, text) => {
          res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end(text);
        };
        const args = new URLSearchParams(Buffer.concat(chunks).toString('utf8')).getAll('a');
        Promise.resolve()
          .then(() => onAsk(terminalId, args))
          .then((answer) => said(answer?.ok ? 200 : 400, String(answer?.text || '')))
          .catch((err) => said(500, String(err?.message || err)));
        return;
      }
      end(200); // the tool is answered before anything is done with the event
      try {
        onEvent(terminalId, JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        /* not an event */
      }
    });
    req.on('error', () => {});
    return undefined;
  });
  // `port` and `token` are the ones of the last run when the app has them: a terminal that outlived the app
  // (pty-host.js) still holds them in its environment, so its tool's reports arrive again. A port somebody else
  // took meanwhile is replaced by a free one.
  return new Promise((resolve, reject) => {
    const listen = (wanted) => {
      server.once('error', (err) => {
        if (wanted && /** @type {any} */ (err).code === 'EADDRINUSE') listen(0);
        else reject(err);
      });
      server.listen(wanted, '127.0.0.1', () => {
        server.removeAllListeners('error');
        server.on('error', () => {});
        server.unref();
        resolve({ port: /** @type {any} */ (server.address()).port, token, close: () => server.close() });
      });
    };
    listen(Number(port) > 0 ? Number(port) : 0);
  });
}

module.exports = { CLAUDE_EVENTS, installHookFiles, statusOf, createHookServer };
