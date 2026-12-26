/**
 * stand-in-sockets.mjs — the live sockets of the stand-in Orkosi (test/e2e/stand-in.mjs): `/ws`, `/ws/tasks/<workspace>`
 * and `/ws/messaging`, as the real service has them (backend/websocket/server.js, tasks.js, messaging.js). A plain
 * WebSocket server over the stand-in's own http server, so the run adds no package: the handshake, text frames,
 * ping, pong and close of RFC 6455, and nothing more.
 *
 * The session is read where the real server reads it: the first entry of `Sec-WebSocket-Protocol` (the way the
 * phone and the app connect); a token the stand-in does not know is refused with 401 before any handshake, and a
 * tasks socket asked for another workspace than the token's is closed with 1008 right after it, as the real one is.
 *
 * What a run drives: `push(path, frame, { tenant, userId })` sends a frame to the sockets of one workspace (and one
 * person); `down()` cuts every socket without a word and refuses every new one (a server that fell over) until
 * `up()`; `sockets()` lists what is open; `closed` says which socket ended and who ended it; `refused` counts the
 * connections refused.
 */
import crypto from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const TEXT = 1;
const CLOSE = 8;
const PING = 9;
const PONG = 10;

/** One frame from the server: never masked. */
function encode(opcode, payload = Buffer.alloc(0)) {
  const len = payload.length;
  let head;
  if (len < 126) head = Buffer.from([0x80 | opcode, len]);
  else if (len < 65536) {
    head = Buffer.alloc(4);
    head[0] = 0x80 | opcode;
    head[1] = 126;
    head.writeUInt16BE(len, 2);
  } else {
    head = Buffer.alloc(10);
    head[0] = 0x80 | opcode;
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([head, payload]);
}

/** The whole frames at the front of what a client sent, and what is left of a frame still on its way. */
function decode(buf) {
  const frames = [];
  let at = 0;
  for (;;) {
    if (buf.length - at < 2) break;
    const opcode = buf[at] & 0x0f;
    const masked = Boolean(buf[at + 1] & 0x80);
    let len = buf[at + 1] & 0x7f;
    let offset = at + 2;
    if (len === 126) {
      if (buf.length - at < 4) break;
      len = buf.readUInt16BE(at + 2);
      offset = at + 4;
    } else if (len === 127) {
      if (buf.length - at < 10) break;
      len = Number(buf.readBigUInt64BE(at + 2));
      offset = at + 10;
    }
    const maskAt = offset;
    if (masked) offset += 4;
    if (buf.length < offset + len) break;
    const payload = Buffer.from(buf.subarray(offset, offset + len));
    if (masked) for (let i = 0; i < len; i += 1) payload[i] ^= buf[maskAt + (i % 4)];
    frames.push({ opcode, payload });
    at = offset + len;
  }
  return { frames, rest: buf.subarray(at) };
}

const refuse = (socket, status, words) => {
  if (socket.writable) socket.write(`HTTP/1.1 ${status} ${words}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
};

/**
 * @param {import('node:http').Server} server
 * @param {{
 *   identity: (token: string) => { userId: string, tenant: string }|null,
 *   snapshot: (tenant: string) => any,
 *   unread: (who: { userId: string, tenant: string }) => number,
 * }} deps
 */
export function attachSockets(server, { identity, snapshot, unread }) {
  const open = new Set();
  const closed = [];
  let down = false;
  const live = { refused: 0 };

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://x');
    const offered = String(req.headers['sec-websocket-protocol'] || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const key = req.headers['sec-websocket-key'];
    const path = url.pathname;
    const tasksOf = /^\/ws\/tasks\/(.+)$/.exec(path);
    if (!key || !(path === '/ws' || path === '/ws/messaging' || tasksOf)) return refuse(socket, 404, 'Not Found');
    if (down) {
      live.refused += 1;
      return refuse(socket, 503, 'Service Unavailable');
    }
    const token = offered[0] || null;
    const who = token ? identity(token) : null;
    if (!who) {
      live.refused += 1;
      return refuse(socket, 401, 'Unauthorized');
    }
    const accept = crypto.createHash('sha1').update(`${key}${GUID}`).digest('base64');
    socket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        `Sec-WebSocket-Protocol: ${token}`,
        '',
        '',
      ].join('\r\n'),
    );
    const one = {
      path,
      token,
      tenant: who.tenant,
      userId: String(who.userId),
      subscriptions: new Set(),
      closed: false,
      by: null,
      /** Sends one frame; false once the socket is gone. */
      send(frame) {
        if (one.closed || socket.destroyed) return false;
        socket.write(encode(TEXT, Buffer.from(JSON.stringify(frame))));
        return true;
      },
      /** Ends it as the server would: a close frame, then the connection. */
      close(code = 1000, reason = '') {
        if (one.closed) return;
        one.by = one.by || 'server';
        const body = Buffer.alloc(2 + Buffer.byteLength(reason));
        body.writeUInt16BE(code, 0);
        body.write(reason, 2);
        if (!socket.destroyed) socket.write(encode(CLOSE, body));
        socket.end();
      },
      /** Cuts it without a word, as a server that fell over does. */
      cut() {
        one.by = one.by || 'server';
        socket.destroy();
      },
    };
    const end = (by) => {
      if (one.closed) return;
      one.closed = true;
      one.by = one.by || by;
      open.delete(one);
      closed.push({ path: one.path, tenant: one.tenant, userId: one.userId, by: one.by });
    };
    open.add(one);
    socket.on('close', () => end('client'));
    socket.on('error', () => end('client'));
    let kept = Buffer.alloc(0);
    const heard = (chunk) => {
      kept = Buffer.concat([kept, chunk]);
      const { frames, rest } = decode(kept);
      kept = Buffer.from(rest);
      for (const frame of frames) {
        if (frame.opcode === CLOSE) {
          one.by = 'client';
          if (!socket.destroyed) socket.write(encode(CLOSE, frame.payload.subarray(0, 2)));
          socket.end();
          return;
        }
        if (frame.opcode === PING) {
          if (!socket.destroyed) socket.write(encode(PONG, frame.payload));
          continue;
        }
        if (frame.opcode !== TEXT) continue;
        let msg;
        try {
          msg = JSON.parse(frame.payload.toString('utf8'));
        } catch {
          continue;
        }
        if (msg?.type === 'ping') one.send({ type: 'pong' });
        else if (path === '/ws' && msg?.type === 'subscribe' && msg.topic === 'notification:unread_count')
          one.send({ type: 'notification:unread_count', count: unread(who) });
        else if (path === '/ws/messaging' && msg?.type === 'subscribe' && msg.conversation_id) {
          one.subscriptions.add(String(msg.conversation_id));
          one.send({ type: 'subscribed', conversation_id: msg.conversation_id });
        } else if (path === '/ws/messaging' && msg?.type === 'unsubscribe' && msg.conversation_id)
          one.subscriptions.delete(String(msg.conversation_id));
      }
    };
    if (head?.length) heard(head);
    socket.on('data', heard);
    // the real tasks socket checks the workspace of the address against the token's, after the handshake
    if (tasksOf && decodeURIComponent(tasksOf[1]) !== who.tenant) return one.close(1008, 'Tenant mismatch');
    if (tasksOf) one.send({ type: 'task_feed', data: snapshot(who.tenant), timestamp: new Date().toISOString() });
    if (path === '/ws/messaging') one.send({ type: 'hello', actor: { kind: 'user', user_id: Number(who.userId) } });
    return undefined;
  });

  return Object.assign(live, {
    closed,
    /** The sockets open now: `{ path, tenant, userId, token, send, close }`. */
    sockets: () => [...open],
    /**
     * One frame to the sockets of a path, for one workspace (and one person when named).
     * @returns {number} how many were reached
     */
    push(path, frame, { tenant, userId = null } = {}) {
      let sent = 0;
      for (const one of open) {
        if (one.path !== path || one.tenant !== String(tenant)) continue;
        if (userId !== null && one.userId !== String(userId)) continue;
        if (one.send(frame)) sent += 1;
      }
      return sent;
    },
    /** The server falls over: every socket is cut without a word, and nothing connects until `up()`. */
    down() {
      down = true;
      for (const one of [...open]) one.cut();
    },
    up() {
      down = false;
    },
    isDown: () => down,
  });
}
