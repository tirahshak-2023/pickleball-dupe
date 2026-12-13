// Two headless prediction clients play through a simulated network (delay +
// jitter each way) against the real server. Checks: no sync errors over a
// full match, your input is applied on your client at once (ahead of the
// server), the server applies stamped inputs at the stamped tick when they
// arrive in time, and confirmed hashes agree with the server's every tick.
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { seededRandom, sideSign } from '../src/constants.js';
import { OnlineClient } from '../src/online-client.js';
import { createGameServer } from '../server/index.js';

if (typeof WebSocket !== 'function') throw new Error('The prediction test needs a Node runtime with WebSocket support.');
const quick = process.argv.includes('--quick');

// A WebSocket whose traffic is delayed (in order) by oneWay ± jitter ms in each direction.
function laggySocket(oneWay, jitter, random) {
  return class LaggySocket {
    constructor(url) {
      this.ws = new WebSocket(url);
      this.listeners = {};
      this.readyState = 0;
      this.lastIn = 0;
      this.lastOut = 0;
      this.ws.addEventListener('open', () => this.later('in', () => { this.readyState = 1; this.emit('open', {}); }));
      this.ws.addEventListener('message', (event) => this.later('in', () => this.emit('message', { data: event.data })));
      this.ws.addEventListener('close', () => this.later('in', () => { this.readyState = 3; this.emit('close', {}); }));
      this.ws.addEventListener('error', () => this.emit('error', {}));
    }
    // a queue per direction keeps delivery in order (like TCP) whatever the timers do
    later(dir, fn) {
      const key = dir === 'in' ? 'lastIn' : 'lastOut';
      const at = Math.max(this[key], Date.now() + oneWay + (random() * 2 - 1) * jitter);
      this[key] = at;
      const queue = this[`q${dir}`] ||= [];
      queue.push([at, fn]);
      setTimeout(() => {
        // everything due up to this item's time goes now, in order (timers can fire a little early)
        while (queue.length && queue[0][0] <= at) queue.shift()[1]();
      }, at - Date.now());
    }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    emit(type, event) { for (const fn of this.listeners[type] || []) fn(event); }
    send(data) { this.later('out', () => { if (this.ws.readyState === 1) this.ws.send(data); }); }
    close() { this.readyState = 2; this.ws.close(); }
  };
}

function makeClient(url, Impl, name, hidden) {
  const game = new Game();
  const events = { ended: [], results: [], hashes: new Map(), serverHashes: new Map(), immediate: [], matched: null };
  const client = new OnlineClient({
    game, url, WebSocketImpl: Impl, isHidden: () => hidden.value,
    onMatched: (info) => { events.matched = info; },
    onResult: (message) => events.results.push(message),
    onEnded: (message) => events.ended.push(message),
  });
  game.sendOnlineInput = (message) => client.localInput(message);
  const send = client.send.bind(client);
  client.send = (message) => {
    if (message.type === 'hash') events.hashes.set(message.tick, message.hash);
    send(message);
  };
  const handle = client.handle.bind(client);
  client.handle = (message) => {
    if (message.type !== "tick" && message.type !== "pong") (events.log ||= []).push(message.type + ":" + (message.message || message.reason || ""));
    if (message.type === 'tick' && message.hash) events.serverHashes.set(message.tick, message.hash);
    handle(message);
  };
  client.setProfile({ name, kit: null });
  client.events = events;
  return client;
}

// A scripted player using the same entry points as the keyboard and mouse.
function bot(client, random) {
  const g = client.game, side = client.side, me = g.athleteOf(side);
  if (!client.active || client.frozen || !g.match) return;
  const c = g.charges[side];
  const st = client.botState ||= { releaseAt: -1, pressedAt: -1 };
  // the toss: the player the server picked calls, the winner (then the other team) chooses
  const toss = g.tossView?.();
  if (toss?.prompt === 'call' && !st.called) { st.called = true; g.tossCall(random() < 0.5 ? 'heads' : 'tails'); }
  if (toss?.prompt === 'choose' && st.chose !== toss.picks.length) { st.chose = toss.picks.length; g.tossChoose(toss.options.find((o) => o !== 'defer')); }
  g.aims[side] = g.clampAim({ x: Math.sin(g.time * 0.7) * 2, z: -sideSign(side) * 5 }, side);
  const plan = g.ref.live && g.ref.lastHitter === (side === 'near' ? 'far' : 'near') ? g.computeIdeal(g.time, side) : null;
  if (plan) {
    const dx = plan.ideal.x - me.pos.x, dz = plan.ideal.z - me.pos.z, d = Math.hypot(dx, dz);
    g.moveInputs[side].x = d > 0.15 ? dx / Math.max(d, 1) : 0;
    g.moveInputs[side].z = d > 0.15 ? dz / Math.max(d, 1) : 0;
  } else {
    const hx = -me.pos.x, hz = sideSign(side) * 5.5 - me.pos.z, d = Math.hypot(hx, hz);
    g.moveInputs[side].x = d > 0.4 ? hx / Math.max(d, 1) * 0.6 : 0;
    g.moveInputs[side].z = d > 0.4 ? hz / Math.max(d, 1) * 0.6 : 0;
  }
  const tick = client.predictedTick;
  if (!c.holding && st.pressedAt < 0) {
    if (g.state === 'preServe' && g.match.server === side && g.serverAthlete() === me && g.time - g.stateT > 0.4 + random() * 0.3) {
      g.pressShot(random() < 0.5 ? 'drive' : 'flat');
      st.pressedAt = tick;
      st.releaseAt = tick + 10 + Math.floor(random() * 25);
      st.checkHold = true;
    } else if (plan && random() < 0.2) {
      g.pressShot(random() < 0.7 ? 'drive' : 'slice');
      st.pressedAt = tick;
      st.releaseAt = -1;
    }
  } else if (st.pressedAt >= 0) {
    const cue = g.timingCue();
    const serveDone = st.releaseAt >= 0 && tick >= st.releaseAt;
    if (serveDone || cue === 'now' || cue === 'late' || (!g.ref.live && st.releaseAt < 0) || tick - st.pressedAt > 150) {
      g.releaseShot();
      st.pressedAt = -1;
    }
  }
}

async function playMatch({ url, oneWay, jitter, format = 'singles', seconds, fullMatch, hideOne = false, dropOne = false }) {
  const random = seededRandom(oneWay * 31 + jitter);
  const Impl = laggySocket(oneWay, jitter, random);
  const hidden = { value: false };
  const clients = [makeClient(url, Impl, 'ANNA', { value: false }), makeClient(url, Impl, 'BEN', hidden)];
  clients[0].queue({ format, bestOf: 1 });
  clients[1].queue({ format, bestOf: 1 });
  const started = Date.now();
  let last = performance.now();
  let readySent = false, hiddenAt = 0, dropped = false;
  const rollbackMs = [];
  await new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      try {
        const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const elapsed = (Date.now() - started) / 1000;
        if (!readySent && clients.every((c) => c.active) && elapsed > 1.5) { readySent = true; for (const c of clients) c.ready(); }
        if (hideOne && clients[1].phase === 'match' && !hiddenAt && elapsed > 6) { hidden.value = true; hiddenAt = elapsed; }
        if (hidden.value && elapsed - hiddenAt > 3) hidden.value = false;
        if (dropOne && !dropped && clients[0].phase === 'match' && elapsed > 10) { dropped = true; clients[0].socket.ws.close(); }
        for (const [i, c] of clients.entries()) {
          if (i === 1 && hidden.value) continue; // a background tab gets no animation frames
          const st = c.botState;
          const wasHolding = c.game.charges?.[c.side]?.holding;
          const pressedBefore = st?.pressedAt;
          bot(c, random);
          const pressedNow = c.botState?.pressedAt >= 0 && c.botState.pressedAt !== pressedBefore;
          const t0 = performance.now();
          c.pump(dt);
          rollbackMs.push(performance.now() - t0);
          if (pressedNow && c.botState.checkHold && !wasHolding) {
            c.botState.checkHold = false;
            c.events.immediate.push({ holding: c.game.charges[c.side].holding || c.game.state === 'serving' || !!c.game.athleteOf(c.side).swing, ahead: c.stats.appliedAhead, state: c.game.state, since: +(c.game.time - c.game.stateT).toFixed(2), queued: c.queued.length });
          }
        }
        const done = fullMatch ? clients.every((c) => c.events.results.length) : elapsed > seconds;
        if (done || clients.some((c) => c.events.ended.length)) { clearInterval(timer); resolve(); }
        else if (elapsed > (fullMatch ? 240 : seconds + 30) || (elapsed > 10 && !clients.every((c) => c.active))) { clearInterval(timer); reject(new Error(`match did not finish: ${JSON.stringify(clients.map((c) => [c.active, c.phase, c.roomEnded, c.events.ended, c.events.log, c.socket?.readyState, c.confirmedTick]))}`)); }
      } catch (error) { clearInterval(timer); reject(error); }
    }, 16);
  });
  for (const c of clients) assert.deepEqual(c.events.ended, [], `no client was ended (${oneWay} ms)`);
  // confirmed hashes: every one each client computed equals the server's
  let compared = 0;
  for (const c of clients) {
    for (const [tick, hash] of c.events.hashes) {
      const expected = c.events.serverHashes.get(tick);
      if (expected) { assert.equal(hash, expected, `client hash differs from the server at tick ${tick}`); compared++; }
    }
  }
  const sorted = rollbackMs.sort((a, b) => a - b);
  return { clients, compared, p50: sorted[Math.floor(sorted.length / 2)], p99: sorted[Math.floor(sorted.length * 0.99)], elapsed: (Date.now() - started) / 1000 };
}

const app = createGameServer({ serveStatic: false, hashEveryTick: true, trackInputs: true });
const address = await app.listen(0);
const url = `ws://127.0.0.1:${address.port}/match`;
try {
  const runs = quick
    // (the umpire's toss takes the first eight seconds or so of every match)
    ? [{ oneWay: 80, jitter: 15, seconds: 22 }]
    : [
      { oneWay: 80, jitter: 15, fullMatch: true, hideOne: true, dropOne: true },
      { oneWay: 200, jitter: 40, seconds: 32 },
      { oneWay: 80, jitter: 15, format: 'partner', seconds: 22 },
    ];
  for (const run of runs) {
    const before = new Set(app.rooms.keys());
    const roomRef = { room: null };
    const poll = setInterval(() => { for (const [id, room] of app.rooms) if (!before.has(id)) roomRef.room = room; }, 50);
    const result = await playMatch({ url, ...run });
    clearInterval(poll);
    const room = roomRef.room;
    assert.ok(room, 'a room was created');
    const log = room.inputLog;
    assert.ok(log.length > 50, 'inputs were applied');
    assert.ok(log.every((input) => input.applied >= input.stamp), 'no input is applied before its stamped tick');
    const onTime = log.filter((input) => input.applied === input.stamp).length / log.length;
    const minimum = run.oneWay > 100 ? 0.75 : 0.9;
    assert.ok(onTime >= minimum, `stamped inputs applied at their tick: ${(onTime * 100).toFixed(1)}% (want ≥ ${minimum * 100}%)`);
    assert.ok(result.compared > 300, 'confirmed hashes were compared');
    const immediate = result.clients.flatMap((c) => c.events.immediate);
    assert.ok(immediate.length > 0, 'a serve press was observed');
    assert.ok(immediate.every((e) => e.holding), `your press shows on your own client in the same frame: ${JSON.stringify(immediate.filter((e) => !e.holding))}`);
    // (just after a hidden tab or a reconnect the lead is still being rebuilt)
    assert.ok(immediate.every((e) => e.ahead >= 1) && immediate.filter((e) => e.ahead >= 2).length >= immediate.length * 0.8,
      `your press is applied ahead of the confirmed tick: ${JSON.stringify(immediate.map((e) => e.ahead))}`);
    if (run.fullMatch) {
      const [a, b] = result.clients;
      assert.equal(a.events.results[0].winner, b.events.results[0].winner);
      assert.ok(Math.max(...Object.values(a.events.results[0].score)) >= 5, 'the game went to 5');
      assert.deepEqual(a.game.match.score, a.events.results[0].score);
    }
    const leads = result.clients.map((c) => c.stats.lead);
    console.log(`${run.format || 'singles'} ${run.oneWay}±${run.jitter} ms: ${result.elapsed.toFixed(0)} s, ` +
      `${log.length} inputs ${(onTime * 100).toFixed(1)}% on time, ${result.compared} hashes matched, lead ${leads.join('/')} ticks, ` +
      `frame work p50 ${result.p50.toFixed(2)} ms p99 ${result.p99.toFixed(2)} ms, rollback avg ${(result.clients.reduce((a, c) => a + c.stats.rollbackMs, 0) / result.clients.reduce((a, c) => a + c.stats.rollbacks, 0)).toFixed(2)} ms ` +
      `(${(result.clients.reduce((a, c) => a + c.stats.resimTicks, 0) / result.clients.reduce((a, c) => a + c.stats.rollbacks, 0)).toFixed(1)} ticks re-simulated)` +
      (run.fullMatch ? `, final ${JSON.stringify(result.clients[0].events.results[0].score)}` : ''));
    for (const c of result.clients) c.leave();
    await new Promise((resolve) => setTimeout(resolve, 600));
  }
} finally {
  await app.close();
}
console.log('Online prediction: in-sync full match under latency, instant local input, on-time stamped inputs.');
