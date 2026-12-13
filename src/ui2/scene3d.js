// Story scenes in 3D (career progression, 2026-12-12, design §8): the people of a career moment, on the game's own
// athlete rig, in a small set (academy courts, the coach's office, home, the café, the sports shop, the changing
// room, the community hall). Its own renderer, so it never fights the portrait renderer.
// mount(canvas, { set, cast: [{ role, look, me }], speaker }) → { say(role), react(role, kind), pose(role, kind), focus(role), destroy() }
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Athlete } from '../athlete.js';
import { kitFromLook } from '../looks.js';

// ---------------------------------------------------------------- materials and set pieces
const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...o });
const box = (w, h, d, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m; };
const cyl = (r, h, mat, x = 0, y = 0, z = 0, seg = 20) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat); m.position.set(x, y, z); m.castShadow = true; return m; };
function floor(g, mat, w = 14, d = 12) { const f = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); f.rotation.x = -Math.PI / 2; f.receiveShadow = true; g.add(f); return f; }
function wall(g, mat, z = 3.2, w = 14, h = 4) { const m = box(w, h, 0.12, mat, 0, h / 2, z); m.castShadow = false; g.add(m); return m; }
function sideWall(g, mat, x, d = 8, h = 4) { const m = box(0.12, h, d, mat, x, h / 2, 0.6); m.castShadow = false; g.add(m); return m; }
// a framed window with sky behind it: light without clip-art
function windowPane(g, x, y, z, w = 1.6, h = 1.2, sky = 0xbfe3ff) {
  const fr = M(0xf1efe8);
  g.add(box(w + 0.12, 0.08, 0.14, fr, x, y + h / 2, z), box(w + 0.12, 0.08, 0.14, fr, x, y - h / 2, z));
  g.add(box(0.08, h, 0.14, fr, x - w / 2, y, z), box(0.08, h, 0.14, fr, x + w / 2, y, z), box(0.05, h, 0.1, fr, x, y, z));
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: sky }));
  glass.position.set(x, y, z + 0.02); glass.rotation.y = Math.PI; g.add(glass);
}
// a lettered sign or board: a canvas texture (words, never logos or venue names)
function board(g, text, x, y, z, w = 1.6, h = 0.5, bg = '#13202b', fg = '#ffffff', sub = '') {
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w);
  const k = c.getContext('2d');
  k.fillStyle = bg; k.fillRect(0, 0, c.width, c.height);
  // text sized by the board's height, then shrunk to fit its width (tall, narrow boards)
  const fit = (str, weight, px) => { k.font = `${weight} ${px}px system-ui, sans-serif`; const wd = k.measureText(str).width; if (wd > c.width * 0.9) k.font = `${weight} ${Math.floor(px * c.width * 0.9 / wd)}px system-ui, sans-serif`; };
  k.fillStyle = fg; k.textAlign = 'center'; k.textBaseline = 'middle';
  fit(text, 800, Math.round(Math.min(c.height * (sub ? 0.34 : 0.46), 200)));
  k.fillText(text, c.width / 2, c.height * (sub ? 0.38 : 0.52));
  if (sub) { k.globalAlpha = 0.75; fit(sub, 600, Math.round(Math.min(c.height * 0.2, 90))); k.fillText(sub, c.width / 2, c.height * 0.74); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }));
  m.position.set(x, y, z); m.rotation.y = Math.PI; g.add(m); return m;
}
function plant(g, x, z) {
  g.add(cyl(0.18, 0.36, M(0xc56b3c), x, 0.18, z));
  const leaf = M(0x3f8f4e, { roughness: 0.9 });
  for (let i = 0; i < 7; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.16 + (i % 3) * 0.03, 10, 8), leaf); s.position.set(x + Math.sin(i * 2.4) * 0.14, 0.5 + (i % 4) * 0.09, z + Math.cos(i * 2.4) * 0.14); s.castShadow = true; g.add(s); }
}
function chair(g, x, z, rot = 0, color = 0x2b3442) {
  const c = new THREE.Group(), mat = M(color), leg = M(0x9aa3ad, { metalness: 0.6, roughness: 0.4 });
  c.add(box(0.46, 0.06, 0.46, mat, 0, 0.46, 0), box(0.46, 0.5, 0.06, mat, 0, 0.72, 0.21));
  for (const [a, b] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) c.add(box(0.035, 0.44, 0.035, leg, a, 0.22, b));
  c.position.set(x, 0, z); c.rotation.y = rot; g.add(c); return c;
}

// Each set: { build(g), bg, fog, light: { key, fill }, spots: [x, z] where people stand, cam }
const SETS = {
  courts: {
    bg: 0x9fd3f5, fog: [0x9fd3f5, 9, 26],
    build(g) {
      floor(g, M(0x3f8c6b, { roughness: 0.9 }), 30, 30);
      const court = new THREE.Mesh(new THREE.PlaneGeometry(6.1, 13.4), M(0x2f6fb0, { roughness: 0.85 })); court.rotation.x = -Math.PI / 2; court.position.set(-1.2, 0.002, 6.5); court.receiveShadow = true; g.add(court);
      const line = M(0xffffff, { roughness: 0.5 });
      for (const [w, d, x, z] of [[6.1, 0.05, -1.2, -0.2], [6.1, 0.05, -1.2, 13.2], [0.05, 13.4, -4.25, 6.5], [0.05, 13.4, 1.85, 6.5], [6.1, 0.05, -1.2, 4.37], [0.05, 4.57, -1.2, 1.9]]) g.add(box(w, 0.004, d, line, x, 0.004, z));
      // the net across the far court, posts and tape
      const post = M(0x20262e, { metalness: 0.5 });
      g.add(cyl(0.04, 0.92, post, -4.45, 0.46, 6.5), cyl(0.04, 0.92, post, 2.05, 0.46, 6.5));
      const net = box(6.5, 0.78, 0.02, new THREE.MeshStandardMaterial({ color: 0x0f1318, transparent: true, opacity: 0.55 }), -1.2, 0.5, 6.5); net.castShadow = false; g.add(net);
      g.add(box(6.5, 0.06, 0.04, M(0xf4f4f0), -1.2, 0.9, 6.5));
      // fence behind, a bench, a ball cart
      const fence = new THREE.MeshStandardMaterial({ color: 0x1f2a24, transparent: true, opacity: 0.35 });
      const f = box(30, 3, 0.04, fence, 0, 1.5, 15); f.castShadow = false; g.add(f);
      for (let x = -14; x <= 14; x += 2.5) g.add(cyl(0.035, 3, post, x, 1.5, 15));
      g.add(box(2.2, 0.08, 0.42, M(0xb07a45), 2.8, 0.44, 1.6), box(0.08, 0.44, 0.38, post, 1.8, 0.22, 1.6), box(0.08, 0.44, 0.38, post, 3.8, 0.22, 1.6));
      const cart = new THREE.Group(); cart.add(box(0.5, 0.5, 0.5, new THREE.MeshStandardMaterial({ color: 0x2a3038, wireframe: true }), 0, 0.55, 0));
      for (let i = 0; i < 14; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.037, 10, 8), M(0xe9f53b)); b.position.set(Math.sin(i * 1.7) * 0.18, 0.4 + (i % 4) * 0.07, Math.cos(i * 2.3) * 0.18); cart.add(b); }
      cart.position.set(-2.6, 0, 2.2); g.add(cart);
      // trees far off
      for (let i = 0; i < 9; i++) { const t = new THREE.Mesh(new THREE.SphereGeometry(1.4 + (i % 3) * 0.4, 12, 10), M(0x356b43, { roughness: 1 })); t.position.set(-13 + i * 3.4, 2.6 + (i % 2) * 0.6, 18 + (i % 3)); g.add(t); }
    },
    light: { key: 0xfff1d6, keyI: 3.0, sky: 0xcfe8ff, ground: 0x4b6b3d, hemiI: 1.0 },
  },
  office: {
    bg: 0x2a3038, fog: null,
    build(g) {
      floor(g, M(0x8a6a4c, { roughness: 0.7 }));
      wall(g, M(0xe7e1d6)); sideWall(g, M(0xd9d2c4), -3.6); sideWall(g, M(0xd9d2c4), 3.6);
      // the board stands clear of both people's heads (it used to sit right behind the player)
      windowPane(g, 1.5, 1.9, 3.12, 1.7, 1.3);
      board(g, 'THIS TERM', -2.15, 2.08, 3.12, 1.45, 0.95, '#f8f8f4', '#1c2433', 'serve · third shot · footwork');
      // the desk between coach and player, papers and a laptop on it
      const wood = M(0x6b4a33, { roughness: 0.55 });
      g.add(box(1.8, 0.06, 0.8, wood, 0, 0.74, 0.55), box(0.06, 0.72, 0.74, wood, -0.85, 0.37, 0.55), box(0.06, 0.72, 0.74, wood, 0.85, 0.37, 0.55));
      g.add(box(0.34, 0.01, 0.24, M(0xffffff), -0.35, 0.775, 0.5), box(0.3, 0.01, 0.22, M(0xf4f0e0), -0.3, 0.785, 0.46));
      const lap = box(0.38, 0.02, 0.26, M(0x30363e, { metalness: 0.4 }), 0.42, 0.785, 0.6); g.add(lap);
      const scr = box(0.38, 0.24, 0.015, M(0x30363e, { metalness: 0.4 }), 0.42, 0.9, 0.73); scr.rotation.x = -0.2; g.add(scr);
      chair(g, 0, 1.3, Math.PI);
      // trophies on a shelf: the academy's own history
      g.add(box(1.6, 0.04, 0.3, wood, -2.6, 1.3, 2.9));
      for (let i = 0; i < 4; i++) { const cup = cyl(0.05, 0.22, M(0xd9b44a, { metalness: 0.8, roughness: 0.25 }), -3.1 + i * 0.33, 1.43, 2.9, 12); g.add(cup); }
      plant(g, 2.9, 2.5);
    },
    light: { key: 0xffe9cc, keyI: 2.4, sky: 0xf2efe8, ground: 0x6b5a48, hemiI: 0.9 },
    spotsOf: (n) => [[-0.75, 0.05, 0.4], [0.75, 0.05, -0.4], [-1.6, 0.3, 0.6], [1.6, 0.3, -0.6]].slice(0, n),
  },
  home: {
    bg: 0x2a2520,
    build(g) {
      floor(g, M(0xa98463, { roughness: 0.65 }));
      const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.2), M(0x8c3b3b, { roughness: 1 })); rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.003, 0.4); g.add(rug);
      wall(g, M(0xe8dcc6)); sideWall(g, M(0xdccfb7), -3.6); sideWall(g, M(0xdccfb7), 3.6);
      windowPane(g, 1.7, 1.75, 3.12, 1.4, 1.2, 0x29405e);
      // the sofa, a lamp, family photos
      const sofa = M(0x4a5d73, { roughness: 0.95 });
      g.add(box(2.2, 0.42, 0.85, sofa, -1.0, 0.21, 2.55), box(2.2, 0.5, 0.2, sofa, -1.0, 0.66, 2.92), box(0.2, 0.3, 0.85, sofa, -2.0, 0.55, 2.55), box(0.2, 0.3, 0.85, sofa, 0.0, 0.55, 2.55));
      g.add(cyl(0.02, 1.5, M(0x2b2b2b, { metalness: 0.6 }), 0.55, 0.75, 2.8), cyl(0.18, 0.26, M(0xfff3d6, { emissive: 0xffe2a8, emissiveIntensity: 0.6 }), 0.55, 1.55, 2.8));
      for (let i = 0; i < 3; i++) g.add(box(0.36, 0.28, 0.03, M([0x6a8bb0, 0xb08b6a, 0x7aa06a][i]), -1.6 + i * 0.5, 1.6, 3.12));
      plant(g, -3.0, 2.4);
    },
    light: { key: 0xffd9a8, keyI: 2.0, sky: 0xffe7c4, ground: 0x5a4636, hemiI: 0.8 },
  },
  job: {
    bg: 0x2b2420,
    build(g) {
      floor(g, M(0x3a3a3a, { roughness: 0.8 }));
      wall(g, M(0x7a5a43)); sideWall(g, M(0x6a4e3a), -3.6); sideWall(g, M(0x6a4e3a), 3.6);
      board(g, 'MENU', -1.4, 2.2, 3.12, 1.3, 0.85, '#1b1b1b', '#f4e6c8', 'coffee · tea · toast');
      // the counter, the coffee machine, cups
      const top = M(0xd8cfc0, { roughness: 0.4 }), front = M(0x4b3a2c);
      g.add(box(3.6, 0.95, 0.6, front, 0, 0.475, 2.0), box(3.7, 0.05, 0.7, top, 0, 0.97, 2.0));
      g.add(box(0.55, 0.5, 0.42, M(0xb8bec8, { metalness: 0.8, roughness: 0.25 }), 1.1, 1.25, 2.1));
      for (let i = 0; i < 5; i++) g.add(cyl(0.045, 0.09, M(0xffffff), -0.9 + i * 0.13, 1.04, 2.0, 12));
      for (let i = 0; i < 3; i++) { const l = cyl(0.14, 0.2, M(0x1c1c1c, { emissive: 0xffc070, emissiveIntensity: 0.4 }), -1.2 + i * 1.2, 3.0, 1.2, 16); g.add(l); }
      plant(g, 3.0, 2.6);
    },
    light: { key: 0xffd1a0, keyI: 2.2, sky: 0xffdcb8, ground: 0x3a2e24, hemiI: 0.7 },
  },
  shop: {
    bg: 0x23272e,
    build(g) {
      floor(g, M(0xcfd3d8, { roughness: 0.5 }));
      wall(g, M(0xf2f2ee)); sideWall(g, M(0xe6e6e0), -3.6); sideWall(g, M(0xe6e6e0), 3.6);
      board(g, 'PADDLES · SHOES · BAGS', -0.85, 2.75, 3.12, 2.8, 0.42, // clear of the screen title, top left (screen right is -x here)
      '#1e66f5', '#ffffff');
      // the paddle wall and the shoe shelves: the kit is the set
      const cols = [0xff5a36, 0x1e66f5, 0x13a39a, 0xf2c14e, 0x7a4fd6, 0xe2432a, 0x20262e, 0xff7aa8];
      for (let i = 0; i < 8; i++) {
        const p = new THREE.Group(), m = M(cols[i], { roughness: 0.4 });
        p.add(box(0.2, 0.28, 0.02, m, 0, 0.14, 0), box(0.04, 0.14, 0.03, M(0x1c1c1c), 0, -0.07, 0));
        p.position.set(-2.4 + (i % 4) * 0.4, 1.9 - Math.floor(i / 4) * 0.5, 3.05); g.add(p);
      }
      const shelf = M(0xa7adb5, { metalness: 0.5, roughness: 0.4 });
      for (let r = 0; r < 3; r++) {
        g.add(box(1.8, 0.04, 0.35, shelf, 1.8, 0.5 + r * 0.55, 2.9));
        for (let i = 0; i < 4; i++) g.add(box(0.28, 0.12, 0.12, M(cols[(i + r * 2) % 8], { roughness: 0.6 }), 1.2 + i * 0.4, 0.58 + r * 0.55, 2.86));
      }
      g.add(box(1.4, 0.95, 0.55, M(0x20262e), -1.6, 0.475, 1.2), box(1.45, 0.04, 0.6, M(0xdedede), -1.6, 0.97, 1.2));
    },
    light: { key: 0xffffff, keyI: 2.6, sky: 0xf4f6ff, ground: 0x8a8f96, hemiI: 1.0 },
  },
  changing: {
    bg: 0x1e2329,
    build(g) {
      floor(g, M(0x5c6670, { roughness: 0.55 }));
      wall(g, M(0xbfc6cc)); sideWall(g, M(0xb3bac0), -3.6); sideWall(g, M(0xb3bac0), 3.6);
      const lock = M(0x2f5d8a, { metalness: 0.3, roughness: 0.5 });
      for (let i = 0; i < 9; i++) { g.add(box(0.5, 1.9, 0.45, lock, -2.4 + i * 0.6, 0.95, 2.9)); g.add(box(0.06, 0.06, 0.02, M(0xd0d4d8, { metalness: 0.8 }), -2.25 + i * 0.6, 1.1, 2.66)); }
      g.add(box(3.6, 0.06, 0.4, M(0xb07a45), 0, 0.45, 2.1), box(0.08, 0.42, 0.34, M(0x5a5f66), -1.6, 0.21, 2.1), box(0.08, 0.42, 0.34, M(0x5a5f66), 1.6, 0.21, 2.1));
      g.add(box(0.5, 0.3, 0.25, M(0xff5a36), -0.9, 0.62, 2.1), box(0.18, 0.28, 0.02, M(0x1e66f5), 0.6, 0.62, 2.15));
    },
    light: { key: 0xf0f6ff, keyI: 2.3, sky: 0xe6eef8, ground: 0x3d444b, hemiI: 0.8 },
  },
  hall: {
    bg: 0x2a2a30,
    build(g) {
      floor(g, M(0xc79a63, { roughness: 0.45 }));
      wall(g, M(0xeae5da)); sideWall(g, M(0xdeD8cc), -3.6); sideWall(g, M(0xded8cc), 3.6);
      windowPane(g, -2.0, 2.0, 3.12, 1.6, 1.1); windowPane(g, 2.0, 2.0, 3.12, 1.6, 1.1);
      for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.01, 1.8), M([0x1d7a6a, 0x7a4fd6, 0x1e66f5, 0xe2432a][i], { roughness: 0.9 })); m.position.set(-2.1 + i * 1.4, 0.005, 1.6); g.add(m); }
      g.add(board(g, 'CLASSES', -1.0, 2.75, 3.12, 1.6, 0.4, '#13a39a', '#ffffff'));
    },
    light: { key: 0xfff4e0, keyI: 2.4, sky: 0xf8f2e6, ground: 0x7a5d3a, hemiI: 0.9 },
  },
};
// Sets of the later stages (circuit, national, auction, the club): built the same way, words on boards, no logos.
const crowd = (g, rows, z0, colors = [0x6a8bb0, 0xb08b6a, 0x7aa06a, 0xd96a5a, 0x8a7ad0, 0xe0c060]) => {
  for (let r = 0; r < rows; r++) for (let i = 0; i < 18; i++) { const m = box(0.28, 0.42, 0.24, M(colors[(i * 7 + r * 3) % colors.length], { roughness: 0.9 }), -4.4 + i * 0.52 + (r % 2) * 0.2, 0.9 + r * 0.42, z0 + r * 0.5); m.castShadow = false; g.add(m); }
};
Object.assign(SETS, {
  checkin: {
    bg: 0x2a2a30,
    build(g) {
      floor(g, M(0xc79a63, { roughness: 0.45 }));
      wall(g, M(0xe9e4d8)); sideWall(g, M(0xddd7ca), -3.6); sideWall(g, M(0xddd7ca), 3.6);
      board(g, 'THE DRAW', -1.4, 2.55, 3.12, 2.2, 0.5, '#1c2433', '#ffffff');
      g.add(box(2.2, 1.2, 0.04, M(0xffffff), -1.4, 1.65, 3.12));
      for (let i = 0; i < 4; i++) for (const s of [-1, 1]) g.add(box(0.55, 0.05, 0.01, M(0x1c2433), -1.4 + s * 0.6, 2.05 - i * 0.26, 3.09));
      for (let i = 0; i < 2; i++) g.add(box(0.4, 0.05, 0.01, M(0xff5a36), -1.4, 1.9 - i * 0.5, 3.09));
      board(g, 'CHECK-IN', 1.9, 2.12, 3.12, 1.4, 0.4, '#ff5a36', '#ffffff');
      g.add(box(1.8, 0.8, 0.6, M(0x2b3442), 1.9, 0.4, 2.2), box(1.85, 0.04, 0.65, M(0xe8e8e8), 1.9, 0.82, 2.2));
      g.add(box(0.3, 0.01, 0.22, M(0xffffff), 1.6, 0.85, 2.2), box(0.3, 0.01, 0.22, M(0xffffff), 2.1, 0.85, 2.15));
      plant(g, -3.0, 2.5);
    },
    light: { key: 0xfff4e0, keyI: 2.4, sky: 0xf8f2e6, ground: 0x7a5d3a, hemiI: 0.9 },
  },
  car: {
    bg: 0x1b2230,
    build(g) {
      floor(g, M(0x2a2e36, { roughness: 0.9 }), 20, 20);
      // the inside of a car at dusk: dashboard, seats, the windscreen and a road beyond it
      const dash = M(0x1d1f24, { roughness: 0.6 });
      g.add(box(4.2, 0.5, 0.9, dash, 0, 1.0, 2.6));
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.4), new THREE.MeshBasicMaterial({ color: 0xf0a868 })); glass.position.set(0, 1.95, 3.1); glass.rotation.y = Math.PI; g.add(glass);
      const road = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.5), new THREE.MeshBasicMaterial({ color: 0x40444c })); road.position.set(0, 1.42, 3.08); road.rotation.y = Math.PI; g.add(road);
      g.add(cyl(0.22, 0.04, M(0x111111), -1.0, 1.35, 2.25)); // the steering wheel
      const seat = M(0x3a3f4a, { roughness: 0.95 });
      g.add(box(0.8, 0.9, 0.2, seat, -1.0, 0.75, -0.2), box(0.8, 0.9, 0.2, seat, 1.0, 0.75, -0.2));
    },
    light: { key: 0xffb070, keyI: 2.0, sky: 0xffc890, ground: 0x2a2e36, hemiI: 0.7 },
    spotsOf: (n) => [[-1.0, 0.2, 0.3], [1.0, 0.2, 0.3]].slice(0, n),
  },
  press: {
    bg: 0x111722,
    build(g) {
      floor(g, M(0x2b3140, { roughness: 0.8 }));
      wall(g, M(0x1e2a3c));
      // the backdrop: a grid of plain word panels (never a brand)
      for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) board(g, (r + i) % 2 ? 'PRESS' : 'TOUR', -2.5 + i * 1.0, 0.9 + r * 0.6, 3.1, 0.9, 0.5, (r + i) % 2 ? '#24344c' : '#2f4462', '#c9d6ea');
      g.add(box(3.0, 0.75, 0.7, M(0x0e141e), 0, 0.375, 1.9), box(3.05, 0.04, 0.75, M(0x222c3c), 0, 0.77, 1.9));
      for (let i = 0; i < 4; i++) { g.add(cyl(0.012, 0.3, M(0x111111, { metalness: 0.6 }), -0.6 + i * 0.4, 0.94, 1.7)); g.add(cyl(0.04, 0.08, M([0xff5a36, 0x1e66f5, 0x13a39a, 0xf2c14e][i]), -0.6 + i * 0.4, 1.1, 1.7)); }
    },
    light: { key: 0xffffff, keyI: 2.8, sky: 0xdfe8ff, ground: 0x1b2230, hemiI: 0.7 },
  },
  hotel: {
    bg: 0x221d24,
    build(g) {
      floor(g, M(0x6e5a4a, { roughness: 0.9 }));
      wall(g, M(0xcfc6b8)); sideWall(g, M(0xc2b9aa), -3.6); sideWall(g, M(0xc2b9aa), 3.6);
      windowPane(g, 1.8, 1.8, 3.12, 1.6, 1.3, 0x1c2a44);
      g.add(box(2.0, 0.45, 2.2, M(0xf2f2f2, { roughness: 1 }), -1.6, 0.225, 1.8), box(2.0, 0.6, 0.12, M(0x5a4636), -1.6, 0.75, 2.9));
      g.add(box(0.9, 0.5, 0.5, M(0xff5a36), 0.6, 0.25, 2.6)); // the kit bag
      g.add(cyl(0.16, 0.28, M(0xfff3d6, { emissive: 0xffe2a8, emissiveIntensity: 0.6 }), -0.3, 0.9, 2.8));
    },
    light: { key: 0xffd3a0, keyI: 1.9, sky: 0xffe0b8, ground: 0x3a2e24, hemiI: 0.7 },
  },
  tunnel: {
    bg: 0x05070b, fog: [0x05070b, 5, 18],
    build(g) {
      floor(g, M(0x23272e, { roughness: 0.6 }), 8, 30);
      const wallM = M(0x2c323c, { roughness: 0.7 });
      g.add(box(0.2, 3.2, 30, wallM, -2.2, 1.6, 6), box(0.2, 3.2, 30, wallM, 2.2, 1.6, 6), box(4.6, 0.2, 30, wallM, 0, 3.2, 6));
      for (let i = 0; i < 6; i++) g.add(box(3.6, 0.04, 0.3, M(0xffffff, { emissive: 0xffffff, emissiveIntensity: 1.2 }), 0, 3.08, 1 + i * 2.4));
      const end = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 3.2), new THREE.MeshBasicMaterial({ color: 0xfff6dc })); end.position.set(0, 1.6, 16); end.rotation.y = Math.PI; g.add(end);
      board(g, 'COURT ONE', 0, 2.7, 15.9, 1.6, 0.36, '#0b0f16', '#ffd666');
    },
    light: { key: 0xfff0d0, keyI: 2.2, sky: 0xbfc8d8, ground: 0x15181d, hemiI: 0.5 },
  },
  stadium: {
    bg: 0x0b1424, fog: [0x0b1424, 12, 34],
    build(g) {
      floor(g, M(0x3f8c6b, { roughness: 0.9 }), 30, 30);
      const court = new THREE.Mesh(new THREE.PlaneGeometry(6.1, 13.4), M(0x2f6fb0, { roughness: 0.85 })); court.rotation.x = -Math.PI / 2; court.position.set(0, 0.002, 7.5); court.receiveShadow = true; g.add(court);
      g.add(box(6.6, 0.9, 0.05, M(0x20262e), 0, 0.45, 7.5));
      // stands all round, full
      for (const z of [12, 15]) crowd(g, 4, z);
      board(g, 'CHAMPION', 0, 4.2, 18, 4, 0.9, '#0b1424', '#ffd666');
      for (const x of [-6, 6]) { g.add(cyl(0.12, 7, M(0x9aa3ad, { metalness: 0.6 }), x, 3.5, 13)); g.add(box(1.4, 0.6, 0.2, M(0xffffff, { emissive: 0xffffff, emissiveIntensity: 1.5 }), x, 7, 13)); }
    },
    light: { key: 0xffffff, keyI: 3.0, sky: 0xcfe0ff, ground: 0x18322a, hemiI: 0.6 },
  },
  federation: {
    bg: 0x1f2630,
    build(g) {
      floor(g, M(0x5a4636, { roughness: 0.6 }));
      wall(g, M(0xe8e2d6)); sideWall(g, M(0xdcd5c8), -3.6); sideWall(g, M(0xdcd5c8), 3.6);
      board(g, 'NATIONAL FEDERATION', -0.9, 2.6, 3.12, 2.8, 0.5, '#1c2a44', '#ffffff');
      g.add(box(3.4, 0.06, 1.0, M(0x6b4a33, { roughness: 0.5 }), 0, 0.74, 1.4));
      for (let i = 0; i < 3; i++) chair(g, -1.0 + i * 1.0, 2.1, Math.PI);
      for (let i = 0; i < 3; i++) g.add(box(0.36, 0.5, 0.03, M([0xd9b44a, 0xb8bec8, 0xb07a45][i], { metalness: 0.6, roughness: 0.3 }), -2.6 + i * 0.5, 1.6, 3.1));
    },
    light: { key: 0xfff0dc, keyI: 2.3, sky: 0xf2efe8, ground: 0x5a4636, hemiI: 0.9 },
  },
  auction: {
    bg: 0x0d1018,
    build(g) {
      floor(g, M(0x1b1f2a, { roughness: 0.7 }), 20, 20);
      wall(g, M(0x141824), 4.2, 16, 5);
      // the big screen and the auctioneer's podium; the rows of club tables face it
      board(g, 'BIDDING OPEN', 0, 2.5, 4.1, 5.2, 1.9, '#1e4fd0', '#ffffff', 'NEXT LOT · PADDLES UP');
      board(g, 'PLAYER AUCTION', 0, 3.6, 4.05, 4.0, 0.5, '#0b1a3a', '#ffffff');
      g.add(box(1.0, 1.1, 0.6, M(0x2b3442), 2.6, 0.55, 3.0));
      for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) { g.add(box(1.3, 0.05, 0.6, M(0x3a3f4a), -3 + i * 2, 0.72, -0.6 - r * 1.6)); g.add(box(0.06, 0.32, 0.02, M([0xff5a36, 0x13a39a, 0xf2c14e, 0x7a4fd6][i]), -3 + i * 2, 0.95, -0.6 - r * 1.6)); }
    },
    light: { key: 0xdfe8ff, keyI: 2.4, sky: 0x8aa8ff, ground: 0x10131a, hemiI: 0.6 },
    spotsOf: (n) => [[-0.9, 0.2, 0.6], [0.9, 0.2, 0.2], [-2.2, 0.4, 0.4], [2.2, 0.4, 0]].slice(0, n),
  },
  physio: {
    bg: 0x1e2429,
    build(g) {
      floor(g, M(0xb9c2c8, { roughness: 0.5 }));
      wall(g, M(0xeef2f4)); sideWall(g, M(0xe2e8ec), -3.6); sideWall(g, M(0xe2e8ec), 3.6);
      g.add(box(2.0, 0.08, 0.7, M(0x2f5d8a), -1.5, 0.75, 2.2), box(0.08, 0.72, 0.6, M(0x9aa3ad), -2.3, 0.36, 2.2), box(0.08, 0.72, 0.6, M(0x9aa3ad), -0.7, 0.36, 2.2));
      board(g, 'BODY CHART', -2.4, 2.0, 3.12, 1.0, 1.2, '#ffffff', '#1c2433', 'ankle · knee · back'); // above the table, clear of both heads
      for (let i = 0; i < 4; i++) g.add(cyl(0.08, 0.3, M([0xff5a36, 0x13a39a, 0xf2c14e, 0x1e66f5][i]), 2.6 + (i % 2) * 0.3, 0.15, 2.4 + Math.floor(i / 2) * 0.3, 12));
    },
    light: { key: 0xf6fbff, keyI: 2.6, sky: 0xeef6ff, ground: 0x7a8288, hemiI: 0.9 },
  },
  analyst: {
    bg: 0x0e1420,
    build(g) {
      floor(g, M(0x232a36, { roughness: 0.7 }));
      wall(g, M(0x1a2230)); sideWall(g, M(0x1a2230), -3.6); sideWall(g, M(0x1a2230), 3.6);
      for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.95), new THREE.MeshBasicMaterial({ color: [0x13a39a, 0x1e66f5, 0xff5a36][i] })); m.position.set(-1.8 + i * 1.8, 1.9, 3.1); m.rotation.y = Math.PI; g.add(m); }
      g.add(box(3.4, 0.06, 0.9, M(0x2b3442), 0, 0.74, 1.6));
      chair(g, -0.6, 2.2, Math.PI); chair(g, 0.6, 2.2, Math.PI);
    },
    light: { key: 0xcfe0ff, keyI: 2.0, sky: 0x8aa8ff, ground: 0x10131a, hemiI: 0.7 },
  },
  studio: {
    bg: 0x0b0f18,
    build(g) {
      floor(g, M(0x15192a, { roughness: 0.4, metalness: 0.2 }));
      wall(g, M(0x101527));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.06, 8, 48), M(0x1e66f5, { emissive: 0x1e66f5, emissiveIntensity: 1.2 })); ring.position.set(0, 2.0, 3.0); g.add(ring);
      board(g, 'TONIGHT', 0, 2.0, 3.05, 2.4, 0.5, '#0b1a3a', '#ffffff');
      g.add(box(2.6, 0.8, 0.8, M(0x1b2238), 0, 0.4, 1.8));
      chair(g, -1.0, 1.0, 0, 0x30364a); chair(g, 1.0, 1.0, 0, 0x30364a);
    },
    light: { key: 0xdfe6ff, keyI: 2.6, sky: 0x7a90ff, ground: 0x0b0f18, hemiI: 0.6 },
  },
  restaurant: {
    bg: 0x1f1612,
    build(g) {
      floor(g, M(0x5a3a28, { roughness: 0.6 }));
      wall(g, M(0x7a4a3a)); sideWall(g, M(0x6a4030), -3.6); sideWall(g, M(0x6a4030), 3.6);
      for (const [x, z] of [[-2, 1.6], [0, 2.4], [2, 1.6]]) { g.add(cyl(0.5, 0.04, M(0xf4efe6), x, 0.76, z)); g.add(cyl(0.05, 0.74, M(0x222222), x, 0.37, z)); g.add(cyl(0.03, 0.12, M(0xfff3d6, { emissive: 0xffd08a, emissiveIntensity: 1 }), x, 0.84, z)); }
      for (let i = 0; i < 5; i++) g.add(cyl(0.12, 0.16, M(0x1c1c1c, { emissive: 0xffb060, emissiveIntensity: 0.8 }), -2.4 + i * 1.2, 3.0, 1.5, 12));
    },
    light: { key: 0xffc890, keyI: 1.9, sky: 0xffd8a8, ground: 0x3a2418, hemiI: 0.7 },
  },
  boardroom: {
    bg: 0x161b24,
    build(g) {
      floor(g, M(0x3a3f4a, { roughness: 0.6 }));
      wall(g, M(0xd8dde4)); sideWall(g, M(0xcdd3db), -3.6); sideWall(g, M(0xcdd3db), 3.6);
      windowPane(g, -1.8, 1.9, 3.12, 2.0, 1.4, 0x9fc0e8); windowPane(g, 1.8, 1.9, 3.12, 2.0, 1.4, 0x9fc0e8);
      g.add(box(4.0, 0.08, 1.2, M(0x20262e, { roughness: 0.3 }), 0, 0.76, 1.6));
      for (let i = 0; i < 4; i++) { chair(g, -1.5 + i * 1.0, 2.4, Math.PI, 0x1c2433); g.add(box(0.3, 0.01, 0.2, M(0xffffff), -1.5 + i * 1.0, 0.81, 1.9)); }
    },
    light: { key: 0xf4f8ff, keyI: 2.4, sky: 0xe6eeff, ground: 0x3a3f4a, hemiI: 0.9 },
  },
});
// the club's training ground: the courts, the club's banner and the lineup board by the fence
SETS.club = { ...SETS.courts, build(g) { SETS.courts.build(g); board(g, 'TRAINING GROUND', -1.3, 2.75, 3.6, 2.4, 0.38, '#0f3d39', '#ffffff'); g.add(box(1.4, 1.0, 0.06, M(0xf4f1e8), -2.6, 1.3, 3.3)); for (const x of [-3.2, 3.2]) g.add(box(0.06, 2.6, 0.06, M(0x9aa3ad, { metalness: 0.6 }), x, 1.3, 3.4)); } };
// the national camp: the courts, with the federation's banners
SETS.camp = { ...SETS.courts, build(g) { SETS.courts.build(g); board(g, 'NATIONAL TEAM CAMP', -1.1, 2.5, 3.6, 3.0, 0.45, '#1c2a44', '#ffffff'); for (const x of [-3.2, 3.2]) g.add(box(0.06, 2.6, 0.06, M(0x9aa3ad, { metalness: 0.6 }), x, 1.3, 3.4)); } };
SETS.home.spotsOf = SETS.job.spotsOf = SETS.shop.spotsOf = SETS.changing.spotsOf = SETS.hall.spotsOf = SETS.courts.spotsOf = null;

// ---------------------------------------------------------------- poses
// hands: [paddle hand, free hand] as [out, up, forward] from that shoulder in the chest's frame (portrait.js)
const P = (o) => ({ crouch: 0.02, lean: 0.03, roll: 0, twist: 0, feet: [[0.14, 0, 0, 0], [0.14, 0, 0, 0]], hands: [[0.1, -0.52, 0.06], [0.1, -0.52, 0.06]], ...o });
const POSES = {
  stand: P({}),
  listen: P({ hands: [[0.08, -0.46, 0.14], [0.08, -0.46, 0.14]], lean: 0.05 }),
  talkA: P({ hands: [[0.16, -0.28, 0.32], [0.1, -0.44, 0.16]], lean: 0.06 }),
  talkB: P({ hands: [[0.22, -0.2, 0.3], [0.16, -0.26, 0.3]], lean: 0.08 }),
  talkC: P({ hands: [[0.08, -0.4, 0.2], [0.24, -0.18, 0.28]], lean: 0.05 }),
  crossed: P({ hands: [[-0.2, -0.2, 0.2], [-0.2, -0.16, 0.16]] }),
  hips: P({ hands: [[0.24, -0.42, -0.02], [0.24, -0.42, -0.02]], feet: [[0.2, 0, 0, 0], [0.2, 0, 0, 0]] }),
  point: P({ hands: [[0.08, 0.02, 0.6], [0.1, -0.5, 0.08]], lean: 0.1 }),
  phone: P({ hands: [[-0.1, 0.24, 0.06], [-0.06, -0.24, 0.24]], lean: 0.04 }),
  shake: P({ hands: [[0.02, -0.24, 0.5], [0.1, -0.5, 0.06]], lean: 0.12 }),
  sign: P({ hands: [[0.02, -0.36, 0.48], [0.12, -0.38, 0.38]], lean: 0.42, crouch: 0.05 }),
  clap: P({ hands: [[-0.14, -0.1, 0.34], [-0.14, -0.1, 0.34]] }),
  cheer: P({ hands: [[0.12, 0.56, 0.08], [0.12, 0.56, 0.08]], crouch: 0.04 }),
  head: P({ hands: [[-0.04, 0.3, 0.1], [-0.04, 0.3, 0.1]], lean: 0.12 }), // hands on the head: a hard loss
  shrug: P({ hands: [[0.3, -0.28, 0.24], [0.3, -0.28, 0.24]], roll: 0.04 }),
  paddle: P({ hands: [[0.16, -0.28, 0.3], [0.14, -0.38, 0.22]], lean: 0.08 }), // holding a paddle, ready to hit
};
const TALK = ['talkA', 'talkB', 'talkC'];

const lerpN = (a, b, k) => a + (b - a) * k;
const lerpA = (a, b, k) => a.map((v, i) => (Array.isArray(v) ? lerpA(v, b[i], k) : lerpN(v, b[i], k)));
const mix = (a, b, k) => ({ ...b, crouch: lerpN(a.crouch, b.crouch, k), lean: lerpN(a.lean, b.lean, k), roll: lerpN(a.roll, b.roll, k), twist: lerpN(a.twist, b.twist, k), feet: lerpA(a.feet, b.feet, k), hands: lerpA(a.hands, b.hands, k) });
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _u = new THREE.Vector3(0, 1, 0);
function strike(a, p, x, z, yaw, t, gaze, paddle) {
  a.placeAt(x, z, yaw);
  a.readyStance = false; a.pose = null; a.reaction = null; a.serveStance = false;
  for (let i = 0; i < 2; i++) a.updatePose(1 / 60, 0.5 + i / 60, gaze);
  a.crouch = p.crouch; a.lean = p.lean; a.roll = p.roll; a.twist = p.twist; a.hipTwist = p.twist * 0.35;
  a.bob = 0; a.sway = Math.sin(t * 0.7 + x) * 0.01; a.lunge.set(0, 0, 0); a.shift.set(0, 0, 0);
  a.breath = Math.sin(t * 1.5 + x * 2) * 0.006;
  a.feet.forEach((f, i) => {
    const [out, fwd, lift, toes] = p.feet[i];
    f.disp.set(a.pos.x, 0, a.pos.z).addScaledVector(a.left, f.s * out).addScaledVector(a.fwd, fwd);
    f.dispLift = lift; f.pitch = toes; f.pitchOff = 0; f.yaw = a.yaw + f.s * 0.12;
  });
  a.computeFrames();
  const chest = a._chestQ;
  const put = (sh, o, side, out) => { _v.set(side * o[0], o[1], o[2]).applyQuaternion(chest); return out.copy(sh).add(_v); };
  put(a._shR, p.hands[0], -a.hs, a.hand);
  put(a._shL, p.hands[1], a.hs, a.offHand);
  _v.subVectors(a.hand, a._shR).normalize();
  _q.setFromUnitVectors(_u, _v);
  a.paddleQ.copy(_q);
  a.parts.paddle.visible = !!paddle;
  a.fist = false;
  const look = new THREE.Vector3(gaze.x, gaze.y, gaze.z);
  a.applyMeshes(look, 1 / 60);
  a.applyMeshes(look, 1 / 60);
}

// Where the cast stands: facing each other in a shallow arc toward the camera (−z).
function spotsFor(set, n) {
  const s = SETS[set]?.spotsOf?.(n);
  if (s) return s;
  if (n <= 1) return [[0, 0, 0]];
  if (n === 2) return [[-0.72, 0, 0.42], [0.72, 0, -0.42]];
  if (n === 3) return [[-1.05, 0.15, 0.5], [0.05, 0.35, 0], [1.05, 0.1, -0.5]];
  return [[-1.5, 0.25, 0.55], [-0.5, 0.45, 0.2], [0.5, 0.45, -0.2], [1.5, 0.25, -0.55]];
}

// ---------------------------------------------------------------- the stage
let R = null; // one renderer for every scene
function renderer() {
  if (R) return R;
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  r.debug.checkShaderErrors = typeof location !== 'undefined' && /[?&]debug/.test(location.search); // reading shader logs stalls every first draw; only when debugging
  r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
  const pm = new THREE.PMREMGenerator(r);
  R = { r, env: pm.fromScene(new RoomEnvironment(), 0.04).texture };
  return R;
}

function mount(canvas, o = {}) {
  const { r, env } = renderer();
  let cv = canvas; // the screen re-renders: attach() gives the stage its new canvas
  const scene = new THREE.Scene();
  scene.environment = env; scene.environmentIntensity = 0.55;
  const setId = SETS[o.set] ? o.set : 'courts';
  const S = SETS[setId];
  scene.background = new THREE.Color(S.bg);
  if (S.fog) scene.fog = new THREE.Fog(...S.fog);
  const L = S.light;
  scene.add(new THREE.HemisphereLight(L.sky, L.ground, L.hemiI));
  const key = new THREE.DirectionalLight(L.key, L.keyI); key.position.set(-3, 6, -4); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.camera.left = -5; key.shadow.camera.right = 5; key.shadow.camera.top = 5; key.shadow.camera.bottom = -5; key.shadow.bias = -0.0005;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xbcd6ff, 1.2); rim.position.set(3, 3, 5); scene.add(rim);
  const set = new THREE.Group(); S.build(set); scene.add(set);
  // the people
  const people = (o.cast || []).slice(0, 4).map((c, i, all) => {
    const a = new Athlete({ side: 'near', kit: kitFromLook({ skin: 2, hair: 'short', hairColor: '#2b1d14', top: '#1e66f5', shorts: '#1c2433', paddle: '#ff5a36', ...(c.look || {}) }, { name: '', number: '' }), isHuman: !!c.me });
    a.group.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    if (a.parts.blob) a.parts.blob.visible = false;
    scene.add(a.group);
    const [x, , z] = spotsFor(setId, all.length)[i];
    return { role: c.role, a, x, z, pose: c.pose || (c.role === 'me' ? 'listen' : 'stand'), from: POSES.stand, to: POSES[c.pose] || POSES.stand, k0: 0, talk: 0, paddle: setId === 'courts' && /^(me|mate|showoff|visitor)/.test(c.role) };
  });
  const byRole = (role) => people.find((p) => p.role === role) || null;
  const cam = new THREE.PerspectiveCamera(34, 1, 0.1, 80);
  const camAt = new THREE.Vector3(0, 1.5, -4.4), lookAt = new THREE.Vector3(0, 1.2, 0);
  const camTo = camAt.clone(), lookTo = lookAt.clone();
  let speaker = o.speaker || null, alive = true, t0 = performance.now();
  // everyone faces the middle of the group, a little toward the camera
  const centre = () => people.reduce((s, p) => s + p.x, 0) / Math.max(1, people.length);
  const yawOf = (p) => { const cx = centre(); return people.length < 2 ? Math.PI : Math.PI + Math.atan2(cx - p.x, 1.6) * 0.9; };
  const frameCam = () => {
    const n = people.length;
    const sp = speaker && byRole(speaker);
    const wide = n >= 3 ? 1.25 : 1;
    if (sp && n > 1) { camTo.set(sp.x * 0.45, 1.5, -4.0 * wide); lookTo.set(sp.x * 0.6, 1.22, 0); }
    else { camTo.set(0, 1.5, -4.3 * wide); lookTo.set(0, 1.18, 0); }
  };
  frameCam();
  camAt.copy(camTo); lookAt.copy(lookTo);
  const setPose = (p, name) => { if (!POSES[name]) return; p.from = p.cur || POSES.stand; p.to = POSES[name]; p.k0 = performance.now(); p.pose = name; };
  const tick = () => {
    if (!alive) return;
    const now = performance.now(), t = (now - t0) / 1000;
    camAt.lerp(camTo, 0.05); lookAt.lerp(lookTo, 0.05);
    for (const p of people) {
      // a speaker moves their hands through the talking gestures; the others listen and look at the speaker
      if (p.role === speaker && (p.pose === 'listen' || p.pose === 'stand' || p.pose === 'paddle' || TALK.includes(p.pose)) && now - p.talk > 900) { p.talk = now; setPose(p, TALK[Math.floor(now / 900) % TALK.length]); }
      if (p.role !== speaker && TALK.includes(p.pose)) setPose(p, p.paddle ? 'paddle' : 'listen');
      const k = Math.min(1, (now - p.k0) / 450), e = k * k * (3 - 2 * k);
      p.cur = mix(p.from, p.to, e);
      const sp = speaker && speaker !== p.role ? byRole(speaker) : null;
      const gaze = sp ? { x: sp.x, y: 1.55, z: sp.z } : { x: camAt.x * 0.6, y: 1.5, z: -3 };
      strike(p.a, p.cur, p.x, p.z, yawOf(p), t, gaze, p.paddle);
    }
    if (cv && cv.isConnected) {
      const w = Math.max(2, Math.round(cv.clientWidth)), h = Math.max(2, Math.round(cv.clientHeight));
      cam.position.copy(camAt); cam.lookAt(lookAt);
      r.setSize(w, h, false);
      cam.aspect = w / h; cam.updateProjectionMatrix();
      r.render(scene, cam);
      if (cv.width !== r.domElement.width || cv.height !== r.domElement.height) { cv.width = r.domElement.width; cv.height = r.domElement.height; }
      cv.getContext('2d').drawImage(r.domElement, 0, 0);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return {
    attach(c) { cv = c; },
    say(role) { speaker = role; frameCam(); },
    focus(role) { speaker = role; frameCam(); },
    pose(role, name) { const p = byRole(role); if (p) setPose(p, name); },
    // a reaction to an answer: a nod is a short lean, the others are poses
    react(role, kind) {
      const p = byRole(role); if (!p) return;
      const k = { good: 'clap', warm: 'talkB', cold: 'crossed', hard: 'hips', sad: 'head', shrug: 'shrug', cheer: 'cheer', point: 'point', shake: 'shake', sign: 'sign', phone: 'phone' }[kind] || kind;
      setPose(p, k);
    },
    get roles() { return people.map((p) => p.role); },
    destroy() {
      alive = false;
      set.traverse((m) => { if (m.isMesh) { m.geometry.dispose(); if (m.material.map) m.material.map.dispose(); m.material.dispose(); } });
      for (const p of people) scene.remove(p.a.group);
    },
  };
}

window.PB3D = Object.assign(window.PB3D || {}, { scene: mount, SCENE_SETS: Object.keys(SETS), SCENE_POSES: Object.keys(POSES) });
