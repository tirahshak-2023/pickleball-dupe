// Procedural sound: every effect is synthesised with WebAudio, no samples.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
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

    // short outdoor slap-back off the fences and windscreens
    this.verb = ctx.createConvolver();
    this.verb.buffer = this.impulse(0.9);
    this.verbSend = ctx.createGain();
    this.verbSend.gain.value = 0.22;
    this.verbSend.connect(this.verb).connect(this.master);

    this.noise = this.noiseBuffer(2);
    this.applauseBuf = this.applause(3.4);
    this.startAmbience();
    this.pickVoice();
  }

  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05);
    if (m && typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  }

  setQuiet(q) {
    this.quiet = q;
    if (this.ctx) this.fx.gain.setTargetAtTime(q ? 0.35 : 1, this.ctx.currentTime, 0.2);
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
  applause(sec) {
    const ctx = this.ctx, sr = ctx.sampleRate;
    const n = Math.floor(sr * sec);
    const b = ctx.createBuffer(2, n, sr);
    const L = b.getChannelData(0), R = b.getChannelData(1);
    const people = 16;
    for (let p = 0; p < people; p++) {
      const rate = rnd(3.6, 5.4), start = rnd(0, 0.35), dur = rnd(1.6, 3.0);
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

  hit(spec, speed, x, z) {
    if (!this.ctx) return;
    const soft = spec === 'dink' || spec === 'drop' || spec === 'reset' || spec === 'softServe';
    this.pock(x, z, clamp(speed / 20, 0.18, 1.2), { soft });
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

  net(cord, x) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.002;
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

  clap(intensity = 1) {
    if (!this.ctx || !this.applauseBuf) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.applauseBuf;
    src.playbackRate.value = rnd(0.94, 1.06);
    const g = ctx.createGain();
    g.gain.value = clamp(intensity, 0.1, 1.2) * 0.85;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 600;
    src.connect(f).connect(g);
    g.connect(this.fx);
    g.connect(this.verbSend);
    src.start(ctx.currentTime + 0.15);
  }

  rallyEnd(reason, kind, winner, shots) {
    if (!this.ctx) return;
    if (kind === 'winner' || shots >= 9) {
      const k = (kind === 'winner' ? 0.55 : 0.35) + Math.min(shots, 24) * 0.025;
      this.clap(winner === 'near' ? k : k * 0.7);
    }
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
    const parts = callout.split(/[^0-9]+/).filter(Boolean).map(Number);
    if (parts.length !== 2) return;
    const w = parts.map((n) => NUM[n] || String(n));
    this.speak(`${w[0]}, ${w[1]}`, 1.05, 0.1, server === 'near' ? 0.88 : 1.12);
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
    src.connect(lp).connect(g).connect(this.master);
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
    hum.connect(hf).connect(hg).connect(this.master);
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
    if (!this.ctx || this.muted) return;
    this.nextBird -= dt;
    if (this.nextBird <= 0) {
      this.bird();
      this.nextBird = rnd(4, 13);
    }
    // rallies on the neighbouring courts
    const r = this.nextRally;
    r.t -= dt;
    if (r.t <= 0) {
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
