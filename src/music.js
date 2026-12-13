// Music by screen (pickleball-heroes decision 2026-11-21): the menus play a menu track, the coin toss an intro
// track, the results screen a results track; nothing plays during a rally (the crowd carries the match).
// Tracks fade over 1 s. The tracks are the ACE-Step takes from the pickleball-heroes Godot build (menu seed 11,
// match seed 47 as the intro, results seed 5), which the owner has not approved yet: they are provisional and
// are swapped by replacing the files in audio/music/.
const TRACKS = { menu: 'audio/music/menu.mp3', intro: 'audio/music/intro.mp3', results: 'audio/music/results.mp3' };
const LEVEL = { menu: 0.42, intro: 0.38, results: 0.45 };
const FADE = 1.0;

export class Music {
  constructor() {
    this.cue = '';
    this.muted = false;
    this.on = true;
    this.players = {};
    this.raf = null;
    this.unlocked = false;
  }

  el(cue) {
    if (!this.players[cue] && typeof Audio !== 'undefined') {
      const a = new Audio(TRACKS[cue]);
      a.loop = cue !== 'results';
      a.preload = 'auto';
      a.volume = 0;
      this.players[cue] = a;
    }
    return this.players[cue];
  }

  // Browsers only play sound after a press: the first press starts whatever cue is due.
  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    const c = this.cue; this.cue = ''; if (c) this.play(c);
  }

  setMuted(m) { this.muted = !!m; this.apply(); }
  setOn(on) { this.on = !!on; this.apply(); }

  // The broadcast speaks over it: the music dips by dB from `delay` seconds for `dur` seconds.
  duck(delay, dur, dB = -8) {
    if (typeof setTimeout === 'undefined') return;
    setTimeout(() => { this.ducks = (this.ducks || 0) + 1; this.duckK = 10 ** (dB / 20); this.apply(); }, Math.max(0, delay * 1000));
    setTimeout(() => { this.ducks = Math.max(0, (this.ducks || 0) - 1); this.apply(); }, Math.max(0, (delay + dur + 0.3) * 1000));
  }

  // '' stops the music
  play(cue) {
    cue = TRACKS[cue] ? cue : '';
    if (cue === this.cue) return;
    this.cue = cue;
    if (!this.unlocked) {
      // try at once: a browser that allows sound before a press (an installed app, a site the player uses often)
      // opens on the menu music; otherwise the first press starts it (unlock)
      const a = cue && this.el(cue);
      if (a) a.play().then(() => { if (this.cue === cue && !this.unlocked) { this.unlocked = true; this.apply(); } else if (this.cue !== cue) a.pause(); }).catch(() => {});
      return;
    }
    const a = cue && this.el(cue);
    if (a) { if (cue === 'results' || a.ended) a.currentTime = 0; a.play().catch(() => {}); }
    this.apply();
  }

  apply() {
    cancelAnimationFrame?.(this.raf);
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      let busy = false;
      for (const [cue, a] of Object.entries(this.players)) {
        const want = cue === this.cue && !this.muted && this.on ? LEVEL[cue] * (this.ducks ? this.duckK : 1) : 0;
        const v = a.volume + Math.sign(want - a.volume) * Math.min(Math.abs(want - a.volume), (dt / FADE) * LEVEL[cue]);
        a.volume = Math.max(0, Math.min(1, v));
        if (Math.abs(a.volume - want) > 0.001) busy = true;
        else if (want === 0 && !a.paused) a.pause();
      }
      if (busy) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
}
