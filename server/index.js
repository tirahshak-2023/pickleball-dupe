import { randomBytes, randomInt } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Game } from '../src/game.js';
import { ONLINE_SIMULATION_VERSION } from '../src/constants.js';
import { onlineState, onlineStateHash } from '../src/online-state.js';
import { OPEN, WebSocketHub } from './websocket.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const TICK_RATE = 60;
const TICK_MS = 1000 / TICK_RATE;
const WARMUP_TICKS = 30 * TICK_RATE;
const DISCONNECT_GRACE_MS = 10_000;
const HISTORY_LIMIT = TICK_RATE * 10;
const HASH_INTERVAL = TICK_RATE * 2;
const MIME = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

const send = (ws, message) => {
  if (ws?.readyState === OPEN) ws.send(JSON.stringify(message));
};

function boundedUnit(value) {
  return Number.isFinite(value) && Math.abs(value) <= 1 ? value : null;
}

function normalizedState(game, side, input) {
  const x = boundedUnit(input?.move?.x);
  const z = boundedUnit(input?.move?.z);
  if (x === null || z === null || !Number.isFinite(input?.aim?.x) || !Number.isFinite(input?.aim?.z)) return null;
  const aim = game.clampAim({ x: input.aim.x, z: input.aim.z }, side);
  if (aim.x !== input.aim.x || aim.z !== input.aim.z) return null;
  return { move: { x, z }, aim };
}

function withinRate(player, field, limit) {
  const now = Date.now();
  const recent = player[field] || (player[field] = []);
  while (recent.length && now - recent[0] >= 1000) recent.shift();
  if (recent.length >= limit) return false;
  recent.push(now);
  return true;
}

function createRoom(first, second, rooms, tokens, hashEveryTick, includeState, format = 'singles') {
  const seed = randomInt(1, 0x7fffffff);
  const stackSides = { near: first.stackSide, far: second.stackSide };
  const game = new Game({ autoplay: false });
  game.controls = { movement: 'manual', timing: 'manual', safe: false };
  game.newMatch({
    bestOf: 1, seed, online: true, practice: true, doubles: format === 'partner',
    stackSides, stackingEnabled: format === 'partner',
  });

  const players = { near: first, far: second };
  const room = {
    id: randomBytes(9).toString('base64url'),
    game,
    format,
    stackSides,
    players,
    tick: 0,
    phase: 'warmup',
    phaseTicks: 0,
    history: [],
    expectedHashes: new Map(),
    states: {
      near: initialState(game, 'near'),
      far: initialState(game, 'far'),
    },
    previousScore: JSON.stringify(game.match.score),
    timer: null,
    rematchVotes: {},
    matchOver: false,
    phaseStartTick: 0,
    includeState,
  };
  for (const [side, player] of Object.entries(players)) {
    player.side = side;
    player.room = room;
    player.actions = [];
    player.stateMessages = [];
    player.actionTimes = [];
    player.stateTimes = [];
    player.disconnectedAt = null;
    player.ws.player = player;
    send(player.ws, {
      type: 'matched',
      roomId: room.id,
      token: player.token,
      side: player.side,
      format,
      stackSides,
      simulationVersion: ONLINE_SIMULATION_VERSION,
      seed,
      phase: room.phase,
      warmupSeconds: 30,
      tick: room.tick,
    });
  }

  room.timer = setInterval(() => tickRoom(room, rooms, tokens, hashEveryTick), TICK_MS);
  return room;
}

function tickRoom(room, rooms, tokens, hashEveryTick) {
  const now = Date.now();
  for (const player of Object.values(room.players)) {
    if (player.disconnectedAt && now - player.disconnectedAt > DISCONNECT_GRACE_MS) {
      finishRoom(room, rooms, 'disconnect-timeout', tokens);
      return;
    }
  }
  if (room.phase === 'ended') return;

  const actions = [];
  for (const side of ['near', 'far']) {
    const player = room.players[side];
    for (const state of player.stateMessages.splice(0)) room.states[side] = state;
    actions.push(...player.actions.splice(0));
  }
  room.game.moveInputs = {
    near: { ...room.states.near.move },
    far: { ...room.states.far.move },
  };
  room.game.aims = {
    near: { ...room.states.near.aim },
    far: { ...room.states.far.aim },
  };
  for (const action of actions) {
    if (action.type === 'press') room.game.pressShot(action.style, action.side, true);
    else room.game.releaseShot(action.side, true);
  }
  room.game.update(1 / TICK_RATE);
  room.tick++;
  room.phaseTicks++;

  const score = JSON.stringify(room.game.match.score);
  const pointBoundary = score !== room.previousScore;
  room.previousScore = score;
  const shouldHash = hashEveryTick || room.tick % HASH_INTERVAL === 0 || pointBoundary;
  const frame = {
    type: 'tick',
    tick: room.tick,
    phase: room.phase,
    states: room.states,
    actions,
    ...(shouldHash ? { hash: onlineStateHash(room.game) } : {}),
    ...(room.includeState ? { debugState: onlineState(room.game) } : {}),
  };
  const encoded = JSON.stringify(frame);
  room.history.push(encoded);
  if (room.history.length > HISTORY_LIMIT) room.history.shift();
  for (const player of Object.values(room.players)) send(player.ws, frame);
  if (shouldHash) {
    room.expectedHashes.set(room.tick, frame.hash);
    for (const tick of room.expectedHashes.keys()) {
      if (tick < room.tick - HISTORY_LIMIT) room.expectedHashes.delete(tick);
    }
  }

  if (room.phase === 'warmup' && room.phaseTicks >= WARMUP_TICKS) {
    const seed = randomInt(1, 0x7fffffff);
    room.game.newMatch({
      bestOf: 1, seed, online: true, practice: false, doubles: room.format === 'partner',
      stackSides: room.stackSides, stackingEnabled: room.format === 'partner',
    });
    room.states.near = initialState(room.game, 'near');
    room.states.far = initialState(room.game, 'far');
    room.phase = 'match';
    room.phaseTicks = 0;
    room.phaseStartTick = room.tick;
    room.matchOver = false;
    room.previousScore = JSON.stringify(room.game.match.score);
    room.history = [];
    for (const player of Object.values(room.players)) send(player.ws, {
      type: 'match-start',
      seed,
      tick: room.tick,
      format: room.format,
      stackSides: room.stackSides,
      simulationVersion: ONLINE_SIMULATION_VERSION,
    });
  } else if (room.phase === 'match' && room.game.state === 'over') {
    room.phase = 'ended';
    room.matchOver = true;
    for (const player of Object.values(room.players)) send(player.ws, {
      type: 'match-ended',
      winner: room.game.match.winner,
      score: room.game.match.score,
      tick: room.tick,
    });
  }
}

function initialState(game, side) {
  return {
    move: { x: 0, z: 0 },
    aim: game.clampAim(game.aims[side], side),
  };
}

function finishRoom(room, rooms, reason, tokens) {
  if (room.timer) clearInterval(room.timer);
  room.timer = null;
  room.phase = 'ended';
  room.matchOver = false;
  for (const player of Object.values(room.players)) {
    send(player.ws, { type: 'room-ended', reason });
    tokens?.delete(player.token);
  }
  rooms.delete(room.id);
}

function setRoomEnded(room, rooms, reason, tokens) {
  finishRoom(room, rooms, reason, tokens);
}

function onHash(player, message, rooms, tokens) {
  const room = player.room;
  if (room.phase === 'ended' && !room.matchOver) return;
  const expected = room.expectedHashes.get(message.tick);
  if (!expected || typeof message.hash !== 'string') return;
  if (expected !== message.hash) {
    console.error(`Online simulation mismatch in room ${room.id} at tick ${message.tick}: expected ${expected}, received ${message.hash} from ${player.side}.`);
    setRoomEnded(room, rooms, 'sync-error', tokens);
    return;
  }
}

function rematch(player, accepted, rooms, tokens) {
  const room = player.room;
  if (room.phase !== 'ended' || !room.matchOver) return;
  if (!accepted) {
    setRoomEnded(room, rooms, 'rematch-declined', tokens);
    return;
  }
  room.rematchVotes[player.side] = true;
  if (!room.rematchVotes.near || !room.rematchVotes.far) {
    send(room.players[otherSide(player.side)].ws, { type: 'rematch-waiting' });
    return;
  }
  const seed = randomInt(1, 0x7fffffff);
  room.game.controls = { movement: 'manual', timing: 'manual', safe: false };
  room.game.newMatch({
    bestOf: 1, seed, online: true, practice: false, doubles: room.format === 'partner',
    stackSides: room.stackSides, stackingEnabled: room.format === 'partner',
  });
  room.phase = 'match';
  room.phaseTicks = 0;
  room.phaseStartTick = room.tick;
  room.matchOver = false;
  room.rematchVotes = {};
  room.states = {
    near: initialState(room.game, 'near'),
    far: initialState(room.game, 'far'),
  };
  room.history = [];
  room.previousScore = JSON.stringify(room.game.match.score);
  for (const member of Object.values(room.players)) send(member.ws, {
    type: 'rematch-start',
    seed,
    tick: room.tick,
    format: room.format,
    stackSides: room.stackSides,
    simulationVersion: ONLINE_SIMULATION_VERSION,
  });
}

function otherSide(side) {
  return side === 'near' ? 'far' : 'near';
}

export function createGameServer({ serveStatic = true, hashEveryTick = false, includeState = false } = {}) {
  const queue = [];
  const rooms = new Map();
  const tokens = new Map();
  const clients = new WeakMap();
  let queueTimer;
  let heartbeat;

  const server = createServer((request, response) => {
    if (!serveStatic) {
      response.writeHead(404).end();
      return;
    }
    const requested = new URL(request.url || '/', 'http://localhost').pathname;
    const relative = requested === '/' ? 'index.html' : requested.slice(1);
    const file = resolve(ROOT, relative);
    if (!file.startsWith(`${ROOT}${sep}`) || !existsSync(file)) {
      response.writeHead(404).end('Not found');
      return;
    }
    response.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
    createReadStream(file).pipe(response);
  });
  const wss = new WebSocketHub({ maxPayload: 2048 });

  server.on('upgrade', (request, socket, head) => {
    if (new URL(request.url || '/', 'http://localhost').pathname !== '/match') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => wss.emit('connection', ws, request));
  });

  function requireSimulationVersion(ws, message) {
    if (message.simulationVersion === ONLINE_SIMULATION_VERSION) return true;
    send(ws, {
      type: 'error',
      code: 'simulation-version-mismatch',
      message: 'Game updated. Refresh this page before joining online.',
    });
    ws.close(1008, 'Simulation version mismatch');
    return false;
  }

  function updateQueue() {
    queue.forEach((player, index) => send(player.ws, {
      type: 'queue',
      position: index + 1,
      waitingSeconds: Math.floor((Date.now() - player.queuedAt) / 1000),
    }));
  }

  function join(ws, format, preferredSide) {
    if (queue.length >= 100) {
      send(ws, { type: 'error', message: 'Match queue is full. Try again shortly.' });
      ws.close(1013, 'Queue full');
      return;
    }
    const player = {
      ws, token: randomBytes(24).toString('base64url'), queuedAt: Date.now(), format,
      stackSide: preferredSide === 'left' ? 'left' : 'right',
    };
    clients.set(ws, player);
    queue.push(player);
    tokens.set(player.token, player);
    updateQueue();
    const firstIndex = queue.findIndex((queued) => queued.format === format);
    const secondIndex = queue.findIndex((queued, index) => index > firstIndex && queued.format === format);
    if (firstIndex >= 0 && secondIndex >= 0) {
      const second = queue.splice(secondIndex, 1)[0];
      const first = queue.splice(firstIndex, 1)[0];
      const room = createRoom(first, second, rooms, tokens, hashEveryTick, includeState, format);
      rooms.set(room.id, room);
      updateQueue();
    }
  }

  function resume(ws, message) {
    const player = tokens.get(message.token);
    const room = player?.room;
    if (!player || !room || room.phase === 'ended' || player.disconnectedAt === null) {
      send(ws, { type: 'error', message: 'This match can no longer be resumed.' });
      ws.close(1008, 'Cannot resume');
      return;
    }
    if (Date.now() - player.disconnectedAt > DISCONNECT_GRACE_MS) {
      finishRoom(room, rooms, 'disconnect-timeout', tokens);
      return;
    }
    const afterTick = Number.isSafeInteger(message.afterTick) ? message.afterTick : -1;
    const earliest = room.tick - room.history.length;
    if (afterTick < earliest - 1 || afterTick > room.tick) {
      finishRoom(room, rooms, 'sync-error', tokens);
      return;
    }
    player.ws = ws;
    player.disconnectedAt = null;
    ws.player = player;
    clients.set(ws, player);
    send(ws, {
      type: 'resumed',
      side: player.side,
      format: room.format,
      simulationVersion: ONLINE_SIMULATION_VERSION,
      phase: room.phase,
      tick: room.tick,
      seed: room.game.seed,
      practice: room.game.practice,
      phaseStartTick: room.phaseStartTick,
      frames: room.history.filter((encoded) => JSON.parse(encoded).tick > afterTick).map((encoded) => JSON.parse(encoded)),
    });
    send(room.players[otherSide(player.side)].ws, { type: 'opponent-reconnected' });
  }

  function handleMessage(ws, message) {
    let data;
    try { data = JSON.parse(message.toString()); }
    catch {
      send(ws, { type: 'error', message: 'Invalid message.' });
      ws.close(1008, 'Invalid JSON');
      return;
    }
    if (!data || typeof data.type !== 'string') {
      send(ws, { type: 'error', message: 'Invalid message.' });
      ws.close(1008, 'Invalid message');
      return;
    }
    const player = clients.get(ws);
    if (data.type === 'join' && !player) {
      if (!requireSimulationVersion(ws, data)) return;
      if (data.format !== undefined && !['singles', 'partner'].includes(data.format)) {
        send(ws, { type: 'error', message: 'Choose a supported online match format.' });
        ws.close(1008, 'Unsupported match format');
        return;
      }
      if (data.stackSide !== undefined && !['left', 'right'].includes(data.stackSide)) {
        send(ws, { type: 'error', message: 'Choose a supported doubles side.' });
        ws.close(1008, 'Unsupported doubles side');
        return;
      }
      join(ws, data.format || 'singles', data.stackSide || 'right');
      return;
    }
    if (data.type === 'resume' && !player) {
      if (!requireSimulationVersion(ws, data)) return;
      resume(ws, data);
      return;
    }
    if (!player) {
      send(ws, { type: 'error', message: 'Join the queue first.' });
      ws.close(1008, 'Not joined');
      return;
    }
    if (data.type === 'leave') {
      if (player.room) finishRoom(player.room, rooms, 'opponent-left', tokens);
      else {
        const index = queue.indexOf(player);
        if (index >= 0) queue.splice(index, 1);
      }
      tokens.delete(player.token);
      ws.close(1000, 'Left');
      updateQueue();
      return;
    }
    const room = player.room;
    if (!room) return;
    if (data.type === 'state' && ['warmup', 'match'].includes(room.phase)) {
      if (data.side !== undefined && data.side !== player.side) {
        send(ws, { type: 'error', message: 'Input side does not match your assigned side.' });
        return;
      }
      if (!withinRate(player, 'stateTimes', 60)) {
        send(ws, { type: 'error', message: 'Input updates are arriving too quickly.' });
        return;
      }
      const state = normalizedState(room.game, player.side, data);
      if (!state) {
        send(ws, { type: 'error', message: 'Movement or aim is outside the playable range.' });
        return;
      }
      player.stateMessages.push(state);
      if (player.stateMessages.length > 4) player.stateMessages.shift();
    } else if (data.type === 'press' && ['warmup', 'match'].includes(room.phase)) {
      if (data.side !== undefined && data.side !== player.side) {
        send(ws, { type: 'error', message: 'Input side does not match your assigned side.' });
        return;
      }
      if (!['drive', 'slice', 'lob', 'flat'].includes(data.style)) {
        send(ws, { type: 'error', message: 'Unknown shot style.' });
        return;
      }
      if (!withinRate(player, 'actionTimes', 12)) {
        send(ws, { type: 'error', message: 'Too many shot actions were sent.' });
        return;
      }
      player.actions.push({ type: 'press', side: player.side, style: data.style });
    } else if (data.type === 'release' && ['warmup', 'match'].includes(room.phase)) {
      if (data.side !== undefined && data.side !== player.side) {
        send(ws, { type: 'error', message: 'Input side does not match your assigned side.' });
        return;
      }
      if (!withinRate(player, 'actionTimes', 12)) {
        send(ws, { type: 'error', message: 'Too many shot actions were sent.' });
        return;
      }
      player.actions.push({ type: 'release', side: player.side });
    } else if (data.type === 'hash') onHash(player, data, rooms, tokens);
    else if (data.type === 'rematch' && typeof data.accept === 'boolean') rematch(player, data.accept, rooms, tokens);
    if (player.actions.length > 8) player.actions.splice(0, player.actions.length - 8);
  }

  wss.on('connection', (ws) => {
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; ws.deadSince = null; });
    ws.on('message', (message) => handleMessage(ws, message));
    ws.on('close', () => {
      const player = clients.get(ws);
      if (!player) return;
      if (player.ws !== ws) return;
      if (player.room) player.disconnectedAt = ws.deadSince || Date.now();
      else {
        const index = queue.indexOf(player);
        if (index >= 0) queue.splice(index, 1);
        tokens.delete(player.token);
        updateQueue();
      }
    });
    ws.on('error', (error) => console.error('WebSocket client error:', error.message));
  });

  queueTimer = setInterval(updateQueue, 1000);
  heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.deadSince = ws.pingSentAt || Date.now();
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.pingSentAt = Date.now();
      ws.ping();
    }
  }, 2_000);

  return {
    server,
    wss,
    listen(port = 0, host = '127.0.0.1') {
      return new Promise((resolveListen, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.off('error', reject);
          resolveListen(server.address());
        });
      });
    },
    close() {
      clearInterval(queueTimer);
      clearInterval(heartbeat);
      for (const room of rooms.values()) if (room.timer) clearInterval(room.timer);
      for (const ws of wss.clients) ws.terminate();
      return new Promise((resolveClose, reject) => {
        wss.close((wsError) => {
          if (wsError) { reject(wsError); return; }
          if (!server.listening) { resolveClose(); return; }
          server.close((serverError) => serverError ? reject(serverError) : resolveClose());
        });
      });
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const app = createGameServer();
  const port = Number(process.env.PORT || 8080);
  app.listen(port, '0.0.0.0').then(({ port: listeningPort }) => {
    console.log(`Pickleball server listening on http://localhost:${listeningPort}`);
  }).catch((error) => {
    console.error('Unable to start the game server:', error);
    process.exitCode = 1;
  });
}
