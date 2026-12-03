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

const TAP_PX = 14, TAP_MS = 260;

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
  // the last stretch: pulling down at the end is a chop
  const tail = pts[Math.max(0, Math.floor(pts.length * 0.7) - 1)];
  const tdy = b.y - tail.y, tdx = b.x - tail.x;
  const hookDown = tdy > Math.abs(tdx) * 0.6 && tdy > h * 0.02 && dy < 0;
  const depth = Math.abs(target.z);
  const attack = speed > 4.2;
  if (serve) {
    if (Math.abs(curve) > 0.14 || hookDown) return { family: 'chop', attack };
    if (speed < 1.3 && depth > 4.5) return { family: 'lob', attack: false };
    if (speed < 2.0) return { family: 'soft', attack: false };
    return { family: 'drive', attack };
  }
  if (hookDown) return { family: 'chop', attack };
  if (depth < COURT.nvz + 0.6 && speed < 3.2) return { family: 'soft', attack: false };
  if (speed < 1.5 && depth > 4.5) return { family: 'lob', attack: speed > 1.1 };
  return { family: 'drive', attack };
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
    const L = this.layer;
    L.addEventListener('pointerdown', (e) => this.down(e));
    L.addEventListener('pointermove', (e) => this.move(e));
    L.addEventListener('pointerup', (e) => this.up(e));
    L.addEventListener('pointercancel', () => { this.active = null; });
  }

  norm(x, y) {
    const r = this.world.canvas.getBoundingClientRect();
    return { nx: ((x - r.left) / r.width) * 2 - 1, ny: -((y - r.top) / r.height) * 2 + 1 };
  }

  down(e) {
    e.preventDefault();
    this.actions.unlockAudio?.();
    this.layer.setPointerCapture?.(e.pointerId);
    this.active = { id: e.pointerId, pts: [{ x: e.clientX, y: e.clientY, t: performance.now() }] };
  }

  move(e) {
    const s = this.active;
    if (!s || s.id !== e.pointerId) return;
    s.pts.push({ x: e.clientX, y: e.clientY, t: performance.now() });
    if (s.pts.length > 64) s.pts.splice(1, 1);
    this.draw(s.pts, 1);
  }

  up(e) {
    const s = this.active;
    if (!s || s.id !== e.pointerId) return;
    this.active = null;
    s.pts.push({ x: e.clientX, y: e.clientY, t: performance.now() });
    const g = this.game;
    const a = s.pts[0], b = s.pts[s.pts.length - 1];
    const tap = Math.hypot(b.x - a.x, b.y - a.y) < TAP_PX && b.t - a.t < TAP_MS;
    if (g.state === 'dead' || g.state === 'replay') { if (tap || g.state === 'replay') this.actions.next(); else this.swipe(s); return; }
    if (tap) { this.tapMove(b); return; }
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

  swipe(s) {
    const g = this.game, side = g.localSide || 'near';
    const end = s.pts[s.pts.length - 1];
    const { nx, ny } = this.norm(end.x, end.y);
    const target = { x: 0, z: 0 };
    if (!this.world.aimFromScreen(nx, ny, target)) return;
    const aim = g.clampAim(target, side);
    g.aim = { ...aim };
    const shot = classifySwipe({ pts: s.pts, h: window.innerHeight, target: aim, serve: g.humanServing?.(side) });
    g.pressShot(shot.family, side, false, { attack: shot.attack, aim });
    this.lastShot = shot;
    this.fade = 1;
  }

  draw(pts, alpha) {
    const c = this.canvas, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== c.clientWidth * dpr) { c.width = c.clientWidth * dpr; c.height = c.clientHeight * dpr; }
    const x = this.ctx;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, c.clientWidth, c.clientHeight);
    if (!pts || pts.length < 2) return;
    x.lineCap = 'round';
    x.lineJoin = 'round';
    x.strokeStyle = `rgba(217, 242, 58, ${0.75 * alpha})`;
    x.lineWidth = 6;
    x.beginPath();
    x.moveTo(pts[0].x, pts[0].y);
    for (const p of pts) x.lineTo(p.x, p.y);
    x.stroke();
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
    if (this.active) return;
    if (this.fade > 0) {
      this.fade = Math.max(0, this.fade - dt * 4);
      if (this.fade === 0) this.draw(null, 0);
    }
  }
}
