import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { COURT, BALL, netHeight, clamp, lerp, rand, sideSign } from './constants.js';
import { canvasTex, speckle, blobTexture } from './textures.js';
import { Post } from './post.js';
import { buildTrees, buildHedges } from './foliage.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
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

function windscreenTexture(screen = { bg: '#123526', label: 'OAK HOLLOW PICKLEBALL CLUB', dot: '#d6ee3a' }) {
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

export class World {
  constructor(container, { quality = 'high' } = {}) {
    this.qualityName = QUALITY[quality] ? quality : 'high';
    this.quality = QUALITY[this.qualityName];
    const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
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
    const steps = [
      () => this.buildSky(),
      () => this.buildGround(),
      ...this.courtXs().map((cx) => () => { this.buildCourt(cx); this.buildNet(cx); }),
      () => this.buildSurroundings(),
      () => this.buildProps(),
      () => this.buildTrees(),
    ];
    for (let i = 0; i < steps.length; i++) {
      steps[i]();
      onProgress((i + 1) / (steps.length + 1));
      await nextFrame();
    }
    this.scene.add(this.venue);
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
    if (L.stands) buildStands(this.venue, { x: FENCE_X, zFar: FENCE_FAR, zNear: FENCE_NEAR }, this.standLabel || 'CENTER COURT STADIUM');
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
    const mat = (color) => new THREE.MeshStandardMaterial({ color, map: grain, roughness: 0.84, metalness: 0 });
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
    bench(-6.75, -1.6, Math.PI / 2);
    bench(6.75, 1.6, -Math.PI / 2);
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
    const near = Math.abs(v.dt) < 0.035;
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
    this.ball.visible = !!(game && game.match);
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

  updateCamera(dt, game) {
    const cam = this.camera;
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
          clamp(head.x + a.fwd.x * 4.4 + side * 1.3, -6.9, 6.9), 1.5, clamp(head.z + a.fwd.z * 4.4, -11.2, 15));
      }
      cam.position.copy(shot.pos);
      look.set(head.x, head.y - 0.3, head.z);
      follow(6);
      const d = cam.position.distanceTo(this.camLook);
      this.dofFocus = d;
      this.dofAperture = 0.022;
      return THREE.MathUtils.radToDeg(2 * Math.atan(0.68 / d));
    }
    if (shot.kind === 'net') {
      // side-on at the net for the paddle tap, zooming in as they arrive
      const n = game.near.pos, f = game.far.pos;
      cam.position.set(5.4, 1.45, 0.5);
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
