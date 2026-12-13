// Coach Rae: synchronous, spotlight-guided onboarding.
// During an active step, a 4-panel scrim dims and blocks unrelated UI while
// leaving a live cutout over the highlighted real control so clicking it runs
// its real action and advances the story in sync. Everything is divided by
// when the player reaches it (Hub intro, each screen, live match moments, and
// each Career system as it unlocks). Tap Rae's portrait anytime to replay.
import { COACH, INTRO, screenLines, systemLines, MATCH } from '../guide/script.js';
import { injectStyle, esc } from './kit.js';

const FACE = `<svg class="coach-svg" viewBox="0 0 120 120" aria-hidden="true">
  <circle cx="60" cy="60" r="58" fill="#143b8b"/>
  <path d="M26 118c3-24 17-34 34-34s31 10 34 34z" fill="#ffe16a"/>
  <path d="M46 84h28l-3 14H49z" fill="#e0a07a"/>
  <path d="M90 52c14 2 18 22 10 38c-4 7-8 9-10 4z" fill="#132a49"/>
  <ellipse cx="60" cy="56" rx="24" ry="27" fill="#e0a07a"/>
  <path d="M36 52c0-22 12-30 25-30c14 0 24 9 24 28c-6-7-14-10-24-10c-9 0-17 3-25 12z" fill="#2a1c14"/>
  <path d="M32 48c6-12 14-16 28-16c12 0 22 6 26 16c-8-4-16-6-28-6s-20 2-26 6z" fill="#ffe16a"/>
  <rect x="34" y="38" width="52" height="8" rx="3" fill="#ffe16a"/>
  <circle cx="50" cy="60" r="3.2" fill="#132a49"/><circle cx="70" cy="60" r="3.2" fill="#132a49"/>
  <path d="M46 72q14 11 28 0" fill="none" stroke="#7a3a2a" stroke-width="3" stroke-linecap="round"/>
  <g class="coach-mouth"><ellipse cx="60" cy="74" rx="8" ry="5" fill="#7a3a2a" opacity="0"/></g>
</svg>`;

const seenOf = (p) => { p.seen ||= {}; p.seen.guide ||= {}; return p.seen.guide; };
const normStep = (s) => (typeof s === 'string' ? { chapter: COACH.name, title: COACH.name, text: s } : s);
const PAD = 6;

export class Guide {
  // profile: () => the save; commit: saves it.
  constructor({ profile, commit, root = document.body }) {
    this.profile = profile;
    this.commit = commit;
    this.queue = [];
    this.current = null; // { key, steps, title }
    this.index = 0;
    this.last = null;
    this._target = null;
    this._stepToken = 0;
    this._bound = false;

    // 4-wall scrim + highlight ring (blocks everything outside the live cutout)
    this.scrim = document.createElement('div');
    this.scrim.className = 'coach-scrim';
    this.scrim.hidden = true;
    this.scrim.innerHTML = '<div class="coach-wall w-t"></div><div class="coach-wall w-b"></div>'
      + '<div class="coach-wall w-l"></div><div class="coach-wall w-r"></div>'
      + '<div class="coach-ring" aria-hidden="true"></div>';
    root.appendChild(this.scrim);
    this.walls = {
      t: this.scrim.querySelector('.w-t'),
      b: this.scrim.querySelector('.w-b'),
      l: this.scrim.querySelector('.w-l'),
      r: this.scrim.querySelector('.w-r'),
    };
    this.ring = this.scrim.querySelector('.coach-ring');

    // Coach card + corner portrait launcher
    this.el = document.createElement('aside');
    this.el.id = 'coach';
    this.el.className = 'coach';
    this.el.setAttribute('aria-label', `${COACH.name}, your guide`);
    this.el.innerHTML = `<button type="button" class="coach-face" aria-label="${esc(COACH.name)}: tap to hear this screen again">${FACE}</button>`
      + `<div class="coach-bubble" role="dialog" aria-live="polite" aria-label="${esc(COACH.name)}">`
      + `<div class="coach-top"><span class="coach-chapter"></span><span class="coach-count"></span></div>`
      + `<div class="coach-head"><div class="coach-mini" aria-hidden="true">${FACE}</div><div><div class="coach-name">${esc(COACH.name)}</div><small class="coach-role">${esc(COACH.role)}</small></div></div>`
      + `<h3 class="coach-title"></h3><p class="coach-text"></p>`
      + `<div class="coach-hint" hidden></div>`
      + `<div class="coach-cue" hidden><span class="coach-cue-text"></span><span class="coach-cue-arrow" aria-hidden="true">↗</span></div>`
      + `<div class="coach-progress" aria-hidden="true"></div>`
      + `<div class="coach-acts"><button type="button" class="coach-skip">Stop tips</button><button type="button" class="coach-next">Got it</button></div>`
      + `</div>`;
    root.appendChild(this.el);

    this.faceBtn = this.el.querySelector('.coach-face');
    this.bubble = this.el.querySelector('.coach-bubble');
    this.chapterEl = this.el.querySelector('.coach-chapter');
    this.countEl = this.el.querySelector('.coach-count');
    this.titleEl = this.el.querySelector('.coach-title');
    this.text = this.el.querySelector('.coach-text');
    this.hintEl = this.el.querySelector('.coach-hint');
    this.cueEl = this.el.querySelector('.coach-cue');
    this.cueText = this.el.querySelector('.coach-cue-text');
    this.progressEl = this.el.querySelector('.coach-progress');
    this.nextBtn = this.el.querySelector('.coach-next');
    this.skipBtn = this.el.querySelector('.coach-skip');

    this.faceBtn.addEventListener('click', () => this.replay());
    this.nextBtn.addEventListener('click', () => this.next());
    this.skipBtn.addEventListener('click', () => this.stopTips());

    this._onDocClick = (e) => this.handleTargetClick(e);
    this._onKeyDown = (e) => {
      if (e.key === 'Escape' && this.current) { e.preventDefault(); this.skipBtn?.focus?.(); }
    };
    this._onResize = () => this.reposition();

    injectStyle('k-coach', STYLE);
    this.collapse();
  }

  off() { return !!seenOf(this.profile()).off; }

  // Opening the game: the guided hub tour, once.
  intro() {
    const s = seenOf(this.profile());
    if (s.intro) return;
    s.intro = true;
    this.commit();
    this.say({ key: 'intro', title: COACH.name, lines: INTRO });
  }

  // A menu screen: its spotlight tour the first time it opens.
  screen(key) {
    const lines = screenLines(key);
    if (!lines.length) return;
    const s = seenOf(this.profile());
    this.last = { key: `screen:${key}`, lines };
    if (s[key] || this.off()) return;
    s[key] = true;
    this.commit();
    this.say({ key: `screen:${key}`, lines });
  }

  // A live match moment (toss, toss-choose, timeout, results), once.
  match(kind) {
    const lines = MATCH[kind] || [];
    if (!lines.length) return;
    const s = seenOf(this.profile());
    const k = `match:${kind}`;
    if (s[k] || this.off()) return;
    s[k] = true;
    this.commit();
    this.say({ key: k, lines });
  }

  // Career systems that just unlocked: each spotlighted once, when they open.
  systems(ids = []) {
    const s = seenOf(this.profile());
    for (const id of ids) {
      const lines = systemLines(id);
      if (!lines.length || s[`system:${id}`]) continue;
      s[`system:${id}`] = true;
      this.commit();
      if (!this.off()) this.say({ key: `system:${id}`, lines });
    }
  }

  // Tap Rae's portrait: replay the current screen's guide.
  replay() {
    if (this.last) this.say({ ...this.last, title: COACH.name, force: true });
    else this.say({ key: 'intro', title: COACH.name, lines: INTRO, force: true });
  }

  // A new screen or live match moment takes over cleanly from an unfinished previous screen tour.
  say({ key, lines, title = COACH.name, force = false }) {
    if (!lines?.length) return;
    if (!force && this.off()) return;
    const steps = lines.map(normStep);
    this.last = { key, lines: steps };
    if (key.startsWith('screen:') || key.startsWith('match:')) {
      this.queue = this.queue.filter((q) => !q.key.startsWith('screen:') && !q.key.startsWith('match:'));
      if (this.current && (this.current.key.startsWith('screen:') || this.current.key === 'intro' || this.current.key.startsWith('match:'))) {
        this.current = null;
      }
    }
    this.queue.push({ key, steps, title });
    if (!this.current) this.pump();
    this.expand();
  }

  pump() {
    const next = this.queue.shift();
    if (!next) {
      this.current = null;
      this._target = null;
      this.el.classList.remove('talking');
      this.unbindLive();
      this.collapse();
      return;
    }
    this.current = next;
    this.index = 0;
    this.render();
  }

  step() { return this.current?.steps?.[this.index] || null; }

  findTarget(sel) {
    if (!sel || typeof document.querySelector !== 'function') return null;
    try {
      const el = document.querySelector(sel);
      if (!el) return null;
      if (typeof el.getBoundingClientRect === 'function') {
        const r = el.getBoundingClientRect();
        if (r && r.width > 0 && r.height > 0) return el;
        return null;
      }
      return el;
    } catch { return null; }
  }

  render() {
    const st = this.step();
    if (!st) { this.pump(); return; }
    this._stepToken++;
    const total = this.current.steps.length;
    const last = this.index >= total - 1;

    this.chapterEl.textContent = (st.chapter || COACH.name).toUpperCase();
    this.countEl.textContent = total > 1 ? `${this.index + 1} / ${total}` : 'GUIDE';
    this.titleEl.textContent = st.title || COACH.name;
    this.text.textContent = st.text;

    if (st.hint) {
      this.hintEl.hidden = false;
      this.hintEl.textContent = `Next when ready: ${st.hint}`;
    } else {
      this.hintEl.hidden = true;
      this.hintEl.textContent = '';
    }

    this.progressEl.innerHTML = Array.from({ length: total }, (_, i) => `<i class="${i <= this.index ? 'on' : ''}"></i>`).join('');

    this._target = this.findTarget(st.target);
    const waitForAction = st.action === 'click' && !!this._target;

    if (waitForAction) {
      this.cueEl.hidden = false;
      this.cueText.textContent = st.actionLabel || 'Click the highlighted button';
      this.nextBtn.hidden = true;
    } else {
      this.cueEl.hidden = true;
      this.cueText.textContent = '';
      this.nextBtn.hidden = false;
      this.nextBtn.textContent = last ? 'Got it' : 'Next →';
    }

    this.el.classList.add('talking');
    this.expand();
    this.bindLive();
    this.reposition();
  }

  handleTargetClick(e) {
    const st = this.step();
    if (!st || st.action !== 'click' || !this._target) return;
    const target = this._target;
    const hit = e?.target === target || (typeof target.contains === 'function' && target.contains(e?.target));
    if (!hit) return;
    // Let the real button's click execute untouched; advance synchronously right after.
    const token = this._stepToken;
    const advance = () => {
      if (this._stepToken !== token || !this.current) return;
      this.next();
    };
    if (typeof queueMicrotask === 'function') queueMicrotask(advance);
    else advance();
  }

  reposition() {
    if (!this.current) { this.scrim.hidden = true; return; }
    this.scrim.hidden = false;
    const st = this.step();
    const el = this.findTarget(st?.target);
    this._target = el;

    if (!el || typeof el.getBoundingClientRect !== 'function' || typeof window === 'undefined') {
      this.setFullScrim();
      return;
    }

    const r = el.getBoundingClientRect();
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const x1 = Math.max(0, r.left - PAD);
    const y1 = Math.max(0, r.top - PAD);
    const x2 = Math.min(vw, r.right + PAD);
    const y2 = Math.min(vh, r.bottom + PAD);

    // 4 walls create a real open cutout over the target so clicks pass straight through
    this.setRect(this.walls.t, 0, 0, vw, y1);
    this.setRect(this.walls.b, 0, y2, vw, Math.max(0, vh - y2));
    this.setRect(this.walls.l, 0, y1, x1, Math.max(0, y2 - y1));
    this.setRect(this.walls.r, x2, y1, Math.max(0, vw - x2), Math.max(0, y2 - y1));

    this.ring.hidden = false;
    this.setRect(this.ring, x1, y1, Math.max(0, x2 - x1), Math.max(0, y2 - y1));

    // Position Rae's card beside the highlighted target without covering it
    const cw = Math.min(360, vw - 24);
    const ch = this.bubble.offsetHeight || 220;
    const gap = 16;
    let left, top, dir;
    if (x1 >= cw + gap + 12) {
      left = x1 - cw - gap;
      top = Math.min(vh - ch - 12, Math.max(12, y1));
      dir = 'dir-right';
    } else if (vw - x2 >= cw + gap + 12) {
      left = x2 + gap;
      top = Math.min(vh - ch - 12, Math.max(12, y1));
      dir = 'dir-left';
    } else if (y1 >= ch + gap + 12) {
      left = Math.min(vw - cw - 12, Math.max(12, (x1 + x2 - cw) / 2));
      top = y1 - ch - gap;
      dir = 'dir-bottom';
    } else {
      left = Math.min(vw - cw - 12, Math.max(12, (x1 + x2 - cw) / 2));
      top = Math.min(vh - ch - 12, y2 + gap);
      dir = 'dir-top';
    }

    if (this.bubble.style) {
      this.bubble.style.position = 'fixed';
      this.bubble.style.left = `${Math.round(left)}px`;
      this.bubble.style.top = `${Math.round(top)}px`;
      this.bubble.style.width = `${Math.round(cw)}px`;
    }
    this.el.classList.remove('dir-left', 'dir-right', 'dir-top', 'dir-bottom');
    this.el.classList.add('spotlight', dir);
  }

  setFullScrim() {
    this.setRect(this.walls.t, 0, 0, '100%', '100%');
    this.setRect(this.walls.b, 0, 0, 0, 0);
    this.setRect(this.walls.l, 0, 0, 0, 0);
    this.setRect(this.walls.r, 0, 0, 0, 0);
    this.ring.hidden = true;
    this.el.classList.remove('spotlight', 'dir-left', 'dir-right', 'dir-top', 'dir-bottom');
    if (this.bubble.style) {
      this.bubble.style.position = '';
      this.bubble.style.left = '';
      this.bubble.style.top = '';
      this.bubble.style.width = '';
    }
  }

  setRect(el, x, y, w, h) {
    if (!el?.style) return;
    el.style.left = typeof x === 'number' ? `${x}px` : x;
    el.style.top = typeof y === 'number' ? `${y}px` : y;
    el.style.width = typeof w === 'number' ? `${w}px` : w;
    el.style.height = typeof h === 'number' ? `${h}px` : h;
  }

  bindLive() {
    if (this._bound) return;
    this._bound = true;
    document.addEventListener?.('click', this._onDocClick, true);
    document.addEventListener?.('keydown', this._onKeyDown);
    if (typeof window !== 'undefined') {
      window.addEventListener?.('resize', this._onResize);
      window.addEventListener?.('scroll', this._onResize, true);
    }
  }

  unbindLive() {
    if (!this._bound) return;
    this._bound = false;
    document.removeEventListener?.('click', this._onDocClick, true);
    document.removeEventListener?.('keydown', this._onKeyDown);
    if (typeof window !== 'undefined') {
      window.removeEventListener?.('resize', this._onResize);
      window.removeEventListener?.('scroll', this._onResize, true);
    }
  }

  next() {
    if (!this.current) return;
    if (this.index < this.current.steps.length - 1) {
      this.index++;
      this.render();
      return;
    }
    this.current = null;
    this.pump();
  }

  // Dismiss current prompt cleanly (e.g. toss finished, timeout ended) without turning tips off.
  clear() {
    this.queue = [];
    this.current = null;
    this._target = null;
    this.el.classList.remove('talking', 'spotlight');
    this.unbindLive();
    this.scrim.hidden = true;
    this.collapse();
  }

  stopTips() {
    seenOf(this.profile()).off = true;
    this.commit();
    this.clear();
  }

  // Collapsed = small portrait in corner; expanded = active spotlight tour.
  collapse() {
    this.el.classList.add('collapsed');
    this.el.classList.remove('spotlight');
    this.el.hidden = false;
    this.scrim.hidden = true;
  }
  expand() { this.el.classList.remove('collapsed'); this.el.hidden = false; }
  away() { this.clear(); this.el.hidden = true; }
  back() { this.el.hidden = false; this.collapse(); }
}

const STYLE = `
.coach-scrim { position: fixed; inset: 0; z-index: 900; pointer-events: none; }
.coach-scrim[hidden] { display: none; }
.coach-wall { position: fixed; background: rgba(7, 26, 59, 0.72); backdrop-filter: blur(1.5px); pointer-events: auto; }
.coach-ring { position: fixed; pointer-events: none; border: 3px solid #ffe16a; border-radius: 14px; box-shadow: 0 0 0 6px rgba(255, 225, 106, 0.24), 0 0 28px rgba(255, 225, 106, 0.35); animation: coachPulse 1.8s ease-in-out infinite; }
.coach-ring[hidden] { display: none; }
@keyframes coachPulse { 0%,100% { box-shadow: 0 0 0 5px rgba(255,225,106,0.22), 0 0 24px rgba(255,225,106,0.32); } 50% { box-shadow: 0 0 0 9px rgba(255,225,106,0.32), 0 0 34px rgba(255,225,106,0.45); } }

.coach { position: fixed; left: max(12px, env(safe-area-inset-left)); bottom: 12px; z-index: 910; display: flex; align-items: flex-end; gap: 10px; pointer-events: none; }
.coach[hidden] { display: none; }
.coach.collapsed .coach-bubble { display: none; }
.coach:not(.collapsed) .coach-face { display: none; }
.coach-face { pointer-events: auto; flex: none; width: 64px; height: 64px; padding: 0; border: 0; border-radius: 50%; background: none; cursor: pointer; box-shadow: 0 0 0 3px #ffe16a, 0 10px 24px rgba(0,0,0,0.45); }
.coach-face:focus-visible { outline: 3px solid #fff9e7; outline-offset: 3px; }
.coach-svg { display: block; width: 100%; height: 100%; border-radius: 50%; }
.coach.talking .coach-mouth ellipse { animation: coachTalk 0.36s steps(2, end) infinite; }
@keyframes coachTalk { 50% { opacity: 1; } }

.coach-bubble { pointer-events: auto; position: relative; width: min(360px, 88vw); padding: 16px 18px 14px; border-radius: 16px; background: #ffffff; color: #132a49; box-shadow: 0 18px 44px rgba(7, 26, 59, 0.45); border-top: 4px solid #ffe16a; animation: coachIn 0.2s ease-out; }
@keyframes coachIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
.coach.dir-right .coach-bubble::after { content: ""; position: absolute; right: -10px; top: 38px; border: 10px solid transparent; border-left-color: #ffffff; border-right: 0; }
.coach.dir-left .coach-bubble::after { content: ""; position: absolute; left: -10px; top: 38px; border: 10px solid transparent; border-right-color: #ffffff; border-left: 0; }
.coach.dir-bottom .coach-bubble::after { content: ""; position: absolute; left: 50%; bottom: -10px; transform: translateX(-50%); border: 10px solid transparent; border-top-color: #ffffff; border-bottom: 0; }
.coach.dir-top .coach-bubble::after { content: ""; position: absolute; left: 50%; top: -14px; transform: translateX(-50%); border: 10px solid transparent; border-bottom-color: #ffe16a; border-top: 0; }

.coach-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 10px; font: 800 10px/1 inherit; letter-spacing: 0.12em; color: #285bcb; }
.coach-count { color: #647794; }
.coach-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.coach-mini { width: 38px; height: 38px; flex: none; border-radius: 50%; overflow: hidden; box-shadow: 0 0 0 2px #ffe16a; }
.coach-name { font: 900 12px/1.1 inherit; letter-spacing: 0.08em; text-transform: uppercase; color: #132a49; }
.coach-role { display: block; font-size: 11px; color: #5b6e8a; margin-top: 2px; }
.coach-title { margin: 0 0 6px; font: 900 20px/1.15 inherit; letter-spacing: -0.02em; color: #132a49; }
.coach-text { margin: 0 0 10px; font-size: 14px; line-height: 1.5; color: #364b68; }
.coach-hint { margin: 0 0 10px; padding: 8px 10px; border-radius: 8px; background: #eef4ff; color: #1d448f; font-size: 12px; font-weight: 700; line-height: 1.4; }
.coach-hint[hidden] { display: none; }
.coach-cue { display: flex; justify-content: space-between; align-items: center; margin: 4px 0 10px; padding: 9px 12px; border-radius: 10px; background: #fff7d6; border: 1px solid #f0cb48; color: #132a49; font-size: 12.5px; font-weight: 800; }
.coach-cue[hidden] { display: none; }
.coach-cue-arrow { font-size: 18px; color: #9c7405; }
.coach-progress { display: flex; gap: 4px; height: 3px; margin: 0 0 12px; }
.coach-progress i { flex: 1; background: #dce4f0; border-radius: 2px; }
.coach-progress i.on { background: #285bcb; }
.coach-acts { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.coach-acts button { min-height: 38px; padding: 0 14px; border: 0; border-radius: 9px; font: 800 11.5px/1 inherit; letter-spacing: 0.08em; text-transform: uppercase; cursor: pointer; }
.coach-next { background: #143b8b; color: #ffffff; box-shadow: 0 3px 0 #0b2254; margin-left: auto; }
.coach-next[hidden] { display: none; }
.coach-skip { background: transparent; color: #5b6e8a; box-shadow: inset 0 0 0 1px #c3d0e4; }
.coach-acts button:focus-visible { outline: 3px solid #e359a8; outline-offset: 2px; }

@media (prefers-reduced-motion: reduce) {
  .coach-ring, .coach-bubble, .coach.talking .coach-mouth ellipse { animation: none !important; }
}
@media (max-height: 520px) {
  .coach-face { width: 52px; height: 52px; }
  .coach-bubble { padding: 11px 13px 10px; width: min(320px, 84vw); }
  .coach-title { font-size: 17px; }
  .coach-text { font-size: 12.5px; margin-bottom: 7px; }
  .coach-acts button { min-height: 32px; }
}
`;
