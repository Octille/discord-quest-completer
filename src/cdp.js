
import * as http from 'node:http';
import * as net  from 'node:net';
import * as crypto from 'node:crypto';


const CANDIDATE_PORTS = [1337, 1338, 1339, 8080, 9222, 9229];


export async function findDiscordDebugPort() {
  for (const port of CANDIDATE_PORTS) {
    try {
      const data = await httpGet(`http://127.0.0.1:${port}/json/version`, 800);
      const json = JSON.parse(data);
      if (json?.Browser?.toLowerCase().includes('electron') || json?.webSocketDebuggerUrl) {
        return port;
      }
    } catch {}
  }
  return null;
}


export async function listTargets(port) {
  const data = await httpGet(`http://127.0.0.1:${port}/json/list`, 2000);
  return JSON.parse(data);
}


export function pickTarget(targets) {
  const scored = targets
    .filter(t => t.type === 'page' && t.webSocketDebuggerUrl)
    .map(t => {
      const url   = (t.url   || '').toLowerCase();
      const title = (t.title || '').toLowerCase();
      let score = 0;
      if (url.includes('discord.com') || url.includes('discordapp.com')) score += 10;
      if (title.includes('discord'))  score += 5;
      if (url.includes('app'))        score += 3;
      if (url.includes('devtools'))   score -= 20;
      if (url.includes('splash'))     score -= 5;
      if (url.includes('about:blank'))score -= 3;
      return { target: t, score };
    })
    .sort((a, b) => b.score - a.score);

  return scored[0]?.target || null;
}


class NodeWebSocket {
  constructor(url) {
    this.url      = url;
    this._socket  = null;
    this._buf     = Buffer.alloc(0);
    this._open    = false;
    this._closed  = false;

    this._onopen    = null;
    this._onerror   = null;
    this._onclose   = null;
    this._onmessage = null;
  }


  addEventListener(type, fn) {
    if (type === 'open')    this._onopen    = fn;
    if (type === 'error')   this._onerror   = fn;
    if (type === 'close')   this._onclose   = fn;
    if (type === 'message') this._onmessage = fn;
  }

  connect() {
    return new Promise((resolve, reject) => {
      const parsed = new URL(this.url);
      const host   = parsed.hostname;
      const port   = Number(parsed.port) || 80;
      const path   = parsed.pathname + (parsed.search || '');
      const key    = crypto.randomBytes(16).toString('base64');

      const socket = net.createConnection({ host, port }, () => {
        const upgrade = [
          `GET ${path} HTTP/1.1`,
          `Host: ${host}:${port}`,
          `Upgrade: websocket`,
          `Connection: Upgrade`,
          `Sec-WebSocket-Key: ${key}`,
          `Sec-WebSocket-Version: 13`,
          '', '',
        ].join('\r\n');
        socket.write(upgrade);
      });

      this._socket = socket;

      socket.once('error', err => {
        if (!this._open) {
          reject(err);
          if (this._onerror) this._onerror({ message: err.message });
        }
      });

      let headerDone = false;
      let headerBuf  = '';

      socket.on('data', chunk => {
        if (!headerDone) {
          headerBuf += chunk.toString('binary');
          const sep = headerBuf.indexOf('\r\n\r\n');
          if (sep === -1) return;

          if (!headerBuf.startsWith('HTTP/1.1 101')) {
            const line = headerBuf.split('\r\n')[0];
            socket.destroy();
            reject(new Error(`WebSocket upgrade failed: ${line}`));
            return;
          }

          headerDone  = true;
          this._open  = true;
          resolve();
          if (this._onopen) this._onopen({});

         
          const rest = sep + 4;
          if (rest < headerBuf.length) {
            const extra = Buffer.from(headerBuf.slice(rest), 'binary');
            this._buf = extra;
            this._parseFrames();
          }
        } else {
          this._buf = Buffer.concat([this._buf, chunk]);
          this._parseFrames();
        }
      });

      socket.once('close', () => {
        this._closed = true;
        if (this._onclose) this._onclose({});
      });
    });
  }

  _parseFrames() {
    // TCP chunks can split a WebSocket frame, so wait until the whole frame is buffered.
    while (this._buf.length >= 2) {
      const b0 = this._buf[0];
      const b1 = this._buf[1];
     
      const opcode  = b0 & 0x0f;
      const masked   = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset     = 2;

      if (payloadLen === 126) {
        if (this._buf.length < 4) return;
        payloadLen = this._buf.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this._buf.length < 10) return;
       
        payloadLen = this._buf.readUInt32BE(6);
        offset = 10;
      }

      const maskLen  = masked ? 4 : 0;
      const totalLen = offset + maskLen + payloadLen;
      if (this._buf.length < totalLen) return;

      const payload = this._buf.slice(offset + maskLen, totalLen);

      if (masked) {
        const mask = this._buf.slice(offset, offset + 4);
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
      }

      this._buf = this._buf.slice(totalLen);

      if (opcode === 0x8) { 
        this._socket.destroy();
        return;
      }
      if (opcode === 0x9) { 
        this._sendFrame(0xa, Buffer.alloc(0));
        continue;
      }
      if (opcode === 0x1 || opcode === 0x2) { // text or binary
        if (this._onmessage) this._onmessage({ data: payload.toString('utf8') });
      }
    }
  }


  _sendFrame(opcode, data) {
    const len    = data.length;
    const mask   = crypto.randomBytes(4);
    let header;

    if (len < 126) {
      header = Buffer.alloc(6);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | len;
      mask.copy(header, 2);
    } else if (len < 65536) {
      header = Buffer.alloc(8);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | 126;
      header.writeUInt16BE(len, 2);
      mask.copy(header, 4);
    } else {
      header = Buffer.alloc(14);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | 127;
      header.writeUInt32BE(0, 2);
      header.writeUInt32BE(len, 6);
      mask.copy(header, 10);
    }

    const masked = Buffer.allocUnsafe(len);
    for (let i = 0; i < len; i++) masked[i] = data[i] ^ mask[i % 4];
    this._socket.write(Buffer.concat([header, masked]));
  }

  send(data) {
    this._sendFrame(0x1, Buffer.from(data, 'utf8'));
  }

  close() {
    if (!this._closed && this._socket) {
      this._sendFrame(0x8, Buffer.alloc(0));
      this._socket.destroy();
    }
  }
}


export class CDPSession {
  constructor(wsUrl) {
    this.wsUrl     = wsUrl;
    this.ws        = null;
    this._id       = 1;
    this._pending  = new Map();
    this._listeners= new Map();
  }

  async connect() {
    this.ws = new NodeWebSocket(this.wsUrl);

    this.ws.addEventListener('close', () => {
      for (const [, { reject }] of this._pending)
        reject(new Error('WebSocket closed'));
      this._pending.clear();
    });

    this.ws.addEventListener('message', ({ data }) => {
      let msg;
      try { msg = JSON.parse(data); } catch { return; }

      // Replies have ids; unsolicited DevTools events are keyed by method.
      if (msg.id !== undefined) {
        const p = this._pending.get(msg.id);
        if (p) {
          this._pending.delete(msg.id);
          if (msg.error) p.reject(new Error(msg.error.message));
          else           p.resolve(msg.result);
        }
      } else if (msg.method) {
        const handlers = this._listeners.get(msg.method);
        if (handlers) handlers.forEach(h => h(msg.params));
      }
    });

    await this.ws.connect();
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this._id++;
      this._pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  on(method, handler) {
    if (!this._listeners.has(method)) this._listeners.set(method, new Set());
    this._listeners.get(method).add(handler);
  }

  off(method, handler) {
    this._listeners.get(method)?.delete(handler);
  }

  close() { this.ws?.close(); }
}


export async function evaluate(session, expression, { awaitPromise = false } = {}) {
  const result = await session.send('Runtime.evaluate', {
    expression,
    awaitPromise,
    returnByValue: true,
    userGesture: true,
  });

  if (result?.exceptionDetails) {
    const ex  = result.exceptionDetails;
    const msg = ex.exception?.description || ex.text || 'Script threw an exception';
    throw new Error(msg);
  }

  return result?.result?.value;
}


export async function enableRuntime(session) {
  await session.send('Runtime.enable');
}


function httpGet(url, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const req = http.get({
      hostname: parsed.hostname,
      port:     parsed.port || 80,
      path:     parsed.pathname + parsed.search,
      timeout:  timeoutMs,
    }, res => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end',  () => resolve(body));
    });
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
    req.on('error',   reject);
  });
}
