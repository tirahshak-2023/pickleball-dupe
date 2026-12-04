// Touch controls (phones and tablets). Your player moves on its own; one
// swipe plays one shot:
//   where the swipe ends  -> the target (aim locks when you lift)
//   the moment you lift   -> your timing
//   how fast you swipe    -> attack or not
//   the swipe's shape     -> the family: short into the kitchen = soft,
//                            slow and deep = lob, a downward pull at the end = chop,
//                            otherwise drive. A curve on the serve = spin serve.
// A quick tap on your own half tells your player where to wait (overrides the AI
// until you tap again). Between points a tap skips ahead.
import { COURT } from './constants.js';
import { previewContext, previewName, previewRisk } from './preview.js';

const TAP_PX = 14, TAP_MS = 260;
const ATTACK_SPEED = 4.2; // screen heights per second (see classifySwipe)
const CANCEL_PX = 34; // slide back this close to where you started to cancel
const ARC_APEX = { drive: 1.25, soft: 1.45, lob: 5.2, chop: 1.15 };

export function classifySwipe({ pts, h, target, serve }) {
  const a = pts[0], b = pts[pts.length - 1];
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const dur = Math.max(0.03, (b.t - a.t) / 1000);
  const speed = len / h / dur; // screen heights per second
  // signed bulge of the path away from the straight line (curve = sidespin)
  let bulge = 0;
  for (const p of pts) {
    const cross = ((p.x - a.x) * dy - (p.y - a.y) * dx) / (len || 1);
    if (Math.abs(cross) > Math.abs(bulge)) bulge = cross;
  }
  const curve = bulge / (len || 1);
  const info = { speed, curve };
  // the last stretch: pulling down at the end is a chop
  const tail = pts[Math.max(0, Math.floor(pts.length * 0.7) - 1)];
  const tdy = b.y - tail.y, tdx = b.x - tail.x;
  const hookDown = tdy > Math.abs(tdx) * 0.6 && tdy > h * 0.02 && dy < 0;
  const depth = Math.abs(target.z);
  const attack = speed > ATTACK_SPEED;
  if (serve) {
    if (Math.abs(curve) > 0.14 || hookDown) return { family: 'chop', attack, ...info };
    if (speed < 1.3 && depth > 4.5) return { family: 'lob', attack: false, ...info };
    if (speed < 2.0) return { family: 'soft', attack: false, ...info };
    return { family: 'drive', attack, ...info };
  }
  if (hookDown) return { family: 'chop', attack, ...info };
  if (depth < COURT.nvz + 0.6 && speed < 3.2) return { family: 'soft', attack: false, ...info };
  if (speed < 1.5 && depth > 4.5) return { family: 'lob', attack: speed > 1.1, ...info };
  return { family: 'drive', attack, ...info };
}

export class TouchControls {
  constructor({ game, world, actions }) {
    this.game = game;
    this.world = world;
    this.actions = actions;
    this.layer = document.getElementById('touch-layer');
    if (!this.layer) return;
    this.layer.style.pointerEvents = 'auto';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'touch-trail';
    Object.assign(this.canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
    this.layer.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.active = null;
    this.fade = 0;
    this.ghost = null; // the last shot's drawing, fading out
    const L = this.layer;
    L.addEventListener('pointerdown', (e) => this.down(e));
    L.addEventListener('pointermove', (e) => this.move(e));
    L.addEventListener('pointerup', (e) => this.up(e));
    L.addEventListener('pointercancel', () => { this.active = null; this.clear(); });
  }

  norm(x, y) {
    const r = this.world.canvas.getBoundingClientRect();
    return { nx: ((x - r.left) / r.width) * 2 - 1, ny: -((y - r.top) / r.height) * 2 + 1 };
  }

  down(e) {
    e.preventDefault();
    this.actions.unlockAudio?.();
    this.layer.setPointerCapture?.(e.pointerId);
    this.active = { id: e.pointerId, pts: [{ x: e.clientX, y: e.clientY, t: performance.now() }], far: 0 };
  }

  move(e) {
    const s = this.active;
    if (!s || s.id !== e.pointerId) return;
    s.pts.push({ x: e.clientX, y: e.clientY, t: performance.now() });
    if (s.pts.length > 64) s.pts.splice(1, 1);
    const a = s.pts[0];
    s.far = Math.max(s.far, Math.hypot(e.clientX - a.x, e.clientY - a.y));
    this.drawLive(s);
  }

  // slid back to where you started: no shot
  cancelled(s) {
    const a = s.pts[0], b = s.pts[s.pts.length - 1];
    return s.far > CANCEL_PX * 2 && Math.hypot(b.x - a.x, b.y - a.y) < CANCEL_PX;
  }

  up(e) {
    const s = this.active;
    if (!s || s.id !== e.pointerId) return;
    this.active = null;
    s.pts.push({ x: e.clientX, y: e.clientY, t: performance.now() });
    const g = this.game;
    const a = s.pts[0], b = s.pts[s.pts.length - 1];
    const tap = Math.hypot(b.x - a.x, b.y - a.y) < TAP_PX && b.t - a.t < TAP_MS && s.far < TAP_PX * 2;
    if (this.cancelled(s)) { this.clear(); return; }
    if (g.state === 'dead' || g.state === 'replay') { if (tap || g.state === 'replay') this.actions.next(); else this.swipe(s); return; }
    if (tap) { this.clear(); this.tapMove(b); return; }
    this.swipe(s);
  }

  // Tap your own half: that's where you'll wait between shots.
  tapMove(p) {
    const g = this.game, me = g.athleteOf(g.localSide);
    const { nx, ny } = this.norm(p.x, p.y);
    const spot = { x: 0, z: 0 };
    if (!this.world.aimFromScreen(nx, ny, spot)) return;
    const depth = spot.z * me.sgn;
    if (depth < 0) return; // that's their side
    const x = Math.max(-2.6, Math.min(2.6, spot.x));
    const d = Math.max(COURT.nvz + 0.25, Math.min(COURT.halfL + 0.3, depth));
    // online the waiting spot travels through your move input (the simulation is shared)
    if (g.online) this.tapTarget = { x, depth: d };
    else { g.homeBias.x = x; g.homeBias.depth = d; }
    this.flashSpot = { x: p.x, y: p.y, t: performance.now() };
  }

  // What the swipe so far would play: target, family, attack.
  read(s) {
    const g = this.game, side = g.localSide || 'near';
    const end = s.pts[s.pts.length - 1];
    const { nx, ny } = this.norm(end.x, end.y);
    const target = { x: 0, z: 0 };
    if (!this.world.aimFromScreen(nx, ny, target)) return null;
    const aim = g.clampAim(target, side);
    const shot = classifySwipe({ pts: s.pts, h: window.innerHeight, target: aim, serve: g.humanServing?.(g.localKey || side) });
    return { aim, shot };
  }

  swipe(s) {
    const g = this.game, side = g.localSide || 'near';
    const r = this.read(s);
    if (!r) { this.clear(); return; }
    g.aim = { ...r.aim };
    g.pressShot(r.shot.family, g.localKey || side, false, { attack: r.shot.attack, aim: r.aim });
    this.lastShot = r.shot;
    this.ghost = { s, r };
    this.fade = 1;
  }

  // ------------------------------------------------------------ drawing
  prep() {
    const c = this.canvas, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== Math.round(c.clientWidth * dpr) || c.height !== Math.round(c.clientHeight * dpr)) {
      c.width = Math.round(c.clientWidth * dpr); c.height = Math.round(c.clientHeight * dpr);
    }
    const x = this.ctx;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, c.clientWidth, c.clientHeight);
    return x;
  }

  clear() { this.ghost = null; this.fade = 0; this.prep(); }

  drawLive(s) {
    const x = this.prep();
    const a = s.pts[0], b = s.pts[s.pts.length - 1];
    if (s.far < TAP_PX) return;
    if (this.cancelled(s) || (s.far > CANCEL_PX * 2 && Math.hypot(b.x - a.x, b.y - a.y) < CANCEL_PX * 1.6)) {
      this.pill(x, a.x, a.y - 44, 'CANCEL', '#ff8a65', 1);
      this.dot(x, a.x, a.y, 'rgba(255,138,101,0.9)');
      return;
    }
    const r = this.read(s);
    if (!r) return;
    this.drawShot(x, r, 1, b);
  }

  drawShot(x, r, alpha, finger = null) {
    const g = this.game, w = this.world;
    const { aim, shot } = r;
    const ctx = previewContext(g);
    const name = (ctx && !ctx.committed ? previewName(ctx, shot.family, shot.attack) : null)
      || { drive: 'Drive', soft: 'Soft', lob: 'Lob', chop: 'Chop' }[shot.family];
    const risky = ctx && !ctx.committed && previewRisk(ctx, shot.family, shot.attack) > 0.35;
    const col = risky ? [255, 90, 70] : shot.attack ? [255, 138, 61] : [217, 242, 58];
    const rgba = (k) => `rgba(${col[0]},${col[1]},${col[2]},${k * alpha})`;
    // the flight: from the contact (or your paddle) to the target, bent by spin
    const me = g.athleteOfKey(g.localKey || 'near');
    const from = ctx?.C && !ctx.serve ? ctx.C : { x: me.pos.x, y: 1.0, z: me.pos.z };
    const apex = ARC_APEX[shot.family] * (shot.attack ? 0.82 : 1);
    const bend = Math.max(-1, Math.min(1, (shot.curve || 0) * 4)) * (shot.family === 'chop' ? 0.7 : 0.25);
    const dx = aim.x - from.x, dz = aim.z - from.z, len = Math.hypot(dx, dz) || 1;
    const px = -dz / len, pz = dx / len; // sideways
    const N = 26, pts = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const hy = from.y * (1 - t) + 4 * (apex - Math.min(apex, from.y) * 0.5) * t * (1 - t) * 0.9;
      const side = bend * Math.sin(Math.PI * t);
      const p = w.toScreen(from.x + dx * t + px * side, Math.max(0.02, hy), from.z + dz * t + pz * side);
      if (!p.behind) pts.push(p);
    }
    if (pts.length > 2) {
      x.lineCap = 'round'; x.lineJoin = 'round';
      // soft glow under a tapered core
      x.strokeStyle = rgba(0.22); x.lineWidth = 14;
      x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y))); x.stroke();
      for (let i = 1; i < pts.length; i++) {
        const t = i / pts.length;
        x.strokeStyle = rgba(0.35 + 0.6 * t);
        x.lineWidth = 2.5 + 4 * t;
        x.beginPath(); x.moveTo(pts[i - 1].x, pts[i - 1].y); x.lineTo(pts[i].x, pts[i].y); x.stroke();
      }
    }
    // landing marker on the court, in perspective
    const ring = [];
    for (let i = 0; i <= 32; i++) {
      const th = (i / 32) * Math.PI * 2;
      ring.push(w.toScreen(aim.x + Math.cos(th) * 0.45, 0.01, aim.z + Math.sin(th) * 0.45));
    }
    x.strokeStyle = rgba(0.95); x.lineWidth = 3;
    x.beginPath(); ring.forEach((p, i) => (i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y))); x.stroke();
    x.fillStyle = rgba(0.18); x.fill();
    const c = w.toScreen(aim.x, 0.01, aim.z);
    this.dot(x, c.x, c.y, rgba(1));
    // the shot's name over the target
    this.pill(x, c.x, c.y - 30, name.toUpperCase() + (shot.attack ? ' · ATTACK' : ''), `rgb(${col.join(',')})`, alpha, risky ? 'RISKY OFF A LOW BALL' : null);
    // power arc around the finger: past the notch is an attack
    if (finger) {
      const k = Math.min(1, (shot.speed || 0) / (ATTACK_SPEED * 1.45));
      const notch = 1 / 1.45, R = 46, s0 = -Math.PI / 2;
      x.lineWidth = 6;
      x.strokeStyle = 'rgba(10,16,24,0.55)';
      x.beginPath(); x.arc(finger.x, finger.y, R, 0, Math.PI * 2); x.stroke();
      x.strokeStyle = shot.attack ? 'rgba(255,138,61,0.95)' : 'rgba(217,242,58,0.95)';
      x.beginPath(); x.arc(finger.x, finger.y, R, s0, s0 + k * Math.PI * 2); x.stroke();
      const nth = s0 + notch * Math.PI * 2;
      x.strokeStyle = 'rgba(255,255,255,0.9)'; x.lineWidth = 2;
      x.beginPath(); x.moveTo(finger.x + Math.cos(nth) * (R - 6), finger.y + Math.sin(nth) * (R - 6));
      x.lineTo(finger.x + Math.cos(nth) * (R + 6), finger.y + Math.sin(nth) * (R + 6)); x.stroke();
    }
  }

  dot(x, cx, cy, fill) {
    x.fillStyle = fill;
    x.beginPath(); x.arc(cx, cy, 4, 0, Math.PI * 2); x.fill();
  }

  pill(x, cx, cy, text, color, alpha = 1, sub = null) {
    x.save();
    x.globalAlpha = alpha;
    x.font = '900 13px system-ui, -apple-system, Segoe UI, sans-serif';
    const tw = x.measureText(text).width;
    const w = tw + 22, h = sub ? 36 : 24;
    const left = Math.max(6, Math.min(this.canvas.clientWidth - w - 6, cx - w / 2)), top = cy - h / 2;
    x.fillStyle = 'rgba(10,16,24,0.82)';
    x.beginPath(); x.roundRect ? x.roundRect(left, top, w, h, 12) : x.rect(left, top, w, h); x.fill();
    x.strokeStyle = color; x.lineWidth = 1.5; x.stroke();
    x.fillStyle = color; x.textBaseline = 'middle'; x.textAlign = 'center';
    x.fillText(text, left + w / 2, top + (sub ? 12 : h / 2));
    if (sub) { x.font = '800 9px system-ui, sans-serif'; x.fillStyle = '#ffb4a6'; x.fillText(sub, left + w / 2, top + 26); }
    x.restore();
  }

  update(dt) {
    if (!this.layer) return;
    const g = this.game;
    if (this.tapTarget && g.online) {
      const me = g.athleteOf(g.localSide), b = g.homeBias;
      const bx = b.x ?? me.pos.x, bd = b.depth ?? me.depth;
      const dx = this.tapTarget.x - bx, dd = this.tapTarget.depth - bd;
      const len = Math.hypot(dx, dd);
      if (len < 0.08) { this.tapTarget = null; g.moveInput.x = g.moveInput.z = 0; }
      else { g.moveInput.x = dx / len; g.moveInput.z = (dd * me.sgn) / len; }
    }
    if (this.active) { if (this.active.far >= TAP_PX) this.drawLive(this.active); return; }
    if (this.fade > 0) {
      this.fade = Math.max(0, this.fade - dt * 3);
      const x = this.prep();
      if (this.fade > 0 && this.ghost) this.drawShot(x, this.ghost.r, this.fade);
      else this.ghost = null;
    }
    // where you tapped to wait: a brief ripple
    if (this.flashSpot) {
      const age = (performance.now() - this.flashSpot.t) / 600;
      if (age >= 1) { this.flashSpot = null; if (!this.fade) this.prep(); }
      else {
        const x = this.fade ? this.ctx : this.prep();
        x.strokeStyle = `rgba(159,211,255,${1 - age})`; x.lineWidth = 3;
        x.beginPath(); x.arc(this.flashSpot.x, this.flashSpot.y, 10 + age * 26, 0, Math.PI * 2); x.stroke();
      }
    }
  }
}
