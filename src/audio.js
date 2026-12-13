// Procedural sound: every effect is synthesised with WebAudio, no samples.
import { COURT } from './constants.js';
import { Broadcast } from './broadcast/player.js';
import { SfxPack, rms, loopBounds } from './sfx-pack.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// Crowd and ambience per arena. size: overall crowd loudness; many: how much of
// the big-crowd layers to use; hall: indoor reverb send; amb: the recorded venue loop (audio/sfx).
// Recorded ambience sits at this gain (the loops are about -27 dBFS RMS): a bed you notice between points.
const AMB_GAIN = 0.2;
const VENUES = {
  park: { amb: 'amb_park', size: 0.3, many: 0, hall: 0, birds: true, courts: true, wind: 1, level: 1 },
  club: { amb: 'amb_club', size: 0.5, many: 0.3, hall: 0.55, birds: false, courts: true, wind: 0, level: 3 },
  harbor: { amb: 'amb_city', size: 0.6, many: 0.45, hall: 0, birds: true, courts: true, wind: 1.1, level: 4 },
  beach: { amb: 'amb_park', size: 0.65, many: 0.5, hall: 0, birds: true, courts: true, wind: 1.3, level: 4 },
  night: { amb: 'amb_night', size: 0.75, many: 0.65, hall: 0, birds: false, courts: true, wind: 0.8, level: 5 },
  stadium: { amb: 'amb_hall', size: 1, many: 1, hall: 0.16, birds: false, courts: false, wind: 0.4, level: 7 },
};
// formant bandpass (constant 0 dB peak): [b0, a1, a2] with b1 = 0, b2 = -b0
const formant = (f, q, sr, out) => {
  const w = (2 * Math.PI * f) / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al;
  out[0] = al / a0; out[1] = (-2 * Math.cos(w)) / a0; out[2] = (1 - al) / a0;
  return out;
};
const rnd = (a, b) => a + Math.random() * (b - a);
const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.voice = true;
    this.quiet = false; // attract mode behind the menu
    this.listener = { x: 0, z: 13 };
    this.nextBird = 3;
    this.nextRally = { t: 2, side: 1, left: 0, gap: 1.2 };
    this.voiceName = null;
    this.venueId = 'park';
    this.venue = VENUES.park;
    this.crowdBufs = {};
    this.crowdJobs = [];
    this.lastLine = null;
    this.lastCord = -9;
    this.lastOoh = -9;
    this.music = null; // the Music player, set by main (the broadcast ducks it)
    this.broadcast = new Broadcast(this);
    // recorded crowd and ambience (pickleball-heroes, CC0): they replace the synthesised ones once loaded
    this.rec = new SfxPack();
    this.rec.onReady = (name) => this.recReady(name);
    this.cal = {};
    this.amb = null; // { name, src, gain }
  }

  // Must be called from a user gesture.
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 10;
    comp.ratio.value = 4;
    comp.attack.value = 0.002;
    comp.release.value = 0.12;
    this.master.connect(comp).connect(ctx.destination);
    this.fx = ctx.createGain();
    this.fx.gain.value = 1;
    this.fx.connect(this.master);
    // the venue's sound (wind, hum, recorded loop) has its own bus: the menus play music only (owner 2026-12-13)
    this.env = ctx.createGain();
    this.env.gain.value = this.quiet ? 0 : 1;
    this.env.connect(this.master);
    this.fx.gain.value = this.quiet ? 0 : 1;

    // short outdoor slap-back off the fences and windscreens
    this.verb = ctx.createConvolver();
    this.verb.buffer = this.impulse(0.9);
    this.verbSend = ctx.createGain();
    this.verbSend.gain.value = 0.22;
    this.verbSend.connect(this.verb).connect(this.master);

    this.noise = this.noiseBuffer(2);
    this.applauseBuf = this.applause(3.4);
    this.startAmbience();
    this.startCrowd();
    this.pickVoice();
    this.broadcast.update();
    this.rec.attach(ctx);
    this.rec.load('crowd');
    if (this.venue.amb) this.rec.load(this.venue.amb);
  }

  // ---------------------------------------------------------------- recorded crowd and ambience
  recReady(name) {
    if (!this.ctx) return;
    if (name === this.venue.amb) this.startAmb(name);
    this.applyVenue();
  }

  // How much to scale a recording so it is as loud as the synthesised sound it replaces (so the mix keeps its balance).
  calFor(kind) {
    if (this.cal[kind]) return this.cal[kind];
    const B = this.crowdBufs;
    const pair = { ooh: [B.oohFew, 'ouch_0'], groan: [B.groanFew, 'ouch_0'], cheer: [B.cheerFew, 'cheer_0'], applause: [this.applauseBuf, 'applause_0'] }[kind];
    const a = rms(pair?.[0]), b = rms(this.rec.get(pair?.[1]));
    if (!a || !b) return 1;
    this.cal[kind] = Math.min(4, Math.max(0.05, a / b));
    return this.cal[kind];
  }

  startAmb(name) {
    const buf = this.rec.get(name);
    if (!buf || this.amb?.name === name) return;
    const t = this.ctx.currentTime;
    if (this.amb) { this.amb.gain.gain.setTargetAtTime(0, t, 0.6); this.amb.src.stop(t + 3); }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    [src.loopStart, src.loopEnd] = loopBounds(buf);
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(AMB_GAIN, t, 0.8);
    src.connect(gain).connect(this.env);
    src.start(t + 0.05, src.loopStart + Math.random() * (src.loopEnd - src.loopStart));
    this.amb = { name, src, gain };
  }

  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05);
    if (m && typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
    if (m) this.broadcast.stop(true);
  }

  setQuiet(q) {
    this.quiet = q;
    if (q) this.broadcast.stop(true);
    // menus: music only, no ball sounds from the match behind the menus, no venue sound (owner 2026-12-13)
    if (this.ctx) {
      this.fx.gain.setTargetAtTime(q ? 0 : 1, this.ctx.currentTime, q ? 0.15 : 0.4);
      this.env.gain.setTargetAtTime(q ? 0 : 1, this.ctx.currentTime, q ? 0.15 : 0.6);
    }
  }

  setListener(x, z) { this.listener.x = x; this.listener.z = z; }

  // ---------------------------------------------------------------- buffers
  noiseBuffer(sec) {
    const ctx = this.ctx;
    const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * sec), ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  impulse(sec) {
    const ctx = this.ctx, sr = ctx.sampleRate;
    const n = Math.floor(sr * sec);
    const b = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      // discrete early reflections, then a thin diffuse tail
      for (const [t, g] of [[0.021, 0.5], [0.047, 0.38], [0.069, 0.3], [0.093, 0.22], [0.131, 0.15]]) {
        const i = Math.floor((t + (c ? 0.0035 : 0)) * sr);
        for (let k = 0; k < 40; k++) d[i + k] += (Math.random() * 2 - 1) * g * Math.exp(-k / 9);
      }
      for (let i = 0; i < n; i++) d[i] += (Math.random() * 2 - 1) * 0.12 * Math.exp(-i / (sr * 0.16));
    }
    return b;
  }

  // A small crowd clapping: individual claps summed with human timing.
  applause(sec, people = 16, sr = this.ctx.sampleRate, durMax = 3.0) {
    const ctx = this.ctx;
    const n = Math.floor(sr * sec);
    const b = ctx.createBuffer(2, n, sr);
    const L = b.getChannelData(0), R = b.getChannelData(1);
    for (let p = 0; p < people; p++) {
      const rate = rnd(3.6, 5.4), start = rnd(0, 0.35), dur = rnd(1.6, durMax);
      const tone = rnd(0.35, 0.8), pan = rnd(-0.8, 0.8), vol = rnd(0.5, 1);
      let t = start;
      while (t < start + dur && t < sec - 0.05) {
        const fade = 1 - (t - start) / dur;
        const amp = vol * Math.pow(fade, 0.6) * rnd(0.6, 1);
        const i0 = Math.floor(t * sr);
        let lp = 0;
        for (let k = 0; k < sr * 0.03 && i0 + k < n; k++) {
          const x = (Math.random() * 2 - 1) * Math.exp(-k / (sr * 0.0045));
          lp += (x - lp) * tone;
          const s = (x - lp * 0.6) * amp * 0.18;
          L[i0 + k] += s * (1 - pan) * 0.7;
          R[i0 + k] += s * (1 + pan) * 0.7;
        }
        t += 1 / rate + rnd(-0.03, 0.03);
      }
    }
    return b;
  }

  // ---------------------------------------------------------------- routing helpers
  spatial(x, z) {
    const dx = x - this.listener.x, dz = z - this.listener.z;
    const dist = Math.hypot(dx, dz, 3.5);
    return {
      pan: clamp(dx / 9, -0.85, 0.85),
      gain: clamp(11 / (dist + 4), 0.42, 1.05),
      lp: clamp(16000 - dist * 420, 4200, 16000),
    };
  }

  bus(pan, gain, lp, when, verb = 1) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = gain;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lp;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    g.connect(f).connect(p);
    p.connect(this.fx);
    if (verb > 0) {
      const s = ctx.createGain();
      s.gain.value = verb;
      p.connect(s).connect(this.verbSend);
    }
    return g;
  }

  burst(dest, when, { dur = 0.05, type = 'bandpass', freq = 1500, q = 2, gain = 1, attack = 0.001, decay = 0.03, freqEnd = null }) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, when);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, when + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + attack);
    g.gain.setTargetAtTime(0.0001, when + attack, decay);
    src.connect(f).connect(g).connect(dest);
    src.start(when, Math.random() * 1.5);
    src.stop(when + dur + decay * 6);
  }

  tone(dest, when, { freq = 1000, freqEnd = null, dur = 0.06, type = 'sine', gain = 0.5, attack = 0.001, decay = 0.02 }) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, when);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, when + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + attack);
    g.gain.setTargetAtTime(0.0001, when + attack, decay);
    o.connect(g).connect(dest);
    o.start(when);
    o.stop(when + dur + decay * 6);
  }

  // ---------------------------------------------------------------- game sounds
  // The hollow "pock" of a perforated ball off a composite paddle face.
  pock(x, z, intensity, { soft = false, far = 1, when = 0 } = {}) {
    const ctx = this.ctx;
    const t = (when || ctx.currentTime) + 0.002;
    const sp = this.spatial(x, z);
    const out = this.bus(sp.pan, sp.gain * far, sp.lp * (far < 1 ? 0.35 : 1), t, far < 1 ? 0.6 : 1);
    const k = clamp(intensity, 0.1, 1.2);
    const f0 = (soft ? 980 : 1180) + k * 380 + rnd(-60, 60);
    this.burst(out, t, { type: 'highpass', freq: 3500, q: 0.7, gain: 0.25 * k + 0.05, decay: 0.0015, dur: 0.01 });
    this.burst(out, t, { type: 'bandpass', freq: f0 * 1.05, q: 4.5, gain: 0.95 * k + 0.12, decay: soft ? 0.016 : 0.022, dur: 0.06 });
    this.tone(out, t, { freq: f0, freqEnd: f0 * 0.86, dur: 0.05, gain: 0.32 * k + 0.05, decay: soft ? 0.012 : 0.017 });
    this.tone(out, t, { freq: f0 * 2.31, freqEnd: f0 * 2.1, dur: 0.03, gain: 0.08 * k, decay: 0.008 });
    if (!soft && k > 0.55) this.tone(out, t, { freq: 190, freqEnd: 110, dur: 0.05, gain: 0.25 * (k - 0.4), decay: 0.02 });
  }

  hit(spec, speed, x, z, { attack = false, perfect = false } = {}) {
    if (!this.ctx) return;
    const soft = spec === 'dink' || spec === 'drop' || spec === 'reset' || spec === 'softServe';
    const k = clamp(speed / 20, 0.18, 1.2);
    this.pock(x, z, k, { soft });
    const t = this.ctx.currentTime + 0.002;
    const sp = this.spatial(x, z);
    const out = this.bus(sp.pan, sp.gain, sp.lp, t, 0.6);
    if (soft) {
      // a dink is a short dry tick off the face
      this.burst(out, t, { type: 'bandpass', freq: 4200, q: 6, gain: 0.18, decay: 0.004, dur: 0.015 });
    } else if (spec === 'smash' || attack || speed > 17) {
      // a hard hit cracks, with a body thump behind it
      this.burst(out, t, { type: 'highpass', freq: 2400, q: 0.9, gain: 0.5 * k, decay: 0.006, dur: 0.03 });
      this.tone(out, t, { freq: 140, freqEnd: 70, dur: 0.09, gain: 0.32 * k, decay: 0.03 });
    }
    // a pure, slightly brighter ring on a perfectly timed hit
    if (perfect) this.tone(out, t, { freq: 2350, freqEnd: 2300, dur: 0.08, type: 'triangle', gain: 0.06, decay: 0.04 });
  }

  bounce(impact, x, z) {
    if (!this.ctx || impact < 0.35) return;
    const t = this.ctx.currentTime + 0.002;
    const sp = this.spatial(x, z);
    const out = this.bus(sp.pan, sp.gain, sp.lp, t, 0.7);
    const k = clamp(impact / 9, 0.05, 1);
    const f0 = 560 + k * 220 + rnd(-40, 40);
    this.burst(out, t, { type: 'bandpass', freq: f0 * 1.6, q: 2.2, gain: 0.55 * k + 0.03, decay: 0.012, dur: 0.04 });
    this.tone(out, t, { freq: f0, freqEnd: f0 * 0.75, dur: 0.05, gain: 0.35 * k + 0.02, decay: 0.016 });
    this.burst(out, t, { type: 'lowpass', freq: 380, q: 0.7, gain: 0.3 * k, decay: 0.02, dur: 0.05 });
  }

  // Coin toss: the thumb flick's ring, then clinks as it lands and falls flat.
  coin(flight = 0.9) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.002;
    const out = this.bus(0, 0.7, 9000, t, 0.4);
    const ring = (w, g, d) => {
      for (const f of [3150, 4710, 6890]) this.tone(out, w, { freq: f * rnd(0.98, 1.02), dur: d, type: 'sine', gain: g * (f === 3150 ? 1 : 0.5), decay: d * 0.6 });
    };
    ring(t, 0.16, 0.5);
    [0, 0.09, 0.16, 0.21, 0.25].forEach((dt, i) => {
      const w = t + flight + dt;
      this.burst(out, w, { type: 'bandpass', freq: 5200, q: 4, gain: 0.35 / (i + 1), decay: 0.004, dur: 0.02 });
      ring(w, 0.07 / (i + 1), 0.14);
    });
  }

  net(cord, x, live = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.002;
    if (cord && live) {
      this.lastCord = t;
      this.crowdOoh(0.7, 0.12);
    }
    const sp = this.spatial(x, 0);
    const out = this.bus(sp.pan, sp.gain, sp.lp, t, 0.5);
    if (cord) {
      this.burst(out, t, { type: 'bandpass', freq: 2600, q: 3, gain: 0.5, decay: 0.006, dur: 0.03 });
      this.tone(out, t, { freq: 820, freqEnd: 760, dur: 0.12, type: 'triangle', gain: 0.18, decay: 0.05 });
    }
    this.burst(out, t, { type: 'lowpass', freq: 900, freqEnd: 300, q: 0.8, gain: 0.55, attack: 0.004, decay: 0.05, dur: 0.18 });
    this.burst(out, t + 0.01, { type: 'bandpass', freq: 1800, q: 1.2, gain: 0.16, attack: 0.004, decay: 0.04, dur: 0.15 });
  }

  fence() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.002;
    const out = this.bus(rnd(-0.5, 0.5), 0.55, 12000, t, 1);
    const trem = this.ctx.createGain();
    const lfo = this.ctx.createOscillator();
    const lfoG = this.ctx.createGain();
    lfo.frequency.value = rnd(26, 38);
    lfoG.gain.value = 0.5;
    trem.gain.value = 0.5;
    lfo.connect(lfoG).connect(trem.gain);
    trem.connect(out);
    lfo.start(t);
    lfo.stop(t + 0.7);
    for (const f of [2100, 3500, 5200, 7100]) {
      this.burst(trem, t, { type: 'bandpass', freq: f * rnd(0.95, 1.05), q: 12, gain: 0.5, attack: 0.002, decay: 0.12, dur: 0.6 });
    }
    this.burst(out, t, { type: 'lowpass', freq: 500, q: 0.7, gain: 0.4, decay: 0.03, dur: 0.08 });
  }

  bodyHit() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.002;
    const out = this.bus(0, 0.9, 6000, t, 0.4);
    this.burst(out, t, { type: 'lowpass', freq: 420, q: 0.7, gain: 0.7, decay: 0.03, dur: 0.08 });
    this.tone(out, t, { freq: 150, freqEnd: 90, dur: 0.07, gain: 0.4, decay: 0.03 });
  }

  // Shoe scuff when an athlete brakes hard.
  scuff(x, z, k) {
    if (!this.ctx || this.quiet) return;
    const t = this.ctx.currentTime;
    const sp = this.spatial(x, z);
    const out = this.bus(sp.pan, sp.gain * 0.6, sp.lp, t, 0.3);
    this.burst(out, t, { type: 'bandpass', freq: rnd(2200, 3400), freqEnd: rnd(1500, 2000), q: 1.6, gain: 0.12 * k, attack: 0.01, decay: 0.035, dur: 0.12 });
  }

  // Applause: the small crowd always, the big one scaled by the arena.
  clap(intensity = 1, delay = 0.15) {
    if (!this.ctx || !this.applauseBuf) return;
    const ctx = this.ctx, V = this.venue;
    const k = clamp(intensity, 0.1, 1.4);
    const layer = (buf, gain, hp = 600) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rnd(0.94, 1.06);
      const g = ctx.createGain();
      g.gain.value = gain;
      const f = ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = hp;
      src.connect(f).connect(g);
      g.connect(this.fx);
      g.connect(this.verbSend);
      src.start(ctx.currentTime + delay + rnd(0, 0.05));
    };
    const rec = this.rec.pick('applause');
    if (rec) { layer(rec, k * (0.85 * (0.55 + 0.45 * V.size) + 0.75 * V.many) * this.calFor('applause'), 150); return; }
    layer(this.applauseBuf, k * 0.85 * (0.55 + 0.45 * V.size));
    const big = this.crowdBufs.applause;
    if (big && V.many > 0) layer(big, k * 0.75 * V.many * (k > 0.9 ? 1.15 : 1));
  }

  rallyEnd(reason, kind, winner, shots, res = null) {
    if (!this.ctx) return;
    this.crowdReact(reason, kind, winner, shots, res);
    if (this.quiet) return;
    const r = reason.toUpperCase();
    let say = null;
    if (r === 'OUT') say = 'Out!';
    else if (r.includes('KITCHEN')) say = 'Kitchen!';
    else if (r.includes('TWO-BOUNCE')) say = 'Fault. Two bounce rule.';
    else if (r.includes('FAULT')) say = 'Fault!';
    else if (r === 'ACE') say = 'Ace!';
    if (say) this.speak(say, 1.15, 0);
  }

  // ---------------------------------------------------------------- crowd
  // Crowd voices are rendered once into buffers at a low sample rate (a crowd
  // has little above 5 kHz): each voice is a buzzy source plus breath through
  // two formant resonators, with pitch, loudness and vowel set every 32 samples.
  // make(i) returns { f0, start, dur, q1, q2, breath, pan, gain, ctl(u, t, st) }.
  renderVoices(sec, n, sr, make, loop = 0) {
    const len = Math.floor((sec + loop) * sr);
    const L = new Float32Array(len), R = new Float32Array(len);
    const st = { pitch: 1, amp: 0, f1: 500, f2: 1500, g2: 0.5 };
    const c1 = [0, 0, 0], c2 = [0, 0, 0];
    for (let v = 0; v < n; v++) {
      const V = make(v);
      const i0 = Math.max(0, Math.floor(V.start * sr)), i1 = Math.min(len, Math.floor((V.start + V.dur) * sr));
      if (i1 <= i0) continue;
      const gl = V.gain * (1 - V.pan) * 0.5, gr = V.gain * (1 + V.pan) * 0.5;
      let ph = Math.random(), src = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0, amp = 0;
      for (let i = i0; i < i1; i += 32) {
        V.ctl((i - i0) / (i1 - i0), (i - i0) / sr, st);
        formant(st.f1, V.q1, sr, c1);
        formant(st.f2, V.q2, sr, c2);
        const e = Math.min(i1, i + 32), dA = (st.amp - amp) / (e - i), dp = (V.f0 * st.pitch) / sr, g2 = st.g2;
        for (let k = i; k < e; k++) {
          amp += dA;
          ph += dp;
          if (ph >= 1) ph -= 1;
          src += (2 * ph - 1 - src) * 0.4;
          const x = src + (Math.random() * 2 - 1) * V.breath;
          const y = c1[0] * (x - x2) - c1[1] * y1 - c1[2] * y2;
          const z = c2[0] * (x - x2) - c2[1] * z1 - c2[2] * z2;
          x2 = x1; x1 = x; y2 = y1; y1 = y; z2 = z1; z1 = z;
          const s = (y + z * g2) * amp;
          L[k] += s * gl;
          R[k] += s * gr;
        }
      }
    }
    return this.toBuffer(L, R, sr, Math.floor(loop * sr));
  }

  // Normalise, optionally fold the tail over the start for a seamless loop.
  toBuffer(L, R, sr, fold = 0) {
    const n = L.length - fold;
    for (let k = 0; k < fold; k++) {
      const a = k / fold;
      L[k] = L[k] * a + L[n + k] * (1 - a);
      R[k] = R[k] * a + R[n + k] * (1 - a);
    }
    let peak = 1e-6;
    for (let k = 0; k < n; k++) peak = Math.max(peak, Math.abs(L[k]), Math.abs(R[k]));
    const b = this.ctx.createBuffer(2, n, sr);
    const s = 0.9 / peak, l = b.getChannelData(0), r = b.getChannelData(1);
    for (let k = 0; k < n; k++) { l[k] = L[k] * s; r[k] = R[k] * s; }
    return b;
  }

  // One crowd member: male or female, a random seat.
  crowdVoice(fem, male, start, dur, extra) {
    const f = Math.random() < 0.45;
    return { f0: f ? rnd(...fem) : rnd(...male), fs: f ? 1.12 : 1, start, dur, q1: 4.5, q2: 6, breath: 0.3, pan: rnd(-0.85, 0.85), gain: rnd(0.55, 1), ...extra };
  }

  // "Ooh": pitch rises then falls on an oo/oh vowel.
  oohVoices(n) {
    return this.renderVoices(1.9, n, 16000, () => {
      const V = this.crowdVoice([190, 260], [105, 150], rnd(0, 0.16), rnd(0.9, 1.5));
      const f1 = rnd(330, 400) * V.fs, f2 = rnd(700, 860) * V.fs, lift = rnd(0.2, 0.35);
      V.ctl = (u, t, st) => {
        st.pitch = 1 + lift * Math.sin(Math.PI * Math.min(1, u * 1.4)) - 0.2 * u;
        st.amp = u < 0.22 ? u / 0.22 : Math.pow((1 - u) / 0.78, 1.5);
        st.f1 = f1 * (1 + 0.1 * u); st.f2 = f2; st.g2 = 0.45;
      };
      return V;
    });
  }

  // "Aww": a falling groan on an open vowel.
  groanVoices(n) {
    return this.renderVoices(2, n, 16000, () => {
      const V = this.crowdVoice([180, 240], [95, 140], rnd(0, 0.2), rnd(1.0, 1.7), { breath: 0.38 });
      const f1 = rnd(600, 720) * V.fs, f2 = rnd(980, 1150) * V.fs, fall = rnd(0.3, 0.45);
      V.ctl = (u, t, st) => {
        st.pitch = 1.1 - fall * u;
        st.amp = u < 0.12 ? u / 0.12 : Math.pow((1 - u) / 0.88, 1.2);
        st.f1 = f1 * (1 - 0.15 * u); st.f2 = f2 * (1 - 0.1 * u); st.g2 = 0.5;
      };
      return V;
    });
  }

  // Cheering: shouted "yeah" and "woo", noisy and high.
  cheerVoices(n) {
    return this.renderVoices(2.8, n, 16000, () => {
      const woo = Math.random() < 0.4;
      const V = this.crowdVoice([300, 430], [170, 260], rnd(0, 0.35), rnd(1.3, 2.4), { breath: rnd(0.5, 0.9), q1: 3.5, q2: 5 });
      const f1 = (woo ? rnd(360, 430) : rnd(700, 820)) * V.fs, f2 = (woo ? rnd(850, 1000) : rnd(1600, 1850)) * V.fs;
      const lift = woo ? rnd(0.35, 0.55) : rnd(0.12, 0.25);
      V.ctl = (u, t, st) => {
        st.pitch = 1 + lift * Math.sin(Math.PI * Math.min(1, u * 1.2));
        st.amp = u < 0.08 ? u / 0.08 : u < 0.55 ? 1 : Math.pow((1 - u) / 0.45, 1.3);
        st.f1 = f1; st.f2 = f2; st.g2 = woo ? 0.35 : 0.6;
      };
      return V;
    });
  }

  startCrowd() {
    const ctx = this.ctx;
    this.crowdIn = ctx.createGain();
    this.crowdLp = ctx.createBiquadFilter();
    this.crowdLp.type = 'lowpass';
    this.crowdLp.frequency.value = 5200;
    this.crowdIn.connect(this.crowdLp).connect(this.fx);
    const cv = ctx.createGain();
    cv.gain.value = 0.35;
    this.crowdLp.connect(cv).connect(this.verbSend);
    // indoor hall: a dense 1.6 s tail, fed from everything on the effects bus
    this.hall = ctx.createConvolver();
    const sr = ctx.sampleRate, hn = Math.floor(sr * 1.6), hb = ctx.createBuffer(2, hn, sr);
    for (let c = 0; c < 2; c++) {
      const d = hb.getChannelData(c);
      for (let i = 0; i < hn; i++) d[i] = (Math.random() * 2 - 1) * 0.3 * Math.exp(-i / (sr * 0.38)) * Math.min(1, i / (sr * 0.012));
    }
    this.hall.buffer = hb;
    this.hallSend = ctx.createGain();
    this.hallSend.gain.value = 0;
    this.fx.connect(this.hallSend).connect(this.hall).connect(this.master);
    // No murmur bed: the owner found the constant crowd murmur unpleasant (2026-12-13). The crowd is silent until it
    // reacts to a point (ooh, cheer, applause).
    // rendering takes a few ms per buffer, so it is spread over frames (see update)
    const B = this.crowdBufs;
    this.crowdJobs = [
      () => { B.oohFew = this.oohVoices(5); },
      () => { B.groanFew = this.groanVoices(5); },
      () => { B.cheerFew = this.cheerVoices(6); },
      () => { B.applause = this.applause(4.4, 46, 22050, 3.8); },
      () => { B.oohMany = this.oohVoices(16); },
      () => { B.groanMany = this.groanVoices(16); },
      () => { B.cheerMany = this.cheerVoices(20); },
    ];
    this.applyVenue();
  }

  // Called every frame with the current arena; cheap when unchanged.
  setVenue(id) {
    if (!id || id === this.venueId) return;
    this.venueId = id;
    this.venue = VENUES[id] || VENUES.park;
    if (this.ctx && this.venue.amb) { this.rec.load(this.venue.amb); this.startAmb(this.venue.amb); }
    this.applyVenue();
    if (this.broadcast.director) this.broadcast.director.cfg.venueLevel = this.venue.level;
  }

  applyVenue() {
    if (!this.ctx || !this.hallSend) return;
    const V = this.venue, t = this.ctx.currentTime;
    this.hallSend.gain.setTargetAtTime(V.hall * 0.5, t, 0.3);
    this.crowdLp.frequency.setTargetAtTime(V.hall > 0.3 ? 3800 : 5200, t, 0.3);
    if (this.windG) {
      const synth = this.amb ? 0 : 1; // a recorded venue loop takes over from the synthesised wind and hum
      this.windG.gain.setTargetAtTime(0.035 * V.wind * synth, t, 0.5);
      this.windLfo.gain.setTargetAtTime(0.02 * V.wind * synth, t, 0.5);
      this.humG?.gain.setTargetAtTime(0.05 * synth, t, 0.5);
    }
  }

  // The bed's loudness relative to between-point chatter, and how open it sounds.
  setBed() { /* the murmur bed is gone (2026-12-13); kept so callers need not change */ }

  // Play one reaction (ooh, groan, cheer) from the few-voices and big-crowd layers.
  crowdSay(kind, k, delay = 0) {
    const ctx = this.ctx, V = this.venue, B = this.crowdBufs;
    const play = (buf, gain) => {
      if (!buf || gain < 0.01) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rnd(0.94, 1.06);
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(g).connect(this.crowdIn);
      src.start(ctx.currentTime + delay + rnd(0, 0.04));
    };
    const lvl = kind === 'cheer' ? 0.5 : 0.42;
    const rec = this.rec.pick(kind === 'cheer' ? 'cheer' : kind === 'babble' ? '' : 'ouch');
    if (rec) play(rec, k * lvl * (0.5 + 0.5 * V.size + 1.1 * V.many) * this.calFor(kind)); // a real crowd, as loud as the two layers it replaces
    else {
      play(B[kind + 'Few'], k * lvl * (0.5 + 0.5 * V.size));
      play(B[kind + 'Many'], k * lvl * 1.1 * V.many);
    }
    if (kind === 'cheer' && k > 0.75 && V.many > 0.2) {
      for (let i = 0, n = 1 + ((Math.random() * (1 + 2 * V.many)) | 0); i < n; i++) this.whistle(delay + rnd(0.2, 0.9), k * 0.05 * V.many);
    }
  }

  // A two-finger whistle somewhere in the stands.
  whistle(delay, gain) {
    const t = this.ctx.currentTime + delay;
    const out = this.bus(rnd(-0.8, 0.8), gain, 7000, t, 0.8);
    const f = rnd(2300, 2900);
    this.tone(out, t, { freq: f * 0.7, freqEnd: f, dur: 0.18, gain: 1, attack: 0.03, decay: 0.12 });
    if (Math.random() < 0.5) this.tone(out, t + 0.32, { freq: f * 0.75, freqEnd: f * 0.55, dur: 0.35, gain: 0.8, attack: 0.03, decay: 0.14 });
  }

  crowdOoh(k, delay = 0) {
    if (!this.ctx || this.ctx.currentTime - this.lastOoh < 2.5) return;
    this.lastOoh = this.ctx.currentTime;
    this.crowdSay('ooh', k, delay);
  }

  // Each shot: the crowd hushes for the serve, then murmurs as a rally gets long.
  rallyShot(n) {
    if (!this.ctx) return;
    if (n <= 1) this.setBed(0.3, 0.35);
    else if (n >= 6) this.setBed(Math.min(1.35, 0.3 + 0.075 * (n - 5)), 1.0);
  }

  // A bounce while the ball is live: remember how close it was to a line, and
  // "ooh" a ball that clips the line.
  lineBall(x, z, out) {
    if (!this.ctx) return;
    const ax = Math.abs(x), az = Math.abs(z);
    let d = 9;
    if (az < COURT.halfL + 0.3) d = Math.min(d, Math.abs(ax - COURT.halfW));
    if (ax < COURT.halfW + 0.3) d = Math.min(d, Math.abs(az - COURT.halfL));
    this.lastLine = { t: this.ctx.currentTime, d, out };
    if (!out && d < COURT.lineW) this.crowdOoh(0.5, 0.1);
  }

  crowdReact(reason, kind, winner, shots, res) {
    const r = String(reason).toUpperCase();
    const home = winner === 'near' ? 1 : 0.8;
    const now = this.ctx.currentTime;
    const line = this.lastLine && now - this.lastLine.t < 0.6 ? this.lastLine : null;
    const len = Math.min(shots, 30);
    this.setBed(1, 1.2, 1.6);
    if (res?.matchWon) {
      this.crowdSay('cheer', 1.25, 0.05);
      this.clap(1.3, 0.2);
      this.clap(1.0, 1.9);
      return;
    }
    if (res?.gameWon) {
      this.crowdSay('cheer', 0.95 * home, 0.05);
      this.clap(1.05 * home, 0.2);
      return;
    }
    if (kind === 'winner' || shots >= 9) {
      const k = (kind === 'winner' ? 0.55 : 0.35) + len * 0.028;
      this.clap(k * home);
      if (shots >= 12 || (kind === 'winner' && shots >= 5)) this.crowdSay('cheer', Math.min(1.1, k * 0.85) * home, 0.08);
      else if (shots >= 9) this.crowdSay('ooh', 0.5, 0.02);
      return;
    }
    const nearMiss = (r === 'OUT' || r.includes('SERVE OUT')) && line && line.out && line.d < 0.15;
    if (nearMiss || (r === 'NET' && now - this.lastCord < 1.2)) {
      this.lastOoh = now;
      this.crowdSay('ooh', 0.85, 0.03);
      this.clap(0.22, 0.9);
      return;
    }
    if (kind === 'error' || kind === 'fault') {
      this.crowdSay('groan', winner === 'near' ? 0.5 : 0.75, 0.12);
      this.clap(0.2, 0.8);
      return;
    }
    this.clap(0.28);
  }

  // ---------------------------------------------------------------- voice
  pickVoice() {
    if (typeof speechSynthesis === 'undefined') return;
    const choose = () => {
      const vs = speechSynthesis.getVoices().filter((v) => /^en[-_]/i.test(v.lang));
      const pref = ['Samantha', 'Daniel', 'Google US English', 'Alex', 'Karen', 'Moira', 'Microsoft Aria', 'Microsoft Guy'];
      let v = null;
      for (const p of pref) { v = vs.find((x) => x.name.includes(p)); if (v) break; }
      this.voiceObj = v || vs[0] || null;
    };
    choose();
    speechSynthesis.onvoiceschanged = choose;
  }

  speak(text, rate = 1.05, delay = 0, pitch = 1) {
    if (!this.voice || this.muted || this.quiet || typeof speechSynthesis === 'undefined') return;
    const go = () => {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      if (this.voiceObj) u.voice = this.voiceObj;
      u.rate = rate;
      u.pitch = pitch;
      u.volume = 0.85;
      speechSynthesis.speak(u);
    };
    if (delay > 0) setTimeout(go, delay * 1000); else go();
  }

  // The server calls the score (their own first) just before serving; each
  // player has their own pitch.
  callScore(callout, server = 'far') {
    if (this.broadcast.scoreCall(callout, String(callout).split('-').length > 2)) return;
    const parts = callout.split(/[^0-9]+/).filter(Boolean).map(Number);
    if (parts.length < 2 || parts.length > 3) return;
    // singles: "four, two"; doubles adds the server number: "four, two, one"
    const w = parts.map((n) => NUM[n] || String(n));
    this.speak(w.join(', '), 1.05, 0.1, server === 'near' ? 0.88 : 1.12);
  }

  // ---------------------------------------------------------------- broadcast
  // The umpire and the commentators (src/broadcast). The game reports; the broadcast decides what is said.
  matchStart({ seed, names, local } = {}) {
    // main gives the scoreboard's full names for the match it is starting (used once, so an online match after it
    // falls back to the game's own names)
    const full = this.broadcast.voiceNames;
    this.broadcast.voiceNames = null;
    this.broadcast.beginMatch({ seed, names: full || names, local, venueLevel: this.venue.level ?? 1 });
  }

  pointFact(fact) { this.broadcast.onFact(fact); }

  rallyStart() { this.broadcast.rallyStart(); }

  // The umpire's call: the recorded lines when they are in, the browser's voice (the old way) otherwise.
  umpire(spoken, cues = null) {
    let said = false;
    if (cues?.length) for (const c of cues) said = this.broadcast.umpire(c.ev, { team: c.team, side: c.side, you: c.you }) || said;
    if (!said && spoken && !this.broadcast.ready('umpire')) this.speak(spoken, 1.0, 0.05, 0.92);
  }

  // Paddles tapped together at the net after the match.
  paddleTap() {
    if (!this.ctx) return;
    this.pock(0, 0, 0.3, { soft: true });
  }

  // ---------------------------------------------------------------- ambience
  startAmbience() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    const g = ctx.createGain();
    g.gain.value = 0.035;
    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    lfo.frequency.value = 0.07;
    lfoG.gain.value = 0.02;
    lfo.connect(lfoG).connect(g.gain);
    this.windG = g;
    this.windLfo = lfoG;
    src.connect(lp).connect(g).connect(this.env);
    src.start();
    lfo.start();
    // distant traffic hum
    const hum = ctx.createBufferSource();
    hum.buffer = this.noise;
    hum.loop = true;
    const hf = ctx.createBiquadFilter();
    hf.type = 'lowpass';
    hf.frequency.value = 140;
    const hg = ctx.createGain();
    hg.gain.value = 0.05;
    this.humG = hg;
    hum.connect(hf).connect(hg).connect(this.env);
    hum.start(0, 0.7);
  }

  bird() {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + 0.05;
    const out = this.bus(rnd(-0.9, 0.9), rnd(0.02, 0.05), 12000, t0, 0.3);
    const n = 2 + ((Math.random() * 4) | 0);
    const base = rnd(2600, 4200);
    const style = Math.random();
    for (let i = 0; i < n; i++) {
      const t = t0 + i * rnd(0.09, 0.16);
      const f = base * rnd(0.92, 1.08);
      if (style < 0.5) this.tone(out, t, { freq: f, freqEnd: f * 1.45, dur: 0.07, gain: 0.6, attack: 0.008, decay: 0.025 });
      else this.tone(out, t, { freq: f * 1.3, freqEnd: f * 0.8, dur: 0.09, gain: 0.6, attack: 0.006, decay: 0.03 });
    }
  }

  update(dt) {
    if (!this.ctx) return;
    this.broadcast.update();
    if (this.crowdJobs.length) this.crowdJobs.shift()();
    if (this.muted) return;
    this.nextBird -= dt;
    if (this.nextBird <= 0) {
      if (this.venue.birds && !this.amb) this.bird();
      this.nextBird = rnd(4, 13);
    }
    // rallies on the neighbouring courts
    const r = this.nextRally;
    r.t -= dt;
    if (r.t <= 0 && !this.venue.courts) r.t = 2;
    else if (r.t <= 0) {
      if (r.left <= 0) {
        r.side = Math.random() < 0.5 ? -1 : 1;
        r.left = 3 + ((Math.random() * 12) | 0);
        r.gap = rnd(0.85, 1.5);
        r.z = rnd(-4, 4);
      }
      const x = r.side * 14.7 + rnd(-1.5, 1.5);
      const z = r.left % 2 ? r.z + 6 : r.z - 6;
      this.pock(x, z, rnd(0.25, 0.7), { soft: Math.random() < 0.5, far: rnd(0.35, 0.55) });
      if (Math.random() < 0.6) {
        const bt = this.ctx.currentTime + r.gap * rnd(0.35, 0.55);
        const sp = this.spatial(x, -z * 0.5);
        const out = this.bus(sp.pan, sp.gain * 0.25, 2500, bt, 0.4);
        this.tone(out, bt, { freq: 620, freqEnd: 480, dur: 0.04, gain: 0.25, decay: 0.012 });
      }
      r.left--;
      r.t = r.left > 0 ? r.gap * rnd(0.8, 1.25) : rnd(3, 9);
    }
  }
}
