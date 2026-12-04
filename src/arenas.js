// The look of each arena: palette, lighting rig and extra scenery. World
// builds the shared parts (courts, nets, fences) from these and calls the
// builders below for what makes each place different.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTex, speckle } from './textures.js';

// Lighting rigs. sky.elev/az place the sun in the sky shader; light.elev/az
// aim the shadow-casting light (the floodlights at night, not the sun).
export const LIGHTS = {
  day: {
    sky: { elev: 47, az: -128, turbidity: 3.2, rayleigh: 1.25, mie: 0.004, g: 0.86, clouds: 0.32 },
    light: { elev: 47, az: -128, color: '#fff0d8', intensity: 3.5 },
    hemi: ['#cfe3ff', '#4d5a3c', 0.32], env: 0.42, exposure: 0.88, fog: ['#c9dcef', 70, 260], lamps: 0.15,
  },
  noon: {
    sky: { elev: 58, az: -150, turbidity: 1.6, rayleigh: 1.6, mie: 0.003, g: 0.82, clouds: 0.2 },
    light: { elev: 58, az: -150, color: '#fff6e6', intensity: 3.2 },
    hemi: ['#bfe0ff', '#a8915f', 0.3], env: 0.38, exposure: 0.66, fog: ['#a9d3f0', 120, 420], lamps: 0.1,
  },
  sunset: {
    sky: { elev: 5, az: -96, turbidity: 6.5, rayleigh: 2.6, mie: 0.006, g: 0.9, clouds: 0.45 },
    light: { elev: 9, az: -96, color: '#ffb27a', intensity: 2.7 },
    hemi: ['#ffcf9e', '#3c3550', 0.42], env: 0.55, exposure: 1.0, fog: ['#e7b591', 60, 240], lamps: 1.6,
  },
  evening: {
    sky: { elev: 1.5, az: 150, turbidity: 8, rayleigh: 3, mie: 0.005, g: 0.88, clouds: 0.3 },
    light: { elev: 64, az: -70, color: '#fff4e6', intensity: 3.0 },
    hemi: ['#9fb3d9', '#3a3030', 0.38], env: 0.32, exposure: 0.95, fog: ['#7d84a8', 80, 300], lamps: 5,
  },
  night: {
    sky: { elev: -7, az: -60, turbidity: 2, rayleigh: 0.6, mie: 0.002, g: 0.8, clouds: 0.25 },
    light: { elev: 70, az: -60, color: '#eef3ff', intensity: 2.8 },
    hemi: ['#3a4a6a', '#141414', 0.42], env: 0.14, exposure: 1.05, fog: ['#0a101c', 45, 220], lamps: 7,
  },
  indoor: {
    sky: null,
    light: { elev: 82, az: -100, color: '#ffffff', intensity: 2.3 },
    hemi: ['#fffaf0', '#6b5e50', 0.7], env: 0.55, exposure: 0.95, fog: null, lamps: 0, background: '#1d2126',
  },
};

// court: [court, kitchen, surround]; wear: rgb of the court for chipped-paint marks
export const LOOKS = {
  park: {
    light: 'day', court: ['#285996', '#3570b0', '#2f6a48'], wear: '45,95,158', ground: 'grass', courts: 3,
    fences: true, poles: true, screen: { bg: '#123526', label: 'OAK HOLLOW PICKLEBALL CLUB', dot: '#d6ee3a' },
    trees: 1, hedges: true, props: true,
  },
  club: {
    light: 'indoor', court: ['#2d6e4e', '#3a8462', '#7a3e33'], wear: '50,115,82', ground: 'floor', courts: 3,
    fences: false, poles: false, room: true, trees: 0, hedges: false, props: true,
  },
  harbor: {
    light: 'sunset', court: ['#2f6b4f', '#3b7d5c', '#8a4b3b'], wear: '50,110,80', ground: 'concrete', courts: 3,
    fences: true, poles: true, screen: { bg: '#1f2c4a', label: 'HARBOR CITY OPEN', dot: '#ff9a3c' },
    trees: 0.35, hedges: false, props: true, water: -26, skyline: { dist: 150, lit: 0.55, count: 70 },
  },
  beach: {
    light: 'noon', court: ['#17797d', '#1f9196', '#b98f5c'], wear: '35,140,140', ground: 'sand', courts: 2,
    fences: true, poles: false, screen: { bg: '#0e5a66', label: 'PALM COVE CLASSIC', dot: '#ffd23f' },
    trees: 0, hedges: false, props: true, water: -34, palms: 26,
  },
  night: {
    light: 'night', court: ['#3a3f8f', '#4a50a8', '#22262e'], wear: '60,66,145', ground: 'roof', courts: 3,
    fences: true, poles: true, screen: { bg: '#14151c', label: 'METRO NIGHT SERIES', dot: '#d9f23a' },
    trees: 0, hedges: false, props: true, skyline: { dist: 85, lit: 1.6, count: 110 },
  },
  stadium: {
    light: 'evening', court: ['#1d4f91', '#2a64ad', '#1f2a44'], wear: '30,80,145', ground: 'grass', courts: 1,
    fences: false, poles: false, stands: true, trees: 0.5, hedges: false, props: true,
  },
};

// ---------------------------------------------------------------- textures

export function groundTexture(kind) {
  if (kind === 'sand') {
    return canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#c2a575'; g.fillRect(0, 0, w, h);
      speckle(g, w, h, 60000, ['#b39461', '#d6bf92', '#a88a58', '#e2d0aa'], 0.55, 1.5);
    }, { repeat: [120, 120], key: 'sand' });
  }
  if (kind === 'concrete' || kind === 'roof' || kind === 'floor') {
    const base = kind === 'roof' ? '#3a3d42' : kind === 'floor' ? '#6d5a48' : '#9b958b';
    return canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      speckle(g, w, h, 50000, ['rgba(255,255,255,0.18)', 'rgba(0,0,0,0.18)'], 0.5, 1.5);
      if (kind === 'floor') {
        // sports-hall boards
        for (let y = 0; y < h; y += 16) { g.fillStyle = `rgba(0,0,0,${0.05 + (y % 48 === 0 ? 0.05 : 0)})`; g.fillRect(0, y, w, 1); }
      } else {
        g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2;
        g.strokeRect(0, 0, w, h);
      }
    }, { repeat: kind === 'floor' ? [24, 24] : [60, 60], key: 'ground-' + kind });
  }
  return null;
}

function windowsTexture() {
  return canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (let y = 6; y < h; y += 14) {
      for (let x = 6; x < w; x += 12) {
        const r = Math.random();
        if (r < 0.42) continue;
        const warm = Math.random() < 0.8;
        g.fillStyle = warm ? `rgba(255,${200 + Math.random() * 40},${130 + Math.random() * 60},${0.5 + Math.random() * 0.5})` : 'rgba(170,210,255,0.8)';
        g.fillRect(x, y, 7, 8);
      }
    }
  }, { key: 'windows' });
}

function seatsTexture(colors) {
  return canvasTex(256, 32, (g, w, h) => {
    g.fillStyle = '#20252c'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) {
      g.fillStyle = colors[Math.floor(x / 16) % colors.length];
      g.fillRect(x + 2, 6, 12, 18);
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x + 2, 20, 12, 4);
    }
  }, { key: 'seats-' + colors.join('') });
}

export function bannerTexture(text, bg = '#0f1724', fg = '#ffffff', accent = '#d9f23a', key = 'banner') {
  return canvasTex(1024, 96, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = accent; g.fillRect(0, 0, w, 5); g.fillRect(0, h - 5, w, 5);
    g.font = 'italic 900 46px Helvetica, Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if ('letterSpacing' in g) g.letterSpacing = '6px';
    g.fillStyle = fg;
    g.fillText(text, w / 2, h / 2 + 2);
  }, { key: key + text });
}

// ---------------------------------------------------------------- scenery

export function buildWater(venue, z0) {
  const water = new THREE.Mesh(new THREE.PlaneGeometry(1200, 600), new THREE.MeshStandardMaterial({
    color: '#2c5f7f', roughness: 0.12, metalness: 0.3, envMapIntensity: 1.4,
  }));
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, -0.05, z0 - 300);
  water.receiveShadow = false;
  venue.add(water);
  // sea wall
  const wall = new THREE.Mesh(new THREE.BoxGeometry(1200, 0.6, 1.2), new THREE.MeshStandardMaterial({ color: '#8d8a83', roughness: 0.9 }));
  wall.position.set(0, -0.2, z0);
  venue.add(wall);
}

export function buildSkyline(venue, { dist, lit, count }) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  const win = windowsTexture();
  const mat = new THREE.MeshStandardMaterial({
    color: '#1b1f27', roughness: 0.6, metalness: 0.2, emissive: lit > 0 ? '#ffffff' : '#000000', emissiveMap: win, emissiveIntensity: lit,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    // an arc of towers behind the far end and the sides
    const a = -Math.PI / 2 + (i / count - 0.5) * Math.PI * 1.5 + (Math.random() - 0.5) * 0.04;
    const r = dist + Math.random() * dist * 0.6;
    p.set(Math.cos(a) * r, 0, Math.sin(a) * r * 0.8 - 10);
    const hgt = 18 + Math.pow(Math.random(), 1.8) * 90;
    s.set(10 + Math.random() * 16, hgt, 10 + Math.random() * 16);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 0.6);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  }
  mesh.userData.noAO = true;
  venue.add(mesh);
}

// A sports hall around the courts: walls, roof, light panels, a banner.
export function buildRoom(venue, ext) {
  const { x, zFar, zNear, h } = ext;
  const wallTex = canvasTex(512, 256, (g, w, hh) => {
    g.fillStyle = '#c9c4ba'; g.fillRect(0, 0, w, hh);
    speckle(g, w, hh, 8000, ['#bdb7ac', '#d6d1c7'], 0.5, 1.5);
    g.fillStyle = '#1f3b5a'; g.fillRect(0, hh * 0.72, w, hh * 0.28); // padded lower band
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(0, hh * 0.72, w, 3);
  }, { repeat: [8, 1], key: 'hall-wall' });
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9 });
  const wall = (w, px, pz, ry) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat);
    m.position.set(px, h / 2, pz);
    m.rotation.y = ry;
    m.receiveShadow = true;
    venue.add(m);
  };
  const depth = zNear - zFar;
  wall(x * 2, 0, zFar, 0);
  wall(x * 2, 0, zNear, Math.PI);
  wall(depth, -x, (zFar + zNear) / 2, Math.PI / 2);
  wall(depth, x, (zFar + zNear) / 2, -Math.PI / 2);
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(x * 2, depth), new THREE.MeshStandardMaterial({ color: '#2b3036', roughness: 0.8 }));
  roof.rotation.x = Math.PI / 2;
  roof.position.set(0, h, (zFar + zNear) / 2);
  venue.add(roof);
  // roof trusses and rows of light panels
  const trussMat = new THREE.MeshStandardMaterial({ color: '#4a5058', roughness: 0.5, metalness: 0.6 });
  const panelMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fffaf0', emissiveIntensity: 3.2 });
  const panels = [], trusses = [];
  for (let z = zFar + 4; z < zNear - 2; z += 6) {
    const t = new THREE.BoxGeometry(x * 2, 0.35, 0.25);
    t.translate(0, h - 0.6, z);
    trusses.push(t);
    for (let px = -x + 4; px < x - 2; px += 5.5) {
      const p = new THREE.PlaneGeometry(1.6, 0.5);
      p.rotateX(Math.PI / 2);
      p.translate(px, h - 0.8, z + 1.4);
      panels.push(p);
    }
  }
  venue.add(new THREE.Mesh(mergeGeometries(trusses), trussMat));
  venue.add(new THREE.Mesh(mergeGeometries(panels), panelMat));
  // dark netting between neighbouring courts
  const netMat = new THREE.MeshStandardMaterial({ color: '#15191e', transparent: true, opacity: 0.55, roughness: 0.9, side: THREE.DoubleSide, depthWrite: false });
  for (const px of ext.dividers) {
    const n = new THREE.Mesh(new THREE.PlaneGeometry(depth - 4, 4.2), netMat);
    n.rotation.y = Math.PI / 2;
    n.position.set(px, 2.1, (zFar + zNear) / 2);
    n.renderOrder = 3;
    venue.add(n);
  }
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(14, 1.3), new THREE.MeshStandardMaterial({
    map: bannerTexture('RIVERSIDE RACQUET CLUB', '#1f3b5a', '#ffffff', '#d9f23a'), roughness: 0.8,
  }));
  banner.position.set(0, 5.2, zFar + 0.05);
  venue.add(banner);
}

// Grandstands on four sides of a single show court. Empty seats by design.
export function buildStands(venue, ext, label) {
  const seatTex = seatsTexture(['#1e3a6e', '#1e3a6e', '#244a8a', '#d9f23a', '#1e3a6e']);
  const treadMat = new THREE.MeshStandardMaterial({ color: '#4a4f57', roughness: 0.85 });
  const seatMat = new THREE.MeshStandardMaterial({ map: seatTex, roughness: 0.7 });
  const ROWS = 16, RISE = 0.42, RUN = 0.85;
  const sides = [
    { len: ext.x * 2 + 8, at: (r) => [0, ext.zFar - 1.5 - r * RUN], ry: 0 },
    { len: ext.x * 2 + 8, at: (r) => [0, ext.zNear + 1.5 + r * RUN], ry: Math.PI },
    { len: ext.zNear - ext.zFar + 2, at: (r) => [-ext.x - 1.5 - r * RUN, (ext.zFar + ext.zNear) / 2], ry: Math.PI / 2 },
    { len: ext.zNear - ext.zFar + 2, at: (r) => [ext.x + 1.5 + r * RUN, (ext.zFar + ext.zNear) / 2], ry: -Math.PI / 2 },
  ];
  const treads = [], seats = [], rows = [];
  for (const sd of sides) {
    for (let r = 0; r < ROWS; r++) {
      const [px, pz] = sd.at(r);
      const y = 1.3 + r * RISE;
      // where the crowd sits (facing the court along +z of the row)
      rows.push({ x: px, z: pz, y, rot: sd.ry, lx: Math.cos(sd.ry), lz: -Math.sin(sd.ry), len: sd.len, r });
      const t = new THREE.BoxGeometry(sd.len, y, RUN);
      t.translate(0, y / 2, 0);
      t.rotateY(sd.ry);
      t.translate(px, 0, pz);
      treads.push(t);
      const s = new THREE.PlaneGeometry(sd.len, 0.45);
      const uv = s.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * sd.len / 3);
      s.translate(0, y + 0.22, RUN * 0.1);
      s.rotateY(sd.ry);
      s.translate(px, 0, pz);
      seats.push(s);
    }
  }
  seatTex.wrapS = THREE.RepeatWrapping;
  const tm = new THREE.Mesh(mergeGeometries(treads), treadMat);
  tm.receiveShadow = true;
  venue.add(tm, new THREE.Mesh(mergeGeometries(seats), seatMat));
  // advertising-style walls at court level
  const bm = new THREE.MeshStandardMaterial({ map: bannerTexture(label, '#0f1724', '#ffffff', '#d9f23a', 'stand'), roughness: 0.7, emissive: '#ffffff', emissiveIntensity: 0.08 });
  bm.emissiveMap = bm.map;
  for (const sd of sides) {
    const [px, pz] = sd.at(-0.9);
    const b = new THREE.Mesh(new THREE.PlaneGeometry(sd.len, 1.1), bm);
    b.position.set(px, 0.55, pz);
    b.rotation.y = sd.ry;
    venue.add(b);
  }
  // floodlight towers in the corners
  const poleMat = new THREE.MeshStandardMaterial({ color: '#3d434a', roughness: 0.5, metalness: 0.6 });
  const lampMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fffbe8', emissiveIntensity: 1 });
  lampMat.userData.lamp = true;
  for (const sx of [-1, 1]) for (const sz of [ext.zFar - 12, ext.zNear + 12]) {
    const px = sx * (ext.x + 12);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 26, 10), poleMat);
    pole.position.set(px, 13, sz);
    venue.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.4, 0.4), lampMat);
    head.position.set(px, 26.5, sz);
    head.lookAt(0, 0, 0);
    venue.add(head);
  }
  return { rows };
}

// Simple palms: a leaning trunk and drooping fronds, merged into two meshes.
export function buildPalms(venue, count, keepOut) {
  const frondTex = canvasTex(64, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#3d6b2a'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
    for (let y = 8; y < h - 6; y += 6) {
      const len = (w / 2 - 2) * Math.sin((y / h) * Math.PI) + 4;
      g.strokeStyle = `hsl(${95 + Math.random() * 20}, 45%, ${26 + Math.random() * 12}%)`;
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(w / 2, y); g.lineTo(w / 2 - len, y + 10); g.moveTo(w / 2, y); g.lineTo(w / 2 + len, y + 10); g.stroke();
    }
  }, { key: 'frond' });
  const trunks = [], fronds = [];
  let made = 0, tries = 0;
  while (made < count && tries++ < count * 20) {
    const x = (Math.random() - 0.5) * 140, z = -10 - Math.random() * 60 + (Math.random() < 0.4 ? 40 : 0);
    if (keepOut(x, z)) continue;
    made++;
    const hgt = 7 + Math.random() * 5, lean = (Math.random() - 0.5) * 0.5;
    const t = new THREE.CylinderGeometry(0.16, 0.26, hgt, 8, 6);
    const pos = t.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / hgt + 0.5;
      pos.setX(i, pos.getX(i) + Math.sin(y * 1.4) * lean * hgt * 0.4);
    }
    t.translate(x, hgt / 2, z);
    trunks.push(t);
    const topX = x + Math.sin(1.4) * lean * hgt * 0.4;
    for (let f = 0; f < 9; f++) {
      const fr = new THREE.PlaneGeometry(1.1, 4.2, 1, 4);
      const fp = fr.attributes.position;
      for (let i = 0; i < fp.count; i++) {
        const v = (fp.getY(i) + 2.1) / 4.2; // 0 at the base, 1 at the tip
        fp.setZ(i, -v * v * 1.8);
      }
      fr.translate(0, 2.1, 0);
      fr.rotateX(-Math.PI / 2 + 0.5);
      fr.rotateY((f / 9) * Math.PI * 2 + Math.random() * 0.3);
      fr.translate(topX, hgt, z);
      fronds.push(fr);
    }
  }
  if (!made) return;
  venue.add(new THREE.Mesh(mergeGeometries(trunks), new THREE.MeshStandardMaterial({ color: '#7a6248', roughness: 0.95 })));
  const fm = new THREE.Mesh(mergeGeometries(fronds), new THREE.MeshStandardMaterial({
    map: frondTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.85,
  }));
  fm.castShadow = true;
  venue.add(fm);
}

// ---------------------------------------------------------------- quality

export const QUALITY = {
  low: { ratio: 1, maxRatio: 1, shadow: 1024, ao: false, bloom: false, samples: 0, trees: 0.3, hedges: false, aniso: 2 },
  medium: { ratio: 1.25, maxRatio: 1.5, shadow: 2048, ao: 'light', bloom: true, samples: 2, trees: 0.65, hedges: true, aniso: 4 },
  high: { ratio: 1.5, maxRatio: 2, shadow: 4096, ao: true, bloom: true, samples: 4, trees: 1, hedges: true, aniso: 8 },
};

// Free a group's GPU memory.
export function disposeTree(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) {
      for (const k of ['map', 'emissiveMap', 'alphaMap', 'normalMap', 'roughnessMap']) m[k]?.dispose?.();
      m.dispose();
    }
  });
}
