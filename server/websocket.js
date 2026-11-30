import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';

export const OPEN = 1;
const CLOSING = 2;
const CLOSED = 3;
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function encodeFrame(opcode, payload) {
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  let header;
  if (body.length < 126) {
    header = Buffer.from([0x80 | opcode, body.length]);
  } else if (body.length <= 0xffff) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(body.length, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(body.length), 2);
  }
  return Buffer.concat([header, body]);
}

class Peer extends EventEmitter {
  constructor(socket, maxPayload) {
    super();
    this.socket = socket;
    this.maxPayload = maxPayload;
    this.readyState = OPEN;
    this.isAlive = true;
    this.buffer = Buffer.alloc(0);
    this.fragments = null;
    this.fragmentBytes = 0;
    this.closedEmitted = false;
    socket.on('data', (data) => this.read(data));
    socket.on('error', (error) => this.emit('error', error));
    socket.on('close', () => this.finish());
    socket.on('end', () => this.finish());
  }

  send(message) {
    if (this.readyState !== OPEN) return;
    this.writeFrame(0x1, Buffer.from(message));
  }

  ping(payload = Buffer.alloc(0)) {
    if (this.readyState !== OPEN) return;
    this.writeFrame(0x9, payload);
  }

  writeFrame(opcode, payload) {
    if (!this.socket.destroyed) this.socket.write(encodeFrame(opcode, payload));
  }

  close(code = 1000, reason = '') {
    if (this.readyState !== OPEN) return;
    const text = Buffer.from(reason);
    const payload = Buffer.alloc(2 + Math.min(text.length, 123));
    payload.writeUInt16BE(code, 0);
    text.copy(payload, 2, 0, payload.length - 2);
    this.readyState = CLOSING;
    this.writeFrame(0x8, payload);
    this.socket.end();
  }

  terminate() {
    this.readyState = CLOSED;
    this.socket.destroy();
    this.finish();
  }

  read(data) {
    this.buffer = Buffer.concat([this.buffer, data]);
    while (this.buffer.length >= 2 && this.readyState !== CLOSED) {
      const first = this.buffer[0], second = this.buffer[1];
      const fin = (first & 0x80) !== 0;
      const opcode = first & 0x0f;
      if ((first & 0x70) !== 0 || (second & 0x80) === 0) { this.protocolError(); return; }
      const isControl = opcode >= 0x8;
      if (isControl && (!fin || (second & 0x7f) > 125)) { this.protocolError(); return; }

      let length = second & 0x7f, offset = 2;
      if (length === 126) {
        if (this.buffer.length < 4) return;
        length = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        if (this.buffer.length < 10) return;
        const longLength = this.buffer.readBigUInt64BE(2);
        if (longLength > BigInt(this.maxPayload)) { this.close(1009, 'Message too large'); return; }
        length = Number(longLength);
        offset = 10;
      }
      const maskOffset = offset;
      offset += 4;
      if (length > this.maxPayload && !isControl) { this.close(1009, 'Message too large'); return; }
      if (this.buffer.length < offset + length) return;
      const mask = this.buffer.subarray(maskOffset, maskOffset + 4);
      const payload = Buffer.from(this.buffer.subarray(offset, offset + length));
      for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      this.buffer = this.buffer.subarray(offset + length);
      if (!this.handleFrame(opcode, fin, payload)) return;
    }
  }

  handleFrame(opcode, fin, payload) {
    if (opcode === 0x8) {
      if (payload.length === 1) { this.protocolError(); return false; }
      if (this.readyState === OPEN) {
        this.readyState = CLOSING;
        this.writeFrame(0x8, payload);
        this.socket.end();
      }
      return true;
    }
    if (opcode === 0x9) { this.writeFrame(0xa, payload); return true; }
    if (opcode === 0xa) { this.isAlive = true; this.emit('pong'); return true; }
    if (opcode === 0x2) { this.close(1003, 'Text messages only'); return false; }
    if (opcode === 0x1) {
      if (this.fragments) { this.protocolError(); return false; }
      if (fin) this.emit('message', payload);
      else { this.fragments = [payload]; this.fragmentBytes = payload.length; }
      return true;
    }
    if (opcode !== 0x0 || !this.fragments) { this.protocolError(); return false; }
    this.fragments.push(payload);
    this.fragmentBytes += payload.length;
    if (this.fragmentBytes > this.maxPayload) { this.close(1009, 'Message too large'); return false; }
    if (fin) {
      const message = Buffer.concat(this.fragments, this.fragmentBytes);
      this.fragments = null;
      this.fragmentBytes = 0;
      this.emit('message', message);
    }
    return true;
  }

  protocolError() {
    this.close(1002, 'Protocol error');
  }

  finish() {
    if (this.closedEmitted) return;
    this.closedEmitted = true;
    this.readyState = CLOSED;
    this.emit('close');
  }
}

export class WebSocketHub extends EventEmitter {
  constructor({ maxPayload = 2048 } = {}) {
    super();
    this.maxPayload = maxPayload;
    this.clients = new Set();
  }

  handleUpgrade(request, socket, head, callback) {
    const key = request.headers['sec-websocket-key'];
    const validKey = typeof key === 'string' && Buffer.from(key, 'base64').length === 16;
    if (request.method !== 'GET' || request.headers.upgrade?.toLowerCase() !== 'websocket' ||
        !request.headers.connection?.toLowerCase().split(/\s*,\s*/).includes('upgrade') ||
        request.headers['sec-websocket-version'] !== '13' || !validKey) {
      socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      return;
    }
    const accept = createHash('sha1').update(`${key}${GUID}`).digest('base64');
    socket.write([
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '\r\n',
    ].join('\r\n'));
    const peer = new Peer(socket, this.maxPayload);
    this.clients.add(peer);
    peer.once('close', () => this.clients.delete(peer));
    callback(peer);
    if (head.length) peer.read(head);
  }

  close(callback = () => {}) {
    callback();
  }
}
