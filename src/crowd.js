// People around the court: spectators on benches, at the fence and in the
// stands and players rallying on the neighbouring courts (the umpire is a
// character of his own, world.js Umpire). All of them are one set of instanced body parts (a handful of draw
// calls however many people there are) posed every frame. Purely for show:
// nothing here touches the match or its random numbers.
import * as THREE from 'three';
import { COURT, PACE } from './constants.js';

const SKINS = ['#f1c7a6', '#e0ac85', '#c68b62', '#a9714b', '#7d4f33', '#5a3726'];
const HAIRS = ['#16100c', '#2a1c14', '#4a3020', '#7a5232', '#b98a4e', '#d8c08a', '#8a8a8a', '#a33a22'];
const SHIRTS = ['#e2432a', '#1e66f5', '#f2f2f2', '#20262e', '#3b8f5a', '#f2c14e', '#7a4fd6', '#ff7aa8', '#13a39a', '#ff8a3c', '#9fb3c8', '#c7362f'];
const SHORTS = ['#1c2433', '#20262e', '#f2f2f2', '#5a6470', '#2c3e66', '#6b5a48', '#111111'];
const PICK = (a) => a[(Math.random() * a.length) | 0];
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Body part ids and their instanced geometry (built pointing down -y from the joint).
const PARTS = ['torso', 'head', 'hair', 'thighL', 'thighR', 'shinL', 'shinR', 'shoeL', 'shoeR', 'armL', 'armR', 'paddle'];

function geometries() {
  // hips, waist, chest, shoulders and neck, from the hip joint up
  const torso = new THREE.LatheGeometry([[0.001, -0.03], [0.115, -0.01], [0.13, 0.08], [0.118, 0.2], [0.14, 0.33], [0.155, 0.43], [0.14, 0.5], [0.075, 0.555], [0.05, 0.6], [0.001, 0.61]]
    .map(([r, y]) => new THREE.Vector2(r, y)), 12);
  torso.scale(1, 1, 0.66);
  const head = new THREE.SphereGeometry(0.1, 12, 10);
  head.scale(0.9, 1.05, 1);
  const hair = new THREE.SphereGeometry(0.106, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
  hair.scale(0.92, 1.05, 1.02);
  hair.translate(0, 0.012, -0.008);
  const thigh = new THREE.CapsuleGeometry(0.068, 0.32, 3, 8);
  thigh.translate(0, -0.22, 0);
  const shin = new THREE.CapsuleGeometry(0.05, 0.4, 3, 8);
  shin.translate(0, -0.24, 0);
  const arm = new THREE.CapsuleGeometry(0.04, 0.52, 3, 8);
  arm.translate(0, -0.3, 0);
  const shoe = new THREE.BoxGeometry(0.095, 0.07, 0.26);
  shoe.translate(0, -0.47, 0.05);
  const paddle = new THREE.BoxGeometry(0.19, 0.27, 0.014);
  paddle.translate(0, -0.6, 0.04);
  return { torso, head, hair, thighL: thigh, thighR: thigh, shinL: shin, shinR: shin, shoeL: shoe, shoeR: shoe, armL: arm, armR: arm, paddle };
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _o = new THREE.Vector3(), _c = new THREE.Color(), _sc = new THREE.Vector3();
const _hp = new THREE.Vector3(), _lq = new THREE.Quaternion(), _hq = new THREE.Quaternion(), _lim = new THREE.Quaternion(), _lim2 = new THREE.Quaternion();
const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

export class Crowd {
  constructor(venue, { shadows = true, max = 400 } = {}) {
    this.venue = venue;
    this.shadows = shadows;
    this.max = max;
    this.people = [];
    this.courts = [];
    this.cheer = 0;     // 0..1: clapping after a point
    this.stand = 0;     // 0..1: on their feet for a big one
    this.t = 0;
  }

  // pose: 'sit' (seatY), 'stand', 'stands' (seated in a stand: no legs drawn), 'play', 'umpire'
  add(p) {
    if (this.people.length >= this.max) return null;
    const person = {
      x: p.x, z: p.z, y: p.y || 0, rot: p.rot || 0, pose: p.pose || 'stand', seatY: p.seatY ?? 0.45,
      s: p.scale || rnd(0.93, 1.07), phase: Math.random() * 100, lean: rnd(-0.06, 0.1),
      skin: p.skin || PICK(SKINS), hair: p.hair || PICK(HAIRS), shirt: p.shirt || PICK(SHIRTS), shorts: p.shorts || PICK(SHORTS),
      bald: Math.random() < 0.08, cap: p.cap ?? Math.random() < 0.25, capColor: PICK(SHIRTS),
      // how much this one gets into it
      fan: rnd(0.3, 1), late: rnd(0, 0.35), paddle: p.pose === 'play',
      // live state
      headYaw: 0, swing: -1, swingHand: 1, armUp: 0, clap: 0, rise: 0,
    };
    this.people.push(person);
    return person;
  }

  build() {
    const G = geometries();
    const n = Math.max(1, this.people.length);
    this.mesh = {};
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82 });
    for (const id of PARTS) {
      const m = new THREE.InstancedMesh(G[id], id === 'paddle' ? new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 }) : mat, n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.castShadow = this.shadows && id !== 'hair';
      m.receiveShadow = false;
      m.frustumCulled = false;
      this.mesh[id] = m;
      this.venue.add(m);
    }
    this.people.forEach((p, i) => {
      const col = (id, c) => this.mesh[id].setColorAt(i, _c.set(c));
      col('torso', p.shirt);
      col('head', p.skin);
      col('hair', p.cap ? p.capColor : p.hair);
      col('thighL', p.shorts); col('thighR', p.shorts);
      col('shinL', p.skin); col('shinR', p.skin);
      const shoe = PICK(['#f4f4f0', '#f4f4f0', '#20262e', '#9fb3c8']);
      col('shoeL', shoe); col('shoeR', shoe);
      col('armL', p.skin); col('armR', p.skin);
      col('paddle', PICK(['#d9f23a', '#1e66f5', '#e2432a', '#20262e', '#ff7aa8']));
    });
    for (const id of PARTS) if (this.mesh[id].instanceColor) this.mesh[id].instanceColor.needsUpdate = true;
    for (const c of this.courts) this.venue.add(c.ball);
  }

  // A rally on a neighbouring court: 2 (singles) or 4 (doubles) players.
  addCourt(cx, doubles) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.037, 10, 8), new THREE.MeshStandardMaterial({ color: '#d8ee2b', roughness: 0.5 }));
    ball.visible = false;
    const players = [];
    for (const side of [1, -1]) {
      for (let k = 0; k < (doubles ? 2 : 1); k++) {
        const x = cx + (doubles ? (k ? -1.4 : 1.4) : 0);
        const p = this.add({ x, z: side * 5.6, rot: side > 0 ? Math.PI : 0, pose: 'play' });
        if (!p) continue;
        Object.assign(p, { side, cx, homeX: x, homeZ: side * (doubles ? 2.6 : 4.8), tx: x, tz: side * 5.6 });
        players.push(p);
      }
    }
    const c = { cx, ball, players, doubles, state: 'gap', t: rnd(0.5, 3), shots: 0 };
    this.courts.push(c);
    return c;
  }

  // After every point: everyone claps; a long rally or a match point brings them up.
  react(big = false) {
    this.cheer = 1;
    if (big) this.stand = 1;
  }

  update(dt, ballPos) {
    if (!this.mesh) return;
    this.t += dt;
    this.cheer = Math.max(0, this.cheer - dt / 2.4);
    this.stand = Math.max(0, this.stand - dt / 3.2);
    for (const c of this.courts) this.updateCourt(c, dt);
    // seated crowds move slowly: half of them are posed each frame
    this.frame = (this.frame || 0) + 1;
    this.people.forEach((p, i) => { if (p.pose !== 'stands' || (i + this.frame) % 2 === 0) this.pose(p, i, p.pose === 'stands' ? dt * 2 : dt, ballPos); });
    for (const id of PARTS) this.mesh[id].instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------- side courts
  updateCourt(c, dt) {
    c.t -= dt;
    const B = c.ball;
    if (c.state === 'gap') {
      B.visible = false;
      for (const p of c.players) { p.tx = p.homeX; p.tz = p.side * (c.doubles ? 5.8 : 6.0); }
      if (c.t <= 0) {
        // a serve from one baseline
        const from = c.players[(Math.random() * c.players.length) | 0];
        c.shots = 0;
        c.maxShots = 3 + ((Math.random() * 12) | 0);
        this.courtShot(c, from);
      }
      return;
    }
    // flight: a parabola to the landing point, then one bounce towards the receiver
    const f = c.flight;
    f.t += dt;
    const u = f.t / f.dur;
    if (u < 1) {
      B.position.set(f.x0 + (f.x1 - f.x0) * u, f.y0 + (f.y1 - f.y0) * u + f.h * 4 * u * (1 - u), f.z0 + (f.z1 - f.z0) * u);
    } else {
      // bounced: carry on to the receiver's paddle
      const v = (f.t - f.dur) / f.dur2;
      B.position.set(f.x1 + (f.x2 - f.x1) * v, 0.04 + 0.72 * 4 * v * (1 - v) * 0.9, f.z1 + (f.z2 - f.z1) * v);
      if (v >= 1) {
        c.shots++;
        if (c.shots >= c.maxShots) { c.state = 'gap'; c.t = rnd(3, 6); return; }
        this.courtShot(c, f.to);
      }
    }
    B.visible = true;
    // the receiver shuffles to where it's going
    const to = f.to;
    to.tx = clamp(f.x2, c.cx - 3.2, c.cx + 3.2);
    to.tz = to.side * (c.doubles ? Math.abs(f.z2) : Math.max(1.9, Math.abs(f.z2)));
    if (f.t >= f.dur + f.dur2 - 0.28 && to.swing < 0) { to.swing = 0; to.swingHand = f.x2 > to.x ? -1 : 1; }
  }

  courtShot(c, from) {
    const opp = c.players.filter((p) => p.side !== from.side);
    const to = opp[(Math.random() * opp.length) | 0] || from;
    const dink = c.doubles && c.shots > 2 && Math.random() < 0.6;
    const x1 = c.cx + rnd(-2.6, 2.6), z1 = to.side * (dink ? rnd(0.6, 2.0) : rnd(3.2, 6.3));
    const z2 = to.side * (dink ? rnd(2.2, 2.8) : Math.min(7, Math.abs(z1) + rnd(0.8, 1.6)));
    c.flight = {
      t: 0, x0: from.x, y0: 0.85, z0: from.z, x1, y1: 0.04, z1, h: dink ? 0.55 : rnd(0.8, 1.6),
      dur: (dink ? 1.15 : rnd(0.75, 1.05)) / PACE, x2: x1 + (x1 - from.x) * 0.25, z2, dur2: (dink ? 0.5 : 0.42) / PACE, to,
    };
    c.state = 'live';
    from.swing = 0;
    from.swingHand = 1;
  }

  // ---------------------------------------------------------------- posing
  pose(p, i, dt, ball) {
    const t = this.t + p.phase, s = p.s;
    // players move toward their target; everyone else stays put
    if (p.pose === 'play') {
      const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz);
      const step = Math.min(d, 3.4 * PACE * dt);
      if (d > 1e-3) { p.x += (dx / d) * step; p.z += (dz / d) * step; }
      p.moving = d > 0.05;
      if (p.swing >= 0) { p.swing += dt / 0.42; if (p.swing > 1) p.swing = -1; }
    }
    const cheer = Math.max(0, this.cheer - p.late) * p.fan;
    const rise = p.pose === 'sit' || p.pose === 'stands' ? Math.max(0, this.stand - p.late * 0.5) * (p.fan > 0.5 ? 1 : 0) : 0;
    p.rise += (rise - p.rise) * Math.min(1, dt * 5);
    const sitting = (p.pose === 'sit' || p.pose === 'stands' || p.pose === 'umpire') && p.rise < 0.5;

    // root
    const ry = p.rot;
    _q.setFromAxisAngle(_o.set(0, 1, 0), ry);
    const fx = Math.sin(ry), fz = Math.cos(ry), lx = fz, lz = -fx; // forward and left in world
    const seat = p.seatY;
    let hipY;
    if (p.pose === 'play') hipY = 0.86 * s - (p.moving ? 0.06 : 0.03) + Math.abs(Math.sin(t * 9)) * (p.moving ? 0.02 : 0);
    else if (sitting) hipY = p.y + seat + 0.06;
    else hipY = p.y + 0.92 * s + Math.sin(t * 1.3) * 0.004;
    const hip = _p.set(p.x, hipY, p.z);

    // torso: a little lean, breathing, a bounce while clapping
    const lean = (sitting ? 0.08 : p.pose === 'play' ? 0.25 : 0.02) + p.lean * (sitting ? 1 : 0.3) + cheer * 0.05;
    const tq = _q2.copy(_q).multiply(_lq.setFromEuler(_e.set(lean, 0, Math.sin(t * 0.7) * 0.03)));
    this.set('torso', i, hip, tq, s);

    // head: watches the ball (spectators and the umpire), or looks ahead
    let yawT = 0, pitchT = -0.05;
    if (ball && p.pose !== 'play') {
      const bx = ball.x - p.x, bz = ball.z - p.z;
      const want = Math.atan2(bx, bz) - ry;
      yawT = clamp(Math.atan2(Math.sin(want), Math.cos(want)), -1.2, 1.2);
      pitchT = clamp(-Math.atan2(ball.y - (hipY + 0.6), Math.hypot(bx, bz)), -0.5, 0.4);
    } else if (p.pose === 'play' && ball !== undefined) {
      pitchT = 0;
    }
    p.headYaw += (yawT - p.headYaw) * Math.min(1, dt * (4 + p.fan * 3));
    const neck = _s.set(0, 0.72 * s, 0).applyQuaternion(tq);
    const headPos = _hp.copy(neck).add(hip);
    const hq = _hq.setFromEuler(_e.set(pitchT, ry + p.headYaw, 0, 'YXZ'));
    this.set('head', i, headPos, hq, s);
    if (p.bald && !p.cap) this.hide('hair', i); else this.set('hair', i, headPos, hq, s);

    // legs
    const legSpread = 0.1 * s;
    for (const [k, side] of [['L', 1], ['R', -1]]) {
      const hx = hip.x + lx * side * legSpread, hz = hip.z + lz * side * legSpread;
      if (p.pose === 'stands' && sitting) { this.hide('thigh' + k, i); this.hide('shin' + k, i); this.hide('shoe' + k, i); continue; }
      let thighPitch, shinPitch;
      if (sitting) { thighPitch = -1.45; shinPitch = 0.05; }
      else if (p.pose === 'play') {
        const stride = p.moving ? Math.sin(t * 9 + (side > 0 ? 0 : Math.PI)) * 0.45 : 0;
        thighPitch = -0.35 + stride; shinPitch = 0.5 - Math.max(0, stride) * 0.6;
      } else { thighPitch = -0.05; shinPitch = 0.02; }
      const thq = _lim.setFromEuler(_e.set(thighPitch, ry, side * 0.04, 'YXZ'));
      const thighTop = _s.set(hx, hipY - 0.02, hz);
      this.set('thigh' + k, i, thighTop, thq, s);
      const knee = _o.set(0, -0.43 * s, 0).applyQuaternion(thq).add(thighTop);
      const shq = _lim2.setFromEuler(_e.set(shinPitch, ry, 0, 'YXZ'));
      this.set('shin' + k, i, knee, shq, s);
      this.set('shoe' + k, i, knee, shq, s);
    }

    // arms
    for (const [k, side] of [['L', 1], ['R', -1]]) {
      const sh = _s.set(side * 0.185 * s, 0.5 * s, 0).applyQuaternion(tq).add(hip);
      let pitch = 0.08, roll = side * 0.12;
      if (p.pose === 'play') {
        if (side < 0) {
          // paddle arm: ready in front, or a swing from back to front
          if (p.swing >= 0) { const u = p.swing; pitch = 0.9 - 1.9 * Math.sin(u * Math.PI * 0.5) * (1 - u * 0.3); roll = -0.3 * p.swingHand; }
          else { pitch = -0.75; roll = -0.25; }
        } else { pitch = -0.4; roll = 0.35; }
      } else if (p.rise > 0.5 || (p.pose === 'stand' && this.stand > 0.4 && p.fan > 0.6)) {
        // arms up
        pitch = -2.6 + Math.sin(t * 6 + side) * 0.15; roll = side * 0.35;
      } else if (cheer > 0.15) {
        // clapping: hands come together in front of the chest
        const c = Math.sin(t * 15) * 0.5 + 0.5;
        pitch = -1.15; roll = -side * (0.25 + 0.3 * c);
      } else if (sitting) { pitch = -0.55; roll = side * 0.2; }
      else if (p.pose === 'umpire') { pitch = -0.7; roll = side * 0.1; }
      const aq = _lim.setFromEuler(_e.set(pitch, ry, roll, 'YXZ'));
      this.set('arm' + k, i, sh, aq, s);
      if (k === 'R') {
        if (p.paddle) this.set('paddle', i, sh, aq, s); else this.hide('paddle', i);
      }
    }
  }

  set(id, i, pos, q, s) {
    _m.compose(pos, q, _sc.set(s, s, s));
    this.mesh[id].setMatrixAt(i, _m);
  }

  hide(id, i) { this.mesh[id].setMatrixAt(i, HIDE); }
}

// ---------------------------------------------------------------- placement
// Who is where at each kind of venue. `L` is the arena look, `q` the graphics
// quality, `seats` where a stand's rows are (stadium), `benches` [x, z, rot].
export function populate(crowd, { L, q, courts, benches, fence, seats, umpire }) {
  const dense = q.trees >= 0.9 ? 1 : q.trees >= 0.6 ? 0.6 : 0.3;
  // players waiting on the benches inside the fence
  for (const [bx, bz, rot] of benches) {
    const fx = Math.sin(rot), fz = Math.cos(rot), lx = fz, lz = -fx;
    const n = 1 + ((Math.random() * 2.4) | 0);
    const slots = [-0.6, 0, 0.6].sort(() => Math.random() - 0.5).slice(0, n);
    for (const o of slots) crowd.add({ x: bx + lx * o + fx * 0.05, z: bz + lz * o + fz * 0.05, rot, pose: 'sit', seatY: 0.47 });
  }
  // the neighbouring courts are in use
  const side = courts.filter((cx) => cx !== 0);
  side.forEach((cx, k) => crowd.addCourt(cx, k % 2 === 0));
  // people watching through the fence behind each baseline and along the sides
  if (fence && L.room) {
    const n = Math.round((L.room ? 10 : 14) * dense + (umpire ? 8 * dense : 0));
    for (let k = 0; k < n; k++) {
      const far = Math.random() < 0.6;
      // off to the sides, never standing in line with the ball behind the court
      const x = (Math.random() < 0.5 ? -1 : 1) * rnd(3.8, fence.x - 0.6);
      const z = far ? fence.zFar - rnd(0.5, 1.6) : fence.zNear + rnd(0.5, 1.4);
      crowd.add({ x, z, rot: far ? 0 : Math.PI, pose: 'stand' });
    }
  }
  // a full stadium
  if (seats) {
    // a seat every 0.62 m, filled as far as the device's budget allows
    const SEAT = 0.62;
    const total = seats.rows.reduce((n, r) => n + Math.floor(r.len / SEAT), 0);
    const budget = crowd.max - crowd.people.length - (umpire ? 1 : 0);
    const fill = Math.min(0.9, budget / Math.max(1, total));
    for (const row of seats.rows) {
      const per = Math.floor(row.len / SEAT);
      for (let k = 0; k < per; k++) {
        if (Math.random() > fill) continue;
        const o = ((k + 0.5) / per - 0.5) * row.len + rnd(-0.08, 0.08);
        crowd.add({ x: row.x + row.lx * o, z: row.z + row.lz * o, y: row.y, rot: row.rot, pose: 'stands', seatY: 0.42 });
      }
    }
  }
  // (umpire.standing: the umpire is a character of his own, not a seated figure)
  if (umpire && !umpire.standing) {
    crowd.add({ x: umpire.x, z: umpire.z, y: umpire.y, rot: umpire.rot, pose: 'umpire', seatY: 0.45, shirt: '#1d2a44', shorts: '#2b2f36', cap: true, scale: 1 });
  }
}

export const UMPIRE_X = COURT.postX + 0.95;
