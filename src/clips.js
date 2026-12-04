// Clips: record the replay on screen as a vertical (9:16) video with the score
// on it, right in the browser, and save it to the device. Nothing is uploaded.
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
    x.fillText('CENTER COURT · PICKLEBALL WORLD TOUR', W / 2, H * 0.972);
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
    const url = URL.createObjectURL(blob);
    // phones: the share sheet when it can take files; otherwise a download
    const file = typeof File !== 'undefined' ? new File([blob], name, { type: blob.type }) : null;
    if (file && navigator.canShare?.({ files: [file] })) {
      navigator.share({ files: [file], title: 'Center Court clip' }).catch(() => this.download(url, name));
    } else this.download(url, name);
    this.onSaved?.({ name, size: blob.size });
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  download(url, name) {
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}
