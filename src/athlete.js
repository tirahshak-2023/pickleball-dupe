import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BALL, COURT, clamp, lerp, smoothstep, sideSign } from './constants.js';
import { shirtTexture, paddleTexture, blobTexture, gripTexture, hairTexture } from './textures.js';
import { estimateLaunchDir, chooseBackhandGrip } from './shots.js';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);

// Body proportions for a ~1.83 m athlete (metres).
export const BODY = {
  hipH: 0.95, hipHalf: 0.092, thigh: 0.45, shin: 0.43, ankle: 0.07,
  waistY: 0.11, shoulderY: 0.385, shoulderX: 0.178, neckY: 0.46,
  upper: 0.31, fore: 0.275, grip: 0.05, face: 0.205,
};
const ARM = BODY.upper + BODY.fore;

export const KITS = {
  near: {
    name: 'YOU', number: '7', brand: 'VOLT', skin: '#b97a55', shirt: '#e2432a', accent: '#ffffff',
    shorts: '#1b2130', shoe: '#f4f4f4', sole: '#e2432a', sock: '#ffffff', hair: '#3a2315',
    hat: '#1b2130', headwear: 'cap', paddleA: '#ff5a36', paddleB: '#1a1d24', glasses: false, ponytail: false,
  },
  far: {
    name: 'RIVAL', number: '3', brand: 'APEX', skin: '#8d5a3b', shirt: '#14a39a', accent: '#0d2f4c',
    shorts: '#f1f1f1', shoe: '#ffffff', sole: '#0d2f4c', sock: '#ffffff', hair: '#121010',
    hat: '#ffffff', headwear: 'visor', paddleA: '#2c8ff0', paddleB: '#0b1726', glasses: true, ponytail: true,
  },
};

// Stroke choreography in body space (x = left, y = height above ground, z = forward).
// rel:'cy' => y is relative to the contact height; rel:'contact' => offset from the contact pose.
const STROKES = {
  ground: {
    fwd: 0.2, follow: 0.42,
    fh: {
      back: { rel: 'cy', hand: [-0.6, 0.1, -0.42], axis: [-0.45, 0.4, -0.8], normal: [-0.95, 0.1, -0.25] },
      follow: { hand: [0.26, 1.42, 0.24], axis: [0.55, 0.55, -0.62], normal: [0.55, 0.3, 0.78] },
      twist: [-1.15, 0.05, 1.0], offBack: [0.06, 1.06, 0.46], offFollow: [0.3, 0.98, -0.04],
    },
    bh: {
      back: { rel: 'cy', hand: [0.4, 0.12, -0.22], axis: [0.55, 0.5, -0.65], normal: [0.95, 0.05, -0.3] },
      follow: { hand: [-0.52, 1.42, 0.3], axis: [-0.55, 0.6, -0.45], normal: [-0.55, 0.3, 0.78] },
      twist: [1.1, 0.0, -0.72], offBack: [0.22, 1.05, 0.22], offFollow: [0.5, 1.1, -0.38],
    },
  },
  volley: {
    fwd: 0.12, follow: 0.24,
    fh: {
      back: { rel: 'contact', hand: [-0.12, 0.05, -0.2] }, follow: { rel: 'contact', hand: [0.02, 0.03, 0.2] },
      twist: [-0.3, 0, 0.15], offBack: [0.3, 1.15, 0.35], offFollow: [0.3, 1.05, 0.25],
    },
    bh: {
      back: { rel: 'contact', hand: [0.1, 0.05, -0.18] }, follow: { rel: 'contact', hand: [-0.02, 0.03, 0.2] },
      twist: [0.3, 0, -0.15], offBack: [0.3, 1.15, 0.3], offFollow: [0.4, 1.05, 0.0],
    },
  },
  dink: {
    fwd: 0.28, follow: 0.32,
    fh: {
      back: { rel: 'contact', hand: [-0.04, 0.03, -0.24] }, follow: { rel: 'contact', hand: [0.0, 0.22, 0.3] },
      twist: [-0.42, 0, 0.14], offBack: [0.26, 0.92, 0.34], offFollow: [0.3, 0.96, 0.28],
    },
    bh: {
      back: { rel: 'contact', hand: [0.04, 0.03, -0.22] }, follow: { rel: 'contact', hand: [0.0, 0.22, 0.3] },
      twist: [0.42, 0, -0.14], offBack: [0.3, 0.95, 0.2], offFollow: [0.4, 1.0, 0.05],
    },
  },
  oh: {
    fwd: 0.22, follow: 0.38,
    fh: {
      back: { hand: [-0.22, 1.85, -0.28], axis: [0.0, -0.55, -0.85], normal: [-0.2, 0.75, -0.6] },
      follow: { hand: [0.28, 0.92, 0.36], axis: [0.35, -0.55, 0.75], normal: [0.0, -0.7, 0.7] },
      twist: [-1.3, 0.15, 0.9], offBack: [0.18, 2.0, 0.42], offFollow: [0.25, 1.0, 0.1],
    },
  },
  serve: {
    fwd: 0.32, follow: 0.45,
    fh: {
      back: { hand: [-0.42, 0.52, -0.45], axis: [-0.15, -0.75, -0.6], normal: [-0.1, -0.35, -0.95] },
      follow: { hand: [-0.08, 1.55, 0.48], axis: [0.1, 0.7, 0.7], normal: [0.0, 0.65, 0.76] },
      twist: [-0.45, 0.1, 0.35], offBack: [-0.16, 1.08, 0.5], offFollow: [0.3, 1.1, 0.25],
    },
  },
};
// Shot-specific shapes on top of the base strokes (x is mirrored for the backhand).
const mirror = (k, h) => (h > 0 ? k : { ...k, hand: [-k.hand[0], k.hand[1], k.hand[2]], ...(k.axis ? { axis: [-k.axis[0], k.axis[1], k.axis[2]] } : {}), ...(k.normal ? { normal: [-k.normal[0], k.normal[1], k.normal[2]] } : {}) });
const VARIANTS = {
  // high to low under the ball: heavy backspin
  chop: {
    back: { rel: 'cy', hand: [-0.5, 0.48, -0.3], axis: [-0.35, 0.75, -0.55], normal: [-0.7, 0.45, -0.55] },
    follow: { hand: [0.12, 0.62, 0.52], axis: [0.55, 0.15, 0.82], normal: [0.15, 0.75, 0.65] },
  },
  // open face, lifting high through the finish
  lob: {
    back: { rel: 'cy', hand: [-0.5, -0.05, -0.36], axis: [-0.45, 0.35, -0.82], normal: [-0.8, 0.45, -0.35] },
    follow: { hand: [0.12, 1.78, 0.42], axis: [0.35, 0.8, -0.45], normal: [0.3, 0.7, 0.62] },
  },
  // speed-up / flick off a low ball at the kitchen: short loop, wrist snaps up
  flick: { fwd: 0.13, follow: { rel: 'contact', hand: [0.06, 0.42, 0.26] } },
  // soft block or reset: barely any swing
  block: { back: { rel: 'contact', hand: [-0.03, 0.02, -0.1] }, follow: { rel: 'contact', hand: [0.0, 0.05, 0.12] } },
};

// The serve toss: a small lift out of the hand, struck below the waist on the way down.
export const SERVE_TOSS_V = 1.5;
const SERVE_CONTACT_Y = 0.62;
const STROKE_POWER = { ground: 1, dink: 0.85, volley: 0.45, oh: 0.6, serve: 0.6 };

const READY = { hand: [-0.2, 1.04, 0.36], axis: [0.12, 0.85, 0.5], normal: [0, -0.1, 1], off: [0.15, 1.0, 0.3] };
const SERVE_READY = { hand: [-0.36, 0.74, 0.1], axis: [-0.05, -0.75, 0.55], normal: [0, 0.55, 0.8], off: [-0.24, 0.98, 0.44] };
const CHEER = { hand: [-0.28, 1.98, 0.12], axis: [0.0, 1.0, 0.15], normal: [0, -0.1, 1], off: [0.3, 1.92, 0.16] };
// Between points: paddle hanging by the side, free hand loose.
const RELAX = { hand: [-0.25, 0.9, 0.12], axis: [0.02, -0.45, 0.89], normal: [-1, 0, 0], off: [0.24, 0.9, 0.06] };
// Bouncing the ball before the serve: ball hand out in front of the waist.
const BOUNCE = { hand: [-0.27, 0.92, 0.1], axis: [0.02, -0.45, 0.89], normal: [-1, 0, 0], off: [0.05, 1.0, 0.36] };
// Fist pump: fist up in front of the shoulder, then yanked down to the hip.
const PUMP_UP = [0.15, 1.36, 0.3], PUMP_DOWN = [0.22, 1.0, 0.14];
const REACT_DUR = { pump: 1.15, shake: 1.45, celebrate: 2.6, flip: 2.2, holdLeg: 2.8, holdArm: 2.6, pant: 3.4, stretchTired: 3.8 };
// Body language between points (Career): a sore leg or arm held, hands on the
// knees panting, a slow tired stretch. Their clock runs only while the player
// stands (walking pauses it) and they never touch anything the simulation
// reads (position, facing, swing, reach). Hand spots are body space
// (x = off-hand side, y = metres above the ground, z = forward); "near" is
// the hand on the injured side, "far" the one reaching across.
const BODY_TALK = { holdLeg: true, holdArm: true, pant: true, stretchTired: true };
const TALK = {
  pant: { crouch: 0.17, lean: 1.12, pitch: 0.3, heave: 0.05, breath: 0.024, hands: [0.13, 0.5, 0.2] },
  holdLeg: {
    hamstring: { crouch: 0.08, lean: 0.66, roll: 0.16, near: [0.15, 0.64, -0.05], far: [0.07, 0.6, 0.14] },
    knee: { crouch: 0.13, lean: 0.95, roll: 0.1, near: [0.16, 0.48, 0.14], far: [0.06, 0.5, 0.2] },
    calf: { crouch: 0.22, lean: 1.22, roll: 0.12, near: [0.16, 0.33, 0.0], far: [0.07, 0.35, 0.1] },
    ankle: { crouch: 0.24, lean: 1.25, roll: 0.12, near: [0.16, 0.28, 0.03], far: [0.07, 0.3, 0.12] },
    back: { crouch: 0.03, lean: -0.14, roll: 0.08, near: [0.11, 1.02, -0.16], far: [-0.09, 1.0, -0.16] },
  },
  holdArm: { crouch: 0.03, lean: 0.12, pitch: 0.38, yaw: 0.42, rub: 0.028, roll: 0.06 },
  stretchTired: { crouch: 0.1, lean: 0.98, sway: 0.07, pitch: 0.25, step: 0.34, toes: 0.5, hands: [0.15, 0.47, 0.22], cross: [0.08, 0.5, 0.18] },
};
// Paddle directions while the hands are busy (handle-to-head axis, face normal).
const TALK_DOWN = [0.05, -0.9, 0.35], TALK_OUT = [-1, 0, 0], TALK_BACK = [0, -0.75, -0.55];
const TALK_ACROSS = [0.8, -0.3, 0.3], TALK_FACE = [0, 0.25, 1], TALK_FLEX = [0, 0.62, 0.78];
// Coin toss: the coin sits on the bent forefinger in front of the chest, then the thumb flicks it up.
const FLIP_HOLD = [0.1, 1.08, 0.3], FLIP_UP = [0.1, 1.24, 0.34];
const bump = (t, c, w) => Math.exp(-(((t - c) / w) ** 2));
const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------
// Geometry (shared between athletes)

function lathe(pts, seg = 18) {
  return new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
}

function limb(len, r0, rm, r1, at = 0.35) {
  const p = [[0.0005, -r0 * 0.8], [r0 * 0.62, -r0 * 0.62], [r0 * 0.92, -r0 * 0.28]];
  const N = 14;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const r = t < at
      ? lerp(r0, rm, Math.sin((t / at) * Math.PI * 0.5))
      : lerp(rm, r1, smoothstep(0, 1, (t - at) / (1 - at)));
    p.push([r, t * len]);
  }
  p.push([r1 * 0.92, len + r1 * 0.28], [r1 * 0.62, len + r1 * 0.62], [0.0005, len + r1 * 0.8]);
  return lathe(p, 20);
}

// Normals averaged across duplicated seam vertices, so deformed lathes and
// spheres shade smoothly all the way round.
function smoothNormals(geo) {
  geo.computeVertexNormals();
  const p = geo.attributes.position, n = geo.attributes.normal;
  const groups = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 1e5)},${Math.round(p.getY(i) * 1e5)},${Math.round(p.getZ(i) * 1e5)}`;
    const list = groups.get(k);
    if (list) list.push(i); else groups.set(k, [i]);
  }
  const v = new V3();
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    v.set(0, 0, 0);
    for (const i of list) v.add(_nv.set(n.getX(i), n.getY(i), n.getZ(i)));
    v.normalize();
    for (const i of list) n.setXYZ(i, v.x, v.y, v.z);
  }
  return geo;
}
const _nv = new V3();

// Muscle definition on a lathe limb: each lobe [amp, t0, width, angle] swells
// the surface around `angle` (0 = front, PI = back) at fraction t0 of its length.
function sculpt(geo, len, lobes, sx = 1, sz = 1) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = y / len, a = Math.atan2(x, z);
    let k = 1;
    for (const [amp, t0, w, a0] of lobes) {
      const c = Math.cos(a - a0);
      if (c > 0) k += amp * Math.exp(-(((t - t0) / w) ** 2)) * c * Math.sqrt(c);
    }
    p.setXYZ(i, x * k * sx, y, z * k * sz);
  }
  return smoothNormals(geo);
}

// Merges posed copies of primitives into one geometry: [geo, pos, rot, scale].
const _bm = new THREE.Matrix4(), _bq = new THREE.Quaternion(), _be = new THREE.Euler();
function bake(items) {
  return mergeGeometries(items.map(([geo, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]]) => {
    _bq.setFromEuler(_be.set(rot[0], rot[1], rot[2]));
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    return g.applyMatrix4(_bm.compose(_nv.set(...pos), _bq, new V3(...scl)));
  }));
}

// Skull, cheekbones, a jaw narrowing to the chin and shallow eye sockets.
const JAW = (y) => 1 - 0.26 * smoothstep(-0.03, -0.125, y);
function shapeHead(geo, grow = 1, sockets = true) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i) * 0.92, z = p.getZ(i);
    const y = p.getY(i) * 1.12;
    const low = smoothstep(0.0, -0.11, y);
    x *= JAW(y);
    if (z < 0) z *= (1 - 0.2 * low) * (y > 0 ? 1.05 : 1);
    else z *= 1 + 0.05 * low - 0.04 * smoothstep(0.03, 0.11, y);
    if (sockets) {
      for (const ex of [-0.034, 0.034]) {
        const d = Math.hypot(x - ex, (y - 0.02) * 1.4);
        if (z > 0.05 && d < 0.03) z -= 0.007 * (1 - d / 0.03) ** 2;
      }
    }
    const k = grow * (1 + 0.025 * smoothstep(0.02, 0.11, y));
    p.setXYZ(i, x * k, y * (grow > 1 ? 1 + (k - 1) * 0.6 : 1), z * k);
  }
  return geo;
}
function headGeo() {
  return smoothNormals(shapeHead(new THREE.SphereGeometry(0.105, 40, 30)));
}

// A shell over the skull from the crown down to line(angle) (head-space
// height; angle 0 = front). The sphere's rows are stretched so the last row
// lies on the line; it stops just short of the south pole so three.js keeps
// both triangles of every quad in that row.
function shellGeo(line, grow) {
  const g = new THREE.SphereGeometry(1, 48, 18, 0, Math.PI * 2, 0, Math.PI * 0.999);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const phi = uv.getX(i) * Math.PI * 2, v = 1 - uv.getY(i);
    const x0 = -Math.cos(phi), z0 = Math.sin(phi);
    const th = v * Math.acos(clamp(line(Math.atan2(x0, z0)) / 0.1176, -1, 1));
    p.setXYZ(i, 0.105 * x0 * Math.sin(th), 0.105 * Math.cos(th), 0.105 * z0 * Math.sin(th));
  }
  return smoothNormals(shapeHead(g, grow, false));
}

// Hair: high on the forehead, clear of the ears, down to the nape.
function hairGeo() {
  return shellGeo((a) => {
    const u = Math.abs(a);
    if (u < 1.0) return lerp(0.062, 0.04, smoothstep(0.2, 1.0, u));
    if (u < 1.9) return lerp(0.04, 0.026, smoothstep(1.0, 1.6, u));
    return lerp(0.026, -0.078, smoothstep(1.9, 2.8, u));
  }, 1.04);
}

// Cap crown fitted to the skull: just above the brows, over the tops of the
// ears and round the back of the head.
function capGeo() {
  return shellGeo((a) => {
    const u = Math.abs(a);
    if (u < 1.2) return lerp(0.05, 0.04, smoothstep(0.3, 1.2, u));
    if (u < 2.1) return lerp(0.04, 0.03, smoothstep(1.2, 2.0, u));
    return lerp(0.03, -0.005, smoothstep(2.1, 2.9, u));
  }, 1.085);
}

// Running shoe in foot space (ankle at the origin, ground at y = -ankle):
// rounded heel, wide forefoot, low toe box and a little toe spring.
const SHOE = {
  heel: -0.088, toe: 0.198, bottom: -0.047,
  width: (t) => lerp(0.036, 0.05, smoothstep(0.05, 0.62, t)) * (1 - 0.14 * smoothstep(0.84, 1, t)),
  top: (t) => lerp(0.028, -0.014, smoothstep(0.28, 0.92, t)),
  spring: (t) => 0.014 * smoothstep(0.7, 1, t) ** 2,
  end: (t) => (1 - Math.abs(2 * t - 1) ** 3.2) ** (1 / 3.2),
  // height on the shell at length fraction t and cross-section position yy (-1 bottom .. 1 top)
  y(t, yy, bottom = SHOE.bottom, top = SHOE.top(t)) {
    const f = SHOE.end(t);
    return bottom + (top - bottom) * (((yy + 1) / 2) * f + 0.35 * (1 - f)) + SHOE.spring(t);
  },
  // half-width of the upper at length fraction t and height Y
  x(t, Y) {
    const f = Math.max(1e-3, SHOE.end(t)), u = (Y - SHOE.spring(t) - SHOE.bottom) / (SHOE.top(t) - SHOE.bottom);
    const yy = clamp(((u - 0.35 * (1 - f)) / f) * 2 - 1, -1, 1);
    const cy = Math.sign(yy) * Math.abs(yy) ** (1 / 0.45);
    return Math.sqrt(1 - cy * cy) * SHOE.width(t) * f;
  },
};
function shoeShell(bottom, topAt, grow) {
  const g = new THREE.SphereGeometry(1, 32, 20);
  g.rotateX(Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = (z + 1) / 2, r = Math.hypot(x, y);
    const cx = r > 1e-6 ? x / r : 0, cy = r > 1e-6 ? y / r : 0;
    const yy = Math.sign(cy) * Math.abs(cy) ** 0.45;
    p.setXYZ(i, cx * (SHOE.width(t) + grow) * SHOE.end(t), SHOE.y(t, yy, bottom, topAt(t)), lerp(SHOE.heel - grow, SHOE.toe + grow, t));
  }
  return smoothNormals(g);
}

// Front surface of the head (see headGeo) for placing features on it.
function faceZ(x, y) {
  const low = smoothstep(0.0, -0.11, y);
  const xs = x / (0.92 * JAW(y)), ys = y / 1.12;
  return Math.sqrt(Math.max(0, 0.105 ** 2 - xs * xs - ys * ys)) * (1 + 0.05 * low - 0.04 * smoothstep(0.03, 0.11, y));
}

let GEO = null;

// V-shaped athletic torso: broad sloping shoulders, narrower waist, flatter back.
function shapeTorso(geo) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = smoothstep(0.04, 0.34, y);
    x *= lerp(1.08, 1.3, t);
    z *= lerp(0.9, 0.7, smoothstep(-0.04, 0.34, y)) * (z < 0 ? lerp(1, 0.9, t) : 1.0);
    // over the hips the shirt flares a little and hangs flatter front to back
    const hips = smoothstep(-0.02, -0.13, y);
    x *= 1 + 0.04 * hips;
    z *= lerp(1, 0.84, hips);
    if (y > 0.28) y -= smoothstep(0.28, 0.47, y) * Math.max(0, Math.abs(x) - 0.05) * 0.21;
    p.setXYZ(i, x, y, z);
  }
  smoothNormals(geo);
}

// Shirt (waist space), hanging over the hips. It is skinned to two bones:
// below the waist it follows the pelvis, so the hem stays on the hips and
// over the shorts, and above it the chest as it twists and leans.
const SHIRT_Y = [-0.152, 0.5];
function shirtGeo() {
  const geo = lathe([[0.0005, -0.152], [0.178, -0.148], [0.177, -0.12], [0.168, -0.07], [0.153, -0.01], [0.14, 0.05],
    [0.134, 0.1], [0.14, 0.2], [0.152, 0.28], [0.158, 0.34], [0.153, 0.39], [0.128, 0.435], [0.085, 0.47],
    [0.058, 0.49], [0.0005, 0.5]], 40);
  // texture rows by height (see shirtTexture)
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setY(i, (p.getY(i) - SHIRT_Y[0]) / (SHIRT_Y[1] - SHIRT_Y[0]));
  skin2(geo, -0.04, 0.16);
  shapeTorso(geo);
  return geo;
}

// Two-bone skin weights: bone 0 up to height y0, blending into bone 1 by y1.
function skin2(geo, y0, y1) {
  const p = geo.attributes.position, n = p.count;
  const index = new Uint16Array(n * 4), weight = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const k = smoothstep(y0, y1, p.getY(i));
    index[i * 4 + 1] = 1;
    weight[i * 4] = 1 - k;
    weight[i * 4 + 1] = k;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
  return geo;
}

// Seat of the shorts (pelvis space, hip joints at y = 0): from inside the
// shirt down past the hem to the glutes and the crotch, wide enough to meet
// the legs and full enough to bridge the groove between them.
function seatGeo() {
  const geo = lathe([[0.0005, -0.14], [0.06, -0.137], [0.1, -0.125], [0.122, -0.1], [0.135, -0.06], [0.142, -0.02],
    [0.143, 0.04], [0.136, 0.09], [0.127, 0.125], [0.0005, 0.135]], 32);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setXYZ(i, x * 1.2, y, z * (z < 0 ? 0.86 * (1 + 0.06 * bump(y, -0.04, 0.05)) : 0.76));
  }
  return smoothNormals(geo);
}

function ring(R, tube, y, sx = 1, sz = 1, tilt = 0) {
  const g = new THREE.TorusGeometry(R, tube, 6, 36);
  g.rotateX(Math.PI / 2);
  g.scale(sx, 1, sz);
  if (tilt) g.rotateX(tilt);
  g.translate(0, y, 0);
  return g;
}

function geos() {
  if (GEO) return GEO;
  const g = {};
  g.torso = shirtGeo();
  g.collar = ring(0.071, 0.0085, 0.466, 1.14, 0.98, -0.22);
  g.hem = ring(0.1785, 0.0058, -0.144);
  shapeTorso(g.hem);
  g.pelvis = seatGeo();
  g.thigh = sculpt(limb(BODY.thigh, 0.088, 0.085, 0.052, 0.3), BODY.thigh,
    [[0.13, 0.58, 0.26, 0], [0.08, 0.34, 0.24, Math.PI], [0.05, 0.84, 0.1, 0.5]]);
  // slimmer where the shorts always cover it, and skinned like them (below)
  // so the two bend together at the hip
  {
    const p = g.thigh.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = lerp(0.8, 1, smoothstep(0.08, 0.2, p.getY(i)));
      p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
    }
    skin2(smoothNormals(g.thigh), 0.0, 0.15);
  }
  // shorts legs are skinned too: the top stays on the pelvis as the thigh moves
  g.shortLeg = skin2(lathe([[0.0005, -0.035], [0.075, -0.03], [0.093, -0.01], [0.096, 0.03], [0.1, 0.09],
    [0.101, 0.14], [0.1, 0.226], [0.098, 0.24], [0.0005, 0.245]], 22), 0.0, 0.15);
  g.shortHem = ring(0.0995, 0.0042, 0.234);
  g.shin = sculpt(limb(BODY.shin, 0.05, 0.058, 0.033, 0.28), BODY.shin,
    [[0.22, 0.27, 0.17, Math.PI], [-0.06, 0.55, 0.3, 0]]);
  g.sock = lathe([[0.0005, 0.3], [0.044, 0.3], [0.0435, 0.322], [0.041, 0.33], [0.039, 0.37], [0.038, 0.44], [0.0005, 0.445]], 18);
  g.upper = sculpt(limb(BODY.upper, 0.05, 0.049, 0.037, 0.35), BODY.upper,
    [[0.12, 0.56, 0.22, 0], [0.1, 0.38, 0.25, Math.PI]]);
  // the top of the arm stays tucked under the sleeve's cap
  {
    const p = g.upper.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y < 0) p.setXYZ(i, p.getX(i) * 0.85, y * 0.6, p.getZ(i) * 0.85);
    }
    smoothNormals(g.upper);
  }
  g.sleeve = lathe([[0.0005, -0.03], [0.03, -0.028], [0.045, -0.02], [0.053, -0.008], [0.0565, 0.008],
    [0.0575, 0.05], [0.0565, 0.12], [0.0555, 0.134], [0.0005, 0.135]], 22);
  g.sleeveHem = ring(0.0557, 0.0036, 0.131);
  g.fore = sculpt(limb(BODY.fore, 0.041, 0.046, 0.026, 0.25), BODY.fore,
    [[0.08, 0.2, 0.2, Math.PI * 0.5], [0.05, 0.24, 0.22, -Math.PI * 0.5]], 1, 0.86);
  g.wristband = lathe([[0.0005, 0.2], [0.034, 0.2], [0.034, 0.25], [0.0005, 0.25]], 16);

  // paddle hand, in the paddle's frame: palm behind the handle, fingers
  // curled round it, thumb across the front
  const finger = (r, tube, y, arc = 3.5) => {
    const f = new THREE.TorusGeometry(r, tube, 8, 14, arc);
    f.rotateX(Math.PI / 2);
    f.rotateY(Math.PI * 0.62);
    f.translate(0, y, 0);
    return f;
  };
  const knuckle = new THREE.SphereGeometry(1, 10, 8);
  g.gripHand = bake([
    [new RoundedBoxGeometry(0.052, 0.078, 0.03, 2, 0.012), [0.004, -0.012, -0.03]],
    [finger(0.0268, 0.0097, 0.02)], [finger(0.0272, 0.0101, 0.0005)], [finger(0.0268, 0.0097, -0.019)],
    [finger(0.026, 0.0086, -0.037, 3.3)],
    [new THREE.CapsuleGeometry(0.0098, 0.036, 4, 10), [-0.013, -0.006, 0.0235], [0.12, 0, -0.32]],
    [knuckle, [-0.022, -0.03, -0.02], [0, 0, 0], [0.016, 0.03, 0.014]],
  ]);
  // open off hand: palm, slightly curled fingers, thumb forward
  const digit = (len, r, z, curl) => [new THREE.CapsuleGeometry(r, len, 4, 8), [Math.sin(curl) * len * 0.5, 0.092 + Math.cos(curl) * len * 0.5, z], [0, 0, -curl]];
  g.openHand = bake([
    [new RoundedBoxGeometry(0.027, 0.088, 0.072, 2, 0.011), [0, 0.046, 0]],
    digit(0.05, 0.0085, -0.026, 0.3), digit(0.058, 0.009, -0.009, 0.32), digit(0.06, 0.009, 0.009, 0.3), digit(0.054, 0.0085, 0.026, 0.26),
    [new THREE.CapsuleGeometry(0.0098, 0.032, 4, 8), [-0.004, 0.036, 0.04], [0.42, 0, -0.18]],
  ]);
  // closed free hand for celebrations: fingers rolled into the palm, thumb across them
  g.fist = bake([
    [new RoundedBoxGeometry(0.03, 0.064, 0.074, 2, 0.012), [-0.002, 0.042, 0]],
    [new RoundedBoxGeometry(0.03, 0.036, 0.072, 2, 0.013), [0.018, 0.07, 0]],
    ...[-0.027, -0.009, 0.009, 0.027].map((z) => [knuckle, [0.004, 0.086, z], [0, 0, 0], [0.011, 0.0105, 0.0098]]),
    [new THREE.CapsuleGeometry(0.0098, 0.03, 4, 8), [0.031, 0.06, 0.012], [Math.PI / 2, 0, 0]],
  ]);
  g.neck = new THREE.CylinderGeometry(0.054, 0.06, 0.14, 18);
  g.neck.translate(0, 0.07, 0);
  g.head = headGeo();
  g.hair = hairGeo();
  g.ear = new THREE.SphereGeometry(0.022, 10, 8);
  g.ear.scale(0.45, 1, 0.75);
  const nb = new THREE.SphereGeometry(1, 12, 10);
  g.nose = bake([
    [nb, [0, -0.004, faceZ(0, -0.004) - 0.006], [-0.2, 0, 0], [0.0075, 0.021, 0.008]],
    [nb, [0, -0.026, faceZ(0, -0.026) + 0.0035], [0, 0, 0], [0.0088, 0.0078, 0.0095]],
    ...[-1, 1].map((s) => [nb, [s * 0.0098, -0.029, faceZ(0.0098, -0.029) - 0.002], [0, 0, 0], [0.006, 0.0052, 0.0072]]),
  ]);
  const eyeZ = faceZ(0.034, 0.016) - 0.0072;
  g.sclera = bake([-1, 1].map((s) => [new THREE.SphereGeometry(1, 16, 12), [s * 0.034, 0.016, eyeZ], [0, s * 0.2, 0], [0.0126, 0.0072, 0.0078]]));
  g.iris = bake([-1, 1].map((s) => [new THREE.CircleGeometry(0.0059, 18), [s * 0.0344, 0.0158, eyeZ + 0.0077], [0, s * 0.2, 0]]));
  // upper lids give the eyes their almond shape
  g.lids = bake([-1, 1].map((s) => [new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), [s * 0.034, 0.0172, eyeZ + 0.0004], [-0.42, s * 0.2, 0], [0.0136, 0.0078, 0.0086]]));
  g.brows = bake([-1, 1].map((s) => [new RoundedBoxGeometry(0.031, 0.0062, 0.008, 1, 0.002), [s * 0.035, 0.036, faceZ(0.035, 0.036) - 0.0012], [0, s * 0.22, -s * 0.13]]));
  const lipB = new THREE.SphereGeometry(1, 16, 10);
  g.lips = bake([
    [lipB, [0, -0.0472, faceZ(0, -0.0472) - 0.0026], [0, 0, 0], [0.0185, 0.0035, 0.0052]],
    [lipB, [0, -0.0552, faceZ(0, -0.0552) - 0.0028], [0, 0, 0], [0.0165, 0.0046, 0.006]],
  ]);
  const line = [];
  for (let i = 0; i <= 8; i++) {
    const x = lerp(-0.022, 0.022, i / 8), y = -0.0512 + 0.0012 * (x / 0.022) ** 2;
    line.push(new V3(x, y, faceZ(x, y) + 0.0022 - 0.003 * (x / 0.022) ** 2));
  }
  g.mouth = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), 16, 0.0016, 5, false);
  // wraparound sport shades
  g.lenses = new THREE.CylinderGeometry(0.1128, 0.1105, 0.028, 28, 1, true, -0.7, 1.4);
  g.lenses.translate(0, 0.0185, 0);
  g.frame = bake([
    [new THREE.TorusGeometry(0.113, 0.0024, 4, 28, 1.4), [0, 0.0328, 0], [Math.PI / 2, 0, Math.PI / 2 - 0.7]],
    ...[-1, 1].map((s) => [new THREE.BoxGeometry(0.0042, 0.005, 0.094), [s * 0.083, 0.026, 0.04], [0, -s * 0.237, 0]]),
  ]);
  g.ponytail = lathe([[0.0005, -0.004], [0.018, 0.0], [0.026, 0.015], [0.03, 0.045], [0.028, 0.09], [0.021, 0.14], [0.011, 0.182], [0.0005, 0.198]], 16);
  g.tie = ring(0.016, 0.0052, 0.006);
  g.capDome = capGeo();
  g.capButton = new THREE.SphereGeometry(0.009, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);
  g.brim = new THREE.CylinderGeometry(0.1, 0.1, 0.008, 24, 1, false, -Math.PI * 0.5, Math.PI);
  g.brim.scale(1, 1, 1.3);
  g.visorBand = new THREE.TorusGeometry(0.108, 0.0085, 8, 36);
  g.visorBand.rotateX(Math.PI / 2);
  g.visorBand.scale(0.95, 1, 1.03);

  const S = SHOE, at = (t) => lerp(S.heel, S.toe, t);
  g.shoe = shoeShell(S.bottom, S.top, 0);
  g.sole = shoeShell(-0.07, () => -0.046, 0.0028);
  const stripe = [];
  for (const s of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const u = i / 10, t = lerp(0.2, 0.72, u);
      const Y = S.y(t, 0) + 0.004 - 0.012 * Math.sin(u * Math.PI) + 0.012 * u * u;
      pts.push(new V3(s * (S.x(t, Y) + 0.0008), Y, at(t)));
    }
    stripe.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.0042, 5, false)]);
  }
  g.stripe = bake(stripe);
  g.laces = bake([0.5, 0.57, 0.64, 0.71].map((t) => {
    const slope = (S.y(t + 0.02, 1) - S.y(t - 0.02, 1)) / (at(t + 0.02) - at(t - 0.02));
    return [new THREE.BoxGeometry(0.028, 0.0035, 0.0075), [0, S.y(t, 1) + 0.0006, at(t)], [-Math.atan(slope), 0, 0]];
  }));
  g.heelTab = bake([[new RoundedBoxGeometry(0.02, 0.022, 0.007, 1, 0.0025), [0, S.top(0) - 0.004, S.heel + 0.014], [-0.3, 0, 0]]]);
  g.blob = new THREE.PlaneGeometry(1, 1);
  g.blob.rotateX(-Math.PI / 2);
  GEO = g;
  return g;
}

function roundedPaddleShape(w, L, y0, rTop, rBot) {
  const s = new THREE.Shape();
  const x0 = -w / 2, x1 = w / 2, y1 = y0 + L;
  s.moveTo(x0 + rBot, y0);
  s.lineTo(x1 - rBot, y0);
  s.quadraticCurveTo(x1, y0, x1, y0 + rBot);
  s.lineTo(x1, y1 - rTop);
  s.quadraticCurveTo(x1, y1, x1 - rTop, y1);
  s.lineTo(x0 + rTop, y1);
  s.quadraticCurveTo(x0, y1, x0, y1 - rTop);
  s.lineTo(x0, y0 + rBot);
  s.quadraticCurveTo(x0, y0, x0 + rBot, y0);
  return s;
}

export function buildPaddle(kit) {
  const g = new THREE.Group();
  const W = 0.19, L = 0.275, y0 = 0.065, depth = 0.013;
  const geo = new THREE.ExtrudeGeometry(roundedPaddleShape(W, L, y0, 0.05, 0.03), {
    depth, bevelEnabled: true, bevelThickness: 0.0016, bevelSize: 0.0022, bevelSegments: 2, curveSegments: 8,
  });
  geo.translate(0, 0, -depth / 2);
  const tex = paddleTexture(kit);
  if (tex) { tex.repeat.set(1 / W, 1 / L); tex.offset.set(0.5, -y0 / L); }
  const faceMat = new THREE.MeshStandardMaterial({
    map: tex, color: tex ? '#ffffff' : kit.paddleA, roughness: 0.42, metalness: 0.15,
  });
  const edgeMat = new THREE.MeshStandardMaterial({ color: '#16181d', roughness: 0.55, metalness: 0.2 });
  const face = new THREE.Mesh(geo, [faceMat, edgeMat]);
  face.castShadow = true;
  g.add(face);
  const gt = gripTexture();
  const gripMat = new THREE.MeshStandardMaterial({ map: gt, color: gt ? '#ffffff' : '#1d1f24', roughness: 0.9 });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.018, 0.135, 10), gripMat);
  handle.castShadow = true;
  g.add(handle);
  const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.012, 12), edgeMat);
  butt.position.y = -0.072;
  g.add(butt);
  return g;
}

// ---------------------------------------------------------------------------
// Kinematics helpers

const _ik1 = new V3(), _ik2 = new V3();
function ik2(a, target, l1, l2, pole, outMid, outEnd) {
  const d = _ik1.subVectors(target, a);
  const dist = d.length();
  const maxD = l1 + l2 - 1e-4, minD = Math.abs(l1 - l2) + 1e-3;
  const dc = clamp(dist, minD, maxD);
  if (dist > 1e-6) d.multiplyScalar(1 / dist); else d.set(0, -1, 0);
  outEnd.copy(a).addScaledVector(d, dc);
  const cosA = clamp((l1 * l1 + dc * dc - l2 * l2) / (2 * l1 * dc), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  const p = _ik2.subVectors(pole, a);
  p.addScaledVector(d, -p.dot(d));
  if (p.lengthSq() < 1e-8) p.set(0, 0, 1).addScaledVector(d, -d.z);
  p.normalize();
  outMid.copy(a).addScaledVector(d, l1 * cosA).addScaledVector(p, l1 * sinA);
}

const _sx = new V3(), _sy = new V3(), _sz = new V3(), _m4 = new THREE.Matrix4();
function placeSeg(obj, a, b, ref) {
  _sy.subVectors(b, a).normalize();
  _sz.copy(ref).addScaledVector(_sy, -ref.dot(_sy));
  if (_sz.lengthSq() < 1e-8) _sz.set(1, 0, 0).addScaledVector(_sy, -_sy.x);
  _sz.normalize();
  _sx.crossVectors(_sy, _sz);
  _m4.makeBasis(_sx, _sy, _sz);
  obj.quaternion.setFromRotationMatrix(_m4);
  obj.position.copy(a);
}

function quatFromAxisNormal(A, N, out) {
  _sy.copy(A).normalize();
  _sz.copy(N).addScaledVector(_sy, -N.dot(_sy));
  if (_sz.lengthSq() < 1e-8) _sz.set(0, 0, 1).addScaledVector(_sy, -_sy.z);
  _sz.normalize();
  _sx.crossVectors(_sy, _sz);
  _m4.makeBasis(_sx, _sy, _sz);
  return out.setFromRotationMatrix(_m4);
}

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const _tailV = new V3();
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const easeIn = (u) => u * u * (1.6 - 0.6 * u);
const easeOut = (u) => 1 - (1 - u) * (1 - u);

function mkFoot(s) {
  return { s, pos: new V3(), from: new V3(), disp: new V3(), t: 1, dur: 0.2, lead: 0.05, lift: 0, dispLift: 0, yaw: 0, pitch: 0, lastStep: -1, goal: null };
}
const _tapHand = new V3(), _tapN = new V3(), _tapQ = new THREE.Quaternion();

// ---------------------------------------------------------------------------

export class Athlete {
  constructor({ side, teamIndex = 0, kit, isHuman = false, maxSpeed = 4.8, accel = 20, power = 1 }) {
    this.side = side;
    this.teamIndex = teamIndex;
    this.sgn = sideSign(side);
    this.kit = kit;
    this.isHuman = isHuman;
    this.maxSpeed = maxSpeed;
    this.accel = accel;
    this.power = power;

    this.pos = new V3();
    this.vel = new V3();
    this.yaw = this.defaultYaw();
    this.fwd = new V3();
    this.left = new V3();
    this.input = null;
    this.moveTarget = null;
    this.locked = false;
    this.swing = null;
    this.readyStance = false;
    this.serveStance = false;
    this.gait = null; // 'walk' between points
    this.pose = null; // 'relax' | 'bounce' | 'tap' between points
    this.reaction = null; // { kind: 'pump' | 'shake' | 'celebrate', t0, dur }
    this.dip = null; // hand following a bounced ball down: { t0, tc }
    this.tapReach = 0;
    this.tapTouch = 0;
    this.fist = false;
    this.headYawOff = 0;
    this.headPitchOff = 0;
    this.armSwing = 0;
    this.stepPhase = 1;
    this.lastStepAt = -1;
    this.speed = 0;
    this.runW = 0;
    this.splitT = -10;
    this.time = 0;
    this.lastHitT = -10;
    this.lastVolleyT = -10;

    this.crouch = 0.06;
    this.lean = 0.1;
    this.twist = 0;
    this.hipTwist = 0;
    this.shift?.set(0, 0, 0);
    this.plantUntil = -1;
    for (const f of this.feet || []) f.goal = null;
    this.roll = 0;
    this.bob = 0;
    this.lunge = new V3();
    this.shift = new V3(); // weight transfer: back on the load, forward through the ball
    this.hs = 1; // +1 right-handed, -1 left-handed
    this.stance = { crouch: 0, lean: 0, bounce: 1 }; // a rival's style in the ready position
    this.dive = null; // { t0, dir } while diving for a ball and getting up
    this.bodyScale = 1; this.buildScale = 1; // look only: height and build
    this.hipTwist = 0; // the hips turn ahead of the shoulders on the swing
    this.hand = new V3();
    this.paddleQ = new THREE.Quaternion();
    this.offHand = new V3();
    this.headQ = new THREE.Quaternion();
    this.lookTarget = new V3(0, 1, 0);
    this.feet = [mkFoot(1), mkFoot(-1)];
    this.phase = 0;
    this.exertion = 0;
    this.breathPh = side === 'near' ? 0 : Math.PI;
    this._twoHandTarget = new V3();
    this.breath = 0;
    this.sway = 0;
    this.acc = new V3();
    this._prevVel = new V3();
    this.tail = null;

    // scratch
    this._pelvis = new V3(); this._pelvisQ = new THREE.Quaternion();
    this._waist = new V3(); this._chestQ = new THREE.Quaternion();
    this._shL = new V3(); this._shR = new V3(); this._hipL = new V3(); this._hipR = new V3();
    this._neck = new V3(); this._elbow = new V3(); this._wrist = new V3(); this._knee = new V3();
    this._ankle = new V3(); this._tmp = new V3(); this._tmp2 = new V3(); this._tmp3 = new V3();
    this._pole = new V3(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler();
    this._keyHand = new V3(); this._keyQ = new THREE.Quaternion(); this._keyOff = new V3();
    this._contactHand = new V3(); this._contactQ = new THREE.Quaternion(); this._estDir = new V3(0, 0.1, -1);
    this._offTip = new V3();

    this.group = new THREE.Group();
    this.group.name = `athlete-${side}-${teamIndex}`;
    this.parts = {};
    this.partList = [];
    this.build();
    this.placeAt(0, this.sgn * 7.2);
  }

  // New clothes, hair or paddle: rebuild the meshes (the pose is re-applied every frame).
  // handedness and body shape come with the kit
  applyBody(kit = this.kit) {
    this.hs = kit?.lefty ? -1 : 1;
    this.bodyScale = { short: 0.95, tall: 1.05 }[kit?.height] || 1;
    this.buildScale = { slim: 0.9, strong: 1.12 }[kit?.build] || 1;
  }

  setKit(kit) {
    const disposeMat = (m) => { if (!m) return; for (const x of Array.isArray(m) ? m : [m]) { x.map?.dispose(); x.dispose(); } };
    this.group.traverse((o) => { if (o.isMesh) disposeMat(o.material); });
    this.group.clear();
    this.kit = kit;
    this.parts = {};
    this.partList = [];
    this.tail = null;
    this.build(); // visuals only: position, velocity and stride state are untouched (online play hashes them)
    this.applyBody(kit);
  }

  defaultYaw() { return this.side === 'near' ? Math.PI : 0; }

  updateBasis() {
    this.fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.left.set(this.fwd.z, 0, -this.fwd.x);
  }

  get depth() { return this.pos.z * this.sgn; }

  // ----------------------------------------------------------------- building
  build() {
    const G = geos();
    const k = this.kit;
    const std = (color, rough = 0.8, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
    const shade = (c, f) => new THREE.Color(c).multiplyScalar(f);
    const shirtMap = shirtTexture(k);
    const M = {
      skin: std(k.skin, 0.55),
      shirt: std(shirtMap ? '#ffffff' : k.shirt, 0.85, { map: shirtMap }),
      sleeve: std(k.shirt, 0.85),
      hem: std(shade(k.shirt, 0.82), 0.85),
      trim: std(k.accent, 0.8),
      shorts: std(k.shorts, 0.88),
      shortsHem: std(shade(k.shorts, 0.8), 0.88),
      shoe: std(k.shoe, 0.55),
      sole: std(k.sole, 0.6),
      lace: std('#d6d6d6', 0.85),
      sock: std(k.sock, 0.9),
      hair: new THREE.MeshPhysicalMaterial({
        color: hairTexture(k.hair) ? '#ffffff' : k.hair, map: hairTexture(k.hair), roughness: 0.5,
        sheen: 0.35, sheenRoughness: 0.4, sheenColor: new THREE.Color(k.hair).lerp(new THREE.Color('#ffffff'), 0.2),
      }),
      hat: std(k.hat, 0.7),
      sclera: std('#ece8e2', 0.35),
      eye: std('#24170f', 0.2),
      lip: std(shade(k.skin, 0.8).lerp(new THREE.Color('#a0463e'), 0.2), 0.5),
      mouth: std(shade(k.skin, 0.3), 0.7),
      brow: std(shade(k.hair, 1.1), 0.9),
      lens: std('#0b1219', 0.08, { metalness: 0.85 }),
      frame: std('#16181c', 0.4, { metalness: 0.3 }),
      band: std(k.accent === '#ffffff' ? k.shirt : k.accent, 0.8),
    };
    this.mats = M;
    const mk = (geo, mat, parent, pos, shadow = true) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = shadow;
      m.receiveShadow = true;
      if (pos) m.position.set(pos[0], pos[1], pos[2]);
      parent.add(m);
      return m;
    };
    const part = (name) => {
      const g = new THREE.Group();
      g.name = name;
      this.group.add(g);
      this.parts[name] = g;
      this.partList.push(g);
      return g;
    };

    const pelvis = part('pelvis');
    mk(G.pelvis, M.shorts, pelvis);
    // A mesh skinned between two body parts. Bone 0 hangs off part a at the
    // pose where the mesh's own space sits at rest; bone 1 is part b itself.
    const skinned = (geo, mat, a, at, b, flip = false) => {
      const b0 = new THREE.Bone(), b1 = new THREE.Bone();
      b0.position.fromArray(at);
      if (flip) b0.rotation.z = Math.PI;
      a.add(b0);
      b.add(b1);
      const m = new THREE.SkinnedMesh(geo, mat);
      m.bind(new THREE.Skeleton([b0, b1], [new THREE.Matrix4(), new THREE.Matrix4()]), new THREE.Matrix4());
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      this.group.add(m);
      return m;
    };
    const torso = part('torso');
    skinned(G.torso, M.shirt, pelvis, [0, BODY.waistY, 0], torso);
    mk(G.collar, M.trim, torso, null, false);
    mk(G.hem, M.hem, pelvis, [0, BODY.waistY, 0], false);
    mk(G.neck, M.skin, part('neck'));
    const head = part('head');
    mk(G.head, M.skin, head);
    mk(G.hair, M.hair, head);
    mk(G.ear, M.skin, head, [0.097, -0.005, -0.005], false);
    mk(G.ear, M.skin, head, [-0.097, -0.005, -0.005], false);
    mk(G.nose, M.skin, head, null, false);
    mk(G.sclera, M.sclera, head, null, false);
    mk(G.iris, M.eye, head, null, false);
    mk(G.lids, M.skin, head, null, false);
    mk(G.brows, M.brow, head, null, false);
    mk(G.lips, M.lip, head, null, false);
    mk(G.mouth, M.mouth, head, null, false);
    if (k.glasses) {
      mk(G.lenses, M.lens, head, null, false);
      mk(G.frame, M.frame, head, null, false);
    }
    if (k.headwear === 'cap') {
      mk(G.capDome, M.hat, head);
      mk(G.capButton, M.hat, head, [0, 0.136, -0.004], false);
      const brim = mk(G.brim, M.hat, head, [0, 0.053, faceZ(0, 0.05) * 1.09 - 0.032]);
      brim.rotation.x = 0.16;
    } else if (k.headwear !== 'none') {
      mk(G.visorBand, M.hat, head, [0, 0.046, -0.002]);
      const brim = mk(G.brim, M.hat, head, [0, 0.05, 0.045]);
      brim.rotation.x = 0.1;
    }
    if (k.ponytail) {
      const tail = part('ponytail');
      mk(G.ponytail, M.hair, tail);
      mk(G.tie, M.band, tail, null, false);
    }
    for (const s of ['L', 'R']) {
      const up = part('upper' + s);
      mk(G.upper, M.skin, up);
      mk(G.sleeve, M.sleeve, up);
      mk(G.sleeveHem, M.trim, up, null, false);
      const fo = part('fore' + s);
      mk(G.fore, M.skin, fo);
      if (s === 'R') mk(G.wristband, M.band, fo);
      const th = part('thigh' + s);
      // (limb space is body space turned half a turn about z)
      const hip = [s === 'L' ? BODY.hipHalf : -BODY.hipHalf, 0, 0];
      skinned(G.thigh, M.skin, pelvis, hip, th, true);
      skinned(G.shortLeg, M.shorts, pelvis, hip, th, true);
      mk(G.shortHem, M.shortsHem, th, null, false);
      const sh = part('shin' + s);
      mk(G.shin, M.skin, sh);
      mk(G.sock, M.sock, sh);
      const ft = part('foot' + s);
      mk(G.shoe, M.shoe, ft);
      mk(G.sole, M.sole, ft);
      mk(G.stripe, M.sole, ft, null, false);
      mk(G.laces, M.lace, ft, null, false);
      mk(G.heelTab, M.sole, ft, null, false);
    }
    mk(G.gripHand, M.skin, part('handR'));
    const handL = part('handL');
    this.openMesh = mk(G.openHand, M.skin, handL);
    this.fistMesh = mk(G.fist, M.skin, handL);
    this.fistMesh.visible = false;
    const paddle = buildPaddle(k);
    paddle.name = 'paddle';
    this.group.add(paddle);
    this.parts.paddle = paddle;
    this.partList.push(paddle);

    const bt = blobTexture();
    const blob = new THREE.Mesh(G.blob, new THREE.MeshBasicMaterial({
      map: bt, color: bt ? '#ffffff' : '#000000', transparent: true, opacity: bt ? 1 : 0.25, depthWrite: false,
    }));
    blob.renderOrder = 1;
    this.group.add(blob);
    this.parts.blob = blob;
    this.partList.push(blob);
  }

  placeAt(x, z, yaw = this.defaultYaw()) {
    this.pos.set(x, 0, z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.updateBasis();
    for (const f of this.feet) {
      f.pos.set(x + this.left.x * f.s * 0.17, 0, z + this.left.z * f.s * 0.17);
      f.disp.copy(f.pos);
      f.t = 1; f.lift = 0; f.dispLift = 0; f.pitch = 0;
      f.yaw = yaw + f.s * 0.15;
    }
    this.swing = null;
    this.lunge.set(0, 0, 0);
    this.twist = 0;
    this.hipTwist = 0;
    this.shift?.set(0, 0, 0);
    this.plantUntil = -1;
    for (const f of this.feet || []) f.goal = null;
    this.reaction = null;
    this.dip = null;
    this.fist = false;
    this.acc.set(0, 0, 0);
    this._prevVel.set(0, 0, 0);
    this.tail = null;
    this.computeKey(this.idleKey(), this._keyHand, this._keyQ, this._keyOff);
    this.hand.copy(this._keyHand);
    this.paddleQ.copy(this._keyQ);
    this.offHand.copy(this._keyOff);
  }

  resetForMatch() {
    this.input = null;
    this.moveTarget = null;
    this.locked = false;
    this.swing = null;
    this.readyStance = false;
    this.serveStance = false;
    this.gait = null;
    this.pose = null;
    this.reaction = null;
    this.dip = null;
    this.tapReach = 0;
    this.tapTouch = 0;
    this.fist = false;
    this.headYawOff = 0;
    this.headPitchOff = 0;
    this.armSwing = 0;
    this.stepPhase = 1;
    this.lastStepAt = -1;
    this.speed = 0;
    this.runW = 0;
    this.splitT = -10;
    this.time = 0;
    this.lastHitT = -10;
    this.lastVolleyT = -10;
    this.crouch = 0.06;
    this.lean = 0.1;
    this.twist = 0;
    this.hipTwist = 0;
    this.shift?.set(0, 0, 0);
    this.plantUntil = -1;
    for (const f of this.feet || []) f.goal = null;
    this.roll = 0;
    this.bob = 0;
    this.phase = 0;
    this.exertion = 0;
    this.breathPh = this.side === 'near' ? 0 : Math.PI;
    this.breath = 0;
    this.sway = 0;
    this._estDir.set(0, 0.1, -1);
    this.manualMove = false;
    this.offHandTip = null;
    for (const foot of this.feet) {
      foot.from.set(0, 0, 0);
      foot.dur = 0.2;
      foot.lead = 0.05;
      foot.lastStep = -1;
    }
    this.placeAt(0, this.sgn * 7.2);
  }

  // ----------------------------------------------------------------- helpers
  // body space is written for a right-hander; hs = -1 mirrors it for a lefty
  localToWorld(l, out, y = l[1]) {
    return out.set(this.pos.x, y, this.pos.z).addScaledVector(this.left, l[0] * this.hs).addScaledVector(this.fwd, l[2]);
  }
  dirToWorld(l, out) {
    return out.set(0, l[1], 0).addScaledVector(this.left, l[0] * this.hs).addScaledVector(this.fwd, l[2]).normalize();
  }
  offsetToWorld(l, out) {
    return out.set(0, l[1], 0).addScaledVector(this.left, l[0] * this.hs).addScaledVector(this.fwd, l[2]);
  }

  computeKey(key, outHand, outQ, outOff) {
    const drop = this.crouch * 0.8;
    this.localToWorld(key.hand, outHand, key.hand[1] - (key === CHEER ? 0 : drop));
    quatFromAxisNormal(this.dirToWorld(key.axis, this._tmp), this.dirToWorld(key.normal, this._tmp2), outQ);
    if (outOff) this.localToWorld(key.off, outOff, key.off[1] - drop);
  }

  idleKey() {
    if (this.serveStance) return SERVE_READY;
    if (this.pose === 'bounce') return BOUNCE;
    if (this.pose === 'relax' || this.pose === 'tap' || this.gait === 'walk') return RELAX;
    return READY;
  }

  // Paddle tap at the net after the match: both paddle faces meet over the
  // middle of the net (tapReach brings the arm up, tapTouch closes the gap).
  tapKey(outHand, outQ) {
    const n = -this.sgn;
    const gap = 0.0085 + 0.11 * (1 - this.tapTouch);
    _tapHand.set(0, 1.28 - BODY.grip - BODY.face, -n * gap);
    outHand.lerp(_tapHand, this.tapReach);
    quatFromAxisNormal(UP, _tapN.set(0, 0, n), _tapQ);
    outQ.slerp(_tapQ, this.tapReach);
  }

  // ----------------------------------------------------------------- control
  commitSwing(plan, shot, now) {
    const C = new V3(plan.C.x, plan.C.y, plan.C.z);
    let kind = plan.stroke.kind;
    const soft = shot.type === 'soft' || ['dink', 'drop', 'reset'].includes(shot.spec);
    if (kind !== 'oh' && soft && C.y < 0.85) kind = 'dink';
    const def = STROKES[kind];
    const hand = kind === 'oh' ? 1 : plan.stroke.hand;
    const style = shot.style || shot.spec || 'drive';
    const twoHanded = chooseBackhandGrip({
      hand, kind, style, reach: plan.ideal.reach || 0,
      lateralReach: Math.abs(C.x - plan.ideal.x),
    }) === 'double';
    const sw = {
      kind, baseKind: plan.stroke.kind, hand, twoHanded, def, side: def[hand > 0 ? 'fh' : 'bh'] || def.fh,
      commitT: now, contactT: plan.t, C, ideal: { x: plan.ideal.x, z: plan.ideal.z }, b: plan.b,
      shot, aim: shot.target ? { x: shot.target.x, z: shot.target.z } : { x: 0, z: -this.sgn * 4 },
      spec: shot.spec || 'drive', feasible: plan.feasible,
      hit: false, whiff: false, cancelled: false, started: false,
      startHand: new V3(), startQ: new THREE.Quaternion(),
      fwdDur: def.fwd,
    };
    this.setSwingTiming(sw, now);
    this.swing = sw;
    if (shot.type !== 'user') this.setVariant(sw, { style: shot.style, spec: shot.spec, attack: shot.spec === 'drive' || shot.spec === 'smash' });
    return sw;
  }

  setSwingTiming(sw, now) {
    const avail = sw.contactT - now;
    sw.fwdDur = Math.max(0.07, Math.min(sw.def.fwd, avail));
    sw.fwdStart = sw.contactT - sw.fwdDur;
    sw.endT = sw.contactT + sw.def.follow;
    sw.recoverEnd = sw.endT + 0.4;
  }

  // Human swings settle their stroke late: a light touch becomes a compact
  // dink stroke, a long wind-up a full swing.
  restyleSwing(sw, soft) {
    if (sw.started || sw.kind === 'serve' || sw.baseKind === 'oh') return;
    const kind = soft && sw.C.y < 0.85 ? 'dink' : sw.baseKind;
    if (kind === sw.kind) return;
    sw.kind = kind;
    sw.twoHanded = chooseBackhandGrip({
      hand: sw.hand, kind, style: sw.shot.style || sw.shot.spec || 'drive',
      reach: sw.ideal.reach || 0, lateralReach: Math.abs(sw.C.x - sw.ideal.x),
    }) === 'double';
    sw.def = STROKES[kind];
    sw.side = sw.def[sw.hand > 0 ? 'fh' : 'bh'] || sw.def.fh;
    sw.variant = null;
    sw.fwdDur = Math.max(0.07, Math.min(sw.def.fwd, sw.contactT - sw.commitT));
    sw.fwdStart = sw.contactT - sw.fwdDur;
    sw.endT = sw.contactT + sw.def.follow;
    sw.recoverEnd = sw.endT + 0.4;
  }

  // Volley serve: hold, drop and strike below the waist with an upward arc.
  commitServe(now, shot) {
    const def = STROKES.serve;
    const release = this.localToWorld(def.fh.offBack, new V3());
    release.addScaledVector(this.fwd, 0.02);
    const releaseT = now + 0.3;
    // time from the toss until it drops to contact height
    const drop = Math.max(0.05, release.y - SERVE_CONTACT_Y);
    const dtFall = (SERVE_TOSS_V + Math.sqrt(SERVE_TOSS_V * SERVE_TOSS_V + 2 * 9.81 * drop)) / 9.81;
    const contactT = releaseT + dtFall;
    const C = release.clone();
    C.y += SERVE_TOSS_V * dtFall - 0.5 * 9.81 * dtFall * dtFall;
    const sw = {
      kind: 'serve', baseKind: 'serve', hand: 1, def, side: def.fh, commitT: now, contactT, releaseT, released: false,
      releasePos: release, C, ideal: { x: this.pos.x, z: this.pos.z }, b: 0, shot,
      aim: shot.target ? { x: shot.target.x, z: shot.target.z } : { x: 0, z: -this.sgn * 5 },
      spec: shot.spec, feasible: true, hit: false, whiff: false, cancelled: false, started: false,
      startHand: new V3(), startQ: new THREE.Quaternion(), fwdDur: def.fwd,
    };
    this.setSwingTiming(sw, now);
    this.swing = sw;
    return sw;
  }

  updatePlan(plan, now) {
    const sw = this.swing;
    if (!sw || sw.hit || sw.kind === 'serve') return;
    sw.C.set(plan.C.x, plan.C.y, plan.C.z);
    sw.contactT = plan.t;
    sw.ideal.x = plan.ideal.x;
    sw.ideal.z = plan.ideal.z;
    sw.b = plan.b;
    if (!sw.started) this.setSwingTiming(sw, now);
    else sw.endT = sw.contactT + sw.def.follow;
  }

  cancelSwing() {
    if (this.swing && !this.swing.hit) this.swing.cancelled = true;
  }

  // opts (body language only): { part: injury region, limb: 1 off-hand side | -1 paddle side }
  react(kind, t0, opts = null) { this.reaction = opts ? { kind, t0, dur: REACT_DUR[kind], ...opts } : { kind, t0, dur: REACT_DUR[kind] }; }
  // how much of their form a tired player keeps (1 = fresh)
  formFit() { return 0.6 + 0.4 * clamp(this.energy ?? 1, 0, 1); }
  // dive for a ball out of reach: down for about a second, then back up
  startDive(now, dir) { this.dive = { t0: now, dir: { x: dir.x, z: dir.z } }; }
  get diving() { return !!this.dive; }
  splitStep(now) { this.splitT = now; }

  // ----------------------------------------------------------------- movement
  update(dt, now) {
    this.time = now;
    const sw = this.swing;
    let dx = 0, dz = 0;
    const footwork = sw && !sw.hit && !sw.cancelled && sw.kind !== 'serve' &&
      (!this.manualMove || Math.hypot(sw.ideal.x - this.pos.x, sw.ideal.z - this.pos.z) < 0.9);
    const dv = this.dive;
    if (dv) {
      const t = now - dv.t0;
      if (t > 1.15) this.dive = null;
      else {
        // slide out along the dive, then lie still and get up
        const k = t < 0.22 ? 3.2 * (1 - t / 0.22) : 0;
        this.vel.set(dv.dir.x * k, 0, dv.dir.z * k);
        this.pos.x += this.vel.x * dt;
        this.pos.z += this.vel.z * dt;
        this.updateBasis();
        return;
      }
    }
    // Career: an injured or strong body accelerates differently (matchFx.accel),
    // and a bot that is poor at chasing lobs runs one down slower (chaseMul)
    const A = this.matchFx ? this.accel * this.matchFx.accel : this.accel;
    if (this.locked) {
      // standing (serving / dead ball)
    } else if (footwork) {
      const ex = sw.ideal.x - this.pos.x, ez = sw.ideal.z - this.pos.z;
      const d = Math.hypot(ex, ez);
      if (d > 0.02) {
        const top = this.chaseMul === undefined ? this.maxSpeed * (this.fatigueMul ?? 1) : this.maxSpeed * (this.fatigueMul ?? 1) * this.chaseMul;
        const s = Math.min(top, Math.sqrt(2 * A * 1.2 * d));
        dx = (ex / d) * s; dz = (ez / d) * s;
      }
    } else if (this.input) {
      dx = this.input.x * this.maxSpeed * (this.fatigueMul ?? 1);
      dz = this.input.z * this.maxSpeed * (this.fatigueMul ?? 1);
    } else if (this.moveTarget) {
      const mt = this.moveTarget;
      const ex = mt.x - this.pos.x, ez = mt.z - this.pos.z;
      const d = Math.hypot(ex, ez);
      if (d > 0.04) {
        let cap = mt.speed ?? this.maxSpeed * (this.fatigueMul ?? 1) * (mt.urgency ?? 0.85);
        if (this.chaseMul !== undefined && mt.speed == null) cap *= this.chaseMul;
        const s = Math.min(cap, Math.sqrt(2 * (mt.accel ?? A) * d));
        dx = (ex / d) * s; dz = (ez / d) * s;
      }
    }
    // walking between points starts and stops gently
    const accel = !footwork && !this.locked && this.moveTarget?.accel ? this.moveTarget.accel : A;
    let ax = dx - this.vel.x, az = dz - this.vel.z;
    const al = Math.hypot(ax, az);
    const braking = dx * this.vel.x + dz * this.vel.z <= 0 || Math.hypot(dx, dz) < Math.hypot(this.vel.x, this.vel.z);
    const maxDv = accel * (braking ? 1.5 : 1) * dt;
    if (al > maxDv) { ax *= maxDv / al; az *= maxDv / al; }
    this.vel.x += ax; this.vel.z += az;
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;

    const xMax = COURT.halfW + 2.8;
    if (Math.abs(this.pos.x) > xMax) { this.pos.x = Math.sign(this.pos.x) * xMax; this.vel.x = 0; }
    let depth = this.pos.z * this.sgn;
    if (depth < 0.2) { depth = 0.2; this.vel.z = 0; }
    if (depth > COURT.halfL + 3.4) { depth = COURT.halfL + 3.4; this.vel.z = 0; }
    this.pos.z = depth * this.sgn;

    let want = this.defaultYaw(), turn = 7;
    const mt = this.moveTarget;
    if (this.gait === 'walk' && mt && !footwork) {
      // walk facing where you're going; turn back to the net for the last steps
      const ex = mt.x - this.pos.x, ez = mt.z - this.pos.z;
      if (mt.faceTravel && Math.hypot(ex, ez) > 0.7) want = Math.atan2(ex, ez);
      turn = 4.5;
    }
    if (sw && !sw.cancelled && now < sw.endT) {
      const h = Math.atan2(this._estDir.x, this._estDir.z);
      want += clamp(wrapAngle(h - want), -0.7, 0.7) * 0.45;
    }
    // running hard back for a lob: turn and run, then turn back when slowing
    const back = -(this.vel.x * this.fwd.x + this.vel.z * this.fwd.z);
    if (back > 2.8 && !(sw && sw.started)) { want = Math.atan2(this.vel.x, this.vel.z); turn = 9; }
    else if (sw && sw.tweener && !sw.hit) { want = this.yaw; turn = 0; } // back to the net, ball between the legs
    this.yaw += clamp(wrapAngle(want - this.yaw), -turn * dt, turn * dt);
    this.updateBasis();
  }

  // ----------------------------------------------------------------- feet
  footHome(f, stance, lead, out) {
    return out.set(
      this.pos.x + this.left.x * f.s * stance + this.vel.x * lead,
      0,
      this.pos.z + this.left.z * f.s * stance + this.vel.z * lead,
    );
  }

  updateFeet(dt) {
    const speed = Math.hypot(this.vel.x, this.vel.z);
    const walking = this.gait === 'walk';
    const runW = walking ? 0 : smoothstep(1.4, 2.9, speed);
    const stance = walking ? 0.1 : 0.15 + this.crouch * 0.45;
    const tmp = this._tmp3;
    let stepping = null;
    for (const f of this.feet) {
      if (f.t < 1) {
        f.t = Math.min(1, f.t + dt / f.dur);
        const target = f.goal || this.footHome(f, stance, f.dur * (1 - f.t) + f.lead, tmp);
        f.pos.lerpVectors(f.from, target, smoothstep(0, 1, f.t));
        f.lift = Math.sin(Math.PI * f.t) * (walking ? 0.045 : 0.05 + 0.02 * speed);
        if (f.t < 1) stepping = f; else f.goal = null;
      } else f.lift = 0;
    }
    this.stepPhase = stepping ? stepping.t : 1;
    if (walking && speed > 0.3) {
      // a walk: feet alternate on a steady cadence, each landing half a step
      // ahead of the hips
      const stepT = clamp(0.64 - 0.1 * speed, 0.44, 0.6);
      if ((!stepping || stepping.t > 0.85) && this.time - this.lastStepAt >= stepT) {
        const f = this.feet[0].lastStep <= this.feet[1].lastStep ? this.feet[0] : this.feet[1];
        this.startStep(f, stepT * 0.86, stepT * 0.5);
        this.lastStepAt = this.time;
      }
    } else if (!stepping || stepping.t > 0.55) {
      let best = null, bestErr = 0;
      for (const f of this.feet) {
        if (f.t < 1) continue;
        const h = this.footHome(f, stance, 0.12, tmp);
        const err = Math.hypot(h.x - f.pos.x, h.z - f.pos.z);
        if (err > bestErr) { bestErr = err; best = f; }
      }
      // feet stay planted through the stroke unless the body has really moved off them
      const planted = this.time < (this.plantUntil ?? -1);
      const thr = planted ? 0.42 : speed > 0.25 ? 0.06 + 0.045 * speed : 0.085;
      if (best && bestErr > thr && this.time - best.lastStep > 0.08) {
        this.startStep(best, clamp(0.25 - 0.028 * speed, 0.12, 0.25), 0.05);
      }
    }
    // arms swing against the legs: +1 when the right foot is ahead
    if (walking && speed > 0.3) {
      const r = this.feet[1].pos, l = this.feet[0].pos;
      const rel = ((r.x - l.x) * this.vel.x + (r.z - l.z) * this.vel.z) / speed;
      this.armSwing += (clamp(rel / 0.42, -1, 1) - this.armSwing) * damp(10, dt);
    } else this.armSwing *= 1 - damp(6, dt);
    if (runW > 0) {
      const stride = clamp(0.6 + 0.27 * speed, 0.6, 2.0);
      this.phase += ((2 * Math.PI * speed) / stride) * dt;
      const mx = this.vel.x / Math.max(speed, 1e-3), mz = this.vel.z / Math.max(speed, 1e-3);
      for (const f of this.feet) {
        const ph = this.phase + (f.s > 0 ? 0 : Math.PI);
        const off = -(stride / 4) * Math.cos(ph);
        const lift = Math.max(0, Math.sin(ph)) * (0.06 + 0.035 * speed);
        const hx = this.pos.x + this.left.x * f.s * stance * 0.75;
        const hz = this.pos.z + this.left.z * f.s * stance * 0.75;
        f.disp.set(lerp(f.pos.x, hx + mx * off, runW), 0, lerp(f.pos.z, hz + mz * off, runW));
        f.dispLift = lerp(f.lift, lift, runW);
        if (runW > 0.6) { f.pos.copy(f.disp); f.t = 1; f.lift = 0; }
      }
    } else {
      for (const f of this.feet) { f.disp.copy(f.pos); f.dispLift = f.lift; }
    }
    for (const f of this.feet) {
      const want = this.yaw + f.s * 0.15;
      if (f.t < 1 || runW > 0.3 || f.dispLift > 0) f.yaw += wrapAngle(want - f.yaw) * damp(14, dt);
    }
    // foot roll (+ toes up, - heel up): the heel strikes first, the foot rolls
    // flat, and the trailing foot peels off its toes as the other swings through
    for (const f of this.feet) {
      let pitch = clamp(f.dispLift * 2.2, 0, 0.45);
      if (walking && speed > 0.3) {
        const o = f === this.feet[0] ? this.feet[1] : this.feet[0];
        if (f.t < 1) pitch = -0.42 * (1 - smoothstep(0, 0.35, f.t)) + 0.24 * smoothstep(0.45, 0.95, f.t);
        else {
          pitch = 0.24 * (1 - smoothstep(0, 0.14, this.time - f.lastStep - f.dur));
          const ahead = ((f.pos.x - this.pos.x) * this.vel.x + (f.pos.z - this.pos.z) * this.vel.z) / speed;
          if (o.t < 1 && ahead < -0.08) pitch -= 0.42 * smoothstep(0.4, 1, o.t);
        }
      }
      if (runW > 0) {
        const u = (((this.phase + (f.s > 0 ? 0 : Math.PI)) % TAU) + TAU) % TAU;
        const run = u < Math.PI
          ? -0.55 * (1 - smoothstep(0, 0.4 * Math.PI, u)) + 0.18 * smoothstep(0.55 * Math.PI, 0.95 * Math.PI, u)
          : 0.18 * (1 - smoothstep(Math.PI, 1.15 * Math.PI, u)) - 0.55 * smoothstep(1.6 * Math.PI, 2 * Math.PI, u);
        pitch = lerp(pitch, run, runW);
      }
      f.pitch += (pitch - f.pitch) * damp(30, dt);
    }
    this.runW = runW;
    this.speed = speed;
  }

  startStep(f, dur, lead, goal = null) {
    f.from.copy(f.pos);
    f.t = 0;
    f.dur = dur;
    f.lead = lead;
    f.lastStep = this.time;
    f.goal = goal ? (f.goal || new V3()).copy(goal) : null;
  }

  // The stroke's shape for this shot (chop, lob, flick, block) on top of the base stroke.
  setVariant(sw, { style = null, spec = null, attack = false } = {}) {
    if (!sw || sw.started || sw.kind === 'serve' || sw.kind === 'oh') return;
    const base = sw.def[sw.hand > 0 ? 'fh' : 'bh'] || sw.def.fh;
    let v = null;
    if (sw.kind === 'ground' && style === 'chop') v = 'chop';
    else if (sw.kind === 'ground' && (style === 'lob' || spec === 'lob')) v = 'lob';
    else if (sw.kind === 'dink' && attack) v = 'flick';
    else if (sw.kind === 'volley' && (spec === 'reset' || style === 'slice') && !attack) v = 'block';
    if (v === sw.variant) return;
    sw.variant = v;
    const fwd = v && VARIANTS[v].fwd ? VARIANTS[v].fwd : sw.def.fwd;
    sw.fwdDur = Math.max(0.07, Math.min(fwd, sw.contactT - sw.commitT));
    sw.fwdStart = sw.contactT - sw.fwdDur;
    if (!v) { sw.side = base; return; }
    const V = VARIANTS[v];
    sw.side = { ...base, ...(V.back ? { back: mirror(V.back, sw.hand) } : {}), ...(V.follow ? { follow: mirror(V.follow, sw.hand) } : {}) };
  }

  // ----------------------------------------------------------------- pose
  contactPose(sw, shoulder, outHand, outQ) {
    const N = this._estDir;
    const A = this._tmp.subVectors(sw.C, shoulder).normalize();
    if (sw.kind === 'oh') A.addScaledVector(UP, 0.8).normalize();
    A.addScaledVector(N, -A.dot(N));
    if (A.lengthSq() < 0.04) A.copy(UP).addScaledVector(N, -N.y);
    A.normalize();
    outHand.copy(sw.C).addScaledVector(N, -(BALL.r + 0.008)).addScaledVector(A, -(BODY.face + BODY.grip));
    quatFromAxisNormal(A, N, outQ);
  }

  // Resolves the back / follow keyframe of a stroke into world space.
  strokeKey(sw, key, outHand, outQ) {
    if (key.rel === 'contact') {
      outHand.copy(this._contactHand).add(this.offsetToWorld(key.hand, this._tmp2));
      outQ.copy(this._contactQ);
      return;
    }
    const y = key.rel === 'cy' ? clamp(sw.C.y + key.hand[1], 0.45, 1.5) : key.hand[1];
    this.localToWorld(key.hand, outHand, y);
    quatFromAxisNormal(this.dirToWorld(key.axis, this._tmp), this.dirToWorld(key.normal, this._tmp2), outQ);
  }

  computeFrames() {
    this._pelvis.set(this.pos.x, BODY.hipH - this.crouch + this.bob, this.pos.z).add(this.lunge).add(this.shift).addScaledVector(this.left, this.sway);
    this._e.set(this.lean * 0.3, this.yaw + this.hipTwist, this.roll * 0.5, 'YXZ');
    this._pelvisQ.setFromEuler(this._e);
    this._waist.set(0, BODY.waistY, 0).applyQuaternion(this._pelvisQ).add(this._pelvis);
    this._e.set(this.lean, this.yaw + this.twist, this.roll, 'YXZ');
    this._chestQ.setFromEuler(this._e);
    const b = this.breath;
    // _shR is the paddle shoulder, _shL the free one (mirrored for a lefty); the
    // paddle shoulder shrugs up on high balls and reaches forward on a stretch
    const reachY = clamp((this.hand.y - (BODY.hipH + BODY.waistY + BODY.shoulderY) - 0.15) * 0.1, 0, 0.045);
    this._shL.set(BODY.shoulderX * this.hs, BODY.shoulderY + b, -0.01).applyQuaternion(this._chestQ).add(this._waist);
    this._shR.set(-BODY.shoulderX * this.hs, BODY.shoulderY + b + reachY, -0.01).applyQuaternion(this._chestQ).add(this._waist);
    const reach = this._tmp4 || (this._tmp4 = new V3());
    reach.subVectors(this.hand, this._shR);
    const over = reach.length() - ARM * 0.9;
    if (over > 0) this._shR.addScaledVector(reach.normalize(), Math.min(0.05, over * 0.5));
    this._neck.set(0, BODY.neckY - 0.03 + b * 0.8, -0.005).applyQuaternion(this._chestQ).add(this._waist);
    this._hipL.set(BODY.hipHalf, 0, 0).applyQuaternion(this._pelvisQ).add(this._pelvis);
    this._hipR.set(-BODY.hipHalf, 0, 0).applyQuaternion(this._pelvisQ).add(this._pelvis);
  }

  updatePose(dt, now, lookAt) {
    this.time = now;
    const sw = this.swing;
    this.updateFeet(dt);

    // ---- posture targets
    const ready = this.readyStance && !this.locked;
    const st0 = this.stance, fit = this.formFit();
    let crouchT = ready ? (0.055 + st0.crouch) * fit : 0.022;
    let leanT = ready ? 0.2 + st0.lean : 0.06;
    let twistT = 0;
    let phase = 'idle';
    if (sw && !sw.cancelled) {
      if (now < sw.fwdStart) phase = 'prep';
      else if (now < sw.contactT || (!sw.hit && !sw.whiff && now < sw.contactT + 0.02)) phase = 'fwd';
      else if (now < sw.endT) phase = 'follow';
      else if (now < sw.recoverEnd) phase = 'recover';
      else { this.swing = null; phase = 'idle'; }
      if (phase !== 'idle' && phase !== 'recover') {
        const cy = sw.C.y;
        const readyC = crouchT, readyL = leanT;
        crouchT = sw.kind === 'oh' ? 0.015 : clamp((0.95 - cy) * 0.26, 0, 0.11) + 0.042;
        leanT = sw.kind === 'oh' ? (phase === 'follow' ? 0.3 : -0.05) : 0.16 + clamp((1.0 - cy) * 0.6, 0, 0.5);
        if (sw.kind === 'serve') { crouchT = 0.06; leanT = 0.2; }
        // sit into the legs on the backswing, then drive up through the ball
        const pw = (STROKE_POWER[sw.kind] ?? 0.6) * this.formFit();
        if (phase === 'prep') {
          crouchT += 0.04 * pw;
          // the load comes late: until the last moments you stay in an athletic ready position
          if (sw.kind !== 'serve') {
            const w = smoothstep(sw.fwdStart - 0.45, sw.fwdStart - 0.1, now);
            crouchT = lerp(Math.max(readyC, 0.05), crouchT, w);
            leanT = lerp(Math.max(readyL, 0.14), leanT, w);
          }
        }
        if (sw.lunge > 0.1 && phase !== 'prep') crouchT += 0.16 * sw.lunge;
        else if (phase === 'follow') { crouchT -= 0.02 * pw; leanT += 0.08 * pw; }
      }
    } else if (sw && sw.cancelled) {
      this.swing = null;
    }
    // between points: walking, bouncing the ball, the paddle tap, reactions
    const idle = !sw || phase === 'idle';
    const R = this.reaction;
    let rk = null, rt = 0, talk = null, talkW = 0;
    if (R && BODY_TALK[R.kind]) {
      // standing still, and not serving, bouncing the ball or tapping paddles
      const busy = this.pose === 'bounce' || this.pose === 'tap' || this.serveStance || this.locked;
      const stand = busy ? 0 : 1 - smoothstep(0.25, 0.7, this.speed);
      if (now >= R.t0) R.p = (R.p || 0) + dt * stand;
      rt = R.p || 0;
      if (rt > R.dur) this.reaction = null;
      else if (rt > 0) {
        rk = R.kind;
        talk = R;
        talkW = smoothstep(0, 0.5, rt) * (1 - smoothstep(R.dur - 0.6, R.dur, rt)) * stand;
      }
    } else if (R) {
      rt = now - R.t0;
      if (rt > R.dur) this.reaction = null;
      else if (rt >= 0) rk = R.kind;
    }
    let dip = 0;
    if (this.dip) {
      const t = now - this.dip.t0, tc = this.dip.tc;
      dip = t < tc ? smoothstep(0, tc, t) : 1 - smoothstep(tc, tc + 0.4, t);
      if (t > tc + 0.4) this.dip = null;
    }
    if (idle && (this.gait === 'walk' || this.pose === 'relax')) { crouchT = 0.012; leanT = 0.035; }
    if (idle && this.pose === 'bounce') { crouchT = 0.03 + 0.07 * dip; leanT = 0.1 + 0.18 * dip; }
    if (idle && this.pose === 'tap') { crouchT = 0.02; leanT = 0.05 + 0.12 * this.tapReach; }
    let up = 0, pull = 0;
    this.headYawOff = 0;
    this.headPitchOff = 0;
    if (rk === 'pump') {
      up = smoothstep(0, 0.2, rt) * (1 - smoothstep(0.8, 1.1, rt));
      pull = Math.max(bump(rt, 0.36, 0.085), bump(rt, 0.66, 0.085)) * up;
      crouchT += 0.045 * pull;
      leanT += 0.17 * pull;
      this.headPitchOff = 0.25 * pull - 0.15 * up * (1 - pull);
    } else if (rk === 'shake') {
      const e = smoothstep(0.05, 0.25, rt) * (1 - smoothstep(0.95, 1.3, rt));
      leanT += 0.12 * e;
      this.headYawOff = 0.3 * Math.sin((rt - 0.05) * Math.PI * 2 * 2.4) * e;
      this.headPitchOff = 0.38 * smoothstep(0, 0.35, rt) * (1 - smoothstep(1.05, 1.45, rt));
    } else if (rk === 'flip') {
      // eyes follow the coin up and back down to the court
      this.headPitchOff = -0.45 * bump(rt, 0.75, 0.25) + 0.35 * smoothstep(1.0, 1.4, rt);
      leanT += 0.08 * smoothstep(1.0, 1.4, rt);
    } else if (rk === 'celebrate') {
      crouchT = 0.015;
      leanT = -0.05;
      this.headPitchOff = -0.35 * smoothstep(0, 0.3, rt) * (1 - smoothstep(2.0, 2.5, rt));
    } else if (talk) {
      const P = this.talkPosture(talk, rt);
      crouchT = lerp(crouchT, P.crouch, talkW);
      leanT = lerp(leanT, P.lean, talkW);
      this.headPitchOff = P.pitch * talkW;
      this.headYawOff = P.yaw * talkW;
    }
    this.fist = (rk === 'pump' && up > 0.3) || (rk === 'celebrate' && rt < R.dur - 0.3);
    const runW = this.runW || 0;
    crouchT += runW * 0.05;
    // lean with the running speed and into every start and stop: braking
    // hard plants the feet and tips the body back
    if (dt > 0) {
      const k = damp(12, dt);
      this.acc.x += ((this.vel.x - this._prevVel.x) / dt - this.acc.x) * k;
      this.acc.z += ((this.vel.z - this._prevVel.z) / dt - this.acc.z) * k;
      this._prevVel.copy(this.vel);
    }
    const vl = this.vel.x * this.left.x + this.vel.z * this.left.z;
    const vf = this.vel.x * this.fwd.x + this.vel.z * this.fwd.z;
    const al = this.acc.x * this.left.x + this.acc.z * this.left.z;
    const af = this.acc.x * this.fwd.x + this.acc.z * this.fwd.z;
    leanT += runW * 0.1 + clamp(vf * 0.014, -0.06, 0.07) + clamp(af * 0.009, -0.14, 0.12);
    crouchT += clamp(Math.hypot(this.acc.x, this.acc.z) * 0.0016, 0, 0.035);
    // a low, wide ball: bend sideways at the waist toward it
    let rollT = clamp(-vl * 0.02 - al * 0.008, -0.2, 0.2);
    if (sw && !sw.cancelled && (phase === 'prep' || phase === 'fwd') && sw.C.y < 0.6 && sw.kind !== 'serve') rollT += sw.hand * this.hs * 0.12 * (0.6 - sw.C.y) / 0.6;
    if (talk) rollT = lerp(rollT, this._talkP.roll, talkW);
    // diving: laid out along the dive, then pushing back up
    let fast = 1;
    if (this.dive) {
      const t = now - this.dive.t0, d = this.dive.dir;
      const down = smoothstep(0, 0.16, t) * (1 - smoothstep(0.72, 1.12, t));
      const f = d.x * this.fwd.x + d.z * this.fwd.z, l = d.x * this.left.x + d.z * this.left.z;
      crouchT = lerp(crouchT, 0.66, down);
      leanT = lerp(leanT, 0.35 + 0.9 * Math.max(0, f), down);
      rollT = lerp(rollT, -l * 1.05, down);
      fast = 2.4;
    }
    this.crouch += (crouchT - this.crouch) * damp(9 * fast, dt);
    this.lean += (leanT - this.lean) * damp(8 * fast, dt);
    this.roll += (rollT - this.roll) * damp(8 * fast, dt);

    // breathing: deeper and faster after hard running
    this.exertion = clamp(this.exertion + (this.speed > 2 ? (this.speed / this.maxSpeed) * 0.05 : -0.012) * dt, 0, 1);
    this.breathPh += dt * Math.PI * 2 * lerp(0.24, 0.55, this.exertion);
    this.breath = Math.sin(this.breathPh) * lerp(0.0035, 0.01, this.exertion);
    // panting: slow, deep breaths that lift the shoulders off the knees
    if (talk && talk.kind === 'pant') this.breath += Math.sin(rt * TAU * 0.7) * TALK.pant.breath * talkW;

    // bob: running rhythm, split step, a light bounce on the toes while
    // waiting for the ball, and a slow weight shift when standing about
    let bob = -Math.abs(Math.sin(this.phase)) * 0.03 * runW;
    if (this.gait === 'walk' && this.speed > 0.3) bob += 0.012 * (Math.sin(Math.PI * this.stepPhase) - 0.5);
    if (rk === 'celebrate') bob += 0.025 * Math.max(0, Math.sin(rt * Math.PI * 2 * 2.2)) * (1 - smoothstep(0.8, 1.4, rt));
    const st = now - this.splitT;
    if (st >= 0 && st < 0.34) bob += Math.sin((st / 0.34) * Math.PI * 2) * 0.045 * (1 - st / 0.34);
    const still = 1 - smoothstep(0.2, 0.8, this.speed);
    if (ready && !sw) bob += (Math.sin(now * Math.PI * 2 * (1.4 + 0.4 * this.stance.bounce) + this.sgn) * 0.5 + 0.5) * -0.009 * this.stance.bounce * still;
    // split step: a small hop that lands as the opponent strikes the ball
    if (st >= 0 && st < 0.3 && ready) bob += Math.sin((st / 0.3) * Math.PI) * 0.035 * fit;
    // a tweaked leg: a dip on every step onto it
    if (this.tweaked && this.speed > 0.4) bob -= 0.022 * Math.max(0, Math.sin(this.phase + Math.PI * 0.5));
    // an erne: a leap across the corner of the kitchen
    if (sw && sw.erne && !sw.cancelled && now < sw.contactT + 0.12) {
      const u = clamp((now - (sw.contactT - 0.45)) / 0.55, 0, 1);
      bob += Math.sin(u * Math.PI) * 0.22;
    }
    this.bob = bob;
    this.sway += ((ready || sw ? 0 : Math.sin(now * 1.1 + this.sgn * 2) * 0.012 * still) - this.sway) * damp(4, dt);

    // step into the ball: the front foot (left on a forehand, right on a backhand)
    // lands just before the forward swing, then both feet stay planted
    const swingOn = sw && !sw.cancelled && phase !== 'idle' && phase !== 'recover';
    if (swingOn && !sw.stepped && sw.kind !== 'serve' && sw.kind !== 'oh') {
      const STEP = sw.kind === 'volley' ? 0.12 : 0.17;
      if (now >= sw.fwdStart - STEP) {
        sw.stepped = true;
        const f = this.feet.find((x) => x.s === (sw.hand > 0 ? 1 : -1) * this.hs);
        if (f && this.speed < 2.4 && !sw.erne && !sw.tweener) {
          // a ball out wide: the step becomes a lunge toward it
          // the gap left once the feet have done what they can in the time remaining
          const need = this._tmp2.set(sw.ideal.x - this.pos.x, 0, sw.ideal.z - this.pos.z);
          const cover = this.maxSpeed * Math.max(0, sw.contactT - now) * 0.55;
          // a hurt or tired bot (Career) hesitates to stretch: reachMul < 1
          sw.lunge = clamp(need.length() - cover - 0.12, 0, this.reachMul === undefined ? 0.5 : 0.5 * this.reachMul);
          const fit = this.formFit();
          const len = (sw.kind === 'ground' ? 0.3 : sw.kind === 'dink' ? 0.26 : 0.14) * fit + sw.lunge;
          const g = this._tmp3.copy(f.pos).addScaledVector(this.fwd, len * (sw.lunge > 0.1 ? 0.55 : 1)).addScaledVector(this.left, -sw.hand * this.hs * 0.04);
          if (sw.lunge > 0.1) g.addScaledVector(need.normalize(), sw.lunge * 0.9);
          g.y = 0;
          this.startStep(f, STEP, 0, g);
        }
        this.plantUntil = sw.endT;
      }
    }
    const pwS = swingOn ? (STROKE_POWER[sw.kind] ?? 0.6) : 0;
    const shiftT = this._tmp2.set(0, 0, 0);
    if (swingOn) shiftT.copy(this.fwd).multiplyScalar(phase === 'prep' ? -0.035 * pwS : 0.075 * pwS);
    this.shift.lerp(shiftT, damp(phase === 'fwd' ? 16 : 7, dt));
    // hips: lead the shoulders into the ball, then the shoulders whip past them
    let hipT = this.twist * 0.35;
    if (swingOn) {
      const tw = sw.side.twist.map((v) => v * this.hs);
      hipT = phase === 'prep' ? tw[0] * 0.5 : phase === 'fwd' ? tw[1] * 0.6 + tw[2] * 0.25 : tw[2] * 0.55;
    }
    this.hipTwist += (hipT - this.hipTwist) * damp(swingOn && phase === 'fwd' ? 22 : 9, dt);

    this.computeFrames();

    // ---- paddle arm
    if (sw && !sw.cancelled && phase !== 'idle') {
      const aim = sw.aim;
      estimateLaunchDir(sw.C, aim, sw.spec, this._estDir);
      this.contactPose(sw, this._shR, this._contactHand, this._contactQ);
      const S = sw.side;
      const tw = S.twist.map((v) => v * this.hs);
      if (phase === 'prep') {
        this.strokeKey(sw, S.back, this._keyHand, this._keyQ);
        const rate = clamp(1.2 / Math.max(0.04, sw.fwdStart - now), 7, 30);
        const a = damp(rate, dt);
        this.hand.lerp(this._keyHand, a);
        this.paddleQ.slerp(this._keyQ, a);
        twistT = tw[0];
        this.twist += (twistT - this.twist) * damp(rate * 0.8, dt);
        this.localToWorld(S.offBack, this._keyOff);
      } else if (phase === 'fwd') {
        if (!sw.started) {
          sw.started = true;
          sw.startHand.copy(this.hand);
          sw.startQ.copy(this.paddleQ);
          sw.startTwist = this.twist;
        }
        const u = clamp((now - sw.fwdStart) / Math.max(0.03, sw.contactT - sw.fwdStart), 0, 1);
        const e = easeIn(u);
        // curved low-to-high path
        const ctrl = this._tmp2.lerpVectors(sw.startHand, this._contactHand, 0.5);
        if (sw.kind === 'ground' || sw.kind === 'serve') ctrl.y -= 0.1;
        if (sw.kind === 'oh') ctrl.y += 0.12;
        ctrl.addScaledVector(this._estDir, -0.1);
        const a1 = this._tmp3.lerpVectors(sw.startHand, ctrl, e);
        const a2 = this._tmp.lerpVectors(ctrl, this._contactHand, e);
        this.hand.lerpVectors(a1, a2, e);
        // the wrist lags, then the face snaps square at contact
        this.paddleQ.slerpQuaternions(sw.startQ, this._contactQ, Math.pow(e, 1.7));
        this.twist = lerp(sw.startTwist, tw[1], e);
        this.localToWorld(S.offBack, this._keyOff);
      } else if (phase === 'follow') {
        const u = clamp((now - sw.contactT) / sw.def.follow, 0, 1);
        const e = easeOut(u);
        this.strokeKey(sw, S.follow, this._keyHand, this._keyQ);
        const ctrl = this._tmp2.copy(this._contactHand).addScaledVector(this._estDir, 0.25);
        ctrl.y += 0.06;
        const a1 = this._tmp3.lerpVectors(this._contactHand, ctrl, e);
        const a2 = this._tmp.lerpVectors(ctrl, this._keyHand, e);
        this.hand.lerpVectors(a1, a2, e);
        this.paddleQ.slerpQuaternions(this._contactQ, this._keyQ, e);
        this.twist = lerp(tw[1], tw[2], e);
        this.localToWorld(S.offFollow, this._keyOff);
        // already sprinting away (to the net after a drive): cut the finish short, paddle up in front
        const off = runW * smoothstep(0.3, 0.75, u);
        if (off > 0.01) {
          this.computeKey(READY, this._keyHand, this._keyQ, this._keyOff);
          this.hand.lerp(this._keyHand, off);
          this.paddleQ.slerp(this._keyQ, off);
          this.twist = lerp(this.twist, 0, off);
        }
      } else {
        this.computeKey(READY, this._keyHand, this._keyQ, this._keyOff);
        const a = damp(6 + 8 * runW, dt);
        this.hand.lerp(this._keyHand, a);
        this.paddleQ.slerp(this._keyQ, a);
        this.twist += (0 - this.twist) * damp(6, dt);
      }
      if (sw.kind === 'serve' && !sw.released) this.localToWorld(S.offBack, this._keyOff);
    } else {
      const key = rk === 'celebrate' ? CHEER : rk && !talk ? RELAX : this.idleKey();
      this.computeKey(key, this._keyHand, this._keyQ, this._keyOff);
      if (this.pose === 'tap' && !rk) this.tapKey(this._keyHand, this._keyQ);
      if (rk === 'pump') {
        const drop = this.crouch * 0.8, o = this._tmp2;
        o.fromArray(RELAX.off).lerp(this._tmp.fromArray(PUMP_UP), up).lerp(this._tmp.fromArray(PUMP_DOWN), pull);
        this.localToWorld([o.x, o.y, o.z], this._keyOff, o.y - drop);
      }
      if (rk === 'flip') {
        const o = this._tmp2, hold = smoothstep(0, 0.3, rt) * (1 - smoothstep(0.75, 1.1, rt));
        o.fromArray(RELAX.off).lerp(this._tmp.fromArray(FLIP_HOLD), hold).lerp(this._tmp.fromArray(FLIP_UP), bump(rt, 0.52, 0.06) * hold);
        this.localToWorld([o.x, o.y, o.z], this._keyOff, o.y - this.crouch * 0.8);
      }
      if (this.pose === 'bounce') this._keyOff.y -= 0.2 * dip;
      if (talk) this.talkArms(talk, rt, talkW);
      const walkSwing = this.gait === 'walk' && (!rk || talk) ? 0.6 : 0;
      const swingW = Math.max(walkSwing, this.serveStance ? 0 : runW);
      if (swingW > 0.05) {
        // arms swing against the legs; less when shuffling sideways
        const sp = Math.max(this.speed, 0.1), mx = this.vel.x / sp, mz = this.vel.z / sp;
        const side = Math.abs(vl) / sp;
        const a = (walkSwing ? this.armSwing : Math.cos(this.phase)) * swingW * (1 - 0.6 * side);
        this._keyOff.x += mx * a * 0.26;
        this._keyOff.z += mz * a * 0.26;
        this._keyOff.y += Math.max(0, a) * 0.1;
        this._keyHand.x -= mx * a * (walkSwing ? 0.16 : 0.08);
        this._keyHand.z -= mz * a * (walkSwing ? 0.16 : 0.08);
      }
      const a = damp(9, dt);
      this.hand.lerp(this._keyHand, a);
      this.paddleQ.slerp(this._keyQ, a);
      this.twist += (0 - this.twist) * damp(7, dt);
    }
    this.offHand.lerp(this._keyOff, damp(rk === 'pump' || rk === 'flip' ? 26 : this.pose === 'bounce' ? 16 : 10, dt));
    if (sw?.twoHanded && (phase === 'prep' || phase === 'fwd' || phase === 'follow')) {
      const paddleAxis = this._tmp3.set(0, 1, 0).applyQuaternion(this.paddleQ);
      this._twoHandTarget.copy(this.hand).addScaledVector(paddleAxis, -0.085);
      this.offHand.lerp(this._twoHandTarget, damp(24, dt));
    }

    // reach: lunge the torso toward the ball if the arm can't get there
    let lungeT = this._tmp.set(0, 0, 0);
    if (sw && !sw.cancelled && (phase === 'prep' || phase === 'fwd' || (phase === 'follow' && now < sw.contactT + 0.12))) {
      const need = this._tmp2.subVectors(this._contactHand, this._shR);
      const d = need.length();
      const excess = d - ARM * 0.95;
      if (excess > 0) {
        lungeT.copy(this.lunge).addScaledVector(need.normalize(), excess);
        lungeT.y = clamp(lungeT.y, -0.16, 0.03);
        const hl = Math.hypot(lungeT.x, lungeT.z);
        const lim = this.reachMul === undefined ? 0.36 : 0.36 * this.reachMul;
        if (hl > lim) { lungeT.x *= lim / hl; lungeT.z *= lim / hl; }
      } else lungeT.copy(this.lunge).multiplyScalar(0.9);
    }
    this.lunge.lerp(lungeT, damp(10, dt));
    // a tired stretch: the off-side heel goes forward, toes up (drawn only; the feet stay put)
    if (talk && talk.kind === 'stretchTired') {
      const f = this.feet.find((x) => x.s === this.hs) || this.feet[0];
      f.disp.addScaledVector(this.fwd, TALK.stretchTired.step * talkW);
      f.pitchOff = TALK.stretchTired.toes * talkW;
      this._talkFoot = f;
    } else if (this._talkFoot) {
      this._talkFoot.pitchOff = 0;
      this._talkFoot = null;
    }
    this.computeFrames();
    this.applyMeshes(lookAt, dt);
  }

  // Body language posture (see TALK): crouch, lean, sideways bend and where the head looks.
  talkPosture(R, rt) {
    const P = this._talkP || (this._talkP = { crouch: 0, lean: 0, roll: 0, pitch: 0, yaw: 0 });
    const hs = this.hs, limb = R.limb || 1;
    P.roll = 0; P.yaw = 0;
    if (R.kind === 'pant') {
      const T = TALK.pant;
      P.crouch = T.crouch;
      P.lean = T.lean + T.heave * Math.sin(rt * TAU * 0.7);
      P.pitch = T.pitch;
    } else if (R.kind === 'holdLeg') {
      const T = TALK.holdLeg[R.part] || TALK.holdLeg.hamstring;
      P.crouch = T.crouch;
      P.lean = T.lean;
      P.roll = -limb * hs * T.roll; // bend toward the sore leg
      P.pitch = R.part === 'back' ? 0.1 : 0.4;
      P.yaw = R.part === 'back' ? 0 : 0.3 * limb * hs;
    } else if (R.kind === 'holdArm') {
      const T = TALK.holdArm;
      P.crouch = T.crouch;
      P.lean = T.lean;
      P.roll = hs * T.roll; // the sore shoulder drops a little
      P.pitch = T.pitch;
      P.yaw = -T.yaw * hs; // looking at the paddle arm
    } else {
      const T = TALK.stretchTired;
      P.crouch = T.crouch;
      P.lean = T.lean + T.sway * Math.sin(rt * TAU * 0.22);
      P.pitch = T.pitch;
    }
    return P;
  }

  // Body language hands: blends the idle keys toward the hold, by weight w.
  talkArms(R, rt, w) {
    const hand = this._tmp2, off = this._tmp3, q = this._q, drop = this.crouch * 0.8;
    const limb = R.limb || 1;
    let paddleAxis = TALK_DOWN, paddleNormal = TALK_OUT;
    if (R.kind === 'pant') {
      const h = TALK.pant.hands;
      this.localToWorld([h[0], h[1], h[2]], off);
      this.localToWorld([-h[0], h[1], h[2]], hand);
    } else if (R.kind === 'holdLeg') {
      const T = TALK.holdLeg[R.part] || TALK.holdLeg.hamstring;
      const back = R.part === 'back';
      const y = (v) => (back ? v - drop : v);
      const near = [limb * T.near[0], T.near[1], T.near[2]], far = [limb * T.far[0], T.far[1], T.far[2]];
      // the hand on the sore side holds it; the other one reaches across
      const offAt = limb > 0 || back ? near : far, padAt = limb > 0 || back ? far : near;
      this.localToWorld(offAt, off, y(offAt[1]));
      this.localToWorld(padAt, hand, y(padAt[1]));
      if (back) paddleAxis = TALK_BACK;
    } else if (R.kind === 'holdArm') {
      const T = TALK.holdArm, part = R.part;
      const ph = rt * TAU * 1.1;
      if (part === 'shoulder') {
        // the paddle arm hangs and rolls the shoulder; the other hand rubs it
        this.localToWorld(RELAX.hand, hand, RELAX.hand[1] - drop);
        const ps = rt * TAU * 0.45;
        hand.addScaledVector(this.fwd, 0.06 * Math.cos(ps)).y += 0.05 * Math.sin(ps);
        off.copy(this._shR).addScaledVector(this.fwd, 0.05);
        off.y -= 0.045;
        paddleAxis = RELAX.axis; paddleNormal = RELAX.normal;
      } else {
        // forearm across the body; the other hand holds the elbow or the wrist
        const wrist = part === 'wrist' || part === 'finger';
        this.localToWorld(wrist ? [-0.02, 1.1, 0.33] : [0.06, 1.03, 0.27], hand, (wrist ? 1.1 : 1.03) - drop);
        if (wrist) off.copy(hand).addScaledVector(this.fwd, -0.07).addScaledVector(this.left, 0.035 * this.hs);
        else off.copy(this._shR).lerp(hand, 0.5).y -= 0.12;
        paddleAxis = wrist ? TALK_FLEX : TALK_ACROSS; paddleNormal = TALK_FACE;
      }
      off.addScaledVector(this.left, T.rub * Math.cos(ph) * this.hs).y += T.rub * Math.sin(ph);
    } else {
      const T = TALK.stretchTired;
      this.localToWorld(T.hands, off);
      this.localToWorld(T.cross, hand);
    }
    this._keyOff.lerp(off, w);
    this._keyHand.lerp(hand, w);
    if (paddleAxis === TALK_FLEX) {
      const s = Math.sin(rt * TAU * 0.9) * 0.45;
      quatFromAxisNormal(this.dirToWorld([s, 0.62, 0.78], this._tmp), this.dirToWorld(paddleNormal, this._tmp4 || (this._tmp4 = new V3())), q);
    } else quatFromAxisNormal(this.dirToWorld(paddleAxis, this._tmp), this.dirToWorld(paddleNormal, this._tmp4 || (this._tmp4 = new V3())), q);
    this._keyQ.slerp(q, w);
  }

  applyMeshes(lookAt, dt = 0) {
    const P = this.parts;
    const fwd = this.fwd;
    P.pelvis.position.copy(this._pelvis);
    P.pelvis.quaternion.copy(this._pelvisQ);
    P.torso.position.copy(this._waist);
    P.torso.position.y += this.breath * 0.4;
    P.torso.quaternion.copy(this._chestQ);

    // head tracks the ball
    const look = this._tmp.subVectors(lookAt || this.lookTarget, this._neck);
    const chestYaw = this.yaw + this.twist;
    let relYaw = wrapAngle(Math.atan2(look.x, look.z) - chestYaw);
    relYaw = clamp(relYaw, -1.2, 1.2) + this.headYawOff;
    const pitch = clamp(Math.atan2(-look.y, Math.hypot(look.x, look.z)) + this.headPitchOff, -0.7, 0.85);
    this._e.set(pitch, chestYaw + relYaw, this.roll * 0.3, 'YXZ');
    this._q.setFromEuler(this._e);
    this.headQ.slerp(this._q, 0.35);
    const headBase = this._tmp2.set(0, 0.1, 0).applyQuaternion(this.headQ).add(this._neck);
    placeSeg(P.neck, this._neck, headBase, fwd);
    P.head.position.set(0, 0.095, 0.012).applyQuaternion(this.headQ).add(headBase);
    P.head.quaternion.copy(this.headQ);
    if (P.ponytail) this.updateTail(dt);

    // paddle arm (right)
    const right = this._tmp3.copy(this.left).multiplyScalar(-this.hs);
    const high = this.hand.y > this._shR.y + 0.05;
    this._pole.copy(this._shR).addScaledVector(right, 0.55).addScaledVector(fwd, -0.25);
    this._pole.y += high ? 0.3 : -0.65;
    ik2(this._shR, this.hand, BODY.upper, BODY.fore, this._pole, this._elbow, this._wrist);
    placeSeg(P.upperR, this._shR, this._elbow, fwd);
    placeSeg(P.foreR, this._elbow, this._wrist, fwd);
    const A = this._tmp.set(0, 1, 0).applyQuaternion(this.paddleQ);
    P.paddle.position.copy(this._wrist).addScaledVector(A, BODY.grip);
    P.paddle.quaternion.copy(this.paddleQ);
    P.handR.position.copy(P.paddle.position);
    P.handR.quaternion.copy(this.paddleQ);

    // off arm
    this._pole.copy(this._shL).addScaledVector(this.left, 0.55 * this.hs).addScaledVector(fwd, -0.2);
    this._pole.y -= 0.65;
    ik2(this._shL, this.offHand, BODY.upper, BODY.fore, this._pole, this._elbow, this._wrist);
    placeSeg(P.upperL, this._shL, this._elbow, fwd);
    placeSeg(P.foreL, this._elbow, this._wrist, fwd);
    const tip = this._tmp2.subVectors(this._wrist, this._elbow).normalize().multiplyScalar(0.1).add(this._wrist);
    placeSeg(P.handL, this._wrist, tip, fwd);
    this.offHandTip = this._offTip.copy(tip);
    if (this.fistMesh.visible !== this.fist) {
      this.fistMesh.visible = this.fist;
      this.openMesh.visible = !this.fist;
    }

    // legs
    const legs = [[this.feet[0], this._hipL, P.thighL, P.shinL, P.footL], [this.feet[1], this._hipR, P.thighR, P.shinR, P.footR]];
    for (const [f, hip, thigh, shin, foot] of legs) {
      // roll about the heel (toes up) or the ball of the foot (heel up)
      const th = f.pitchOff ? f.pitch + f.pitchOff : f.pitch, a = Math.abs(th), arm = th > 0 ? 0.088 : 0.13;
      const dy = BODY.ankle * (Math.cos(a) - 1) + arm * Math.sin(a);
      const dz = Math.sign(th) * (arm * (Math.cos(a) - 1) - BODY.ankle * Math.sin(a));
      this._ankle.set(f.disp.x + Math.sin(f.yaw) * dz, BODY.ankle + f.dispLift + dy, f.disp.z + Math.cos(f.yaw) * dz);
      this._pole.copy(hip).addScaledVector(fwd, 0.7).addScaledVector(this.left, f.s * 0.12);
      this._pole.y -= 0.25;
      ik2(hip, this._ankle, BODY.thigh, BODY.shin, this._pole, this._knee, this._wrist);
      placeSeg(thigh, hip, this._knee, fwd);
      placeSeg(shin, this._knee, this._wrist, fwd);
      foot.position.copy(this._wrist);
      this._e.set(-th, f.yaw, 0, 'YXZ');
      foot.quaternion.setFromEuler(this._e);
    }

    P.blob.position.set(this.pos.x, 0.004, this.pos.z);
    P.blob.scale.setScalar(1.15);
    // look only: a taller or shorter player is the same rig scaled about the feet,
    // and build changes how thick the torso and limbs are
    const k = this.bodyScale, bk = this.buildScale;
    if (k !== 1 || bk !== 1) {
      for (const part of this.partList) {
        if (part === P.blob) continue;
        part.position.set(this.pos.x + (part.position.x - this.pos.x) * k, part.position.y * k, this.pos.z + (part.position.z - this.pos.z) * k);
        const thick = part === P.torso || part === P.pelvis || part === P.upperR || part === P.upperL || part === P.thighL || part === P.thighR || part === P.foreR || part === P.foreL || part === P.shinL || part === P.shinR;
        part.scale.set(k * (thick ? bk : 1), k, k * (thick ? bk : 1));
      }
    }
  }

  // Ponytail: a pendulum hung from the back of the head that swings with
  // every start, stop and swing, kept clear of the head and neck.
  updateTail(dt) {
    const P = this.parts, hq = this.headQ, L = 0.19;
    const anchor = this._tmp.set(0, 0.052, -0.103).applyQuaternion(hq).add(P.head.position);
    const face = this._tmp2.set(0, 0, 1).applyQuaternion(hq);
    let st = this.tail;
    if (!st || !(dt > 0) || dt > 0.1) {
      st = this.tail = { p: anchor.clone().addScaledVector(face, -0.05), v: new V3() };
      st.p.y -= L;
    } else {
      const prev = this._tmp3.copy(st.p);
      st.v.y -= 9.81 * dt;
      st.v.multiplyScalar(Math.exp(-4 * dt));
      if (st.v.length() > 3) st.v.setLength(3);
      st.p.addScaledVector(st.v, dt);
      for (let i = 0; i < 2; i++) {
        st.p.sub(anchor).setLength(L).add(anchor);
        const rel = _tailV.subVectors(st.p, P.head.position).dot(face);
        if (rel > -0.085) st.p.addScaledVector(face, -0.085 - rel);
      }
      st.v.subVectors(st.p, prev).divideScalar(dt);
    }
    placeSeg(P.ponytail, anchor, st.p, face.negate());
  }

  // Where the held ball sits in the off hand (for serving).
  ballInHand(out) {
    const t = this.offHandTip || this.offHand;
    return out.copy(t).addScaledVector(this.fwd, 0.02).add(this._tmp.set(0, 0.03, 0));
  }

  paddleFace(out) {
    return out.set(0, BODY.face, 0).applyQuaternion(this.paddleQ).add(this.parts.paddle.position);
  }
}
