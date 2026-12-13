// The match server's heartbeat drops a connection only after three unanswered pings in a row, not one.
// A browser answers pings only while its page runs, and a phone loading its first arena can stall for 2-3 s:
// with one strike, a player who had just pressed Find match was dropped before their join reached the server
// (seen in the 2026-12-13 frame-by-frame walk). Runs with a 100 ms heartbeat so it takes under a second.
import assert from 'node:assert/strict';
import net from 'node:net';
import { createGameServer } from '../server/index.js';

const BEAT = 100;
const app = createGameServer({ serveStatic: false, heartbeatMs: BEAT });
const { port } = await app.listen(0);

// a raw socket that completes the handshake and then never answers anything (a stalled page)
function silentClient() {
  return new Promise((resolve, reject) => {
    const s = net.connect(port, '127.0.0.1');
    let upgraded = false;
    const state = { closedAt: null, socket: s };
    s.on('data', (d) => { if (!upgraded && /^HTTP\/1\.1 101/.test(d.toString('latin1'))) { upgraded = true; state.openAt = Date.now(); resolve(state); } });
    s.on('close', () => { state.closedAt = Date.now(); });
    s.on('error', () => {});
    s.on('connect', () => s.write(['GET /match HTTP/1.1', `Host: 127.0.0.1:${port}`, 'Upgrade: websocket', 'Connection: Upgrade',
      'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==', 'Sec-WebSocket-Version: 13', '', ''].join('\r\n')));
    setTimeout(() => reject(new Error('no handshake')), 2000);
  });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  const silent = await silentClient();
  // a client that does answer pings (Node's WebSocket pongs by itself)
  const live = new WebSocket(`ws://127.0.0.1:${port}/match`);
  let liveClosed = false;
  live.addEventListener('close', () => { liveClosed = true; });
  await new Promise((r) => live.addEventListener('open', r));

  await wait(BEAT * 2.2); // one or two pings unanswered: still connected
  assert.equal(silent.closedAt, null, 'a page that misses one or two pings is not dropped');
  await wait(BEAT * 4); // three in a row: dropped
  assert.ok(silent.closedAt, 'a connection that misses three pings in a row is dropped');
  const lived = silent.closedAt - silent.openAt;
  assert.ok(lived >= BEAT * 2.5, `dropped too soon (${lived} ms)`);
  assert.equal(liveClosed, false, 'a client that answers pings stays connected');
  live.close();
} finally {
  await app.close();
}
console.log('online heartbeat: a short stall is tolerated, three missed pings drop the connection OK');
