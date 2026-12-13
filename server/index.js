import { randomBytes, randomInt } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createGzip } from 'node:zlib';
import { extname, resolve, sep, join } from 'node:path';
import { tmpdir } from 'node:os';
import { createCrewServer } from './crews.js';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Game } from '../src/game.js';
import { KITS } from '../src/athlete.js';
import { ONLINE_SIMULATION_VERSION } from '../src/constants.js';
import {
  onlineState, onlineStateHash, startOnlineMatch, initialOnlineStates, sanitizeName, sanitizeKit, sanitizeLevel, sanitizeMod,
  ONLINE_FORMATS, ONLINE_LENGTHS, ONLINE_TARGET, ONLINE_BEST_OF, SLOT_IDS, onlineAction, PRIVATE_ONLY, HUMAN_SLOTS, slotKey, sideOfKey,
  GESTURE_IDS, MATCH_INPUTS, TEST_INPUTS, TOSS_CALLS, TOSS_CHOICES,
} from '../src/online-state.js';
import { OPEN, WebSocketHub } from './websocket.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const TICK_RATE = 60;
const TICK_MS = 1000 / TICK_RATE;
const WARMUP_SECONDS = 30;
const WARMUP_TICKS = WARMUP_SECONDS * TICK_RATE;
const DISCONNECT_GRACE_MS = 10_000;
const HISTORY_LIMIT = TICK_RATE * 10;
const HASH_INTERVAL = TICK_RATE * 2;
const MAX_STAMP_AHEAD = 30; // an input may be stamped at most this many ticks ahead of the server
const INPUT_QUEUE_LIMIT = 160;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
const CODE_LENGTH = 5;
const CODE_IDLE_MS = 10 * 60_000;
const SIDES = ['near', 'far'];
const AI_NAMES = ['MILO', 'JUNO', 'REMY', 'SKYE', 'NOVA', 'ODIN', 'PIPER', 'RIO', 'SASHA', 'TEO', 'VERA', 'ZANE', 'KAI', 'LUCA'];
const AI_LOOKS = [
  { skin: '#e2b08a', hair: '#2b1d14', headwear: 'cap', ponytail: false },
  { skin: '#a86d4a', hair: '#0f0c0a', headwear: 'visor', ponytail: true },
  { skin: '#f3cfb3', hair: '#c8a060', headwear: 'visor', ponytail: true },
  { skin: '#7f4d31', hair: '#0f0c0a', headwear: 'none', ponytail: false },
  { skin: '#c98e66', hair: '#5a3a22', headwear: 'cap', ponytail: false },
  { skin: '#5b3522', hair: '#2b1d14', headwear: 'visor', ponytail: false },
];
const MIME = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
};

const send = (ws, message) => {
  if (ws?.readyState === OPEN) ws.send(JSON.stringify(message));
};
const otherSide = (side) => (side === 'near' ? 'far' : 'near');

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

// Old controls: press (hold) + release with drive/slice/lob/flat. New
// controls: a single press with drive/soft/lob/chop, an attack flag and the
// aim locked at the press. Both are accepted.
const SHOT_STYLES = ['drive', 'slice', 'lob', 'flat', 'soft', 'chop'];

const MISSED_PINGS_TO_DROP = 3; // heartbeat every 2 s
function withinRate(player, field, limit) {
  const now = Date.now();
  const recent = player[field] || (player[field] = []);
  while (recent.length && now - recent[0] >= 1000) recent.shift();
  if (recent.length >= limit) return false;
  recent.push(now);
  return true;
}

// ------------------------------------------------------------------ slots
// A room is four slots: near0, near1, far0, far1. Each is a human (a
// connected player) or an AI, or empty (singles uses only near0 / far0).
// Any slot can be a person (members: slot id -> player); the rest of a
// doubles court is filled with named AI players in the team's colours.
const NUMBERS = { near0: '7', near1: '8', far0: '3', far1: '4' };
function buildSlots(members, format) {
  const slots = { near0: null, near1: null, far0: null, far1: null };
  const taken = new Set();
  for (const id of SLOT_IDS) {
    const player = members[id];
    if (!player) continue;
    let name = player.name || 'PLAYER';
    for (let n = 2; taken.has(name); n++) name = `${(player.name || 'PLAYER').slice(0, 10)} ${n}`;
    taken.add(name);
    const kit = sanitizeKit(player.kit, name, KITS[sideOfKey(id)]);
    kit.number = NUMBERS[id]; // partners never share a number
    slots[id] = { kind: 'human', name, kit, level: sanitizeLevel(player.level), mod: sanitizeMod(player.mod), player };
  }
  // the same shirt on both teams is hard to read: the far team changes colour
  const nearShirt = (slots.near0 || slots.near1)?.kit.shirt;
  for (const id of ['far0', 'far1']) {
    if (slots[id] && slots[id].kit.shirt === nearShirt) {
      slots[id].kit.shirt = nearShirt === KITS.far.shirt ? '#1e66f5' : KITS.far.shirt;
      slots[id].kit.accent = '#ffffff';
    }
  }
  if (format !== 'singles') {
    const pool = AI_NAMES.filter((name) => !taken.has(name));
    for (const id of SLOT_IDS) {
      if (slots[id]) continue;
      const side = sideOfKey(id);
      const name = pool.splice(randomInt(pool.length), 1)[0];
      const look = AI_LOOKS[randomInt(AI_LOOKS.length)];
      const mate = slots[`${side}${id.endsWith('0') ? 1 : 0}`]?.kit || { ...KITS[side] };
      slots[id] = {
        kind: 'ai', name,
        kit: { ...mate, ...look, name, number: NUMBERS[id], glasses: false, hat: look.headwear === 'visor' ? '#ffffff' : mate.shorts },
        level: null, mod: sanitizeMod(null),
      };
    }
  }
  return slots;
}

function publicSlots(slots) {
  return Object.fromEntries(SLOT_IDS.map((id) => [id, slots[id] && { kind: slots[id].kind, name: slots[id].name, kit: slots[id].kit, level: slots[id].level ?? null, mod: slots[id].mod }]));
}

// members: slot id -> player (every person in the room). Players are then
// keyed by their Game control key: near / far, and near1 / far1 for partners.
function createRoom(members, { rooms, tokens, hashEveryTick, includeState, trackInputs, format, code = null }) {
  const seed = randomInt(1, 0x7fffffff);
  const stackSides = { near: (members.near0 || members.near1)?.stackSide || 'right', far: (members.far0 || members.far1)?.stackSide || 'right' };
  const players = Object.fromEntries(Object.entries(members).map(([id, player]) => [slotKey(id), player]));
  const slots = buildSlots(members, format);
  const game = new Game({ autoplay: false });
  startOnlineMatch(game, { seed, practice: true, format, stackSides, slots });

  const room = {
    id: randomBytes(9).toString('base64url'),
    code,
    game,
    format,
    bestOf: ONLINE_BEST_OF, // every online match is one game to 5
    stackSides,
    slots,
    players,
    tick: 0,
    phase: 'warmup',
    phaseTicks: 0,
    phaseStartTick: 0,
    history: [],
    expectedHashes: new Map(),
    states: initialOnlineStates(game),
    previousScore: JSON.stringify(game.match.score),
    timer: null,
    rematchVotes: {},
    ready: {},
    matchOver: false,
    tossCaller: null, // the player the server picked to call the coin
    coinSent: false, // the server's coin went out for this match
    serverActions: [], // actions the server adds to the next tick (its coin)
    includeState,
    hashEveryTick,
    inputLog: trackInputs ? [] : null,
  };
  for (const [key, player] of Object.entries(players)) {
    const side = sideOfKey(key);
    Object.assign(player, {
      side, key, slot: key.endsWith('1') ? key : `${key}0`, room, inputs: [], lastSeq: 0, ackSeq: 0, lastStamp: 0,
      onTime: 0, late: 0, actionTimes: [], stateTimes: [], disconnectedAt: null,
    });
    player.ws.player = player;
    send(player.ws, {
      type: 'matched',
      roomId: room.id,
      token: player.token,
      side,
      key,
      slot: player.slot,
      format,
      bestOf: ONLINE_BEST_OF,
      target: ONLINE_TARGET,
      private: !!code,
      stackSides,
      slots: publicSlots(slots),
      simulationVersion: ONLINE_SIMULATION_VERSION,
      seed,
      phase: room.phase,
      warmupSeconds: WARMUP_SECONDS,
      tick: room.tick,
    });
  }
  room.timer = setInterval(() => tickRoom(room, rooms, tokens), TICK_MS);
  return room;
}

// Inputs are stamped with the tick the client applied them at. They wait
// here until that tick; anything stamped in the past is applied now (late).
function tickRoom(room, rooms, tokens) {
  const now = Date.now();
  for (const player of Object.values(room.players)) {
    if (player.disconnectedAt && now - player.disconnectedAt > DISCONNECT_GRACE_MS) {
      // gone for good after the start: a loss for their team; in the warm-up the room is just void
      forfeitRoom(room, player, 'disconnect');
      finishRoom(room, rooms, 'disconnect-timeout', tokens);
      return;
    }
  }
  if (room.phase === 'ended') return;

  const T = room.tick + 1;
  // the server's own actions first (its coin, flipped after the call so no client knows it early)
  const actions = room.serverActions.splice(0);
  for (const [key, player] of Object.entries(room.players)) {
    const queue = player.inputs;
    while (queue.length && queue[0].stamp <= T) {
      const input = queue.shift();
      if (input.stamp < T) player.late++; else player.onTime++;
      if (input.kind === 'state') room.states[key] = input.state;
      else actions.push(onlineAction(input, key, input.stamp));
      if (input.seq) player.ackSeq = input.seq;
      room.inputLog?.push({ side: key, seq: input.seq, kind: input.kind, stamp: input.stamp, applied: T, arrived: input.arrived });
    }
  }
  const frame = {
    type: 'tick',
    tick: T,
    phase: room.phase,
    states: room.states,
    actions,
    acks: acksOf(room),
  };
  room.game.applyOnlineTick(frame);
  room.tick = T;
  room.phaseTicks++;

  const score = JSON.stringify(room.game.match.score);
  const pointBoundary = score !== room.previousScore;
  room.previousScore = score;
  if (room.hashEveryTick || room.tick % HASH_INTERVAL === 0 || pointBoundary) frame.hash = onlineStateHash(room.game);
  if (room.includeState) frame.debugState = onlineState(room.game);
  const encoded = JSON.stringify(frame);
  room.history.push(encoded);
  if (room.history.length > HISTORY_LIMIT) room.history.shift();
  for (const player of Object.values(room.players)) if (player.ws?.readyState === OPEN) player.ws.send(encoded);
  if (frame.hash) {
    room.expectedHashes.set(room.tick, frame.hash);
    for (const tick of room.expectedHashes.keys()) {
      if (tick < room.tick - HISTORY_LIMIT) room.expectedHashes.delete(tick);
    }
  }

  // the call is in: flip the coin for the next tick
  const toss = room.game.toss;
  if (room.phase === 'match' && !room.coinSent && toss?.phase === 'flip' && toss.coin === null) {
    room.coinSent = true;
    room.serverActions.push({ type: 'toss-flip', result: randomInt(2) ? 'heads' : 'tails' });
  }

  if (room.phase === 'warmup' && (room.phaseTicks >= WARMUP_TICKS || Object.keys(room.players).every((key) => room.ready[key]))) {
    beginMatch(room, 'match-start');
  } else if (room.phase === 'match' && room.game.state === 'over') {
    room.phase = 'ended';
    room.matchOver = true;
    for (const player of Object.values(room.players)) send(player.ws, {
      type: 'match-ended',
      winner: room.game.match.winner,
      reason: 'finished',
      forfeit: null,
      score: room.game.match.score,
      games: room.game.match.history,
      tick: room.tick,
    });
  }
}

// A player left (or lost the connection for good) after the match started: their
// team forfeits. The others are told the winner and why; the warm-up stays void.
function forfeitRoom(room, leaver, reason) {
  if (room.phase !== 'match' || room.game.state === 'over') return false;
  const side = leaver.side;
  room.game.forfeit(side, reason);
  room.phase = 'ended';
  room.matchOver = false;
  for (const player of Object.values(room.players)) {
    if (player === leaver) continue;
    send(player.ws, {
      type: 'match-ended',
      winner: room.game.match.winner,
      reason,
      forfeit: side,
      score: room.game.match.score,
      games: room.game.gamesPlayed(),
      tick: room.tick,
    });
  }
  return true;
}

function beginMatch(room, type) {
  const seed = randomInt(1, 0x7fffffff);
  // the server picks who calls the coin, from the people in the room
  const humans = Object.keys(room.players).sort();
  room.tossCaller = humans[randomInt(humans.length)];
  room.coinSent = false;
  room.serverActions = [];
  startOnlineMatch(room.game, {
    seed, practice: false, format: room.format, stackSides: room.stackSides, slots: room.slots, toss: { callerKey: room.tossCaller },
  });
  room.states = initialOnlineStates(room.game);
  room.phase = 'match';
  room.phaseTicks = 0;
  room.phaseStartTick = room.tick;
  room.matchOver = false;
  room.rematchVotes = {};
  room.ready = {};
  room.history = [];
  room.previousScore = JSON.stringify(room.game.match.score);
  // inputs made for the old phase are dropped (and acknowledged so clients stop predicting them)
  for (const player of Object.values(room.players)) {
    while (player.inputs.length && player.inputs[0].stamp <= room.tick) {
      const input = player.inputs.shift();
      if (input.seq) player.ackSeq = input.seq;
    }
  }
  for (const player of Object.values(room.players)) send(player.ws, {
    type,
    seed,
    tick: room.tick,
    format: room.format,
    bestOf: room.bestOf,
    target: ONLINE_TARGET,
    stackSides: room.stackSides,
    slots: publicSlots(room.slots),
    tossCaller: room.tossCaller,
    acks: acksOf(room),
    simulationVersion: ONLINE_SIMULATION_VERSION,
  });
}

const acksOf = (room) => Object.fromEntries(Object.entries(room.players).map(([key, player]) => [key, player.ackSeq]));
const others = (room, player) => Object.values(room.players).filter((member) => member !== player);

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

function onHash(player, message, rooms, tokens) {
  const room = player.room;
  if (room.phase === 'ended' && !room.matchOver) return;
  const expected = room.expectedHashes.get(message.tick);
  if (!expected || typeof message.hash !== 'string') return;
  if (expected !== message.hash) {
    console.error(`Online simulation mismatch in room ${room.id} at tick ${message.tick}: expected ${expected}, received ${message.hash} from ${player.key}.`);
    finishRoom(room, rooms, 'sync-error', tokens);
  }
}

function rematch(player, accepted, rooms, tokens) {
  const room = player.room;
  if (room.phase !== 'ended' || !room.matchOver) return;
  if (!accepted) {
    finishRoom(room, rooms, 'rematch-declined', tokens);
    return;
  }
  room.rematchVotes[player.key] = true;
  if (!Object.keys(room.players).every((key) => room.rematchVotes[key])) {
    for (const member of others(room, player)) if (!room.rematchVotes[member.key]) send(member.ws, { type: 'rematch-waiting' });
    return;
  }
  for (const member of Object.values(room.players)) member.inputs.length = 0;
  beginMatch(room, 'rematch-start');
}

function inviteCode(invites) {
  for (;;) {
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    if (!invites.has(code)) return code;
  }
}

export function createGameServer({ heartbeatMs = 2_000, serveStatic = true, hashEveryTick = false, includeState = false, trackInputs = false, codeIdleMs = CODE_IDLE_MS, crewFile = process.env.CREW_DATA_FILE || join(tmpdir(), 'center-court-crews.json') } = {}) {
  // PB_TEST=1 (testing only): a crew clock that /test/clock?advance=<ms> moves forward, so a battle's
  // window opens without waiting for it. Never on unless the server is started with PB_TEST=1.
  const testClock = process.env.PB_TEST === '1' ? { skew: 0 } : null;
  const crews = createCrewServer({ file: crewFile, ...(testClock ? { now: () => Date.now() + testClock.skew } : {}) });
  const queue = [];
  const rooms = new Map();
  const tokens = new Map();
  const invites = new Map(); // code -> { host, format, bestOf, timer }
  const clients = new WeakMap();
  const roomOptions = { rooms, tokens, hashEveryTick, includeState, trackInputs };
  let queueTimer;
  let heartbeat;

  const server = createServer((request, response) => {
    if (testClock && request.url?.startsWith('/test/clock')) {
      const u = new URL(request.url, 'http://localhost');
      testClock.skew += Math.max(0, Number(u.searchParams.get('advance')) || 0);
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, now: Date.now() + testClock.skew, skew: testClock.skew }));
      return;
    }
    if (crews.http(request, response)) return;
    if (!serveStatic) {
      response.writeHead(404).end();
      return;
    }
    const requested = new URL(request.url || '/', 'http://localhost').pathname;
    const relative = requested === '/' ? 'index.html' : requested.slice(1);
    let file = resolve(ROOT, relative);
    // a folder serves its index.html (reading a folder as a file crashed the whole server: EISDIR)
    if (existsSync(file) && statSync(file).isDirectory()) {
      if (!requested.endsWith('/')) { response.writeHead(301, { location: `${requested}/` }).end(); return; } // so its relative links resolve
      file = resolve(file, 'index.html');
    }
    if (!file.startsWith(`${ROOT}${sep}`) || !existsSync(file) || file.slice(ROOT.length).includes(`${sep}.`)) { // never serve .git and other dot files
      response.writeHead(404).end('Not found');
      return;
    }
    const fail = () => { if (!response.headersSent) response.writeHead(500); response.end(); };
    const type = MIME[extname(file)] || 'application/octet-stream';
    // text assets compress ~4x, which matters most for the game bundle
    if (/\bgzip\b/.test(request.headers['accept-encoding'] || '') && /^(text|application\/(javascript|json))/.test(type)) {
      response.writeHead(200, { 'content-type': type, 'content-encoding': 'gzip', vary: 'Accept-Encoding' });
      createReadStream(file).on('error', fail).pipe(createGzip({ level: 6 })).pipe(response);
      return;
    }
    response.writeHead(200, { 'content-type': type });
    createReadStream(file).on('error', fail).pipe(response);
  });
  const wss = new WebSocketHub({ maxPayload: 2048 });

  server.on('upgrade', (request, socket, head) => {
    if (new URL(request.url || '/', 'http://localhost').pathname !== '/match') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => wss.emit('connection', ws, request));
  });

  function reject(ws, message, reason, code) {
    send(ws, { type: 'error', ...(code ? { code } : {}), message });
    ws.close(1008, reason);
  }

  function requireSimulationVersion(ws, message) {
    if (message.simulationVersion === ONLINE_SIMULATION_VERSION) return true;
    reject(ws, 'Update available. Refresh to play online.', 'Simulation version mismatch', 'simulation-version-mismatch');
    return false;
  }

  function updateQueue() {
    queue.forEach((player, index) => send(player.ws, {
      type: 'queue',
      position: index + 1,
      waitingSeconds: Math.floor((Date.now() - player.queuedAt) / 1000),
    }));
  }

  // Validates the common fields of join / host; null (after replying) if invalid.
  function newPlayer(ws, data) {
    const format = data.format ?? 'singles';
    const bestOf = data.bestOf ?? 1;
    if (!ONLINE_FORMATS.includes(format)) { reject(ws, 'Choose a supported online match format.', 'Unsupported match format'); return null; }
    // older clients may still ask for best of 3: every online match is one game to 5
    if (!ONLINE_LENGTHS.includes(bestOf)) { reject(ws, 'Online matches are one game to 5.', 'Unsupported match length'); return null; }
    if (data.stackSide !== undefined && !['left', 'right'].includes(data.stackSide)) { reject(ws, 'Choose a supported doubles side.', 'Unsupported doubles side'); return null; }
    const player = {
      ws, token: randomBytes(24).toString('base64url'), queuedAt: Date.now(), format, bestOf: ONLINE_BEST_OF,
      stackSide: data.stackSide === 'left' ? 'left' : 'right',
      name: sanitizeName(data.name) || 'PLAYER',
      kit: data.kit && typeof data.kit === 'object' ? data.kit : null,
      level: sanitizeLevel(data.level),
      mod: data.mod && typeof data.mod === 'object' ? sanitizeMod(data.mod) : null,
    };
    clients.set(ws, player);
    tokens.set(player.token, player);
    return player;
  }

  function join(ws, data) {
    if (queue.length >= 100) {
      send(ws, { type: 'error', message: 'Match queue is full. Try again shortly.' });
      ws.close(1013, 'Queue full');
      return;
    }
    if (PRIVATE_ONLY.includes(data.format)) { reject(ws, 'Team Up and Full Court are played in a private room. Create one and share the code.', 'Private format'); return; }
    const player = newPlayer(ws, data);
    if (!player) return;
    queue.push(player);
    updateQueue();
    // only players who chose the same format meet (every match is one game to 5)
    const same = (queued) => queued.format === player.format;
    const firstIndex = queue.findIndex(same);
    const secondIndex = queue.findIndex((queued, index) => index > firstIndex && same(queued));
    if (firstIndex >= 0 && secondIndex >= 0) {
      const second = queue.splice(secondIndex, 1)[0];
      const first = queue.splice(firstIndex, 1)[0];
      const room = createRoom({ near0: first, far0: second }, { ...roomOptions, format: player.format });
      rooms.set(room.id, room);
      updateQueue();
    }
  }

  function dropInvite(code) {
    const invite = invites.get(code);
    if (!invite) return;
    clearTimeout(invite.timer);
    invites.delete(code);
  }

  // the host leaving closes the room; anyone else just frees their place
  function leaveInvite(player) {
    const invite = invites.get(player.invite);
    if (!invite) return;
    if (invite.host === player) { for (const m of invite.members) if (m !== player) reject(m.ws, 'The host closed the room.', 'Host left', 'room-closed'); dropInvite(player.invite); return; }
    invite.members = invite.members.filter((m) => m !== player);
    for (const m of invite.members) send(m.ws, { type: 'hosted', code: player.invite, format: invite.format, bestOf: invite.bestOf, need: invite.need, joined: invite.members.length, names: invite.members.map((x) => x.name) });
  }

  function host(ws, data) {
    if (invites.size >= 500) {
      send(ws, { type: 'error', message: 'Too many private rooms are open. Try again shortly.' });
      ws.close(1013, 'Too many rooms');
      return;
    }
    const player = newPlayer(ws, data);
    if (!player) return;
    const code = inviteCode(invites);
    player.invite = code;
    // people fill the room in join order: the host first, then the slots of HUMAN_SLOTS[format]
    const invite = { host: player, members: [player], need: HUMAN_SLOTS[player.format].length, format: player.format, bestOf: player.bestOf, timer: null };
    invite.touch = () => {
      clearTimeout(invite.timer);
      invite.timer = setTimeout(() => {
        dropInvite(code);
        tokens.delete(player.token);
        reject(player.ws, 'Room code expired after 10 minutes. Create a new one.', 'Room expired', 'room-expired');
      }, codeIdleMs);
    };
    invite.touch();
    invites.set(code, invite);
    send(ws, { type: 'hosted', code, format: player.format, bestOf: player.bestOf, need: invite.need, joined: 1, expiresInSeconds: Math.round(codeIdleMs / 1000) });
  }

  function joinCode(ws, data) {
    const code = typeof data.code === 'string' ? data.code.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
    const invite = invites.get(code);
    if (!invite || invite.host.ws.readyState !== OPEN) {
      reject(ws, 'No room with that code. Check it with your friend and try again.', 'Room not found', 'room-not-found');
      return;
    }
    const player = newPlayer(ws, { ...data, format: invite.format, bestOf: invite.bestOf });
    if (!player) return;
    invite.members = invite.members.filter((member) => member.ws.readyState === OPEN);
    invite.members.push(player);
    player.invite = code;
    invite.touch();
    if (invite.members.length < invite.need) {
      // a four-player room: tell everyone who's in so far
      for (const member of invite.members) send(member.ws, { type: 'hosted', code, format: invite.format, bestOf: invite.bestOf, need: invite.need, joined: invite.members.length, names: invite.members.map((m) => m.name) });
      return;
    }
    dropInvite(code);
    for (const member of invite.members) member.invite = null;
    let order = HUMAN_SLOTS[invite.format];
    // one-a-side rooms: a coin toss decides who starts on which end
    if (order.length === 2 && order[1] === 'far0' && randomInt(2)) order = ['far0', 'near0'];
    const members = Object.fromEntries(invite.members.map((member, i) => [order[i], member]));
    const room = createRoom(members, { ...roomOptions, format: invite.format, bestOf: invite.bestOf, code });
    rooms.set(room.id, room);
  }

  function resume(ws, message) {
    const player = tokens.get(message.token);
    const room = player?.room;
    if (!player || !room || room.phase === 'ended' || player.disconnectedAt === null) {
      reject(ws, 'This match can no longer be resumed.', 'Cannot resume');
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
      key: player.key,
      slot: player.slot,
      format: room.format,
      bestOf: room.bestOf,
      target: ONLINE_TARGET,
      stackSides: room.stackSides,
      slots: publicSlots(room.slots),
      tossCaller: room.phase === 'match' ? room.tossCaller : null,
      simulationVersion: ONLINE_SIMULATION_VERSION,
      phase: room.phase,
      tick: room.tick,
      seed: room.game.seed,
      practice: room.game.practice,
      phaseStartTick: room.phaseStartTick,
      lastSeq: player.lastSeq,
      frames: room.history.map((encoded) => JSON.parse(encoded)).filter((frame) => frame.tick > afterTick),
    });
    for (const member of others(room, player)) send(member.ws, { type: 'opponent-reconnected' });
  }

  // A stamped input waits for its tick. Stamps are clamped to at most
  // MAX_STAMP_AHEAD ticks ahead and never go backwards for a player.
  function queueInput(player, data, input) {
    const room = player.room;
    if (Number.isSafeInteger(data.seq) && data.seq > 0) {
      if (data.seq <= player.lastSeq) return; // a resend after reconnecting
      player.lastSeq = data.seq;
      input.seq = data.seq;
    } else input.seq = 0;
    let stamp = Number.isSafeInteger(data.tick) ? data.tick : room.tick + 1;
    stamp = Math.max(Math.min(stamp, room.tick + MAX_STAMP_AHEAD), player.lastStamp);
    player.lastStamp = stamp;
    input.stamp = stamp;
    input.arrived = room.tick;
    if (player.inputs.length >= INPUT_QUEUE_LIMIT) {
      send(player.ws, { type: 'error', message: 'Inputs are arriving too quickly.' });
      return;
    }
    player.inputs.push(input);
  }

  function handleMessage(ws, message) {
    let data;
    try { data = JSON.parse(message.toString()); }
    catch {
      reject(ws, 'Invalid message.', 'Invalid JSON');
      return;
    }
    if (!data || typeof data.type !== 'string') {
      reject(ws, 'Invalid message.', 'Invalid message');
      return;
    }
    const player = clients.get(ws);
    if ((data.type === 'join' || data.type === 'host') && !player) {
      if (!requireSimulationVersion(ws, data)) return;
      if (data.type === 'host') host(ws, data);
      else if (data.code !== undefined) joinCode(ws, data);
      else join(ws, data);
      return;
    }
    if (data.type === 'resume' && !player) {
      if (!requireSimulationVersion(ws, data)) return;
      resume(ws, data);
      return;
    }
    if (!player) {
      reject(ws, 'Join the queue first.', 'Not joined');
      return;
    }
    if (data.type === 'ping') {
      if (withinRate(player, 'pingTimes', 20)) send(ws, { type: 'pong', id: data.id, t: data.t });
      if (player.invite) invites.get(player.invite)?.touch();
      return;
    }
    if (data.type === 'leave') {
      if (player.room) {
        // leaving after the start forfeits the match (the others win); in the warm-up it is void
        forfeitRoom(player.room, player, 'forfeit');
        finishRoom(player.room, rooms, 'opponent-left', tokens);
      } else {
        const index = queue.indexOf(player);
        if (index >= 0) queue.splice(index, 1);
        if (player.invite) leaveInvite(player);
      }
      tokens.delete(player.token);
      ws.close(1000, 'Left');
      updateQueue();
      return;
    }
    const room = player.room;
    if (!room) return;
    const playing = ['warmup', 'match'].includes(room.phase);
    if (['state', 'press', 'release', ...MATCH_INPUTS].includes(data.type) && data.side !== undefined && data.side !== player.key && data.side !== player.side) {
      send(ws, { type: 'error', message: 'Input side does not match your assigned side.' });
      return;
    }
    if (data.type === 'state' && playing) {
      if (!withinRate(player, 'stateTimes', 120)) {
        send(ws, { type: 'error', message: 'Input updates are arriving too quickly.' });
        return;
      }
      const state = normalizedState(room.game, player.side, data);
      if (!state) {
        send(ws, { type: 'error', message: 'Movement or aim is outside the playable range.' });
        return;
      }
      queueInput(player, data, { kind: 'state', state });
    } else if (data.type === 'press' && playing) {
      if (!SHOT_STYLES.includes(data.style)) {
        send(ws, { type: 'error', message: 'Unknown shot style.' });
        return;
      }
      if (data.attack !== undefined && typeof data.attack !== 'boolean') {
        send(ws, { type: 'error', message: 'Invalid shot attack flag.' });
        return;
      }
      let aim;
      if (data.aim !== undefined) {
        aim = Number.isFinite(data.aim?.x) && Number.isFinite(data.aim?.z) ? room.game.clampAim({ x: data.aim.x, z: data.aim.z }, player.side) : null;
        if (!aim || aim.x !== data.aim.x || aim.z !== data.aim.z) {
          send(ws, { type: 'error', message: 'Shot aim is outside the playable range.' });
          return;
        }
      }
      if (!withinRate(player, 'actionTimes', 12)) {
        send(ws, { type: 'error', message: 'Too many shot actions were sent.' });
        return;
      }
      queueInput(player, data, { kind: 'press', style: data.style, attack: data.attack, aim });
    } else if (data.type === 'release' && playing) {
      if (!withinRate(player, 'actionTimes', 12)) {
        send(ws, { type: 'error', message: 'Too many shot actions were sent.' });
        return;
      }
      queueInput(player, data, { kind: 'release' });
    } else if (MATCH_INPUTS.includes(data.type) && room.phase === 'match') {
      // the toss call and pick, a timeout, ending one early: stamped like shots, checked by the match itself
      if (data.type === 'toss-call' && !TOSS_CALLS.includes(data.call)) { send(ws, { type: 'error', message: 'Call heads or tails.' }); return; }
      if (data.type === 'toss-choose' && !TOSS_CHOICES.includes(data.choice)) { send(ws, { type: 'error', message: 'Unknown toss choice.' }); return; }
      if (!withinRate(player, 'actionTimes', 12)) {
        send(ws, { type: 'error', message: 'Too many actions were sent.' });
        return;
      }
      const input = { kind: data.type };
      if (data.type === 'toss-call') input.call = data.call;
      if (data.type === 'toss-choose') input.choice = data.choice;
      queueInput(player, data, input);
    } else if (testClock && TEST_INPUTS.includes(data.type) && room.phase === 'match') {
      queueInput(player, data, { kind: data.type }); // PB_TEST=1 only: the walk's "win this point"
    } else if (data.type === 'gesture') {
      // a preset gesture: relayed to the others, never part of the match
      if (!GESTURE_IDS.includes(data.gesture) || !withinRate(player, 'gestureTimes', 2)) return;
      for (const member of others(room, player)) send(member.ws, { type: 'gesture', from: player.key, slot: player.slot, name: room.slots[player.slot]?.name, gesture: data.gesture });
    } else if (data.type === 'ready' && room.phase === 'warmup') {
      room.ready[player.key] = true;
      const ready = Object.fromEntries(Object.keys(room.players).map((key) => [key, !!room.ready[key]]));
      for (const member of Object.values(room.players)) send(member.ws, { type: 'ready-state', ready });
    } else if (data.type === 'hash') onHash(player, data, rooms, tokens);
    else if (data.type === 'rematch' && typeof data.accept === 'boolean') rematch(player, data.accept, rooms, tokens);
  }

  wss.on('connection', (ws) => {
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; ws.deadSince = null; ws.missedPings = 0; });
    ws.on('message', (message) => handleMessage(ws, message));
    ws.on('close', () => {
      const player = clients.get(ws);
      if (!player) return;
      if (player.ws !== ws) return;
      if (player.room) player.disconnectedAt = ws.deadSince || Date.now();
      else {
        const index = queue.indexOf(player);
        if (index >= 0) queue.splice(index, 1);
        if (player.invite) leaveInvite(player);
        tokens.delete(player.token);
        updateQueue();
      }
    });
    ws.on('error', (error) => console.error('WebSocket client error:', error.message));
  });

  queueTimer = setInterval(updateQueue, 1000);
  heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      // three unanswered pings in a row (about 6 s), not one: a phone loading its first arena can stall its
      // page for 2-3 s, and a browser answers pings only when the page runs, so one missed ping used to drop a
      // player who had just pressed Find match (seen in the 2026-12-13 walk). The disconnect grace still
      // counts from the first unanswered ping.
      if (!ws.isAlive) {
        if (!ws.deadSince) ws.deadSince = ws.pingSentAt || Date.now();
        ws.missedPings = (ws.missedPings || 0) + 1;
        if (ws.missedPings >= MISSED_PINGS_TO_DROP) { ws.terminate(); continue; }
      }
      ws.isAlive = false;
      ws.pingSentAt = Date.now();
      ws.ping();
    }
  }, heartbeatMs);

  return {
    server,
    wss,
    rooms,
    invites,
    crews,
    listen(port = 0, host = '127.0.0.1') {
      return new Promise((resolveListen, rejectListen) => {
        server.once('error', rejectListen);
        server.listen(port, host, () => {
          server.off('error', rejectListen);
          resolveListen(server.address());
        });
      });
    },
    close() {
      clearInterval(queueTimer);
      clearInterval(heartbeat);
      crews.close();
      for (const room of rooms.values()) if (room.timer) clearInterval(room.timer);
      for (const invite of invites.values()) clearTimeout(invite.timer);
      for (const ws of wss.clients) ws.terminate();
      return new Promise((resolveClose, rejectClose) => {
        wss.close((wsError) => {
          if (wsError) { rejectClose(wsError); return; }
          if (!server.listening) { resolveClose(); return; }
          server.close((serverError) => serverError ? rejectClose(serverError) : resolveClose());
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
