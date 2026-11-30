import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rand, clamp, smoothstep } from './constants.js';
import { canvasTex, speckle } from './textures.js';

// Trees and hedges built from leaf-cluster cards: each card shows a twig with
// leaves, and every card in a crown is lit with the crown's rounded normal so
// the foliage reads as one soft mass with a leafy, see-through silhouette.

const HAS_DOM = typeof document !== 'undefined';
const UP = new THREE.Vector3(0, 1, 0);
const FWD = new THREE.Vector3(0, 0, 1);

function randomDir(v = new THREE.Vector3()) {
  const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
  return v.set(s * Math.cos(a), u, s * Math.sin(a));
}

// ---------------------------------------------------------------- textures

// 2x2 atlas: three broadleaf twig clusters and one conifer spray. Built as raw
// RGBA so see-through texels keep a leaf colour and distant mip levels don't
// darken towards black.
let atlas;
function leafAtlas() {
  if (!HAS_DOM) return null;
  if (atlas) return atlas;
  const S = 512, Q = S / 2;
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    return c.getContext('2d', { willReadFrequently: true });
  };
  const gc = mk(), gm = mk();
  gc.fillStyle = '#34501f';
  gc.fillRect(0, 0, S, S);
  gm.fillStyle = '#000';
  gm.fillRect(0, 0, S, S);
  gm.fillStyle = gm.strokeStyle = '#fff';

  const leafPath = (g, x, y, len, wid, ang) => {
    const c = Math.cos(ang), s = Math.sin(ang);
    const P = (u, v) => [x + u * c - v * s, y + u * s + v * c];
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(...P(len * 0.25, -wid), ...P(len * 0.7, -wid * 0.8), ...P(len, 0));
    g.bezierCurveTo(...P(len * 0.7, wid * 0.8), ...P(len * 0.25, wid), x, y);
  };
  const clip = (ox, oy) => {
    for (const g of [gc, gm]) {
      g.save();
      g.beginPath();
      g.rect(ox + 3, oy + 3, Q - 6, Q - 6);
      g.clip();
    }
  };
  const unclip = () => { gc.restore(); gm.restore(); };
  const quad = (sx, sy, mx, my, ex, ey, f) => {
    const u = 1 - f;
    return {
      x: u * u * sx + 2 * u * f * mx + f * f * ex,
      y: u * u * sy + 2 * u * f * my + f * f * ey,
      a: Math.atan2(2 * u * (my - sy) + 2 * f * (ey - my), 2 * u * (mx - sx) + 2 * f * (ex - mx)),
    };
  };

  // broadleaf twig clusters
  [96, 86, 106].forEach((hue, cell) => {
    const ox = (cell % 2) * Q, oy = Math.floor(cell / 2) * Q;
    clip(ox, oy);
    const twigs = 9;
    for (let t = 0; t < twigs; t++) {
      const a0 = (t / twigs) * Math.PI * 2 + rand(-0.3, 0.3);
      const sx = ox + Q / 2 + rand(-16, 16), sy = oy + Q / 2 + rand(-16, 16);
      const L = rand(80, 114), bend = rand(-0.35, 0.35);
      const mx = sx + Math.cos(a0 + bend) * L * 0.5, my = sy + Math.sin(a0 + bend) * L * 0.5;
      const ex = sx + Math.cos(a0) * L, ey = sy + Math.sin(a0) * L;
      gc.strokeStyle = '#5a4630';
      for (const g of [gc, gm]) {
        g.lineWidth = 2.2;
        g.beginPath();
        g.moveTo(sx, sy);
        g.quadraticCurveTo(mx, my, ex, ey);
        g.stroke();
      }
      const pairs = 8;
      for (let i = 1; i <= pairs + 1; i++) {
        const f = Math.min(1, i / (pairs + 0.6));
        const p = quad(sx, sy, mx, my, ex, ey, f);
        for (const side of i > pairs ? [0] : [-1, 1]) {
          if (side && Math.random() < 0.1) continue;
          const ang = p.a + side * rand(0.5, 0.95);
          const len = rand(25, 35) * (1 - f * 0.22), wid = len * rand(0.36, 0.46);
          const light = rand(21, 44);
          gc.fillStyle = `hsl(${hue + rand(-11, 11)}, ${rand(34, 56)}%, ${light}%)`;
          leafPath(gc, p.x, p.y, len, wid, ang);
          gc.fill();
          gc.strokeStyle = `hsla(${hue}, 40%, ${light + 14}%, 0.45)`;
          gc.lineWidth = 1;
          gc.beginPath();
          gc.moveTo(p.x, p.y);
          gc.lineTo(p.x + Math.cos(ang) * len * 0.85, p.y + Math.sin(ang) * len * 0.85);
          gc.stroke();
          leafPath(gm, p.x, p.y, len, wid, ang);
          gm.fill();
        }
      }
    }
    unclip();
  });

  // conifer spray: fronds with short needles
  {
    const ox = Q, oy = Q;
    clip(ox, oy);
    for (let k = 0; k < 11; k++) {
      const a0 = (k / 11) * Math.PI * 2 + rand(-0.2, 0.2);
      const sx = ox + Q / 2 + rand(-10, 10), sy = oy + Q / 2 + rand(-10, 10);
      const L = rand(90, 120), bend = rand(-0.3, 0.3);
      const mx = sx + Math.cos(a0 + bend) * L * 0.5, my = sy + Math.sin(a0 + bend) * L * 0.5;
      const ex = sx + Math.cos(a0) * L, ey = sy + Math.sin(a0) * L;
      for (let f = 0.04; f <= 1; f += 0.028) {
        const p = quad(sx, sy, mx, my, ex, ey, f);
        const len = rand(11, 17) * (1 - f * 0.4);
        for (const side of [-1, 1]) {
          const ang = p.a + side * rand(0.75, 1.05);
          const x2 = p.x + Math.cos(ang) * len, y2 = p.y + Math.sin(ang) * len;
          gc.strokeStyle = `hsl(${rand(128, 150)}, ${rand(22, 38)}%, ${rand(15, 31)}%)`;
          for (const g of [gc, gm]) {
            g.lineWidth = 2.4;
            g.beginPath();
            g.moveTo(p.x, p.y);
            g.lineTo(x2, y2);
            g.stroke();
          }
        }
      }
    }
    unclip();
  }

  const c = gc.getImageData(0, 0, S, S).data, m = gm.getImageData(0, 0, S, S).data;
  const data = new Uint8Array(S * S * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = c[i];
    data[i + 1] = c[i + 1];
    data[i + 2] = c[i + 2];
    data[i + 3] = m[i];
  }
  atlas = new THREE.DataTexture(data, S, S);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.generateMipmaps = true;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.magFilter = THREE.LinearFilter;
  atlas.anisotropy = 4;
  atlas.needsUpdate = true;
  return atlas;
}

function barkTexture() {
  return canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#6b5a48';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 300; i++) {
      const x = Math.random() * w, y = Math.random() * h - 40, len = rand(25, 100);
      g.strokeStyle = Math.random() < 0.62 ? 'rgba(38,28,20,0.55)' : 'rgba(160,146,126,0.32)';
      g.lineWidth = rand(1, 3.5);
      for (const dx of [0, -w, w]) {
        g.beginPath();
        g.moveTo(x + dx, y);
        g.bezierCurveTo(x + dx + rand(-4, 4), y + len * 0.33, x + dx + rand(-4, 4), y + len * 0.66, x + dx + rand(-3, 3), y + len);
        g.stroke();
      }
    }
    speckle(g, w, h, 3000, ['#3a2e24', '#8a7a66'], 0.3, 1);
  }, { repeat: [2, 3], key: 'bark' });
}

let leafMat;
function leafMaterial() {
  if (leafMat) return leafMat;
  const map = leafAtlas();
  leafMat = new THREE.MeshStandardMaterial({
    map, color: map ? '#ffffff' : '#3f6a2a', vertexColors: true, side: THREE.DoubleSide,
    alphaTest: map ? 0.32 : 0, alphaToCoverage: !!map, roughness: 0.82, metalness: 0,
  });
  // both faces of a card keep the crown's outward normal
  leafMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\n\tnormal = normalize( vNormal );\n\tnonPerturbedNormal = normal;');
  };
  return leafMat;
}

// ---------------------------------------------------------------- geometry

class CardSet {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.uv = [];
    this.col = [];
    this.idx = [];
    this._v = new THREE.Vector3();
  }

  // A w x h card centred on `c`, rotated by `q`, showing atlas cell `cell`.
  add(c, q, w, h, cell, normalAt, shadeAt) {
    const base = this.pos.length / 3, v = this._v;
    const u0 = (cell % 2) * 0.5, v0 = Math.floor(cell / 2) * 0.5, pad = 0.008, span = 0.5 - 2 * pad;
    for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
      v.set(x * w, y * h, 0).applyQuaternion(q).add(c);
      this.pos.push(v.x, v.y, v.z);
      const n = normalAt(v);
      this.nor.push(n.x, n.y, n.z);
      this.uv.push(u0 + pad + (x + 0.5) * span, v0 + pad + (y + 0.5) * span);
      const s = shadeAt(v);
      this.col.push(s, s, s);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

function limb(a, b, r0, r1, sides = 7) {
  const d = new THREE.Vector3().subVectors(b, a);
  const g = new THREE.CylinderGeometry(r1, r0, d.length(), sides, 1, true);
  g.translate(0, d.length() / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  g.translate(a.x, a.y, a.z);
  return g;
}

// Rounded deciduous crown made of overlapping lumps, with a forked trunk and
// limbs reaching into each lump.
function broadleaf({ fork, centre, radii, lumps: nLumps, cards: nCards }) {
  const C = new THREE.Vector3(...centre), R = new THREE.Vector3(...radii);
  const R2 = R.clone().multiply(R);
  const lumps = [];
  for (let i = 0; i < nLumps; i++) {
    const d = randomDir();
    if (d.y < -0.3) d.y *= 0.35;
    const r = R.clone().multiplyScalar(rand(0.42, 0.62)).multiply(new THREE.Vector3(rand(0.85, 1.15), rand(0.8, 1.1), rand(0.85, 1.15)));
    lumps.push({ c: C.clone().add(d.multiply(R).multiplyScalar(rand(0.42, 0.62))), r, r2: r.clone().multiply(r) });
  }
  const cards = new CardSet();
  const q = new THREE.Quaternion(), roll = new THREE.Quaternion();
  const n = new THREE.Vector3(), n2 = new THREE.Vector3(), facing = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < nCards; i++) {
    const L = lumps[i % nLumps];
    const inner = i % 7 === 0;
    randomDir(d);
    const p = L.c.clone().add(d.multiply(L.r).multiplyScalar(inner ? rand(0.1, 0.5) : 0.6 + 0.4 * Math.sqrt(Math.random())));
    const k = rand(0.88, 1.08);
    const normalAt = (v) => {
      n.subVectors(v, C).divide(R2).normalize();
      n2.subVectors(v, L.c).divide(L.r2).normalize();
      return n.multiplyScalar(0.6).addScaledVector(n2, 0.4).normalize();
    };
    const shadeAt = (v) => {
      const e = n.subVectors(v, C).divide(R).length();
      const h = clamp((v.y - (C.y - R.y)) / (2 * R.y), 0, 1);
      return (0.4 + 0.6 * smoothstep(0.3, 1.0, e)) * (0.68 + 0.32 * h) * k;
    };
    facing.copy(normalAt(p)).addScaledVector(randomDir(n2), 0.9).normalize();
    q.setFromUnitVectors(FWD, facing).multiply(roll.setFromAxisAngle(FWD, rand(0, Math.PI * 2)));
    const s = rand(1.05, 1.45);
    cards.add(p, q, s, s, (Math.random() * 3) | 0, normalAt, shadeAt);
  }

  const lean = new THREE.Vector3(rand(-0.18, 0.18), 0, rand(-0.18, 0.18));
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  const mid = v(lean.x * 0.4, fork * 0.55, lean.z * 0.4), top = v(lean.x, fork, lean.z);
  const parts = [limb(v(0, 0, 0), v(0, 0.45, 0), 0.36, 0.24), limb(v(0, 0.4, 0), mid, 0.245, 0.205), limb(mid, top, 0.21, 0.165)];
  for (const L of lumps) {
    const end = top.clone().lerp(L.c, 0.82);
    parts.push(limb(top, end, 0.12, 0.04, 6));
    const from = top.clone().lerp(end, 0.55);
    parts.push(limb(from, from.clone().add(randomDir().multiplyScalar(1.1)).setY(from.y + rand(0.3, 1.0)), 0.05, 0.015, 5));
  }
  return { crown: cards.geometry(), trunk: mergeGeometries(parts) };
}

// Spruce-like cone of drooping sprays.
function conifer() {
  const H = 10.5, base = 1.2;
  const cards = new CardSet();
  const q = new THREE.Quaternion(), m = new THREE.Matrix4();
  const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), n = new THREE.Vector3();
  const radiusAt = (h) => 0.25 + 2.5 * Math.pow(clamp(1 - (h - base) / (H - base), 0, 1), 1.05);
  for (let h = base; h < H - 0.25; h += 0.2) {
    const R = radiusAt(h);
    const count = Math.max(5, Math.round((2 * Math.PI * R) / 0.5));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rand(-0.25, 0.25) + h * 1.7;
      const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const len = R * rand(0.7, 1.05) + 0.3;
      const droop = rand(0.15, 0.5);
      x.copy(dir).multiplyScalar(Math.cos(droop)).addScaledVector(UP, -Math.sin(droop));
      z.copy(UP).addScaledVector(x, -x.y).normalize();
      const r = rand(-1.25, 1.25);
      n.crossVectors(x, z);
      z.multiplyScalar(Math.cos(r)).addScaledVector(n, Math.sin(r));
      y.crossVectors(z, x);
      q.setFromRotationMatrix(m.makeBasis(x, y, z));
      const c = new THREE.Vector3(0, h + rand(-0.1, 0.1), 0).addScaledVector(x, len * 0.5 + 0.1);
      const k = rand(0.88, 1.08);
      const normalAt = (v) => {
        const r0 = Math.hypot(v.x, v.z) || 1;
        return n.set((v.x / r0) * 0.82, 0.57, (v.z / r0) * 0.82);
      };
      const shadeAt = (v) => {
        const e = Math.hypot(v.x, v.z) / (radiusAt(v.y) + 0.3);
        return (0.36 + 0.64 * smoothstep(0.15, 0.95, e)) * (0.7 + 0.3 * clamp(v.y / H, 0, 1)) * k;
      };
      cards.add(c, q, len, rand(0.75, 1.05), 3, normalAt, shadeAt);
    }
  }
  const parts = [limb(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.4, 0), 0.34, 0.22), limb(new THREE.Vector3(0, 0.35, 0), new THREE.Vector3(0, H * 0.96, 0), 0.22, 0.03)];
  return { crown: cards.geometry(), trunk: mergeGeometries(parts) };
}

// ---------------------------------------------------------------- builders

export function buildTrees(scene, spots) {
  const kinds = [
    broadleaf({ fork: 2.6, centre: [0, 5.2, 0], radii: [2.9, 2.5, 2.9], lumps: 7, cards: 280 }),
    broadleaf({ fork: 2.4, centre: [0, 5.9, 0], radii: [2.1, 3.3, 2.1], lumps: 6, cards: 250 }),
    broadleaf({ fork: 2.2, centre: [0, 5.0, 0], radii: [3.7, 2.3, 3.4], lumps: 9, cards: 320 }),
    conifer(),
  ];
  const bark = new THREE.MeshStandardMaterial({ color: '#9a8b7a', map: barkTexture(), roughness: 1 });
  const groups = kinds.map(() => []);
  for (const s of spots) groups[Math.random() < 0.18 ? 3 : (Math.random() * 3) | 0].push(s);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const col = new THREE.Color();
  kinds.forEach((kind, k) => {
    const list = groups[k];
    if (!list.length) return;
    const crowns = new THREE.InstancedMesh(kind.crown, leafMaterial(), list.length);
    const trunks = new THREE.InstancedMesh(kind.trunk, bark, list.length);
    list.forEach(([x, z], i) => {
      const s = rand(0.72, 1.25);
      q.setFromAxisAngle(UP, rand(0, Math.PI * 2));
      m.compose(p.set(x, 0, z), q, sc.set(s, s * rand(0.9, 1.12), s));
      crowns.setMatrixAt(i, m);
      trunks.setMatrixAt(i, m);
      const b = rand(0.8, 1.12);
      if (k === 3) col.setRGB(b * rand(0.85, 1), b * rand(0.92, 1.04), b * rand(0.9, 1.05));
      else col.setRGB(b * rand(0.88, 1.1), b * rand(0.93, 1.06), b * rand(0.78, 0.98));
      crowns.setColorAt(i, col);
    });
    crowns.computeBoundingSphere();
    trunks.computeBoundingSphere();
    scene.add(crowns, trunks);
  });
}

// Clipped hedges: a dark core wrapped in small-leaf cards. boxes: [x, z, w, d, h]
export function buildHedges(scene, boxes) {
  const coreMat = new THREE.MeshStandardMaterial({ color: '#1f3818', roughness: 1 });
  const cards = new CardSet();
  const q = new THREE.Quaternion(), roll = new THREE.Quaternion();
  const n = new THREE.Vector3(), facing = new THREE.Vector3(), tmp = new THREE.Vector3();
  for (const [x, z, w, d, h] of boxes) {
    const core = new THREE.Mesh(new RoundedBoxGeometry(w - 0.2, h - 0.12, d - 0.2, 3, 0.3), coreMat);
    core.position.set(x, (h - 0.12) / 2, z);
    core.castShadow = core.receiveShadow = true;
    scene.add(core);
    const half = new THREE.Vector3(w / 2, h / 2, d / 2), c = new THREE.Vector3(x, h / 2, z);
    const faces = [
      { n: [0, 1, 0], area: w * d },
      { n: [1, 0, 0], area: d * h }, { n: [-1, 0, 0], area: d * h },
      { n: [0, 0, 1], area: w * h }, { n: [0, 0, -1], area: w * h },
    ];
    const total = faces.reduce((s, f) => s + f.area, 0);
    const count = Math.round(total * 11);
    for (let i = 0; i < count; i++) {
      let r = Math.random() * total, f = faces[0];
      for (const face of faces) { if ((r -= face.area) <= 0) { f = face; break; } }
      const fn = tmp.set(...f.n);
      const p = new THREE.Vector3(rand(-1, 1) * half.x, rand(-1, 1) * half.y, rand(-1, 1) * half.z);
      if (fn.x) p.x = fn.x * half.x;
      if (fn.y) p.y = half.y;
      if (fn.z) p.z = fn.z * half.z;
      p.addScaledVector(fn, rand(-0.12, 0.06)).add(c);
      const k = rand(0.85, 1.08);
      const normalAt = (v) => n.subVectors(v, c).divide(half).normalize().multiplyScalar(0.45).addScaledVector(fn, 0.55).normalize();
      const shadeAt = (v) => (0.5 + 0.5 * clamp(v.y / h, 0, 1)) * k;
      facing.copy(fn).addScaledVector(randomDir(n), 0.8).normalize();
      q.setFromUnitVectors(FWD, facing).multiply(roll.setFromAxisAngle(FWD, rand(0, Math.PI * 2)));
      const s = rand(0.42, 0.62);
      cards.add(p, q, s, s, (Math.random() * 3) | 0, normalAt, shadeAt);
    }
  }
  const mesh = new THREE.Mesh(cards.geometry(), leafMaterial());
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}
