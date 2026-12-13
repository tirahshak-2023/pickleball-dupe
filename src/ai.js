import { COURT, PACE, clamp, lerp, rand, gauss, isInCourt, otherSide, sideSign, seededRandom } from './constants.js';
import { predictPath, Path } from './physics.js';
import { planContact, standPos, chooseStroke, rightX, SHOTS } from './shots.js';
import { erneSpot, erneReachable, aroundPost, isTweener } from './moves.js';
import { FITNESS } from './stamina.js';

export const DIFFICULTY = {
  easy: {
    name: 'Easy', speed: 3.9, accel: 16, react: [0.28, 0.38], aim: 0.46, angle: 1.25, pace: 0.058,
    read: 0.65, err: 0.04, drop: 0.5, power: 0.86, attack: 0.3, margin: 0.68, erne: 0.03, atp: 0.2, dive: 0.15,
  },
  medium: {
    name: 'Medium', speed: 4.47, accel: 18.3, react: [0.187, 0.273], aim: 0.333, angle: 0.84, pace: 0.036,
    read: 0.85, err: 0.0187, drop: 0.667, power: 0.933, attack: 0.48, margin: 0.533, erne: 0.1, atp: 0.4, dive: 0.35,
  },
  hard: {
    name: 'Hard', speed: 4.8, accel: 20, react: [0.15, 0.22], aim: 0.27, angle: 0.68, pace: 0.029,
    read: 0.91, err: 0.013, drop: 0.72, power: 0.96, attack: 0.56, margin: 0.48, erne: 0.22, atp: 0.6, dive: 0.55,
  },
  pro: {
    name: 'Pro', speed: 5.1, accel: 23, react: [0.12, 0.18], aim: 0.21, angle: 0.52, pace: 0.022,
    read: 0.96, err: 0.008, drop: 0.78, power: 0.99, attack: 0.66, margin: 0.42, erne: 0.4, atp: 0.8, dive: 0.7,
  },
};
for (const d of Object.values(DIFFICULTY)) { d.speed *= PACE; d.accel *= PACE; }

// How a rival's play style shifts their shot choices (career mode).
const STYLE_MODS = {
  allround: {},
  banger: { drop: -0.25, attack: 0.18, power: 0.03, lob: 0.02, lobBack: 0.06, erne: 0.15 },
  dinker: { drop: 0.16, attack: -0.12, lob: 0.03, lobBack: 0.08, aim: -0.03, atp: 0.1 },
  lobber: { drop: -0.12, lob: 0.16, lobBack: 0.3, hangBack: 0.7 },
  counter: { reactK: 0.85, attack: 0.06, angle: -0.06, dive: 0.15 },
};

// A named level ('easy' .. 'pro') or a numeric Level (2.00 .. 8.00).
export function rivalProfile(level, style = 'allround') {
  if (typeof level === 'number') return botProfileForLevel(level, style);
  return withStyle({ ...DIFFICULTY[level] }, style);
}

function withStyle(d, style) {
  const m = STYLE_MODS[style] || {};
  for (const k of ['drop', 'attack', 'power', 'aim', 'angle', 'erne', 'atp', 'dive']) if (m[k]) d[k] = clamp(d[k] + m[k], 0.01, 0.99);
  d.hangBack = m.hangBack || 0;
  d.lob = m.lob ?? 0.04;
  d.lobBack = m.lobBack ?? 0.12;
  if (m.reactK) d.react = d.react.map((x) => x * m.reactK);
  d.style = style;
  return d;
}

// ------------------------------------------------------------ Level -> skill
// Level 2.00 .. 8.00 maps continuously onto the tables: 2.0 is Easy, 3.5
// Medium, 5.0 Hard, 6.5 Pro. Past Pro the gains slow (about a third of the
// Hard-to-Pro step) and stop at LEVEL_CAP at 8.0: quick, accurate and fit,
// but within what a human body does (reactions stay above 0.1 s, top speed
// within 3% of Pro).
export const LEVEL_MIN = 2;
export const LEVEL_MAX = 8;
export const LEVEL_CAP = {
  speed: 5.25 * PACE, // top running speed, m/s
  accel: 24 * PACE, // m/s²
  react: [0.11, 0.165], // seconds from the opponent's contact to moving
  aim: 0.19, // landing scatter, m (sd)
  angle: 0.47, // launch-angle scatter, degrees (sd)
  pace: 0.02, // launch-speed scatter (fraction, sd)
  read: 0.975, // chance of leaving a ball that is going out
  err: 0.0065, // chance per shot of a plain miss (net or long)
  drop: 0.8, // preference for the soft game over driving
  power: 1, // share of each shot's top speed
  attack: 0.7, // willingness to speed up / put away
  margin: 0.4, // how far inside the lines it aims, m
  erne: 0.46, atp: 0.86, dive: 0.76, // highlight moves, chance when on
  fitness: 1.2, // stamina: energy used is divided by this
};
const LEVEL_STEPS = [
  [2.0, DIFFICULTY.easy, FITNESS.easy],
  [3.5, DIFFICULTY.medium, FITNESS.medium],
  [5.0, DIFFICULTY.hard, FITNESS.hard],
  [6.5, DIFFICULTY.pro, FITNESS.pro],
  [LEVEL_MAX, LEVEL_CAP, LEVEL_CAP.fitness],
];
const LEVEL_KEYS = ['speed', 'accel', 'aim', 'angle', 'pace', 'read', 'err', 'drop', 'power', 'attack', 'margin', 'erne', 'atp', 'dive'];

// The bot for a Level and play style, with optional hidden traits (see TRAITS).
// Returns a fresh plain profile (game.js shares it with game.diff: never mutate it).
export function botProfileForLevel(level, style = 'allround', traits = null) {
  const n = Number(level);
  const L = clamp(Number.isFinite(n) ? n : LEVEL_MIN, LEVEL_MIN, LEVEL_MAX);
  let i = 0;
  while (i < LEVEL_STEPS.length - 2 && L >= LEVEL_STEPS[i + 1][0]) i++;
  const [l0, A, fa] = LEVEL_STEPS[i], [l1, B, fb] = LEVEL_STEPS[i + 1];
  const t = (L - l0) / (l1 - l0);
  const mix = (a, b) => (t <= 0 ? a : t >= 1 ? b : a + (b - a) * t);
  const d = { name: `Level ${L.toFixed(2)}`, level: L };
  for (const k of LEVEL_KEYS) d[k] = mix(A[k], B[k]);
  d.react = [mix(A.react[0], B.react[0]), mix(A.react[1], B.react[1])];
  withStyle(d, style);
  const tr = normalizeTraits(traits);
  if (tr) d.traits = tr;
  // stamina trait: a bot that tires faster is a less fit one (game.js passes d.fitness to initStamina)
  d.fitness = tr ? mix(fa, fb) * tr.stamina : mix(fa, fb);
  return d;
}

// ------------------------------------------------------------ hidden traits
// Per-player weaknesses that really change play, so a scout reading the match
// data finds them: error multipliers by hand and height, against pace and
// late in close games, slower on lobs, quicker to tire. 1 = normal.
export const TRAIT_KEYS = ['bhErr', 'fhErr', 'lowErr', 'highErr', 'lobDefense', 'pace', 'stamina', 'nerves'];
const TRAITS = {
  min: 0.5, // no trait goes below this...
  max: 2.5, // ...or above this
  lowY: 0.5, // contact below this height (m) is a low ball (lowErr)
  highY: 1.4, // contact above this height (m) is a high ball (highErr)
  paceFrom: 9, // incoming speed (m/s) where the pace trait starts to bite...
  paceSpan: 5, // ...reaching full effect this much faster...
  paceK: 1.5, // ...where errors are 1 + this * (1 / pace - 1) times as likely (pace 0.5: 2.5x, like bhErr 2.5)
  lateFrom: 3, // "late on": either side within this many points of the game target
  closeBy: 2, // "close": the scores no more than this far apart
  gamePoint: 1.5, // nerves count this much more (as a power) at game point
  scatter: 0.5, // share of the error multiplier that also widens the shot's scatter
  mulMin: 0.3, // the combined error multiplier for one ball stays within these
  mulMax: 4,
  lobApex: 3.0, // a ball rising above this (m) toward a player is a lob
  lobReact: 0.35, // extra seconds before reacting to a lob, per +1 of lobDefense
  lobRun: 0.5, // running speed on a lob is divided by 1 + this per +1 of lobDefense
  lobRunMax: 1.04, // a good lob defender is at most this much quicker on a lob
};

export function normalizeTraits(traits) {
  if (!traits || typeof traits !== 'object') return null;
  const t = {};
  let any = false;
  for (const k of TRAIT_KEYS) {
    const v = Number(traits[k]);
    t[k] = Number.isFinite(v) ? clamp(v, TRAITS.min, TRAITS.max) : 1;
    if (t[k] !== 1) any = true;
  }
  return any ? t : null;
}

// Late in the game and close: where nerves show.
function closeLate(g, side) {
  const m = g.match;
  if (!m || !m.score) return 0;
  const me = m.score[side], them = m.score[otherSide(side)], target = m.target || 11;
  if (Math.max(me, them) < target - TRAITS.lateFrom || Math.abs(me - them) > TRAITS.closeBy) return 0;
  return Math.max(me, them) >= target - 1 ? 2 : 1;
}

// ------------------------------------------------------------ game plans
// An analyst's plan for a bot (architecture §3.3): biases on top of its own
// shot choice, never new logic. All draws for a plan come from the brain's
// own plan stream, so the shared random stream is untouched by the plan's choices.
export const PLAN_KEYS = ['low', 'corners', 'lobs', 'slices', 'body'];
const PLAN = {
  sideP: 0.7, // share of free shots steered to the targeted side (targetSide set)
  serveSideP: 0.75, // share of serves steered to the targeted side
  lowP: 0.75, // at low = 1: share of drives and lobs played soft instead (dink, drop, reset)
  cornerP: 0.75, // at corners = 1: share of shots sent to the other sideline from the last one
  cornerX: [2.0, 2.8], // how wide a corner ball is aimed (m from the middle, before margins)
  lobP: 0.45, // at lobs = 1: share of shots that become lobs when the lob is on
  sliceP: 0.8, // at slices = 1: share of shots hit with backspin
  bodyP: 0.6, // at body = 1: share of attacking shots aimed at the opponent's body
  sideOff: [0.5, 1.5], // how far to the targeted side of the opponent a free shot goes (m)
};
// Backspin versions of the topspin strokes (spin rad/s; value = net clearance, m).
const SLICE = {
  drive: { spin: -45, value: 0.3, vmaxMul: 0.85 },
  return: { spin: -40, value: 0.45, vmaxMul: 0.9 },
  soft: 1.8, // dinks, drops and resets already carry backspin: this much more of it
};

export function normalizePlan(plan) {
  if (!plan || typeof plan !== 'object') return null;
  const p = { targetSide: plan.targetSide === 'fh' || plan.targetSide === 'bh' ? plan.targetSide : null };
  let any = !!p.targetSide;
  for (const k of PLAN_KEYS) {
    const v = Number(plan[k]);
    p[k] = Number.isFinite(v) ? clamp(v, 0, 1) : 0;
    if (p[k] > 0) any = true;
  }
  return any ? p : null;
}

// ------------------------------------------------------------ playing carefully
// A hurt or tired bot (Career) takes fewer chances, reaches less and stops
// chasing balls it cannot get to. care: 0 = normal .. CARE.max.
const CARE = {
  max: 0.9, // the most careful a bot gets
  chance: 0.6, // speed-ups and passing shots: probability times (1 - this * care)
  erne: 0.85, // erne attempts: times (1 - this * care)
  atp: 0.7, // around-the-post attempts: times (1 - this * care)
  dive: 0.85, // dives: times (1 - this * care)
  drop: 0.35, // soft shots instead of drives: drop moves this share of the way to 1
  reach: 0.55, // lunge and torso reach: times (1 - this * care)
  chaseSlack: 0.5, // a lost ball is let go when it would arrive later than this (s)...
  chaseSlackMin: 0.12, // ...falling to this at the most careful
};

function carefulProfile(d, c) {
  return {
    ...d,
    chance: 1 - CARE.chance * c,
    erne: (d.erne ?? 0) * (1 - CARE.erne * c),
    atp: (d.atp ?? 0.4) * (1 - CARE.atp * c),
    dive: (d.dive ?? 0.3) * (1 - CARE.dive * c),
    drop: d.drop + (1 - d.drop) * CARE.drop * c,
  };
}

export class BotBrain {
  constructor(ath, game, diff, random = Math.random) {
    this.ath = ath;
    this.game = game;
    this.d = diff;
    this.random = random;
    this.path = new Path();
    this.reactAt = 0;
    this.decided = false;
    this.letGo = false;
    this.serveAt = 0;
    this.lastSpec = null;
    this.lastTargetX = 0;
    this.dodge = null;
  }

  // How the shot being hit is executed. Beyond the level's scatter it carries,
  // only when present: a trait's wider scatter for this shot, the Career
  // body's power (matchFx.power) and a plan's backspin recipe.
  get profile() {
    const d = this.d, shot = this.ath.swing?.shot, fx = this.ath.matchFx;
    if (!fx && !(shot && (shot.scatter !== undefined || shot.recipe))) return { aim: d.aim, angle: d.angle, pace: d.pace };
    const k = shot?.scatter ?? 1;
    const p = { aim: d.aim * k, angle: d.angle * k, pace: d.pace * k };
    if (fx) p.powerMul = fx.power;
    if (shot?.recipe) p.recipe = shot.recipe;
    return p;
  }

  // An analyst's game plan (architecture §3.3), or null to clear it. Its
  // choices draw from a stream of its own (seed), never the match's.
  setGamePlan(plan, seed) {
    const p = normalizePlan(plan);
    this.plan = p;
    if (!p) { this.planRandom = null; return null; }
    const s = Number.isFinite(seed) ? seed : ((this.game.seed ?? 1) ^ (this.ath.side === 'far' ? 0x6a09e667 : 0x3c6ef372) ^ Math.imul(this.ath.teamIndex + 1, 0x9e3779b9));
    this.planRandom = seededRandom(s >>> 0);
    return p;
  }

  // Career: how carefully a hurt or tired bot plays (0 normal .. CARE.max).
  // The level's own profile is kept in this.base; this.d is a careful copy.
  setCare(care) {
    const c = clamp(Number(care) || 0, 0, CARE.max);
    if (!this.base) this.base = this.d;
    if (c === this.care) return c;
    this.care = c;
    this.d = c > 0 ? carefulProfile(this.base, c) : this.base;
    this.ath.reachMul = 1 - CARE.reach * c;
    return c;
  }

  // The body the bot plans with. Career modifiers change what the legs can
  // do, so planning then uses the same top speed (fatigue and injuries
  // included) and acceleration the athlete really moves with; otherwise the
  // athlete itself, exactly as before.
  planner() {
    const a = this.ath, fx = a.matchFx;
    if (!fx) return a;
    return { side: a.side, sgn: a.sgn, hs: a.hs, pos: a.pos, depth: a.depth, maxSpeed: a.maxSpeed * (a.fatigueMul ?? 1), accel: a.accel * fx.accel };
  }

  resetPoint(now) {
    this.decided = false;
    this.letGo = false;
    this.dodge = null;
    this.lastSpec = null;
    this.lastTargetX = 0;
    this.serveAt = now + rand(0.5, 0.8, this.random);
    if (this.ath.chaseMul !== undefined) this.ath.chaseMul = undefined;
  }

  onOpponentHit(now) {
    this.reactAt = now + rand(this.d.react[0], this.d.react[1], this.random);
    if (this.d.traits && this.d.traits.lobDefense !== 1) this.readLob();
    this.decided = false;
    this.letGo = false;
    this.dodge = null;
    this.ath.splitStep(now);
  }

  // lobDefense trait: a lob going up over this player is read later and run down slower (or quicker).
  readLob() {
    const b = this.game.ball, ath = this.ath;
    const apex = b.py + Math.max(0, b.vy) ** 2 / 19.62;
    if (apex > TRAITS.lobApex && b.vz * ath.sgn > 0 && ath.depth < 4.6) {
      const k = this.d.traits.lobDefense - 1;
      this.reactAt += TRAITS.lobReact * k;
      ath.chaseMul = Math.min(TRAITS.lobRunMax, 1 / (1 + TRAITS.lobRun * k));
    } else if (ath.chaseMul !== undefined) ath.chaseMul = undefined;
  }

  update(dt, now) {
    const g = this.game, ath = this.ath, ref = g.ref;
    if (g.state === 'dead') return; // the game walks the players back between points
    if (g.stackingEnabled && ath === g.receiverPartnerAthlete() && ref.hits === 1 && ref.lastHitter === g.match.server) {
      ath.moveTarget = null;
      return;
    }
    if (g.state === 'preServe') {
      ath.moveTarget = null;
      if (g.serverAthlete() === ath && now >= this.serveAt) this.serve();
      return;
    }
    if (g.state !== 'rally' && g.state !== 'serving') {
      ath.moveTarget = null;
      return;
    }
    const incoming = ref.lastHitter && ref.lastHitter !== ath.side;
    if (incoming) {
      if (g.doubles && g.chaserFor(ath.side, now) !== ath) {
        this.decided = true;
        this.letGo = true;
        ath.moveTarget = this.homeTarget();
        return;
      }
      if (!this.decided && now >= this.reactAt) this.decide(now);
      if (!this.decided) ath.moveTarget = null;
      else if (this.letGo) ath.moveTarget = this.dodge;
    } else if (ref.lastHitter === ath.side) {
      if (ath.chaseMul !== undefined) ath.chaseMul = undefined; // the lob chase is over
      ath.moveTarget = this.homeTarget();
    }
  }

  // Commit to the ball: the CPU swings straight away.
  engage(plan, now) {
    this.ath.commitSwing(plan, this.chooseShot(plan), now);
  }

  decide(now) {
    this.decided = true;
    const g = this.game, ath = this.ath, sgn = ath.sgn;
    const path = predictPath(g.ball, this.path);
    const fb = path.firstBounce;
    if (!fb || fb.z * sgn <= 0) { this.letGo = true; return; } // it isn't coming over
    if (!isInCourt(fb.x, fb.z)) {
      const margin = Math.max(Math.abs(fb.x) - COURT.halfW, Math.abs(fb.z) - COURT.halfL);
      const p = clamp(this.d.read + margin * 0.8 - (margin < 0.12 ? 0.25 : 0), 0, 0.995);
      if (this.random() < p) {
        this.letGo = true;
        this.planDodge(path);
        g.onBotLetsGo?.(ath);
        return;
      }
    }
    const body = this.planner();
    const plan = planContact(body, path, now, { needBounce: g.ref.needBounce, reactUntil: now, bounced: g.ref.bounces, noKitchenUntil: (ath.lastVolleyT ?? -9) + 0.9 });
    if (!plan) { this.letGo = true; return; }
    // hurt or tired (Career): no desperate chase after a ball it would reach far too late
    if (this.care > 0 && !plan.feasible && -plan.slack > lerp(CARE.chaseSlack, CARE.chaseSlackMin, this.care / CARE.max)) {
      this.letGo = true;
      return;
    }
    // a ball by the sideline at the kitchen: go for the erne (by level and style)
    if (plan.b === 0 && !g.ref.needBounce && this.random() < (this.d.erne ?? 0)) {
      const e = erneReachable(body, plan, now);
      if (e) { plan.ideal = e; plan.erne = true; }
    }
    this.engage(plan, now);
    const sw = ath.swing;
    if (sw && sw.commitT === now) { sw.erne = !!plan.erne; sw.tweener = plan.b > 0 && isTweener(ath, plan.C, true); }
  }

  // Step out of the way of a ball that's sailing out.
  planDodge(path) {
    const ath = this.ath;
    for (let i = 0; i < path.n; i++) {
      if (path.b(i) > 0) break;
      const dx = path.x(i) - ath.pos.x, dz = path.z(i) - ath.pos.z;
      if (dx * dx + dz * dz < 0.36 && path.y(i) < 1.9) {
        const s = dx > 0 ? -1 : 1;
        this.dodge = { x: ath.pos.x + s * 1.0, z: ath.pos.z, urgency: 1 };
        return;
      }
    }
    this.dodge = null;
  }

  homeTarget() {
    const g = this.game, ath = this.ath, ref = g.ref, sgn = ath.sgn;
    if (
      g.stackingEnabled &&
      ath === g.receiverPartnerAthlete() &&
      ref.hits === 2 &&
      ref.lastHitter === ath.side
    ) {
      return { x: g.preferredX(ath), z: (COURT.nvz + 0.25) * sgn, urgency: 0.9 };
    }
    let depth;
    if (g.match.server === ath.side && ref.hits < 3) depth = COURT.halfL + 0.3;
    else if (this.lastSpec === 'drive' && ath.depth > 4.5) depth = 4.3;
    else depth = COURT.nvz + 0.25 + (this.d.hangBack || 0); // lobbers wait a step back
    const sideOffset = g.doubles
      ? g.stackingEnabled
        ? (g.stackSides[ath.side] === 'right' ? 1 : -1) * sideSign(ath.side) * (ath.teamIndex === 0 ? 0.85 : -0.85)
        : (g.match.rightPlayerIndex[ath.side] === ath.teamIndex ? 1 : -1) * sideSign(ath.side) * 0.85
      : 0;
    const x = clamp(this.lastTargetX * 0.3 + sideOffset, -2.0, 2.0);
    return { x, z: depth * sgn, urgency: 0.9 };
  }

  chooseShot(plan) {
    const g = this.game, ath = this.ath, d = this.d;
    const C = plan.C;
    const opp = g.opponentFor(ath);
    const osgn = -ath.sgn;
    const oppDepth = opp.pos.z * osgn;
    const oppAtNet = oppDepth < 3.4;
    const myDepth = plan.ideal.z * ath.sgn;
    const hits = g.ref.hits;
    // the opponent's backhand side in world x (a left-hander's is the other way)
    const bhX = -sideSign(opp.side) * (opp.hs ?? 1);
    const r = this.random();
    const m = d.margin;
    const T = (x, depth) => ({
      x: clamp(x, -COURT.halfW + m, COURT.halfW - m),
      z: osgn * clamp(depth, 0.5, COURT.halfL - m),
    });
    const away = () => (opp.pos.x > 0 ? -1 : 1) * rand(1.4, 2.5, this.random);
    // 0 for an easy player, 1 for a pro: better players punish balls that sit up a little
    const skill = clamp((d.attack - 0.3) / 0.36, 0, 1);
    // patience runs out: the longer the dink rally, the lower the ball anyone will speed up
    const itch = clamp(g.rallyShots / 14, 0, 1);
    const attackHeight = 0.95 - 0.27 * skill - 0.12 * itch;
    // a hurt or tired bot takes fewer chances (Career: carefulProfile sets d.chance)
    const chance = d.chance ?? 1;
    let spec, tgt, putAway = false;

    if (plan.erne) {
      // the erne: put it away down the line
      return { spec: 'drive', target: T(Math.sign(C.x) * rand(0.6, 1.8, this.random), rand(2.4, 4.6, this.random)), errMode: null };
    }
    if (aroundPost(C, ath, plan.b > 0) && this.random() < (d.atp ?? 0.4)) {
      // pulled out past the post: low around it, to the far sideline
      return { spec: 'drive', target: T(Math.sign(C.x) * rand(1.6, 2.6, this.random), rand(1.8, 4.2, this.random)), errMode: null };
    }
    if (hits === 1) {
      spec = r < 0.75 ? 'return' : 'drive';
      tgt = T(r < 0.55 ? bhX * rand(0.6, 2.0, this.random) : rand(-1, 1, this.random), rand(4.9, 6.0, this.random));
    } else if (hits === 2) {
      if (oppAtNet && this.random() < d.drop) {
        spec = 'drop';
        tgt = T(rand(-1.6, 1.6, this.random) + bhX * 0.4, rand(0.8, 1.7, this.random));
      } else {
        spec = 'drive';
        tgt = this.random() < 0.5 ? T(opp.pos.x * 0.5 + bhX * 0.6, rand(4.5, 6.0, this.random)) : T(away(), rand(4.6, 6.0, this.random));
      }
    } else if (C.y > 1.25 && myDepth < 5.2 && this.random() < d.attack + 0.3) {
      putAway = true;
      spec = C.y > 1.85 ? 'smash' : 'drive';
      tgt = this.random() < 0.5
        ? T(opp.pos.x + gauss(this.random) * 0.3, Math.max(oppDepth + 1.5, 3.5))
        : T(away() * 1.1, rand(3.5, 5.5, this.random));
    } else if (myDepth < 3.4) {
      if (oppAtNet) {
        if (C.y > attackHeight && this.random() < d.attack * (1 + 0.8 * itch) * chance) {
          spec = 'drive';
          tgt = T(opp.pos.x + bhX * 0.25 + gauss(this.random) * 0.25, oppDepth + rand(1.5, 3, this.random));
        } else if (r < (d.lob ?? 0.04)) {
          spec = 'lob';
          tgt = T(away(), rand(5.3, 6.1, this.random));
        } else if (!g.doubles && C.y > 0.5 && r < (0.3 + 0.15 * skill) * chance) {
          // singles: one player can't cover the whole kitchen, so go for the pass
          spec = 'drive';
          tgt = T(away() * 1.2, rand(4.2, 5.8, this.random));
        } else {
          spec = 'dink';
          tgt = T(this.random() < 0.6 ? -C.x * 0.8 + gauss(this.random) * 0.4 : bhX * rand(0.6, 2.0, this.random), rand(0.8, 1.8, this.random));
        }
      } else if (r < 0.55) {
        spec = 'drive';
        tgt = T(away(), rand(4.5, 6.0, this.random));
      } else {
        spec = 'dink';
        tgt = T(away() * 0.8, rand(1.0, 1.8, this.random));
      }
    } else if (oppAtNet) {
      if (r < d.drop) {
        spec = myDepth < 5 ? 'reset' : 'drop';
        tgt = T(rand(-1.6, 1.6, this.random), rand(0.7, 1.7, this.random));
      } else if (r < d.drop + (d.lobBack ?? 0.12)) {
        spec = 'lob';
        tgt = T(away(), rand(5.2, 6.1, this.random));
      } else {
        spec = 'drive';
        tgt = T(opp.pos.x + gauss(this.random) * 0.4, oppDepth + 1.5);
      }
    } else if (r < 0.5) {
      spec = 'drive';
      tgt = T(away(), rand(4.8, 6.1, this.random));
    } else {
      spec = 'drop';
      tgt = T(rand(-1.5, 1.5, this.random), rand(0.8, 1.7, this.random));
    }

    let errMode = null;
    // long rallies wear on concentration, less so for better players
    const pressure = 1 + (g.rallyShots / 9) * (1.5 - 0.6 * skill);
    // hidden traits: this ball's hand, height and pace, and the score, make a miss likelier (or rarer)
    const tm = d.traits ? this.traitErr(plan) : 1;
    const pErr = d.err * pressure;
    if (this.random() < (tm === 1 ? pErr : pErr * tm)) errMode = this.random() < 0.55 ? 'net' : 'long';
    let shot = { spec, target: tgt, errMode };
    if (this.plan) shot = this.planShot(shot, { C, opp, oppDepth, oppAtNet, myDepth, hits, T, bhX, putAway });
    if (tm !== 1) shot.scatter = 1 + (tm - 1) * TRAITS.scatter;
    this.lastSpec = shot.spec;
    this.lastTargetX = shot.target.x;
    return shot;
  }

  // Error multiplier from the hidden traits for the ball about to be played.
  traitErr(plan) {
    const t = this.d.traits, C = plan.C, g = this.game;
    let k = plan.stroke.hand < 0 ? t.bhErr : t.fhErr;
    if (C.y < TRAITS.lowY) k *= t.lowErr;
    else if (C.y > TRAITS.highY) k *= t.highErr;
    if (t.pace !== 1) {
      const b = g.ball, v = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
      k *= Math.max(0.3, 1 + TRAITS.paceK * (1 / t.pace - 1) * clamp((v - TRAITS.paceFrom) / TRAITS.paceSpan, 0, 1));
    }
    if (t.nerves !== 1) {
      const n = closeLate(g, this.ath.side);
      if (n) k *= n === 2 ? t.nerves ** TRAITS.gamePoint : t.nerves;
    }
    return clamp(k, TRAITS.mulMin, TRAITS.mulMax);
  }

  // The game plan's biases on the shot just chosen. Every draw here comes from
  // the plan stream; the match stream has already made all of its draws.
  planShot(shot, { C, opp, oppDepth, oppAtNet, myDepth, hits, T, bhX, putAway }) {
    const P = this.plan, pr = this.planRandom;
    let { spec, target } = shot;
    if (P.lobs > 0 && !putAway && hits >= 2 && oppAtNet && spec !== 'lob' && C.y < 1.6 && pr() < P.lobs * PLAN.lobP) {
      // keep lobbing: over the player at the net, to the deep corner away from them
      spec = 'lob';
      target = T(-Math.sign(opp.pos.x || 1) * rand(1.0, 2.4, pr), rand(5.3, 6.1, pr));
    } else if (P.low > 0 && !putAway && hits >= 2 && (spec === 'drive' || spec === 'lob') && pr() < P.low * PLAN.lowP) {
      // keep the ball low: a dink from the kitchen, a reset or a drop from further back
      spec = myDepth < 3.4 ? 'dink' : myDepth < 5 ? 'reset' : 'drop';
      target = T(target.x * 0.6, rand(0.8, 1.7, pr));
    }
    // across the court: at the body, to the targeted side, or to the other corner
    if (P.body > 0 && (spec === 'drive' || spec === 'smash') && oppAtNet && pr() < P.body * PLAN.bodyP) {
      target = T(opp.pos.x + rightX(opp.side, opp.hs ?? 1) * 0.15, oppDepth + rand(0.5, 1.1, pr));
    } else if (P.targetSide && pr() < PLAN.sideP) {
      const s = P.targetSide === 'bh' ? bhX : -bhX;
      target = T(opp.pos.x + s * rand(PLAN.sideOff[0], PLAN.sideOff[1], pr), Math.abs(target.z));
    } else if (P.corners > 0 && pr() < P.corners * PLAN.cornerP) {
      // run them: the sideline away from this player's last ball (or away from them)
      const s = -Math.sign(this.lastTargetX || opp.pos.x || 1);
      target = T(s * rand(PLAN.cornerX[0], PLAN.cornerX[1], pr), Math.abs(target.z));
    }
    const out = { spec, target, errMode: shot.errMode };
    // keep slicing: backspin instead of topspin, and more of it on the soft shots
    if (P.slices > 0 && spec !== 'lob' && spec !== 'smash' && pr() < P.slices * PLAN.sliceP) {
      const S = SLICE[spec];
      out.recipe = S ? { spec, spin: S.spin, value: S.value, vmaxMul: S.vmaxMul } : { spec, spin: SHOTS[spec].spin * SLICE.soft };
      out.style = 'chop'; // the stroke is drawn high to low, under the ball
      out.slice = true;
    }
    return out;
  }

  serve() {
    const g = this.game, ath = this.ath, d = this.d;
    const boxX = -g.match.serverX();
    // the receiver's backhand side in world x (a left-hander's is the other way)
    const recvBh = -sideSign(otherSide(ath.side)) * (g.receiverAthlete?.()?.hs ?? 1);
    const r = this.random();
    const spec = r < 0.62 ? 'serve' : r < 0.9 ? 'softServe' : 'lobServe';
    const m = d.margin;
    let x;
    const rr = this.random();
    if (rr < 0.45 && Math.sign(recvBh) === Math.sign(boxX)) x = boxX * rand(1.7, COURT.halfW - m, this.random);
    else if (rr < 0.75) x = boxX * rand(0.5, 1.1, this.random);
    else x = boxX * rand(1.0, COURT.halfW - m, this.random);
    const depth = spec === 'lobServe' ? rand(5.0, COURT.halfL - m, this.random) : rand(4.4, COURT.halfL - m - 0.15, this.random);
    const errMode = this.random() < d.err * 0.5 ? (this.random() < 0.5 ? 'net' : 'long') : null;
    // game plan: serve to the targeted side (wide when it faces the sideline, else down the middle)
    if (this.plan?.targetSide && this.planRandom() < PLAN.serveSideP) {
      const s = this.plan.targetSide === 'bh' ? recvBh : -recvBh;
      x = Math.sign(s) === Math.sign(boxX) ? boxX * rand(1.9, COURT.halfW - m, this.planRandom) : boxX * rand(0.3, 0.8, this.planRandom);
    }
    this.lastSpec = spec;
    this.lastTargetX = x;
    g.startServe(ath, { spec, target: { x, z: -ath.sgn * depth }, errMode });
  }
}

// Moves the human's player like a good club player would: holds the baseline
// on the return, moves up behind the kitchen, runs down each ball, lets balls
// that are clearly going out pass, and recovers. The human picks the shot.
const PILOT = { react: [0.1, 0.14], read: 0.9, err: 0, margin: 0.5 };

export class Pilot extends BotBrain {
  constructor(ath, game, random = Math.random) {
    super(ath, game, PILOT, random);
  }

  update(dt, now) {
    const g = this.game, ath = this.ath;
    if (g.state === 'preServe') { ath.moveTarget = null; return; }
    if (g.controls.movement === 'manual') { ath.moveTarget = null; return; } // you run your player
    if (g.doubles && g.ref.live && g.ref.lastHitter && g.ref.lastHitter !== ath.side && g.chaserFor(ath.side, now) !== ath) {
      ath.moveTarget = this.homeTarget();
      return;
    }
    super.update(dt, now);
    // timing is yours: keep running to where the ball will be at its best moment, but don't swing
    const incoming = g.ref.lastHitter && g.ref.lastHitter !== ath.side;
    if (!incoming || !g.ref.live) this.chase = false;
    else if (this.chase && this.decided && !this.letGo && now - this.chaseAt > 0.1) {
      this.chaseAt = now;
      this.chaseTo(now);
    }
  }

  chaseTo(now) {
    const ideal = this.game.idealContact(now, this.ath.teamIndex ? `${this.ath.side}1` : this.ath.side);
    if (!ideal) return;
    // a ball by the sideline at the kitchen that you can get outside of: set up the erne
    const e = !this.game.ref.needBounce && (this.erneFor === this.game.ref.lastHitT || erneReachable(this.planner(), ideal, now));
    if (e) { this.erneFor = this.game.ref.lastHitT; this.ath.moveTarget = { ...erneSpot(this.ath, ideal) || this.ath.moveTarget, urgency: 1 }; return; }
    this.ath.moveTarget = this.legalSpot(ideal);
  }

  // where to run for the ball: never into the kitchen for a volley
  legalSpot(plan) {
    const minD = COURT.nvz + 0.25, s = this.ath.sgn;
    const z = plan.b === 0 && plan.ideal.z * s < minD ? minD * s : plan.ideal.z;
    return { x: plan.ideal.x, z, urgency: 1 };
  }

  engage(plan, now) {
    if (this.game.controls.timing === 'manual') {
      const ideal = this.game.idealContact(now, this.ath.teamIndex ? `${this.ath.side}1` : this.ath.side) || plan;
      this.chase = true;
      this.chaseAt = now;
      this.chaseT = ideal.t;
      this.ath.moveTarget = this.legalSpot(ideal);
      return;
    }
    this.ath.commitSwing(plan, this.chooseShot(plan), now);
    const sw = this.ath.swing;
    if (sw && sw.commitT === now) sw.manual = true;
  }

  // Hybrid: you decide where to wait between shots; the pilot still runs the ball down.
  homeTarget() {
    const h = super.homeTarget();
    const b = this.game.homeBiases?.[this.ath.teamIndex ? `${this.ath.side}1` : this.ath.side] || this.game.homeBias;
    if (this.game.controls.movement !== 'hybrid' || !b) return h;
    if (b.depth !== null) h.z = b.depth * this.ath.sgn;
    if (b.x !== null) h.x = b.x;
    return h;
  }

  chooseShot() {
    return { type: 'user', spec: 'reset', target: this.game.clampAim(this.game.aims[this.ath.teamIndex ? `${this.ath.side}1` : this.ath.side], this.ath.side) };
  }

  noteShot(spec, targetX) {
    this.lastSpec = spec;
    this.lastTargetX = targetX;
  }
}
