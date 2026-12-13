// Career-only match systems (design §3.1 and §9.6, architecture §3.3): the
// body a Career player brings into the match (modifiers and injuries), the
// hidden effort load from sprints, depth reversals, hard stops, lunges and
// dives, new injuries from that load, hurt and tired bots playing more
// carefully, and body language between points. game.js creates one of these
// only when newMatch gets a career spec and calls its hooks; without it the
// match is exactly as before. Effort is tracked only where the movement is the
// player's own choice (manual movement) and for bots. Injury rolls use a
// seeded stream of their own (careerOpts.injuryRng), never game.rng, so the
// shared random stream is untouched.
import { clamp, lerp, seededRandom } from './constants.js';
import { STAMINA, ceiling, initStamina, powerFactor } from './stamina.js';
import { Pilot } from './ai.js';

export const INJURY_GRADES = ['niggle', 'minor', 'moderate', 'severe'];
export const INJURY_REGIONS = ['ankle', 'knee', 'calf', 'hamstring', 'back', 'shoulder', 'elbow', 'wrist', 'finger'];
export const EFFORT_KEYS = ['sprints', 'longSprints', 'reversals', 'lunges', 'dives', 'hardStops', 'metres', 'highSpeedMetres'];
const LEGS = { ankle: true, knee: true, calf: true, hamstring: true };
const STROKE_KINDS = ['serve', 'return', 'drive', 'drop', 'dink', 'lob', 'smash', 'volley', 'reset', 'block'];

// What a grade costs at full effect (fractions lost or added), how careful it
// makes a bot, and how often it shows as body language between points.
const GRADE = {
  niggle: { speed: 0.02, accel: 0.03, power: 0.02, quality: 0.02, drain: 0.04, care: 0.12, show: 0.15 },
  minor: { speed: 0.05, accel: 0.08, power: 0.05, quality: 0.04, drain: 0.08, care: 0.3, show: 0.4 },
  moderate: { speed: 0.1, accel: 0.15, power: 0.1, quality: 0.08, drain: 0.14, care: 0.55, show: 0.65 },
  severe: { speed: 0.18, accel: 0.25, power: 0.18, quality: 0.14, drain: 0.22, care: 0.8, show: 0.85 },
};
// How much of a grade's cost each region carries: legs slow and stiffen the
// movement, arms take power and control, the back a little of both.
const REGION = {
  ankle: { speed: 1.0, accel: 1.1, power: 0, quality: 0 },
  knee: { speed: 1.0, accel: 1.0, power: 0, quality: 0 },
  calf: { speed: 1.1, accel: 1.0, power: 0, quality: 0 },
  hamstring: { speed: 1.2, accel: 0.9, power: 0, quality: 0 },
  back: { speed: 0.5, accel: 0.5, power: 0.5, quality: 0.3 },
  shoulder: { speed: 0, accel: 0, power: 1.2, quality: 0.8 },
  elbow: { speed: 0, accel: 0, power: 1.0, quality: 1.0 },
  wrist: { speed: 0, accel: 0, power: 0.7, quality: 1.3 },
  finger: { speed: 0, accel: 0, power: 0.4, quality: 1.1 },
};
// Where each kind of effort hurts (relative weights).
const CAUSE = {
  sprint: { hamstring: 5, calf: 3, ankle: 1, knee: 1 },
  longSprint: { hamstring: 6, calf: 3, knee: 1 },
  reversal: { ankle: 4, knee: 3, calf: 2, hamstring: 1 },
  hardStop: { knee: 4, ankle: 3, calf: 1, back: 1 },
  lunge: { knee: 3, hamstring: 3, back: 2, ankle: 1 },
  dive: { shoulder: 3, wrist: 2, elbow: 2, knee: 2, back: 1, finger: 1 },
};

// How efforts are read from the movement (shares of the athlete's top speed
// right now, so a tired or hurt player's flat-out run still counts).
const EFFORT = {
  runFrom: 0.6, // a run: moving at this share of top speed or more
  sprint: 0.92, // flat out: this share or more (walking back to position at 0.9 is not)...
  sprintM: 2.0, // ...for this many metres in one run is a sprint
  longM: 4.5, // ...for this many is a long sprint (baseline to kitchen is 4.6 m)
  fast: 0.7, // high-speed metres are covered at this share or more
  rev: 0.45, // depth speed (toward or away from the net) of this share commits a direction...
  revWindow: 1.0, // ...and the opposite direction within this many seconds is a reversal
  stopTo: 0.2, // a hard stop: straight after a sprint, down to this share of top speed...
  stopWindow: 0.4, // ...within this many seconds of last running flat out
  lungeRef: 0.35, // a lunge this long (m) counts as one lunge's worth of load
};
// The hidden load the efforts build. It fades with time, faster when resting.
const LOAD = {
  sprint: 0.6, longSprint: 2.5, reversal: 0.5, hardStop: 0.8, lunge: 0.5, dive: 3.0, // load per effort
  fastMetre: 0.01, // load per metre run at high speed
  tiredAt: 0.6, // below this energy efforts count more...
  tiredSpan: 0.35, // ...reaching the full extra at this much lower
  tiredK: 0.8, // the full extra: an effort counts (1 + this) times
  tauLive: 300, // seconds for the load to fade to a third while playing
  tauDead: 120, // ...between points
  tauRest: 90, // ...in a timeout or a break between games
};
// The chance of an injury on each effort: base * (load / loadRef)^power, capped.
const RISK = {
  base: { sprint: 0.0003, longSprint: 0.0015, reversal: 0.0004, hardStop: 0.0008, lunge: 0.0004, dive: 0.004 },
  loadRef: 40, // load where the curve is 1
  power: 2, // how sharply risk climbs with load
  curveCap: 30, // the curve never goes above this
  pMax: 0.25, // no single effort is more likely than this to injure
  tiredK: 0.5, // tired efforts are (1 + this * tiredness) times as risky on top of their load
  prior: { niggle: 0.3, minor: 0.6, moderate: 1.0, severe: 1.5 }, // an injury already carried adds this much risk
  again: 2.5, // a region already hurt is this much more likely to be the one that goes
  sevLoad: 2, // load / loadRef at which injuries are as bad as they get...
  sevLoadK: 0.6, // ...shifting the grade odds by this much
  sevTiredK: 0.4, // tiredness shifts the grade odds by up to this much
  odds: [0.62, 0.27, 0.09, 0.02], // niggle, minor, moderate, severe on a fresh body at low load
};
// Bots get careful when hurt (GRADE.care) or tired (below).
const CARE_FX = {
  fatigueAt: 0.55, // below this energy a bot starts to save itself...
  fatigueSpan: 0.3, // ...fully by this much lower
  fatigueMax: 0.5, // the most care tiredness alone brings
};
// Body language between points.
const CUE = {
  delay: 0.35, // seconds after the call before it can start (after any fist pump or head shake)
  pantAt: 0.42, // below this energy a player may stand hands on knees, panting...
  pantSpan: 0.22, // ...nearly every point this much lower
  pant: [0.35, 0.9], // the chance at pantAt and at the bottom of the span
  stretchAt: 0.62, // below this energy (with a worn-down ceiling or a tight muscle) a tired stretch...
  stretch: 0.25, // ...this often
  strain: 0.35, // strain above this counts as a tight muscle
  ceiling: 0.85, // a ceiling below this counts as worn down
  revealed: 1.4, // an injury out in the open (after a medical timeout) shows this much more
};
// Timeouts and the break between games.
const REST = {
  spentPerMin: 0.06, // a timeout takes this share of the match's wear off the ceiling per minute
  niggleEase: 0.6, // between games a niggle eases to this share of its effect...
  niggleFloor: 0.4, // ...but never below this
};
const MEDICAL = {
  rallies: 8, // the treatment helps for this many rallies...
  relief: 0.5, // ...taking this share off every injury's effect
  strainCut: 0.5, // and this share off the strain
  loadKeep: 0.7, // the load left after treatment
};
const START = { spent: 1.2 }; // starting tired: wear per unit of energy missing (as game.js startEnergy)

// ------------------------------------------------------------ inputs
const num = (v, lo, hi, d = 1) => {
  const n = Number(v);
  return Number.isFinite(n) ? clamp(n, lo, hi) : d;
};

export function normalizeInjury(inj) {
  if (!inj || typeof inj !== 'object' || !INJURY_REGIONS.includes(inj.region)) return null;
  const grade = typeof inj.grade === 'number' ? INJURY_GRADES[clamp(Math.round(inj.grade), 1, 4) - 1] : inj.grade;
  if (!INJURY_GRADES.includes(grade)) return null;
  const out = { region: inj.region, grade };
  if (LEGS[inj.region]) out.limb = inj.limb === 'left' || inj.limb === 'right' ? inj.limb : inj.side === 'left' || inj.side === 'right' ? inj.side : null;
  return out;
}

// A §3.3 mod with every field present and in range (1 = no change).
export function normalizeMod(mod) {
  const m = mod && typeof mod === 'object' ? mod : {};
  let byKind = null;
  if (m.shotQuality && typeof m.shotQuality === 'object') {
    for (const k of STROKE_KINDS) {
      const v = Number(m.shotQuality[k]);
      if (Number.isFinite(v) && v !== 1) (byKind ||= {})[k] = clamp(v, 0.5, 1.5);
    }
  }
  return {
    speed: num(m.speed, 0.5, 1.2), accel: num(m.accel, 0.5, 1.25), power: num(m.power, 0.5, 1.2), quality: num(m.quality, 0.5, 1.2),
    drain: num(m.drain, 0.5, 2), recovery: num(m.recovery, 0.5, 2), strain: num(m.strain, 0.3, 3), grip: num(m.grip, 0.3, 2),
    startEnergy: num(m.startEnergy, 0.3, 1),
    shotQuality: byKind,
    injuries: (Array.isArray(m.injuries) ? m.injuries : []).map(normalizeInjury).filter(Boolean),
  };
}

export function emptyEffort() {
  return Object.fromEntries(EFFORT_KEYS.map((k) => [k, 0]));
}

// game.js: multiply the human's stroke speed by this (executePaced's power
// argument). 1 without Career modifiers.
export function humanPowerMul(a) {
  return powerFactor(a);
}

// game.js (optional): serves are not run through qualityFactor; this is the
// Career body's quality for a serve. 1 without Career modifiers.
export function serveQualityMul(a) {
  const fx = a.matchFx;
  if (!fx) return 1;
  const k = fx.byKind?.serve;
  return k === undefined ? fx.quality : fx.quality * k;
}

export function createCareerMatch(careerOpts, game) {
  return new CareerMatch(careerOpts || {}, game);
}

// ------------------------------------------------------------ the match side of Career
export class CareerMatch {
  constructor(opts, game) {
    this.kind = 'career-match';
    this.game = game;
    this.trackEffort = opts.trackEffort !== false;
    this.mods = opts.modifiers && typeof opts.modifiers === 'object' ? opts.modifiers : {};
    const seed = typeof opts.injuryRng === 'function' ? null : Number(opts.injuryRng);
    const base = Number.isFinite(seed) ? seed >>> 0 : ((game?.seed ?? 1) ^ 0x1badb002) >>> 0;
    this.rng = typeof opts.injuryRng === 'function' ? opts.injuryRng : seededRandom(base);
    // body language draws from its own stream, so how often it is asked for never moves an injury roll
    this.cueRng = seededRandom((base ^ 0x5bd1e995) >>> 0);
    this.players = {};
    this.injuries = [];
    this.revealed = [];
    this.rallies = 0;
  }

  // ---------------------------------------------------------- hooks (game.js)
  // Every simulation step, for every active athlete, after tickStamina.
  tick(a, dt, live) {
    const st = this.player(a);
    if (!(dt > 0)) return;
    st.t += dt;
    st.load *= Math.exp(-dt / (live ? LOAD.tauLive : LOAD.tauDead));
    if (!live || a.dive || !this.tracks(a)) {
      this.calm(st);
      return;
    }
    const top = Math.max(0.5, a.maxSpeed * (a.fatigueMul ?? 1));
    const sp = Math.hypot(a.vel.x, a.vel.z);
    const e = st.effort;
    e.metres += sp * dt;
    if (sp >= EFFORT.fast * top) {
      e.highSpeedMetres += sp * dt;
      this.addLoad(a, st, LOAD.fastMetre * sp * dt * (1 + LOAD.tiredK * this.tiredness(a)));
    }
    if (sp >= EFFORT.runFrom * top) {
      if (!st.run) { st.run = true; st.fastM = 0; st.sprinted = false; st.long = false; st.stopArm = false; }
      if (sp >= EFFORT.sprint * top) { st.fastM += sp * dt; st.fastT = st.t; }
      if (!st.sprinted && st.fastM >= EFFORT.sprintM) {
        st.sprinted = true;
        e.sprints++;
        this.event(a, st, 'sprint');
      }
      if (!st.long && st.fastM >= EFFORT.longM) {
        st.long = true;
        e.longSprints++;
        this.event(a, st, 'longSprint');
      }
    } else {
      if (st.run) { st.run = false; st.stopArm = st.sprinted; }
      if (st.stopArm) {
        if (st.t - st.fastT > EFFORT.stopWindow) st.stopArm = false;
        else if (sp <= EFFORT.stopTo * top) {
          // braking from a sprint to a standstill in a moment
          st.stopArm = false;
          e.hardStops++;
          this.event(a, st, 'hardStop');
        }
      }
    }
    const vd = a.vel.z * a.sgn; // + away from the net
    if (Math.abs(vd) >= EFFORT.rev * top) {
      const dir = vd > 0 ? 1 : -1;
      if (st.dir && dir !== st.dir && st.t - st.dirT <= EFFORT.revWindow) {
        e.reversals++;
        this.event(a, st, 'reversal');
      }
      st.dir = dir;
      st.dirT = st.t;
    }
  }

  // Between rallies (or while not tracked): no run, direction or stop carries over.
  calm(st) {
    st.run = false;
    st.stopArm = false;
    st.dir = 0;
  }

  // A lunge (amount: its length in metres, the swing's sw.lunge) or a dive.
  effort(a, kind, amount = 1) {
    const st = this.player(a);
    if (!this.tracks(a)) return;
    if (kind === 'lunge') {
      st.effort.lunges++;
      this.event(a, st, 'lunge', clamp((Number(amount) || 0) / EFFORT.lungeRef, 0.3, 2));
    } else if (kind === 'dive') {
      st.effort.dives++;
      this.event(a, st, 'dive', 1);
    }
  }

  // After every rally (game.onRallyEnd's info). Bots re-judge how carefully to play.
  rallyEnd() {
    this.rallies++;
    for (const a of this.athletes()) {
      const st = this.player(a);
      this.calm(st);
      if (st.relief > 0 && --st.relief === 0) this.apply(a, st);
      this.updateCare(a, st);
    }
  }

  // Between points only: maybe a body-language gesture for this athlete.
  // Returns the gesture's kind, or null.
  betweenPoints(a) {
    const g = this.game;
    if (g.ref?.live || (g.state && g.state !== 'dead') || g.between?.ceremony || g.between?.phase === 'toss' || g.between?.phase === 'tap') return null;
    // the next server holds the ball in the off hand: no gestures that move it
    if (g.match && g.serverAthlete?.() === a) return null;
    const st = this.player(a);
    const cue = this.cueFor(a, st);
    if (!cue || this.cueRng() >= cue.p) return null;
    const R = a.reaction;
    const now = g.time ?? 0;
    const t0 = Math.max(now + CUE.delay, R ? R.t0 + (R.dur || 0) + 0.15 : 0);
    a.react(cue.kind, t0, { part: cue.part, limb: cue.limb });
    st.cues++;
    return cue.kind;
  }

  // A timeout ('timeout' | 'player' | 'default') or the break between games
  // ('game'). The load fades for secs. A timeout also gives back energy as
  // that much dead time would, and takes some wear off the ceiling (between
  // games game.js's gameBreak already does that). Niggles ease between games.
  rest(a, secs, kind = 'timeout') {
    const st = this.player(a);
    const s = Math.max(0, Number(secs) || 0);
    st.load *= Math.exp(-s / LOAD.tauRest);
    if (kind === 'game') {
      for (const inj of st.injuries) if (inj.grade === 'niggle') inj.effect = Math.max(REST.niggleFloor, inj.effect * REST.niggleEase);
    } else if (kind !== 'medical') {
      if (a.energy === undefined) initStamina(a);
      a.spent *= Math.max(0, 1 - REST.spentPerMin * s / 60);
      const fx = a.staminaFx;
      a.energy = Math.min(Math.max(a.energy, ceiling(a)), a.energy + STAMINA.recover * s * fx.recovery * a.fitness);
      a.strain = clamp(a.strain - STAMINA.strainRecover * s, 0, 1);
    }
    this.apply(a, st);
    this.updateCare(a, st);
    return { ok: true, energy: a.energy };
  }

  // The medical timeout: treatment eases every injury for a few rallies, and
  // whatever was carried (a niggle included) is now out in the open.
  medical(a) {
    const st = this.player(a);
    if (st.medical) return { ok: false, reason: 'used', message: 'This player has already had their medical timeout.' };
    st.medical = true;
    st.relief = MEDICAL.rallies;
    a.strain = clamp((a.strain || 0) * (1 - MEDICAL.strainCut), 0, 1);
    st.load *= MEDICAL.loadKeep;
    const observed = [];
    for (const inj of st.injuries) {
      if (inj.revealed) continue;
      inj.revealed = true;
      observed.push({ region: inj.region, grade: inj.grade });
      this.revealed.push(this.entry(a, inj));
    }
    this.apply(a, st);
    this.updateCare(a, st);
    return { ok: true, relief: MEDICAL.rallies, observed };
  }

  // Out of the match: the effort log per player and the injuries picked up
  // here (revealed: what a medical timeout brought into the open).
  record() {
    const doubles = !!this.game?.doubles;
    const effort = { near: [], far: [] };
    for (const side of ['near', 'far']) {
      for (let i = 0; i < (doubles ? 2 : 1); i++) {
        const st = this.players[side + i];
        effort[side].push(st ? roundEffort(st.effort) : emptyEffort());
      }
    }
    const copy = (list) => list.map((x) => ({ ...x, at: { ...x.at } }));
    return { effort, injuries: copy(this.injuries), revealed: copy(this.revealed) };
  }

  // What the analyst cannot see but tests can: an athlete's load, care and injuries now.
  state(a) {
    const st = this.player(a);
    return { load: st.load, care: st.care, injuries: st.injuries.map((x) => ({ ...x })), effort: { ...st.effort } };
  }

  // ---------------------------------------------------------- internals
  athletes() {
    return this.game?.activeAthletes?.() || [];
  }

  player(a) {
    const key = a.side + (a.teamIndex || 0);
    return this.players[key] || (this.players[key] = this.setup(a, key));
  }

  setup(a, key) {
    const mod = normalizeMod(this.mods[a.side]?.[a.teamIndex || 0]);
    if (a.energy === undefined) initStamina(a);
    const fx = a.staminaFx;
    const st = {
      key, side: a.side, player: a.teamIndex || 0, mod, t: 0, load: 0, care: 0, relief: 0, medical: false, cues: 0,
      effort: emptyEffort(), run: false, fastM: 0, sprinted: false, long: false, stopArm: false, fastT: -9, dir: 0, dirT: -9,
      drain: fx.drain * mod.drain, injuryCare: 0,
      injuries: mod.injuries.map((inj) => ({ ...inj, effect: 1, source: 'carried', revealed: false })),
    };
    a.staminaFx = { ...fx, drain: st.drain, recovery: fx.recovery * mod.recovery, strain: fx.strain * mod.strain, grip: fx.grip * mod.grip };
    if (mod.startEnergy < 1) {
      a.energy = Math.min(a.energy, mod.startEnergy);
      a.spent = Math.max(a.spent || 0, (1 - mod.startEnergy) * START.spent);
    }
    this.players[key] = st;
    this.apply(a, st);
    this.updateCare(a, st);
    return st;
  }

  // Is this athlete's running theirs to choose? People only with manual
  // movement (and trackEffort on); bots always, for their own injuries.
  tracks(a) {
    const g = this.game;
    const human = g?.isAthletePlayerControlled ? g.isAthletePlayerControlled(a) : !!a.isHuman;
    return human ? this.trackEffort && !!a.manualMove : true;
  }

  isBot(a) {
    const g = this.game;
    const brain = g?.brainOf?.(a) ?? g?.brains?.get?.(a);
    const human = g?.isAthletePlayerControlled ? g.isAthletePlayerControlled(a) : !!a.isHuman;
    return brain && typeof brain.setCare === 'function' && !(brain instanceof Pilot) && !human ? brain : null;
  }

  tiredness(a) {
    return clamp((LOAD.tiredAt - (a.energy ?? 1)) / LOAD.tiredSpan, 0, 1);
  }

  addLoad(a, st, x) {
    st.load += x * (a.staminaFx?.strain ?? 1);
  }

  // One effort: it adds to the load, then the injury stream rolls against its risk.
  event(a, st, kind, amount = 1) {
    const tired = this.tiredness(a);
    this.addLoad(a, st, LOAD[kind] * amount * (1 + LOAD.tiredK * tired));
    if (this.rng() < this.risk(st, kind, amount, tired)) this.injure(a, st, kind, tired);
  }

  // The chance that this effort, at this load and tiredness, injures.
  risk(st, kind, amount, tired) {
    const curve = Math.min(RISK.curveCap, (st.load / RISK.loadRef) ** RISK.power);
    let prior = 1;
    for (const inj of st.injuries) prior += RISK.prior[inj.grade] * inj.effect;
    return Math.min(RISK.pMax, RISK.base[kind] * amount * curve * (1 + RISK.tiredK * tired) * prior);
  }

  injure(a, st, kind, tired) {
    const weights = CAUSE[kind];
    let total = 0;
    const w = {};
    for (const r of Object.keys(weights)) {
      w[r] = weights[r] * (st.injuries.some((x) => x.region === r) ? RISK.again : 1);
      total += w[r];
    }
    let u = this.rng() * total, region = Object.keys(w)[0];
    for (const r of Object.keys(w)) { if ((u -= w[r]) < 0) { region = r; break; } }
    const sev = clamp(st.load / (RISK.loadRef * RISK.sevLoad), 0, 1) * RISK.sevLoadK + tired * RISK.sevTiredK;
    const odds = RISK.odds.map((o, i) => o * (i === 0 ? 1 - sev * 0.6 : 1 + sev * i));
    let v = this.rng() * odds.reduce((x, y) => x + y, 0), gi = 0;
    for (; gi < odds.length - 1; gi++) if ((v -= odds[gi]) < 0) break;
    const limb = LEGS[region] ? (this.rng() < 0.5 ? 'left' : 'right') : null;
    let inj = st.injuries.find((x) => x.region === region);
    if (inj) {
      // playing on it: the same injury gets worse
      inj.grade = INJURY_GRADES[Math.min(3, Math.max(INJURY_GRADES.indexOf(inj.grade) + 1, gi))];
      inj.effect = 1;
      if (LEGS[region] && !inj.limb) inj.limb = limb;
    } else {
      inj = { region, grade: INJURY_GRADES[gi], effect: 1, source: 'match', revealed: false };
      if (limb) inj.limb = limb;
      st.injuries.push(inj);
    }
    this.injuries.push(this.entry(a, inj));
    this.apply(a, st);
    this.updateCare(a, st);
  }

  entry(a, inj) {
    const m = this.game?.match;
    const e = { side: a.side, player: a.teamIndex || 0, region: inj.region, grade: inj.grade, at: { game: m?.gameNo ?? 1, near: m?.score?.near ?? 0, far: m?.score?.far ?? 0, rally: this.rallies } };
    if (inj.limb) e.limb = inj.limb;
    return e;
  }

  // The match modifiers in effect for this athlete: its mod, then every
  // injury (eased by a medical timeout's relief while it lasts).
  apply(a, st) {
    const m = st.mod, relief = st.relief > 0 ? MEDICAL.relief : 0;
    let speed = m.speed, accel = m.accel, power = m.power, quality = m.quality, drain = 1, keep = 1;
    for (const inj of st.injuries) {
      const G = GRADE[inj.grade], R = REGION[inj.region], e = inj.effect * (1 - relief);
      speed *= 1 - G.speed * R.speed * e;
      accel *= 1 - G.accel * R.accel * e;
      power *= 1 - G.power * R.power * e;
      quality *= 1 - G.quality * R.quality * e;
      drain *= 1 + G.drain * e;
      keep *= 1 - G.care * e;
    }
    a.matchFx = { speed, accel, power, quality, byKind: m.shotQuality };
    a.staminaFx.drain = st.drain * drain;
    st.injuryCare = 1 - keep;
  }

  // Bots only (never the human's own player): hurt or tired, play carefully.
  updateCare(a, st) {
    const brain = this.isBot(a);
    if (!brain) return;
    const fat = CARE_FX.fatigueMax * clamp((CARE_FX.fatigueAt - (a.energy ?? 1)) / CARE_FX.fatigueSpan, 0, 1);
    st.care = Math.round((1 - (1 - st.injuryCare) * (1 - fat)) * 100) / 100;
    brain.setCare(st.care);
  }

  // Which gesture this athlete would make now, and how likely it is.
  cueFor(a, st) {
    let best = null;
    const offer = (c) => { if (c.p > 0 && (!best || c.p > best.p)) best = c; };
    for (const inj of st.injuries) {
      const p = clamp(GRADE[inj.grade].show * inj.effect * (inj.revealed ? CUE.revealed : 1) * (st.relief > 0 ? 0.5 : 1), 0, 0.95);
      if (inj.region === 'back' || LEGS[inj.region]) {
        // body space: +1 is the off-hand side (a left leg for a right-hander)
        const limb = inj.limb === 'right' ? -(a.hs || 1) : inj.limb === 'left' ? (a.hs || 1) : 1;
        offer({ kind: 'holdLeg', part: inj.region, limb, p });
      } else offer({ kind: 'holdArm', part: inj.region, limb: -1, p });
    }
    const e = a.energy ?? 1;
    if (e < CUE.pantAt) offer({ kind: 'pant', part: null, limb: 1, p: lerp(CUE.pant[0], CUE.pant[1], clamp((CUE.pantAt - e) / CUE.pantSpan, 0, 1)) });
    else if (e < CUE.stretchAt && (ceiling(a) < CUE.ceiling || (a.strain || 0) > CUE.strain || a.tweaked)) offer({ kind: 'stretchTired', part: null, limb: 1, p: CUE.stretch });
    return best;
  }
}

function roundEffort(e) {
  const out = {};
  for (const k of EFFORT_KEYS) out[k] = k === 'metres' || k === 'highSpeedMetres' ? Math.round(e[k] * 10) / 10 : e[k];
  return out;
}
