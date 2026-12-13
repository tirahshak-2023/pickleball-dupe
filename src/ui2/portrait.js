// Live 3D portraits: the game's own Athlete class rendered on a transparent canvas.
// Everything the UI shows of a character (hub hero, Create, Locker, VS, results) comes from here,
// so the portraits are the real in-game athletes, not drawings.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Athlete } from '../athlete.js';
import { kitFromLook, rivalKit, SKIN_TONES, HAIR_COLORS, KIT_COLORS, PADDLE_COLORS } from '../looks.js';
import { RIVALS } from './rivals.js';

const VIEWS = {
  full: { w: 640, h: 900, fov: 30, pos: [-1.25, 1.3, -4.7], look: [0.05, 0.93, 0] },
  half: { w: 640, h: 760, fov: 28, pos: [-0.9, 1.35, -3.2], look: [0.02, 1.08, 0] },
  bust: { w: 560, h: 560, fov: 24, pos: [-0.55, 1.5, -2.25], look: [0.02, 1.4, 0] },
  face: { w: 480, h: 480, fov: 20, pos: [-0.3, 1.62, -1.6], look: [0.0, 1.55, 0] },
};
let renderer, scene, cam, ath, ready = false, sig = '';

function init() {
  if (ready) return;
  renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.debug.checkShaderErrors = typeof location !== 'undefined' && /[?&]debug/.test(location.search); // reading shader logs stalls every first draw; only when debugging
  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.8;
  scene.add(new THREE.HemisphereLight(0xe4eeff, 0x594a3c, 0.75));
  const key = new THREE.DirectionalLight(0xfff0dc, 2.7); key.position.set(-3, 5, -4); scene.add(key);
  const rim = new THREE.DirectionalLight(0xa9ccff, 1.8); rim.position.set(3.2, 3, 4); scene.add(rim);
  cam = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  ath = new Athlete({ side: 'near', kit: kitFromLook({ skin: 2, hair: 'short', hairColor: '#2b1d14', top: '#1e66f5', shorts: '#1c2433', paddle: '#ff5a36' }), isHuman: true });
  scene.add(ath.group);
  ready = true;
}

function kitOf(spec) {
  if (spec.rival) return rivalKit(RIVALS[spec.rival] || Object.values(RIVALS)[0], spec.number || '3');
  const l = spec.look || {};
  return kitFromLook(
    { skin: 2, hair: 'short', hairColor: '#2b1d14', top: '#1e66f5', shorts: '#1c2433', shoes: '#f4f4f0', paddle: '#ff5a36', ...l },
    { name: spec.name || 'AVA', number: spec.number || '7', brand: spec.brand || 'VOLT' },
  );
}

function setPose(pose, turn, t) {
  const a = ath;
  a.placeAt(0, 0, Math.PI + turn);
  a.readyStance = false; a.pose = null; a.reaction = null; a.serveStance = false;
  let now = 0.5 + t;
  if (pose === 'ready') a.readyStance = true;
  else if (pose === 'relax') a.pose = 'relax';
  else if (pose === 'bounce') a.pose = 'bounce';
  else if (pose === 'cheer') { a.react('celebrate', 0); now = 1.0 + t * 0.6; }
  else if (pose === 'pump') { a.react('pump', 0); now = 0.55; }
  else if (pose === 'sad') { a.react('shake', 0); now = 0.7; }
  for (let i = 0; i < 10; i++) a.updatePose(1 / 60, now + i / 60, { x: Math.sin(turn) * 3, y: 1.3, z: -5 });
}

function frame(spec, o) {
  init();
  const v = VIEWS[o.view || 'full'];
  const k = kitOf(spec);
  const s = JSON.stringify(k);
  if (s !== sig) { ath.setKit(k); sig = s; }
  if (ath.parts.blob) ath.parts.blob.visible = !!o.shadow;
  setPose(o.pose || 'ready', o.turn || 0, o.t || 0);
  const w = o.w || v.w, h = o.h || v.h;
  renderer.setSize(w, h, false);
  cam.aspect = w / h; cam.fov = v.fov; cam.updateProjectionMatrix();
  cam.position.set(...v.pos); cam.lookAt(...v.look);
  renderer.render(scene, cam);
  return renderer.domElement;
}

const cache = new Map();
// Cached PNG data URL of one portrait. spec: { look } for the player (see kitFromLook) or { rival: 'max-keller' }.
function url(spec, o = {}) {
  const key = JSON.stringify([spec, o.view, o.pose, o.turn, o.w, o.h, o.t, o.shadow]);
  let u = cache.get(key);
  if (!u) { u = frame(spec, o).toDataURL('image/png'); cache.set(key, u); }
  return u;
}

// Live canvas: breathing idle, optional auto-turn, drag to rotate. Returns { set(spec, o), destroy() }.
function mount(canvas, spec, o = {}) {
  let turn = o.turn || 0, pose = o.pose || 'ready', alive = true, drag = null, t0 = performance.now(), last = t0, vel = 0;
  const ctx = canvas.getContext('2d');
  const view = o.view || 'full';
  const render = () => {
    if (!alive) return;
    const now = performance.now();
    const t = (now - t0) / 1000;
    if (!drag) { turn += (vel * (now - last)) / 1000; vel *= 0.94; if (o.spin) turn += o.spin * (now - last) / 1000; }
    last = now;
    const v = VIEWS[view];
    canvas.width = o.w || v.w; canvas.height = o.h || v.h;
    const src = frame(spec, { view, pose, turn, t, w: canvas.width, h: canvas.height, shadow: o.shadow });
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(src, 0, 0);
    requestAnimationFrame(render);
  };
  const down = (e) => { drag = { x: e.clientX, turn }; canvas.setPointerCapture?.(e.pointerId); canvas.style.cursor = 'grabbing'; };
  const move = (e) => { if (!drag) return; const nt = drag.turn + (e.clientX - drag.x) * 0.012; vel = (nt - turn) * 30; turn = nt; };
  const up = () => { drag = null; canvas.style.cursor = 'grab'; };
  if (o.drag !== false) {
    canvas.style.cursor = 'grab'; canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  }
  requestAnimationFrame(render);
  return {
    set(s, op = {}) { spec = s; if (op.pose) pose = op.pose; if (op.turn !== undefined) turn = op.turn; },
    destroy() { alive = false; },
    get turn() { return turn; },
  };
}


// ---- Training: your own athlete doing the session (owner, 2026-12-12: "I WANT YOU TO SHOW the player doing it").
// Each activity is a set of poses on the real rig: posture (crouch, lean, side bend, twist), where each foot is and
// how high, and where each hand goes, in the chest's frame. The mini-game drives it: beat() moves to the next pose
// (a breath, a rep, a step), dir() steps the feet, level(v) follows the game's marker (a breath in, a squat down).
const ACTS = {};
const P_ = (o) => ({ crouch: 0.03, lean: 0.05, roll: 0, twist: 0, feet: [[0.15, 0, 0, 0], [0.15, 0, 0, 0]], hands: null, paddle: false, ...o });
// hands: [paddle hand, free hand] as [out, up, forward] from that shoulder, in the chest's frame (metres)
// feet: [free side, paddle side] as [out, forward, lift, toes-up]
const ARMS_UP = [[0.06, 0.58, 0.04], [0.06, 0.58, 0.04]];
const ARMS_OUT = [[0.58, 0.02, 0.02], [0.58, 0.02, 0.02]];
const PRAYER = [[-0.13, -0.12, 0.26], [-0.13, -0.12, 0.26]];
const HANDS_DOWN = [[0.12, -0.5, 0.12], [0.12, -0.5, 0.12]];
ACTS.yoga = [
  P_({ name: 'Mountain, arms up', hands: ARMS_UP }),
  P_({ name: 'Forward fold', lean: 1.32, crouch: 0.06, hands: [[0.05, -0.62, 0.1], [0.05, -0.62, 0.1]] }),
  P_({ name: 'Warrior two', crouch: 0.2, twist: -0.25, feet: [[0.5, 0.05, 0, 0], [0.46, -0.08, 0, 0]], hands: ARMS_OUT }),
  P_({ name: 'Chair', crouch: 0.3, lean: 0.42, hands: [[0.05, 0.5, 0.25], [0.05, 0.5, 0.25]] }),
  P_({ name: 'Side bend', roll: 0.42, hands: ARMS_UP }),
  P_({ name: 'Knee-up balance', feet: [[0.1, 0, 0, 0], [0.12, 0.28, 0.42, 0]], hands: PRAYER }),
];
ACTS.stretch = [
  P_({ name: 'Hamstring, left', lean: 0.85, crouch: 0.1, feet: [[0.14, 0.42, 0, 0.5], [0.14, -0.12, 0, 0]], hands: [[0.04, -0.42, 0.2], [0.0, -0.42, 0.2]] }),
  P_({ name: 'Quad, left', feet: [[0.12, -0.2, 0.62, -0.4], [0.13, 0.02, 0, 0]], hands: [[0.3, -0.05, 0.1], [0.06, -0.62, -0.22]] }),
  P_({ name: 'Hamstring, right', lean: 0.85, crouch: 0.1, feet: [[0.14, -0.12, 0, 0], [0.14, 0.42, 0, 0.5]], hands: [[0.0, -0.42, 0.2], [0.04, -0.42, 0.2]] }),
  P_({ name: 'Reach up', hands: ARMS_UP }),
];
ACTS.lift = [
  P_({ name: 'Bar on the back', crouch: 0.02, lean: 0.08, feet: [[0.24, 0, 0, 0], [0.24, 0, 0, 0]], hands: [[0.3, 0.12, -0.08], [0.3, 0.12, -0.08]], bar: true }),
  P_({ name: 'Squat', crouch: 0.42, lean: 0.5, feet: [[0.26, 0, 0, 0], [0.26, 0, 0, 0]], hands: [[0.3, 0.12, -0.08], [0.3, 0.12, -0.08]], bar: true }),
];
ACTS.run = [
  P_({ name: 'Knee up', crouch: 0.05, lean: 0.2, feet: [[0.12, 0.12, 0.38, 0.3], [0.12, -0.05, 0, 0]], hands: [[0.12, -0.18, -0.2], [0.12, -0.05, 0.26]] }),
  P_({ name: 'Knee up', crouch: 0.05, lean: 0.2, feet: [[0.12, -0.05, 0, 0], [0.12, 0.12, 0.38, 0.3]], hands: [[0.12, -0.05, 0.26], [0.12, -0.18, -0.2]] }),
];
ACTS.dance = [
  P_({ name: 'Step left, arms up', crouch: 0.1, roll: 0.18, feet: [[0.38, 0.04, 0, 0], [0.04, 0, 0.12, 0]], hands: [[0.2, 0.5, 0.1], [0.3, 0.45, 0.05]] }),
  P_({ name: 'Together, clap', crouch: 0.16, feet: [[0.14, 0, 0, 0], [0.14, 0, 0, 0]], hands: [[-0.14, -0.05, 0.36], [-0.14, -0.05, 0.36]] }),
  P_({ name: 'Step right, arms up', crouch: 0.1, roll: -0.18, feet: [[0.04, 0, 0.12, 0], [0.38, 0.04, 0, 0]], hands: [[0.3, 0.45, 0.05], [0.2, 0.5, 0.1]] }),
  P_({ name: 'Together, clap', crouch: 0.16, feet: [[0.14, 0, 0, 0], [0.14, 0, 0, 0]], hands: [[-0.14, -0.05, 0.36], [-0.14, -0.05, 0.36]] }),
];
const READY_H = [[0.16, -0.22, 0.34], [0.12, -0.3, 0.28]];
ACTS.ladder = [P_({ name: 'Ready', crouch: 0.14, lean: 0.3, feet: [[0.2, 0, 0, 0], [0.2, 0, 0, 0]], hands: READY_H })];
ACTS.swing = [
  P_({ name: 'Ready', crouch: 0.1, lean: 0.25, feet: [[0.22, 0, 0, 0], [0.22, 0, 0, 0]], hands: READY_H, paddle: true }),
  P_({ name: 'Back', crouch: 0.13, lean: 0.25, twist: 0.7, feet: [[0.24, 0.1, 0, 0], [0.24, -0.1, 0, 0]], hands: [[0.42, -0.2, -0.3], [-0.05, -0.15, 0.4]], paddle: true }),
  P_({ name: 'Through', crouch: 0.08, lean: 0.2, twist: -0.6, feet: [[0.24, 0.12, 0, 0], [0.24, -0.08, 0, 0]], hands: [[-0.15, 0.25, 0.45], [0.3, -0.25, 0.05]], paddle: true }),
];
ACTS.calm = [
  P_({ name: 'Breathe', crouch: 0.02, lean: 0.02, hands: [[-0.1, -0.32, 0.22], [-0.1, -0.32, 0.22]] }),
  P_({ name: 'Breathe', crouch: 0.02, lean: -0.02, hands: [[-0.08, -0.26, 0.24], [-0.08, -0.26, 0.24]] }),
];
ACTS.film = [P_({ name: 'Watching', lean: 0.12, hands: [[-0.18, -0.14, 0.2], [-0.02, 0.12, 0.2]] })];
ACTS.feed = [
  P_({ name: 'Ball ready', crouch: 0.06, lean: 0.2, feet: [[0.2, 0.15, 0, 0], [0.2, -0.05, 0, 0]], hands: [[0.2, -0.3, 0.1], [0.12, -0.2, 0.34]], paddle: true }),
  P_({ name: 'Feed', crouch: 0.1, lean: 0.25, feet: [[0.2, 0.15, 0, 0], [0.2, -0.05, 0, 0]], hands: [[0.0, -0.2, 0.5], [0.3, -0.35, 0.0]], paddle: true }),
];
const ACT_OF = { breath: 'yoga', roller: 'stretch', lift: 'lift', intervals: 'run', rhythm: 'dance', ladder: 'ladder', targets: 'swing', focus: 'calm', film: 'film', feed: 'feed' };
const lerpN = (a, b, k) => a + (b - a) * k;
const lerpA = (a, b, k) => a.map((v, i) => (Array.isArray(v) ? lerpA(v, b[i], k) : lerpN(v, b[i], k)));
let bar = null;
function barMesh() {
  if (bar) return bar;
  bar = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0xb8bec8, metalness: 0.9, roughness: 0.3 });
  const plate = new THREE.MeshStandardMaterial({ color: 0x1b1f27, metalness: 0.2, roughness: 0.6 });
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.9, 12), steel); rod.rotation.z = Math.PI / 2; bar.add(rod);
  for (const x of [-0.78, 0.78]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 28), plate); p.rotation.z = Math.PI / 2; p.position.x = x; bar.add(p); }
  scene.add(bar);
  return bar;
}
// floor props: a footwork ladder, a mat for yoga, stretching and breathing
const props = {};
function prop(kind) {
  if (props[kind]) return props[kind];
  const g = new THREE.Group();
  if (kind === 'ladder') {
    const m = new THREE.MeshStandardMaterial({ color: 0xd9f23a, roughness: 0.6 });
    for (const x of [-0.26, 0.26]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 3.2), m); r.position.set(x, 0.006, 0); g.add(r); }
    for (let z = -1.6; z <= 1.6; z += 0.45) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.012, 0.03), m); r.position.set(0, 0.006, z); g.add(r); }
  } else {
    const mat = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.008, 1.85), new THREE.MeshStandardMaterial({ color: 0x1d7a6a, roughness: 0.9 }));
    mat.position.y = 0.004; g.add(mat);
  }
  g.visible = false;
  scene.add(g);
  return (props[kind] = g);
}
const PROP_OF = { yoga: 'mat', stretch: 'mat', calm: 'mat', ladder: 'ladder' };
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _u = new THREE.Vector3(0, 1, 0);
// put the athlete in pose p (a blend already done), standing at the origin turned by turn
function strike(p, turn, t) {
  const a = ath;
  a.placeAt(0, 0, Math.PI + turn);
  a.readyStance = false; a.pose = null; a.reaction = null; a.serveStance = false;
  for (let i = 0; i < 2; i++) a.updatePose(1 / 60, 0.5 + i / 60, { x: 0, y: 1.4, z: -5 });
  a.crouch = p.crouch; a.lean = p.lean; a.roll = p.roll; a.twist = p.twist; a.hipTwist = p.twist * 0.35;
  a.bob = 0; a.sway = 0; a.lunge.set(0, 0, 0); a.shift.set(0, 0, 0);
  a.breath = Math.sin(t * 1.6) * 0.006;
  a.feet.forEach((f, i) => {
    const [out, fwd, lift, toes] = p.feet[i];
    f.disp.set(a.pos.x, 0, a.pos.z).addScaledVector(a.left, f.s * out).addScaledVector(a.fwd, fwd);
    f.dispLift = lift; f.pitch = toes; f.pitchOff = 0; f.yaw = a.yaw + f.s * 0.12;
  });
  a.computeFrames();
  const chest = a._chestQ;
  const put = (sh, o, side, out) => { _v.set(side * o[0], o[1], o[2]).applyQuaternion(chest); return out.copy(sh).add(_v); };
  if (p.hands) {
    put(a._shR, p.hands[0], -a.hs, a.hand);
    put(a._shL, p.hands[1], a.hs, a.offHand);
  }
  // the paddle hand holds the paddle along the forearm's line, or just a fist when there is no paddle
  _v.subVectors(a.hand, a._shR).normalize();
  _q.setFromUnitVectors(_u, _v);
  a.paddleQ.copy(_q);
  a.parts.paddle.visible = !!p.paddle;
  a.fist = !!p.bar;
  a.applyMeshes(new THREE.Vector3(0, 1.45 - p.lean * 0.6, -6), 1 / 60);
  a.applyMeshes(new THREE.Vector3(0, 1.45 - p.lean * 0.6, -6), 1 / 60);
  const b = p.bar ? barMesh() : bar;
  if (b) {
    b.visible = !!p.bar;
    if (p.bar) { b.position.copy(a.hand).add(a.offHand).multiplyScalar(0.5); b.position.y += 0.02; b.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), _v.subVectors(a.offHand, a.hand).normalize()); }
  }
}

// Live training stage: returns { beat(ok), dir(d), level(v), name, destroy() }.
function activity(canvas, spec, game, o = {}) {
  init();
  const id = ACT_OF[game] || 'calm', poses = ACTS[id];
  const ctx = canvas.getContext('2d');
  let alive = true, i = 0, from = poses[0], to = poses[0], k0 = 0, lvl = null, step = null, flash = 0;
  const t0 = performance.now();
  const go = (n) => { from = cur(); i = ((n % poses.length) + poses.length) % poses.length; to = poses[i]; k0 = performance.now(); };
  let blendNow = poses[0];
  const cur = () => blendNow;
  const render = () => {
    if (!alive) return;
    const now = performance.now(), t = (now - t0) / 1000;
    const k = Math.min(1, (now - k0) / 420), e = k * k * (3 - 2 * k);
    let p = { ...to, crouch: lerpN(from.crouch, to.crouch, e), lean: lerpN(from.lean, to.lean, e), roll: lerpN(from.roll, to.roll, e), twist: lerpN(from.twist, to.twist, e),
      feet: lerpA(from.feet, to.feet, e), hands: lerpA(from.hands || to.hands, to.hands || from.hands, e) };
    // the game's marker: a breath in rises, a squat goes down with it
    if (lvl != null && id === 'lift') p = { ...p, crouch: lerpN(0.02, 0.42, lvl), lean: lerpN(0.08, 0.5, lvl) };
    if (lvl != null && id === 'yoga') p = { ...p, crouch: p.crouch + 0.02 * (1 - lvl) };
    if (id === 'run') { const s = Math.sin(t * 9), a2 = ACTS.run; p = { ...p, feet: lerpA(a2[0].feet, a2[1].feet, (s + 1) / 2), hands: lerpA(a2[0].hands, a2[1].hands, (s + 1) / 2) }; }
    if (id === 'ladder' && step) {
      const u = Math.min(1, (now - step.t) / 260), h = Math.sin(u * Math.PI);
      const off = { up: [0, 0.18], down: [0, -0.18], left: [0.16, 0], right: [-0.16, 0] }[step.d] || [0, 0];
      const lead = step.d === 'right' ? 1 : 0;
      p = { ...p, feet: p.feet.map((f, fi) => [f[0] + (fi === 0 ? off[0] : -off[0]) * u, f[1] + off[1] * u, fi === lead ? 0.12 * h : 0.05 * h, 0]) };
      const sw = Math.sin(t * 14) * 0.12;
      p.hands = [[0.16, -0.22 + sw, 0.3], [0.12, -0.3 - sw, 0.26]];
    }
    if (id === 'calm') p = { ...p, crouch: p.crouch + Math.sin(t * 1.2) * 0.008 };
    blendNow = p;
    const v = VIEWS[o.view || 'full'];
    canvas.width = o.w || v.w; canvas.height = o.h || v.h;
    init();
    const kk = kitOf(spec), sgn = JSON.stringify(kk);
    if (sgn !== sig) { ath.setKit(kk); sig = sgn; }
    if (ath.parts.blob) ath.parts.blob.visible = true;
    strike(p, (o.turn || 0) + (id === 'yoga' && i === 2 ? 0.5 : 0), t);
    const pr = PROP_OF[id] ? prop(PROP_OF[id]) : null;
    if (pr) { pr.visible = true; pr.rotation.y = ath.yaw; }
    renderer.setSize(canvas.width, canvas.height, false);
    cam.aspect = canvas.width / canvas.height; cam.fov = v.fov; cam.updateProjectionMatrix();
    cam.position.set(...v.pos); cam.lookAt(...v.look);
    renderer.render(scene, cam);
    if (bar) bar.visible = false;
    if (pr) pr.visible = false;
    ath.parts.paddle.visible = true; ath.fist = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(renderer.domElement, 0, 0);
    if (flash > 0) flash -= 1;
    requestAnimationFrame(render);
  };
  requestAnimationFrame(render);
  return {
    get name() { return to.name; },
    beat() { if (id === 'swing' || id === 'feed') { go(1); setTimeout(() => go(id === 'swing' ? 2 : 0), 200); if (id === 'swing') setTimeout(() => go(0), 520); } else if (id !== 'run' && id !== 'ladder') go(i + 1); },
    dir(d) { step = { d, t: performance.now() }; },
    level(v) { lvl = v; },
    destroy() { alive = false; },
  };
}

window.PB3D = Object.assign(window.PB3D || {}, { init, url, mount, activity, ACT_OF, VIEWS, kitFromLook, rivalKit, SKIN_TONES, HAIR_COLORS, KIT_COLORS, PADDLE_COLORS, RIVALS });
