import { BALL, PHYS, COURT, PACE, netHeight, clamp } from './constants.js';

const AREA = Math.PI * BALL.r * BALL.r;
const K_DRAG = (0.5 * PHYS.rho * PHYS.cd * AREA) / BALL.m;
const K_LIFT = (0.5 * PHYS.rho * AREA) / BALL.m;
const SHELL = 2 / 3;                    // thin hollow shell: I = 2/3 m r^2
const ROLL_MASS = 1 / (1 + 1 / SHELL);  // effective tangential mass at the contact point
const INV_I = 1 / (SHELL * BALL.r * BALL.r);

export const EV_BOUNCE = 1;
export const EV_NET = 2;
export const EV_CORD = 4;
export const EV_CROSS = 8;

export function newBall() {
  return { px: 0, py: 1, pz: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, rolling: false };
}

export function copyBall(d, s) {
  d.px = s.px; d.py = s.py; d.pz = s.pz;
  d.vx = s.vx; d.vy = s.vy; d.vz = s.vz;
  d.wx = s.wx; d.wy = s.wy; d.wz = s.wz;
  d.rolling = s.rolling;
  return d;
}

export const ballSpeed = (s) => Math.sqrt(s.vx * s.vx + s.vy * s.vy + s.vz * s.vz);

const _a = { x: 0, y: 0, z: 0 };

// Gravity + quadratic drag + Magnus lift.
function accel(s, out) {
  const vx = s.vx, vy = s.vy, vz = s.vz;
  const v = Math.sqrt(vx * vx + vy * vy + vz * vz);
  let ax = 0, ay = -PHYS.g, az = 0;
  if (v > 1e-4) {
    const kd = K_DRAG * v;
    ax -= kd * vx; ay -= kd * vy; az -= kd * vz;
    const w = Math.sqrt(s.wx * s.wx + s.wy * s.wy + s.wz * s.wz);
    if (w > 0.5) {
      const S = (BALL.r * w) / v;
      const cl = (PHYS.liftScale * S) / (1 + 1.5 * S);
      const cx = s.wy * vz - s.wz * vy;
      const cy = s.wz * vx - s.wx * vz;
      const cz = s.wx * vy - s.wy * vx;
      const cn = Math.sqrt(cx * cx + cy * cy + cz * cz);
      if (cn > 1e-9) {
        const k = (K_LIFT * cl * v * v) / cn;
        ax += cx * k; ay += cy * k; az += cz * k;
      }
    }
  }
  out.x = ax; out.y = ay; out.z = az;
}

// Ball/court impact with spin-dependent friction (topspin kicks, backspin checks).
function bounce(s) {
  const vyIn = -s.vy;
  const e = clamp(0.72 - 0.0085 * vyIn, 0.52, 0.72);
  s.py = BALL.r;
  // velocity of the contact point: v + w x (0, -r, 0)
  const ux = s.vx + s.wz * BALL.r;
  const uz = s.vz - s.wx * BALL.r;
  const un = Math.sqrt(ux * ux + uz * uz);
  if (un > 1e-6) {
    const jn = (1 + e) * vyIn;
    const jt = Math.min(PHYS.mu * jn, un * ROLL_MASS);
    const dx = (-ux / un) * jt, dz = (-uz / un) * jt;
    s.vx += dx; s.vz += dz;
    s.wx += -BALL.r * dz * INV_I;
    s.wz += BALL.r * dx * INV_I;
  }
  s.vy = vyIn * e;
  s.wy *= 0.8;
  if (s.vy < 0.35) { s.vy = 0; s.rolling = true; }
  return vyIn;
}

// Advance one sub-step. Returns a bitmask of events; details go into `ev`.
export function step(s, h, ev, useNet = true) {
  let events = 0;
  if (s.rolling) {
    const sp = Math.sqrt(s.vx * s.vx + s.vz * s.vz);
    if (sp > 0) {
      const ns = Math.max(0, sp - 1.4 * h);
      s.vx *= ns / sp; s.vz *= ns / sp;
    }
    const oz = s.pz;
    s.px += s.vx * h; s.pz += s.vz * h; s.py = BALL.r; s.vy = 0;
    if (useNet && (oz > 0) !== (s.pz > 0) && Math.abs(s.px) <= COURT.postX) {
      s.pz = oz > 0 ? BALL.r : -BALL.r; s.vz *= -0.1;
    }
    return 0;
  }
  accel(s, _a);
  s.vx += _a.x * h; s.vy += _a.y * h; s.vz += _a.z * h;
  const ox = s.px, oy = s.py, oz = s.pz;
  s.px += s.vx * h; s.py += s.vy * h; s.pz += s.vz * h;
  const dec = Math.exp(-PHYS.spinDecay * h);
  s.wx *= dec; s.wy *= dec; s.wz *= dec;

  if ((oz > 0) !== (s.pz > 0)) {
    const f = oz / (oz - s.pz);
    const cx = ox + (s.px - ox) * f;
    const cy = oy + (s.py - oy) * f;
    events |= EV_CROSS;
    if (ev) { ev.crossX = cx; ev.crossY = cy; }
    if (useNet && Math.abs(cx) <= COURT.postX) {
      const top = netHeight(cx);
      const R = BALL.r + PHYS.cordR;
      const dy = cy - top;
      const sgn = oz > 0 ? 1 : -1;
      if (dy < R) {
        if (dy > -R) {
          // Clipped the top cable: deflect off it, may trickle over or pop back.
          const ny = dy / R;
          const nz = sgn * Math.sqrt(Math.max(0, 1 - ny * ny));
          const vn = s.vy * ny + s.vz * nz;
          if (vn < 0) {
            const e = 0.3;
            s.vy -= (1 + e) * vn * ny;
            s.vz -= (1 + e) * vn * nz;
            s.vx *= 0.9; s.vy *= 0.9; s.vz *= 0.9;
            s.px = cx; s.py = top + ny * R; s.pz = nz * R + sgn * 1e-4;
            s.wx *= 0.4; s.wy *= 0.4; s.wz *= 0.4;
            events = (events | EV_CORD) & ~EV_CROSS;
          }
        } else {
          // Into the mesh: the net absorbs it and it drops on the hitter's side.
          s.vz = sgn * Math.abs(s.vz) * 0.06;
          s.vx *= 0.3;
          s.vy = Math.min(s.vy, 0) * 0.3;
          s.px = cx; s.py = cy; s.pz = sgn * (BALL.r + 0.01);
          s.wx = s.wy = s.wz = 0;
          events = (events | EV_NET) & ~EV_CROSS;
        }
      }
    }
  }

  if (s.py < BALL.r && s.vy < 0) {
    const impact = bounce(s);
    events |= EV_BOUNCE;
    if (ev) { ev.bounceX = s.px; ev.bounceZ = s.pz; ev.impact = impact; }
  }
  return events;
}

// ---------------------------------------------------------------------------
// Trajectory prediction (used by both players to plan contact points)

export class Path {
  constructor(cap = 720) {
    this.cap = cap;
    this.d = new Float32Array(cap * 8); // t, x, y, z, vx, vy, vz, bounces
    this.n = 0;
    this.firstBounce = null;
    this.netHit = false;
  }
  t(i) { return this.d[i * 8]; }
  x(i) { return this.d[i * 8 + 1]; }
  y(i) { return this.d[i * 8 + 2]; }
  z(i) { return this.d[i * 8 + 3]; }
  vx(i) { return this.d[i * 8 + 4]; }
  vy(i) { return this.d[i * 8 + 5]; }
  vz(i) { return this.d[i * 8 + 6]; }
  b(i) { return this.d[i * 8 + 7]; }
}

const _ps = newBall();
const _pev = {};
export function predictPath(ball, path, maxT = 3.6, h = 1 / 120) {
  copyBall(_ps, ball);
  path.n = 0;
  path.firstBounce = null;
  path.netHit = false;
  let t = 0, bounces = 0;
  while (t < maxT && path.n < path.cap) {
    const e = step(_ps, h, _pev, true);
    t += h;
    if (e & (EV_NET | EV_CORD)) path.netHit = true;
    if (e & EV_BOUNCE) {
      bounces++;
      if (bounces === 1) path.firstBounce = { x: _pev.bounceX, z: _pev.bounceZ, t };
    }
    const o = path.n * 8;
    path.d[o] = t; path.d[o + 1] = _ps.px; path.d[o + 2] = _ps.py; path.d[o + 3] = _ps.pz;
    path.d[o + 4] = _ps.vx; path.d[o + 5] = _ps.vy; path.d[o + 6] = _ps.vz; path.d[o + 7] = bounces;
    path.n++;
    if (bounces >= 2 || _ps.rolling) break;
  }
  return path;
}

// ---------------------------------------------------------------------------
// Shot solver: finds a launch velocity that lands on a target given the shot's
// spin and either a net-clearance or apex-height requirement.

const _fs = newBall();
const FH = 1 / 240;

function flight(p0, vx, vy, vz, w) {
  const s = _fs;
  s.px = p0.x; s.py = p0.y; s.pz = p0.z;
  s.vx = vx; s.vy = vy; s.vz = vz;
  s.wx = w.x; s.wy = w.y; s.wz = w.z;
  let apex = s.py, clearance = -Infinity, t = 0;
  while (t < 5) {
    const ox = s.px, oy = s.py, oz = s.pz;
    accel(s, _a);
    s.vx += _a.x * FH; s.vy += _a.y * FH; s.vz += _a.z * FH;
    s.px += s.vx * FH; s.py += s.vy * FH; s.pz += s.vz * FH;
    const dec = Math.exp(-PHYS.spinDecay * FH);
    s.wx *= dec; s.wy *= dec; s.wz *= dec;
    t += FH;
    if (s.py > apex) apex = s.py;
    if ((oz > 0) !== (s.pz > 0)) {
      const f = oz / (oz - s.pz);
      const cx = ox + (s.px - ox) * f, cy = oy + (s.py - oy) * f;
      // outside the posts there is no net to clear: around the post
      clearance = Math.abs(cx) > COURT.postX + BALL.r ? Infinity : cy - BALL.r - netHeight(cx);
    }
    if (s.py <= BALL.r && s.vy < 0) {
      const f = (oy - BALL.r) / (oy - s.py);
      return { x: ox + (s.px - ox) * f, z: oz + (s.pz - oz) * f, t, apex, clearance };
    }
  }
  return { x: s.px, z: s.pz, t, apex, clearance };
}

/**
 * @param p0 contact point {x,y,z}
 * @param target landing point {x,z}
 * @param spec {mode:'clear'|'apex', value, spin (rad/s, + = topspin), vmax, side?}
 */
function shotFrame(p0, target, spin, side, vcap, iters = 20) {
  const dx = target.x - p0.x, dz = target.z - p0.z;
  const D = Math.max(0.5, Math.sqrt(dx * dx + dz * dz));
  const ux = dx / D, uz = dz / D;
  const w = { x: spin * uz, y: side || 0, z: -spin * ux };
  const evalAt = (th, sp) => {
    const c = Math.cos(th), sn = Math.sin(th);
    return flight(p0, ux * c * sp, sn * sp, uz * c * sp, w);
  };
  const range = (r) => (r.x - p0.x) * ux + (r.z - p0.z) * uz;

  // speed needed at elevation th to land on target
  const speedFor = (th) => {
    let hi = vcap;
    let r = evalAt(th, hi);
    if (range(r) < D) return null;
    let lo = 0.5;
    for (let i = 0; i < iters; i++) {
      const mid = 0.5 * (lo + hi);
      r = evalAt(th, mid);
      if (range(r) < D) lo = mid; else hi = mid;
    }
    const res = evalAt(th, hi);
    res.speed = hi; res.th = th;
    return res;
  };

  const toSolution = (best) => {
    const c = Math.cos(best.th), sn = Math.sin(best.th);
    return {
      v: { x: ux * c * best.speed, y: sn * best.speed, z: uz * c * best.speed },
      w,
      speed: best.speed,
      theta: best.th,
      clearance: best.clearance,
      apex: best.apex,
      time: best.t,
    };
  };
  return { speedFor, toSolution };
}

const DEG = Math.PI / 180;

export function solveShot(p0, target, spec) {
  spec = { ...spec, vmax: spec.vmax * PACE };
  const { speedFor, toSolution } = shotFrame(p0, target, spec.spin, spec.side, spec.vmax * 1.7);
  let best = null;

  if (spec.mode === 'apex') {
    // a ball taken above the apex height still needs a safe margin over the net
    const minClear = spec.minClear ?? 0.22;
    let lo = 4 * DEG, hi = 78 * DEG;
    for (let i = 0; i < 14; i++) {
      const mid = 0.5 * (lo + hi);
      const r = speedFor(mid);
      if (!r) { lo = mid; continue; }
      best = r;
      if (r.apex < spec.value || r.clearance < minClear) lo = mid; else hi = mid;
    }
    if (!best) best = speedFor(45 * DEG);
  } else {
    const ok = (r) => r && r.speed <= spec.vmax && r.clearance >= spec.value;
    let prevTh = -14 * DEG, found = null, fallback = null;
    for (let th = -14 * DEG; th <= 62 * DEG; th += 2 * DEG) {
      const r = speedFor(th);
      if (r && r.speed <= spec.vmax && (!fallback || r.clearance > fallback.clearance)) fallback = r;
      if (ok(r)) { found = r; break; }
      prevTh = th;
    }
    if (found) {
      let lo = prevTh, hi = found.th;
      best = found;
      for (let i = 0; i < 6; i++) {
        const mid = 0.5 * (lo + hi);
        const r = speedFor(mid);
        if (ok(r)) { best = r; hi = mid; } else lo = mid;
      }
    } else {
      best = fallback || speedFor(30 * DEG);
    }
  }
  if (!best) return null;
  return toSolution(best);
}

/**
 * Lands on `target` at a chosen pace: 0 = the slowest safe arc, 1 = the
 * flattest, fastest path that still clears the net by spec.minClear.
 * @param spec {spin, vmax, minClear}
 */
export function solvePaced(p0, target, pace, spec) {
  spec = { ...spec, vmax: spec.vmax * PACE };
  const { speedFor, toSolution } = shotFrame(p0, target, spec.spin, spec.side || 0, spec.vmax * 1.25, 16);
  const minClear = spec.minClear ?? 0.12;
  const ok = (r) => r && r.speed <= spec.vmax && r.clearance >= minClear;

  let fast = null, prev = -14 * DEG;
  for (let th = -14 * DEG; th <= 64 * DEG; th += 2 * DEG) {
    const r = speedFor(th);
    if (ok(r)) { fast = r; break; }
    prev = th;
  }
  if (!fast) {
    const r = speedFor(40 * DEG) || speedFor(55 * DEG);
    return r ? toSolution(r) : null;
  }
  let lo = prev, hi = fast.th;
  for (let i = 0; i < 6; i++) {
    const mid = 0.5 * (lo + hi);
    const r = speedFor(mid);
    if (ok(r)) { fast = r; hi = mid; } else lo = mid;
  }

  // required speed falls as the launch steepens, down to a minimum
  let slow = fast;
  for (let th = fast.th + 3 * DEG; th <= 72 * DEG; th += 3 * DEG) {
    const r = speedFor(th);
    if (!r || r.clearance < minClear) continue;
    if (r.speed < slow.speed) slow = r;
    else if (r.speed > slow.speed + 0.3) break;
  }
  if (fast.speed - slow.speed < 0.05) return toSolution(fast);

  const v = slow.speed + (fast.speed - slow.speed) * clamp(pace, 0, 1);
  let a = fast.th, b = slow.th, best = fast;
  for (let i = 0; i < 12; i++) {
    const mid = 0.5 * (a + b);
    const r = speedFor(mid);
    if (!r) { a = mid; continue; }
    best = r;
    if (r.speed > v) a = mid; else b = mid;
  }
  return toSolution(best);
}
