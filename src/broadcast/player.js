// The broadcast on the speakers: the umpire and the two commentators, spliced from recorded clips (the pickleball-heroes
// Kokoro render plus this game's names and toss lines), through WebAudio. The director decides what is said; this
// plays it on time, ducks the crowd and the music under it, and goes quiet the moment a serve is struck (rallies are
// silent). Voice packs load on demand (audio/voice/<voice>.js, one script each, so file:// works); until a pack is
// in, the player says it cannot speak and the game keeps its older calls. A pack holds one small MP3 per clip: only
// the clips about to be said are decoded (a few ms each), and a small cache keeps the recent ones, so a match holds a
// few MB of audio in memory instead of hundreds.
import { Director } from './director.js';
import { VOICES } from './extra.js';
import { scoreCallWords, partKey, nameParts, JOIN_GAP } from './text.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const db = (d) => 10 ** (d / 20);
export const VOICE_VOLUME = { low: 0.55, normal: 0.85, high: 1.15 };
const CACHE_MAX = 160; // decoded clips kept per voice (about 1.5 s each: some 20 MB at 48 kHz across four voices)
const bytesOf = (b64) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; };

export class Broadcast {
  constructor(sound) {
    this.sound = sound;
    this.settings = { umpire: true, commentary: true, pair: 'a', umpires: 'us', volume: 'normal' };
    this.packs = {}; // voice -> { clips, delay, cache, pend } once open; 'loading' / 'waiting' / 'decoding' / 'failed' before
    this.director = null;
    this.match = null;
    this.active = []; // { src, gain, who, end }
    this.onCaption = null; // (who, text) for subtitles
    this.base = 'audio/voice/';
    this.log = []; // the last lines started: { at, who, text } (for the walks and debugging)
  }

  get ctx() { return this.sound.ctx; }

  // ---- voices ------------------------------------------------------------------------------------------------------
  voiceFor(who) {
    if (who === 'umpire') {
      const u = VOICES.umpires[this.settings.umpires] || VOICES.umpires.us;
      return this.director?.umpireWoman ? u.woman : u.man;
    }
    const p = VOICES.pairs[this.settings.pair] || VOICES.pairs.a;
    return p[who];
  }

  wanted() {
    const p = VOICES.pairs[this.settings.pair] || VOICES.pairs.a, u = VOICES.umpires[this.settings.umpires] || VOICES.umpires.us;
    const list = [];
    if (this.settings.umpire) list.push(u.man, u.woman);
    if (this.settings.commentary) list.push(p.play, p.colour);
    return list;
  }

  // Starts loading the packs the current settings need (umpires first: they are small and speak first).
  preload() {
    if (typeof document === 'undefined') return;
    for (const v of this.wanted()) this.load(v);
  }

  load(voice) {
    if (this.packs[voice]) return;
    this.packs[voice] = 'loading';
    const done = () => {
      const data = typeof window !== 'undefined' && window.PBVoice?.[voice];
      if (!data || !this.ctx) { this.packs[voice] = data ? 'waiting' : 'failed'; if (data) this.pendingDecode = true; return; }
      this.decode(voice, data);
    };
    if (typeof window !== 'undefined' && window.PBVoice?.[voice]) { done(); return; }
    const s = document.createElement('script');
    s.src = `${this.base}${voice}.js`;
    s.async = true;
    s.onload = done;
    s.onerror = () => { this.packs[voice] = 'failed'; };
    document.head.appendChild(s);
  }

  // Opens a pack: measures the decoder's delay on the click clip (every clip is encoded the same way).
  decode(voice, data) {
    this.packs[voice] = 'decoding';
    const ok = (buf) => {
      const ch = buf.getChannelData(0), sr = buf.sampleRate, lim = Math.min(ch.length, Math.round(sr * (data.click + 0.2)));
      let at = 0, best = 0;
      for (let i = 0; i < lim; i++) { const a = Math.abs(ch[i]); if (a > best) { best = a; at = i; } }
      this.packs[voice] = { clips: data.clips, delay: at / sr - data.click, cache: new Map(), pend: new Map() };
    };
    this.decodeBytes(bytesOf(data.clickMp3)).then(ok, () => { this.packs[voice] = 'failed'; });
  }

  decodeBytes(bytes) {
    return new Promise((ok, fail) => {
      const p = this.ctx.decodeAudioData(bytes, ok, fail);
      if (p && p.then) p.then(ok, fail);
    });
  }

  // A clip's decoded audio: at once from the cache, or a promise (decoded now and cached; the oldest is dropped).
  clip(p, key) {
    const hit = p.cache.get(key);
    if (hit) { p.cache.delete(key); p.cache.set(key, hit); return hit; }
    if (!p.pend.has(key)) {
      p.pend.set(key, this.decodeBytes(bytesOf(p.clips[key][1])).then((buf) => {
        p.pend.delete(key);
        p.cache.set(key, buf);
        while (p.cache.size > CACHE_MAX) p.cache.delete(p.cache.keys().next().value);
        return buf;
      }, (e) => { p.pend.delete(key); throw e; }));
    }
    return p.pend.get(key);
  }

  // Decodes ahead what a match will surely say (the players' names), so the first lines are not late.
  warm(keys) {
    for (const who of ['umpire', 'play', 'colour']) {
      const p = this.pack(this.voiceFor(who));
      if (p) for (const k of keys) if (p.clips[k]) this.clip(p, k).catch?.(() => {});
    }
  }

  // The audio context exists only after a press: packs that arrived before it are decoded now.
  update() {
    if (!this.pendingDecode || !this.ctx) return;
    this.pendingDecode = false;
    for (const [v, st] of Object.entries(this.packs)) if (st === 'waiting') this.decode(v, window.PBVoice[v]);
  }

  pack(voice) { const p = this.packs[voice]; return p && typeof p === 'object' ? p : null; }
  ready(who) { return !!this.pack(this.voiceFor(who)); }
  has(who, key) { const p = this.pack(this.voiceFor(who)); return !!p && !!p.clips[key]; }
  dur(who, key) { const p = this.pack(this.voiceFor(who)); const e = p?.clips[key]; return e ? e[0] : null; }

  // ---- the match ---------------------------------------------------------------------------------------------------
  // names: display names [near, far]; venueLevel 0..7 (the crowd's size).
  beginMatch({ seed = 1, names = ['', ''], venueLevel = 0, local = 0 } = {}) {
    this.stop(true);
    this.match = { names };
    this.director = new Director({
      seed, venueLevel, supported: local, names: names.map((n) => nameParts(n)),
      has: (who, key) => this.has(who, key), dur: (who, key) => this.dur(who, key),
    });
    this.preload();
    this.warm(this.director.cfg.names.flat().filter((x) => x && x.slot).map((x) => x.key));
  }

  endMatch() { this.director = null; this.match = null; }

  allowed(who) {
    if (this.sound.muted || this.sound.quiet || !this.ctx) return false;
    return who === 'umpire' ? this.settings.umpire : this.settings.commentary;
  }

  // A fact from facts.js: the director's cues, scheduled from now. Returns the cues (for tests and logs).
  onFact(fact) {
    if (!this.director) return null;
    const cues = this.director.onFact(fact);
    if (!this.ctx) return cues;
    let t0 = this.ctx.currentTime + 0.05;
    // the match start follows the umpire's last toss line ("... to serve. Play.") rather than talking over it
    if (fact.kind === 'start') t0 = Math.max(t0, this.busyUntil('umpire') + 0.2);
    for (const q of cues.speech) {
      if (!this.allowed(q.who)) continue;
      // the match start has little time: a line that would still be going at the first score call is not started
      if (fact.kind === 'start' && t0 + q.start + q.dur > this.ctx.currentTime + fact.gap - 1.2) continue;
      this.play(q.who, q.parts, t0 + q.start, q.text, q);
    }
    return cues;
  }

  // The umpire's score call, said when the server is ready: "Three, two, one."
  scoreCall(callout, doubles) {
    if (!this.allowed('umpire') || !this.ready('umpire')) return false;
    const n = String(callout).split(/[^0-9]+/).filter(Boolean).map(Number);
    if (n.length < 2) return false;
    const words = scoreCallWords(doubles && n.length > 2, n[0], n[1], n[2] ?? 0);
    const parts = words.map((w) => ({ slot: true, text: w.word, key: partKey(w.word, true, w.style) }));
    if (!parts.every((p) => this.has('umpire', p.key))) return false;
    this.fadeOut((a) => a.who !== 'umpire', 0.12); // the commentators stop for the call
    const at = Math.max(this.ctx.currentTime + 0.05, this.busyUntil('umpire'));
    this.play('umpire', parts, at, words.map((w) => w.word).join(', '));
    return true;
  }

  // One of the umpire's event lines (the toss, breaks, retirement): ev is a key of UMPIRE_EXTRA or an umpire event;
  // team: the display name ('' or null when none); you: the line speaks to the person on this screen.
  umpire(ev, { team = null, side = null, you = false } = {}) {
    if (ev === 'time_in') this.fadeOut((a) => a.who !== 'umpire', 0.2); // a break that ends early takes its unsaid lines with it
    if (!this.allowed('umpire') || !this.ready('umpire') || !this.director) return false;
    // the match's voice names (given names from the scoreboard) first, the game's display name otherwise
    const known = side === 'near' || side === 'far' ? this.director.cfg.names[side === 'near' ? 0 : 1] : null;
    const s = { team: known || nameParts(team) };
    const keys = you ? [`${ev}_you`, ev, `${ev}_anon`] : [ev, `${ev}_anon`];
    for (const k of keys) {
      const line = this.director.umpireLine(k, s, { event: true, index: 0 });
      if (!line) continue;
      const at = Math.max(this.ctx.currentTime + 0.05, this.busyUntil('umpire'));
      this.play('umpire', line.parts, at, line.parts.map((p) => p.text).join(''));
      return true;
    }
    return false;
  }

  // A serve is struck: the rally is silent (the umpire's score call, already under way, finishes).
  rallyStart() { this.fadeOut((a) => a.who !== 'umpire', 0.18); }

  busyUntil(who) {
    let t = 0;
    for (const a of this.active) if (a.who === who) t = Math.max(t, a.end + 0.08);
    return t;
  }

  // Splice the parts into one buffer and start it at time `at`. A line counts as under way from the moment it is
  // planned (so the next line waits for it); if a clip still has to be decoded it starts a few ms late, never early.
  play(who, parts, at, text, cue = null) {
    const p = this.pack(this.voiceFor(who));
    if (!p || !parts.length) return false;
    if (!parts.every((part) => p.clips[part.key])) return false; // a line with a missing piece is not spoken at all
    const est = parts.reduce((t, part) => t + p.clips[part.key][0], 0) + JOIN_GAP * (parts.length - 1);
    const a = { src: null, gain: null, who, at, end: at + est, gone: false };
    this.active.push(a);
    this.log.push({ at: +at.toFixed(2), who, text });
    if (this.log.length > 200) this.log.shift();
    this.duck(at, a.end, who, cue);
    if (this.onCaption) {
      const delay = Math.max(0, (at - this.ctx.currentTime) * 1000);
      a.timer = setTimeout(() => { if (this.active.includes(a)) this.onCaption?.(who, text, est); }, delay);
    }
    const got = parts.map((part) => this.clip(p, part.key));
    const go = (bufs) => { if (!a.gone) this.start(a, p, parts, bufs); };
    if (got.every((g) => g && typeof g.then !== 'function')) go(got);
    else Promise.all(got).then(go, () => { this.active = this.active.filter((x) => x !== a); });
    return true;
  }

  start(a, p, parts, bufs) {
    const sr = bufs[0].sampleRate, gap = Math.round(JOIN_GAP * sr), fade = Math.round(0.004 * sr), lead = Math.max(0, Math.round(p.delay * sr));
    const spans = bufs.map((buf, i) => { const d = buf.getChannelData(0), s = Math.min(lead, d.length); return [d, s, Math.min(Math.round(p.clips[parts[i].key][0] * sr), d.length - s)]; });
    const n = spans.reduce((t, [, , len], i) => t + len + (i ? gap : 0), 0);
    if (n <= 0) { this.active = this.active.filter((x) => x !== a); return; }
    const out = this.ctx.createBuffer(1, n, sr), d = out.getChannelData(0);
    let o = 0;
    spans.forEach(([src0, s, len], i) => {
      if (i) o += gap;
      for (let k = 0; k < len; k++) {
        const g = k < fade ? k / fade : k > len - fade ? (len - k) / fade : 1; // a few ms of fade at each join: no clicks
        d[o + k] = src0[s + k] * g;
      }
      o += len;
    });
    const src = this.ctx.createBufferSource();
    src.buffer = out;
    const g = this.ctx.createGain();
    g.gain.value = (VOICE_VOLUME[this.settings.volume] ?? 0.85) * (a.who === 'umpire' ? 1 : 0.92);
    src.connect(g).connect(this.bus());
    const at = Math.max(a.at, this.ctx.currentTime + 0.01);
    src.start(at);
    Object.assign(a, { src, gain: g, at, end: at + out.duration });
    src.onended = () => { this.active = this.active.filter((x) => x !== a); };
  }

  bus() {
    if (!this.out) {
      this.out = this.ctx.createGain();
      this.out.gain.value = 1;
      this.out.connect(this.sound.master);
    }
    return this.out;
  }

  // The crowd (and the music) dip under a voice: -6 dB under commentary, -3 dB under the umpire.
  duck(at, end, who, cue) {
    const g = this.sound.crowdIn?.gain;
    const depth = db(cue?.duckCrowdDb ?? (who === 'umpire' ? -3 : -6));
    if (g) {
      g.setTargetAtTime(depth, at - 0.05, 0.08);
      g.setTargetAtTime(1, end + 0.1, 0.45);
    }
    this.sound.music?.duck?.(at - this.ctx.currentTime, end - at, cue?.duckMusicDb ?? -8);
  }

  fadeOut(which, tc = 0.15) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const a of this.active) {
      if (!which(a)) continue;
      a.gone = true;
      if (!a.src) { clearTimeout(a.timer); continue; } // still decoding: it will not start
      if (a.at > now + 0.02) { try { a.src.stop(); } catch (e) { /* not started */ } clearTimeout(a.timer); continue; }
      a.gain.gain.setTargetAtTime(0, now, tc / 3);
      try { a.src.stop(now + tc * 1.5); } catch (e) { /* already stopped */ }
      clearTimeout(a.timer);
    }
    this.active = this.active.filter((a) => !which(a));
    // the dips planned for lines that will not be said go too
    const g = this.sound.crowdIn?.gain;
    if (g && !this.active.length) { g.cancelScheduledValues(now); g.setTargetAtTime(1, now, 0.3); }
  }

  stop(all = true) { this.fadeOut(all ? () => true : (a) => a.who !== 'umpire', 0.08); }

  // A short exchange in the chosen pair's voices, for Settings ("Hear them").
  sample() {
    if (!this.ctx) return false;
    const saved = this.director;
    if (!saved) this.director = new Director({ seed: 7, has: (w, k) => this.has(w, k), dur: (w, k) => this.dur(w, k) });
    this.preload();
    if (!this.ready('play') || !this.ready('colour')) { if (!saved) this.director = null; return false; }
    this.stop(true);
    const fact = {
      kind: 'point', winner: 0, loser: 1, rule: 'R-FLT-3', rallyHits: 22, winShot: 'drop', before: [7, 7], after: [8, 7], games: [0, 0],
      serverBefore: 0, serverAfter: 0, serverNumber: 1, doubles: false, target: 11, gamesToWin: 1, gameNo: 1, sideOut: false, gameEnded: false,
      matchEnded: false, ace: false, erne: false, atp: false, nextCall: null, gap: 9,
    };
    const d = new Director({ seed: (Date.now() & 0xffff) + 1, has: (w, k) => this.has(w, k), dur: (w, k) => this.dur(w, k) });
    d.budget = 10;
    const cues = d.onFact(fact);
    const t0 = this.ctx.currentTime + 0.1;
    let said = false;
    for (const q of cues.speech) if (q.who !== 'umpire') said = this.play(q.who, q.parts, t0 + q.start - (cues.speech.find((x) => x.who !== 'umpire')?.start ?? 0), q.text, q) || said;
    if (!saved) this.director = null;
    return said;
  }
}
