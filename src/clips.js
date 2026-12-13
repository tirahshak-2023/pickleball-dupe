// Clips: record the replay on screen as a vertical (9:16) video with the score
// on it, right in the browser, and keep it in the game's Gallery on this device
// (src/gallery.js). Nothing is uploaded. Without a Gallery it downloads instead.
import * as Gallery from './gallery.js';
const W = 720, H = 1280;

function pickType() {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const t of ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']) {
    if (MediaRecorder.isTypeSupported?.(t)) return t;
  }
  return '';
}

export class ClipMaker {
  constructor({ world, game, onSaved }) {
    this.world = world;
    this.game = game;
    this.onSaved = onSaved;
    this.active = false;
  }

  get supported() {
    return typeof HTMLCanvasElement !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream && pickType() !== null;
  }

  // Start recording the current replay from its beginning.
  start(info) {
    const g = this.game;
    if (this.active || !this.supported || g.state !== 'replay') return false;
    g.replayT = g.replayStartT ?? g.replayT;
    this.info = info;
    this.canvas ||= Object.assign(document.createElement('canvas'), { width: W, height: H });
    this.ctx = this.canvas.getContext('2d');
    this.frame();
    const type = pickType();
    const stream = this.canvas.captureStream(30);
    this.rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 6e6 });
    this.chunks = [];
    this.rec.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
    this.rec.onstop = () => this.save(type);
    this.rec.start(250);
    this.active = true;
    this.t0 = performance.now();
    return true;
  }

  // After every rendered frame while recording.
  frame() {
    const x = this.ctx, src = this.world.canvas;
    if (!x || !src.width) return;
    // centre crop of the 3D view to 9:16
    const sh = src.height, sw = Math.min(src.width, sh * (W / H));
    x.fillStyle = '#0a1018';
    x.fillRect(0, 0, W, H);
    const scale = Math.max(W / sw, (H * 0.82) / sh);
    const dw = sw * scale, dh = sh * scale;
    x.drawImage(src, (src.width - sw) / 2, 0, sw, sh, (W - dw) / 2, H * 0.09 + (H * 0.82 - dh) / 2, dw, dh);
    // top band: the score; bottom band: the rally and the game's name
    const i = this.info || {};
    x.fillStyle = '#0a1018';
    x.fillRect(0, 0, W, H * 0.09);
    x.fillRect(0, H * 0.91, W, H * 0.09);
    x.fillStyle = '#d9f23a';
    x.fillRect(0, H * 0.09 - 6, W, 6);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#fff';
    x.font = '900 40px system-ui, -apple-system, Segoe UI, sans-serif';
    x.fillText(`${i.near || 'YOU'}  ${i.score || ''}  ${i.far || ''}`.trim(), W / 2, H * 0.045);
    x.font = '900 34px system-ui, -apple-system, Segoe UI, sans-serif';
    x.fillStyle = '#d9f23a';
    x.fillText(i.headline || 'RALLY', W / 2, H * 0.935);
    x.font = '700 20px system-ui, -apple-system, Segoe UI, sans-serif';
    x.fillStyle = 'rgba(255,255,255,0.7)';
    x.fillText('PICKLEBALL HEROES', W / 2, H * 0.972);
    // a recording dot for the first second
    if (performance.now() - (this.t0 || 0) < 1000) { x.fillStyle = '#ff4d3d'; x.beginPath(); x.arc(40, H * 0.045, 10, 0, Math.PI * 2); x.fill(); }
  }

  update() {
    if (!this.active) return;
    if (this.game.state !== 'replay') { this.stop(); return; }
    this.frame();
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    try { this.rec.stop(); } catch { /* already stopped */ }
  }

  save(type) {
    const blob = new Blob(this.chunks, { type: type || 'video/webm' });
    const ext = /mp4/.test(type) ? 'mp4' : 'webm';
    const name = `center-court-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.${ext}`;
    const i = this.info || {};
    let thumb = '';
    try { const t = Object.assign(document.createElement('canvas'), { width: 180, height: 320 }); t.getContext('2d').drawImage(this.canvas, 0, 0, 180, 320); thumb = t.toDataURL('image/jpeg', 0.72); } catch { /* no picture */ }
    const secs = Math.round((performance.now() - (this.t0 || performance.now())) / 100) / 10;
    Gallery.add({ name, type: blob.type, size: blob.size, secs, near: i.near, far: i.far, score: i.score, headline: i.headline, thumb, blob }).then((r) => {
      if (r.ok) { this.onSaved?.({ name, size: blob.size, gallery: true, id: r.id }); return; }
      const url = URL.createObjectURL(blob);
      this.download(url, name);
      this.onSaved?.({ name, size: blob.size, gallery: false, message: r.message });
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    });
  }

  download(url, name) {
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}
