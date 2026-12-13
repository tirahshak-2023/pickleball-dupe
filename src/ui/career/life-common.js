// Shared pieces for the Career life tabs (Body, Staff, ...): section headers,
// the empty state, Career money (always $, never Coins), a confirm wrapper and
// a planWeek runner that toasts the result and saves.
import { injectStyle, esc, fmt } from '../kit.js';
import { planWeek } from '../../career/index.js';

export const lifeCareer = (ctx) => ctx?.profile?.()?.career || null;

// Career money: "$1,250", "−$40".
export const cash = (n) => `${Number(n) < 0 ? '−' : ''}$${fmt(Math.abs(Number(n) || 0))}`;
export const perWeek = (n) => `${cash(n)} a week`;

export const cap = (s) => { const t = String(s ?? ''); return t ? t[0].toUpperCase() + t.slice(1) : ''; };
// 'heavy-weights' -> 'heavy weights'
export const plain = (id) => String(id ?? '').replace(/[-_]+/g, ' ').trim();

export const section = (title, sub = '', right = '') => `<div class="cl-sec"><div><h3>${title}</h3>${sub ? `<small>${sub}</small>` : ''}</div>${right ? `<div class="cl-sec-r">${right}</div>` : ''}</div>`;

export const nothing = (text = 'Nothing here yet') => `<p class="k-empty cl-empty">${text}</p>`;

export const chips = (items = [], cls = '') => (items.length ? `<span class="cl-chips">${items.map((t) => `<span class="cl-chip ${cls}">${t}</span>`).join('')}</span>` : '');

// A word on a bar. words runs worst to best; an unknown word gets no bar.
export function meter(label, word, words, help = '') {
  if (!word) return '';
  const i = Array.isArray(words) ? words.indexOf(word) : -1;
  const level = i < 0 ? null : (i + 1) / words.length;
  const cls = i === 0 ? 'bad' : i === 1 && words.length > 3 ? 'warn' : '';
  return `<div class="cl-meter"><div class="cl-meter-h"><small>${label}</small><b>${esc(cap(word))}</b></div>`
    + (level === null ? '' : `<i class="k-bar ${cls}" role="img" aria-label="${esc(`${label}: ${word}`)}"><i style="width:${Math.round(level * 100)}%"></i></i>`)
    + (help ? `<p>${help}</p>` : '') + '</div>';
}

// A pressed/unpressed choice button (keyboard and gamepad focusable).
export function toggle(label, act, { on = false, id = '', title = '' } = {}) {
  return `<button type="button" class="k-btn k-ghost cl-tog${on ? ' on' : ''}" aria-pressed="${on}" data-act="${esc(act)}" data-id="${esc(id)}"${title ? ` title="${esc(title)}"` : ''}><span class="k-btn-l">${label}</span></button>`;
}

// Ask first when the shell has a confirm dialog; otherwise just do it.
export function confirmAction(ctx, { title, html = '', ok = 'OK', kind } = {}, run) {
  if (!ctx?.confirm) { run(); return; }
  ctx.confirm({ title, html, ok, kind, onOk: run });
}

// planWeek, then save, toast the outcome (okText may be a function of the
// result) and re-render. Returns the planWeek result.
export function runPlan(screen, plan, okText = 'Done.') {
  const career = lifeCareer(screen.ctx);
  if (!career) return null;
  const res = planWeek(career, plan);
  const bad = (res.results || []).find((r) => !r.ok);
  const msg = res.ok ? (typeof okText === 'function' ? okText(res) : okText) : (bad?.message || res.message || 'That did not work.');
  screen.ctx.commit?.();
  screen.ctx.toast?.(esc(msg), 2600);
  screen.render?.();
  return res;
}

injectStyle('k-career-life', `
.cl-life { display: flex; flex-direction: column; gap: 12px; color: #f3f0e2; }
.cl-sec { display: flex; justify-content: space-between; align-items: flex-end; gap: 10px; margin-top: 4px; padding-bottom: 5px; border-bottom: 1px solid rgba(255,255,255,0.12); }
.cl-sec h3 { margin: 0; font-size: 12px; font-weight: 900; letter-spacing: 0.16em; text-transform: uppercase; color: #fff9e7; }
.cl-sec small { display: block; margin-top: 2px; color: #a9bbaf; font-size: 11.5px; }
.cl-sec-r { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; font-size: 12px; font-weight: 800; }
.cl-empty { margin: 0; padding: 14px; border-radius: 12px; background: rgba(255,255,255,0.05); text-align: center; }
.cl-meters { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; }
.cl-meter { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: 12px; background: rgba(9,24,20,0.86); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.12); }
.cl-meter-h { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.cl-meter-h small { font-size: 9.5px; font-weight: 800; letter-spacing: 0.16em; text-transform: uppercase; color: #9fb2a7; }
.cl-meter-h b { font-size: 15px; }
.cl-meter p, .cl-effect { margin: 0; color: #c8d4c8; font-size: 11.5px; line-height: 1.45; }
.cl-chips { display: inline-flex; flex-wrap: wrap; gap: 5px; }
.cl-chip { padding: 3px 9px; border-radius: 999px; background: rgba(0,0,0,0.3); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.16); font-size: 11px; font-weight: 800; }
.cl-chip.up { color: #7dff8a; } .cl-chip.dn { color: #ff9a8a; }
.cl-cert { font-size: 18px; font-weight: 950; font-style: italic; }
.cl-cert.fit { color: #7dff8a; } .cl-cert.restricted { color: #ffd23f; } .cl-cert.unfit { color: #ff8a7a; }
.cl-notes { margin: 0; padding-left: 18px; font-size: 12.5px; line-height: 1.5; color: #dfe7da; }
.cl-terms { display: flex; gap: 6px; flex-wrap: wrap; }
.cl-tog.on { box-shadow: inset 0 0 0 2px var(--k-accent, #dce86a); color: #fff9e7; background: rgba(220,232,106,0.14); }
.cl-life .k-btn { min-height: 44px; min-width: 44px; }
.cl-life .k-btn:focus-visible { outline: 3px solid var(--k-accent, #dce86a); outline-offset: 2px; }
@media (max-height: 520px) {
  .cl-life { gap: 8px; }
  .cl-sec { margin-top: 0; }
  .cl-meters { grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 6px; }
  .cl-meter { padding: 7px 10px; gap: 4px; }
  .cl-meter p { display: none; }
  .cl-life .k-grid { grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 8px; }
  .cl-life .k-card { padding: 8px 10px; gap: 6px; }
  .cl-cert { font-size: 15px; }
}
`);
