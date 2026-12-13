// Recorded sound packs (audio/sfx/<name>.js: the crowd, the venue ambience loops), loaded on demand as script files
// so they work from file://, decoded into WebAudio buffers. Until a pack is in, the procedural sound plays instead.
export class SfxPack {
  constructor() {
    this.state = {}; // name -> 'loading' | 'waiting' | 'decoding' | 'ready' | 'failed'
    this.buffers = {}; // clip id -> AudioBuffer
    this.ctx = null;
    this.base = 'audio/sfx/';
    this.onReady = null; // (name) once a pack is decoded
  }

  load(name) {
    if (this.state[name] || typeof document === 'undefined') return;
    this.state[name] = 'loading';
    const done = () => { this.state[name] = 'waiting'; this.decode(name); };
    if (typeof window !== 'undefined' && window.PBSfx?.[name]) { done(); return; }
    const s = document.createElement('script');
    s.src = `${this.base}${name}.js`;
    s.async = true;
    s.onload = done;
    s.onerror = () => { this.state[name] = 'failed'; };
    document.head.appendChild(s);
  }

  // Called once the audio context exists (after a press), and again by load.
  attach(ctx) {
    this.ctx = ctx;
    for (const [n, st] of Object.entries(this.state)) if (st === 'waiting') this.decode(n);
  }

  decode(name) {
    const data = window.PBSfx?.[name];
    if (!this.ctx || !data || this.state[name] !== 'waiting') return;
    this.state[name] = 'decoding';
    const ids = Object.keys(data);
    let left = ids.length;
    const finish = () => { if (--left === 0) { this.state[name] = 'ready'; delete window.PBSfx[name]; this.onReady?.(name); } };
    for (const id of ids) {
      const bin = atob(data[id]);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const key = name === 'crowd' ? id : name; // ambience packs hold one loop, known by the pack's name
      const p = this.ctx.decodeAudioData(bytes.buffer, (buf) => { this.buffers[key] = buf; finish(); }, () => finish());
      if (p?.catch) p.catch(() => {});
    }
  }

  ready(name) { return this.state[name] === 'ready'; }
  get(id) { return this.buffers[id] || null; }
  // a random one of id_0, id_1, ...
  pick(prefix) {
    const list = Object.keys(this.buffers).filter((k) => k.startsWith(`${prefix}_`));
    return list.length ? this.buffers[list[Math.floor(Math.random() * list.length)]] : null;
  }
}

// Root mean square of a buffer (all channels): how loud it is, to match a recording to the sound it replaces.
export function rms(buf) {
  if (!buf) return 0;
  let s = 0, n = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i += 4) { s += d[i] * d[i]; n++; }
  }
  return Math.sqrt(s / Math.max(1, n));
}

// The sounding part of a loop: an MP3 pads both ends with silence, which would click at the loop point.
export function loopBounds(buf) {
  const d = buf.getChannelData(0), th = 1e-4;
  let a = 0, b = d.length - 1;
  while (a < b && Math.abs(d[a]) < th) a++;
  while (b > a && Math.abs(d[b]) < th) b--;
  return [a / buf.sampleRate, (b + 1) / buf.sampleRate];
}
