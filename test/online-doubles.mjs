import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { onlineStateHash } from '../src/online-state.js';
import { ONLINE_SIMULATION_VERSION } from '../src/constants.js';
import { createGameServer } from '../server/index.js';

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
    open: new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    }),
    send(message) { socket.send(JSON.stringify(message)); },
    waitFor(predicate) {
      const index = messages.findIndex(predicate);
      if (index >= 0) return Promise.resolve(messages.splice(index, 1)[0]);
      return new Promise((resolve, reject) => {
        const waiter = {
          predicate,
          resolve,
          timer: setTimeout(() => reject(new Error('Timed out waiting for a partner match tick.')), 5000),
        };
        waiters.push(waiter);
      });
    },
  };
}

const app = createGameServer({ serveStatic: false, hashEveryTick: true });
const address = await app.listen(0);
const url = `ws://127.0.0.1:${address.port}/match`;
const peers = [client(url), client(url)];

try {
  await Promise.all(peers.map((peer) => peer.open));
  for (const [index, peer] of peers.entries()) peer.send({
    type: 'join',
    format: 'partner',
    stackSide: 'left',
    simulationVersion: ONLINE_SIMULATION_VERSION,
  });
  const matches = await Promise.all(peers.map((peer) => peer.waitFor((message) => message.type === 'matched')));
  assert.ok(matches.every((match) => match.format === 'partner'));
  assert.notEqual(matches[0].side, matches[1].side);
  assert.deepEqual(matches[0].stackSides, { near: 'left', far: 'left' });

  const games = matches.map((match) => {
    const game = new Game();
    game.controls = { movement: 'manual', timing: 'manual', safe: false };
    game.newMatch({
      bestOf: 1, seed: match.seed, online: true, localSide: match.side,
      practice: true, doubles: true, stackSides: match.stackSides, stackingEnabled: true,
    });
    game.onlineTick = match.tick;
    assert.equal(game.activeAthletes().length, 4);
    assert.equal(game.stackingEnabled, true);
    return game;
  });

  async function advanceTick() {
    const frames = await Promise.all(peers.map((peer, index) => peer.waitFor(
      (message) => message.type === 'tick' && message.tick > games[index].onlineTick,
    )));
    for (let i = 0; i < frames.length; i++) {
      assert.equal(games[i].applyOnlineTick(frames[i]), true);
      const hash = onlineStateHash(games[i]);
      assert.equal(hash, frames[i].hash, `partner simulation diverged at tick ${frames[i].tick}`);
      peers[i].send({ type: 'hash', tick: frames[i].tick, hash });
    }
  }

  for (let tick = 0; tick < 30; tick++) await advanceTick();
  let waited = 0;
  while (waited < 600 && games.some((game) => game.state !== 'preServe' || game.time - game.stateT < 0.3)) {
    await advanceTick();
    waited++;
  }
  const serverSide = games[0].match.server;
  const serverIndex = matches.findIndex((match) => match.side === serverSide);
  const serverGame = games[serverIndex];
  assert.ok(serverGame.state === 'preServe' && serverGame.time - serverGame.stateT >= 0.3, 'online partner match reaches a playable serve');
  peers[serverIndex].send({ type: 'press', side: serverSide, style: 'drive' });
  peers[serverIndex].send({ type: 'release', side: serverSide });
  waited = 0;
  while (waited < 120 && !serverGame.serverAthlete().moveTarget) {
    await advanceTick();
    waited++;
  }
  assert.ok(serverGame.serverAthlete().moveTarget, 'the online server begins the preferred-side crossing after serving');
  assert.equal(
    Math.sign(serverGame.serverAthlete().moveTarget.x),
    Math.sign(serverGame.preferredX(serverGame.serverAthlete())),
    'the online server moves to their selected side',
  );
} finally {
  for (const peer of peers) if (peer.socket.readyState === WebSocket.OPEN) peer.socket.close();
  await app.close();
}

console.log('Online partner-match simulation stays deterministic across four athletes.');
