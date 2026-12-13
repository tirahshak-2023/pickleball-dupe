import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { COURT, BALL, netHeight, clamp, lerp, rand, sideSign } from './constants.js';
import { canvasTex, speckle, blobTexture } from './textures.js';
import { Post } from './post.js';
import { buildTrees, buildHedges } from './foliage.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Crowd, populate, UMPIRE_X } from './crowd.js';
import { Athlete } from './athlete.js';
import { LIGHTS, LOOKS, QUALITY, groundTexture, buildWater, buildSkyline, buildRoom, buildStands, buildPalms, disposeTree } from './arenas.js';

const nextFrame = () => new Promise((r) => (typeof requestAnimationFrame === 'undefined' ? setTimeout(r, 0) : requestAnimationFrame(() => r())));

const COURT_SPACING = 14.7;      // centre-to-centre distance between neighbouring courts
const FENCE_X = 7.35, FENCE_FAR = -11.7, FENCE_NEAR = 15.5;
const PAD_X = COURT_SPACING + FENCE_X;

const LINE = '#f4f6f7';
const GRASS = '#4f7f34';

function courtGrainTexture() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#d9d9d9';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 60000, ['#ffffff', '#b4b4b4', '#c8c8c8'], 0.35, 1);
    speckle(g, w, h, 3000, ['#9a9a9a'], 0.25, 2);
  }, { srgb: true, repeat: [10, 18], key: 'grain' });
}

// The sand in acrylic court paint: a fine bumpy surface that catches the sun
// as a soft sheen. A random height field turned into a tangent-space normal map.
function courtNormalTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    const H = new Float32Array(w * h);
    for (let i = 0; i < H.length; i++) H[i] = Math.random();
    // two blur passes so the grains are a few texels wide
    for (let pass = 0; pass < 2; pass++) {
      const T = H.slice();
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += T[((y + dy + h) % h) * w + ((x + dx + w) % w)];
        H[y * w + x] = s / 9;
      }
    }
    const img = g.createImageData(w, h);
    const k = 6;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const at = (xx, yy) => H[((yy + h) % h) * w + ((xx + w) % w)];
      const nx = (at(x - 1, y) - at(x + 1, y)) * k, ny = (at(x, y - 1) - at(x, y + 1)) * k;
      const l = Math.hypot(nx, ny, 1);
      const o = (y * w + x) * 4;
      img.data[o] = ((nx / l) * 0.5 + 0.5) * 255;
      img.data[o + 1] = ((ny / l) * 0.5 + 0.5) * 255;
      img.data[o + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, { srgb: false, repeat: [28, 50], key: 'court-normal' });
}

function grassTexture() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#7a9b5a';
    g.fillRect(0, 0, w, h);
    // mowing stripes, 2.5 m wide
    for (let i = 0; i < 4; i++) {
      g.fillStyle = i % 2 ? 'rgba(255,255,230,0.07)' : 'rgba(0,20,0,0.06)';
      g.fillRect(0, (i * h) / 4, w, h / 4);
    }
    speckle(g, w, h, 70000, ['#5e8442', '#8db06a', '#6f9150', '#a3b97a'], 0.55, 2);
  }, { repeat: [90, 90], key: 'grass' });
}

function netTexture() {
  return canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#fff';
    g.lineWidth = 6;
    g.strokeRect(0, 0, w, h);
  }, { srgb: false, key: 'net' });
}

function chainLinkTexture() {
  return canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#fff';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(0, h / 2); g.lineTo(w / 2, 0); g.lineTo(w, h / 2); g.lineTo(w / 2, h); g.closePath();
    g.stroke();
  }, { srgb: false, key: 'chain' });
}

function windscreenTexture(screen = { bg: '#123526', label: 'PICKLEBALL HEROES', dot: '#d6ee3a' }) {
  return canvasTex(2048, 128, (g, w, h) => {
    g.fillStyle = screen.bg;
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 20000, ['rgba(0,0,0,0.35)', 'rgba(255,255,255,0.08)'], 0.5, 2);
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.fillRect(0, 6, w, 3);
    g.fillRect(0, h - 9, w, 3);
    g.font = '600 30px Helvetica, Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if ('letterSpacing' in g) g.letterSpacing = '9px';
    const label = screen.label;
    const tw = g.measureText(label).width;
    for (const x of [w * 0.25, w * 0.75]) {
      g.fillStyle = 'rgba(255,255,255,0.82)';
      g.fillText(label, x + 20, h / 2 + 1);
      g.fillStyle = screen.dot;
      g.beginPath(); g.arc(x + 20 - tw / 2 - 34, h / 2, 15, 0, Math.PI * 2); g.fill();
    }
  }, { key: 'windscreen-' + screen.label });
}

// Years of play on an acrylic court: tonal mottling, polished and scuffed
// patches where players stand (baseline, kitchen line), ball marks, chipped
// line paint, hairline cracks and grime and leaves blown against the fence.
// Canvas y runs from the far fence (top) to the near fence.
function courtWearTexture(chip = '45,95,158') {
  const W = 1024, H = 2048;
  const sx = W / (FENCE_X * 2), sz = H / (FENCE_NEAR - FENCE_FAR);
  const X = (x) => (x + FENCE_X) * sx, Z = (z) => (z - FENCE_FAR) * sz;
  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
  return canvasTex(W, H, (g) => {
    g.clearRect(0, 0, W, H);
    const blob = (x, z, rx, rz, rgb, a) => {
      g.save();
      g.translate(X(x), Z(z));
      g.scale(rx * sx, rz * sz);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      gr.addColorStop(0, `rgba(${rgb},${a})`);
      gr.addColorStop(0.6, `rgba(${rgb},${a * 0.55})`);
      gr.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = gr;
      g.beginPath();
      g.arc(0, 0, 1, 0, Math.PI * 2);
      g.fill();
      g.restore();
    };
    for (let i = 0; i < 420; i++) {
      const r = rand(0.4, 2.4);
      blob(rand(-FENCE_X, FENCE_X), rand(FENCE_FAR, FENCE_NEAR), r, r * rand(0.7, 1.3), Math.random() < 0.5 ? '0,0,0' : '255,255,255', rand(0.012, 0.03));
    }
    // squeegee passes across the width
    for (let i = 0; i < 70; i++) {
      g.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${rand(0.004, 0.01)})` : `rgba(255,255,255,${rand(0.004, 0.01)})`;
      g.fillRect(0, Z(rand(FENCE_FAR, FENCE_NEAR)), W, rand(0.15, 0.6) * sz);
    }
    const scuff = (x, z) => {
      const len = rand(0.05, 0.22) * sx, a0 = rand(0, Math.PI * 2), bend = rand(-0.5, 0.5);
      const x0 = X(x), y0 = Z(z), x1 = x0 + Math.cos(a0) * len, y1 = y0 + Math.sin(a0) * len;
      g.strokeStyle = Math.random() < 0.9 ? `rgba(22,22,28,${rand(0.025, 0.07)})` : `rgba(255,255,255,${rand(0.02, 0.04)})`;
      g.lineWidth = rand(0.006, 0.02) * sx;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo((x0 + x1) / 2 - Math.sin(a0) * len * bend * 0.5, (y0 + y1) / 2 + Math.cos(a0) * len * bend * 0.5, x1, y1);
      g.stroke();
    };
    for (const s of [-1, 1]) {
      for (const zn of [
        { z: COURT.halfL + 0.7, x: 2.4, dz: 1.0, n: 300, polish: 0.07 },
        { z: COURT.nvz + 0.35, x: 3.0, dz: 0.42, n: 220, polish: 0.06 },
        { z: COURT.nvz + 2.4, x: 2.6, dz: 1.8, n: 100, polish: 0.025 },
      ]) {
        blob(0, s * zn.z, zn.x * 1.25, zn.dz * 1.5, '255,255,255', zn.polish);
        blob(0, s * zn.z, zn.x * 0.9, zn.dz * 1.1, '30,30,36', zn.polish * 0.35);
        for (let i = 0; i < zn.n; i++) scuff(zn.x * gauss(), s * (zn.z + zn.dz * gauss()));
      }
      // ball marks: deep landings and soft dinks
      for (let i = 0; i < 380; i++) {
        const z = s * (Math.random() < 0.6 ? rand(4.0, COURT.halfL + 0.3) : rand(0.3, 3.2));
        g.fillStyle = `rgba(30,30,30,${rand(0.035, 0.085)})`;
        g.beginPath();
        g.ellipse(X(rand(-3.3, 3.3)), Z(z), rand(0.011, 0.02) * sx, rand(0.02, 0.05) * sz, rand(-0.3, 0.3), 0, Math.PI * 2);
        g.fill();
      }
    }
    // chipped line paint
    const hw = COURT.halfW, hl = COURT.halfL, lw = COURT.lineW;
    const lines = [];
    for (const s of [-1, 1]) {
      lines.push([s * (hw - lw / 2), -hl, s * (hw - lw / 2), hl, 1]);
      lines.push([-hw, s * (hl - lw / 2), hw, s * (hl - lw / 2), 2]);
      lines.push([-hw, s * (COURT.nvz - lw / 2), hw, s * (COURT.nvz - lw / 2), 2]);
      lines.push([0, s * COURT.nvz, 0, s * hl, 1]);
    }
    for (const [x0, z0, x1, z1, wgt] of lines) {
      const n = Math.round(Math.hypot(x1 - x0, z1 - z0) * 7 * wgt);
      for (let i = 0; i < n; i++) {
        const t = Math.random();
        g.fillStyle = `rgba(${Math.random() < 0.5 ? chip : '40,40,40'},${rand(0.12, 0.4)})`;
        g.beginPath();
        g.ellipse(X(x0 + (x1 - x0) * t + rand(-0.025, 0.025)), Z(z0 + (z1 - z0) * t + rand(-0.025, 0.025)), rand(0.004, 0.014) * sx, rand(0.004, 0.012) * sz, rand(0, 3), 0, Math.PI * 2);
        g.fill();
      }
    }
    // hairline cracks in the surround, one of them patched
    for (let c = 0; c < 4; c++) {
      let x = Math.random() < 0.5 ? rand(-FENCE_X + 0.4, -hw - 0.6) : rand(hw + 0.6, FENCE_X - 0.4);
      let z = rand(FENCE_FAR + 1, FENCE_NEAR - 1), a = rand(0, Math.PI * 2);
      if (c === 0) blob(x, z, 0.7, 0.5, '255,255,255', 0.06);
      g.strokeStyle = 'rgba(15,15,15,0.24)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(X(x), Z(z));
      for (let i = 0; i < 40; i++) {
        a += rand(-0.6, 0.6);
        x += Math.cos(a) * 0.12;
        z += Math.sin(a) * 0.12;
        g.lineTo(X(x), Z(z));
      }
      g.stroke();
    }
    // grime and leaves against the fence
    const edge = (x0, y0, x1, y1, w0, h0) => {
      const gr = g.createLinearGradient(x0, y0, x1, y1);
      gr.addColorStop(0, 'rgba(45,38,26,0.2)');
      gr.addColorStop(1, 'rgba(45,38,26,0)');
      g.fillStyle = gr;
      g.fillRect(Math.min(x0, x1), Math.min(y0, y1), w0, h0);
    };
    const e = 0.7;
    edge(0, 0, 0, e * sz, W, e * sz);
    edge(0, H, 0, H - e * sz, W, e * sz);
    edge(0, 0, e * sx, 0, e * sx, H);
    edge(W, 0, W - e * sx, 0, e * sx, H);
    for (let i = 0; i < 110; i++) {
      const side = (Math.random() * 4) | 0, d = Math.abs(gauss()) * 0.7 + 0.03;
      const x = side === 0 ? -FENCE_X + d : side === 1 ? FENCE_X - d : rand(-FENCE_X, FENCE_X);
      const z = side === 2 ? FENCE_FAR + d : side === 3 ? FENCE_NEAR - d : rand(FENCE_FAR, FENCE_NEAR);
      g.fillStyle = `hsla(${rand(22, 48)}, ${rand(35, 60)}%, ${rand(22, 42)}%, ${rand(0.7, 0.95)})`;
      g.beginPath();
      g.ellipse(X(x), Z(z), rand(0.012, 0.022) * sx, rand(0.025, 0.045) * sz, rand(0, 3.2), 0, Math.PI * 2);
      g.fill();
    }
  }, { key: 'wear-' + chip });
}

// The tour's toss coin: a crossed-paddles head, a ball on the tail.
function coinFaceTexture(heads) {
  return canvasTex(256, 256, (g, w, h) => {
    const c = w / 2;
    const gr = g.createRadialGradient(c * 0.8, c * 0.7, 10, c, c, c);
    gr.addColorStop(0, '#fff3c4'); gr.addColorStop(0.55, '#e0b64a'); gr.addColorStop(1, '#8f6a1c');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(90,60,10,0.75)'; g.lineWidth = 7;
    g.beginPath(); g.arc(c, c, c - 14, 0, Math.PI * 2); g.stroke();
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      g.fillStyle = 'rgba(90,60,10,0.6)';
      g.fillRect(c + Math.cos(a) * (c - 8) - 1.5, c + Math.sin(a) * (c - 8) - 1.5, 3, 3);
    }
    g.fillStyle = 'rgba(80,52,8,0.85)';
    g.strokeStyle = 'rgba(80,52,8,0.85)';
    g.lineCap = 'round';
    if (heads) {
      for (const s of [-1, 1]) {
        g.save(); g.translate(c, c + 6); g.rotate(s * 0.62);
        g.beginPath(); g.ellipse(0, -30, 26, 36, 0, 0, Math.PI * 2); g.lineWidth = 9; g.stroke();
        g.lineWidth = 12; g.beginPath(); g.moveTo(0, 6); g.lineTo(0, 62); g.stroke();
        g.restore();
      }
      g.font = '900 30px Helvetica, Arial, sans-serif'; g.textAlign = 'center';
      g.fillText('HEADS', c, 216);
    } else {
      g.lineWidth = 9;
      g.beginPath(); g.arc(c, c - 8, 52, 0, Math.PI * 2); g.stroke();
      for (const [dx, dy] of [[0, 0], [-24, -20], [24, -20], [-24, 20], [24, 20], [0, -38], [0, 38], [-40, 0], [40, 0]]) {
        g.beginPath(); g.arc(c + dx, c - 8 + dy, 6, 0, Math.PI * 2); g.fill();
      }
      g.font = '900 30px Helvetica, Arial, sans-serif'; g.textAlign = 'center';
      g.fillText('TAILS', c, 216);
    }
  }, { key: heads ? 'coin-h' : 'coin-t' });
}

// Ball colours (Settings → Accessibility). optic is the default.
const BALL_COLORS = {
  optic: { base: '#d8ee2b', speck: ['#eef86a', '#c2d61f'], seam: 'rgba(150,166,20,0.55)', rim: '#eef873', hole: ['#3d4507', '#66730e', '#a4b51c'], emissive: '#4a5600', streak: '#e4f55c' },
  white: { base: '#f2f2ec', speck: ['#ffffff', '#d8d8d0'], seam: 'rgba(150,150,140,0.5)', rim: '#ffffff', hole: ['#45453f', '#77776f', '#b8b8b0'], emissive: '#3a3a36', streak: '#ffffff' },
  orange: { base: '#ff7417', speck: ['#ff9a4a', '#e2600c'], seam: 'rgba(170,70,0,0.55)', rim: '#ff9d55', hole: ['#4a1f00', '#7a3608', '#c45a12'], emissive: '#5a2200', streak: '#ff9a4a' },
  pink: { base: '#ff4fa3', speck: ['#ff7dbc', '#e83a8c'], seam: 'rgba(160,20,80,0.5)', rim: '#ff86c2', hole: ['#4a0f2a', '#7a1e48', '#c2407e'], emissive: '#5a0f34', streak: '#ff7dbc' },
};

function ballTexture(name = 'optic') {
  const C = BALL_COLORS[name] || BALL_COLORS.optic;
  return canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = C.base;
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 9000, C.speck, 0.3, 1);
    // moulding seam round the equator
    g.fillStyle = C.seam;
    g.fillRect(0, h / 2 - 1, w, 2);
    const n = 40, ga = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / (n - 1)) * 2, r = Math.sqrt(1 - y * y), th = ga * i;
      const lon = Math.atan2(Math.sin(th) * r, Math.cos(th) * r), lat = Math.asin(y);
      const u = (lon / (2 * Math.PI) + 0.5) * w, v = (0.5 - lat / Math.PI) * h;
      const sx = 10 / Math.max(0.25, Math.cos(lat));
      for (const du of [0, -w, w]) {
        const cx = u + du;
        if (cx < -sx * 1.4 || cx > w + sx * 1.4) continue;
        // bevelled rim, then the shadowed inside of the hole
        g.fillStyle = C.rim;
        g.beginPath(); g.ellipse(cx, v, sx * 1.25, 12.5, 0, 0, Math.PI * 2); g.fill();
        g.save();
        g.translate(cx, v);
        g.scale(sx, 10);
        const gr = g.createRadialGradient(0.25, 0.3, 0.1, 0, 0, 1);
        gr.addColorStop(0, C.hole[0]);
        gr.addColorStop(0.75, C.hole[1]);
        gr.addColorStop(1, C.hole[2]);
        g.fillStyle = gr;
        g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill();
        g.restore();
      }
    }
  }, { key: name === 'optic' ? 'ball' : 'ball-' + name });
}

// ---------------------------------------------------------------- the umpire
// A proper character (the players' body and kit system, an official's shirt,
// no paddle) who stands by his chair beside the net post and walks out to the
// net for the toss. Look only: the match tells him where to be, never the
// other way round, and he keeps his own clock so a rollback cannot hurry him.
const UMPIRE_KIT = {
  name: 'UMPIRE', number: '', brand: 'OFFICIAL', skin: '#a8714f', shirt: '#1d2a44', accent: '#f4f4f4',
  shorts: '#2b2f36', shoe: '#1b1e24', sole: '#f4f4f4', sock: '#1b1e24', hair: '#2a2420',
  hat: '#1d2a44', headwear: 'cap', paddleA: '#1d2a44', paddleB: '#1d2a44', glasses: false, ponytail: false,
};
const UMPIRE = {
  HOME_Z: 0.75, // he waits beside his chair, on the near side of it
  WALK: [1.3, 1.8], // walking speed range (m/s), longer walks a little quicker
  JUMP: 12, // further than this from where he should be (a new match): he is simply there
};

class Umpire {
  constructor() {
    this.ath = new Athlete({ side: 'near', kit: UMPIRE_KIT, maxSpeed: 2 });
    this.group = this.ath.group;
    this.group.name = 'umpire';
    this.yaw = -Math.PI / 2;
    this.ath.defaultYaw = () => this.yaw; // he faces the court, not the net
    this.flipped = false;
    this.out = false;
    this.t = 0;
    this.lookAt = new THREE.Vector3(0, 1, 0);
    this.watching = false;
    this.hidePaddle();
    const [x, z, yaw] = this.home();
    this.yaw = yaw;
    this.ath.placeAt(x, z, yaw);
  }

  get parts() { return this.ath.parts; }
  hidePaddle() { if (this.ath.parts.paddle) this.ath.parts.paddle.visible = false; }

  // By the chair, which turns with the venue to the other side of the court.
  home() {
    const s = this.flipped ? -1 : 1;
    return [s * UMPIRE_X, UMPIRE.HOME_Z, s > 0 ? -Math.PI / 2 : Math.PI / 2];
  }

  setFlipped(on) {
    this.flipped = !!on;
    if (this.out) return;
    // the venue turns behind a wipe: he is already by his chair on the other side
    const [x, z, yaw] = this.home();
    this.yaw = yaw;
    this.ath.placeAt(x, z, yaw);
  }

  goTo(x, z, yaw) { this.out = true; this.walk(x, z, yaw); }
  goHome() {
    this.out = false;
    const [x, z, yaw] = this.home();
    this.walk(x, z, yaw);
  }

  walk(x, z, yaw) {
    const a = this.ath, mt = a.moveTarget;
    this.yaw = yaw;
    if (mt && Math.abs(mt.x - x) < 1e-6 && Math.abs(mt.z - z) < 1e-6) return;
    const d = Math.hypot(x - a.pos.x, z - a.pos.z);
    if (d < 0.08) return;
    if (d > UMPIRE.JUMP) { a.placeAt(x, z, yaw); return; }
    a.gait = 'walk';
    a.pose = 'relax';
    a.moveTarget = { x, z, speed: clamp(UMPIRE.WALK[0] + d * 0.08, UMPIRE.WALK[0], UMPIRE.WALK[1]), accel: 2.8, faceTravel: d > 1.2 };
  }

  // The coin spun up off his thumb (the athletes' 'flip' gesture).
  spin() { this.ath.react('flip', this.t); }
  ballInHand(out) { return this.ath.ballInHand(out); }
  watch(p) {
    this.watching = !!p;
    if (p) this.lookAt.copy(p);
  }

  // Once per rendered frame (World.update).
  tick(dt) {
    const a = this.ath;
    this.t += dt;
    if (a.moveTarget && Math.hypot(a.pos.x - a.moveTarget.x, a.pos.z - a.moveTarget.z) < 0.05) {
      a.moveTarget = null;
      a.gait = null;
    }
    a.update(dt, this.t);
    if (!this.watching) this.lookAt.set(0, 1.0, a.pos.z);
    a.updatePose(dt, this.t, this.lookAt);
    this.hidePaddle();
  }
}

export class World {
  constructor(container, { quality = 'high' } = {}) {
    this.qualityName = QUALITY[quality] ? quality : 'high';
    this.quality = QUALITY[this.qualityName];
    const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    renderer.debug.checkShaderErrors = typeof location !== 'undefined' && /[?&]debug/.test(location.search); // reading shader logs stalls every first draw; only when debugging
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.88;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(renderer.domElement);
    this.renderer = renderer;
    this.canvas = renderer.domElement;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog('#c9dcef', 70, 260);
    this.camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 3000);
    this.camera.position.set(0, 4.3, 13.4);
    this.camMode = 'menu';
    this.playCam = 'broadcast';
    this.viewSide = 'near';
    this.camLook = new THREE.Vector3(0, 0.3, -1.5);
    this.camPos = this.camera.position.clone();
    this.t = 0;
    this.marks = [];
    this.prevBall = new THREE.Vector3();
    this._spinAxis = new THREE.Vector3();
    this._spinQ = new THREE.Quaternion();
    this._camPos = new THREE.Vector3();
    this._camLookT = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    this.venue = null;
    this.arena = null;
    this.venueFlipped = false; // the venue turned 180° about the court (the teams changed ends)
    this._bpVenue = new THREE.Vector3();
    this.umpire = new Umpire();
    this.scene.add(this.umpire.group);
    this.buildBall();
    this.buildOverlays();
    this.post = new Post(renderer, this.scene, this.camera, this.quality);

    window.addEventListener('resize', () => this.resize());
  }

  // Build (or swap to) an arena in stages, reporting progress 0..1 between them.
  async loadArena(id, { light = null, onProgress = () => {} } = {}) {
    const look = LOOKS[id] || LOOKS.park;
    const rig = LIGHTS[light || look.light];
    if (this.venue) {
      this.scene.remove(this.venue);
      disposeTree(this.venue);
      this.scene.environment?.dispose();
      this.scene.environment = null;
    }
    this.look = look;
    this.rig = rig;
    this.arena = id;
    this.arenaLight = light || look.light;
    this.venue = new THREE.Group();
    this.venue.name = 'venue';
    this.lineMats = [];
    this.sky = null;
    this.crowd = null;
    this.stands = null;
    const steps = [
      () => this.buildSky(),
      () => this.buildGround(),
      ...this.courtXs().map((cx) => () => { this.buildCourt(cx); this.buildNet(cx); }),
      () => this.buildSurroundings(),
      () => this.buildProps(),
      () => this.buildTrees(),
      () => this.buildCrowd(),
    ];
    for (let i = 0; i < steps.length; i++) {
      steps[i]();
      onProgress((i + 1) / (steps.length + 1));
      await nextFrame();
    }
    this.scene.add(this.venue);
    this.setVenueEnd(this.venueFlipped);
    this.drawScoreboard(this._score || { near: 0, far: 0 }, this._server || 'near');
    // compile the shaders now rather than on the first frames of play
    try { await this.renderer.compileAsync?.(this.scene, this.camera); } catch { /* optional */ }
    onProgress(1);
  }

  courtXs() { return this.look.courts === 1 ? [0] : [-COURT_SPACING, 0, COURT_SPACING]; }

  buildSurroundings() {
    const L = this.look;
    if (L.fences) this.buildFences();
    if (L.room) buildRoom(this.venue, { x: PAD_X + 3, zFar: FENCE_FAR - 3, zNear: FENCE_NEAR + 8, h: 11, dividers: [-FENCE_X, FENCE_X] });
    if (L.stands) this.stands = buildStands(this.venue, { x: FENCE_X, zFar: FENCE_FAR, zNear: FENCE_NEAR }, this.standLabel || 'PICKLEBALL HEROES');
    if (L.water !== undefined) buildWater(this.venue, L.water);
    if (L.skyline) buildSkyline(this.venue, L.skyline);
    if (L.palms) buildPalms(this.venue, Math.round(L.palms * Math.max(0.4, this.quality.trees)), (x, z) => Math.abs(x) < PAD_X + 4 && z > FENCE_FAR - 4 && z < FENCE_NEAR + 6);
    // lamp heads glow by the rig (bright at night so bloom catches them)
    this.venue.traverse((o) => {
      if (o.material?.userData?.lamp) o.material.emissiveIntensity = Math.max(1, this.rig.lamps);
    });
  }

  // Graphics preset: resolution, shadows and post effects change live; tree density on the next arena load.
  setQuality(name) {
    if (!QUALITY[name]) return;
    this.qualityName = name;
    this.quality = QUALITY[name];
    this.post.setQuality(this.quality);
    if (this.sun) {
      this.sun.shadow.mapSize.set(this.quality.shadow, this.quality.shadow);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
  }

  // Accessibility: ball colour, brighter self-lit court lines, team colours.
  setBallColor(name) {
    const C = BALL_COLORS[name] ? name : 'optic';
    const tex = ballTexture(C);
    this.ballMat.map = tex;
    this.ballMat.color.set(tex ? '#ffffff' : BALL_COLORS[C].base);
    this.ballMat.emissive.set(BALL_COLORS[C].emissive);
    this.ballMat.needsUpdate = true;
    this.streak.material.color.set(BALL_COLORS[C].streak);
  }

  setHighContrastLines(on) {
    this.hiLines = !!on;
    for (const m of this.lineMats || []) this.styleLines(m);
  }

  styleLines(m) {
    m.color.set(this.hiLines ? '#ffffff' : LINE);
    m.emissive.set(this.hiLines ? '#ffffff' : '#000000');
    m.emissiveIntensity = this.hiLines ? 0.55 : 1;
  }

  setTeamColors(c) {
    this.teamColors = c;
    if (this.venue) this.drawScoreboard(this._score || { near: 0, far: 0 }, this._server || 'near');
  }

  add(obj) { this.scene.add(obj); }
  replayObjects() { return [this.ball]; }

  // Spectators and the neighbouring courts in use. Every arena (the park too)
  // has the umpire's chair; the umpire himself is a character (see Umpire).
  buildCrowd() {
    const L = this.look, q = this.quality;
    const chair = this.buildUmpireChair();
    // the crowd's numbers stay as they were; it no longer seats a frozen umpire
    const umpire = this.arena !== 'park' ? { ...chair, standing: true } : null;
    const max = q.trees >= 0.9 ? 560 : q.trees >= 0.6 ? 240 : 70;
    const crowd = new Crowd(this.venue, { shadows: q.shadow >= 4096 && !L.stands, max });
    const stands = this.stands ? {
      rows: this.stands.rows.filter((r) => r.r < (q.trees >= 0.9 ? 11 : q.trees >= 0.6 ? 7 : 3)),
    } : L.fences ? this.buildBleacher(this.arena === 'park' ? 9 : 15, this.arena === 'park' ? 3 : 4) : null;
    populate(crowd, {
      L, q, courts: this.courtXs(), benches: L.props ? this.benches || [] : [], umpire,
      fence: { x: FENCE_X, zFar: FENCE_FAR, zNear: FENCE_NEAR }, seats: stands,
    });
    crowd.build();
    this.crowd = crowd;
  }

  // Aluminium bleachers behind the far fence; returns their rows for the crowd.
  buildBleacher(len, rows) {
    const alu = new THREE.MeshStandardMaterial({ color: '#c3c8cc', roughness: 0.35, metalness: 0.75 });
    const frame = new THREE.MeshStandardMaterial({ color: '#5d6469', roughness: 0.5, metalness: 0.6 });
    const g = new THREE.Group(), out = [];
    const z0 = FENCE_FAR - 1.4, RUN = 0.72, RISE = 0.4;
    for (let r = 0; r < rows; r++) {
      const y = 0.45 + r * RISE, z = z0 - r * RUN;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(len, 0.045, 0.3), alu);
      seat.position.set(0, y, z);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(len, 0.03, 0.26), alu);
      foot.position.set(0, y - 0.38, z + 0.36);
      g.add(seat, foot);
      // people sit on the plank: their seat height (0.42) is measured from y - 0.42
      out.push({ x: 0, z: z - 0.02, y: y - 0.42, rot: 0, lx: 1, lz: 0, len: len - 0.4, r });
    }
    for (let k = 0; k <= Math.round(len / 2.5); k++) {
      const x = -len / 2 + (k * len) / Math.round(len / 2.5);
      const h = 0.45 + (rows - 1) * RISE;
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, h, 0.05), frame);
      leg.position.set(x, h / 2, z0 - (rows - 1) * RUN);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, Math.hypot(h, (rows - 1) * RUN)), frame);
      brace.position.set(x, h / 2, z0 - ((rows - 1) * RUN) / 2);
      brace.rotation.x = Math.atan2(h, (rows - 1) * RUN);
      g.add(leg, brace);
    }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.venue.add(g);
    return { rows: out };
  }

  // A tall umpire's chair beside the net post; returns where the umpire sits.
  buildUmpireChair() {
    const metal = new THREE.MeshStandardMaterial({ color: '#e9ecef', roughness: 0.45, metalness: 0.5 });
    const dark = new THREE.MeshStandardMaterial({ color: '#22303f', roughness: 0.7 });
    const g = new THREE.Group();
    const H = 1.55;
    for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, H, 8), metal);
      leg.position.set(x, H / 2, z);
      g.add(leg);
    }
    for (let k = 1; k <= 4; k++) {
      const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.62, 6), metal);
      rung.rotation.z = Math.PI / 2;
      rung.position.set(0, (k * H) / 5, 0.3);
      g.add(rung);
    }
    const deck = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.05, 0.7, 2, 0.015), metal);
    deck.position.y = H;
    const seat = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.06, 0.42, 2, 0.02), dark);
    seat.position.set(0, H + 0.45, -0.05);
    const back = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.42, 0.05, 2, 0.02), dark);
    back.position.set(0, H + 0.72, -0.27);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 8), metal);
    post.position.set(0, H + 0.22, -0.05);
    g.add(deck, seat, back, post);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    // faces the court (local +z points at -x)
    g.rotation.y = -Math.PI / 2;
    g.position.set(UMPIRE_X, 0, 0);
    this.venue.add(g);
    return { x: UMPIRE_X + 0.05, z: 0, y: H + 0.03, rot: -Math.PI / 2 };
  }

  // ---------------------------------------------------------------- ends
  // The teams change ends by turning the venue 180° about the court: the
  // surroundings, lights, sun and sky, stands and the umpire's chair. The
  // court itself is symmetric, so the match never moves (decision 27).
  setVenueEnd(flipped) {
    this.venueFlipped = !!flipped;
    const turn = this.venueFlipped ? Math.PI : 0;
    if (this.venue) this.venue.rotation.y = turn;
    // image lighting and the background turn with it
    if (this.scene.environmentRotation) this.scene.environmentRotation.y = turn;
    if (this.scene.backgroundRotation) this.scene.backgroundRotation.y = turn;
    this.umpire?.setFlipped(this.venueFlipped);
  }

  // ---------------------------------------------------------------- coin toss
  // Spun up from `from` (the umpire's thumb). The result is decided before
  // the spin and the animation is fitted to it: it lands heads up when
  // `heads`; null = not known yet (online, the server's coin is on its way;
  // setCoinResult fills it in). land: { x, z } where it comes down, relative
  // to `from`. Purely for show.
  setCoinResult(heads) {
    const S = this.coinState;
    if (S && S.heads === null && typeof heads === 'boolean') S.heads = heads;
  }

  flipCoin(from, heads, land = null) {
    if (!this.coin) {
      const R = 0.024, T = 0.003;
      const rim = new THREE.MeshStandardMaterial({ color: '#9c7a32', metalness: 0.7, roughness: 0.4, envMapIntensity: 0.6 });
      const face = (h) => new THREE.MeshStandardMaterial({ map: coinFaceTexture(h), metalness: 0.55, roughness: 0.45, color: '#b39257', envMapIntensity: 0.5 });
      // cylinder groups: 0 side, 1 top (heads), 2 bottom (tails)
      this.coin = new THREE.Mesh(new THREE.CylinderGeometry(R, R, T, 40), [rim, face(true), face(false)]);
      this.coin.castShadow = true;
      this.coinHalf = T / 2;
      this.scene.add(this.coin);
    }
    const c = this.coin;
    c.visible = true;
    c.position.copy(from);
    const v = new THREE.Vector3(rand(-0.15, 0.15), 3.0, -sideSign('near') * 0.35);
    if (land) {
      // time in the air from this height, so it comes down where it was sent
      const t = (v.y + Math.sqrt(v.y * v.y + 2 * 9.81 * Math.max(0, from.y - this.coinHalf))) / 9.81;
      v.x = (land.x || 0) / t;
      v.z = (land.z || 0) / t;
    }
    this.coinState = {
      v, spin: 0, rate: 2 * Math.PI * rand(13, 16), heads: typeof heads === 'boolean' ? heads : null,
      landed: false, settleT: 0, yaw: rand(0, Math.PI * 2),
    };
  }
  coinPos() { return this.coin?.visible ? this.coin.position : null; }
  clearCoin() { if (this.coin) this.coin.visible = false; this.coinState = null; }
  updateCoin(dt) {
    const S = this.coinState, c = this.coin;
    if (!S || !c) return;
    if (!S.landed) {
      S.v.y -= 9.81 * dt;
      c.position.addScaledVector(S.v, dt);
      S.spin += S.rate * dt;
      if (c.position.y <= this.coinHalf + 0.004 && S.v.y < 0 && S.heads === null) {
        // the result is not here yet: it skips up off the court until it is
        c.position.y = this.coinHalf + 0.004;
        S.v.set(S.v.x * 0.3, Math.max(0.9, -S.v.y * 0.35), S.v.z * 0.3);
      } else if (c.position.y <= this.coinHalf + 0.004 && S.v.y < 0) {
        S.landed = true;
        c.position.y = this.coinHalf + 0.0005;
        // settle flat, face up as decided: heads is the cylinder's top
        const base = S.heads ? 0 : Math.PI;
        S.from = S.spin;
        S.to = base + Math.round((S.spin - base) / (2 * Math.PI)) * 2 * Math.PI;
      }
    } else {
      S.settleT += dt;
      const u = clamp(S.settleT / 0.45, 0, 1);
      // a little rattle as it falls flat
      S.spin = lerp(S.from, S.to, 1 - Math.pow(1 - u, 3)) + Math.sin(S.settleT * 38) * 0.12 * (1 - u);
      c.position.y = this.coinHalf + 0.0005 + Math.abs(Math.sin(S.settleT * 19)) * 0.01 * (1 - u);
    }
    c.rotation.set(S.spin, S.yaw, 0, 'YXZ');
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.post?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------ environment
  buildSky() {
    const rig = this.rig, q = this.quality;
    this.renderer.toneMappingExposure = rig.exposure;
    this.scene.fog = rig.fog ? new THREE.Fog(rig.fog[0], rig.fog[1], rig.fog[2]) : null;
    this.scene.background = rig.background ? new THREE.Color(rig.background) : null;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    if (rig.sky) {
      const sky = new Sky();
      sky.scale.setScalar(4500);
      sky.userData.noAO = true;
      const u = sky.material.uniforms, k = rig.sky;
      u.turbidity.value = k.turbidity;
      u.rayleigh.value = k.rayleigh;
      u.mieCoefficient.value = k.mie;
      u.mieDirectionalG.value = k.g;
      if (u.cloudCoverage) {
        u.cloudCoverage.value = k.clouds;
        u.cloudDensity.value = 0.45;
        u.cloudElevation.value = 0.55;
      }
      const sun = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - k.elev), THREE.MathUtils.degToRad(k.az));
      u.sunPosition.value.copy(sun);
      this.sky = sky;
      this.venue.add(sky);
      // image-based lighting from the same sky
      const envScene = new THREE.Scene();
      const envSky = new Sky();
      envSky.scale.setScalar(4500);
      const eu = envSky.material.uniforms;
      for (const key of Object.keys(u)) if (eu[key] && key !== 'sunPosition') eu[key].value = u[key].value;
      eu.sunPosition.value.copy(sun);
      eu.showSunDisc.value = 0;
      envScene.add(envSky);
      this.scene.environment = pmrem.fromScene(envScene, 0.04).texture;
      envSky.material.dispose();
      envSky.geometry.dispose();
    } else {
      const room = new RoomEnvironment();
      this.scene.environment = pmrem.fromScene(room, 0.04).texture;
      room.traverse?.((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
    }
    this.scene.environmentIntensity = rig.env;
    pmrem.dispose();

    const L = rig.light;
    const dir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - L.elev), THREE.MathUtils.degToRad(L.az));
    const sunLight = new THREE.DirectionalLight(L.color, L.intensity);
    sunLight.position.copy(dir).multiplyScalar(60);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(q.shadow, q.shadow);
    const sc = sunLight.shadow.camera;
    sc.left = -17; sc.right = 17; sc.top = 17; sc.bottom = -17; sc.near = 10; sc.far = 140;
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.025;
    sunLight.shadow.radius = 2.5;
    sunLight.target.position.set(0, 0, 1.5);
    this.venue.add(sunLight, sunLight.target);
    this.sun = sunLight;

    this.venue.add(new THREE.HemisphereLight(rig.hemi[0], rig.hemi[1], rig.hemi[2]));
  }

  buildGround() {
    const kind = this.look.ground;
    const gt = kind === 'grass' ? grassTexture() : groundTexture(kind);
    const grass = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 900),
      new THREE.MeshStandardMaterial({ color: kind === 'grass' ? GRASS : '#ffffff', map: gt, roughness: kind === 'floor' ? 0.55 : 1 }),
    );
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.02;
    grass.receiveShadow = true;
    this.venue.add(grass);
    if (kind === 'floor' || kind === 'roof') return;

    // concrete walkway ring around the facility
    const walk = new THREE.Mesh(
      new THREE.PlaneGeometry(PAD_X * 2 + 6, FENCE_NEAR - FENCE_FAR + 6),
      new THREE.MeshStandardMaterial({ color: '#b9b5ad', map: courtGrainTexture(), roughness: 0.95 }),
    );
    walk.rotation.x = -Math.PI / 2;
    walk.position.set(0, -0.01, (FENCE_NEAR + FENCE_FAR) / 2);
    walk.receiveShadow = true;
    this.venue.add(walk);
  }

  buildCourt(cx) {
    const grain = courtGrainTexture();
    const nrm = this.quality.trees < 0.5 ? null : courtNormalTexture();
    const mat = (color) => new THREE.MeshStandardMaterial({ color, map: grain, roughness: nrm ? 0.7 : 0.84, metalness: 0, normalMap: nrm, normalScale: new THREE.Vector2(0.45, 0.45) });
    const plane = (w, d, m, y, x = 0, z = 0) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m);
      p.rotation.x = -Math.PI / 2;
      p.position.set(cx + x, y, z);
      p.receiveShadow = true;
      this.venue.add(p);
      return p;
    };
    const [courtC, kitchenC, surroundC] = this.look.court;
    plane(FENCE_X * 2, FENCE_NEAR - FENCE_FAR, mat(surroundC), 0, 0, (FENCE_NEAR + FENCE_FAR) / 2);
    plane(COURT.halfW * 2, COURT.halfL * 2, mat(courtC), 0.001);
    plane(COURT.halfW * 2, COURT.nvz * 2, mat(kitchenC), 0.0015);

    const lm = new THREE.MeshStandardMaterial({ color: LINE, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 });
    (this.lineMats ||= []).push(lm);
    this.styleLines(lm);
    const W = COURT.lineW, hw = COURT.halfW, hl = COURT.halfL;
    const y = 0.003;
    for (const s of [-1, 1]) {
      plane(W, hl * 2, lm, y, s * (hw - W / 2), 0);
      plane(hw * 2, W, lm, y, 0, s * (hl - W / 2));
      plane(hw * 2, W, lm, y, 0, s * (COURT.nvz - W / 2));
      const len = hl - COURT.nvz;
      plane(W, len, lm, y, 0, s * (COURT.nvz + len / 2));
    }

    // scuffs, ball marks, chipped paint and debris over the whole pad
    const wear = this.quality.trees < 0.5 ? null : courtWearTexture(this.look.wear);
    if (wear) {
      const wm = new THREE.MeshStandardMaterial({
        map: wear, transparent: true, depthWrite: false, roughness: 0.84,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      });
      plane(FENCE_X * 2, FENCE_NEAR - FENCE_FAR, wm, 0.004, 0, (FENCE_NEAR + FENCE_FAR) / 2).renderOrder = -1;
    }
  }

  buildNet(cx) {
    const group = new THREE.Group();
    group.position.x = cx;
    const P = COURT.postX;
    // mesh
    const tex = netTexture();
    if (tex) {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set((2 * P) / 0.045, 1 / 0.045);
    }
    const geo = new THREE.PlaneGeometry(2 * P, 1, 64, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      pos.setY(i, pos.getY(i) > 0 ? netHeight(x) - 0.04 : 0.04);
    }
    geo.computeVertexNormals();
    const netMesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color: '#0c0f12', alphaMap: tex, transparent: true, opacity: tex ? 1 : 0.5,
      side: THREE.DoubleSide, depthWrite: false, roughness: 0.9,
    }));
    netMesh.renderOrder = 2;
    group.add(netMesh);
    // white tape along the top
    const tapeGeo = new THREE.BufferGeometry();
    const verts = [], idx = [];
    const N = 48;
    for (let i = 0; i <= N; i++) {
      const x = -P + (2 * P * i) / N, top = netHeight(x);
      verts.push(x, top + 0.008, 0, x, top - 0.045, 0);
      if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    tapeGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    tapeGeo.setIndex(idx);
    tapeGeo.computeVertexNormals();
    const tapeMat = new THREE.MeshStandardMaterial({ color: '#f2f2f0', roughness: 0.6, side: THREE.DoubleSide });
    for (const z of [-0.005, 0.005]) {
      const t = new THREE.Mesh(tapeGeo, tapeMat);
      t.position.z = z;
      t.castShadow = true;
      group.add(t);
    }
    const strap = new THREE.Mesh(new THREE.PlaneGeometry(0.05, COURT.netCenter - 0.04), tapeMat);
    strap.position.set(0, (COURT.netCenter - 0.04) / 2, 0.006);
    group.add(strap);
    // posts
    const postMat = new THREE.MeshStandardMaterial({ color: '#1f2a26', roughness: 0.4, metalness: 0.6 });
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.97, 16), postMat);
      post.position.set(s * P, 0.485, 0);
      post.castShadow = true;
      group.add(post);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), postMat);
      cap.position.set(s * P, 0.97, 0);
      group.add(cap);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.05, 20), postMat);
      base.position.set(s * P * 1.03, 0.025, 0);
      base.castShadow = true;
      group.add(base);
    }
    this.venue.add(group);
  }

  buildFences() {
    const postMat = new THREE.MeshStandardMaterial({ color: '#1e2a22', roughness: 0.5, metalness: 0.5 });
    const chain = chainLinkTexture();
    const H = 3.0;
    const fenceMat = (len) => {
      const t = chain ? chain.clone() : null;
      if (t) { t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(len / 0.06, H / 0.06); }
      return new THREE.MeshStandardMaterial({
        color: '#1b241f', alphaMap: t, transparent: true, opacity: t ? 0.9 : 0.25,
        side: THREE.DoubleSide, depthWrite: false, roughness: 0.7, metalness: 0.4,
      });
    };
    const wtex = this.look.screen ? windscreenTexture(this.look.screen) : null;
    const segment = (x0, z0, x1, z1, screen) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const ang = Math.atan2(z1 - z0, x1 - x0);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(len, H), fenceMat(len));
      mesh.position.set((x0 + x1) / 2, H / 2, (z0 + z1) / 2);
      mesh.rotation.y = -ang;
      mesh.renderOrder = 3;
      this.venue.add(mesh);
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, len, 8), postMat);
      rail.rotation.z = Math.PI / 2;
      rail.rotation.y = -ang;
      rail.position.set((x0 + x1) / 2, H, (z0 + z1) / 2);
      this.venue.add(rail);
      const n = Math.max(1, Math.round(len / 3));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, H, 10), postMat);
        p.position.set(lerp(x0, x1, t), H / 2, lerp(z0, z1, t));
        p.castShadow = true;
        this.venue.add(p);
      }
      if (screen) {
        if (!wtex) return;
        let t = null;
        if (wtex) { t = wtex.clone(); t.needsUpdate = true; t.wrapS = THREE.RepeatWrapping; t.repeat.set(len / 14.7, 1); }
        const ws = new THREE.Mesh(new THREE.PlaneGeometry(len, 1.9), new THREE.MeshStandardMaterial({
          color: t ? '#ffffff' : '#163b2b', map: t, roughness: 0.95, side: THREE.DoubleSide,
        }));
        ws.position.set((x0 + x1) / 2, 0.98, (z0 + z1) / 2 + (z0 < 0 ? 0.03 : -0.03));
        ws.rotation.y = -ang;
        ws.receiveShadow = true;
        this.venue.add(ws);
      }
    };
    segment(-PAD_X, FENCE_FAR, PAD_X, FENCE_FAR, true);
    segment(-PAD_X, FENCE_NEAR, PAD_X, FENCE_NEAR, false);
    for (const x of [-PAD_X, -FENCE_X, FENCE_X, PAD_X]) segment(x, FENCE_FAR, x, FENCE_NEAR, false);

    if (!this.look.poles) return;
    // light poles
    const poleMat = new THREE.MeshStandardMaterial({ color: '#4a5052', roughness: 0.5, metalness: 0.6 });
    const lampMat = new THREE.MeshStandardMaterial({ color: '#e9eef2', emissive: '#fffbe8', emissiveIntensity: Math.max(0.15, this.rig.lamps), roughness: 0.3 });
    for (const x of [-PAD_X, -FENCE_X, FENCE_X, PAD_X]) {
      for (const z of [FENCE_FAR - 0.3, 2.0]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 8.5, 10), poleMat);
        pole.position.set(x, 4.25, z);
        pole.castShadow = true;
        this.venue.add(pole);
        const head = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.18, 0.5, 2, 0.04), lampMat);
        head.position.set(x - Math.sign(x || 1) * 0.35, 8.45, z);
        head.rotation.z = Math.sign(x || 1) * 0.3;
        head.castShadow = true;
        this.venue.add(head);
      }
    }
  }

  buildProps() {
    const wood = new THREE.MeshStandardMaterial({ color: '#8a6440', roughness: 0.8 });
    const metal = new THREE.MeshStandardMaterial({ color: '#2c3235', roughness: 0.5, metalness: 0.6 });
    const bench = (x, z, rotY) => {
      const g = new THREE.Group();
      const seat = new THREE.Mesh(new RoundedBoxGeometry(1.8, 0.05, 0.4, 2, 0.015), wood);
      seat.position.y = 0.45;
      g.add(seat);
      const back = new THREE.Mesh(new RoundedBoxGeometry(1.8, 0.3, 0.04, 2, 0.012), wood);
      back.position.set(0, 0.75, -0.2);
      back.rotation.x = -0.12;
      g.add(back);
      for (const s of [-0.8, 0.8]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.45, 0.38), metal);
        leg.position.set(s, 0.225, 0);
        g.add(leg);
      }
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      this.venue.add(g);
    };
    this.benches = [[-6.75, -1.6, Math.PI / 2], [6.75, 1.6, -Math.PI / 2]];
    for (const [x, z, r] of this.benches) bench(x, z, r);
    // cooler and bags
    const cooler = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.38, 0.34, 2, 0.04),
      new THREE.MeshStandardMaterial({ color: '#c7362f', roughness: 0.5 }));
    cooler.position.set(-6.7, 0.19, 0.2);
    const lid = new THREE.Mesh(new RoundedBoxGeometry(0.52, 0.06, 0.36, 2, 0.02),
      new THREE.MeshStandardMaterial({ color: '#f2f2f2', roughness: 0.5 }));
    lid.position.set(-6.7, 0.41, 0.2);
    const bag = new THREE.Mesh(new RoundedBoxGeometry(0.75, 0.3, 0.3, 3, 0.1),
      new THREE.MeshStandardMaterial({ color: '#23324a', roughness: 0.85 }));
    bag.position.set(6.7, 0.15, -0.4);
    bag.rotation.y = 0.4;
    for (const m of [cooler, lid, bag]) { m.castShadow = true; m.receiveShadow = true; this.venue.add(m); }

    // scoreboard beside the net post
    const board = new THREE.Group();
    const frame = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.62, 0.08, 2, 0.02), metal);
    frame.position.y = 1.2;
    board.add(frame);
    for (const s of [-0.42, 0.42]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 8), metal);
      leg.position.set(s, 0.5, 0);
      board.add(leg);
    }
    this.scoreCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (this.scoreCanvas) {
      this.scoreCanvas.width = 512; this.scoreCanvas.height = 288;
      this.scoreTex = new THREE.CanvasTexture(this.scoreCanvas);
      this.scoreTex.colorSpace = THREE.SRGBColorSpace;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.56),
        new THREE.MeshStandardMaterial({ map: this.scoreTex, roughness: 0.6, emissive: '#ffffff', emissiveMap: this.scoreTex, emissiveIntensity: 0.25 }));
      face.position.set(0, 1.2, 0.045);
      board.add(face);
      this.drawScoreboard({ near: 0, far: 0 }, 'near');
    }
    board.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    board.position.set(-4.7, 0, 0.5);
    board.rotation.y = 0.35;
    this.venue.add(board);
  }

  drawScoreboard(score, server, doubles = false, serverNumber = 1) {
    this._score = score;
    this._server = server;
    if (!this.scoreCanvas) return;
    const g = this.scoreCanvas.getContext('2d');
    const w = 512, h = 288;
    g.fillStyle = '#0f1418';
    g.fillRect(0, 0, w, h);
    g.textAlign = 'center';
    g.font = `bold ${doubles ? 25 : 40}px Helvetica, Arial, sans-serif`;
    g.fillStyle = this.teamColors?.near || '#e2432a'; g.fillText(doubles ? (this.names?.nearTeam || 'YOU + PARTNER') : (this.names?.near || 'YOU'), w * 0.27, 62);
    g.fillStyle = this.teamColors?.far || '#14a39a'; g.fillText(doubles ? (this.names?.farTeam || 'OPPONENTS') : (this.names?.far || 'OPPONENTS'), w * 0.73, 62);
    g.fillStyle = '#f5f5f5';
    g.font = 'bold 150px Helvetica, Arial, sans-serif';
    g.fillText(String(score.near), w * 0.27, 225);
    g.fillText(String(score.far), w * 0.73, 225);
    g.fillStyle = '#d9f23a';
    const sx = server === 'near' ? w * 0.27 : w * 0.73;
    g.beginPath(); g.arc(sx, 262, 11, 0, Math.PI * 2); g.fill();
    if (doubles) {
      g.fillStyle = '#0f1418';
      g.font = 'bold 14px Helvetica, Arial, sans-serif';
      g.fillText(String(serverNumber), sx, 267);
    }
    g.fillStyle = '#2a3238';
    g.fillRect(w / 2 - 3, 20, 6, h - 40);
    this.scoreTex.needsUpdate = true;
  }

  buildTrees() {
    const density = this.look.trees * this.quality.trees;
    if (density > 0) {
      const spots = [];
      const blocked = (x, z) => Math.abs(x) < PAD_X + 5 && z > FENCE_FAR - 4 && z < FENCE_NEAR + 6;
      const onWater = (z) => this.look.water !== undefined && z < this.look.water - 2;
      const tryAdd = (x, z) => { if (!blocked(x, z) && !onWater(z) && Math.random() < density) spots.push([x, z]); };
      for (let i = 0; i < 70; i++) tryAdd(rand(-70, 70), rand(-24, -16) - Math.random() * Math.random() * 40);
      for (let i = 0; i < 90; i++) {
        const a = Math.random() * Math.PI * 2, r = (this.look.stands ? 52 : 38) + Math.random() * 85;
        tryAdd(Math.cos(a) * r, Math.sin(a) * r * 0.9 - 6);
      }
      if (spots.length) buildTrees(this.venue, spots);
    }
    if (!this.look.hedges || !this.quality.hedges) return;
    // clipped hedges outside the fences
    buildHedges(this.venue, [
      [0, FENCE_FAR - 1.3, PAD_X * 2 + 4, 1.2, 1.4],
      [-PAD_X - 1.3, 2, 1.2, FENCE_NEAR - FENCE_FAR, 1.4],
      [PAD_X + 1.3, 2, 1.2, FENCE_NEAR - FENCE_FAR, 1.4],
    ]);
  }

  buildBall() {
    const tex = ballTexture();
    this.ballMat = new THREE.MeshStandardMaterial({
      color: tex ? '#ffffff' : '#d8ee2b', map: tex, roughness: 0.45, emissive: '#4a5600', emissiveIntensity: 0.35,
    });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL.r, 24, 16), this.ballMat);
    this.ball.castShadow = true;
    this.scene.add(this.ball);
    const bt = blobTexture();
    this.ballBlob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: bt, color: bt ? '#ffffff' : '#000000', transparent: true, depthWrite: false,
    }));
    this.ballBlob.rotation.x = -Math.PI / 2;
    this.ballBlob.renderOrder = 1;
    this.scene.add(this.ballBlob);
    const streakGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
    streakGeo.translate(0, 0.5, 0);
    this.streak = new THREE.Mesh(streakGeo, new THREE.MeshBasicMaterial({
      color: '#e4f55c', transparent: true, opacity: 0.32, depthWrite: false,
    }));
    this.scene.add(this.streak);
  }

  // The Academy's ball machine on the far baseline (built on first use).
  showMachine(on) {
    if (on && !this.machine) {
      const g = new THREE.Group();
      const body = new THREE.MeshStandardMaterial({ color: '#2b3340', roughness: 0.55, metalness: 0.3 });
      const trim = new THREE.MeshStandardMaterial({ color: '#d9f23a', roughness: 0.5 });
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.5, 0.5), body);
      box.position.y = 0.42;
      const hopper = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.18, 0.32, 20, 1, true), new THREE.MeshStandardMaterial({ color: '#9fb0c2', transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
      hopper.position.y = 0.83;
      const balls = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), trim);
      balls.position.y = 0.78;
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.34, 14), body);
      tube.rotation.x = Math.PI / 2 - 0.35;
      tube.position.set(0, 0.62, 0.3);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.57, 0.06, 0.51), trim);
      stripe.position.y = 0.5;
      for (const sx of [-0.22, 0.22]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 16), body);
        w.rotation.z = Math.PI / 2;
        w.position.set(sx * 1.25, 0.09, -0.12);
        g.add(w);
      }
      g.add(box, hopper, balls, tube, stripe);
      g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
      g.position.set(0, 0, -(COURT.halfL + 0.55));
      this.scene.add(g);
      this.machine = g;
    }
    if (this.machine) this.machine.visible = !!on;
  }

  // Hard-hit balls leave a short glowing ribbon (yellow, then orange-hot past ~45 mph).
  buildTrail() {
    const N = this.trailN = 18;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 2 * 4), 4));
    const idx = [];
    for (let i = 0; i < N - 1; i++) { const a = 2 * i; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setIndex(idx);
    this.trail = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }));
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 6;
    this.trail.visible = false;
    this.scene.add(this.trail);
    this.trailPts = [];
    this.trailHeat = 0;
  }

  updateTrail(dt, speed, bp) {
    if (!this.trail) this.buildTrail();
    const pts = this.trailPts, N = this.trailN;
    const hot = this.ball.visible && speed > 13 && speed < 60;
    this.trailHeat = hot ? Math.min(1, this.trailHeat + dt * 12) : Math.max(0, this.trailHeat - dt * 5);
    if (hot) {
      const v = pts.length >= N ? pts.pop() : new THREE.Vector3();
      pts.unshift(v.copy(bp));
      this.trailColor = speed > 20 ? [1, 0.45, 0.15] : [0.85, 0.95, 0.25];
    } else if (pts.length) pts.pop();
    const show = this.trailHeat > 0.01 && pts.length > 2;
    this.trail.visible = show;
    if (!show) return;
    const pos = this.trail.geometry.attributes.position, col = this.trail.geometry.attributes.color;
    const cam = this.camera.position, side = this._tSide || (this._tSide = new THREE.Vector3()), d = this._tDir || (this._tDir = new THREE.Vector3());
    const [r, g, b] = this.trailColor || [1, 1, 0.3];
    for (let i = 0; i < N; i++) {
      const p = pts[Math.min(i, pts.length - 1)], q = pts[Math.min(i + 1, pts.length - 1)];
      d.subVectors(p, q);
      if (d.lengthSq() < 1e-8) d.set(0, 0, 1);
      side.subVectors(cam, p).cross(d).normalize();
      const t = i / (N - 1), w = BALL.r * 1.3 * (1 - t);
      pos.setXYZ(2 * i, p.x + side.x * w, p.y + side.y * w, p.z + side.z * w);
      pos.setXYZ(2 * i + 1, p.x - side.x * w, p.y - side.y * w, p.z - side.z * w);
      const a = (1 - t) * (1 - t) * 0.85 * this.trailHeat * (i < pts.length ? 1 : 0);
      col.setXYZW(2 * i, r, g, b, a);
      col.setXYZW(2 * i + 1, r, g, b, a);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  buildOverlays() {
    const ringMat = new THREE.MeshBasicMaterial({ color: '#ffe14d', transparent: true, opacity: 0.9, depthWrite: false });
    this.reticle = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.29, 48), ringMat);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.045, 20), ringMat);
    for (const m of [ring, dot]) { m.rotation.x = -Math.PI / 2; m.renderOrder = 4; this.reticle.add(m); }
    // power arc: fills clockwise from 12 o'clock while you hold
    const track = new THREE.Mesh(new THREE.RingGeometry(0.33, 0.39, 64), new THREE.MeshBasicMaterial({
      color: '#0a1018', transparent: true, opacity: 0.35, depthWrite: false,
    }));
    this.powerArc = new THREE.Mesh(
      new THREE.RingGeometry(0.33, 0.39, 64, 1, Math.PI / 2, -Math.PI * 2),
      new THREE.MeshBasicMaterial({ color: '#7dffa0', transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }),
    );
    for (const m of [track, this.powerArc]) { m.rotation.x = -Math.PI / 2; m.renderOrder = 5; this.reticle.add(m); }
    this.powerTrack = track;
    this.reticle.position.y = 0.006;
    this.scene.add(this.reticle);

    this.box = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      color: '#ffe14d', transparent: true, opacity: 0.16, depthWrite: false,
    }));
    this.box.rotation.x = -Math.PI / 2;
    this.box.renderOrder = 3;
    this.box.add(new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1)),
      new THREE.LineBasicMaterial({ color: '#ffe14d', transparent: true, opacity: 0.85, depthWrite: false }),
    ));
    this.scene.add(this.box);

    this.markGeo = new THREE.CircleGeometry(0.05, 20);
    this.markGeo.rotateX(-Math.PI / 2);
    this.markRingGeo = new THREE.RingGeometry(0.12, 0.15, 36);
    this.markRingGeo.rotateX(-Math.PI / 2);

    // assist: where the incoming ball will land
    this.landMark = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.2, 40), new THREE.MeshBasicMaterial({
      color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false,
    }));
    this.landMark.rotation.x = -Math.PI / 2;
    this.landMark.renderOrder = 4;
    this.landMark.visible = false;
    this.scene.add(this.landMark);
  }

  addMark(x, z, out) {
    const mat = new THREE.MeshBasicMaterial({ color: out ? '#ff4d3d' : '#ffffff', transparent: true, opacity: 0.55, depthWrite: false });
    const m = new THREE.Mesh(this.markGeo, mat);
    m.position.set(x, 0.005, z);
    m.scale.set(1, 1, 1.6);
    m.renderOrder = 3;
    this.scene.add(m);
    const entry = { m, ring: null, life: out ? 4 : 2.2, max: out ? 4 : 2.2 };
    if (out) {
      entry.ring = new THREE.Mesh(this.markRingGeo, mat);
      entry.ring.position.copy(m.position);
      this.scene.add(entry.ring);
    }
    this.marks.push(entry);
  }

  clearMarks() {
    for (const e of this.marks) { this.scene.remove(e.m); if (e.ring) this.scene.remove(e.ring); e.m.material.dispose(); }
    this.marks.length = 0;
  }

  setCameraMode(mode) { this.camMode = mode; }
  setViewSide(side) { this.viewSide = side; }

  cycleCamera() {
    const order = ['broadcast', 'player', 'high'];
    this.playCam = order[(order.indexOf(this.playCam) + 1) % order.length];
    return { broadcast: 'BROADCAST CAMERA', player: 'PLAYER CAMERA', high: 'HIGH CAMERA' }[this.playCam];
  }

  syncBall(b) { this.ball.position.set(b.px, b.py, b.pz); }

  // World point to CSS pixels (for HUD bits that follow something on court).
  toScreen(x, y, z, out = {}) {
    const v = this._ts || (this._ts = new THREE.Vector3());
    v.set(x, y, z).project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    out.x = r.left + ((v.x + 1) / 2) * r.width;
    out.y = r.top + ((1 - v.y) / 2) * r.height;
    out.behind = v.z > 1;
    return out;
  }

  aimFromScreen(nx, ny, out) {
    this.raycaster.setFromCamera({ x: nx, y: ny }, this.camera);
    const p = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, p)) { out.x = p.x; out.z = p.z; return true; }
    return false;
  }

  // ------------------------------------------------------------------ per frame
  // Manual timing: a ring around the ball closes in on it; press as it touches the ball.
  updateTimingRing(game, bp) {
    const v = game && game.match && game.state !== 'replay' ? game.timingRing?.() : null;
    if (!v) { if (this.ring) this.ring.visible = false; return; }
    if (!this.ring) {
      this.ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthTest: false, depthWrite: false }));
      this.ring.renderOrder = 20;
      this.scene.add(this.ring);
    }
    const r = this.ring;
    r.visible = true;
    r.position.copy(bp);
    r.quaternion.copy(this.camera.quaternion);
    const k = Math.max(0, v.dt);
    r.scale.setScalar(BALL.r * 1.6 + k * 1.1);
    const near = Math.abs(v.dt) < 0.035 * (v.w || 1);
    r.material.color.set(near ? 0x7dffa0 : v.dt < 0 ? 0xff8a65 : 0xffffff);
    r.material.opacity = near ? 1 : clamp(0.9 - k, 0.35, 0.9);
  }

  update(dt, game) {
    this.t += dt;
    if (this.sky) this.sky.material.uniforms.time.value = this.t;
    const replay = game && game.state === 'replay';

    // ball
    if (game && game.match && !replay) this.ball.position.set(game.ball.px, game.ball.py, game.ball.pz);
    const bp = this.ball.position;
    this.ball.visible = !!(game && game.match) && !game.ballHidden;
    this.updateTimingRing(game, bp);
    const d = bp.distanceTo(this.prevBall);
    this.streak.visible = this.ball.visible && d > 0.12 && d < 1.2;
    if (this.streak.visible) {
      this._dir.subVectors(this.prevBall, bp).normalize();
      this.streak.position.copy(bp);
      this.streak.quaternion.setFromUnitVectors(this._up, this._dir);
      this.streak.scale.set(BALL.r * 0.8, d, BALL.r * 0.8);
    }
    // spin the mesh about the real spin axis (capped so it doesn't strobe)
    if (game && game.match && !replay) {
      const b = game.ball;
      const w = Math.hypot(b.wx, b.wy, b.wz);
      if (w > 1e-3) {
        this._spinAxis.set(b.wx / w, b.wy / w, b.wz / w);
        this._spinQ.setFromAxisAngle(this._spinAxis, Math.min(w, 22) * dt);
        this.ball.quaternion.premultiply(this._spinQ);
      }
    }
    this.updateTrail(dt, dt > 0 ? d / dt : 0, bp);
    this.updateCoin(dt);
    this.umpire?.tick(dt);
    // the crowd lives in the venue: a turned venue sees the ball turned too
    const crowdBall = this.venueFlipped ? this._bpVenue.set(-bp.x, bp.y, -bp.z) : bp;
    this.crowd?.update(dt, game?.match && this.ball.visible ? crowdBall : null);
    this.prevBall.copy(bp);
    this.ballBlob.visible = this.ball.visible;
    this.ballBlob.position.set(bp.x, 0.004, bp.z);
    const hb = clamp(bp.y, 0, 3);
    this.ballBlob.scale.setScalar(0.12 + hb * 0.05);
    this.ballBlob.material.opacity = clamp(0.85 - hb * 0.3, 0.1, 0.85);

    // marks
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const e = this.marks[i];
      e.life -= dt;
      e.m.material.opacity = 0.55 * clamp(e.life / e.max, 0, 1);
      if (e.life <= 0) {
        this.scene.remove(e.m);
        if (e.ring) this.scene.remove(e.ring);
        e.m.material.dispose();
        this.marks.splice(i, 1);
      }
    }

    // aiming
    const human = game && game.match && game.humanControlled;
    const st = game && game.state;
    const side = game?.localSide || 'near';
    const localAthlete = game?.athleteOf(side);
    const charge = human && !replay ? game.chargeView() : null;
    const aimVisible = human && !replay && (charge ||
      game.humanServing(side) || (st === 'serving' && game.match.server === side) ||
      (st === 'rally' && (game.ref.lastHitter !== side || (localAthlete.swing && !localAthlete.swing.hit))));
    this.reticle.visible = !!aimVisible;
    if (aimVisible) {
      const a = game.clampAim(game.aim, side);
      this.reticle.position.x = a.x;
      this.reticle.position.z = a.z;
      const s = 1 + Math.sin(this.t * 6) * 0.06;
      this.reticle.scale.set(s, 1, s);
      const p = charge && charge.active ? charge.power : 0;
      this.powerArc.visible = p > 0.005;
      this.powerTrack.visible = !!charge;
      this.powerArc.geometry.setDrawRange(0, Math.round(p * 64) * 6);
      this.powerArc.material.color.set(p < 0.35 ? '#7dffa0' : p < 0.7 ? '#ffe14d' : '#ff7a4a');
    }
    const showBox = game && game.match && !replay && (st === 'preServe' || st === 'serving' || (st === 'dead' && game.between?.phase === 'routine'));
    this.box.visible = !!showBox;
    if (showBox) {
      const bx = -game.match.serverX();
      const recvSgn = game.match.receiver === 'near' ? 1 : -1;
      const len = COURT.halfL - COURT.nvz;
      this.box.scale.set(COURT.halfW, len, 1);
      this.box.position.set(bx * COURT.halfW / 2, 0.004, recvSgn * (COURT.nvz + len / 2));
      this.box.material.opacity = 0.13 + Math.sin(this.t * 4) * 0.05;
    }
    const land = human && !replay && game.landing;
    this.landMark.visible = !!land;
    if (land) {
      this.landMark.position.set(land.x, 0.007, land.z);
      const s = 1 + Math.sin(this.t * 10) * 0.08;
      this.landMark.scale.set(s, s, 1);
      this.landMark.material.color.set(land.out ? '#ff5a4a' : '#ffffff');
      this.landMark.material.opacity = land.out ? 0.8 : 0.55;
    }

    this.updateCamera(dt, game);
    this.post.render(dt);
  }

  // A short punch on a big hit: the camera jolts toward the court and settles.
  kick(amount = 0.5) { this.kickAmt = Math.max(this.kickAmt || 0, amount); this.kickT = 0; }

  updateCamera(dt, game) {
    const cam = this.camera;
    if (this._kickOff) { cam.position.sub(this._kickOff); this._kickOff = null; }
    const k = 1 - Math.exp(-dt * 3);
    const pos = this._camPos, look = this._camLookT;
    let fov = 40;
    const live = !!(game && game.match) && this.camMode !== 'menu';
    const shot = !live ? null : this.camMode === 'replay' ? game.replayShot : game.shot;
    const sid = this.debugCam ? 'debug' : !live ? 'menu' : shot ? shot.id : 'play';
    // hard cuts between shots, like a TV director (but fly in from the menu)
    const cut = sid !== this._sid && this._sid !== 'menu' && this._sid !== undefined;
    this._sid = sid;
    if (this.debugCam) {
      cam.position.copy(this.debugCam.pos);
      this.camLook.copy(this.debugCam.look);
      fov = this.debugCam.fov || 40;
    } else if (!live) {
      // slow cinematic orbit inside the fence; court framed right of the menu
      const a = this.t * 0.045 + 0.5;
      pos.set(Math.sin(a) * 5.7, 2.5 + Math.sin(this.t * 0.13) * 0.5, Math.cos(a) * 10.4);
      look.set(Math.sin(a) * 0.8, 0.75, Math.cos(a) * 0.6);
      fov = 50;
      cam.position.copy(pos);
      this.camLook.copy(look);
    } else if (shot) {
      fov = this.shotCamera(shot, game, dt, cut);
    } else {
      const sign = sideSign(this.viewSide);
      const p = game.athleteOf(this.viewSide).pos;
      if (this.playCam === 'player') {
        pos.set(p.x * 0.8, 2.3, p.z + sign * 4.4);
        look.set(p.x * 0.35, 0.85, p.z - sign * 9);
        fov = 54;
      } else if (this.playCam === 'high') {
        pos.set(p.x * 0.15, 11.5, sign * 13.2);
        look.set(0, 0, -sign * 0.4);
        fov = 42;
      } else {
        pos.set(clamp(p.x * 0.25, -1.2, 1.2), 5.6, sign * (15.3 + Math.max(0, p.z * sign - 7.4) * 0.9));
        look.set(p.x * 0.12, 0.3, -sign * 0.8);
        fov = 37;
      }
      if (cut) {
        cam.position.copy(pos);
        this.camLook.copy(look);
      } else {
        cam.position.lerp(pos, k);
        this.camLook.lerp(look, k);
      }
    }
    // shallow focus on the director's long-lens shots
    const dc = this.debugCam;
    if (dc?.dof) this.post.setDof(dc.dof[0], dc.dof[1]);
    else this.post.setDof(this.dofFocus, shot && !dc ? this.dofAperture : 0);
    const menu = !this.debugCam && !live;
    if (menu !== this._offset) {
      this._offset = menu;
      if (!menu) cam.clearViewOffset();
    }
    if (menu) {
      const w = window.innerWidth, h = window.innerHeight;
      cam.setViewOffset(w, h, w > 900 ? -w * 0.17 : 0, 0, w, h);
    }
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = menu || shot || cut || this.debugCam ? fov : cam.fov + (fov - cam.fov) * k;
      cam.updateProjectionMatrix();
    }
    cam.lookAt(this.camLook);
    if (this.kickAmt > 0.002 && !this.debugCam && live) {
      this.kickT += dt;
      const a = this.kickAmt * Math.exp(-this.kickT * 16);
      const off = this._kickV || (this._kickV = new THREE.Vector3());
      cam.getWorldDirection(off).multiplyScalar(a * 0.22);
      off.x += Math.sin(this.kickT * 95) * a * 0.035;
      off.y += Math.cos(this.kickT * 80) * a * 0.03;
      cam.position.add(off);
      this._kickOff = off;
      if (a < 0.002) this.kickAmt = 0;
    }
  }

  // The director's shots between points and in replays.
  shotCamera(shot, game, dt, cut) {
    const cam = this.camera, pos = this._camPos, look = this._camLookT;
    const follow = (rate) => {
      if (cut) this.camLook.copy(look); else this.camLook.lerp(look, 1 - Math.exp(-dt * rate));
    };
    if (shot.kind === 'closeup') {
      // long lens from courtside on the point's winner; the operator stays
      // put and pans and zooms to keep head and shoulders in frame
      const a = game.athleteOf(shot.side), head = a.parts.head.position;
      if (!shot.pos) {
        const side = head.x > 0 ? -1 : 1;
        shot.pos = new THREE.Vector3(
          clamp(head.x + a.fwd.x * 4.4 + side * 1.3, -6.9, 6.9), 2.1, clamp(head.z + a.fwd.z * 4.4, -11.2, 15));
      }
      cam.position.copy(shot.pos);
      // a little above eye level, looking down: the court and fence behind them, not a burnt-out sky
      look.set(head.x, head.y - 0.35, head.z);
      follow(6);
      const d = cam.position.distanceTo(this.camLook);
      this.dofFocus = d;
      this.dofAperture = 0.022;
      return THREE.MathUtils.radToDeg(2 * Math.atan(0.68 / d));
    }
    if (shot.kind === 'toss') {
      // courtside at the net, then down on the coin once it lands
      const S = this.coinState, c = this.coin;
      if (S?.landed && S.settleT > 0.05) {
        if (!shot.down) { shot.down = true; cut = true; }
        cam.position.set(c.position.x + 0.3, 0.5, c.position.z + 0.22);
        look.copy(c.position);
        if (cut) this.camLook.copy(look); else this.camLook.lerp(look, 1 - Math.exp(-dt * 8));
        this.dofFocus = cam.position.distanceTo(c.position);
        this.dofAperture = 0.008;
        return 16;
      }
      // from the middle of the court, looking out at both players and the umpire's chair behind them
      // (it stood at a fixed spot just behind the near player, whose back filled the frame at the chair)
      const n = game.near.pos, f = game.far.pos, gx = (n.x + f.x) / 2, gz = (n.z + f.z) / 2, out = gx >= 0 ? 1 : -1;
      cam.position.set(gx - out * 3.6, 1.5, gz + 2.3);
      if (S && c) look.set(gx * 0.6 + c.position.x * 0.4, Math.max(1.05, c.position.y * 0.7), gz * 0.6 + c.position.z * 0.4);
      else look.set(gx, 1.1, gz);
      follow(5);
      this.dofFocus = cam.position.distanceTo(this.camLook);
      this.dofAperture = 0.01;
      return 36;
    }
    if (shot.kind === 'bench') {
      // a timeout: wide on your team resting by its bench at the sideline
      const s = sideSign(shot.side || 'near');
      cam.position.set(s * 0.8, 1.9, s * 8.6);
      look.set(s * 5.0, 1.0, s * 3.4);
      follow(3);
      this.dofFocus = cam.position.distanceTo(this.camLook);
      this.dofAperture = 0.006;
      return 40;
    }
    if (shot.kind === 'net') {
      // side-on at the net for the paddle tap, zooming in as they arrive
      // from the sideline away from the umpire's chair (from his side the camera stood right behind him)
      const n = game.near.pos, f = game.far.pos, away = this.umpire?.flipped ? 1 : -1;
      cam.position.set(away * 5.4, 1.45, 0.5);
      look.set((n.x + f.x) / 2, 1.0, (n.z + f.z) / 2);
      follow(3);
      const d = cam.position.distanceTo(this.camLook);
      const half = Math.max(1.15, (Math.abs(n.z - f.z) / 2 + 0.9) / cam.aspect);
      this.dofFocus = d;
      this.dofAperture = 0.012;
      return clamp(THREE.MathUtils.radToDeg(2 * Math.atan(half / d)), 18, 70);
    }
    // replays follow the ball from one of a few angles
    const b = this.ball.position;
    let fov;
    if (shot.angle === 'reverse') {
      // high behind the far baseline, looking back at your side
      pos.set(clamp(b.x * 0.3, -2.5, 2.5), 3.4, -11.2);
      look.set(b.x * 0.6, 0.6 + b.y * 0.35, clamp(b.z, -6, 8) * 0.8 + 1.2);
      fov = 34;
    } else if (shot.angle === 'follow') {
      // close behind your player's shoulder: the footwork and the swing
      const p = game.near.pos;
      pos.set(p.x * 0.85 + 0.7, 1.45, p.z + 2.7);
      look.set(b.x * 0.5 + p.x * 0.5, 0.75 + b.y * 0.25, (b.z + p.z) * 0.5 - 1.5);
      fov = 46;
    } else if (shot.angle === 'court') {
      // court level at the net post: feet, lunges and dives
      pos.set(COURT.postX + 0.5, 0.32, 0.6);
      look.set(b.x * 0.6, 0.45 + b.y * 0.2, b.z * 0.85);
      fov = 44;
    } else if (shot.angle === 'low') {
      // low behind your baseline corner
      pos.set(2.6, 0.75, 10.2);
      look.set(b.x * 0.7, 0.55 + b.y * 0.4, b.z * 0.9 - 1.0);
      fov = 36;
    } else {
      pos.set(6.3, 1.85, clamp(b.z * 0.55, -5.2, 5.2));
      look.set(b.x * 0.4, 0.6 + b.y * 0.3, b.z * 0.9);
      fov = 40;
    }
    if (cut) cam.position.copy(pos); else cam.position.lerp(pos, 1 - Math.exp(-dt * 2.2));
    follow(4);
    this.dofFocus = cam.position.distanceTo(this.camLook);
    this.dofAperture = 0.006;
    return fov;
  }
}
