import * as THREE from 'three';
import { COURT, BALL, PACE, SUBSTEP, clamp, lerp, smoothstep, rand, otherSide, sideSign, isInCourt, seededRandom, SERVE_CLOCK } from './constants.js';
import { newBall, step, predictPath, Path, ballSpeed, solveShot, EV_BOUNCE, EV_NET, EV_CORD } from './physics.js';
import { Athlete, KITS, SERVE_TOSS_V } from './athlete.js';
import { planContact, executeShot, shotQuality, qualityLabel, standPos, chooseStroke, SHOTS,
  executePaced, humanQuality, pacedLabel, labelSpec, previewLabel, shotName, timingLabel } from './shots.js';
import { BotBrain, Pilot, DIFFICULTY } from './ai.js';
import * as AI from './ai.js';
import { Match, Referee, normalizeFormat, tossNext, tossOutcome, botTossPick, timeoutRules, TOSS_CHOICES } from './rules.js';
import { Recorder } from './replay.js';
import { initStamina, tickStamina, swingCost, qualityFactor, gameBreak, addStrain, FITNESS, NEUTRAL, FUEL, FUEL_PER_MATCH } from './stamina.js';
import { erneSpot, erneAt, aroundPost, canDive, isTweener } from './moves.js';
import { MatchLog, summarize, shotKind, specialCode } from './match-record.js';
import { pointFact, startFact, breakFact } from './broadcast/facts.js';
import { createCareerMatch, humanPowerMul, serveQualityMul } from './career-match.js';

// A rival's ready stance by style (look and readability only).
const STANCES = {
  banger: { crouch: -0.012, lean: -0.03, bounce: 0.8 },
  dinker: { crouch: 0.028, lean: 0.06, bounce: 0.6 },
  lobber: { crouch: 0.0, lean: -0.02, bounce: 0.7 },
  counter: { crouch: 0.012, lean: 0.02, bounce: 2.2 },
};
const NO_STANCE = { crouch: 0, lean: 0, bounce: 1 };

const HUMAN_PROFILE = { aim: 0.32, angle: 0.78, pace: 0.03 };
// Manual timing windows: Perfect / Good thresholds and the whiff limit all scale with this.
export const TIMING_WINDOW = { wide: 1.6, normal: 1, tight: 0.72 };
const CHARGE_T = 0.8; // seconds of holding for full power
// You pick the shot with the button; holding adds power within that shot.
// drive = topspin, flat = no spin, slice = backspin (dinks, drops, blocks), lob = high topspin arc.
const stylePace = (style, p) => (style === 'drive' ? 0.5 + 0.5 * p : style === 'flat' ? 0.55 + 0.45 * p : style === 'slice' ? 0.1 + 0.8 * p : style === 'chop' ? 0.35 + 0.4 * p : p);
// One press = one shot. You pick the family (and attack or not); the
// situation picks the variant. Power is never how long you hold anything.
export const FAMILIES = {
  drive: { style: 'drive', power: (attack) => (attack ? 0.9 : 0.4) }, // topspin: 0.7 / 0.95 pace
  soft: { style: 'slice', power: () => 0.03 }, // dinks, drops, resets, blocks
  lob: { style: 'lob', power: (attack) => (attack ? 0.1 : 0.55) }, // attack = a lower, offensive lob
  chop: { style: 'chop', power: (attack) => (attack ? 1 : 0.2) }, // heavy backspin
};
// legacy (hold-to-charge) button names still work
const LEGACY = { slice: 'soft', flat: 'drive' };
const SERVES = {
  drive: (attack) => ({ pace: attack ? 0.95 : 0.72, style: 'drive', label: 'Drive Serve' }),
  soft: () => ({ pace: 0.3, style: 'slice', label: 'Soft Serve' }),
  lob: () => ({ pace: 0.02, style: 'lob', label: 'Lob Serve' }),
  chop: (attack) => ({ pace: attack ? 0.7 : 0.55, style: 'chop', label: 'Spin Serve' }),
};
const styleTag = (style, label) => {
  if (style === 'lob' || label === 'Overhead' || label === 'Put-away') return label;
  if (style === 'chop') return /^Chop|Chip/.test(label) ? label : `Chop ${label}`;
  if (style === 'flat') return `Flat ${label}`;
  return label;
};
const NOOP = new Proxy({}, { get: () => () => {} });
const mkStats = () => ({ rallies: 0, winners: 0, aces: 0, errors: 0, faults: 0, shots: 0, fastest: 0 });
const _v = new THREE.Vector3();
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Between points (game seconds after the rally ends).
const CLOSEUP_AT = 0.6; // cut to the winner
const CLOSEUP_END = 1.8; // back to the court (or into the replay)
const WALK_AT = 0.6; // players start walking back
const REPLAY_SHOTS = 14; // rallies at least this long get an automatic replay
const PUMP_SHOTS = 9; // a rally this long earns a fist pump
const WIPE = 0.3; // replay wipe: the cut happens while the band covers the screen

// The umpire's coin toss (seconds of match time). The coin itself is the one
// draw the match has always made from its seeded stream at creation; online
// the server flips it instead, after the call, so no client can know it early.
const TOSS = {
  INTRO: 2.3, // players meet the umpire at the net (the match-up card plays over it)
  CALL_WINDOW: 10, // a person has this long to call...
  CALL_GRACE: 3, // ...then the umpire asks once more, and after this heads is taken
  BOT_CALL: 1.0, // a computer caller's pause
  FLIP: 2.4, // from the flick of the thumb to the umpire calling the coin
  COIN_WAIT: 2, // online with no server answering (headless runs): the seeded coin after this
  BOT_PICK: 1.4, // a computer team's thinking time
  PICK_WINDOW: 10, // online: a person has this long to choose...
  PICK_GRACE: 3, // ...then the first option that is not a deferral is taken
  OUTRO: 1.6, // the umpire states the outcome, then everyone walks to their places
  RELEASE: 0.5, // the coin leaves the umpire's thumb this long into the spin (look only)
  SALT: 0x2f6b1c3d, // seeds the separate random stream a computer caller calls from
  SPOT_X: COURT.postX - 0.3, // the players stand beside the net post...
  SPOT_Z: 0.62, // ...this far from the net (a partner a step further back and in)
  UMPIRE_X: COURT.postX + 0.5, // the umpire stands at the post, between the teams
};
// What a person who is not there (a headless run) would decide.
const AUTO_HUMAN = { call: 'heads', choice: 'serve', end: 'a' };

// Timeouts and the change of ends between games (seconds of match time).
const BREAK = {
  MOMENTUM: 1.5, // a timeout waits until a volley's momentum fault can no longer be called
  CHANGE: 2.5, // with breaks switched off, players still walk to the post and change ends
  TURN: 0.6, // the venue turns behind the wipe, then everyone walks to their places
  BENCH_X: COURT.halfW + 2.25, // where a team rests: by its bench at the sideline...
  BENCH_Z: [3.0, 3.8], // ...this far from the net (first player, partner)
};

// Control keys: 'near' / 'far' are each team's first player, 'near1' / 'far1' their partners.
export const keyOf = (a) => (a.teamIndex ? `${a.side}1` : a.side);
export const sideOfKey = (k) => (k.startsWith('near') ? 'near' : 'far');

// How far the leading toe is from the net (the body centre sits behind it).
const toeDepth = (a) => a.depth - Math.max(0, Math.cos(a.yaw - (a.sgn > 0 ? Math.PI : 0))) * 0.2;
const cloneMatch = (m) => JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(m).filter(([, v]) => typeof v !== 'function'))));
const clonePlain = (o) => JSON.parse(JSON.stringify(o));

// Gear or body multipliers on an athlete (architecture §3.3 mod: speed, accel,
// power, quality, drain, recovery, strain, grip, startEnergy). Neutral values
// (1, or missing) change nothing. Online every machine applies the same slots.
export function applyMod(a, mod) {
  if (!mod || typeof mod !== 'object') return;
  const k = (v) => (Number.isFinite(v) && v > 0 ? v : 1);
  a.maxSpeed *= k(mod.speed);
  a.accel *= k(mod.accel);
  a.power *= k(mod.power);
  a.powerMul = k(mod.power); // a person's pace comes from the press, so their power scales the shot itself
  a.qualityMul = k(mod.quality);
  const fx = a.staminaFx || NEUTRAL;
  a.staminaFx = { ...fx, drain: fx.drain * k(mod.drain), recovery: fx.recovery * k(mod.recovery), strain: fx.strain * k(mod.strain), grip: fx.grip * k(mod.grip) };
  if (Number.isFinite(mod.startEnergy) && mod.startEnergy < 1) {
    a.energy = clamp(mod.startEnergy, 0.3, 1);
    a.spent = (1 - a.energy) * 1.2;
  }
}

function tiltDown(v, deg) {
  const sp = Math.hypot(v.x, v.y, v.z);
  const th = Math.atan2(v.y, Math.hypot(v.x, v.z)) - (deg * Math.PI) / 180;
  const ph = Math.atan2(v.x, v.z);
  return { x: Math.sin(ph) * Math.cos(th) * sp, y: Math.sin(th) * sp, z: Math.cos(ph) * Math.cos(th) * sp };
}

export class Game {
  constructor({ world = null, hud = null, audio = null, autoplay = false } = {}) {
    this.world = world;
    this.hud = hud || NOOP;
    this.audio = audio || NOOP;
    this.autoplay = autoplay;
    this.ball = newBall();
    this.seed = 1;
    this.rng = seededRandom(this.seed);
    this.ballHeld = true;
    this.ref = new Referee();
    this.match = null;
    this.state = 'menu';
    this.time = 0;
    this.stateT = 0;
    this.path = new Path();
    this.ev = {};
    this.online = false;
    this.onlineDoubles = false;
    this.localSide = 'near';
    this.stackSides = { near: 'right', far: 'right' };
    this.stackingEnabled = false;
    this.aims = { near: { x: 0, z: -5.2 }, far: { x: 0, z: 5.2 }, near1: { x: 0, z: -5.2 }, far1: { x: 0, z: 5.2 } };
    this.charges = { near: this.newCharge(), far: this.newCharge(), near1: this.newCharge(), far1: this.newCharge() };
    // who is a person (control keys: near / far = slot 0, near1 / far1 = the partners)
    this.humanKeys = ['near'];
    this.localKey = 'near';
    this.paused = false;
    this.rallyShots = 0;
    this.looks = { near: new THREE.Vector3(), far: new THREE.Vector3() };
    this.assist = false;
    this.landing = null;
    this.between = null; // what happens between points (see endRally)
    this.ballScript = null; // the server bouncing the ball
    this.queuedServe = null;
    this.shot = null; // camera shot the director wants: null = the playing camera
    this.shotId = 0;
    this.replayShot = null;
    this.replayCount = 0;
    this.autoReplay = true;
    // movement: auto | hybrid (you pick where to wait) | manual (WASD); timing: auto | manual (you time the swing);
    // safe: shots are forced to clear the net (off = you can net or sail one)
    // window: how forgiving manual timing is (wide | normal | tight); online is always normal
    this.controls = { movement: 'hybrid', timing: 'manual', safe: true, window: 'normal' };
    this.homeBiases = { near: { x: null, depth: null }, far: { x: null, depth: null }, near1: { x: null, depth: null }, far1: { x: null, depth: null } };
    this.moveInputs = { near: { x: 0, z: 0 }, far: { x: 0, z: 0 }, near1: { x: 0, z: 0 }, far1: { x: 0, z: 0 } };
    this.sendOnlineInput = null;
    this.onlineState = null;
    this.pending = null;
    this.clock = 0;
    this.names = { near: 'You', far: 'Opponents' };
    this.gear = null;
    this.drill = null; // Academy: a ball machine feeds you and the drill judges each ball
    this.timeScale = 1; // slow motion (the Academy slows and freezes near contact)
    this.toss = null; // the umpire's coin toss (see makeToss)
    this.timeout = null; // the timeout being taken, or null
    this.tcfg = null; // timeout rules for this match (rules.js timeoutRules), null = none
    this.tstate = null; // timeouts used, the default one taken, the run of points against each team
    this.ends = { near: 'a', far: 'b' }; // the venue end each team plays this game from
    this.startEnds = { near: 'a', far: 'b' };
    this.endsChange = true;
    this.log = null; // the match record being written (match-record.js)
    this.career = null; // Career-only match effects (career-match.js)
    this.forfeited = null; // the side that retired
    this.endReason = 'finished';
    // presentation memos (never part of the simulation; see snapshot.js GAME_SKIP)
    this.fx = { turnAt: 0, spun: null, coinAt: 0, tossSig: '', timeoutSig: '' };

    const nearPartnerKit = { ...KITS.near, name: 'PARTNER', number: '8', accent: '#d9f23a' };
    const farPartnerKit = { ...KITS.far, name: 'RIVAL', number: '4', accent: '#d9f23a' };
    this.near = new Athlete({ side: 'near', kit: KITS.near, isHuman: !autoplay, maxSpeed: 4.9 * PACE, accel: 21 * PACE });
    this.nearPartner = new Athlete({ side: 'near', teamIndex: 1, kit: nearPartnerKit, maxSpeed: 4.9 * PACE, accel: 21 * PACE });
    this.far = new Athlete({ side: 'far', kit: KITS.far, maxSpeed: 4.2 * PACE, accel: 17 * PACE });
    this.farPartner = new Athlete({ side: 'far', teamIndex: 1, kit: farPartnerKit, maxSpeed: 4.2 * PACE, accel: 17 * PACE });
    this.teams = { near: [this.near, this.nearPartner], far: [this.far, this.farPartner] };
    this.doubles = false;
    this.brains = new Map();
    if (world) {
      for (const athlete of this.allAthletes()) world.add(athlete.group);
      this.nearPartner.group.visible = false;
      this.farPartner.group.visible = false;
      this.recorder = new Recorder([...this.allAthletes().flatMap((a) => a.partList), ...world.replayObjects()]);
    }
  }

  // Dress the players: { near, nearPartner, far, farPartner } -> kit objects.
  setKits(kits) {
    for (const [key, kit] of Object.entries(kits)) if (kit && this[key]) this[key].setKit(kit);
    if (this.world) this.recorder = new Recorder([...this.allAthletes().flatMap((a) => a.partList), ...this.world.replayObjects()]);
  }

  allAthletes() { return [...this.teams.near, ...this.teams.far]; }
  athletesFor(side) { return this.doubles ? this.teams[side] : this.teams[side].slice(0, 1); }
  activeAthletes() { return [...this.athletesFor('near'), ...this.athletesFor('far')]; }
  athleteOf(side, teamIndex = 0) { return this.teams[side][teamIndex]; }
  serverAthlete() { return this.athleteOf(this.match.server, this.match.serverPlayer); }
  receiverAthlete() {
    const rightPlayer = this.match.rightPlayerIndex[this.match.receiver];
    const serverUsesRightCourt = this.match.serverPlayer === this.match.rightPlayerIndex[this.match.server];
    const index = !this.doubles ? 0 : serverUsesRightCourt ? rightPlayer : 1 - rightPlayer;
    return this.athleteOf(this.match.receiver, index);
  }
  receiverPartnerAthlete() {
    if (!this.doubles) return null;
    return this.athleteOf(this.match.receiver, 1 - this.receiverAthlete().teamIndex);
  }
  opponentFor(athlete) {
    const opponents = this.athletesFor(otherSide(athlete.side));
    return opponents.reduce((closest, candidate) => {
      const currentDistance = Math.hypot(candidate.pos.x - this.ball.px, candidate.pos.z - this.ball.pz);
      const closestDistance = Math.hypot(closest.pos.x - this.ball.px, closest.pos.z - this.ball.pz);
      return currentDistance < closestDistance ? candidate : closest;
    }, opponents[0]);
  }
  chaserFor(side, now) {
    if (this.ref.hits === 1 && side === this.match.receiver) return this.receiverAthlete();
    const key = `${side}:${now}:${this.ref.lastHitT}`;
    if (this._chaserCache?.key === key) return this._chaserCache.athlete;
    const path = predictPath(this.ball, this.path);
    let best = null, bestScore = Infinity;
    for (const athlete of this.athletesFor(side)) {
      const plan = planContact(athlete, path, now, { needBounce: this.ref.needBounce, reactUntil: now, bounced: this.ref.bounces });
      const distance = plan
        ? Math.hypot(plan.ideal.x - athlete.pos.x, plan.ideal.z - athlete.pos.z)
        : path.firstBounce
          ? Math.hypot(path.firstBounce.x - athlete.pos.x, path.firstBounce.z - athlete.pos.z)
          : 100;
      const score = plan ? plan.t - now + distance / Math.max(athlete.maxSpeed, 0.1) * 0.15 : 100 + distance;
      if (score < bestScore) { best = athlete; bestScore = score; }
    }
    this._chaserCache = { key, athlete: best };
    return best;
  }
  brainOf(ath) { return this.brains.get(ath); }
  get aim() { return this.aims[this.localKey]; }
  set aim(value) { this.aims[this.localKey] = value; }
  get charge() { return this.charges[this.localKey]; }
  get moveInput() { return this.moveInputs[this.localKey]; }
  get humanControlled() { return this.online || !this.autoplay; }
  athleteOfKey(key) { return this.teams[sideOfKey(key)][key.endsWith('1') ? 1 : 0]; }
  // this person is the one serving right now
  servesFor(key) { return this.match.server === sideOfKey(key) && this.serverAthlete() === this.athleteOfKey(key); }
  isPlayerControlled(key) { return this.online ? this.humanKeys.includes(key) : !this.autoplay && key === 'near'; }
  isAthletePlayerControlled(ath) {
    return this.online
      ? this.humanKeys.includes(keyOf(ath))
      : !this.autoplay && ath.side === 'near' && ath.teamIndex === 0;
  }
  isServingPlayerControlled() { return this.isAthletePlayerControlled(this.serverAthlete()); }
  // Broadcast presentation (camera cuts, replays) when someone is watching a real match.
  get tv() { return !!this.world && !this.autoplay && !this.online; }

  newCharge() { return { holding: false, start: 0, power: 0, locked: null, pressT: -9, style: 'drive', family: 'drive', attack: false, aim: null }; }

  // Architecture §3.3 adds: format { target, bestOf, winBy } (replaces bestOf),
  // toss (undefined: a person calls when a match is on screen; null: decided
  // at once; { human, callerSide, botPrefs, skippable, ceremony, callerKey }),
  // endsChange, timeouts (undefined: the rules' defaults when a person plays,
  // null: none), bots { far: [spec, spec?], near1: spec }, career, recordMeta
  // { mode, sides } and mods { near: [mod, mod?], far: [...] } (gear, not Career).
  newMatch({ difficulty = 'medium', bestOf = 1, seed = (Math.random() * 0x100000000) >>> 0, online = false, localSide = 'near', practice = false, doubles = false, stackSides = { near: 'right', far: 'right' }, stackingEnabled = online && doubles, startingRightPlayer = 0, names = null, diffProfile = null, gear = null, fuel = null, humans = null, localKey = null, startEnergy = 1,
    format = null, toss, endsChange = true, timeouts, bots = null, career = null, recordMeta = null, mods = null } = {}) {
    if (online) {
      this.time = 0;
      this.clock = 0;
      this.ref = new Referee();
      this.rallyShots = 0;
      this.lastHitEndT = undefined;
      this.homeBiases = { near: { x: null, depth: null }, far: { x: null, depth: null }, near1: { x: null, depth: null }, far1: { x: null, depth: null } };
      this.landing = null;
      this._ideal = {};
    }
    this.online = online;
    this.doubles = !!doubles;
    this.onlineDoubles = online && this.doubles;
    this.stackingEnabled = !!stackingEnabled && this.doubles;
    this.stackSides = {
      near: stackSides.near === 'left' ? 'left' : 'right',
      far: stackSides.far === 'left' ? 'left' : 'right',
    };
    for (const athlete of this.allAthletes()) athlete.resetForMatch();
    this.nearPartner.group.visible = this.doubles;
    this.farPartner.group.visible = this.doubles;
    this.localSide = localSide;
    this.localKey = localKey || localSide;
    // online: which control keys are people (two per team when friends partner up); offline: just you
    this.humanKeys = online ? (humans?.length ? [...humans] : ['near', 'far']) : ['near'];
    this.world?.setViewSide(localSide);
    this.practice = practice;
    this.seed = seed >>> 0;
    this.rng = seededRandom(this.seed);
    const d = (!online && diffProfile) || DIFFICULTY[difficulty];
    this.diff = d;
    this.names = { near: (!online && names?.near) || 'You', far: (!online && names?.far) || 'Opponents' };
    // gear (stamina multipliers) and food only count offline; online matches are level
    this.gear = !online && gear ? gear : null;
    this.fuel = !online && fuel ? { ...fuel } : {};
    this.fuelUsed = 0;
    if (!online) this.near.maxSpeed = 4.9 * PACE;
    for (const athlete of this.athletesFor('far')) Object.assign(athlete, { maxSpeed: d.speed, accel: d.accel, power: d.power });
    if (online) Object.assign(this.near, { maxSpeed: d.speed, accel: d.accel, power: d.power });
    if (this.doubles) Object.assign(this.nearPartner, { maxSpeed: d.speed, accel: d.accel, power: d.power });
    this.brains = new Map();
    for (const athlete of this.allAthletes()) {
      if (!this.athletesFor(athlete.side).includes(athlete)) continue;
      const onlineHuman = online && this.humanKeys.includes(keyOf(athlete));
      // online humans get the same auto-movement pilot on every machine (deterministic), unless movement is manual
      if (onlineHuman && this.controls.movement === 'manual') continue;
      const brain = onlineHuman || (!this.autoplay && athlete === this.near)
        ? new Pilot(athlete, this, this.rng)
        : new BotBrain(athlete, this, online || athlete.side === 'near' ? DIFFICULTY.hard : d, this.rng);
      this.brains.set(athlete, brain);
    }
    if (this.testPilotOn) this.testPilot(true);
    // everyone tires the same way; better players are fitter
    const rivalFit = online ? 1 : FITNESS[difficulty] ?? 1;
    // the attract-mode / test autoplayer gets the same body as a Hard CPU, so comparisons are fair
    if (this.autoplay && !online) Object.assign(this.near, { maxSpeed: DIFFICULTY.hard.speed, accel: DIFFICULTY.hard.accel, power: DIFFICULTY.hard.power });
    for (const athlete of this.allAthletes()) {
      const mine = athlete === this.near && !online;
      const fit = online ? 1 : athlete.side === 'far' ? rivalFit : athlete === this.near && !this.autoplay ? FITNESS.human : FITNESS.hard;
      initStamina(athlete, fit, mine && this.gear ? this.gear : NEUTRAL);
      // a tired start (offline only)
      if (mine && !this.autoplay && startEnergy < 1) { athlete.energy = Math.max(0.3, startEnergy); athlete.spent = (1 - startEnergy) * 1.2; }
    }
    for (const a of this.allAthletes()) a.stance = NO_STANCE;
    if (!online && d.style) for (const a of this.athletesFor('far')) a.stance = STANCES[d.style] || NO_STANCE;
    for (const a of this.allAthletes()) {
      a.qualityMul = 1; a.powerMul = 1;
      if (a.matchFx) a.matchFx = null; // a Career body from an earlier match
    }
    if (!online && bots) this.applyBotSpecs(bots);
    if (!online && mods) for (const a of this.activeAthletes()) applyMod(a, mods[a.side]?.[a.teamIndex]);
    // Career-only match effects (effort, injuries, body language); null = the match is exactly as before
    this.career = !online && career ? createCareerMatch(career, this) : null;
    this.bot = online ? null : this.brainOf(this.far);
    this.nearBot = online ? null : this.brainOf(this.near);
    const fmt = normalizeFormat(format || { target: 11, bestOf, winBy: 2 });
    // the match's one coin draw, where the first server always came from (later random values keep their place)
    const coin = this.rng() < 0.5 ? 'heads' : 'tails';
    this.match = new Match({
      ...fmt, firstServer: coin === 'heads' ? 'near' : 'far', doubles: this.doubles,
      startingRightPlayer: online ? 0 : startingRightPlayer,
    });
    this.ends = { near: 'a', far: 'b' };
    this.startEnds = { near: 'a', far: 'b' };
    this.endsChange = endsChange !== false;
    this.timeout = null;
    this.forfeited = null;
    this.endReason = 'finished';
    this.preRallyT = null;
    this.rallyStartT = this.time;
    // no timeouts in practice; a match with no person in it (attract mode, sims) has none unless asked
    this.tcfg = practice ? null : timeoutRules(timeouts !== undefined ? timeouts : this.autoplay && !online ? null : undefined, { target: fmt.target });
    // Career gives each player one medical timeout unless the spec says otherwise
    if (this.tcfg && this.career && !Number.isInteger(timeouts?.medicalPerPlayer)) this.tcfg.medicalPerPlayer = 1;
    this.tstate = { used: { near: 0, far: 0 }, defaultDone: false, medical: { near: [0, 0], far: [0, 0] }, run: { side: null, n: 0 } };
    const n = this.doubles ? 2 : 1;
    const team = (side) => Array.from({ length: n }, (_, i) => ({ id: `${side}${i}`, name: i ? 'PARTNER' : this.names[side] }));
    this.log = new MatchLog({
      mode: recordMeta?.mode || (online ? 'online' : practice ? 'practice' : career ? 'career' : 'quick'),
      format: fmt, doubles: this.doubles, sides: recordMeta?.sides || { near: team('near'), far: team('far') },
    });
    this.fx = { turnAt: 0, spun: null, coinAt: 0, tossSig: '', timeoutSig: '' };
    this.toss = this.makeToss(coin, toss, practice);
    if (!this.toss.ceremony) this.resolveToss();
    this.world?.setVenueEnd?.(!this.toss.ceremony && this.ends.near === 'b');
    this.stats = { near: mkStats(), far: mkStats(), longest: 0, rallies: 0 };
    this.paused = false;
    this.pending = null;
    this.shot = null;
    this.replayShot = null;
    this.queuedServe = null;
    this.resetCharge();
    for (const k of ['near', 'near1', 'far', 'far1']) {
      this.aims[k] = { x: 0, z: sideOfKey(k) === 'near' ? -5.2 : 5.2 };
      this.moveInputs[k] = { x: 0, z: 0 };
    }
    if (!online) this.onlineTick = 0;
    this.ref.live = false;
    this.rallyEndT = -99;
    this.world?.clearMarks();
    // straight into the first server's routine
    this.state = 'dead';
    this.stateT = this.time;
    this.between = { phase: 'walk', first: true, closeup: 2, ceremony: false };
    this.ballHidden = false;
    this.placeForPoint();
    this.hud.matchStart(this);
    // the broadcast (umpire voice, commentary) for this match: read-only, its own random stream
    this.fx.voice = { lastShot: { near: null, far: null }, special: { near: null, far: null } };
    this.audio.matchStart?.({ seed: this.seed, names: [this.names.near, this.names.far], local: (online ? localSide : 'near') === 'far' ? 1 : 0 });
    // the umpire's toss at the net first; without one it is already decided
    if (this.toss.ceremony) this.beginToss();
    else {
      this.hud.call('GAME 1', this.online ? 'Warm-up' : this.tossLine(), '#dcf54a');
      if (!practice) this.audio.pointFact?.(startFact(this.match, { online }));
    }
  }

  // Per-bot specs (architecture §3.3 bots): { level, style, traits, gamePlan }
  // or a ready { profile }, by control key ('far' takes a list for both players).
  applyBotSpecs(bots) {
    for (const [key, value] of Object.entries(bots)) {
      const list = Array.isArray(value) ? value : [value];
      list.forEach((spec, i) => {
        const k = key.endsWith('1') ? key : i ? `${key}1` : key;
        if (!spec || !['near', 'near1', 'far', 'far1'].includes(k)) return;
        const a = this.athleteOfKey(k), brain = this.brains.get(a);
        if (!brain || brain instanceof Pilot || !this.activeAthletes().includes(a)) return;
        const prof = spec.profile || (spec.level !== undefined ? AI.botProfileForLevel?.(spec.level, spec.style || 'allround', spec.traits || null) : null);
        if (prof) {
          brain.d = prof;
          Object.assign(a, { maxSpeed: prof.speed, accel: prof.accel, power: prof.power });
          a.stance = STANCES[prof.style] || NO_STANCE;
          initStamina(a, prof.fitness ?? FITNESS.hard, NEUTRAL);
          if (a === this.far) this.diff = prof;
        }
        if (spec.gamePlan) brain.setGamePlan?.(spec.gamePlan);
      });
    }
  }

  // ------------------------------------------------------------------ coin toss
  // The umpire walks to the net post and the players meet him there. The
  // calling team calls heads or tails, the umpire spins the coin (the result
  // was decided before the spin), and the winner picks: serve, receive, an
  // end, or defer. The other team takes what is left. Every step is match
  // time, so online both machines and the server step through it together.
  makeToss(coin, spec, practice) {
    const online = this.online;
    const human = { near: false, far: false };
    if (online) for (const key of this.humanKeys) human[sideOfKey(key)] = true;
    else {
      const person = spec === undefined ? (this.tv ? 'near' : null) : spec?.human ?? null;
      if (person === 'near' || person === 'far') human[person] = true;
    }
    const ceremony = !practice && (online || human.near || human.far || spec?.ceremony === true);
    // no toss asked for and no one to show it to (sims, attract mode): near calls heads and the winner
    // serves, so the coin alone picks the first server exactly as before tosses existed
    const legacy = !online && !ceremony && spec == null;
    const callerKey = online ? (this.humanKeys.includes(spec?.callerKey) ? spec.callerKey : this.humanKeys[0]) : null;
    const caller = online ? sideOfKey(callerKey)
      : spec?.callerSide === 'near' || spec?.callerSide === 'far' ? spec.callerSide : human.far && !human.near ? 'far' : 'near';
    return {
      phase: ceremony ? 'walk' : 'done', t0: this.time, ceremony, skippable: spec?.skippable !== false,
      caller, callerKey, human,
      // offline the coin is decided now; online the server flips it after the call
      coin: online && ceremony ? null : coin, seedCoin: coin,
      botCall: legacy ? AUTO_HUMAN.call : seededRandom((this.seed ^ TOSS.SALT) >>> 0)() < 0.5 ? 'heads' : 'tails',
      call: null, auto: false, result: null, winner: null, unseen: legacy, // unseen: no toss anyone saw
      picks: [], chooser: null, options: [], outcome: null, prompted: false,
      prefs: legacy ? { near: { choice: 'serve', end: 'a', defer: false }, far: { choice: 'serve', end: 'b', defer: false } }
        : { near: this.tossPrefs('near', spec), far: this.tossPrefs('far', spec) },
    };
  }

  // A computer team's toss preferences: given, or by personality (a strong player receives, a beginner serves).
  tossPrefs(side, spec) {
    const given = spec?.botPrefs?.[side];
    if (given) return { choice: given.choice ?? null, end: given.end === 'b' ? 'b' : 'a', defer: !!given.defer };
    const d = this.brainOf(this.athleteOf(side))?.d || this.diff || DIFFICULTY.medium;
    const strong = (d.react?.[0] ?? 0.2) <= DIFFICULTY.hard.react[0] + 1e-9;
    return { choice: strong ? 'receive' : 'serve', end: 'a', defer: false };
  }

  // No ceremony (no one on screen, or a headless run): the same steps, decided at once.
  resolveToss() {
    const T = this.toss;
    T.call = T.human[T.caller] ? AUTO_HUMAN.call : T.botCall;
    T.auto = T.human[T.caller];
    if (T.coin === null) T.coin = T.seedCoin;
    T.result = T.coin;
    T.winner = T.call === T.result ? T.caller : otherSide(T.caller);
    for (let next = tossNext(T.winner, T.picks); next.chooser; next = tossNext(T.winner, T.picks)) {
      const who = next.chooser;
      T.picks.push({ side: who, choice: T.human[who] ? this.autoPick(next.options) : botTossPick(next.options, T.prefs[who]), auto: T.human[who] });
    }
    T.outcome = tossOutcome(T.picks);
    T.phase = 'done';
    T.t0 = this.time;
    this.applyTossOutcome();
  }

  autoPick(options) {
    if (options.includes(AUTO_HUMAN.choice)) return AUTO_HUMAN.choice;
    const end = `end-${AUTO_HUMAN.end}`;
    return options.includes(end) ? end : options.find((o) => o !== 'defer') || options[0];
  }

  applyTossOutcome() {
    const o = this.toss.outcome;
    this.match.setFirstServer(o.server);
    this.startEnds = { ...o.ends };
    this.ends = { ...o.ends };
    this.log?.startGame(this.ends);
  }

  tossSpots() {
    return this.activeAthletes().map((a) => [a, TOSS.SPOT_X - (a.teamIndex ? 0.75 : 0), a.sgn * (TOSS.SPOT_Z + (a.teamIndex ? 0.35 : 0))]);
  }

  beginToss() {
    const B = this.between, T = this.toss;
    B.phase = 'toss';
    T.phase = 'walk';
    T.t0 = this.time;
    for (const [a, x, z] of this.tossSpots()) {
      a.cancelSwing();
      Object.assign(a, { serveStance: false, readyStance: false, locked: false, gait: null, moveTarget: null, input: null, pose: 'relax' });
      a.placeAt(x, z);
    }
    this.ballHidden = true; // in the server's pocket until the toss is done
    this.cut({ kind: 'toss' });
    this.emitToss();
  }

  updateToss() {
    const T = this.toss, t = this.time - T.t0;
    if (T.phase === 'walk') {
      if (t >= TOSS.INTRO) this.tossCallPhase();
    } else if (T.phase === 'call') {
      if (!T.human[T.caller]) { if (t >= TOSS.BOT_CALL) this.applyCall(T.botCall, false); } else if (!T.prompted && t >= TOSS.CALL_WINDOW) {
        T.prompted = true;
        this.umpireSays('PLEASE CALL', 'Heads or tails?', 'Please call heads or tails.', [['toss_prompt', null]]);
        this.emitToss();
      } else if (T.prompted && t >= TOSS.CALL_WINDOW + TOSS.CALL_GRACE) {
        this.umpireSays('NO CALL', 'Heads is taken', 'No call. Heads is taken.', [['toss_nocall', null]]);
        this.applyCall(AUTO_HUMAN.call, true);
      }
    } else if (T.phase === 'flip') {
      // online the server's coin arrives a tick after the call; a run with no server uses the seeded one
      if (T.coin === null && t >= TOSS.FLIP + TOSS.COIN_WAIT) T.coin = T.seedCoin;
      if (T.coin !== null && t >= TOSS.FLIP) this.revealCoin();
    } else if (T.phase === 'choose') {
      const who = T.chooser;
      if (!T.human[who]) { if (t >= TOSS.BOT_PICK) this.applyPick(who, botTossPick(T.options, T.prefs[who]), false); } else if (this.online) {
        if (!T.prompted && t >= TOSS.PICK_WINDOW) {
          T.prompted = true;
          this.umpireSays('YOUR CHOICE', this.optionWords(T.options), 'Please make your choice.', [['toss_choice', null]]);
          this.emitToss();
        } else if (T.prompted && t >= TOSS.PICK_WINDOW + TOSS.PICK_GRACE) this.applyPick(who, T.options.find((o) => o !== 'defer'), true);
      }
    } else if (T.phase === 'done' && t >= TOSS.OUTRO) this.endToss();
  }

  tossCallPhase() {
    const T = this.toss;
    T.phase = 'call';
    T.t0 = this.time;
    T.prompted = false;
    const you = this.isLocalSide(T.caller);
    this.umpireSays('COIN TOSS', you ? 'Call it in the air' : `${this.teamName(T.caller)} to call`,
      you ? 'Please call it in the air.' : `${this.teamName(T.caller)}, call it in the air.`, [['toss_call', T.caller]]);
    this.emitToss();
  }

  applyCall(call, auto) {
    const T = this.toss;
    T.call = call;
    T.auto = auto;
    T.phase = 'flip';
    T.t0 = this.time;
    T.prompted = false;
    this.umpireSays(call.toUpperCase(), `${this.who(T.caller)} ${this.verb(T.caller, 'call')} ${call}`, null);
    this.emitToss();
  }

  revealCoin() {
    const T = this.toss;
    T.result = T.coin;
    T.winner = T.call === T.result ? T.caller : otherSide(T.caller);
    const next = tossNext(T.winner, T.picks);
    Object.assign(T, { chooser: next.chooser, options: next.options, phase: 'choose', t0: this.time, prompted: false });
    const won = `${this.who(T.winner)} ${this.verb(T.winner, 'win')} the toss`;
    this.umpireSays(T.result.toUpperCase(), won, `It is ${T.result}. ${won}. Serve, receive, end, or defer?`,
      [[`toss_${T.result}`, null], ['toss_won', T.winner], ['toss_options', null]]);
    this.emitToss();
  }

  // "You" for the person watching, else the team's name; verbs agree with it.
  who(side) { return this.isLocalSide(side) ? 'You' : this.teamName(side); }
  // (a team, "You" and the default "Opponents" take the plural verb)
  verb(side, base) { return this.doubles || this.who(side) === 'You' || this.names[side] === 'Opponents' ? base : `${base}s`; }

  applyPick(side, choice, auto) {
    const T = this.toss;
    T.picks.push({ side, choice, auto });
    const who = this.who(side);
    const line = choice === 'defer' ? `${who} ${this.verb(side, 'defer')}`
      : choice === 'serve' ? `${who} will serve` : choice === 'receive' ? `${who} will receive`
        : `${who} ${this.verb(side, 'take')} end ${choice.slice(4).toUpperCase()}`;
    const next = tossNext(T.winner, T.picks);
    if (next.chooser) {
      Object.assign(T, { chooser: next.chooser, options: next.options, t0: this.time, prompted: false });
      this.umpireSays(choice === 'defer' ? 'DEFER' : choice.toUpperCase().replace('-', ' '), line, `${line}.`, [[`pick_${choice}`, side]]);
    } else {
      Object.assign(T, { chooser: null, options: [], outcome: tossOutcome(T.picks), phase: 'done', t0: this.time });
      this.applyTossOutcome();
      const srv = T.outcome.server, mine = this.isLocalSide(srv);
      const serveLine = mine ? 'Your serve' : `${this.teamName(srv)} to serve`;
      this.umpireSays('TOSS', `${line} · ${serveLine}`, `${line}. ${mine ? 'You serve first' : `${this.teamName(srv)} to serve`}. Play.`,
        [[`pick_${choice}`, side], ['toss_play', srv]]);
    }
    this.emitToss();
  }

  endToss() {
    const B = this.between;
    this.audio.pointFact?.(startFact(this.match, { online: this.online }));
    this.ballHidden = false;
    B.closeup = 2;
    this.cut(null);
    this.beginWalk();
  }

  // Fast-forward everything that needs no person; a person's call or choice is never skipped.
  skipToss() {
    const T = this.toss;
    if (!T || !T.skippable || this.online) return false;
    for (let guard = 0; guard < 16; guard++) {
      if (T.phase === 'walk') this.tossCallPhase();
      else if (T.phase === 'call') { if (T.human[T.caller]) return true; this.applyCall(T.botCall, false); } else if (T.phase === 'flip') {
        if (T.coin === null) return true; // online only
        this.revealCoin();
      } else if (T.phase === 'choose') {
        if (T.human[T.chooser]) return true;
        this.applyPick(T.chooser, botTossPick(T.options, T.prefs[T.chooser]), false);
      } else { this.endToss(); return true; }
    }
    return true;
  }

  // A person calls heads or tails. key: the caller's control key (online); offline, you.
  tossCall(call, key = null, fromNetwork = false) {
    const T = this.toss;
    if (!T || this.between?.phase !== 'toss' || T.phase !== 'call') return { ok: false, reason: 'not-now', message: 'There is no call to make now.' };
    const k = key || (this.online ? this.localKey : 'near');
    if (this.online && !this.humanKeys.includes(k)) return { ok: false, reason: 'not-player', message: 'Only a player in the match can call.' };
    if (sideOfKey(k) !== T.caller || !T.human[T.caller]) return { ok: false, reason: 'not-caller', message: 'The other team calls the toss.' };
    if (call !== 'heads' && call !== 'tails') return { ok: false, reason: 'bad-call', message: 'Call heads or tails.' };
    if (this.online && !fromNetwork) {
      this.sendOnlineInput?.({ type: 'toss-call', call, side: k });
      return { ok: true, pending: true, message: `You called ${call}.` };
    }
    this.applyCall(call, false);
    return { ok: true, message: `${call === 'heads' ? 'Heads' : 'Tails'} is called.` };
  }

  // The winner's (or the other team's) pick: 'serve' | 'receive' | 'end-a' | 'end-b' | 'defer'.
  tossChoose(choice, key = null, fromNetwork = false) {
    const T = this.toss;
    if (!T || this.between?.phase !== 'toss' || T.phase !== 'choose') return { ok: false, reason: 'not-now', message: 'There is nothing to choose now.' };
    const k = key || (this.online ? this.localKey : 'near');
    if (this.online && !this.humanKeys.includes(k)) return { ok: false, reason: 'not-player', message: 'Only a player in the match can choose.' };
    if (sideOfKey(k) !== T.chooser || !T.human[T.chooser]) return { ok: false, reason: 'not-chooser', message: 'The other team is choosing.' };
    if (!TOSS_CHOICES.includes(choice) || !T.options.includes(choice)) return { ok: false, reason: 'bad-choice', message: `Choose ${this.optionWords(T.options)}.` };
    if (this.online && !fromNetwork) {
      this.sendOnlineInput?.({ type: 'toss-choose', choice, side: k });
      return { ok: true, pending: true, message: 'Choice sent.' };
    }
    this.applyPick(T.chooser, choice, false);
    return { ok: true, message: 'Choice made.' };
  }

  // Online: the server's coin (applied from a tick frame on every machine).
  tossFlip(result) {
    const T = this.toss;
    if (T && T.phase === 'flip' && T.coin === null && (result === 'heads' || result === 'tails')) T.coin = result;
  }

  // What the toss looks like to the UI (no coin before it lands).
  tossView() {
    const T = this.toss;
    if (!T) return null;
    const local = this.online ? sideOfKey(this.localKey) : this.autoplay ? null : 'near';
    const mine = (side) => !!local && side === local && T.human[side] && (!this.online || this.humanKeys.includes(this.localKey));
    const active = this.between?.phase === 'toss';
    let prompt = null;
    if (active && T.phase === 'call' && mine(T.caller)) prompt = 'call';
    else if (active && T.phase === 'choose' && mine(T.chooser)) prompt = 'choose';
    const t = this.time - T.t0;
    const window = T.phase === 'call' ? TOSS.CALL_WINDOW : this.online ? TOSS.PICK_WINDOW : null;
    return {
      phase: T.phase, active, ceremony: T.ceremony, caller: T.caller, call: T.call,
      result: T.result, winner: T.winner, chooser: T.chooser, options: [...T.options],
      picks: T.picks.map((p) => ({ ...p })), outcome: T.outcome && { server: T.outcome.server, ends: { ...T.outcome.ends } },
      prompt, prompted: T.prompted, local,
      secondsLeft: prompt && window !== null ? Math.max(0, (T.prompted ? window + (T.phase === 'call' ? TOSS.CALL_GRACE : TOSS.PICK_GRACE) : window) - t) : null,
      ends: { ...this.ends },
    };
  }

  emitToss() {
    const v = this.tossView();
    if (!v) return;
    const sig = `${v.phase}|${v.active}|${v.chooser}|${v.options.join()}|${v.prompted}|${v.call}|${v.result}|${v.picks.length}`;
    if (sig === this.fx.tossSig) return;
    this.fx.tossSig = sig;
    this.onToss?.(v);
  }

  tossLine() {
    const T = this.toss;
    if (!T?.outcome) return '';
    const you = (side) => this.isLocalSide(side);
    const serve = you(T.outcome.server) ? 'Your serve' : `${this.teamName(T.outcome.server)} to serve`;
    if (T.unseen) return serve; // no toss was played (the first match): only who serves
    const won = you(T.winner) ? 'You won the toss' : `${this.teamName(T.winner)} won the toss`;
    return `${won} · ${serve}`;
  }

  optionWords(options) {
    const w = { serve: 'serve', receive: 'receive', 'end-a': 'end A', 'end-b': 'end B', defer: 'defer' };
    const list = options.map((o) => w[o]);
    return list.length > 1 ? `${list.slice(0, -1).join(', ')} or ${list.at(-1)}` : list.join('');
  }

  // Is this side the person watching (you offline, your team online)?
  isLocalSide(side) {
    return this.online ? sideOfKey(this.localKey) === side : !this.autoplay && side === 'near';
  }

  teamName(side) {
    const n = this.names[side];
    return !this.online && side === 'near' && n === 'You' ? 'You' : n;
  }

  // The umpire's line: on screen, and spoken in the rulebook's words.
  // cues: the recorded umpire's lines for it, in order ([event, side] pairs; side names the team, or null);
  // without recorded lines (or before they load) the spoken text is read by the browser's voice instead.
  umpireSays(big, sub, spoken, cues = null) {
    this.hud.call(big, sub, '#dcf54a');
    if (!spoken && !cues) return;
    const list = cues && cues.map(([ev, side]) => ({ ev, side: side || null, team: side ? this.names[side] : null, you: !!side && this.isLocalSide(side) }));
    this.audio.umpire?.(spoken || '', list);
  }

  // ------------------------------------------------------------------ points
  // Where both players stand for the next point: the server behind the
  // baseline on the side their score says, the receiver diagonally opposite.
  preferredX(athlete) {
    const direction = this.stackSides[athlete.side] === 'right' ? 1 : -1;
    return direction * sideSign(athlete.side) * (athlete.teamIndex === 0 ? 1.2 : -1.2);
  }

  assignedX(athlete) {
    const right = this.match.rightPlayerIndex[athlete.side] === athlete.teamIndex;
    return (right ? 1 : -1) * sideSign(athlete.side) * 1.2;
  }

  spots() {
    const m = this.match, sx = m.serverX();
    const srv = this.serverAthlete(), rcv = this.receiverAthlete();
    if (!this.doubles) {
      return [[srv, sx * 1.25, srv.sgn * (COURT.halfL + 0.35)], [rcv, -sx * 1.5, rcv.sgn * (COURT.halfL + 0.45)]];
    }
    const serverPartner = this.athleteOf(m.server, 1 - m.serverPlayer);
    const receiverPartner = this.receiverPartnerAthlete();
    const positionX = (athlete) => this.stackingEnabled ? this.preferredX(athlete) : this.assignedX(athlete);
    const serverX = sx * 1.25;
    const serverPartnerX = positionX(serverPartner);
    const baselinePartnerX = this.stackingEnabled
      && Math.sign(serverPartnerX) === Math.sign(serverX)
      && Math.abs(serverPartnerX - serverX) < 1
      ? Math.sign(serverX) * Math.min(Math.abs(serverX) + 1, COURT.halfW - 0.75)
      : serverPartnerX;
    const receiverPartnerX = this.stackingEnabled ? positionX(receiverPartner) : Math.sign(sx) * 1.2;
    return [
      [srv, serverX, srv.sgn * (COURT.halfL + 0.35)],
      [serverPartner, baselinePartnerX, serverPartner.sgn * (COURT.halfL + 0.35)],
      [rcv, -sx * 1.5, rcv.sgn * (COURT.halfL + 0.45)],
      [receiverPartner, receiverPartnerX, receiverPartner.sgn * (COURT.nvz + 0.4)],
    ];
  }

  walkInSpots() {
    if (!this.stackingEnabled) return this.spots();
    const partner = this.receiverPartnerAthlete();
    const stagedX = Math.sign(this.preferredX(partner)) * (COURT.halfW + 0.35);
    return this.spots().map(([athlete, x, z]) => {
      if (athlete !== partner) return [athlete, x, z];
      return [athlete, stagedX, z];
    });
  }

  // Positions players for the next point and starts the server's routine.
  placeForPoint() {
    const B = this.between;
    const srv = this.serverAthlete();
    const targets = this.walkInSpots();
    for (const [a, x, z] of targets) {
      a.cancelSwing();
      Object.assign(a, { serveStance: false, readyStance: false, locked: false, gait: null, moveTarget: null, input: null });
      a.pose = a.side === this.match.receiver ? null : 'relax';
      a.placeAt(x, z);
    }
    srv.pose = 'relax';
    B.targets = targets;
    B.phase = 'walk';
    B.closeup = 2;
    B.held = null;
    this.shot = null;
    this.giveBall();
    this.beginRoutine();
  }

  // The server has called the score: the point is on.
  armPoint() {
    const m = this.match;
    const srv = this.serverAthlete();
    for (const a of this.allAthletes()) {
      Object.assign(a, { gait: null, pose: null, moveTarget: null, input: null, locked: false, readyStance: false, lastVolleyT: -10, lastHitT: -10 });
      a.reaction = null;
    }
    srv.serveStance = true;
    for (const a of this.athletesFor(m.receiver)) a.serveStance = false;
    srv.locked = !this.isAthletePlayerControlled(srv);
    this.ref.live = false;
    this.ref.lastHitter = null;
    this.ref.lastAthlete = null;
    this.ref.hits = 0;
    this.giveBall();
    this.between = null;
    this.state = 'preServe';
    this.stateT = this.time;
    if (this.fx) this.fx.serveWarned = false;
    const sk = keyOf(this.serverAthlete());
    if (!this.charges[sk].holding) this.resetCharge(sk);
    this.rallyShots = 0;
    this.homeBiases = { near: { x: null, depth: null }, far: { x: null, depth: null }, near1: { x: null, depth: null }, far1: { x: null, depth: null } };
    for (const brain of this.brains.values()) brain.resetPoint(this.time);
    this.world?.clearMarks();
    this.landing = null;
    this.hud.score(this);
    // online, every human counts as player-controlled; the serve hint is for the one on this screen only
    const mine = this.online ? keyOf(this.serverAthlete()) === this.localKey : this.isServingPlayerControlled();
    this.hud.serveCall(m.callout(), mine, m.server, m.serverNumber, m.serverPlayer);
    this.audio.callScore(m.callout(), m.server);
    // you released the serve while still bouncing the ball
    const q = this.queuedServe;
    this.queuedServe = null;
    if (q && this.isServingPlayerControlled()) this.startServe(this.serverAthlete(), q);
  }

  startServe(ath, shot) {
    if (this.state !== 'preServe' || this.serverAthlete() !== ath) return;
    this.state = 'serving';
    this.audio.rallyStart?.(); // the commentators fall silent for the rally
    ath.locked = true;
    ath.commitServe(this.time, shot);
    this.ref.start(ath.side, this.match.serverX());
    this.rallyStartT = this.time;
    this.log?.serve();
    this.recorder?.mark();
    this.hud.hideServeCall();
  }

  holdBall() {
    const srv = this.serverAthlete();
    srv.ballInHand(_v);
    const b = this.ball;
    b.px = _v.x; b.py = _v.y; b.pz = _v.z;
    b.vx = b.vy = b.vz = 0;
  }

  // The server has the ball (it reaches them between camera shots).
  giveBall() {
    if (this.between) this.between.gaveBall = true;
    this.ballScript = null;
    this.ballHeld = true;
    Object.assign(this.ball, { vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, rolling: false });
    this.holdBall();
  }

  // ------------------------------------------------------------------ drills (Academy)
  // A ball machine on the far baseline feeds the near player; nothing is scored
  // and the drill (onHit / onBounce / onNet / onFault) judges each ball.
  beginDrill(drill) {
    this.drill = drill;
    if (this.brains.has(this.far)) { this.farBrain = this.brains.get(this.far); this.brains.delete(this.far); }
    Object.assign(this, { between: null, pending: null, queuedServe: null, shot: null, ballScript: null, ballHeld: false, state: 'rally', stateT: this.time });
    this.ref.live = false;
    this.hud.hideTransient();
    for (const a of this.allAthletes()) {
      a.cancelSwing();
      Object.assign(a, { serveStance: false, locked: false, gait: null, pose: null, moveTarget: null, input: null, reaction: null });
    }
    // the coach stands beside the machine
    this.far.placeAt(2.3, -(COURT.halfL + 0.9));
    this.world?.showMachine?.(true);
    Object.assign(this.ball, { px: 0, py: 0.04, pz: -(COURT.halfL + 0.5), vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, rolling: false });
  }

  // Where you play this drill from (x, depth from the net); your player waits there between balls.
  drillSpot(x, depth) {
    const a = this.near;
    a.cancelSwing();
    a.placeAt(x, depth * a.sgn);
    a.vel.set(0, 0, 0);
    a.readyStance = true;
    a.lastVolleyT = -10;
    this.homeBiases.near = { x, depth };
  }

  // Back to a normal practice point (optionally with you serving).
  endDrill({ server = null } = {}) {
    this.drill = null;
    this.timeScale = 1;
    if (this.farBrain) { this.brains.set(this.far, this.farBrain); this.farBrain = null; }
    this.world?.showMachine?.(false);
    this.ref.live = false;
    this.homeBiases.near = { x: null, depth: null };
    if (server) this.match.server = server;
    this.state = 'dead';
    this.stateT = this.time;
    this.between = { phase: 'walk', first: false, closeup: 2, ceremony: false };
    this.placeForPoint();
  }

  // Launch a ball from the machine to land at (x, depth) on your side.
  feedBall({ x = 0, depth = 4.8, mode = 'clear', value = 0.5, spin = 40, vmax = 15, hits = 3 } = {}) {
    if (!this.drill) return false;
    const from = { x: 0, y: 0.95, z: -(COURT.halfL + 0.35) };
    const sol = solveShot(from, { x, z: depth * this.near.sgn }, { mode, value, spin, vmax });
    if (!sol) return false;
    Object.assign(this.ball, { px: from.x, py: from.y, pz: from.z, vx: sol.v.x, vy: sol.v.y, vz: sol.v.z, wx: sol.w.x, wy: sol.w.y, wz: sol.w.z, rolling: false });
    this.ballHeld = false;
    this.ballScript = null;
    const r = this.ref;
    Object.assign(r, { live: true, lastHitter: 'far', lastAthlete: 0, hits, bounces: 0, lastHitT: this.time });
    this.rallyShots = hits;
    this.far.lastHitT = this.time;
    this.state = 'rally';
    this.resetCharge('near');
    this.audio.hit('drive', 9, from.x, from.z);
    for (const a of this.athletesFor('near')) { const b = this.brainOf(a); if (b) b.onOpponentHit(this.time); else a.splitStep(this.time); }
    this.predictLanding();
    return true;
  }

  // ------------------------------------------------------------------ human input
  // You choose where (game.aim) and how hard (hold to charge, release to lock);
  // the Pilot moves your player and times the swing.
  clampAim(a, side = this.localSide) {
    const z = sideSign(side) > 0
      ? clamp(a.z, -COURT.halfL - 1.0, -0.3)
      : clamp(a.z, 0.3, COURT.halfL + 1.0);
    return { x: clamp(a.x, -COURT.halfW - 1.0, COURT.halfW + 1.0), z };
  }

  resetCharge(side = null) {
    for (const s of side ? [side] : Object.keys(this.charges)) Object.assign(this.charges[s], this.newCharge());
  }

  beginCharge(style, side = this.localKey) {
    Object.assign(this.charges[side], { holding: true, start: this.time, pressT: this.time, power: 0, locked: null, style });
  }

  pressShot(style = 'drive', side = this.localKey, fromNetwork = false, opts = {}) {
    if (!this.match || this.paused || !this.isPlayerControlled(side)) return;
    const family = FAMILIES[style] ? style : LEGACY[style] || 'drive';
    const attack = !!opts.attack;
    // the aim is locked at the moment of the press
    const aim = this.clampAim(opts.aim || this.aims[side], sideOfKey(side));
    if (this.online && !fromNetwork && this.sendOnlineInput) {
      this.sendOnlineInput({ type: 'press', side, style: family, attack, aim });
      return;
    }
    const c = this.charges[side];
    if (this.state === 'replay') { this.skip(); return; }
    if (this.state === 'dead') {
      // bouncing the ball before your serve: start the serve right away
      if (this.humanInRoutine(side)) {
        if (!this.queuedServe) this.queuedServe = { ...this.serveShot(family, attack, aim), side };
      } else if (!this.online) this.skip();
      return;
    }
    if (this.state === 'preServe') {
      if (!this.servesFor(side) || !this.isServingPlayerControlled() || this.time - this.stateT < 0.3) return;
      this.startServe(this.serverAthlete(), this.serveShot(family, attack, aim));
      return;
    } else if (this.state !== 'rally' && this.state !== 'serving') return;
    const a = this.athleteOfKey(side);
    // one decision per incoming ball
    const live = a.swing && !a.swing.hit && !a.swing.cancelled && !a.swing.whiff;
    if (c.pressT > a.lastHitT && c.locked !== null && (this.controls.timing !== 'manual' || live)) return;
    Object.assign(c, {
      holding: false, start: this.time, pressT: this.time, style: FAMILIES[family].style, family, attack, aim,
      power: FAMILIES[family].power(attack), locked: FAMILIES[family].power(attack),
    });
    if (this.state !== 'rally') return;
    if (this.controls.timing === 'manual') this.userCommit(true, side);
    else if (this.controls.movement === 'manual') this.userCommit(false, side);
  }

  serveShot(family, attack, aim) {
    const s = SERVES[family](attack);
    return { type: 'user', pace: s.pace, style: s.style, label: s.label, spec: s.pace < 0.3 ? 'softServe' : 'serve', target: aim };
  }

  releaseShot(side = this.localKey, fromNetwork = false) {
    if (this.online && !fromNetwork && this.sendOnlineInput) {
      this.sendOnlineInput({ type: 'release', side });
      return;
    }
    const c = this.charges[side];
    if (!c.holding) return;
    c.holding = false;
    c.locked = c.power;
    const now = this.state === 'preServe' && this.servesFor(side) && this.isServingPlayerControlled();
    if (now || this.humanInRoutine(side)) {
      const pace = c.locked;
      c.locked = null;
      const shot = { type: 'user', pace, spec: pace < 0.3 ? 'softServe' : 'serve', target: this.clampAim(this.aims[side], sideOfKey(side)) };
      if (now) this.startServe(this.serverAthlete(), shot);
      else this.queuedServe = { ...shot, side };
    } else if (this.state === 'rally' && this.controls.timing === 'manual') this.userCommit(true, side);
  }

  // The moment the ball is best struck, whoever has to run for it: this is what "good timing" is measured against.
  idealContact(now, side = this.localKey) {
    const a = this.athleteOfKey(side), ref = this.ref;
    const c = this._ideal?.[side];
    if (c && c.hitT === ref.lastHitT && c.plan.t - now > 0.02) return { ...c.plan, dt: c.plan.t - now };
    const plan = this.computeIdeal(now, side);
    this._ideal ||= {};
    this._ideal[side] = plan && now - ref.lastHitT < 5 ? { hitT: ref.lastHitT, plan } : null;
    return plan;
  }

  computeIdeal(now, side = this.localKey) {
    const a = this.athleteOfKey(side), ref = this.ref;
    // the best contact you can actually get to (a little optimistic), not one only a teleporter could reach
    const proxy = { pos: a.pos, side: a.side, sgn: a.sgn, hs: a.hs, maxSpeed: a.maxSpeed * (a.fatigueMul ?? 1) * 1.1, accel: a.accel * 1.2 };
    return planContact(proxy, predictPath(this.ball, this.path), now, { needBounce: ref.needBounce, reactUntil: now, bounced: ref.bounces });
  }

  // You start the swing yourself (manual movement commits on the press; manual timing on the release).
  userCommit(timed, side = this.localKey) {
    const a = this.athleteOfKey(side), ref = this.ref, now = this.time;
    if (this.doubles && ref.hits === 1 && sideOfKey(side) === this.match.receiver && this.receiverAthlete() !== a) {
      this.hud.feedback('PARTNER\'S RETURN', '', '#9fd3ff');
      return;
    }
    const sw = a.swing;
    if (!ref.live || ref.lastHitter !== otherSide(sideOfKey(side)) || (sw && !sw.hit && !sw.cancelled && !sw.whiff)) return;
    const plan = timed ? (this.online ? this.computeIdeal(now, side) : this.idealContact(now, side))
      : planContact(a, predictPath(this.ball, this.path), now, { needBounce: ref.needBounce, reactUntil: now, bounced: ref.bounces });
    if (!plan) { if (side === this.localKey) this.hud.feedback('OUT OF REACH', '', '#9fd3ff'); return; }
    const shot = { type: 'user', spec: 'reset', style: this.charges[side].style, target: this.clampAim(this.aims[side], sideOfKey(side)) };
    let use = plan;
    if (timed && plan.t - (now + 0.2) > 0.3) {
      // far too soon: nothing to swing at yet (you can press again)
      if (side === this.localKey) { this.hud.feedback('TOO EARLY', '', '#ff8a65'); this.hud.grade('TOO EARLY', '#ff8a65', 'PRESS AGAIN'); }
      return;
    }
    if (timed) {
      // the swing takes 0.2 s: where the ball is then decides whether you caught it
      const DELAY = 0.2;
      const p = predictPath(this.ball, this.path, DELAY + 0.05);
      const i = clamp(Math.round(DELAY * 120) - 1, 0, p.n - 1);
      if (p.n === 0 || p.z(i) * a.sgn < 0.05) { if (side === this.localKey) this.hud.feedback('TOO EARLY', '', '#ff8a65'); return; }
      const C = { x: p.x(i), y: p.y(i), z: p.z(i) }, b = p.b(i) + ref.bounces;
      const stroke = chooseStroke(C, b > 0, a.pos, a.side, a.hs);
      let ideal = standPos(stroke.kind, stroke.hand, C, a.side, b === 0, { x: 0, z: 0, reach: 0 }, a.hs);
      // take the side you're set up for: forehand or backhand, whichever needs fewer steps
      if (stroke.kind !== 'oh') {
        const alt = standPos(stroke.kind, -stroke.hand, C, a.side, b === 0, { x: 0, z: 0, reach: 0 }, a.hs);
        const d = (p) => Math.hypot(p.x - a.pos.x, p.z - a.pos.z);
        if (d(alt) < d(ideal) - 0.05) { stroke.hand = -stroke.hand; ideal = alt; }
      }
      // a ball by the sideline at the kitchen: leap outside the court for an erne
      // (only when you're already most of the way there: an erne is read early, not improvised)
      let ern = b === 0 && !ref.needBounce ? erneSpot(a, { C, b }) : null;
      if (ern && Math.hypot(ern.x - a.pos.x, ern.z - a.pos.z) > 0.6) ern = null;
      if (ern) ideal = ern;
      // a volley over the kitchen is played at full stretch from behind the line, never by stepping in
      else if (b === 0 && ideal.z * a.sgn < COURT.nvz + 0.25) ideal.z = (COURT.nvz + 0.25) * a.sgn;
      use = { t: now + DELAY, C, b, stroke, ideal: { x: ideal.x, z: ideal.z }, feasible: true, erne: !!ern, tweener: b > 0 && isTweener(a, C, true) };
    }
    a.commitSwing(use, shot, now);
    if (a.swing) {
      a.swing.manual = true;
      a.swing.erne = !!use.erne;
      a.swing.tweener = !!use.tweener;
      if (timed) { a.swing.idealT = plan.t; a.swing.idealC = plan.C; }
    }
  }

  // Your own running (manual) or where you choose to wait (hybrid).
  updateMovement(dt) {
    const c = this.controls;
    if (this.online) {
      const live = this.state === 'rally' || this.state === 'preServe';
      for (const side of this.humanKeys) {
        const a = this.athleteOfKey(side), mi = this.moveInputs[side];
        a.manualMove = c.movement === 'manual';
        const len = Math.hypot(mi.x, mi.z);
        a.input = live && c.movement === 'manual' && len > 0.05
          ? { x: mi.x / Math.max(1, len), z: mi.z / Math.max(1, len) } : null;
        // hybrid online: the stick or keys move where you wait; the pilot runs the ball down
        if (c.movement === 'hybrid' && live && (mi.x || mi.z)) this.nudgeHome(side, a, mi.x, mi.z, dt);
      }
      return;
    }
    const a = this.near, mi = this.moveInput;
    a.manualMove = this.humanControlled && c.movement === 'manual';
    if (!this.humanControlled) return;
    const live = this.state === 'rally' || this.state === 'preServe';
    if (c.movement === 'manual') {
      const len = Math.hypot(mi.x, mi.z);
      a.input = live && len > 0.05 ? { x: mi.x / Math.max(1, len), z: mi.z / Math.max(1, len) } : null;
    } else {
      a.input = null;
      if (c.movement === 'hybrid' && live && (mi.x || mi.z)) this.nudgeHome('near', a, mi.x, mi.z, dt);
    }
  }

  // Where a player chooses to wait between shots (world x, depth from the net).
  get homeBias() { return this.homeBiases[this.localKey || 'near']; }
  nudgeHome(side, a, mx, mz, dt) {
    const b = this.homeBiases[side];
    b.depth = clamp((b.depth ?? a.depth) + mz * a.sgn * 3 * dt, COURT.nvz + 0.25, COURT.halfL + 0.3);
    b.x = clamp((b.x ?? a.pos.x) + mx * 3 * dt, -2.6, 2.6);
  }

  // You're about to serve: the point is armed, or you're still bouncing the ball.
  humanServing(side = this.localKey) {
    if (!this.match || !this.servesFor(side) || !this.isServingPlayerControlled()) return false;
    return this.state === 'preServe' || (this.state === 'dead' && this.between?.phase === 'routine');
  }

  humanInRoutine(side = this.localKey) {
    const B = this.between;
    return this.state === 'dead' && B?.phase === 'routine' && this.servesFor(side) &&
      this.isServingPlayerControlled() && this.time - B.routine.start > 0.3;
  }

  // Charge that will be used on the next contact, or null if you haven't swung.
  pendingPower(side = this.localKey) {
    const c = this.charges[side], a = this.athleteOfKey(side);
    if (c.pressT <= a.lastHitT) return null;
    if (c.holding) return c.power;
    return c.locked;
  }

  consumeCharge(side = this.localKey) {
    const p = this.pendingPower(side), c = this.charges[side];
    c.holding = false;
    c.locked = null;
    return p;
  }

  updateCharge() {
    for (const c of Object.values(this.charges)) {
      if (c.holding) c.power = Math.min(1, (this.time - c.start) / CHARGE_T);
    }
  }

  // Shot-shape hint for the swing animation while the real shot is unknown.
  humanAnimSpec(sw, power, side = this.localKey) {
    if (sw.kind === 'serve') return (power ?? 0.3) < 0.3 ? 'softServe' : 'serve';
    const st = this.charges[side].style;
    if (st === 'lob') return 'lob';
    const p = stylePace(st, power ?? 0.3);
    if (sw.C.y > 1.6 && p > 0.45) return 'smash';
    if (p < 0.35) return this.athleteOfKey(side).depth < 3.6 ? 'dink' : 'drop';
    return p > 0.65 ? 'drive' : 'reset';
  }

  // What the HUD shows while you charge.
  chargeView() {
    const human = this.match && this.humanControlled && this.state !== 'replay';
    if (!human) return null;
    const side = this.localKey, a = this.athleteOfKey(side);
    const p = this.pendingPower(side);
    const serving = this.humanServing(side);
    const sw = a.swing;
    const live = sw && sw.manual && !sw.hit && !sw.cancelled;
    if (p === null && !serving && !(live && this.ref.lastHitter === otherSide(sideOfKey(side)))) return null;
    const target = this.clampAim(this.aims[side], sideOfKey(side));
    const st = this.charges[side].style;
    let label = null;
    if (p !== null) {
      label = st === 'lob' && !serving ? 'Lob' : previewLabel({
        serve: serving, pace: serving ? p : stylePace(st, p), target, contactY: live ? sw.C.y : 0.8,
        myDepth: a.depth, volley: live && sw.b === 0,
      });
      if (!serving) label = styleTag(st, label);
    }
    return { power: p ?? 0, active: p !== null, holding: this.charge.holding, label, cue: this.timingCue() };
  }

  timingScale() { return this.online ? 1 : TIMING_WINDOW[this.controls.window] || 1; }

  // Manual timing: seconds until the perfect press for the ball coming to you (for the ring), or null.
  timingRing() {
    const side = this.localKey;
    if (this.controls.timing !== 'manual' || !this.humanControlled || this.state !== 'rally' || !this.ref.live || this.ref.lastHitter !== otherSide(sideOfKey(side))) return null;
    const a = this.athleteOfKey(side), c = this.charges[side];
    if (c.pressT > a.lastHitT && a.swing && !a.swing.cancelled && !a.swing.whiff) return null;
    if (this.doubles && this.chaserFor?.(sideOfKey(side), this.time) !== a) return null;
    const p = this.online ? this.computeIdeal(this.time, side) : this.idealContact(this.time, side);
    if (!p) return null;
    const dt = p.t - 0.2 - this.time;
    return dt > 0.9 || dt < -0.12 * this.timingScale() ? null : { dt, w: this.timingScale() };
  }

  // Manual timing: tells you when to let go (the swing takes 0.2 s to reach the ball).
  timingCue() {
    const side = this.localKey;
    if (this.controls.timing !== 'manual' || !this.charge.holding || !this.ref.live || this.ref.lastHitter !== otherSide(sideOfKey(side))) return null;
    const p = this.online ? this.computeIdeal(this.time, side) : this.idealContact(this.time, side);
    if (!p) return null;
    const dt = p.t - this.time - 0.2;
    return Math.abs(dt) < 0.06 ? 'now' : dt > 0 ? 'wait' : 'late';
  }

  applyOnlineTick(frame) {
    if (!this.online || frame.tick <= (this.onlineTick || 0)) return false;
    this.onlineTick = frame.tick;
    for (const side of this.humanKeys) {
      const state = frame.states[side];
      if (!state) continue;
      this.moveInputs[side] = { x: state.move.x, z: state.move.z };
      this.aims[side] = { x: state.aim.x, z: state.aim.z };
    }
    for (const action of frame.actions) {
      if (action.type === 'press') this.pressShot(action.style, action.side, true, { attack: action.attack, aim: action.aim });
      else if (action.type === 'release') this.releaseShot(action.side, true);
      else if (action.type === 'toss-call') this.tossCall(action.call, action.side, true);
      else if (action.type === 'toss-choose') this.tossChoose(action.choice, action.side, true);
      else if (action.type === 'toss-flip') this.tossFlip(action.result);
      else if (action.type === 'timeout' && this.humanKeys.includes(action.side)) this.callTimeout(sideOfKey(action.side), true);
      else if (action.type === 'resume' && this.humanKeys.includes(action.side)) this.resumeTimeout(sideOfKey(action.side), true);
      else if (action.type === 'test-point' && this.humanKeys.includes(action.side)) this.testPoint(sideOfKey(action.side)); // the server stamps these only under PB_TEST=1
    }
    this.update(1 / 60);
    return true;
  }

  // Enter / a press between points: skip the walk back, or the replay. A
  // person's toss decision is never skipped, and a timeout only after its minimum.
  skip() {
    if (this.state === 'replay') { this.stopReplay(); return; }
    if (this.state !== 'dead' || this.pending || this.time - this.stateT < 0.5) return;
    const B = this.between;
    if (B.ceremony) { if (B.phase !== 'tap') this.finishMatch(); return; }
    if (B.phase === 'toss') { this.skipToss(); return; }
    if (B.phase === 'timeout') { this.resumeTimeout(this.online ? this.localSide : 'near'); return; }
    if (B.phase === 'change') { this.beginWalk(); return; }
    if (B.phase === 'react' || B.phase === 'walk') this.jumpToRoutine();
  }

  onBotLetsGo(ath) {
    this.log?.letGo(ath.side, ath.teamIndex);
    if (ath === this.near && this.humanControlled) this.hud.feedback('GOOD LEAVE', 'OUT', '#9fd3ff');
  }

  // Ready stance for live balls, and for the receiver once the server is set.
  updateStances() {
    const live = this.ref.live, rcv = this.match.receiver;
    const routine = this.state === 'dead' && this.between?.phase === 'routine';
    for (const a of this.activeAthletes()) {
      a.readyStance = live || (a.side === rcv && (this.state === 'preServe' || (routine && !a.moveTarget && a.pose === null)));
    }
  }

  // Online only (offline nobody is kept waiting): the 10-second rule. The server's screen is warned at 5 seconds;
  // at 10 it is a fault, so a player who walks away cannot hold the match at the serve forever.
  serveClock() {
    const left = SERVE_CLOCK - (this.time - this.stateT);
    if (left <= 0) {
      this.ref.live = true; // the point was armed at the score call; endRally ends live points only
      this.endRally(this.match.server, 'FAULT · LATE SERVE', 'fault', 'Not served within 10 seconds of the score call');
      return;
    }
    if (left <= 5 && this.fx && !this.fx.serveWarned) {
      this.fx.serveWarned = true;
      if (keyOf(this.serverAthlete()) === this.localKey) this.hud.flash('SERVE NOW · 5 SECONDS');
    }
  }

  constrainServer() {
    if (this.state !== 'preServe') return;
    const side = this.match.server, a = this.serverAthlete(), sx = this.match.serverX();
    a.pos.z = sideSign(side) * (COURT.halfL + 0.35);
    a.pos.x = sx > 0 ? clamp(a.pos.x, 0.25, COURT.halfW - 0.15) : clamp(a.pos.x, -COURT.halfW + 0.15, -0.25);
  }

  // ------------------------------------------------------------------ main loop
  update(dt) {
    if (!this.match || this.paused) return;
    this.clock += dt;
    if (this.pending && this.clock >= this.pending.at) {
      const fn = this.pending.fn;
      this.pending = null;
      fn();
    }
    if (this.state === 'replay') { this.updateReplay(dt); return; }
    if (this.state === 'over') { this.idle(dt); return; }
    const now = this.time;
    this.updateMovement(dt);
    this.updateStances();
    this.updateCharge();
    for (const brain of this.brains.values()) brain.update(dt, now);
    this.trackSwings();
    for (const athlete of this.activeAthletes()) athlete.update(dt, now);
    this.plantFeet();
    const live = this.state === 'rally';
    for (const athlete of this.activeAthletes()) tickStamina(athlete, dt, live);
    if (this.career) for (const athlete of this.activeAthletes()) this.career.tick?.(athlete, dt, live);
    // the stat sheet's kitchen time: a foot in the kitchen while the ball is live
    if (live && this.log && !this.drill) {
      for (const a of this.activeAthletes()) if (toeDepth(a) < COURT.nvz && Math.abs(a.pos.x) <= COURT.halfW + 0.05) this.log.addKitchen(a.side, a.teamIndex, dt);
    }
    this.constrainServer();
    if (this.online && !this.practice && this.state === 'preServe') this.serveClock();
    if (this.ballHeld) this.holdBall();

    const n = Math.max(1, Math.ceil(dt / SUBSTEP));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.time += h;
      for (const athlete of this.activeAthletes()) this.swingEvents(athlete);
      if (!this.ballHeld && !this.ballScript) this.stepBall(h);
    }
    if (this.state === 'dead') this.updateBetween();
    for (const athlete of this.activeAthletes()) athlete.updatePose(dt, this.time, this.lookFor(athlete));
    if (this.ballScript) this.updateBallScript();
    else if (this.ballHeld) this.holdBall();
    this.checkMomentum();
    this.updateIndicators();
    this.footSounds();
    if (!this.online && (this.state !== 'dead' || this.time - this.rallyEndT < 1.6)) this.recorder?.record(this.time);
    this.syncWorld(dt);
  }

  // After the match the players stay where they are, breathing.
  idle(dt) {
    this.time += dt;
    for (const a of this.activeAthletes()) {
      a.update(dt, this.time);
      a.updatePose(dt, this.time, this.lookFor(a));
    }
    this.syncWorld(dt);
  }

  // Presentation that follows the match state (never the other way round):
  // the venue's ends, the umpire and his coin. Online it runs on new ticks only.
  syncWorld(dt) {
    const w = this.world;
    if (!w) return;
    this.syncVenue(w);
    const u = w.umpire;
    if (!u) return;
    const B = this.between, T = this.toss;
    if (this.state === 'dead' && B?.phase === 'toss' && T?.ceremony) {
      u.goTo(TOSS.UMPIRE_X, 0, -Math.PI / 2);
      // the spin starts at the call; the coin leaves his thumb a moment later
      if (T.phase === 'flip' && this.fx.spun !== T.t0) {
        this.fx.spun = T.t0;
        this.fx.coinAt = this.time + TOSS.RELEASE;
        u.spin(this.time);
      }
      if (this.fx.coinAt && this.time >= this.fx.coinAt) {
        this.fx.coinAt = 0;
        u.ballInHand(_v);
        w.flipCoin(_v, T.coin === null ? null : T.coin === 'heads', { x: -0.3, z: 0 });
        this.audio.coin?.();
      }
      if (T.coin !== null) w.setCoinResult?.(T.coin === 'heads');
    } else {
      if (this.fx.spun !== null) { this.fx.spun = null; this.fx.coinAt = 0; w.clearCoin(); }
      u.goHome();
    }
    // he watches the coin, else the ball (the world moves him once per frame)
    const look = this.fx.spun !== null && w.coinPos() ? w.coinPos() : this.ball.py > 0 && this.state !== 'over' ? _v.set(this.ball.px, this.ball.py, this.ball.pz) : null;
    u.watch?.(look);
  }

  // The venue turns (behind a wipe) to match the ends this game is played from.
  syncVenue(w) {
    if (!w.setVenueEnd || !this.ends || this.between?.phase === 'toss') return;
    const want = this.ends.near === 'b';
    if (!!w.venueFlipped === want) { this.fx.turnAt = 0; return; }
    if (!this.fx.turnAt) { this.hud.wipe(); this.fx.turnAt = this.time + WIPE; return; }
    if (this.time >= this.fx.turnAt) { this.fx.turnAt = 0; w.setVenueEnd(want); }
  }

  // Where each player looks: the ball, except between points.
  lookFor(a) {
    const out = this.looks[a.side], b = this.ball;
    out.set(b.px, b.py, b.pz);
    if (this.state !== 'dead' && this.state !== 'over') return out;
    if (this.state === 'over' || this.between?.phase === 'tap') return out.copy(this.athleteOf(otherSide(a.side)).parts.head.position);
    if (this.between?.phase === 'toss') {
      const c = this.world?.coinPos();
      if (c) return out.copy(c);
      const u = this.world?.umpire;
      return u ? out.copy(u.parts.head.position) : out.set(TOSS.UMPIRE_X, 1.65, 0);
    }
    const r = a.reaction?.kind;
    if (a.gait === 'walk' && a.moveTarget) return out.set(a.pos.x + a.fwd.x * 4, 1.0, a.pos.z + a.fwd.z * 4);
    if (r === 'pump' || r === 'shake') return out.set(a.pos.x + a.fwd.x * 3, 0.9, a.pos.z + a.fwd.z * 3);
    return out;
  }

  // Shoe scuffs when an athlete brakes or cuts hard.
  footSounds() {
    for (const a of this.activeAthletes()) {
      const sp = Math.hypot(a.vel.x, a.vel.z);
      const prev = a._prevSpeed ?? sp;
      a._prevSpeed = sp;
      if (prev > 2.6 && prev - sp > 0.22 && this.time - (a._scuffT ?? -9) > 0.6) {
        a._scuffT = this.time;
        this.audio.scuff(a.pos.x, a.pos.z, Math.min(1, prev / 4.5));
      }
    }
  }

  // Where the incoming ball will land on the human's side (assist marker).
  predictLanding() {
    this.landing = null;
    if (!this.assist || !this.ref.live || this.ref.lastHitter !== 'far') return;
    const path = predictPath(this.ball, this.path);
    const fb = path.firstBounce;
    if (fb && fb.z > 0) this.landing = { x: fb.x, z: fb.z, out: !isInCourt(fb.x, fb.z) };
  }

  // Keep committed swings locked onto the ball's latest predicted position.
  trackSwings() {
    for (const a of this.activeAthletes()) {
      const sw = a.swing;
      if (!sw || sw.hit || sw.whiff || sw.cancelled) continue;
      const human = this.isAthletePlayerControlled(a);
      if (sw.kind === 'serve') {
        if (human) { sw.aim = this.clampAim(this.aims[keyOf(a)], a.side); sw.spec = this.humanAnimSpec(sw, sw.shot.pace, keyOf(a)); }
        continue;
      }
      if (!this.ref.live || this.ref.lastHitter === a.side) { a.cancelSwing(); continue; }
      const tRel = sw.contactT - this.time;
      if (tRel > 0.005) {
        const path = predictPath(this.ball, this.path, tRel + 0.05);
        if (path.n === 0) continue;
        const i = clamp(Math.round(tRel * 120) - 1, 0, path.n - 1);
        const z = path.z(i);
        if (z * a.sgn < 0.05) { a.cancelSwing(); continue; }
        sw.C.set(path.x(i), path.y(i), z);
        sw.b = path.b(i) + this.ref.bounces;
        // still running back with your back to the net as it arrives: a tweener
        if (!sw.tweener && sw.b > 0 && tRel < 0.35 && isTweener(a, sw.C, true)) sw.tweener = true;
        if (sw.erne) Object.assign(sw.ideal, erneAt(sw.C, a));
        else standPos(sw.baseKind, sw.hand, sw.C, a.side, sw.b === 0, sw.ideal, a.hs);
        // the game's own movement never steps into the kitchen for a volley: it stretches
        if (sw.b === 0 && !sw.erne && !a.manualMove && sw.ideal.z * a.sgn < COURT.nvz + 0.25) sw.ideal.z = (COURT.nvz + 0.25) * a.sgn;
      }
      if (human) {
        const pace = this.pendingPower(keyOf(a));
        const cc = this.charges[keyOf(a)];
        sw.aim = cc.aim && cc.pressT > a.lastHitT ? cc.aim : this.clampAim(this.aims[keyOf(a)], a.side);
        sw.spec = this.humanAnimSpec(sw, pace, keyOf(a));
        if (sw.manual && !sw.started) {
          a.restyleSwing(sw, pace === null || (this.charges[keyOf(a)].style === 'slice' && pace < 0.45));
          if (pace !== null) a.setVariant(sw, { style: cc.style, attack: !!cc.attack, spec: cc.family === 'soft' ? 'reset' : null });
          // no decision yet: hold the backswing as long as possible
          if (pace === null) sw.fwdStart = Math.max(sw.contactT - sw.fwdDur, Math.min(this.time + 0.06, sw.contactT - 0.12));
        }
      }
    }
  }

  swingEvents(a) {
    const sw = a.swing;
    if (!sw || sw.cancelled || sw.hit || sw.whiff) return;
    if (sw.kind === 'serve' && !sw.released && this.time >= sw.releaseT) {
      sw.released = true;
      this.ballHeld = false;
      a.ballInHand(_v);
      Object.assign(this.ball, { px: _v.x, py: _v.y, pz: _v.z, vx: 0, vy: SERVE_TOSS_V, vz: 0, wx: 0, wy: 0, wz: 0, rolling: false });
    }
    if (this.time >= sw.contactT) this.performHit(a);
  }

  performHit(a) {
    const sw = a.swing, b = this.ball, ref = this.ref;
    const isServe = sw.kind === 'serve';
    if (this.doubles && !isServe && ref.hits === 1 && a.side === this.match.receiver && a !== this.receiverAthlete()) {
      sw.hit = true;
      this.log?.land(b.px, b.pz);
      this.endRally(a.side, 'FAULT · WRONG RECEIVER', 'fault', null, a);
      return;
    }
    const C = { x: b.px, y: b.py, z: b.pz };
    const volley = !isServe && ref.bounces === 0;
    // for the stat sheet (read only): shots before this one, the incoming pace, the shot's name
    const hitsBefore = ref.hits, inSpeed = ballSpeed(b);
    let shotLabel = null;
    let posErr = 0;
    const timedErr = sw.idealT === undefined ? 0 : Math.abs(sw.contactT - sw.idealT);
    const W = this.timingScale();
    if (!isServe) {
      const stand = sw.erne ? erneAt(C, a) : standPos(sw.baseKind, sw.hand, C, a.side, volley, { x: 0, z: 0, reach: 0 }, a.hs);
      posErr = Math.hypot(a.pos.x - stand.x, a.pos.z - stand.z) + stand.reach * 0.45;
      // a mistimed swing meets the ball in front of or behind you: footwork is judged
      // against the perfect contact you set up for (the timing grade covers the rest)
      // (late swings don't get this: the ball is where it is, not where it was)
      const lateSwing = sw.idealT !== undefined && sw.contactT > sw.idealT + 0.03;
      if (sw.idealC && !sw.erne && !lateSwing) {
        const st2 = standPos(sw.baseKind, sw.hand, sw.idealC, a.side, volley, { x: 0, z: 0, reach: 0 }, a.hs);
        posErr = Math.min(posErr, Math.hypot(a.pos.x - st2.x, a.pos.z - st2.z) + st2.reach * 0.45);
      }
      // just out of reach and low: dive for it (rivals by level; you always try)
      const humanA = this.isAthletePlayerControlled(a);
      if (ref.live && canDive(a, C, posErr) && Math.abs(C.x - sw.C.x) + Math.abs(C.z - sw.C.z) < 0.5 && timedErr <= 0.28 * Math.max(1, W) &&
        (humanA || this.rng() < (this.brainOf(a)?.d?.dive ?? 0.3))) {
        const dx = C.x - a.pos.x, dz = C.z - a.pos.z, dl = Math.hypot(dx, dz) || 1;
        a.startDive(this.time, { x: dx / dl, z: dz / dl });
        sw.dove = true;
        posErr = 0.9;
        a.energy = Math.max(0, (a.energy ?? 1) - 0.04);
        addStrain(a, 0.3);
        this.career?.effort?.(a, 'dive', 0.3);
      }
      const off = Math.hypot(C.x - sw.C.x, C.y - sw.C.y, C.z - sw.C.z);
      // nobody plays a ball that has already gone past them (a tweener aside)
      const passed = (C.z - a.pos.z) * a.sgn > (sw.tweener ? 0.8 : 0.35 + 0.15 * (W - 1));
      if (!ref.live || posErr > 1.05 || passed || off > 0.5 || C.y > 2.6 || C.y < 0.04 || C.z * a.sgn < 0 || timedErr > 0.28 * Math.max(1, W)) {
        sw.whiff = true;
        this.log?.whiff(a.side);
        if (a.side === this.localSide && this.humanControlled) {
          const miss = passed ? 'TOO LATE' : posErr > 1.05 ? 'OUT OF REACH' : timedErr > 0.28 * Math.max(1, W) ? (sw.contactT < sw.idealT ? 'TOO EARLY' : 'TOO LATE') : 'MISSED';
          this.hud.feedback(miss, '', '#ff8a65');
          this.hud.grade(miss, '#ff8a65');
        }
        return;
      }
    }
    const human = this.isAthletePlayerControlled(a) && sw.shot.type === 'user';
    let pace = null, reflex = false, style = 'drive';
    if (human) {
      if (isServe) { pace = sw.shot.pace; style = sw.shot.style || 'drive'; }
      else {
        const power = this.consumeCharge(keyOf(a));
        style = this.charges[keyOf(a)].style;
        // no decision in time: your player blocks it back towards your aim
        if (power === null) { style = 'slice'; reflex = true; pace = 0.1; } else pace = stylePace(style, power);
        // a block carries some of the incoming pace, so a fast ball can be blocked back fast
        if (style === 'slice') pace = Math.max(pace, clamp((ballSpeed(b) - 7) / 14, 0, 0.75));
        // a dive just pops it back; a tweener lofts it back over your shoulder
        if (sw.dove) { style = 'slice'; pace = 0.15; reflex = true; } else if (sw.tweener) { style = 'lob'; pace = 0.45; }
      }
    }
    sw.hit = true;
    const fault = isServe ? null : ref.hitFault(a.side, volley, toeDepth(a), a.pos.x);
    let specName = sw.spec, target = sw.aim, q, shot, label = null, wasAttack = false;
    if (human) {
      const cc = this.charges[keyOf(a)];
      target = isServe && sw.shot.target ? this.clampAim(sw.shot.target, a.side)
        : cc.aim && cc.pressT > a.lastHitT ? cc.aim : this.clampAim(this.aims[keyOf(a)], a.side);
      const kind = isServe ? 'serve'
        : (sw.kind === 'oh' || C.y > 1.6) && pace > 0.45 && (style === 'drive' || style === 'flat') ? 'smash' : volley ? 'volley' : 'ground';
      const cc2 = this.charges[keyOf(a)];
      const attack = !isServe && cc2.attack && cc2.pressT > a.lastHitT;
      wasAttack = !!attack;
      q = isServe ? 0.95 * serveQualityMul(a) : humanQuality({
        prep: reflex ? 0 : sw.idealT !== undefined ? 0.4 - (Math.max(0, timedErr - 0.06 * W) * 1.6) / W : sw.contactT - this.charges[keyOf(a)].pressT, posErr,
        inSpeed: style === 'slice' ? ballSpeed(b) * 0.6 : ballSpeed(b), contactY: C.y, pace,
        moving: Math.hypot(a.vel.x, a.vel.z), backhand: sw.hand < 0 && kind !== 'smash', attack,
      });
      if (!isServe) q *= qualityFactor(a) * this.balanceFactor(a, posErr, sw) * (a.qualityMul ?? 1);
      swingCost(a, pace, kind === 'smash');
      shot = executePaced(C, target, pace, q, HUMAN_PROFILE, kind, style, this.controls.safe, this.rng, (a.powerMul ?? 1) * (this.career ? humanPowerMul(a) : 1));
      label = isServe ? sw.shot.label || pacedLabel({ kind, sol: shot.sol, target, myDepth: a.depth, volley })
        : shotName({
          family: this.charges[keyOf(a)].family, attack, kind, sol: shot.sol, target, myDepth: a.depth, volley,
          C, inSpeed: ballSpeed(b), backhand: sw.hand < 0, hits: ref.hits, reflex,
        });
      if (!isServe) label = styleTag(style, label);
      if (!isServe && sw.erne) q = Math.min(1, q * 1.08); // an erne you get to is a put-away chance
      shotLabel = label.replace(/^(Slice|Flat|Topspin|Chop) /, '');
      specName = labelSpec(shotLabel);
      if (a === this.near) this.nearBot?.noteShot?.(specName, target.x);
      // a press made during the serve motion carries over to the return
      if (isServe && this.charges[keyOf(a)].holding) this.charges[keyOf(a)].pressT = this.time + 1e-6;
    } else {
      const lead = sw.contactT - sw.commitT;
      q = isServe ? 0.95 * serveQualityMul(a) : shotQuality({ lead, posErr, inSpeed: ballSpeed(b), contactY: C.y, spec: specName }) * qualityFactor(a) * this.balanceFactor(a, posErr, sw) * (a.qualityMul ?? 1);
      if (!isServe && sw.dove) { specName = 'reset'; target = { x: target.x * 0.4, z: -a.sgn * 3.5 }; }
      else if (!isServe && sw.tweener) { specName = 'lob'; target = { x: target.x * 0.5, z: -a.sgn * 4.6 }; q *= 0.85; }
      swingCost(a, (SHOTS[specName]?.vmax ?? 12) / 25, specName === 'smash');
      shot = executeShot(C, target, specName, q, this.brainOf(a).profile, a.power, this.rng);
    }
    // the highlight-reel moves get their names (and a call-out for rivals' ones)
    const special = isServe ? null : sw.dove ? 'Diving Save' : sw.tweener ? 'Tweener' : sw.erne ? 'Erne' : aroundPost(C, a, !volley) ? 'Around the Post' : null;
    if (special) {
      if (human) label = special;
      else if (this.tv) this.hud.flash(special.toUpperCase());
    }
    if (!isServe && (sw.lunge ?? 0) > 0.2) {
      addStrain(a, 0.12 * sw.lunge);
      this.career?.effort?.(a, 'lunge', sw.lunge); // the lunge's length in metres
    }
    let v = shot.v;
    const errMode = sw.shot && sw.shot.errMode;
    if (errMode === 'net') v = tiltDown(v, rand(2.5, 4.5, this.rng));
    else if (errMode === 'long') { const k = rand(1.08, 1.15, this.rng); v = { x: v.x * k, y: v.y * k, z: v.z * k }; }
    b.vx = v.x; b.vy = v.y; b.vz = v.z;
    b.wx = shot.w.x; b.wy = shot.w.y; b.wz = shot.w.z;
    b.rolling = false;
    a.lastHitT = this.time;
    if (volley) a.lastVolleyT = this.time;
    if (isServe) {
      this.state = 'rally';
      a.locked = false;
      a.serveStance = false;
      if (this.stackingEnabled && this.isAthletePlayerControlled(a)) {
        const x = this.preferredX(a);
        if (Math.sign(x) !== Math.sign(a.pos.x)) {
          this.walkTo(a, x, a.sgn * (COURT.halfL + 0.35));
        }
      }
    }
    ref.onHit(a.side, this.time, a.teamIndex);
    this.predictLanding();
    this.rallyShots++;
    this.audio.rallyShot(this.rallyShots);
    const speed = Math.hypot(v.x, v.y, v.z);
    const st = this.stats[a.side];
    st.shots++;
    st.fastest = Math.max(st.fastest, speed);
    if (this.fx.voice) {
      this.fx.voice.lastShot[a.side] = shotKind({ serve: isServe, hitsBefore, volley, label: human ? shotLabel : null, spec: specName, inSpeed });
      this.fx.voice.special[a.side] = special;
    }
    if (this.log && !this.drill) {
      this.log.shot({
        side: a.side, player: a.teamIndex, backhand: !isServe && sw.hand < 0, y: C.y, x: C.x, z: C.z, speed,
        kind: shotKind({ serve: isServe, hitsBefore, volley, label: human ? shotLabel : null, spec: specName, inSpeed }),
        special: specialCode(special),
      });
    }
    const hitAttack = wasAttack;
    const perfect = human && !isServe && sw.idealT !== undefined && timingLabel(sw.contactT - sw.idealT, W).text === 'PERFECT';
    this.audio.hit(specName, speed, C.x, C.z, { attack: hitAttack || specName === 'smash', perfect });
    // feel: a freeze frame, camera kick and buzz for the local player's hits (offline only)
    if (!this.online || (human && keyOf(a) === this.localKey)) {
      this.onContact?.({ local: human && keyOf(a) === this.localKey, attack: hitAttack, smash: specName === 'smash', perfect, speed, serve: isServe, spec: specName, side: a.side });
    }
    if (human && a.side === this.localSide) {
      const ql = sw.idealT !== undefined && !isServe ? timingLabel(sw.contactT - sw.idealT, W) : qualityLabel(q);
      const cc3 = this.charges[keyOf(a)];
      this.onShot?.({ serve: isServe, family: isServe ? sw.shot.style : cc3.family, attack: !isServe && !!cc3.attack, label, grade: ql.text, contactY: C.y, balance: sw.balance ?? 1, depth: a.depth });
      this.hud.feedback(label.toUpperCase(), ql.text, ql.color, speed);
      if (!isServe) this.hud.grade(ql.text, ql.color, label.toUpperCase(), ql.text === 'PERFECT' || (cc3.attack && speed > 15));
    }
    for (const opp of this.athletesFor(otherSide(a.side))) {
      const brain = this.brainOf(opp);
      if (brain) brain.onOpponentHit(this.time); else opp.splitStep(this.time);
    }
    if (fault) { if (this.drill) this.drill.onFault?.(fault); else this.endRally(a.side, fault, 'fault'); }
  }

  stepBall(h) {
    const b = this.ball, ev = this.ev;
    const e = step(b, h, ev, true);
    if (e & EV_BOUNCE) {
      const out = !isInCourt(ev.bounceX, ev.bounceZ);
      this.audio.bounce(ev.impact, ev.bounceX, ev.bounceZ);
      if (this.drill && this.ref.live) {
        this.world?.addMark(ev.bounceX, ev.bounceZ, out);
        this.landing = null;
        this.ref.bounces++;
        this.drill.onBounce?.(ev.bounceX, ev.bounceZ, out, this.ref);
      } else if (this.ref.live) {
        this.world?.addMark(ev.bounceX, ev.bounceZ, out);
        this.audio.lineBall(ev.bounceX, ev.bounceZ, out);
        this.landing = null;
        this.log?.land(ev.bounceX, ev.bounceZ);
        const r = this.ref.onBounce(ev.bounceX, ev.bounceZ);
        if (r) this.endRally(r.loser, r.reason, r.kind);
      }
    }
    if (e & (EV_NET | EV_CORD)) {
      this.audio.net(!!(e & EV_CORD), b.px, this.ref.live);
      if (e & EV_CORD && this.ref.live) this.hud.flash('NET CORD');
      if (this.drill && this.ref.live && !(e & EV_CORD) && Math.abs(b.vz) < 3) this.drill.onNet?.(this.ref);
    }
    const FX = 7.35, FZF = -11.7, FZN = 15.5;
    let fence = false;
    if (Math.abs(b.px) > FX) { b.px = Math.sign(b.px) * FX; b.vx *= -0.15; b.vz *= 0.4; b.vy *= 0.4; fence = true; }
    if (b.pz < FZF) { b.pz = FZF; b.vz *= -0.15; b.vx *= 0.4; b.vy *= 0.4; fence = true; }
    if (b.pz > FZN) { b.pz = FZN; b.vz *= -0.15; b.vx *= 0.4; b.vy *= 0.4; fence = true; }
    if (fence && ballSpeed(b) > 1.5) this.audio.fence();
    if (this.ref.live && !this.drill) this.checkBodyHit();
  }

  checkBodyHit() {
    const b = this.ball;
    if (b.py > 1.8 || b.py < 0.12) return;
    for (const a of this.activeAthletes()) {
      if (b.pz * a.sgn < 0.1 || (this.ref.lastHitter === a.side && this.ref.lastAthlete === a.teamIndex)) continue;
      const sw = a.swing;
      if (sw && !sw.hit && !sw.whiff && !sw.cancelled && this.time > sw.contactT - 0.12) continue;
      const cx = a.pos.x + a.lunge.x, cz = a.pos.z + a.lunge.z;
      const r = b.py > 0.95 ? 0.2 : 0.14;
      const dx = b.px - cx, dz = b.pz - cz;
      if (dx * dx + dz * dz < r * r) {
        b.vx *= -0.25; b.vz *= -0.25; b.vy = Math.min(b.vy, 0) * 0.3;
        this.audio.bodyHit();
        this.log?.land(b.px, b.pz);
        this.endRally(a.side, 'BODY SHOT', 'error', null, a);
        return;
      }
    }
  }

  // Balance at contact, for everyone: set feet hit cleanly; on the run, stretched or
  // diving, shots spray and sit up more.
  balanceFactor(a, posErr, sw) {
    if (sw?.dove) return 0.55;
    const move = Math.hypot(a.vel.x, a.vel.z);
    const bal = clamp(1 - 0.09 * Math.max(0, move - 1.0) - 0.45 * Math.max(0, posErr - 0.25) - (sw?.tweener ? 0.15 : 0), 0.35, 1);
    sw && (sw.balance = bal);
    return 0.62 + 0.38 * bal;
  }

  // Players the game moves (bots, and yours unless you run it yourself) stop with
  // their toes behind the kitchen line after a volley, like real players do.
  plantFeet() {
    if (!this.ref.live) return;
    const line = COURT.nvz + 0.03;
    for (const a of this.activeAthletes()) {
      if (a.manualMove || Math.abs(a.pos.x) > COURT.halfW + 0.05) continue; // outside the sideline there is no kitchen
      const since = this.time - (a.lastVolleyT ?? -9);
      if (since < 0 || since > 1.6) continue;
      const toe = toeDepth(a);
      if (toe >= line) continue;
      a.pos.z += (line - toe) * a.sgn;
      if (a.vel.z * a.sgn < 0) a.vel.z = 0;
    }
  }

  checkMomentum() {
    if (this.drill) return;
    for (const a of this.activeAthletes()) {
      const since = this.time - a.lastVolleyT;
      if (since < 0 || since > 1.5 || (since > 0.25 && a.speed < 0.3)) continue;
      if (toeDepth(a) >= COURT.nvz || Math.abs(a.pos.x) > COURT.halfW + 0.05) continue;
      if (this.ref.live) { this.endRally(a.side, 'NVZ FAULT', 'fault', 'Momentum carried into the kitchen', a); return; }
      // the rally just ended on this volley: the momentum fault still stands
      const B = this.between;
      if (B && !B.momentumChecked && this.time - this.rallyEndT < 1.5 && B.winner === a.side && !B.res?.matchWon) {
        B.momentumChecked = true;
        this.reverseLastRally(a.side, a);
        return;
      }
    }
  }

  // Eat or drink between points (offline, your player only, a few per match).
  canUseFuel(id) {
    return !this.online && !this.autoplay && this.state === 'dead' && !!this.between && !this.between.ceremony && this.between.phase !== 'toss' &&
      (this.fuel[id] || 0) > 0 && this.fuelUsed < FUEL_PER_MATCH;
  }

  useFuel(id) {
    if (!this.canUseFuel(id)) return false;
    FUEL[id].use(this.near);
    this.fuel[id]--;
    this.fuelUsed++;
    this.hud.feedback(FUEL[id].name.toUpperCase(), 'Energy ' + Math.round(this.near.energy * 100) + '%', '#7dffa0');
    this.onFuel?.(id);
    return true;
  }

  // who: the athlete the result is down to when it is not the last hitter
  // (hit by the ball, the wrong receiver, momentum into the kitchen).
  // ---- test-only shortcuts (main.js exposes them only with ?test=1 in the URL) ----
  // a strong bot plays every side a person would control, so a whole match plays itself
  testPilot(on = true) {
    this.testPilotOn = on;
    for (const [ath, brain] of this.brains || []) if (on && brain instanceof Pilot) this.brains.set(ath, new BotBrain(ath, this, DIFFICULTY.hard, this.rng));
  }
  // end the rally in progress (or the next one) for this side: the score, the calls and the match end all run as normal
  testPoint(winner = 'near') {
    if (this.state === 'over' || this.between) return false; // one point at a time: the last one's reactions first
    this.ref.live = true; // between rallies too: the point is given as if it had been played
    this.endRally(otherSide(winner), 'WINNER', 'winner');
    return true;
  }
  endRally(loser, reason, kind, detail = null, who = null) {
    if (!this.ref.live) return;
    this.preRallyMatch = cloneMatch(this.match);
    this.preRallyT = clonePlain(this.tstate);
    this.ref.live = false;
    const winner = otherSide(loser);
    this.state = 'dead';
    this.stateT = this.time;
    this.rallyEndT = this.time;
    this.lastHitEndT = this.ref.lastHitT;
    const res = this.practice
      ? { winner, point: false, sideOut: false, gameWon: null, matchWon: null }
      : this.match.rallyWon(winner);
    if (this.practice) this.match.server = otherSide(this.match.server);
    const s = this.stats;
    s.rallies++;
    s[winner].rallies++;
    s.longest = Math.max(s.longest, this.rallyShots);
    if (kind === 'winner') {
      s[winner].winners++;
      if (reason === 'ACE') s[winner].aces++;
    } else if (kind === 'fault') s[loser].faults++;
    else s[loser].errors++;
    for (const a of this.activeAthletes()) {
      a.cancelSwing();
      a.readyStance = false;
      a.moveTarget = null;
    }
    // a fist pump for a winner or a hard-won rally, a shake of the head after an error
    const W = this.athletesFor(winner)[0], L = this.athletesFor(loser)[0];
    if (res.matchWon) W.react('celebrate', this.time + 0.2);
    else if (kind === 'winner' || this.rallyShots >= PUMP_SHOTS || res.gameWon) W.react('pump', this.time + 0.3);
    if (kind !== 'winner') L.react('shake', this.time + 0.4);
    this.between = {
      phase: 'react', winner, loser, kind, reason, res, shots: this.rallyShots,
      ceremony: !!res.matchWon, closeup: 0, gaveBall: false,
      pending: null, // a timeout to take when the reactions are over
      breakNext: false, // a game just ended: the break and the change of ends come first
    };
    this.afterRally(this.between, res, winner, loser);
    this.recordRally(winner, loser, reason, kind, who);
    this.career?.rallyEnd?.({ winner, loser, reason, kind, shots: this.rallyShots, res: { ...res } });
    this.hud.call(reason, this.resultLine(res, winner, detail), winner === (this.online ? this.localSide : 'near') ? '#7dffa0' : '#ff7a6b');
    this.hud.score(this);
    this.hud.replayHint(!this.online && !!this.recorder && !res.matchWon);
    this.hud.clearFeedback?.();
    this.landing = null;
    this.audio.rallyEnd(reason, kind, winner, this.rallyShots, res);
    if (!this.practice && !this.drill && this.preRallyMatch) {
      const v = this.fx.voice;
      this.audio.pointFact?.(pointFact(this.preRallyMatch, this.match, { reason, kind, winner, res, detail, shots: this.rallyShots, lastShot: v?.lastShot, special: v?.special }, { online: this.online }));
      if (v) v.special = { near: null, far: null };
    }
    this.world?.crowd?.react(!!res.gameWon || this.rallyShots >= 12);
    this.onRallyEnd?.({ winner, loser, reason, kind, shots: this.rallyShots });
    this.resetCharge();
    // online points restart at once, unless a timeout is due (it waits out the momentum window like offline)
    const B = this.between;
    if (this.online && !B.ceremony && !B.pending && !B.breakNext) this.jumpToRoutine();
  }

  // After a rally: runs of points, the default timeout, a computer team's timeout, the break after a game.
  afterRally(B, res, winner, loser) {
    if (this.practice || res.matchWon) return;
    const T = this.tstate;
    if (res.point) T.run = T.run.side === winner ? { side: winner, n: T.run.n + 1 } : { side: winner, n: 1 };
    if (res.gameWon) { B.breakNext = true; return; }
    const cfg = this.tcfg, m = this.match;
    if (!cfg) return;
    if (cfg.defaultAt && !T.defaultDone && res.point && m.score[winner] === cfg.defaultAt && m.score[loser] < cfg.defaultAt) {
      T.defaultDone = true;
      B.pending = { kind: 'default', side: null };
      return;
    }
    // a computer team stops the other side's run of points with its timeout
    if (res.point && T.run.side === winner && T.run.n >= cfg.botRun && !this.teamHasPerson(loser) &&
      T.used[loser] < cfg.perTeamPerGame && m.score[loser] <= m.score[winner]) {
      B.pending = { kind: 'player', side: loser, bot: true };
    }
  }

  // Does a person decide for this team (call timeouts, choose at the toss)?
  teamHasPerson(side) {
    return this.online ? this.humanKeys.some((k) => sideOfKey(k) === side) : side === 'near' && !this.autoplay;
  }

  // The stat sheet's rally entry (read-only: nothing here touches play).
  recordRally(winner, loser, reason, kind, who) {
    if (!this.log || this.drill) return;
    const ref = this.ref, credit = kind === 'winner' ? winner : loser;
    const by = who ? who.teamIndex : ref.lastHitter === credit ? ref.lastAthlete ?? 0 : 0;
    const b = this.ball;
    let nearest = 0, best = Infinity;
    for (const a of this.athletesFor(winner)) {
      const d = Math.hypot(a.pos.x - b.px, a.pos.z - b.pz);
      if (d < best) { best = d; nearest = a.teamIndex; }
    }
    this.log.rallyEnd({
      game: this.match.gameNo, server: this.preRallyMatch?.server ?? this.match.server, winner, loser, reason, kind,
      shots: this.rallyShots, secs: this.time - this.rallyStartT, startEnd: this.ends.near, by, nearest,
    });
  }

  resultLine(res, winner, detail) {
    let sub;
    const mine = winner === (this.online ? this.localSide : 'near');
    if (res.matchWon) sub = mine ? 'Game and match · You win' : `Game and match · ${this.names[winner]}`;
    else if (res.gameWon) sub = `Game · ${this.names[winner]}`;
    else if (res.point) sub = `Point · ${this.names[winner]}`;
    else if (!res.sideOut) sub = 'Second server';
    else sub = mine ? 'Side out · Your serve' : `Side out · ${this.names[winner]} to serve`;
    return detail ? `${detail} · ${sub}` : sub;
  }

  // A volley won the rally, but the volleyer's momentum then carried them
  // into the kitchen: under the rules that's still their fault.
  reverseLastRally(volleyer, ath = null) {
    const B = this.between;
    if (!B || !this.preRallyMatch || this.practice) return;
    Object.assign(this.match, cloneMatch(this.preRallyMatch));
    // a timeout already under way stays; otherwise what comes next is worked out again below
    const settled = B.phase === 'timeout' || B.phase === 'change';
    if (this.preRallyT && !settled) this.tstate = clonePlain(this.preRallyT);
    const winner = otherSide(volleyer);
    const res = this.match.rallyWon(winner);
    const s = this.stats;
    s[volleyer].rallies--;
    s[winner].rallies++;
    if (B.kind === 'winner') s[volleyer].winners = Math.max(0, s[volleyer].winners - 1);
    else if (B.kind === 'fault') s[B.loser].faults = Math.max(0, s[B.loser].faults - 1);
    else s[B.loser].errors = Math.max(0, s[B.loser].errors - 1);
    s[volleyer].faults++;
    Object.assign(B, { winner, loser: volleyer, kind: 'fault', reason: 'NVZ FAULT', res, ceremony: !!res.matchWon });
    // what comes next (a timeout, the end of a game) follows the corrected score
    if (!settled) {
      B.pending = null;
      B.breakNext = false;
      this.afterRally(B, res, winner, volleyer);
    }
    this.log?.reverse(volleyer, ath?.teamIndex ?? 0);
    this.audio.umpire?.('', [{ ev: 'momentum', team: null, you: false }]);
    this.hud.call('NVZ FAULT', this.resultLine(res, winner, 'Momentum carried into the kitchen'), winner === (this.online ? this.localSide : 'near') ? '#7dffa0' : '#ff7a6b');
    this.hud.score(this);
  }

  updateIndicators() {
    const ref = this.ref;
    const side = this.online ? this.localSide : 'near';
    const letBounce = ref.live && ref.lastHitter === otherSide(side) && ref.needBounce && ref.bounces === 0;
    const kitchen = ref.live && this.athleteOf(side).depth < COURT.nvz;
    this.hud.indicators(letBounce, kitchen);
  }

  // ------------------------------------------------------------------ between points
  // No fades: the players react, walk back to their spots, and the server
  // bounces the ball and calls the score before serving. Meanwhile the
  // director cuts to the winner and, after a long rally, to a replay.
  cut(shot) {
    this.shot = shot ? { ...shot, id: ++this.shotId } : null;
    const B = this.between;
    // the ball finds its way back to the server while the camera is elsewhere
    if (B && B.phase === 'walk' && !B.gaveBall && !B.ceremony) this.giveBall();
  }

  later(delay, fn) { this.pending = { at: this.clock + delay, fn }; }

  updateBetween() {
    const B = this.between, t = this.time - this.stateT;
    if (this.tv && B.closeup < 2) {
      if (B.closeup === 0 && t >= CLOSEUP_AT) {
        B.closeup = 1;
        this.cut({ kind: 'closeup', side: B.winner });
        this.hud.lowerThird(this.lowerThirdFor(B));
      } else if (B.closeup === 1 && t >= (B.ceremony ? 3.6 : CLOSEUP_END)) {
        B.closeup = 2;
        this.hud.lowerThird(null);
        if (B.ceremony) this.cut({ kind: 'net' });
        else if (this.autoReplay && B.shots >= REPLAY_SHOTS && this.canReplay()) this.startReplay(true);
        else this.cut(null);
      }
    } else if (!this.tv) {
      // no cameras to wait for (headless, attract mode): same pacing, no close-up
      if (B.closeup < 2 && t >= CLOSEUP_END) B.closeup = 2;
      if (B.phase === 'walk' && !B.gaveBall && !B.ceremony) this.giveBall();
    }

    if (B.phase === 'toss') {
      this.updateToss(B);
    } else if (B.phase === 'react') {
      // a timeout or the break after a game waits until a momentum fault can no longer reverse the rally
      const due = !B.ceremony && (B.pending || B.breakNext);
      const wait = B.ceremony ? 2.2 : due ? Math.max(BREAK.MOMENTUM, this.tv ? CLOSEUP_END : 0) : WALK_AT;
      if (t >= wait && !(due && this.pending)) this.beginWalk();
    } else if (B.phase === 'timeout') {
      this.updateTimeout(B);
    } else if (B.phase === 'change') {
      if (this.time - B.changeT >= BREAK.TURN) this.beginWalk();
    } else if (!B.ceremony && ((B.breakNext && !B.nextGame) || B.pending) && (B.phase === 'walk' || B.phase === 'routine')) {
      // a late momentum call ended the game or brought a timeout due
      this.beginWalk();
    } else if (B.phase === 'walk' || B.phase === 'routine') {
      if (B.held && (t >= CLOSEUP_END - 0.6 || B.closeup === 2)) {
        const [a, x, z] = B.targets.find(([w]) => w === B.held);
        B.held = null;
        this.walkTo(a, x, z);
      }
      this.updateWalkers(B);
      if (B.phase === 'routine') this.updateRoutine(B);
      else if (B.ceremony) {
        if (this.activeAthletes().every((athlete) => this.settled(athlete))) this.beginTap();
        else if (this.time - B.walkT > 10) this.finishMatch();
      } else if (
        !B.held &&
        this.settled(this.serverAthlete()) &&
        this.settled(this.receiverAthlete()) &&
        (!this.doubles || this.settled(this.receiverPartnerAthlete())) &&
        B.closeup === 2 &&
        !this.pending
      ) this.beginRoutine();
      else if (this.time - B.walkT > 10 && !this.pending) this.jumpToRoutine();
    } else if (B.phase === 'tap') this.updateTap(B);
  }

  // A new game starts at the change of ends (the score bug shows the
  // finished game until then): the teams swap venue ends if they change.
  nextGame(B) {
    if (!B.res?.gameWon || B.res.matchWon || B.nextGame) return;
    B.nextGame = true;
    this.match.startNextGame();
    const T = this.tstate;
    T.used = { near: 0, far: 0 };
    T.defaultDone = false;
    T.run = { side: null, n: 0 };
    if (this.endsChange) this.ends = { near: this.ends.far, far: this.ends.near };
    this.log?.startGame(this.ends);
    for (const athlete of this.activeAthletes()) gameBreak(athlete);
    this.hud.score(this);
    this.hud.call(`GAME ${this.match.gameNo}`, this.online ? `${this.names[this.match.server]} to serve` : this.match.server === 'near' ? 'Your serve' : `${this.names.far} to serve`, '#dcf54a');
  }

  beginWalk() {
    const B = this.between;
    // a finished game: the break and the change of ends; a timeout that is due
    if (!B.ceremony && B.breakNext && !B.nextGame) { this.startTimeout(this.tcfg?.betweenGames ? 'between' : 'change', null); return; }
    if (!B.ceremony && B.pending) { const p = B.pending; this.startTimeout(p.kind, p.side, p.player ?? null); return; }
    this.nextGame(B);
    B.phase = 'walk';
    B.walkT = this.time;
    B.targets = B.ceremony ? this.ceremonySpots() : this.walkInSpots();
    for (const [a, x, z] of B.targets) {
      // the player in the close-up holds the moment, then turns to walk away
      if (this.tv && !B.ceremony && B.closeup < 2 && a.side === B.winner) {
        B.held = a;
        a.pose = 'relax';
      } else this.walkTo(a, x, z);
    }
    // Career: body language on the way back (a sore leg held, panting, a tired stretch)
    if (this.career && !B.ceremony) for (const a of this.activeAthletes()) this.career.betweenPoints?.(a);
  }

  // ------------------------------------------------------------------ timeouts
  // Each team rests by its bench at the sideline while the clock runs; a person
  // may end it after the minimum (online only the side that called it).
  // kind: 'default' | 'player' | 'medical' | 'between' (the break after a game)
  // | 'change' (no break: just the walk to the post and the change of ends).
  startTimeout(kind, side = null, player = null) {
    const B = this.between, cfg = this.tcfg;
    const silent = kind === 'change';
    const secs = silent ? BREAK.CHANGE : cfg.secs[kind];
    this.timeout = {
      kind, side, player, game: this.match.gameNo, at: { near: this.match.score.near, far: this.match.score.far },
      secs, t0: this.time, end: this.time + secs, min: this.time + (silent ? 0 : cfg.minSecs), silent,
    };
    B.phase = 'timeout';
    B.pending = null;
    B.held = null;
    B.walkT = this.time;
    if (B.closeup < 2) { B.closeup = 2; this.hud.lowerThird(null); }
    if (kind === 'player') this.tstate.used[side]++;
    if (kind === 'medical') this.tstate.medical[side][player]++;
    this.hud.hideServeCall();
    this.queuedServe = null;
    this.giveBall();
    B.targets = this.benchSpots();
    for (const [a, x, z] of B.targets) {
      a.cancelSwing();
      Object.assign(a, { serveStance: false, readyStance: false, locked: false, input: null });
      this.walkTo(a, x, z);
    }
    if (silent) { this.cut(null); return; }
    // (the record knows three kinds: the break between games is a default timeout)
    this.log?.timeout({ game: this.timeout.game, side, kind: kind === 'between' ? 'default' : kind, at: this.timeout.at, player: kind === 'medical' ? player : null });
    if (kind === 'medical') this.career?.medical?.(this.athleteOf(side, player));
    const who = side ? this.who(side) : null;
    const said = kind === 'between' ? ['GAME', 'Change ends', 'Game. Players, change ends.']
      : kind === 'medical' ? ['MEDICAL TIME OUT', who, `Medical time out, ${who}.`]
        : kind === 'default' ? ['TIME OUT', `${this.match.score[this.match.server]}-${this.match.score[this.match.receiver]}`, 'Time out.']
          : ['TIME OUT', who, `Time out, ${who}.`];
    const cue = kind === 'between' ? ['break_game', null] : kind === 'medical' ? ['timeout_medical', side] : kind === 'default' ? ['timeout_default', null] : ['timeout_team', side];
    this.umpireSays(said[0], said[1], said[2], [cue]);
    this.audio.pointFact?.(breakFact(this.match, { kind, side, seconds: this.timeout.secs }));
    this.cut({ kind: 'bench', side: this.online ? this.localSide : 'near' });
    this.emitTimeout();
  }

  benchSpots() {
    return this.activeAthletes().map((a) => [a, sideSign(a.side) * BREAK.BENCH_X, a.sgn * BREAK.BENCH_Z[a.teamIndex]]);
  }

  updateTimeout(B) {
    // a timeout phase that lost its clock (seen once in a crew match, cause not found): play on instead of failing every frame
    if (!this.timeout) { this.cut(null); this.beginWalk(); return; }
    for (const [a, x, z] of B.targets) {
      if (!a.moveTarget || Math.hypot(a.pos.x - x, a.pos.z - z) > 0.05) continue;
      Object.assign(a, { moveTarget: null, gait: null, pose: 'relax' });
    }
    if (this.time >= this.timeout.end) this.endTimeout();
  }

  // The timeout is over (its time is up, or it was ended early): everyone has
  // rested the full length either way, then walks back (or changes ends).
  endTimeout() {
    const T = this.timeout, B = this.between;
    const left = Math.max(0, T.end - this.time);
    if (left > 0) for (const a of this.activeAthletes()) tickStamina(a, left, false);
    this.timeout = null;
    // Career: the rest itself (the break after a game is career-match's 'game' kind)
    const restKind = T.kind === 'between' || T.kind === 'change' ? 'game' : T.kind;
    if (this.career) for (const a of this.activeAthletes()) this.career.rest?.(a, T.secs, restKind);
    if (!T.silent) {
      this.umpireSays('TIME IN', T.kind === 'between' ? `Game ${this.match.gameNo + 1}` : 'Play on', 'Time in.', [['time_in', null]]);
      this.emitTimeout(T);
    }
    if (T.kind === 'between' || T.kind === 'change') {
      // the change of ends: the new game starts, the venue turns behind a wipe, then everyone walks out
      B.phase = 'change';
      B.changeT = this.time;
      this.nextGame(B);
      this.cut(null);
      return;
    }
    this.cut(null);
    this.beginWalk();
  }

  // A team asks for its timeout (between points only). Returns { ok, message }.
  callTimeout(side = this.online ? this.localSide : 'near', fromNetwork = false) {
    const check = this.timeoutCheck(side, 'player');
    if (!check.ok) return check;
    if (this.online && !fromNetwork) {
      this.sendOnlineInput?.({ type: 'timeout', side: this.localKey });
      return { ok: true, pending: true, message: 'Timeout called.' };
    }
    this.startTimeoutNow('player', side, null);
    return { ok: true, message: `Time out, ${this.teamName(side)}.` };
  }

  // Career: a player's medical timeout (one per player per match).
  callMedical(side = 'near', player = 0) {
    const check = this.timeoutCheck(side, 'medical', player);
    if (!check.ok) return check;
    this.startTimeoutNow('medical', side, player);
    return { ok: true, message: 'Medical time out.' };
  }

  timeoutCheck(side, kind, player = 0) {
    const cfg = this.tcfg, B = this.between;
    if (!this.match || this.state === 'over' || this.drill || !cfg) return { ok: false, reason: 'off', message: 'There are no timeouts in this match.' };
    if (side !== 'near' && side !== 'far') return { ok: false, reason: 'bad-side', message: 'Choose a team.' };
    if (kind === 'medical' && (this.online || cfg.medicalPerPlayer < 1)) return { ok: false, reason: 'off', message: 'Medical timeouts are only in Career.' };
    if (kind === 'medical' && !this.athletesFor(side)[player]) return { ok: false, reason: 'bad-player', message: 'There is no such player.' };
    if (kind === 'player' && this.tstate.used[side] >= cfg.perTeamPerGame) return { ok: false, reason: 'used', message: 'No timeouts left in this game.' };
    if (kind === 'medical' && this.tstate.medical[side][player] >= cfg.medicalPerPlayer) return { ok: false, reason: 'used', message: 'The medical timeout has been used.' };
    const between = this.state === 'preServe' || (this.state === 'dead' && B && !B.ceremony && ['react', 'walk', 'routine'].includes(B.phase));
    if (!between) return { ok: false, reason: 'not-now', message: 'A timeout can only be called between points.' };
    if (B && (B.pending || (B.breakNext && !B.nextGame))) return { ok: false, reason: 'pending', message: 'A break is about to start.' };
    return { ok: true };
  }

  startTimeoutNow(kind, side, player) {
    if (this.state === 'preServe') {
      // the score was called but the serve not struck: back to a dead ball
      this.state = 'dead';
      this.stateT = this.time;
      this.between = { phase: 'walk', first: false, closeup: 2, ceremony: false, gaveBall: true, pending: null, breakNext: false };
    }
    this.startTimeout(kind, side, player);
  }

  // End a timeout early: offline the person after the minimum; online the side that called it.
  resumeTimeout(side = this.online ? this.localSide : 'near', fromNetwork = false) {
    const T = this.timeout;
    if (!T || this.between?.phase !== 'timeout') return { ok: false, reason: 'none', message: 'There is no timeout to end.' };
    if (!T.silent) {
      if (this.time < T.min) return { ok: false, reason: 'too-soon', message: 'The timeout has only just started.' };
      if (this.online ? T.kind !== 'player' || T.side !== side : !this.teamHasPerson('near')) return { ok: false, reason: 'not-yours', message: 'Only the team that called it can end it early.' };
    }
    if (this.online && !fromNetwork) {
      this.sendOnlineInput?.({ type: 'resume', side: this.localKey });
      return { ok: true, pending: true, message: 'Resuming.' };
    }
    this.endTimeout();
    return { ok: true, message: 'Time in.' };
  }

  // What the timeout panel shows.
  timeoutView() {
    const T = this.timeout;
    if (!T || T.silent || this.between?.phase !== 'timeout') return null;
    const local = this.online ? this.localSide : 'near';
    const canResume = this.time >= T.min && (this.online ? T.kind === 'player' && T.side === local : !this.autoplay);
    return { kind: T.kind, side: T.side, player: T.player, game: T.game, at: { ...T.at }, secs: T.secs, left: Math.max(0, T.end - this.time), canResume };
  }

  // Player-called timeouts each team has left in this game.
  timeoutsLeft() {
    const cfg = this.tcfg;
    if (!cfg || !this.tstate) return null;
    return { near: Math.max(0, cfg.perTeamPerGame - this.tstate.used.near), far: Math.max(0, cfg.perTeamPerGame - this.tstate.used.far) };
  }

  emitTimeout(ended = null) {
    const T = ended || this.timeout;
    if (!T || T.silent) return;
    const info = { kind: T.kind, side: T.side, game: T.game, secs: T.secs, at: { ...T.at } };
    if (T.player !== null) info.player = T.player;
    if (ended) info.end = true;
    const sig = `${T.kind}|${T.side}|${T.game}|${T.t0}|${!!ended}`;
    if (sig === this.fx.timeoutSig) return;
    this.fx.timeoutSig = sig;
    this.onTimeout?.(info);
  }

  // ------------------------------------------------------------------ forfeit
  // A side retires: the match ends now, the other side wins, and the game in
  // progress stays in the record. reason: 'forfeit' | 'disconnect'.
  forfeit(side = this.online ? this.localSide : 'near', reason = 'forfeit') {
    if (!this.match || this.state === 'over') return { ok: false, reason: 'no-match', message: 'There is no match to retire from.' };
    if (side !== 'near' && side !== 'far') return { ok: false, reason: 'bad-side', message: 'Choose a team.' };
    const winner = otherSide(side);
    this.forfeited = side;
    this.endReason = reason === 'disconnect' ? 'disconnect' : 'forfeit';
    this.match.winner = winner;
    this.ref.live = false;
    this.timeout = null;
    this.pending = null;
    this.queuedServe = null;
    if (this.state === 'replay') {
      this.replayShot = null;
      this.hud.replay(false);
      this.world?.setCameraMode('broadcast');
    }
    for (const a of this.allAthletes()) {
      a.cancelSwing();
      Object.assign(a, { moveTarget: null, input: null, gait: null, locked: false, serveStance: false, readyStance: false, pose: 'relax' });
    }
    this.ballHidden = false;
    this.cut(null);
    const line = `${this.who(side)} ${this.verb(side, 'retire')} · ${this.isLocalSide(winner) ? 'You win' : `${this.teamName(winner)} ${this.verb(winner, 'win')}`}`;
    this.umpireSays(this.endReason === 'disconnect' ? 'DISCONNECTED' : 'RETIRED', line, `${this.who(side)} ${this.verb(side, 'retire')}. Game and match.`,
      [[this.endReason === 'disconnect' ? 'disconnect' : 'retire', side]]);
    this.finishMatch();
    return { ok: true, message: line };
  }

  // The games as played: finished ones, plus a game a forfeit cut short.
  gamesPlayed() {
    const m = this.match;
    const games = m.history.map((g) => ({ near: g.near, far: g.far }));
    if (this.forfeited && m.history.length < m.gameNo) games.push({ near: m.score.near, far: m.score.far });
    return games;
  }

  // The match result (architecture §3.3): winner, games, forfeit, the record and both sides' sheets.
  result() {
    const m = this.match;
    if (!m || !this.log) return null;
    const career = this.career?.record?.() || null;
    const record = this.log.finish({
      games: this.gamesPlayed(), winner: m.winner, forfeit: this.forfeited, endReason: this.endReason,
      effort: career?.effort || null, injuries: career?.injuries || null,
    });
    return { winner: m.winner, games: record.games, forfeit: this.forfeited, record, summary: { near: summarize(record, 'near'), far: summarize(record, 'far') } };
  }

  ceremonySpots() {
    return this.activeAthletes().map((athlete, index, list) => {
      const offset = index % 2 === 0 ? -0.24 : 0.24;
      return [athlete, offset, athlete.sgn * 0.42];
    });
  }

  walkTo(a, x, z) {
    const d = Math.hypot(x - a.pos.x, z - a.pos.z);
    a.gait = 'walk';
    a.pose = 'relax';
    a.moveTarget = { x, z, speed: clamp(1.4 + d * 0.08, 1.4, 1.9), accel: 2.8, faceTravel: d > 1.2 }; // a normal walk
  }

  updateWalkers(B) {
    for (const [a, x, z] of B.targets) {
      if (!a.moveTarget || Math.hypot(a.pos.x - x, a.pos.z - z) > 0.05) continue;
      a.moveTarget = null;
      a.gait = null;
      // the receiver gets ready; the server waits to start their routine
      if (!B.ceremony && a.side === this.match.receiver) a.pose = null;
    }
  }

  settled(a) {
    return !a.moveTarget && a.speed < 0.2 && Math.abs(wrapAngle(a.yaw - a.defaultYaw())) < 0.2;
  }

  // Cut straight to the server on the baseline (skips, after replays).
  jumpToRoutine() {
    const B = this.between;
    this.hud.lowerThird(null);
    if (B.ceremony) {
      B.targets = this.ceremonySpots();
      for (const [a, x, z] of B.targets) {
        a.cancelSwing();
        Object.assign(a, { gait: null, pose: 'relax', moveTarget: null });
        a.placeAt(x, z);
      }
      B.closeup = 2;
      this.cut({ kind: 'net' });
      this.beginTap();
      return;
    }
    // a timeout or the change of ends is never skipped this way
    if (B.phase === 'timeout' || B.phase === 'change') { this.cut(B.phase === 'timeout' && !this.timeout?.silent ? { kind: 'bench', side: this.online ? this.localSide : 'near' } : null); return; }
    if ((B.breakNext && !B.nextGame) || B.pending) { this.beginWalk(); return; }
    this.nextGame(B);
    this.placeForPoint();
  }

  // The server, back behind the baseline, bounces the ball a few times.
  beginRoutine() {
    const B = this.between, m = this.match, srv = this.serverAthlete();
    const human = this.isServingPlayerControlled();
    B.phase = 'routine';
    const quickOnlinePoint = this.online && !B.first;
    B.routine = {
      step: 'settle',
      t0: this.time,
      start: this.time,
      left: quickOnlinePoint ? 0 : human ? 2 : (this.rng() * 1.6) | 0,
    };
    if (!B.gaveBall) this.giveBall();
    srv.moveTarget = null;
    srv.gait = null;
    srv.pose = 'bounce';
    B.targets = this.spots();
    if (human) this.aims[keyOf(srv)] = { x: -m.serverX() * 1.4, z: -sideSign(m.server) * 4.9 };
  }

  updateRoutine(B) {
    const R = B.routine, m = this.match, now = this.time;
    const srv = this.serverAthlete(), rcv = this.receiverAthlete();
    if (this.isServingPlayerControlled() && (this.charges[keyOf(srv)].holding || this.queuedServe)) R.left = 0;
    if (R.step === 'settle') {
      if (now - R.t0 >= (R.t0 === R.start ? 0.25 : 0.22)) {
        if (R.left > 0) {
          R.left--;
          R.step = 'bounce';
          this.dropBall(srv);
        } else {
          R.step = 'ready';
          R.t0 = now;
        }
      }
    } else if (R.step === 'bounce') {
      if (!this.ballScript) { R.step = 'settle'; R.t0 = now; }
    } else if (
      (this.settled(rcv) && (!this.doubles || this.settled(this.receiverPartnerAthlete()))) ||
      now - R.t0 > 3
    ) {
      if (!this.settled(rcv)) {
        const [, x, z] = this.spots().find(([a]) => a === rcv);
        rcv.placeAt(x, z);
      }
      const receiverPartner = this.receiverPartnerAthlete();
      if (receiverPartner && !this.settled(receiverPartner)) {
        const [, x, z] = this.walkInSpots().find(([a]) => a === receiverPartner);
        receiverPartner.placeAt(x, z);
      }
      this.armPoint();
    }
  }

  // Bounce the ball off the court and catch it at the top of the bounce.
  dropBall(srv) {
    srv.ballInHand(_v);
    const g = 9.81, H = _v.y, top = H - 0.2;
    const vr = Math.sqrt(2 * g * Math.max(0.05, top - BALL.r));
    // impact speed that rebounds at vr with the court's restitution
    const vi = (0.72 - Math.sqrt(0.72 * 0.72 - 4 * 0.0085 * vr)) / (2 * 0.0085);
    const v0 = Math.sqrt(Math.max(0, vi * vi - 2 * g * (H - BALL.r)));
    const t1 = (vi - v0) / g;
    this.ballScript = { t0: this.time, x: _v.x, z: _v.z, H, v0, vi, vr, t1, tc: t1 + vr / g, srv, bounced: false };
    this.ballHeld = false;
    srv.dip = { t0: this.time, tc: t1 + vr / g };
  }

  updateBallScript() {
    const S = this.ballScript, b = this.ball, g = 9.81, t = this.time - S.t0;
    let y;
    if (t < S.t1) y = S.H - S.v0 * t - 0.5 * g * t * t;
    else {
      if (!S.bounced) { S.bounced = true; this.audio.bounce(S.vi, S.x, S.z); }
      const u = Math.min(t, S.tc) - S.t1;
      y = BALL.r + S.vr * u - 0.5 * g * u * u;
    }
    b.px = S.x; b.py = y; b.pz = S.z;
    if (t >= S.tc) {
      S.srv.ballInHand(_v);
      const k = Math.min(1, (t - S.tc) / 0.1);
      b.px = lerp(S.x, _v.x, k); b.py = lerp(y, _v.y, k); b.pz = lerp(S.z, _v.z, k);
      if (k >= 1) { this.ballScript = null; this.ballHeld = true; }
    }
  }

  // Match point: the players meet at the net and tap paddles.
  beginTap() {
    const B = this.between;
    B.phase = 'tap';
    B.tapT = this.time;
    for (const a of this.activeAthletes()) {
      Object.assign(a, { pose: 'tap', gait: null, moveTarget: null, tapReach: 0, tapTouch: 0 });
    }
  }

  updateTap(B) {
    const u = this.time - B.tapT;
    const reach = smoothstep(0, 0.6, u) * (1 - smoothstep(1.35, 1.85, u));
    const touch = smoothstep(0.55, 0.72, u) * (1 - smoothstep(0.95, 1.15, u));
    for (const a of this.activeAthletes()) { a.tapReach = reach; a.tapTouch = touch; }
    if (!B.tapped && u >= 0.72) {
      B.tapped = true;
      this.audio.paddleTap();
      this.audio.clap(1.2);
    }
    if (u >= 1.9 && this.near.pose === 'tap') for (const a of this.activeAthletes()) a.pose = 'relax';
    if (u >= 2.4) this.finishMatch();
  }

  finishMatch() {
    this.state = 'over';
    this.between = null;
    this.hud.lowerThird(null);
    this.hud.matchOver(this);
    this.onMatchOver?.(this);
  }

  // TV caption for the close-up: who won the point and a stat to go with it.
  lowerThirdFor(B) {
    const side = B.winner, s = this.stats[side];
    let stat;
    if (B.ceremony) stat = 'WINS THE MATCH';
    else if (B.res.gameWon) stat = `WINS GAME ${this.match.gameNo}`;
    else if (B.reason === 'ACE') stat = `ACES <b>${s.aces}</b>`;
    else if (B.shots >= PUMP_SHOTS) stat = `<b>${B.shots}</b>-SHOT RALLY`;
    else if (B.kind === 'winner') stat = `WINNERS <b>${s.winners}</b>`;
    else stat = `RALLIES WON <b>${s.rallies}</b>`;
    const name = this.online ? (side === this.localSide ? 'YOU' : 'OPPONENT')
      : side === 'near' ? (this.world?.names?.near || 'YOU') : this.names.far;
    return { side, name: name.toUpperCase(), stat };
  }

  // ------------------------------------------------------------------ replay
  canReplay() {
    const B = this.between;
    return !!this.recorder && this.state === 'dead' && !!B && !B.first && !this.pending &&
      (B.phase === 'react' || B.phase === 'walk') && this.recorder.frames() > 30;
  }

  startReplay(auto = false) {
    if (!this.canReplay()) return;
    this.hud.wipe();
    this.hud.lowerThird(null);
    this.later(WIPE, () => {
      if (this.state !== 'dead') return;
      this.state = 'replay';
      this.replayEnd = Math.min(this.recorder.endTime(), this.rallyEndT + (auto ? 0.4 : 1.0));
      this.replayT = Math.max(this.recorder.startTime(), this.rallyEndT - (auto ? 2.5 : 5.5));
      this.replayStartT = this.replayT;
      const angles = ['side', 'follow', 'reverse', 'court', 'low'];
      this.replayShot = { kind: 'replay', angle: angles[this.replayCount++ % angles.length], id: ++this.shotId };
      this.hud.replay(true);
      this.world.setCameraMode('replay');
    });
  }

  // Slow motion around the last shot and the end of the point.
  updateReplay(dt) {
    const f = Math.min(Math.abs(this.replayT - this.lastHitEndT), Math.abs(this.replayT - this.rallyEndT));
    this.replayT = Math.min(this.replayEnd, this.replayT + dt * lerp(0.3, 1, smoothstep(0.25, 0.9, f)));
    this.recorder.apply(this.replayT);
    if (this.replayT >= this.replayEnd) this.stopReplay();
  }

  stopReplay() {
    if (this.state !== 'replay' || this.pending) return;
    this.hud.wipe();
    this.later(WIPE, () => {
      this.state = 'dead';
      this.replayShot = null;
      this.hud.replay(false);
      this.world.setCameraMode('broadcast');
      this.jumpToRoutine();
    });
  }
}
