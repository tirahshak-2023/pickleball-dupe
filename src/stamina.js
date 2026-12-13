// Energy and strain. Every athlete (you, partners, the CPU, online players)
// tires the same way: running, braking and big swings drain energy; dead
// time between points gives some of it back. A tired player is slower and
// less clean, never "worse at deciding" — the decisions stay the player's.
// Gear and food don't make anyone better when fresh; they slow the decline
// and speed the recovery, like a banana at a changeover or a knee sleeve.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

export const STAMINA = {
  base: 0.001, // per second just being in a live rally
  run: 0.0045, // per second at full speed (scales with speed²)
  brake: 0.00009, // per m/s of velocity change (cuts, lunges, split steps)
  swing: 0.003, // per shot, plus pace²
  smash: 0.005,
  recover: 0.015, // per second of dead time
  wear: 0.3, // long-term: each unit of energy spent lowers how far you can recover by this much
  wearFloor: 0.5,
  recoverGame: 0.22, // between games
  speedAt: 0.55, // below this energy, feet slow down...
  speedMin: 0.84, // ...to this fraction of top speed at empty
  qualityAt: 0.5, // below this energy, contact gets less clean...
  qualityMin: 0.82, // ...down to this fraction at empty
  strainBrake: 0.0016, // strain per m/s of hard braking when tired
  strainRecover: 0.006, // per second of dead time
  tweakSpeed: 0.92, // a tweaked muscle: top speed for the rest of the game
};

// Fitness by level: better players are fitter (they're not handed points).
export const FITNESS = { easy: 0.85, medium: 0.95, hard: 1.05, pro: 1.15, human: 1 };

export const NEUTRAL = { drain: 1, recovery: 1, strain: 1, grip: 1 };

export function initStamina(a, fitness = 1, fx = NEUTRAL) {
  a.energy = 1;
  a.spent = 0;
  a.strain = 0;
  a.tweaked = false;
  a.fitness = fitness;
  a.staminaFx = { ...NEUTRAL, ...fx };
  a.boost = 0; // energy still to be released by food (a banana works over time)
  a.fatigueMul = 1;
  a.prevVx = 0;
  a.prevVz = 0;
}

// Once per simulation step, after the athlete has moved.
export function tickStamina(a, dt, live) {
  if (a.energy === undefined) initStamina(a);
  const fx = a.staminaFx;
  const dvx = a.vel.x - a.prevVx, dvz = a.vel.z - a.prevVz;
  const sp = Math.hypot(a.vel.x, a.vel.z);
  const prevSp = Math.hypot(a.prevVx, a.prevVz);
  const dv = Math.hypot(dvx, dvz);
  a.prevVx = a.vel.x;
  a.prevVz = a.vel.z;
  if (live) {
    const top = Math.max(1, a.maxSpeed);
    const work = STAMINA.base * dt + STAMINA.run * (sp / top) ** 2 * dt + STAMINA.brake * dv;
    const loss = (work * fx.drain) / a.fitness;
    a.energy = clamp(a.energy - loss, 0, 1);
    a.spent += loss;
    // hard stops when tired are what tweak a calf or a knee
    if (a.energy < 0.5 && sp < prevSp) {
      a.strain = clamp(a.strain + STAMINA.strainBrake * (prevSp - sp) * (0.5 - a.energy) * 4 * fx.strain, 0, 1);
      if (a.strain >= 1 && !a.tweaked) { a.tweaked = true; a.strain = 0.6; }
    }
  } else {
    a.energy = Math.min(Math.max(a.energy, ceiling(a)), a.energy + STAMINA.recover * dt * fx.recovery * a.fitness);
    a.strain = clamp(a.strain - STAMINA.strainRecover * dt, 0, 1);
  }
  if (a.boost > 0) {
    const give = Math.min(a.boost, 0.02 * dt);
    a.boost -= give;
    a.energy = clamp(a.energy + give, 0, 1);
  }
  a.fatigueMul = speedFactor(a);
}

export function swingCost(a, pace = 0.5, smash = false) {
  if (a.energy === undefined) initStamina(a);
  const cost = ((smash ? STAMINA.smash : STAMINA.swing) * (0.6 + pace * pace) * a.staminaFx.drain) / a.fitness;
  a.energy = clamp(a.energy - cost, 0, 1);
  a.spent += cost;
}

// How far rest alone can bring you back: a long match wears you down.
export function ceiling(a) {
  return clamp(1 - (a.spent || 0) * STAMINA.wear / a.fitness, STAMINA.wearFloor, 1);
}

// a.matchFx (Career only, set by career-match.js) carries the body's match
// modifiers and injuries; without it every factor is exactly as before.
export function speedFactor(a) {
  const e = a.energy ?? 1;
  const f = e >= STAMINA.speedAt ? 1 : lerp(STAMINA.speedMin, 1, e / STAMINA.speedAt);
  const s = f * (a.tweaked ? STAMINA.tweakSpeed : 1);
  return a.matchFx ? s * a.matchFx.speed : s;
}

// Multiplies contact quality. Grip (dry hands, a fresh overgrip) softens it.
export function qualityFactor(a) {
  const e = a.energy ?? 1;
  let q = 1;
  if (e < STAMINA.qualityAt) {
    const loss = (1 - lerp(STAMINA.qualityMin, 1, e / STAMINA.qualityAt)) * (a.staminaFx?.grip ?? 1);
    q = 1 - loss;
  }
  return a.matchFx ? q * matchQuality(a) : q;
}

// Career: contact quality from the body (form, an arm injury) and, per stroke,
// from coaching (matchFx.byKind, keyed like the match summary's byKind).
function matchQuality(a) {
  const fx = a.matchFx;
  const k = fx.byKind && a.swing ? fx.byKind[strokeKind(a.swing)] : undefined;
  return k === undefined ? fx.quality : fx.quality * k;
}

// Career: how much of their pace an athlete can put on the ball (1 = all of it).
export function powerFactor(a) {
  return a.matchFx ? a.matchFx.power : 1;
}

// The summary's stroke family for a swing: serve, return, drive, drop, dink,
// lob, smash, volley, reset or block.
export function strokeKind(sw) {
  if (!sw) return 'drive';
  if (sw.kind === 'serve') return 'serve';
  const spec = sw.spec;
  if (spec === 'smash' || sw.kind === 'oh') return 'smash';
  if (spec === 'return' || spec === 'lob' || spec === 'dink' || spec === 'drop') return spec;
  if (spec === 'reset') return sw.b === 0 ? 'block' : 'reset';
  return sw.b === 0 ? 'volley' : 'drive';
}

// Big efforts (a deep lunge, a dive) strain a tired body; enough strain is a tweak.
export function addStrain(a, amount) {
  if ((a.energy ?? 1) > 0.55) return;
  a.strain = clamp(a.strain + amount * (0.55 - a.energy) * 4 * (a.staminaFx?.strain ?? 1), 0, 1);
  if (a.strain >= 1 && !a.tweaked) { a.tweaked = true; a.strain = 0.6; }
}

// Between games: a proper breather, and a tweak settles down.
export function gameBreak(a) {
  if (a.energy === undefined) initStamina(a);
  a.spent *= 0.85;
  a.energy = Math.max(a.energy, Math.min(ceiling(a), a.energy + STAMINA.recoverGame * a.staminaFx.recovery));
  a.tweaked = false;
  a.strain *= 0.5;
}

// ------------------------------------------------------------ food and kit
// Consumables you carry into a match (offline only). Used between points.
export const FUEL = {
  banana: { id: 'banana', name: 'Banana', price: 40, blurb: 'Slow-release energy over the next few points.', use: (a) => { a.boost += 0.22; } },
  drink: { id: 'drink', name: 'Electrolyte Drink', price: 60, blurb: 'A quick lift and less cramping.', use: (a) => { a.energy = clamp(a.energy + 0.18, 0, 1); a.strain = clamp(a.strain - 0.25, 0, 1); } },
  shake: { id: 'shake', name: 'Recovery Shake', price: 90, blurb: 'Recover faster between points for the rest of the match.', use: (a) => { a.staminaFx.recovery *= 1.35; } },
  tape: { id: 'tape', name: 'Kinesiology Tape', price: 120, blurb: 'Strap a tweaked muscle and play on at full speed.', use: (a) => { a.tweaked = false; a.strain = 0; } },
};
export const FUEL_ORDER = ['banana', 'drink', 'shake', 'tape'];
export const FUEL_PER_MATCH = 3;

// Gear stats (points, capped at 10 each) → multipliers. 10 points is the
// most a stat can total; the strongest kit roughly halves how fast you fade.
export function staminaFx(stats = {}) {
  return {
    drain: 1 - (stats.endurance || 0) * 0.03, // up to 30% less drain
    recovery: 1 + (stats.recovery || 0) * 0.04, // up to 40% faster recovery
    strain: 1 - (stats.support || 0) * 0.05, // up to 50% less strain
    grip: 1 - (stats.grip || 0) * 0.04, // up to 40% less loss of control when tired
  };
}
