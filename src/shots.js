import { COURT, BALL, clamp, lerp, gauss, isInCourt, sideSign } from './constants.js';
import { solveShot, solvePaced } from './physics.js';

// Shot recipes. mode 'clear' = flattest path clearing the net by `value` m,
// mode 'apex' = arc peaking at `value` m. spin in rad/s (+ topspin, - slice).
export const SHOTS = {
  drive:     { mode: 'clear', value: 0.24, spin: 110, vmax: 21.0, label: 'Drive', elev: 0.14 },
  smash:     { mode: 'clear', value: 0.14, spin: 50, vmax: 25.5, label: 'Overhead', elev: -0.2 },
  dink:      { mode: 'clear', value: 0.17, spin: -25, vmax: 9, label: 'Dink', elev: 0.7, aimScale: 0.6, angleScale: 0.55 },
  drop:      { mode: 'apex', value: 1.9, spin: -20, vmax: 14, label: 'Drop', elev: 0.55, aimScale: 0.85, angleScale: 0.6 },
  reset:     { mode: 'clear', value: 0.17, spin: -30, vmax: 11, label: 'Reset', elev: 0.45, aimScale: 0.8, angleScale: 0.6 },
  lob:       { mode: 'apex', value: 5.0, spin: 55, vmax: 18, label: 'Lob', elev: 1.0, aimScale: 1.2, angleScale: 0.5 },
  return:    { mode: 'clear', value: 0.5, spin: 60, vmax: 16, label: 'Return', elev: 0.3, aimScale: 0.85 },
  serve:     { mode: 'clear', value: 0.32, spin: 75, vmax: 19, label: 'Power serve', elev: 0.28, aimScale: 0.6 },
  softServe: { mode: 'clear', value: 0.75, spin: -40, vmax: 13, label: 'Soft serve', elev: 0.4, aimScale: 0.55 },
  lobServe:  { mode: 'apex', value: 3.6, spin: 30, vmax: 14, label: 'Lob serve', elev: 0.8, aimScale: 0.6, angleScale: 0.5 },
};

export const rightX = (side, hs = 1) => sideSign(side) * hs;  // the player's forehand side in world x (hs -1: a lefty)
export const fwdZ = (side) => -sideSign(side);   // toward the net in world z

// Where the body should stand so the ball meets the paddle comfortably.
export function idealBodyPos(kind, hand, C, side, out, hs = 1) {
  const r = rightX(side, hs), f = fwdZ(side);
  let lat, back;
  if (kind === 'oh') { lat = 0.28; back = 0.12; }
  else if (kind === 'volley') { lat = hand > 0 ? 0.52 : -0.46; back = 0.42; }
  else if (kind === 'serve') { lat = 0.3; back = 0.45; }
  else { lat = hand > 0 ? 0.62 : -0.56; back = C.y < 0.5 ? 0.5 : 0.36; }
  out.x = C.x - r * lat;
  out.z = C.z - f * back;
  return out;
}

// Where the athlete actually stands. Volleys over the kitchen are played by
// reaching in with feet behind the line (legal) rather than stepping in.
export const MAX_REACH = 0.6;
export function standPos(kind, hand, C, side, volley, out, hs = 1) {
  idealBodyPos(kind, hand, C, side, out, hs);
  out.reach = 0;
  if (!volley) return out;
  const sgn = sideSign(side), minD = COURT.nvz + 0.25; // body far enough back that the toes stay behind the line
  const d = out.z * sgn;
  if (d < minD && minD - d <= MAX_REACH) {
    out.reach = minD - d;
    out.z = minD * sgn;
  }
  return out;
}

export function chooseStroke(C, bounced, pos, side, hs = 1) {
  if (C.y > 1.8) return { kind: 'oh', hand: 1 };
  const lat = (C.x - pos.x) * rightX(side, hs);
  return { kind: bounced ? 'ground' : 'volley', hand: lat > -0.2 ? 1 : -1 };
}

export function chooseBackhandGrip({ hand, kind, style, reach = 0, lateralReach = 0 }) {
  if (hand > 0 || kind === 'volley' || kind === 'oh') return 'single';
  if (reach > 0.25 || lateralReach > 1.15 || style === 'slice' || style === 'lob') return 'single';
  if (kind === 'dink') return style !== 'slice' && lateralReach < 0.85 ? 'double' : 'single';
  return kind === 'ground' ? 'double' : 'single';
}

export function travelTime(d, vmax, acc) {
  const dAcc = (vmax * vmax) / acc;
  return d < dAcc ? 2 * Math.sqrt(d / acc) : d / vmax + vmax / acc;
}

/**
 * Picks the moment the athlete will strike the ball along a predicted path.
 * Honours the two-bounce rule and avoids volleying from inside the kitchen.
 */
export function planContact(ath, path, now, opts = {}) {
  const sgn = sideSign(ath.side);
  // the ball may already have bounced on this side: path bounces count from now
  const already = opts.bounced || 0;
  const B = (i) => path.b(i) + already;
  const needBounce = !!opts.needBounce && already === 0;
  const reactLeft = Math.max(0, (opts.reactUntil ?? now) - now);
  const fb = already ? null : path.firstBounce;
  const fbMine = fb && fb.z * sgn > 0;
  const fbOut = fbMine && !isInCourt(fb.x, fb.z);
  const depthNow = ath.pos.z * sgn;
  const volleyFirst = !needBounce && !already && (depthNow < 4.3 || fbOut || opts.preferVolley);
  let apex1 = 0;
  for (let i = 0; i < path.n; i++) {
    if (B(i) === 1 && path.z(i) * sgn > 0) apex1 = Math.max(apex1, path.y(i));
    else if (B(i) > 1) break;
  }
  const groundMin = Math.max(0.28, Math.min(0.72, apex1 - 0.06));
  const cands = {};
  let bestMiss = Infinity, missPlan = null;
  const tmp = { x: 0, z: 0, reach: 0 };
  for (let i = 0; i < path.n; i++) {
    const z = path.z(i);
    if (z * sgn < 0.25) continue;
    const b = B(i);
    if (b >= 2) break;
    const y = path.y(i);
    if (y < 0.1 || y > 2.45) continue;
    if (b === 0 && needBounce) continue;
    const t = path.t(i);
    const C = { x: path.x(i), y, z };
    const stroke = chooseStroke(C, b > 0, ath.pos, ath.side, ath.hs ?? 1);
    standPos(stroke.kind, stroke.hand, C, ath.side, b === 0, tmp, ath.hs ?? 1);
    const bodyDepth = tmp.z * sgn;
    if (bodyDepth < 0.3) continue;
    // nobody backpedals 2+ metres for an overhead: past that you turn, run and let it bounce
    if (stroke.kind === 'oh' && bodyDepth - depthNow > 2.2) continue;
    // just volleyed: don't plan to be standing in the kitchen while momentum still counts
    if (opts.noKitchenUntil !== undefined && now + t < opts.noKitchenUntil && bodyDepth < COURT.nvz + 0.25) continue;
    const kitchen = b === 0 && bodyDepth < COURT.nvz + 0.05;
    const dist = Math.hypot(tmp.x - ath.pos.x, tmp.z - ath.pos.z);
    const need = travelTime(dist, ath.maxSpeed, ath.accel) + reactLeft;
    const slack = t - need;
    const plan = { t: now + t, dt: t, C, b, stroke, ideal: { x: tmp.x, z: tmp.z }, slack, kitchen };
    if (slack >= 0) {
      if (kitchen) { if (!cands.kitchen) cands.kitchen = plan; continue; }
      const comfy = b === 0 ? (y > 0.45 && y < 1.75) || stroke.kind === 'oh' : y >= groundMin && y < 1.5;
      const key = b === 0 ? 'volley' : 'ground';
      if (comfy && !cands[key]) cands[key] = plan;
      if (!cands[key + 'Any']) cands[key + 'Any'] = plan;
    } else {
      // when nothing is reachable, prefer a legal stretch over volleying from the kitchen
      const miss = -slack + (kitchen ? 0.35 : 0);
      if (miss < bestMiss) {
        bestMiss = miss;
        missPlan = plan;
      }
    }
  }
  const order = volleyFirst
    ? ['volley', 'ground', 'volleyAny', 'groundAny', 'kitchen']
    : ['ground', 'volley', 'groundAny', 'volleyAny', 'kitchen'];
  for (const k of order) if (cands[k]) return { ...cands[k], feasible: true };
  if (missPlan) return { ...missPlan, feasible: false };
  return null;
}

// 0..1 execution quality from timing, footwork and how hard the incoming ball is.
export function shotQuality({ lead, posErr, inSpeed, contactY, spec }) {
  const qt = clamp((lead - 0.06) / 0.34, 0.3, 1);
  const qp = clamp(1 - Math.max(0, posErr - 0.15) / 0.85, 0.35, 1);
  const qs = clamp(1 - Math.max(0, inSpeed - 11) / 30, 0.55, 1);
  let q = qt * qp * qs;
  if ((spec === 'drive' || spec === 'smash') && contactY < 0.45) q *= 0.85;
  return clamp(q, 0.1, 1);
}

// Manual timing: how far the contact was from the ideal moment.
export function timingLabel(err, w = 1) {
  const e = Math.abs(err);
  if (e < 0.035 * w) return { text: 'PERFECT', color: '#7dffa0' };
  if (e < 0.08 * w) return { text: 'GOOD', color: '#c8f56a' };
  return err < 0 ? { text: 'EARLY', color: '#ffd166' } : { text: 'LATE', color: '#ff8a65' };
}

export function qualityLabel(q) {
  if (q > 0.88) return { text: 'PERFECT', color: '#7dffa0' };
  if (q > 0.7) return { text: 'GREAT', color: '#c8f56a' };
  if (q > 0.5) return { text: 'GOOD', color: '#ffd166' };
  return { text: 'RUSHED', color: '#ff8a65' };
}

const DEG = Math.PI / 180;

// Turns intent into an actual launch, with human-like scatter.
// prof may also carry (Career / game plans only): powerMul, a further scale on
// the top speed, and recipe { spec, spin, value, vmaxMul } to reshape this
// shot (a slice: backspin instead of topspin).
export function executeShot(C, target, specName, q, prof, power = 1, random = Math.random) {
  const base = SHOTS[specName];
  const spec = { ...base, vmax: base.vmax * power };
  if (prof.powerMul !== undefined) spec.vmax *= prof.powerMul;
  const r = prof.recipe;
  if (r && r.spec === specName) {
    if (r.spin !== undefined) spec.spin = r.spin;
    if (r.value !== undefined) spec.value = r.value;
    if (r.vmaxMul !== undefined) spec.vmax *= r.vmaxMul;
  }
  const k = 1 + 1.6 * (1 - q);
  const aim = prof.aim * k * (base.aimScale || 1);
  const tgt = { x: target.x + gauss(random) * aim, z: target.z + gauss(random) * aim * 1.15 };
  const sol = solveShot(C, tgt, spec) || solveShot(C, { x: 0, z: -Math.sign(C.z || 1) * 4 }, spec);
  const v = sol.v;
  const ang = prof.angle * k * (base.angleScale || 1) * DEG;
  const sp = Math.hypot(v.x, v.y, v.z) * (1 + gauss(random) * prof.pace * k);
  const th = Math.atan2(v.y, Math.hypot(v.x, v.z)) + gauss(random) * ang;
  const ph = Math.atan2(v.x, v.z) + gauss(random) * ang * 0.5;
  const sk = 1 + gauss(random) * 0.15;
  return {
    v: { x: Math.sin(ph) * Math.cos(th) * sp, y: Math.sin(th) * sp, z: Math.cos(ph) * Math.cos(th) * sp },
    w: { x: sol.w.x * sk, y: sol.w.y + gauss(random) * 8, z: sol.w.z * sk },
    sol,
    target: tgt,
  };
}

// ---------------------------------------------------------------------------
// Human shots: the player picks a landing spot and a pace (0 = softest safe
// arc, 1 = flattest and fastest); the physics picks the trajectory.

export function pacedSpec(kind, pace, style = 'drive') {
  if (kind === 'serve') return style === 'chop' ? { spin: 15, vmax: 18, minClear: 0.22, sideSpin: true } : { spin: lerp(-10, 55, pace), vmax: 19, minClear: 0.2 };
  if (kind === 'smash') return { spin: 45, vmax: 25.5, minClear: 0.08 };
  const spin = (lo, hi) => (style === 'flat' ? 0 : style === 'slice' ? lerp(-45, -22, pace) : style === 'chop' ? lerp(-80, -50, pace) : lerp(lo, hi, pace));
  if (kind === 'volley') return { spin: spin(10, 50), vmax: 19, minClear: 0.1 };
  return { spin: spin(40, 115), vmax: 22, minClear: 0.12 };
}

export const NET_TOP = 0.88;
export function humanQuality({ prep, posErr, inSpeed, contactY, pace, moving = 0, backhand = false, attack = false }) {
  const qt = clamp((prep - 0.06) / 0.34, 0.35, 1);
  const qp = clamp(1 - Math.max(0, posErr - 0.15) / 0.85, 0.35, 1);
  const qs = clamp(1 - Math.max(0, inSpeed - 11) / 30, 0.55, 1);
  let q = qt * qp * qs;
  // Pace off a low ball is a gamble: it has to rise over the net, so it finds
  // the tape or sails long. Off a ball above the net you can hit down: safe.
  const aggression = clamp((pace - 0.6) / 0.35, 0, 1) * (attack ? 1 : 0.6);
  const below = clamp((NET_TOP + 0.07 - contactY) / 0.55, 0, 1);
  q *= 1 - 0.5 * aggression * below;
  q *= 1 - 0.12 * aggression * clamp((moving - 1.5) / 3, 0, 1); // hitting on the run
  if (backhand) q *= 1 - 0.08 * aggression; // the backhand speed-up is the harder shot
  return clamp(q, 0.1, 1);
}

// power (Career, from humanPowerMul in career-match.js): the share of the
// stroke's top speed the body can produce; 1 = full, as before.
export function executePaced(C, target, pace, q, prof, kind, style = 'drive', safe = true, random = Math.random, power = 1) {
  const spec = pacedSpec(kind, pace, style);
  if (prof.spin) spec.spin *= prof.spin; // gear: more bite, solved for so the aim still holds
  if (power !== 1) spec.vmax *= power;
  // without the safety margin, a hard shot can skim the net or sail long
  if (!safe) spec.minClear = 0.02;
  const risk = safe ? 1 : 1.4;
  const k = (1 + 1.6 * (1 - q)) * risk;
  const aim = prof.aim * k * lerp(0.6, 1.15, pace);
  const tgt = { x: target.x + gauss(random) * aim, z: target.z + gauss(random) * aim * 1.15 };
  // spin serve: sidespin bends it toward the side of the box you aimed at
  if (spec.sideSpin) spec.side = (target.x - C.x >= 0 ? 1 : -1) * 30;
  const lob = power === 1 ? SHOTS.lob : { ...SHOTS.lob, vmax: SHOTS.lob.vmax * power };
  const sol = (style === 'lob' && kind !== 'serve'
    ? solveShot(C, tgt, { ...lob, value: lerp(3.4, 5.6, pace), minClear: safe ? 0.22 : 0.05 })
    : solvePaced(C, tgt, pace, spec)) || solveShot(C, tgt, SHOTS.reset);
  const ang = prof.angle * k * lerp(0.5, 1.1, pace) * DEG;
  const sp = sol.speed * (1 + gauss(random) * prof.pace * k * lerp(0.7, 1.1, pace));
  const th = sol.theta + gauss(random) * ang;
  const ph = Math.atan2(sol.v.x, sol.v.z) + gauss(random) * ang * 0.5;
  const sk = 1 + gauss(random) * 0.15;
  return {
    v: { x: Math.sin(ph) * Math.cos(th) * sp, y: Math.sin(th) * sp, z: Math.cos(ph) * Math.cos(th) * sp },
    // a tilted spin axis: part of the sidespin grips on the bounce and kicks the ball sideways
    w: spec.side ? kickSpin(sol, sk, spec.side) : { x: sol.w.x * sk, y: sol.w.y + gauss(random) * 8, z: sol.w.z * sk },
    sol,
    target: tgt,
  };
}

function kickSpin(sol, sk, side) {
  const h = Math.hypot(sol.v.x, sol.v.z) || 1;
  const ux = sol.v.x / h, uz = sol.v.z / h;
  const k = side * 0.9; // spin about the direction of travel
  return { x: sol.w.x * sk + ux * k, y: sol.w.y, z: sol.w.z * sk + uz * k };
}

// The shot's real name, from the family you chose and the situation.
export function shotName({ family, attack, kind, sol, target, myDepth, volley, C, inSpeed, backhand, hits, reflex }) {
  const depth = Math.abs(target.z);
  const kitchen = myDepth < 3.4, transition = !kitchen && myDepth < 5.2;
  const short = depth < COURT.nvz + 0.25;
  if (reflex) return inSpeed > 12 ? 'Block' : 'Reset';
  if (kind === 'smash') return attack ? 'Put-away' : 'Overhead';
  if (family === 'lob') return attack ? 'Offensive Lob' : 'Lob';
  if (family === 'chop') return hits === 1 ? 'Chip Return' : short && kitchen ? 'Chop Dink' : short ? 'Slice Drop' : 'Chop';
  if (family === 'soft') {
    if (volley) return inSpeed > 12 ? 'Block' : short ? 'Drop Volley' : 'Reset';
    if (kitchen) return 'Dink';
    if (transition) return short ? 'Reset' : 'Soft Reset';
    return hits === 2 && short ? 'Third-Shot Drop' : short ? 'Drop' : 'Soft Drive';
  }
  // drive family
  if (hits === 1) return 'Deep Return';
  if (volley) {
    if (inSpeed > 13) return 'Counter';
    if (attack && C.y > NET_TOP + 0.1) return 'Put-away';
    if (C.y < NET_TOP - 0.15) return 'Roll Volley';
    return 'Punch Volley';
  }
  if (kitchen) {
    if (attack) return backhand ? 'Flick' : 'Speed-up';
    return short ? 'Topspin Dink' : 'Roll';
  }
  if (hits === 2) return 'Third-Shot Drive';
  return sol.speed > 12 ? 'Drive' : 'Topspin Reset';
}

// What the shot looked like, for the HUD.
export function pacedLabel({ kind, sol, target, myDepth, volley }) {
  const depth = Math.abs(target.z);
  if (kind === 'serve') return sol.apex > 3.0 ? 'Lob serve' : sol.speed > 17 ? 'Power serve' : 'Serve';
  if (kind === 'smash') return 'Overhead';
  if (sol.apex > 3.2 && depth > 3.5) return 'Lob';
  if (depth < COURT.nvz + 0.2 && sol.speed < 11) return myDepth < 3.4 ? 'Dink' : 'Drop';
  if (volley) return sol.speed > 11 ? 'Volley' : 'Block';
  return sol.speed > 12 ? 'Drive' : 'Reset';
}

const LABEL_SPEC = {
  Dink: 'dink', Drop: 'drop', Lob: 'lob', Overhead: 'smash', Drive: 'drive', Volley: 'drive',
  Block: 'reset', Reset: 'reset', Serve: 'serve', 'Power serve': 'serve', 'Lob serve': 'lobServe',
  'Put-away': 'smash', 'Offensive Lob': 'lob', 'Chip Return': 'reset', 'Chop Dink': 'dink', 'Slice Drop': 'drop',
  Chop: 'reset', 'Drop Volley': 'dink', 'Soft Reset': 'reset', 'Third-Shot Drop': 'drop', 'Soft Drive': 'reset',
  'Deep Return': 'drive', Counter: 'drive', 'Roll Volley': 'drive', 'Punch Volley': 'drive', Flick: 'drive',
  'Speed-up': 'drive', 'Topspin Dink': 'dink', Roll: 'dink', 'Third-Shot Drive': 'drive', 'Topspin Reset': 'reset',
  'Drive Serve': 'serve', 'Soft Serve': 'softServe', 'Lob Serve': 'lobServe', 'Spin Serve': 'serve',
};
export const labelSpec = (label) => LABEL_SPEC[label] || 'drive';

// Rough name of the shot being charged (before the real trajectory is known).
export function previewLabel({ serve, pace, target, contactY, myDepth, volley }) {
  const depth = Math.abs(target.z);
  if (serve) return pace < 0.2 ? 'Lob serve' : pace > 0.7 ? 'Power serve' : 'Serve';
  if (contactY > 1.6 && pace > 0.45) return 'Overhead';
  if (depth < COURT.nvz + 0.2) return myDepth < 3.4 ? 'Dink' : 'Drop';
  if (pace < 0.25 && depth > 3.5) return 'Lob';
  if (pace > 0.55) return volley ? 'Volley' : 'Drive';
  return volley ? 'Block' : 'Reset';
}

// Paddle-face direction used for animation before the real launch is known.
export function estimateLaunchDir(C, target, specName, out) {
  const dx = target.x - C.x, dz = target.z - C.z;
  const d = Math.hypot(dx, dz) || 1;
  const el = (SHOTS[specName] || SHOTS.drive).elev;
  out.x = (dx / d) * Math.cos(el);
  out.y = Math.sin(el);
  out.z = (dz / d) * Math.cos(el);
  return out;
}

export const BALL_R = BALL.r;
