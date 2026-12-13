// Shared building blocks for the menu screens: escaping and number formats,
// a tiny markup kit (buttons, cards, tabs, bars, up/down hints) and a Screen
// base class that renders into a root element and routes clicks on
// [data-act] to its own handlers. Every screen uses these classes, so the
// Phase 2 restyle only changes the CSS below.

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');
export const lv = (n) => (Number(n) || 0).toFixed(2);
export const COIN = '<span class="coin-ico" aria-hidden="true"></span>';
export const coins = (n) => `${COIN}${fmt(n)}`;
export const money = (n) => `$${fmt(n)}`;
export const signed = (n, d = 2) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(d)}`;

// "2h 05m", "4m 10s", "now"
export function timeLeft(ms) {
  if (!(ms > 0)) return 'now';
  const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m) return `${m}m ${String(s % 60).padStart(2, '0')}s`;
  return `${s}s`;
}

const attrs = (data = {}) => Object.entries(data).filter(([, v]) => v !== undefined && v !== null && v !== false)
  .map(([k, v]) => ` data-${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="${esc(v)}"`).join('');

// kind: primary (go) | buy | info | danger | ghost | plain
export function btn(label, act, { kind = 'plain', data = {}, disabled = false, sub = '', title = '', cls = '' } = {}) {
  return `<button type="button" class="k-btn k-${kind} ${cls}" data-act="${esc(act)}"${attrs(data)}${disabled ? ' disabled' : ''}${title ? ` title="${esc(title)}"` : ''}>`
    + `<span class="k-btn-l">${label}</span>${sub ? `<small>${sub}</small>` : ''}</button>`;
}

export function card({ title = '', sub = '', body = '', actions = '', cls = '', badge = '' } = {}) {
  return `<div class="k-card ${cls}">${badge ? `<span class="k-badge">${badge}</span>` : ''}`
    + (title ? `<div class="k-card-h"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div>` : '')
    + (body ? `<div class="k-card-b">${body}</div>` : '')
    + (actions ? `<div class="k-card-a">${actions}</div>` : '') + '</div>';
}

export function tabs(items, active, act = 'tab') {
  return `<div class="k-tabs" role="tablist">${items.map(([id, label, dot]) => `<button type="button" role="tab" class="k-tab${id === active ? ' on' : ''}" aria-selected="${id === active}" data-act="${esc(act)}" data-id="${esc(id)}">${label}${dot ? `<i class="k-dot">${dot === true ? '' : esc(dot)}</i>` : ''}</button>`).join('')}</div>`;
}

export const bar = (v, cls = '') => `<i class="k-bar ${cls}"><i style="width:${Math.round(Math.max(0, Math.min(1, v || 0)) * 100)}%"></i></i>`;
export const stat = (label, value, cls = '') => `<span class="k-stat ${cls}"><small>${label}</small><b>${value}</b></span>`;
export const row = (label, value, cls = '') => `<div class="k-row ${cls}"><span>${label}</span><b>${value}</b></div>`;
export const empty = (text) => `<p class="k-empty">${text}</p>`;
export const note = (text, cls = '') => `<p class="k-note ${cls}">${text}</p>`;
export const head = (title, sub = '', right = '') => `<div class="k-head"><div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${right ? `<div class="k-head-r">${right}</div>` : ''}</div>`;

// Up/down hints instead of exact numbers: { recovery: 2, social: -1 } -> "▲▲ recovery ▼ social"
export function hints(effects = {}, names = {}) {
  return Object.entries(effects).filter(([, v]) => v).map(([k, v]) => {
    const n = Math.min(3, Math.max(1, Math.round(Math.abs(v))));
    return `<span class="k-hint ${v > 0 ? 'up' : 'dn'}">${(v > 0 ? '▲' : '▼').repeat(n)} ${esc(names[k] || k)}</span>`;
  }).join(' ');
}

// Base class: subclasses set this.root via mount() and implement render() and on* handlers.
export class Screen {
  constructor(ctx = {}) {
    this.ctx = ctx;
    this.root = null;
    this.handlers = {};
    this._click = (e) => {
      const el = e.target.closest('[data-act]');
      if (!el || !this.root?.contains(el) || el.disabled) return;
      const fn = this.handlers[el.dataset.act];
      if (fn) { e.preventDefault(); fn.call(this, el.dataset, el, e); }
    };
  }

  mount(root) {
    if (this.root === root) return this;
    this.root?.removeEventListener('click', this._click);
    this.root = root;
    root.addEventListener('click', this._click);
    return this;
  }

  on(map) { Object.assign(this.handlers, map); return this; }

  // Re-render, keeping focus on the same control when it still exists.
  paint(markup) {
    if (!this.root) return;
    const f = document.activeElement;
    const key = f && this.root.contains(f) ? [f.dataset.act, f.dataset.id].join('|') : null;
    this.root.innerHTML = markup;
    if (key) {
      const [act, id] = key.split('|');
      const again = [...this.root.querySelectorAll('[data-act]')].find((b) => b.dataset.act === act && (b.dataset.id || '') === (id || ''));
      again?.focus({ preventScroll: true });
    }
  }

  focusFirst() {
    this.root?.querySelector('button:not(:disabled), [tabindex="0"]')?.focus({ preventScroll: true });
  }
}

// One <style> per module, added once.
export function injectStyle(id, css) {
  if (typeof document === 'undefined' || document.getElementById(id)) return;
  const s = document.createElement('style');
  s.id = id;
  s.textContent = css;
  document.head.appendChild(s);
}

injectStyle('k-kit', `
.k-screen { width: min(1060px, 96vw); margin: 0 auto; display: flex; flex-direction: column; gap: 12px; color: #f3f0e2; }
.k-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
.k-head h2 { margin: 0; font-size: clamp(22px, 3.4vw, 32px); font-weight: 950; font-style: italic; letter-spacing: -0.01em; color: #fff9e7; }
.k-head p { margin: 4px 0 0; color: #c8d4c8; font-size: 12.5px; line-height: 1.45; max-width: 640px; }
.k-head-r { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; justify-content: flex-end; }
.k-tabs { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; border-bottom: 1px solid rgba(255,255,255,0.14); }
.k-tab { position: relative; flex: none; padding: 10px 14px; border: 0; border-bottom: 3px solid transparent; background: none; color: #b7c6bc; font: 900 11px/1 inherit; letter-spacing: 0.14em; text-transform: uppercase; cursor: pointer; }
.k-tab.on { color: #fff9e7; border-bottom-color: var(--k-accent, #dce86a); }
.k-dot { position: absolute; top: 4px; right: 2px; min-width: 8px; height: 8px; padding: 0 3px; border-radius: 6px; background: #ff4a3d; color: #fff; font: 900 8px/8px inherit; font-style: normal; }
.k-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 10px; }
.k-grid.wide { grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); }
.k-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.k-cols.three { grid-template-columns: 1fr 1.4fr 1fr; }
.k-card { position: relative; display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border-radius: 14px; background: rgba(9, 24, 20, 0.86); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.12), 0 8px 22px rgba(0,0,0,0.25); }
.k-card.hot { box-shadow: inset 0 0 0 2px var(--k-accent, #dce86a), 0 8px 22px rgba(0,0,0,0.25); }
.k-card.bad { box-shadow: inset 0 0 0 2px #ff4a3d; }
.k-card.dim { opacity: 0.6; }
.k-card-h { display: flex; flex-direction: column; gap: 2px; }
.k-card-h b { font-size: 14px; letter-spacing: 0.04em; }
.k-card-h small { color: #a9bbaf; font-size: 11px; }
.k-card-b { font-size: 12.5px; line-height: 1.5; color: #dfe7da; }
.k-card-a { display: flex; gap: 6px; flex-wrap: wrap; margin-top: auto; }
.k-badge { position: absolute; top: -6px; right: -6px; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 10px; background: #ff4a3d; box-shadow: 0 0 0 2px #fff; color: #fff; font: 900 11px/20px inherit; text-align: center; }
.k-btn { display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-height: 40px; padding: 6px 14px; border: 0; border-radius: 10px; font: 900 12px/1.1 inherit; letter-spacing: 0.1em; text-transform: uppercase; cursor: pointer; color: #fff; background: rgba(255,255,255,0.1); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.2), 0 3px 0 rgba(0,0,0,0.35); transition: transform 0.08s, filter 0.15s; }
.k-btn small { font-size: 10px; font-weight: 700; letter-spacing: 0.04em; text-transform: none; opacity: 0.85; }
.k-btn:active:not(:disabled) { transform: translateY(2px); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.2), 0 1px 0 rgba(0,0,0,0.35); }
.k-btn:hover:not(:disabled), .k-btn:focus-visible { filter: brightness(1.12); }
.k-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.k-primary { background: linear-gradient(180deg, #7dff8a, #2fcf4a); color: #0d2a14; box-shadow: inset 0 1px 0 rgba(255,255,255,0.6), 0 3px 0 #13782a; }
.k-buy { background: linear-gradient(180deg, #ffc83a, #ff9a00); color: #3a1d00; box-shadow: inset 0 1px 0 rgba(255,255,255,0.6), 0 3px 0 #a85600; }
.k-info { background: linear-gradient(180deg, #6fc8ff, #2a72f0); box-shadow: inset 0 1px 0 rgba(255,255,255,0.5), 0 3px 0 #0a3aa8; }
.k-danger { background: linear-gradient(180deg, #ff8a7a, #e0372a); box-shadow: inset 0 1px 0 rgba(255,255,255,0.4), 0 3px 0 #7a0f0a; }
.k-ghost { background: transparent; box-shadow: inset 0 0 0 1px rgba(244,242,226,0.35); }
.k-bar { display: block; height: 8px; border-radius: 6px; background: rgba(255,255,255,0.12); overflow: hidden; }
.k-bar > i { display: block; height: 100%; border-radius: 6px; background: linear-gradient(90deg, #2fcf4a, #8dff7a); transition: width 0.4s; }
.k-bar.warn > i { background: linear-gradient(90deg, #ff9a00, #ffd23f); }
.k-bar.bad > i { background: linear-gradient(90deg, #e0372a, #ff8a7a); }
.k-stat { display: inline-flex; flex-direction: column; gap: 2px; }
.k-stat small { font-size: 9px; letter-spacing: 0.18em; color: #9fb2a7; text-transform: uppercase; }
.k-stat b { font-size: 17px; font-variant-numeric: tabular-nums; }
.k-row { display: flex; justify-content: space-between; gap: 12px; padding: 5px 0; border-bottom: 1px solid rgba(255,255,255,0.07); font-size: 12.5px; }
.k-row b { font-variant-numeric: tabular-nums; }
.k-empty { margin: 8px 0; color: #9fb2a7; font-size: 12.5px; }
.k-note { margin: 0; padding: 8px 12px; border-left: 3px solid var(--k-accent, #dce86a); background: rgba(220,232,106,0.08); color: #e7edd8; font-size: 12px; line-height: 1.5; }
.k-note.bad { border-left-color: #ff4a3d; background: rgba(255,74,61,0.1); }
.k-hint { display: inline-block; margin-right: 6px; font-size: 11.5px; font-weight: 800; white-space: nowrap; }
.k-hint.up { color: #7dff8a; } .k-hint.dn { color: #ff9a8a; }
.k-pill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 9px; border-radius: 999px; background: rgba(0,0,0,0.3); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.16); font-size: 11px; font-weight: 800; }
.k-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.k-table th { text-align: left; font-size: 9.5px; letter-spacing: 0.16em; color: #9fb2a7; padding: 4px 8px; }
.k-table td { padding: 5px 8px; border-top: 1px solid rgba(255,255,255,0.07); font-variant-numeric: tabular-nums; }
.k-table tr.me td { background: rgba(220,232,106,0.12); font-weight: 800; }
.k-scroll { max-height: calc(100vh - 220px); overflow-y: auto; scrollbar-width: thin; }
@media (max-height: 520px) {
  .k-screen { gap: 8px; }
  .k-head h2 { font-size: 20px; }
  .k-head p { font-size: 11px; }
  .k-btn { min-height: 44px; }
  .k-scroll { max-height: calc(100vh - 150px); }
  .k-cols, .k-cols.three { grid-template-columns: 1fr 1fr; }
}
`);
