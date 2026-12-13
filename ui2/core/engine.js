// Shared runtime for both routes: one screen at a time, reached only through the game's own buttons.
// A route supplies screens (PB.screen), a shell (PB.shell) and overlay wrappers; everything else lives here.
const G = window.PBGame;
const PB = window.PB = {
  S: { tab: {}, ui: { notes: false, mute: false } },
  D, LAWS,
  screens: {}, sheets: {}, acts: {}, hist: [], cur: null, params: {}, timers: [], mounts: [], blobs: new Map(),
  W: 1920, H: 1080,
};
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
PB.$ = $; PB.$$ = $$; PB.esc = esc;
PB.fmt = (n) => Math.round(n).toLocaleString('en-US');
PB.pick = (a) => a[Math.floor(Math.random() * a.length)];
PB.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
PB.pct = (v, a, b) => Math.round(100 * PB.clamp((v - a) / (b - a), 0, 1));
PB.tl = (ms) => { ms = Math.max(0, ms); const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m ${String(s % 60).padStart(2, '0')}s`; };

// ---- screens, sheets, actions ---------------------------------------------------------------
// def: { title, chrome (default true), laws: [[key, text]], render(p) -> html, after(el, p), leave(), keys: { j: ['shot', {v:'drive'}] }, esc: fn }
PB.screen = (id, def) => { def.id = id; PB.screens[id] = def; return def; };
PB.sheet = (id, def) => { def.id = id; PB.sheets[id] = def; return def; };
PB.act = (id, fn) => { PB.acts[id] = fn; };
PB.tab = (id, dflt) => PB.S.tab[id] || dflt;

PB.after = (ms, fn) => { const t = setTimeout(fn, ms); PB.timers.push(t); return t; };
PB.every = (ms, fn) => { const t = setInterval(fn, ms); PB.timers.push(t); return t; };
function clearTimers() { PB.timers.forEach((t) => { clearTimeout(t); clearInterval(t); }); PB.timers = []; PB.mounts.forEach((m) => m.destroy()); PB.mounts = []; }

PB.go = (id, p = {}, o = {}) => {
  const def = PB.screens[id];
  if (!def) { console.warn('No screen', id); return; }
  if (PB.cur && !o.replace && !o.noHist && PB.cur !== id) PB.hist.push([PB.cur, PB.params]);
  const prev = PB.screens[PB.cur];
  if (prev && prev.leave) prev.leave();
  clearTimers();
  closeOverlay(true);
  PB.cur = id; PB.params = p;
  if (def.enter) def.enter(p);
  PB.render(true);
};
PB.back = () => { const h = PB.hist.pop(); if (h) PB.go(h[0], h[1], { noHist: true }); else if (PB.cur !== 'hub' && PB.screens.hub) PB.go('hub', {}, { noHist: true }); };
PB.home = () => { PB.hist = []; PB.go('hub', {}, { noHist: true }); };
PB.refresh = () => PB.render(false);

// ---- rendering ------------------------------------------------------------------------------
PB.shell = (def, inner, p) => `<main id="view">${inner}</main>`;
PB.render = (fresh) => {
  const def = PB.screens[PB.cur], app = $('#app');
  if (!app || !def) return;
  if (PB.sync) PB.sync();
  const view = $('#view'), keep = view ? view.scrollTop : 0;
  const keepSub = $$('.scroll-keep').map((e) => [e.scrollTop, e.scrollLeft]);
  PB.mounts.forEach((m) => m.destroy()); PB.mounts = [];
  app.dataset.screen = PB.cur;
  app.classList.toggle('fresh', !!fresh);
  app.innerHTML = PB.shell(def, def.render(PB.params) || '', PB.params);
  const nv = $('#view');
  if (nv && !fresh) nv.scrollTop = keep;
  if (!fresh) $$('.scroll-keep').forEach((e, i) => { if (keepSub[i]) { e.scrollTop = keepSub[i][0]; e.scrollLeft = keepSub[i][1]; } });
  if (def.after) def.after($('#app'), PB.params);
  if (PB.after_render) PB.after_render(def);
  renderNotes();
  if (fresh) requestAnimationFrame(() => { const t = $('[data-primary]'); if (t && PB.S.ui.kb) t.focus({ preventScroll: true }); });
};

// ---- overlays: side sheets, modals, toasts -----------------------------------------------------
PB.openSheet = (id, ds = {}) => {
  const def = PB.sheets[id]; if (!def) return;
  if (PB.sync) PB.sync();
  PB.overlay = { id, ds };
  const ov = $('#overlay');
  ov.innerHTML = PB.overlayWrap(def, def.render(ds), ds);
  ov.classList.add('on');
  if (def.after) def.after(ov, ds);
  const f = $('[data-primary]', ov) || $('button', ov); if (f) f.focus({ preventScroll: true });
  PB.sfx('open');
};
PB.refreshSheet = () => { if (PB.overlay) PB.openSheet(PB.overlay.id, PB.overlay.ds); };
function closeOverlay(silent) {
  const ov = $('#overlay'); if (!ov) return;
  if (PB.overlay && PB.sheets[PB.overlay.id]?.leave) PB.sheets[PB.overlay.id].leave();
  PB.overlay = null; ov.classList.remove('on'); ov.innerHTML = '';
  if (!silent) PB.sfx('back');
  // an overlay over the match: closing it gives the court back
  if (!PB.cur && $('#ui')?.classList.contains('over-game')) { PB.live = false; $('#ui').hidden = true; $('#ui').classList.remove('over-game'); G.overlayClosed?.(); }
}
PB.closeOverlay = closeOverlay;
PB.overlayWrap = (def, inner) => `<div class="scrim" data-close></div><aside class="sheet">${inner}</aside>`;
PB.confirm = (title, body, yes, act, ds = {}) => {
  PB.sheet('_confirm', {
    kind: 'modal',
    render: () => `<h3>${esc(title)}</h3><div class="mbody">${body}</div><div class="mact"><button class="btn ghost" data-close ${ds.danger ? 'data-primary' : ''}>Cancel</button><button class="btn ${ds.danger ? 'red danger' : 'go'}" ${ds.danger ? '' : 'data-primary'} data-act="${act}" data-v="${esc(ds.v ?? '')}">${esc(yes)}</button></div>`,
  });
  PB.openSheet('_confirm');
};
PB.toast = (msg, tone = '') => {
  const box = $('#toasts'); if (!box) return;
  const t = document.createElement('div'); t.className = 'toast ' + tone; t.innerHTML = msg; box.append(t);
  PB.sfx(tone === 'bad' ? 'bad' : 'tick');
  setTimeout(() => t.classList.add('out'), 2600); setTimeout(() => t.remove(), 3100);
};

// ---- laws-of-UX notes (press N) --------------------------------------------------------------
function renderNotes() {
  return;
  const def = PB.screens[PB.cur], box = $('#notes'); if (!box) return;
  const on = PB.S.ui.notes;
  const laws = (def && def.laws) || [];
  box.className = on ? 'on' : '';
  box.innerHTML = `<button class="nbtn" data-act="notes" aria-pressed="${on}" title="Press N"><b>N</b> Why it works</button>` + (on ? `<div class="npanel"><h4>${esc(def.title || def.id)} · Laws of UX applied</h4>${laws.map(([k, t]) => `<p><b>${esc(LAWS[k][0])}</b><span>${esc(t)}</span></p>`).join('') || '<p><span>No notes for this screen.</span></p>'}</div>` : '');
}
PB.act('notes', () => { PB.S.ui.notes = !PB.S.ui.notes; renderNotes(); return false; });

// ---- sound: tiny synthesised blips (no assets) ---------------------------------------------------
let ac;
PB.sfx = (name) => {
  if (PB.S.ui.mute) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    const T = ac.currentTime, g = ac.createGain(); g.connect(ac.destination);
    const tone = (f, t0, d, type = 'sine', v = 0.06, f2) => { const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, T + t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2, T + t0 + d); const e = ac.createGain(); e.gain.setValueAtTime(v, T + t0); e.gain.exponentialRampToValueAtTime(0.0001, T + t0 + d); o.connect(e); e.connect(ac.destination); o.start(T + t0); o.stop(T + t0 + d + 0.02); };
    const S = {
      tick: () => tone(660, 0, 0.06, 'triangle'), go: () => { tone(520, 0, 0.09, 'square', 0.04); tone(780, 0.07, 0.12, 'square', 0.04); },
      open: () => tone(420, 0, 0.12, 'triangle', 0.05, 700), back: () => tone(520, 0, 0.1, 'triangle', 0.04, 330), bad: () => tone(200, 0, 0.18, 'sawtooth', 0.04, 120),
      coin: () => { tone(1200, 0, 0.07, 'square', 0.03); tone(1600, 0.06, 0.12, 'square', 0.03); }, hit: () => tone(180, 0, 0.08, 'square', 0.07, 90),
      perfect: () => { tone(880, 0, 0.1, 'triangle', 0.06); tone(1320, 0.08, 0.16, 'triangle', 0.06); }, win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.2, 'triangle', 0.06)),
      chest: () => tone(120, 0, 0.5, 'sawtooth', 0.05, 60), flip: () => tone(900, 0, 0.9, 'sine', 0.03, 1500),
    };
    (S[name] || S.tick)();
  } catch (e) { /* audio is optional */ }
};

// ---- numbers that count up -----------------------------------------------------------------------
PB.countUp = (el, to, ms = 700, dec = 0, from = 0) => {
  if (!el) return; const t0 = performance.now();
  const step = (t) => { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = (from + (to - from) * e).toFixed(dec); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
};

// ---- images: real game renders, embedded --------------------------------------------------------
function blobFrom(bytes, type) { return URL.createObjectURL(new Blob([bytes], { type })); }
PB.img = (name) => (window.IMG || {})[name] || '';
PB.arena = (i, kind = 'wide') => PB.img(`arena-${PB.D.ARENAS[i].id}-${kind}`);
PB.action = (i, a) => PB.img(`action-${PB.D.ARENAS[a ?? PB.S.session?.arena ?? PB.S.prefs.arena].id}-${Math.abs(i) % 2}`);

// ---- 3D portraits (the game's own athletes) -----------------------------------------------------------
// who: 'me' | rival id | { look: {...}, name, number }.  o: { view: full|half|bust, pose: ready|relax|bounce|cheer|pump|sad, turn }
PB.spec = (who) => {
  if (who === 'me') return { look: PB.myLook(), name: PB.S.look.name, number: '7' };
  if (typeof who === 'string') return { rival: who.replace(/^rival:/, '') };
  return who;
};
PB.avatar = (who, o = {}) => {
  const key = JSON.stringify([PB.spec(who), o]);
  let u = PB.blobs.get(key); if (u) return u;
  const d = PB3D.url(PB.spec(who), o), bin = atob(d.slice(22)), a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  u = blobFrom(a, 'image/png'); PB.blobs.set(key, u); return u;
};
PB.face = (who, cls = '', o = {}) => `<img class="av ${cls}" alt="" src="${PB.avatar(who, { view: 'bust', ...o })}">`;
PB.body = (who, cls = '', o = {}) => `<img class="fig ${cls}" alt="" src="${PB.avatar(who, { view: 'full', ...o })}">`;
// A live, draggable 3D canvas. Call from a screen's after(); it is cleaned up on navigation.
PB.mount3D = (sel, who, o = {}) => {
  const c = typeof sel === 'string' ? $(sel) : sel; if (!c) return null;
  const m = PB3D.mount(c, PB.spec(who), o); PB.mounts.push(m); return m;
};

// ---- stage: a fixed 1920x1080 game canvas scaled to the window ------------------------------------------------
// Phone mode: a 1280x592 landscape stage (iPhone shape). Automatic on touch phones; add ?phone on a PC to preview it inside a phone frame.
const coarse = matchMedia('(pointer:coarse)').matches;
PB.touch = coarse; // tap wording instead of key wording
PB.phone = /[?&]phone\b/.test(location.search) || (coarse && Math.min(innerWidth, innerHeight) < 700);
PB.framed = PB.phone && !coarse;
if (PB.phone) { PB.W = 1280; PB.H = 592; document.documentElement.classList.add('phone'); if (PB.framed) document.documentElement.classList.add('framed'); }
function fit() {
  const s = Math.min(innerWidth / PB.W, innerHeight / PB.H) * (PB.framed ? 0.86 : 1);
  const st = $('#ui-stage'); st.style.width = PB.W + 'px'; st.style.height = PB.H + 'px';
  st.style.transform = `translate(-50%,-50%) scale(${s})`; PB.scale = s;
}
addEventListener('resize', fit);

// ---- input: pointer, keyboard, spatial focus -----------------------------------------------------------------
const parse = (s) => { try { return JSON.parse(s); } catch (e) { return {}; } };
document.addEventListener('click', (e) => {
  if (!PB.live) return;
  const el = e.target.closest('[data-go],[data-act],[data-sheet],[data-back],[data-close],[data-home]');
  if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
  e.preventDefault();
  if (el.hasAttribute('data-close')) { if (e.target.closest('.sheet') && !el.classList.contains('scrim') && el.tagName !== 'BUTTON') return; closeOverlay(); return; }
  PB.S.ui.audio = true;
  if (el.dataset.go) { PB.sfx(el.dataset.sfx || 'go'); PB.go(el.dataset.go, parse(el.dataset.p || '{}')); return; }
  if (el.hasAttribute('data-back')) { PB.sfx('back'); PB.back(); return; }
  if (el.hasAttribute('data-home')) { PB.sfx('back'); PB.home(); return; }
  if (el.dataset.sheet) { PB.openSheet(el.dataset.sheet, { ...el.dataset }); return; }
  if (el.dataset.act) {
    const fn = PB.acts[el.dataset.act]; if (!fn) return console.warn('No act', el.dataset.act);
    PB.sfx(el.dataset.sfx || 'tick');
    const r = fn({ ...el.dataset }, el, e);
    if (r !== false) { if (PB.overlay) { if (r === 'close') closeOverlay(true); else PB.refreshSheet(); } PB.refresh(); }
  }
});
document.addEventListener('input', (e) => { if (!PB.live) return; const el = e.target.closest('[data-input]'); if (el && PB.acts[el.dataset.input]) { const r = PB.acts[el.dataset.input]({ ...el.dataset, value: el.value }, el, e); if (r === true) PB.refresh(); } });

function spatial(dir) {
  const root = PB.overlay ? $('#overlay') : $('#app');
  const els = $$('button:not([disabled]),[data-go],[data-act],[data-sheet],[data-back],input,select,[tabindex="0"]', root).filter((e) => e.offsetParent && e.getBoundingClientRect().width > 0);
  if (!els.length) return;
  const cur = document.activeElement && els.includes(document.activeElement) ? document.activeElement : null;
  if (!cur) { (($('[data-primary]', root) && els.includes($('[data-primary]', root))) ? $('[data-primary]', root) : els[0]).focus(); return; }
  const r0 = cur.getBoundingClientRect(), c0 = [r0.left + r0.width / 2, r0.top + r0.height / 2];
  let best = null, bs = 1e9;
  for (const e of els) {
    if (e === cur) continue;
    const r = e.getBoundingClientRect(), c = [r.left + r.width / 2, r.top + r.height / 2], dx = c[0] - c0[0], dy = c[1] - c0[1];
    const along = dir === 'ArrowRight' ? dx : dir === 'ArrowLeft' ? -dx : dir === 'ArrowDown' ? dy : -dy;
    if (along < 4) continue;
    const across = dir === 'ArrowRight' || dir === 'ArrowLeft' ? Math.abs(dy) : Math.abs(dx);
    const s = along + across * 2.2;
    if (s < bs) { bs = s; best = e; }
  }
  if (best) { best.focus({ preventScroll: false }); PB.sfx('tick'); }
}
document.addEventListener('keydown', (e) => {
  if (!PB.live || e.defaultPrevented) return;
  e.stopPropagation(); // menu keys never reach the match controls (src/input.js listens on window)
  const def = PB.screens[PB.cur] || (PB.overlay ? {} : null); if (!def) return; // {} : a sheet over the live match
  if (PB.onKey && PB.onKey(e) === false) return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
  PB.S.ui.kb = true;
  if (e.key === 'Escape') { if (PB.overlay) closeOverlay(); else if (def.esc) def.esc(); else if (!def.noBack) PB.back(); e.preventDefault(); return; }
  if (typing && e.key !== 'Enter') return;
  if (e.key === 'm' || e.key === 'M') { PB.S.ui.mute = !PB.S.ui.mute; G.setMuted?.(PB.S.ui.mute); PB.toast(PB.S.ui.mute ? 'Sound off' : 'Sound on'); return; }
  if (def.keys && !PB.overlay) {
    const k = def.keys[e.key.toLowerCase()];
    if (k) { e.preventDefault(); const r = PB.acts[k[0]]({ ...(k[1] || {}), key: 1 }); if (r !== false) PB.refresh(); return; }
  }
  if (e.key === 'q' || e.key === 'Q' || e.key === 'e' || e.key === 'E') {
    const tabs = $$('[role=tab]', PB.overlay ? $('#overlay') : $('#app')).filter((t) => t.offsetParent);
    if (tabs.length > 1) { const i = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true'); const n = tabs[(i + (e.key.toLowerCase() === 'e' ? 1 : -1) + tabs.length) % tabs.length]; n.click(); return; }
  }
  if (e.key === 'Enter' && !typing) {
    const f = document.activeElement;
    if (f && f !== document.body && f.matches('button,[data-go],[data-act],[data-sheet]')) return;
    const root = PB.overlay ? $('#overlay') : $('#app'); const p = $('[data-primary]:not([disabled])', root); if (p) { e.preventDefault(); p.click(); }
    return;
  }
  if (e.key.startsWith('Arrow') && !typing) { e.preventDefault(); spatial(e.key); }
});
document.addEventListener('pointerdown', () => { PB.S.ui.kb = false; }, true);

// ---- boot ------------------------------------------------------------------------------------------------------
PB.boot = (first = 'title') => {
  fit();
  PB.go(first, {}, { noHist: true });
};
// The menus are a layer over the 3D game (index.html #ui). show(): menus take the screen and the keys;
// hide(): the match has them. During a match only overlays (pause, confirm) open, over the live court.
PB.live = false;
PB.show = (id, p = {}, o = {}) => {
  const root = $('#ui'); root.hidden = false; root.classList.remove('over-game'); document.body.classList.add('ui-live');
  PB.live = true; fit();
  if (id) { if (o.reset) PB.hist = []; PB.go(id, p, { noHist: !!o.reset || o.noHist }); } else PB.refresh();
};
PB.hide = () => {
  const prev = PB.screens[PB.cur]; if (prev && prev.leave) prev.leave();
  clearTimers(); closeOverlay(true);
  PB.cur = null; const app = $('#app'); if (app) { app.innerHTML = ''; app.dataset.screen = ''; }
  PB.live = false; $('#ui').hidden = true; $('#ui').classList.remove('over-game'); document.body.classList.remove('ui-live');
};
// An overlay (pause, confirm, online status) over the running match: the court stays visible behind it.
PB.overGame = (sheet, ds = {}) => {
  const root = $('#ui'); root.hidden = false; root.classList.add('over-game'); document.body.classList.remove('ui-live');
  PB.live = true; fit(); PB.openSheet(sheet, ds);
};
PB.ready = () => { G.attachUI(PB); };
