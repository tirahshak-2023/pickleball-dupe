import * as THREE from 'three';

const HAS_DOM = typeof document !== 'undefined';
const cache = new Map();

export function canvasTex(w, h, draw, { srgb = true, repeat = null, key = null } = {}) {
  if (!HAS_DOM) return null;
  if (key && cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  if (key) cache.set(key, t);
  return t;
}

export function speckle(g, w, h, count, colors, alpha, size = 1) {
  for (let i = 0; i < count; i++) {
    g.globalAlpha = alpha * (0.4 + Math.random() * 0.6);
    g.fillStyle = colors[(Math.random() * colors.length) | 0];
    g.fillRect(Math.random() * w, Math.random() * h, size, size);
  }
  g.globalAlpha = 1;
}

export function shirtTexture(kit) {
  return canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = kit.shirt;
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 9000, ['#000', '#fff'], 0.05);
    // side panels
    g.fillStyle = kit.accent;
    g.globalAlpha = 0.85;
    for (const u of [0.25, 0.75]) g.fillRect(u * w - 9, 0, 18, h);
    g.globalAlpha = 1;
    // rows run linearly with height on the body, from the hem (bottom) to
    // the neck (top): row = h * (0.5 - y) / 0.652 for a height y in metres
    // above the waist
    const row = (y) => h * (0.5 - y) / 0.652;
    // collar
    g.fillStyle = kit.accent;
    g.fillRect(0, 0, w, 10);
    // name + number on the back (u = 0.5)
    g.textAlign = 'center';
    g.fillStyle = kit.accent;
    g.font = 'bold 18px Helvetica, Arial, sans-serif';
    g.fillText(kit.name.split('').join(String.fromCharCode(8202)), w * 0.5, row(0.395));
    g.font = 'bold 90px Helvetica, Arial, sans-serif';
    g.fillText(kit.number, w * 0.5, row(0.21));
    // chest logo on the front seam (u = 0 / 1)
    for (const x of [0, w]) {
      g.save();
      g.translate(x, row(0.37));
      g.beginPath();
      g.moveTo(-26, -6); g.lineTo(0, 12); g.lineTo(26, -6);
      g.lineWidth = 7; g.strokeStyle = kit.accent; g.stroke();
      g.restore();
    }
  });
}

export function paddleTexture(kit) {
  return canvasTex(256, 372, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, kit.paddleA);
    grad.addColorStop(1, kit.paddleB);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    // carbon weave
    for (let y = 0; y < h; y += 6) {
      for (let x = 0; x < w; x += 6) {
        g.fillStyle = ((x + y) / 6) % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)';
        g.fillRect(x, y, 6, 3);
      }
    }
    // swoosh band
    g.save();
    g.translate(w / 2, h * 0.55);
    g.rotate(-0.5);
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.fillRect(-w, -26, w * 2, 52);
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.fillRect(-w, 30, w * 2, 5);
    g.restore();
    // brand
    g.save();
    g.translate(w * 0.5, h * 0.52);
    g.rotate(-Math.PI / 2);
    g.textAlign = 'center';
    g.font = 'italic 900 54px Helvetica, Arial, sans-serif';
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.fillText(kit.brand, 0, 18);
    g.restore();
    // edge vignette
    const v = g.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, h * 0.7);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.35)');
    g.fillStyle = v;
    g.fillRect(0, 0, w, h);
  });
}

export function blobTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    r.addColorStop(0, 'rgba(0,0,0,0.6)');
    r.addColorStop(0.5, 'rgba(0,0,0,0.28)');
    r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, w, h);
  }, { srgb: false, key: 'blob' });
}

export function gripTexture() {
  return canvasTex(64, 128, (g, w, h) => {
    g.fillStyle = '#1d1f24';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.12)';
    g.lineWidth = 3;
    for (let y = -w; y < h + w; y += 12) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + 14); g.stroke();
    }
  }, { key: 'grip' });
}

// Fine strands running from the crown down (sphere and lathe UVs both run v along the hair).
export function hairTexture(color) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = color;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const x = Math.random() * w, y = Math.random() * h - 40, len = 40 + Math.random() * 120;
      g.strokeStyle = Math.random() < 0.4 ? 'rgba(255,240,220,0.06)' : 'rgba(0,0,0,0.25)';
      g.lineWidth = 0.6 + Math.random() * 1.4;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + (Math.random() - 0.5) * 6, y + len / 2, x + (Math.random() - 0.5) * 4, y + len);
      g.stroke();
    }
  }, { key: `hair-${color}` });
}
