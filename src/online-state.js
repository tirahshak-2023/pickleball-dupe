import { KITS } from './athlete.js';
import { applyMod } from './game.js';
import { TOSS_CHOICES } from './rules.js';

const quantize = (value) => Math.round(value * 1e6) / 1e6;
const vector = (value) => value ? [quantize(value.x), quantize(value.y), quantize(value.z)] : null;

// ------------------------------------------------------------------ online match setup
// Shared by the server and every client so all of them build the same match.
// singles · partner = doubles, each human with an AI partner · team = two friends as partners vs an AI pair
// · full = four players online. team / full are private rooms (a code).
export const ONLINE_FORMATS = ['singles', 'partner', 'team', 'full'];
export const PRIVATE_ONLY = ['team', 'full'];
// Room slot ('near0') <-> Game control key ('near'); partners are near1 / far1.
export const slotKey = (slot) => (slot.endsWith('0') ? slot.slice(0, -1) : slot);
export const keySlot = (key) => (key.endsWith('1') ? key : `${key}0`);
export const sideOfKey = (key) => (key.startsWith('near') ? 'near' : 'far');
// Which slots are people, by format (join order for private rooms: host first).
export const HUMAN_SLOTS = { singles: ['near0', 'far0'], partner: ['near0', 'far0'], team: ['near0', 'near1'], full: ['near0', 'near1', 'far0', 'far1'] };
// Online is always one game to 5, win by 2 (side-out scoring). A request for
// best of 3 (older clients) is still accepted and played as one game.
export const ONLINE_LENGTHS = [1, 3];
export const ONLINE_BEST_OF = 1;
export const ONLINE_TARGET = 5;
export const ONLINE_WIN_BY = 2;
export const ONLINE_FORMAT = Object.freeze({ target: ONLINE_TARGET, bestOf: ONLINE_BEST_OF, winBy: ONLINE_WIN_BY });
export const SLOT_IDS = ['near0', 'near1', 'far0', 'far1'];
// Preset gestures (no chat): relayed between players, shown by the HUD, never simulated.
export const GESTURES = [
  { id: 'clap', label: 'Clap' },
  { id: 'thumbs', label: 'Thumbs up' },
  { id: 'gg', label: 'Good game' },
  { id: 'sorry', label: 'Sorry' },
  { id: 'nice', label: 'Nice shot' },
  { id: 'letsgo', label: "Let's go" },
];
export const GESTURE_IDS = GESTURES.map((g) => g.id);
// Stamped match inputs that are not shots: the toss call and pick, a timeout and its early end.
export const MATCH_INPUTS = ['toss-call', 'toss-choose', 'timeout', 'resume'];
// Testing only: the server takes these only when started with PB_TEST=1 (a walk wins a point online the way
// __pbTest.point does offline, so an online result screen can be walked).
export const TEST_INPUTS = ['test-point'];
export const TOSS_CALLS = ['heads', 'tails'];
export { TOSS_CHOICES };

// Level (2.00 .. 8.00) and gear multipliers carried by each slot (architecture §3.3 mod).
const LEVEL_RANGE = [2, 8];
const MOD_RANGE = [0.85, 1.15]; // the most any one gear multiplier may change online
const MOD_KEYS = ['speed', 'accel', 'power', 'quality', 'drain', 'recovery', 'strain', 'grip'];
const START_ENERGY_MIN = 0.5;

export function sanitizeLevel(level) {
  const n = Number(level);
  return Number.isFinite(n) ? Math.round(Math.min(LEVEL_RANGE[1], Math.max(LEVEL_RANGE[0], n)) * 100) / 100 : null;
}

// A neutral mod unless every field is a finite number in range (rounded so all machines agree).
export function sanitizeMod(mod) {
  const out = Object.fromEntries(MOD_KEYS.map((k) => [k, 1]));
  out.startEnergy = 1;
  out.injuries = [];
  if (!mod || typeof mod !== 'object') return out;
  for (const k of MOD_KEYS) {
    const v = Number(mod[k]);
    if (Number.isFinite(v)) out[k] = Math.round(Math.min(MOD_RANGE[1], Math.max(MOD_RANGE[0], v)) * 1000) / 1000;
  }
  const e = Number(mod.startEnergy);
  if (Number.isFinite(e)) out.startEnergy = Math.round(Math.min(1, Math.max(START_ENERGY_MIN, e)) * 1000) / 1000;
  return out;
}

// toss: { callerKey } (match phase only): the player the server chose to call the coin.
export function startOnlineMatch(game, { seed, localSide = 'near', localKey = null, practice = false, format = 'singles', stackSides = { near: 'right', far: 'right' }, slots = null, toss = null }) {
  const doubles = format !== 'singles';
  const humans = (HUMAN_SLOTS[format] || HUMAN_SLOTS.singles).map(slotKey);
  game.autoplay = false;
  game.assist = false;
  game.autoReplay = false;
  // everyone online plays the same way: your player runs the ball down (WASD / a tap sets where you
  // wait), you choose the shot and time it with the press. Phones and keyboards are on equal terms.
  game.controls = { movement: 'hybrid', timing: 'manual', safe: false };
  // calls name the team in doubles ("Point · ANNA / BEN")
  const team = (side) => [slots?.[`${side}0`]?.name, doubles ? slots?.[`${side}1`]?.name : null].filter(Boolean).join(' / ');
  const sides = Object.fromEntries(['near', 'far'].map((side) => [side, (doubles ? [0, 1] : [0]).map((i) => ({
    id: `${side}${i}`, name: slots?.[`${side}${i}`]?.name || (i ? 'PARTNER' : side.toUpperCase()),
  }))]));
  game.newMatch({
    format: ONLINE_FORMAT, seed, online: true, localSide, localKey: localKey || localSide, humans, practice, doubles, stackSides, stackingEnabled: doubles,
    toss: practice ? null : { callerKey: toss?.callerKey ?? null }, recordMeta: { mode: 'online', sides },
  });
  // handedness changes where players stand, so every machine takes it from the same slots
  for (const id of SLOT_IDS) { const a = game[SLOT_ATHLETE[id]]; if (a) a.hs = slots?.[id]?.kit?.lefty ? -1 : 1; }
  // gear: the same slot multipliers on every machine (neutral when a slot has none)
  for (const id of SLOT_IDS) {
    const a = game[SLOT_ATHLETE[id]];
    if (a && game.activeAthletes().includes(a) && slots?.[id]?.mod) applyMod(a, sanitizeMod(slots[id].mod));
  }
  if (slots) game.names = { near: team('near') || 'Near', far: team('far') || 'Far' };
}

// What the server holds for a side before that player sends any input.
export function initialOnlineState(game, key) {
  return { move: { x: 0, z: 0 }, aim: game.clampAim(game.aims[key], sideOfKey(key)) };
}
// Starting move/aim for every person in the match, by control key.
export function initialOnlineStates(game) {
  return Object.fromEntries(game.humanKeys.map((key) => [key, initialOnlineState(game, key)]));
}

// Display names: 1–12 characters, A–Z 0–9 space . - ', upper case.
export function sanitizeName(name) {
  const clean = String(name ?? '').toUpperCase().replace(/[^A-Z0-9 .'-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 12).trim();
  return clean || null;
}

const HEX = /^#[0-9a-f]{6}$/i;
const KIT_COLORS = ['skin', 'shirt', 'accent', 'shorts', 'shoe', 'sole', 'sock', 'hair', 'hat', 'paddleA', 'paddleB'];

// Kits are cosmetic only: colours, hair and headwear. Anything unexpected falls back to the default kit.
export function sanitizeKit(kit, name, fallback = KITS.near) {
  const source = kit && typeof kit === 'object' ? kit : {};
  const out = {
    name: sanitizeName(name) || fallback.name,
    number: typeof source.number === 'string' && /^\d{1,2}$/.test(source.number) ? source.number : fallback.number,
    brand: (typeof source.brand === 'string' && sanitizeName(source.brand)?.replace(/[^A-Z]/g, '').slice(0, 8)) || fallback.brand,
  };
  for (const field of KIT_COLORS) out[field] = typeof source[field] === 'string' && HEX.test(source[field]) ? source[field].toLowerCase() : fallback[field];
  out.headwear = ['cap', 'visor', 'none'].includes(source.headwear) ? source.headwear : fallback.headwear;
  out.glasses = source.glasses === true;
  out.ponytail = source.ponytail === true;
  out.lefty = source.lefty === true;
  out.height = ['short', 'tall'].includes(source.height) ? source.height : 'medium';
  out.build = ['slim', 'strong'].includes(source.build) ? source.build : 'athletic';
  return out;
}

// A press / release as it appears in a tick frame (server and client prediction
// build it the same way). New-style presses carry attack, the locked aim and
// the tick they were stamped for.
export function onlineAction(input, side, stamp) {
  const action = { type: input.kind, side };
  if (input.style) action.style = input.style;
  if (input.attack !== undefined) action.attack = input.attack;
  if (input.aim) action.aim = { x: input.aim.x, z: input.aim.z };
  if (input.call) action.call = input.call;
  if (input.choice) action.choice = input.choice;
  if (input.kind === 'press' && (input.attack !== undefined || input.aim)) action.tick = stamp;
  return action;
}

// Slot id ('near0') -> the athlete key Game.setKits understands.
export const SLOT_ATHLETE = { near0: 'near', near1: 'nearPartner', far0: 'far', far1: 'farPartner' };

export function kitsFromSlots(slots) {
  const kits = {};
  for (const id of SLOT_IDS) if (slots?.[id]?.kit) kits[SLOT_ATHLETE[id]] = { ...slots[id].kit, name: slots[id].name };
  return kits;
}

function swingState(swing) {
  if (!swing) return null;
  return {
    kind: swing.kind, baseKind: swing.baseKind, hand: swing.hand, twoHanded: swing.twoHanded,
    commitT: quantize(swing.commitT), contactT: quantize(swing.contactT), endT: quantize(swing.endT),
    releaseT: quantize(swing.releaseT), fwdStart: quantize(swing.fwdStart), fwdDur: quantize(swing.fwdDur),
    recoverEnd: quantize(swing.recoverEnd), hit: swing.hit, whiff: swing.whiff,
    cancelled: swing.cancelled, started: swing.started, feasible: swing.feasible,
    C: vector(swing.C), ideal: swing.ideal, b: swing.b, shot: swing.shot, aim: swing.aim,
    spec: swing.spec, manual: swing.manual, idealT: swing.idealT,
  };
}

function athleteState(athlete) {
  return {
    side: athlete.side, teamIndex: athlete.teamIndex, pos: vector(athlete.pos), vel: vector(athlete.vel), yaw: quantize(athlete.yaw),
    maxSpeed: quantize(athlete.maxSpeed), accel: quantize(athlete.accel), power: quantize(athlete.power),
    input: athlete.input, moveTarget: athlete.moveTarget, locked: athlete.locked,
    readyStance: athlete.readyStance, serveStance: athlete.serveStance, gait: athlete.gait,
    pose: athlete.pose, reaction: athlete.reaction, dip: athlete.dip, lunge: vector(athlete.lunge),
    manualMove: athlete.manualMove, speed: quantize(athlete.speed), runW: quantize(athlete.runW),
    phase: quantize(athlete.phase), stepPhase: quantize(athlete.stepPhase),
    lastHitT: quantize(athlete.lastHitT), lastVolleyT: quantize(athlete.lastVolleyT),
    energy: athlete.energy === undefined ? undefined : quantize(athlete.energy),
    strain: athlete.strain === undefined ? undefined : quantize(athlete.strain),
    tweaked: athlete.tweaked,
    swing: swingState(athlete.swing),
  };
}

function brainState(brain) {
  if (!brain) return null;
  return {
    reactAt: quantize(brain.reactAt), decided: brain.decided, letGo: brain.letGo,
    serveAt: quantize(brain.serveAt), lastSpec: brain.lastSpec,
    lastTargetX: quantize(brain.lastTargetX), dodge: brain.dodge,
    chase: brain.chase, chaseAt: brain.chaseAt === undefined ? undefined : quantize(brain.chaseAt),
    chaseT: brain.chaseT === undefined ? undefined : quantize(brain.chaseT),
  };
}

export function onlineState(game) {
  const match = game.match;
  const between = game.between;
  const script = game.ballScript;
  const toss = game.toss;
  return {
    seed: game.seed,
    practice: game.practice,
    controls: game.controls,
    stackSides: game.stackSides,
    stackingEnabled: game.stackingEnabled,
    randomState: game.rng.getState(),
    time: quantize(game.time),
    clock: quantize(game.clock),
    state: game.state,
    stateT: quantize(game.stateT),
    rallyEndT: quantize(game.rallyEndT),
    lastHitEndT: quantize(game.lastHitEndT),
    queuedServe: game.queuedServe,
    ballHeld: game.ballHeld,
    ball: Object.fromEntries(Object.entries(game.ball).map(([key, value]) => [
      key, typeof value === 'number' ? quantize(value) : value,
    ])),
    ballScript: script && {
      ...script,
      srv: [script.srv.side, script.srv.teamIndex],
      t0: quantize(script.t0),
    },
    match: {
      bestOf: match.bestOf, target: match.target, winBy: match.winBy,
      doubles: match.doubles, serverNumber: match.serverNumber, serverPlayer: match.serverPlayer,
      rightPlayerIndex: match.rightPlayerIndex,
      games: match.games, score: match.score, server: match.server,
      firstServer: match.firstServer, gameNo: match.gameNo,
      history: match.history, winner: match.winner,
    },
    referee: {
      live: game.ref.live, hits: game.ref.hits, lastHitter: game.ref.lastHitter,
      lastAthlete: game.ref.lastAthlete, bounces: game.ref.bounces, server: game.ref.server, lastHitT: quantize(game.ref.lastHitT),
      serveBoxX: game.ref.serveBoxX,
    },
    athletes: game.activeAthletes().map(athleteState),
    brains: game.activeAthletes().map((athlete) => [athlete.side, athlete.teamIndex, brainState(game.brainOf(athlete))]),
    charges: ['near', 'far'].map((side) => ({ ...game.charges[side] })),
    aims: ['near', 'far'].map((side) => game.aims[side]),
    moves: ['near', 'far'].map((side) => game.moveInputs[side]),
    homeBiases: game.homeBiases,
    rallyShots: game.rallyShots,
    between: between && {
      phase: between.phase, winner: between.winner, loser: between.loser,
      kind: between.kind, reason: between.reason, res: between.res,
      shots: between.shots, ceremony: between.ceremony, closeup: between.closeup,
      gaveBall: between.gaveBall, walkT: between.walkT,
      targets: between.targets?.map(([athlete, x, z]) => [athlete.side, athlete.teamIndex, x, z]),
      held: between.held ? [between.held.side, between.held.teamIndex] : null, routine: between.routine,
      tapT: between.tapT, tapped: between.tapped, momentumChecked: between.momentumChecked,
      pending: between.pending, breakNext: between.breakNext, changeT: between.changeT,
    },
    // the toss, timeouts and the starting ends (the ends of later games are presentation only)
    toss: toss && {
      phase: toss.phase, t0: quantize(toss.t0), caller: toss.caller, coin: toss.coin, call: toss.call, result: toss.result,
      winner: toss.winner, picks: toss.picks, chooser: toss.chooser, options: toss.options, outcome: toss.outcome, prompted: toss.prompted,
    },
    timeout: game.timeout && { ...game.timeout, t0: quantize(game.timeout.t0), end: quantize(game.timeout.end), min: quantize(game.timeout.min) },
    timeouts: game.tstate,
    startEnds: game.startEnds,
  };
}

export function onlineStateHash(game) {
  const input = JSON.stringify(onlineState(game));
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
