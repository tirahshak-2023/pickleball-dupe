import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { ONLINE_SIMULATION_VERSION } from '../src/constants.js';
import { onlineState, onlineStateHash } from '../src/online-state.js';
import { createGameServer } from '../server/index.js';

if (typeof WebSocket !== 'function') throw new Error('The online server test requires a Node runtime with WebSocket support.');

function client(url) {
  const socket = new WebSocket(url);
  const messages = [];
  const waiters = [];
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    messages.push(message);
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i].predicate(message)) {
        const [waiter] = waiters.splice(i, 1);
        clearTimeout(waiter.timer);
        waiter.resolve(message);
      }
    }
  });
  return {
    socket,
    messages,
    open: new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    }),
    send(message) { socket.send(JSON.stringify(message)); },
    waitFor(predicate, timeout = 7000) {
      const index = messages.findIndex(predicate);
      if (index >= 0) return Promise.resolve(messages.splice(index, 1)[0]);
      return new Promise((resolve, reject) => {
        const waiter = {
          predicate,
          resolve,
          timer: setTimeout(() => {
            const i = waiters.indexOf(waiter);
            if (i >= 0) waiters.splice(i, 1);
            reject(new Error(`Timed out waiting for an online server message; received: ${messages.map((item) => `${item.type}:${item.message || ''}`).join(', ')}`));
          }, timeout),
        };
        waiters.push(waiter);
      });
    },
  };
}

function simulate(client, side, seed, practice, errors) {
  const game = new Game({ autoplay: true });
  game.newMatch({ difficulty: 'pro', seed: seed ^ (side === 'near' ? 0x1234 : 0x5678) });
  for (let tick = 0; tick < (side === 'near' ? 360 : 600); tick++) game.update(1 / 60);
  game.autoplay = false;
  game.controls = { movement: 'manual', timing: 'manual', safe: false };
  game.newMatch({ bestOf: 1, seed, online: true, localSide: side, practice });
  client.game = game;
  client.autoServe = true;
  client.socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.type !== 'tick' || !game.applyOnlineTick(message)) return;
    client.lastTick = message.tick;
    client.lastState = { state: game.state, time: game.time, server: game.match.server, refLive: game.ref.live };
    if (message.hash) {
      const actual = onlineStateHash(game);
      if (actual !== message.hash) {
        const differences = [];
        compareStates(message.debugState, onlineState(game), '', differences);
        errors.push(`tick ${message.tick}: ${actual} != ${message.hash}; actions=${JSON.stringify(message.actions)}; ${differences.slice(0, 20).join('; ')}`);
      }
      client.send({ type: 'hash', tick: message.tick, hash: actual });
    }
    if (client.autoServe && !client.serveSent && message.phase === 'warmup' && game.state === 'preServe' &&
        game.match.server === side && game.time - game.stateT > 0.35) {
      client.serveSent = true;
      client.send({ type: 'press', side, style: 'drive' });
      setTimeout(() => client.send({ type: 'release', side }), 350);
    }
    if (game.ref.live && game.ref.server === side) client.serveStarted = true;
  });
  return game;
}

function compareStates(expected, actual, path, differences) {
  if (Object.is(expected, actual)) return;
  if (!expected || !actual || typeof expected !== 'object' || typeof actual !== 'object') {
    differences.push(`${path}: server=${JSON.stringify(expected)} client=${JSON.stringify(actual)}`);
    return;
  }
  for (const key of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
    compareStates(expected[key], actual[key], path ? `${path}.${key}` : key, differences);
  }
}

function waitUntil(predicate, timeout = 8000) {
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      if (predicate()) { clearInterval(timer); resolve(); }
      else if (Date.now() - startedAt > timeout) {
        clearInterval(timer);
        reject(new Error(`Timed out waiting for an online simulation state: ${JSON.stringify([first?.lastTick, second?.lastTick, first?.serveSent, second?.serveSent, first?.lastState, second?.lastState, errors])}`));
      }
    }, 20);
    const startedAt = Date.now();
  });
}

const app = createGameServer({ serveStatic: false, hashEveryTick: true, includeState: true });
const address = await app.listen(0);
const url = `ws://127.0.0.1:${address.port}/match`;
const errors = [];
let first, second, resumed, stale, outdated;

try {
  first = client(url);
  second = client(url);
  stale = client(url);
  outdated = client(url);
  await Promise.all([first.open, second.open, stale.open, outdated.open]);
  stale.send({ type: 'join' });
  outdated.send({ type: 'join', simulationVersion: ONLINE_SIMULATION_VERSION - 1 });
  const staleVersion = await stale.waitFor((message) => message.type === 'error');
  const outdatedVersion = await outdated.waitFor((message) => message.type === 'error');
  assert.equal(staleVersion.code, 'simulation-version-mismatch');
  assert.equal(outdatedVersion.code, 'simulation-version-mismatch');
  assert.match(staleVersion.message, /refresh this page/i);
  assert.match(outdatedVersion.message, /refresh this page/i);
  first.send({ type: 'join', simulationVersion: ONLINE_SIMULATION_VERSION });
  second.send({ type: 'join', simulationVersion: ONLINE_SIMULATION_VERSION });
  const [firstMatch, secondMatch] = await Promise.all([
    first.waitFor((message) => message.type === 'matched'),
    second.waitFor((message) => message.type === 'matched'),
  ]);
  assert.notEqual(firstMatch.side, secondMatch.side);
  assert.equal(firstMatch.seed, secondMatch.seed);
  assert.equal(firstMatch.phase, 'warmup');
  assert.equal(firstMatch.simulationVersion, ONLINE_SIMULATION_VERSION);

  first.send({
    type: 'state', side: firstMatch.side,
    move: { x: 2, z: 0 }, aim: { x: 0, z: -5 },
  });
  const rejectedInput = await first.waitFor((message) => message.type === 'error');
  assert.match(rejectedInput.message, /outside the playable range/);

  simulate(first, firstMatch.side, firstMatch.seed, true, errors);
  simulate(second, secondMatch.side, secondMatch.seed, true, errors);
  const [firstHashFrame, secondHashFrame] = await Promise.all([
    first.waitFor((message) => message.type === 'tick' && message.hash),
    second.waitFor((message) => message.type === 'tick' && message.hash),
  ]);
  assert.equal(firstHashFrame.tick, secondHashFrame.tick);
  assert.equal(firstHashFrame.hash, secondHashFrame.hash);
  assert.deepEqual(errors, []);

  await waitUntil(() => first.serveStarted || second.serveStarted);
  await waitUntil(() => first.game?.ref.hits > 0 || second.game?.ref.hits > 0);
  const hitTick = Math.max(first.lastTick, second.lastTick);
  await waitUntil(() => first.lastTick > hitTick + 60 && second.lastTick > hitTick + 60);
  assert.deepEqual(errors, []);

  await first.waitFor((message) => message.type === 'tick' && message.tick > firstHashFrame.tick);
  const lastTick = firstHashFrame.tick;
  const token = firstMatch.token;
  const firstClosed = new Promise((resolve) => first.socket.addEventListener('close', resolve, { once: true }));
  first.socket.close();
  await firstClosed;
  resumed = client(url);
  await resumed.open;
  resumed.send({ type: 'resume', token, afterTick: lastTick, simulationVersion: ONLINE_SIMULATION_VERSION });
  const resumeState = await resumed.waitFor((message) => message.type === 'resumed');
  assert.equal(resumeState.side, firstMatch.side);
  assert.equal(resumeState.simulationVersion, ONLINE_SIMULATION_VERSION);
  assert.ok(resumeState.frames.every((frame) => frame.tick > lastTick));
  assert.equal(resumeState.phase, 'warmup');

  resumed.send({ type: 'hash', tick: firstHashFrame.tick, hash: 'intentional-mismatch' });
  const ended = await second.waitFor((message) => message.type === 'room-ended');
  assert.equal(ended.reason, 'sync-error');
} finally {
  for (const peer of [first, second, resumed, stale, outdated]) {
    if (peer?.socket.readyState === WebSocket.OPEN) peer.socket.close();
  }
  await app.close();
}

console.log('Online queue, deterministic ticks, reconnect history, and sync-error handling passed.');
