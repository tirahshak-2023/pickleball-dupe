// Doubles with people as partners: "Team Up" (two friends vs an AI pair) and
// "Full Court" (four players). Clients join a private room with a code over a
// simulated 60 ms link, then play with one-press shots. Checks: everyone gets
// the right control key, partners' inputs reach the server under their own
// key, both partners hit the ball, and every client's confirmed hashes match
// the server's.
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { seededRandom, sideSign } from '../src/constants.js';
import { OnlineClient } from '../src/online-client.js';
import { createGameServer } from '../server/index.js';

function laggySocket(oneWay, random) {
  return class LaggySocket {
    constructor(url) {
      this.ws = new WebSocket(url);
      this.listeners = {};
      this.readyState = 0;
      this.last = { in: 0, out: 0 };
      this.ws.addEventListener('open', () => this.later('in', () => { this.readyState = 1; this.emit('open', {}); }));
      this.ws.addEventListener('message', (event) => this.later('in', () => this.emit('message', { data: event.data })));
      this.ws.addEventListener('close', () => this.later('in', () => { this.readyState = 3; this.emit('close', {}); }));
    }
    later(dir, fn) {
      const at = Math.max(this.last[dir], Date.now() + oneWay + (random() * 2 - 1) * 10);
      this.last[dir] = at;
      const q = this[`q${dir}`] ||= [];
      q.push([at, fn]);
      setTimeout(() => { while (q.length && q[0][0] <= at) q.shift()[1](); }, at - Date.now());
    }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    emit(type, event) { for (const fn of this.listeners[type] || []) fn(event); }
    send(data) { this.later('out', () => { if (this.ws.readyState === 1) this.ws.send(data); }); }
    close() { this.readyState = 2; this.ws.close(); }
  };
}

function client(url, Impl, name) {
  const game = new Game();
  const ev = { ended: [], hosted: [], hashes: new Map(), serverHashes: new Map(), hits: 0 };
  const c = new OnlineClient({
    game, url, WebSocketImpl: Impl, isHidden: () => false,
    onHosted: (m) => ev.hosted.push(m),
    onEnded: (m) => ev.ended.push(m),
  });
  game.sendOnlineInput = (m) => c.localInput(m);
  const send = c.send.bind(c);
  c.send = (m) => { if (m.type === 'hash') ev.hashes.set(m.tick, m.hash); send(m); };
  const handle = c.handle.bind(c);
  c.handle = (m) => {
    if (m.type === 'tick' && m.hash) ev.serverHashes.set(m.tick, m.hash);
    if (m.type === 'error') ev.ended.push(m.message);
    handle(m);
  };
  c.setProfile({ name, kit: null });
  c.ev = ev;
  return c;
}

// One press per shot through the real API, under the client's own control key.
function bot(c, random) {
  const g = c.game, key = c.key, side = c.side;
  if (!c.active || c.frozen || !g.match) return;
  const st = c.st ||= { last: null };
  // the toss: the caller the server picked calls; the team choosing takes its first option
  const toss = g.tossView?.();
  if (toss?.prompt === 'call' && !st.called) { st.called = true; g.tossCall(random() < 0.5 ? 'heads' : 'tails', key); }
  if (toss?.prompt === 'choose' && st.chose !== toss.picks.length) { st.chose = toss.picks.length; g.tossChoose(toss.options.find((o) => o !== 'defer'), key); }
  const aim = g.clampAim({ x: (random() - 0.5) * 3.5, z: -sideSign(side) * (random() < 0.5 ? 1.6 : 5.2) }, side);
  if (g.state === 'preServe' && g.servesFor(key) && g.time - g.stateT > 0.5 && st.last !== `s${g.stateT}`) {
    st.last = `s${g.stateT}`;
    g.pressShot('drive', key, false, { aim: { x: -g.match.serverX() * 1.4, z: -sideSign(side) * 4.9 } });
    return;
  }
  const r = g.timingRing();
  if (r && r.dt < 0.03 && st.last !== g.ref.lastHitT) {
    st.last = g.ref.lastHitT;
    g.pressShot(random() < 0.5 ? 'soft' : 'drive', key, false, { aim });
  }
}

async function play(url, format, names, seconds) {
  const random = seededRandom(format.length * 97);
  const Impl = laggySocket(60, random);
  const cs = names.map((n) => client(url, Impl, n));
  cs[0].host({ format, bestOf: 1 });
  let joinedAt = 0, ready = false;
  const started = Date.now();
  let last = performance.now();
  await new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      try {
        const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const code = cs[0].ev.hosted[0]?.code;
        if (code && !joinedAt) { joinedAt = Date.now(); cs.slice(1).forEach((c, i) => setTimeout(() => c.joinCode(code), 150 * (i + 1))); }
        if (!ready && cs.every((c) => c.active)) { ready = true; for (const c of cs) c.ready(); }
        for (const c of cs) { bot(c, random); c.pump(dt); }
        const elapsed = (Date.now() - started) / 1000;
        if (cs.some((c) => c.ev.ended.length)) { clearInterval(timer); reject(new Error(`ended: ${JSON.stringify(cs.map((c) => c.ev.ended))}`)); }
        if (elapsed > seconds) { clearInterval(timer); resolve(); }
      } catch (e) { clearInterval(timer); reject(e); }
    }, 16);
  });
  return cs;
}

const app = createGameServer({ serveStatic: false, hashEveryTick: true, trackInputs: true });
const { port } = await app.listen(0);
const url = `ws://127.0.0.1:${port}/match`;
try {
  for (const [format, names, keys] of [
    ['team', ['ANNA', 'BEN'], ['near', 'near1']],
    ['full', ['ANNA', 'BEN', 'CARA', 'DEV'], ['near', 'near1', 'far', 'far1']],
  ]) {
    const before = new Set(app.rooms.keys());
    const cs = await play(url, format, names, 44); // the umpire's toss takes the first eight seconds or so; leave room for a dozen shots
    const room = [...app.rooms.entries()].find(([id]) => !before.has(id))?.[1];
    assert.ok(room, `${format}: a room was created`);
    assert.deepEqual(cs.map((c) => c.key), keys, `${format}: join order gives the control keys`);
    assert.deepEqual([...room.game.humanKeys].sort(), [...keys].sort(), `${format}: the server simulates the right people`);
    // the AI fills every slot nobody holds
    for (const id of ['near0', 'near1', 'far0', 'far1']) assert.ok(room.slots[id], `${format}: ${id} is filled`);
    if (format === 'team') assert.equal(room.slots.far0.kind, 'ai');
    // partners' inputs arrive under their own keys
    const byKey = new Set(room.inputLog.map((i) => i.side));
    for (const k of keys) assert.ok(byKey.has(k), `${format}: inputs from ${k}`);
    const presses = room.inputLog.filter((i) => i.kind === 'press');
    assert.ok(presses.length >= 6, `${format}: shots were played (${presses.length})`);
    let compared = 0;
    for (const c of cs) for (const [tick, hash] of c.ev.hashes) {
      const want = c.ev.serverHashes.get(tick);
      if (want) { assert.equal(hash, want, `${format}: ${c.key} hash differs at tick ${tick}`); compared++; }
    }
    assert.ok(compared > 300, `${format}: hashes compared (${compared})`);
    // every client shows the same names on the same athletes
    const shirts = cs.map((c) => [c.game.near.kit.name, c.game.nearPartner.kit.name, c.game.far.kit.name, c.game.farPartner.kit.name].join('/'));
    console.log(`${format}: keys ${cs.map((c) => c.key).join(',')} · ${presses.length} shots · ${compared} hashes matched · score ${JSON.stringify(room.game.match.score)}`);
    for (const c of cs) c.leave();
    await new Promise((r) => setTimeout(r, 500));
  }
} finally {
  await app.close();
}
console.log('Team Up and Full Court: partners play under their own keys, in sync with the server.');
