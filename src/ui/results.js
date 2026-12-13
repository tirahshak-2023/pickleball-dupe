// After a match: the result, the Level change, the rewards, then Rematch /
// Continue. It owns one overlay (#results-layer) on document.body and only
// reads what meta/rewards.js applyMatch reported; it never changes the profile.
// Each step advances on a click, Enter, Space or the pad's A (pad('a') clicks
// the focused button); Skip all jumps to the buttons; Esc / pad('b') continues.
import { injectStyle, btn, esc, fmt, coins, lv, signed, stat, row, bar, note } from './kit.js';
import { chestIcon, chestName } from './chests.js';

const MOMENT_MS = 1400; // a rank-up / arena-up moment moves on by itself after this (< 1.5 s)
const FOCUSABLE = 'button:not(:disabled), [tabindex="0"]';
const n0 = (v) => Number(v) || 0;
const sum = (o) => Object.values(o || {}).reduce((a, v) => a + n0(v), 0);
const cap = (s) => String(s || '').replace(/^./, (c) => c.toUpperCase());
const stop = (e) => { e.preventDefault?.(); e.stopPropagation?.(); };
const MOVES = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

export class ResultsFlow {
  constructor() {
    this.layer = null;
    this.steps = [];
    this.at = 0;
    this.timer = null;
    this._click = (e) => this.click(e);
    this._key = (e) => this.key(e);
  }

  get open() { return !!this.layer; }

  // report: applyMatch's report, or null (tutorial, no rewards). result: the match result
  // ({ winner, games, forfeit, summary: { near, far } }). side: the player's side when there is no report.
  show(report, result = {}, { rematch = null, onDone = null, title = '', side = null } = {}) {
    this.close(false);
    const r = report?.ok ? report : null;
    this.report = r;
    this.failed = report && !report.ok ? report.message || '' : '';
    this.result = result || {};
    this.opts = { rematch, onDone, title };
    this.side = side || r?.side || 'near';
    const moments = (r?.moments || []).filter((m) => m.kind === 'rank-up' || m.kind === 'arena-up');
    this.steps = [{ kind: 'result' }, ...(r ? [...moments.map((m) => ({ kind: 'moment', m })), { kind: 'level' }, { kind: 'rewards' }] : []), { kind: 'end' }];
    this.prevFocus = document.activeElement || null;
    document.getElementById('results-layer')?.remove();
    const el = document.createElement('div');
    el.id = 'results-layer';
    el.className = 'rs-layer';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', title || 'Match results');
    el.addEventListener('click', this._click);
    document.addEventListener('keydown', this._key, true);
    document.addEventListener('keyup', this._key, true);
    document.body.appendChild(el);
    this.layer = el;
    this.go(0);
    return this;
  }

  get step() { return this.steps[this.at]; }
  next() { this.go(this.at + 1); }

  go(i) {
    if (!this.layer) return;
    clearTimeout(this.timer);
    this.timer = null;
    this.at = Math.max(0, Math.min(i, this.steps.length - 1));
    const s = this.step;
    this.layer.innerHTML = s.kind === 'moment' ? this.moment(s.m) : this.card(s.kind);
    this.layer.querySelector('.rs-primary')?.focus({ preventScroll: true });
    if (s.kind === 'moment') {
      const at = this.at;
      this.timer = setTimeout(() => { if (this.layer && this.at === at) this.next(); }, MOMENT_MS);
    }
  }

  // Rematch / Continue: close first, then hand over.
  finish(fn) {
    if (!this.layer) return;
    this.close();
    if (typeof fn === 'function') fn();
  }

  close(restore = true) {
    clearTimeout(this.timer);
    this.timer = null;
    if (!this.layer) return;
    document.removeEventListener('keydown', this._key, true);
    document.removeEventListener('keyup', this._key, true);
    this.layer.removeEventListener('click', this._click);
    this.layer.remove();
    this.layer = null;
    if (restore && this.prevFocus?.isConnected) this.prevFocus.focus?.({ preventScroll: true });
    this.prevFocus = null;
  }

  click(e) {
    if (!this.layer) return;
    const el = e.target?.closest?.('[data-act]');
    const act = el && this.layer.contains(el) && !el.disabled ? el.dataset.act : null;
    if (act === 'rematch') return this.finish(this.opts.rematch);
    if (act === 'continue') return this.finish(this.opts.onDone);
    if (act === 'skip') return this.go(this.steps.length - 1);
    if (this.step.kind !== 'end') this.next();
  }

  // Enter / Space / pad A: click the focused button, or advance.
  press() {
    const f = document.activeElement;
    if (f && this.layer.contains(f) && f.dataset?.act) f.click();
    else if (this.step.kind !== 'end') this.next();
    else this.layer.querySelector('.rs-primary')?.focus({ preventScroll: true });
  }

  move(dir) {
    const list = [...this.layer.querySelectorAll(FOCUSABLE)];
    if (!list.length) return;
    const i = list.indexOf(document.activeElement);
    list[i < 0 ? 0 : (i + dir + list.length) % list.length].focus({ preventScroll: true });
  }

  key(e) {
    if (!this.layer) return;
    const k = e.key;
    if (e.type === 'keyup') { if (k === 'Enter' || k === ' ') stop(e); return; }
    if (k === 'Escape') { stop(e); return this.finish(this.opts.onDone); }
    if (k === 'Enter' || k === ' ') { stop(e); if (!e.repeat) this.press(); return; }
    if (k === 'Tab') { stop(e); return this.move(e.shiftKey ? -1 : 1); }
    if (MOVES[k]) { stop(e); this.move(MOVES[k]); }
  }

  // Gamepad: 'a' presses, 'b' continues, d-pad moves focus. Returns true when handled.
  pad(button) {
    if (!this.layer) return false;
    if (button === 'a') this.press();
    else if (button === 'b') this.finish(this.opts.onDone);
    else if (button === 'up' || button === 'left') this.move(-1);
    else if (button === 'down' || button === 'right') this.move(1);
    else return false;
    return true;
  }

  outcome() {
    const r = this.report, res = this.result, side = this.side;
    const opp = side === 'near' ? 'far' : 'near';
    const forfeit = r ? r.forfeit : res.forfeit === side ? 'me' : res.forfeit === opp ? 'opponent' : null;
    const over = !!r || !!forfeit || res.winner === 'near' || res.winner === 'far';
    const won = r ? r.won : forfeit ? forfeit === 'opponent' : res.winner === side;
    const word = !over ? 'MATCH OVER' : forfeit === 'me' ? 'FORFEIT' : won ? 'WIN' : 'LOSS';
    return { opp, forfeit, word, cls: !over ? 'over' : forfeit === 'me' ? 'ff' : won ? 'win' : 'loss' };
  }

  games(opp) {
    const list = Array.isArray(this.result.games) && this.result.games.length ? this.result.games : this.report?.score?.games || [];
    const html = list.map((g, i) => {
      const a = n0(g[this.side]), b = n0(g[opp]);
      return `<span class="${a > b ? 'w' : ''}"><small>Game ${i + 1}</small>${a}–${b}</span>`;
    }).join('');
    return html ? `<div class="rs-games" aria-label="Score by game">${html}</div>` : '';
  }

  card(kind) {
    const pages = this.steps.filter((s) => s.kind !== 'moment');
    const idx = pages.indexOf(this.step);
    const dots = pages.map((_, i) => `<i class="${i === idx ? 'on' : i < idx ? 'past' : ''}"></i>`).join('');
    const end = kind === 'end';
    const body = kind === 'result' ? this.resultPage() : kind === 'level' ? this.levelPage() : kind === 'rewards' ? this.rewardsPage() : this.endPage();
    const actions = end
      ? (this.opts.rematch ? btn('Rematch', 'rematch', { kind: 'info' }) : '') + btn('Continue', 'continue', { kind: 'primary', cls: 'rs-primary' })
      : btn('Next', 'next', { kind: 'primary', cls: 'rs-primary' });
    return `<section class="rs-card rs-${kind}"><div class="rs-top"><span class="rs-kick">${esc(this.opts.title || 'Match results')}</span>`
      + `<span class="rs-dots" aria-hidden="true">${dots}</span>${end ? '' : btn('Skip all', 'skip', { kind: 'ghost', cls: 'rs-skip' })}</div>`
      + `<div class="rs-body" aria-live="polite">${body}</div><div class="rs-act">${actions}</div></section>`;
  }

  resultPage() {
    const o = this.outcome();
    const s = this.result.summary?.[this.side];
    const stats = s ? [
      ['Shots', fmt(s.shots)], ['Winners', fmt(s.winners)], ['Errors', fmt(s.errors)],
      ['Longest rally', fmt(s.longestRally)], ['Fastest', `${fmt(s.fastestMph)} mph`], ['Specials', fmt(sum(s.specials))],
    ].map(([l, v]) => stat(l, v)).join('') : '';
    const sub = o.forfeit === 'me' ? 'You left the match.' : o.forfeit === 'opponent' ? 'Your opponent left the match.' : '';
    return `<h2 class="rs-big rs-${o.cls}">${o.word}</h2>${sub ? `<p class="rs-sub">${sub}</p>` : ''}${this.games(o.opp)}`
      + (stats ? `<div class="rs-stats">${stats}</div>` : '') + (this.failed ? note(esc(this.failed)) : '');
  }

  levelDelta() {
    const L = this.report?.level || {};
    return Math.round((n0(L.after) - n0(L.before)) * 100) / 100;
  }

  levelPage() {
    const r = this.report, L = r.level || {};
    if (!L.counted) {
      return `<h2 class="rs-mid">${r.ranked ? 'Level unchanged' : 'Practice: Level unchanged'}</h2>`
        + `<div class="rs-lv"><b>${lv(L.after)}</b></div><p class="rs-why">${esc(L.message || 'This match does not change your Level.')}</p>`;
    }
    const d = this.levelDelta();
    const rank = L.rank?.after?.name ? ` · ${esc(L.rank.after.name)}${L.provisional ? ' (provisional)' : ''}` : '';
    return `<h2 class="rs-mid">${d > 0 ? 'Level up' : d < 0 ? 'Level down' : 'Level unchanged'}</h2>`
      + `<div class="rs-lv"><span>${lv(L.before)}</span><i aria-hidden="true">→</i><b>${lv(L.after)}</b><em class="${d < 0 ? 'down' : 'up'}">${signed(d)}</em></div>`
      + `<p class="rs-sub">${esc(cap(r.ladder))}${rank}</p><p class="rs-why">${esc(L.why || '')}</p>`;
  }

  moment(m) {
    const rank = m.kind === 'rank-up';
    const big = rank ? esc(m.rank?.name || 'New rank') : `Arena ${n0(m.arena?.order)}`;
    const sub = rank ? `${esc(cap(m.ladder))} ladder` : (m.opened?.length > 1 ? `${m.opened.length} new arenas are open in Play.` : 'A new arena is open in Play.');
    return `<div class="rs-moment rs-m-${rank ? 'rank' : 'arena'}" role="alert"><div class="rs-pop">`
      + `<small>${rank ? 'Rank up!' : 'New arena!'}</small><b>${big}</b><p>${sub}</p></div>`
      + btn('Continue', 'next', { kind: 'ghost', cls: 'rs-primary rs-tap' }) + '</div>';
  }

  rewardsPage() {
    const r = this.report, c = r.chest, qs = r.quests || {}, s = r.season || {};
    const parts = r.coins?.parts || [];
    const coinRows = parts.length > 1 ? parts.map((x) => row(esc(cap(x.why)), coins(x.coins))).join('') : '';
    const chest = c?.dropped
      ? `<div class="rs-chest">${chestIcon(c.type)}<span><b>${esc(chestName(c.type))}</b><small>Dropped into slot ${n0(c.slot) + 1}</small></span></div>`
      : c ? note(esc(c.message || 'No chest this time.')) : r.ranked ? '' : note('Chests drop only from ranked wins.');
    const quests = (qs.progressed || []).map((q) => `<div class="rs-q${q.done ? ' done' : ''}"><span>${esc(q.title)}</span>`
      + `<b>${q.done ? `✓ ${coins(q.reward?.coins)}` : `${fmt(q.progress)}/${fmt(q.target)}`}</b>${bar(q.target ? q.progress / q.target : 0)}</div>`).join('');
    const bonus = qs.bonus ? note(`All daily quests done: ${coins(qs.bonus.coins)} and ${fmt(qs.bonus.season)} season points.`) : '';
    const tier = n0(s.tierAfter) > n0(s.tierBefore) ? note(`Season tier ${n0(s.tierAfter)} reached.`) : '';
    const skip = [r.level?.why, r.level?.message, c?.message];
    const notes = (r.notes || []).filter((t) => t && !skip.includes(t)).map((t) => note(esc(t))).join('');
    return `<h2 class="rs-mid">Rewards</h2><div class="rs-coins"><small>Coins earned</small><b>${coins(r.coins?.total)}</b></div>${coinRows}${chest}`
      + `<h3>Quests</h3>${quests || note('No quest progress this match.')}${bonus}`
      + `<h3>Season</h3>${row('Season points', `+${fmt(s.added)}`)}${row('Season total', fmt(s.points))}${tier}${notes}`;
  }

  endPage() {
    const o = this.outcome(), r = this.report;
    const d = this.levelDelta();
    const bits = r ? [
      `${coins(r.coins?.total)} earned`,
      r.level?.counted ? `Level ${lv(r.level.after)} (${signed(d)})` : `Level ${lv(r.level?.after)}`,
      n0(r.season?.added) ? `+${fmt(r.season.added)} season points` : '',
      r.chest?.dropped ? `${esc(chestName(r.chest.type))} in slot ${n0(r.chest.slot) + 1}` : '',
    ].filter(Boolean).map((t) => `<span>${t}</span>`).join('') : '';
    return `<h2 class="rs-big rs-${o.cls}">${o.word}</h2>${this.games(o.opp)}${bits ? `<div class="rs-sum">${bits}</div>` : ''}`;
  }
}

injectStyle('k-results', `
.rs-layer { position: fixed; inset: 0; z-index: 70; display: flex; align-items: center; justify-content: center; padding: 12px; background: radial-gradient(ellipse at 50% 30%, rgba(20,60,36,0.92), rgba(4,10,7,0.96)); color: #f3f0e2; cursor: pointer; }
.rs-card { width: min(620px, 96vw); max-height: calc(100vh - 24px); overflow-y: auto; display: flex; flex-direction: column; gap: 12px; padding: 18px 22px; border-radius: 18px; background: linear-gradient(180deg, rgba(28,52,38,0.98), rgba(12,24,17,0.98)); box-shadow: 0 18px 60px rgba(0,0,0,0.55), inset 0 0 0 1px rgba(255,255,255,0.1); animation: rs-in 0.25s ease-out both; }
.rs-top { display: flex; align-items: center; gap: 10px; }
.rs-kick { flex: 1; font: 900 11px/1.2 inherit; letter-spacing: 0.16em; text-transform: uppercase; color: #b7c6bc; }
.rs-dots { display: flex; gap: 5px; }
.rs-dots i { width: 8px; height: 8px; border-radius: 50%; background: rgba(255,255,255,0.18); }
.rs-dots i.past { background: rgba(125,255,138,0.5); } .rs-dots i.on { background: #7dff8a; }
.rs-layer .k-btn { min-height: 48px; min-width: 120px; font-size: 13px; }
.rs-layer .rs-skip { min-width: 96px; min-height: 44px; }
.rs-body { display: flex; flex-direction: column; gap: 10px; }
.rs-body h3 { margin: 6px 0 0; font: 900 11px/1 inherit; letter-spacing: 0.16em; text-transform: uppercase; color: #b7c6bc; }
.rs-big { margin: 0; text-align: center; font-size: clamp(48px, 11vw, 88px); font-weight: 950; font-style: italic; letter-spacing: -0.02em; line-height: 1; }
.rs-win { color: #7dff8a; } .rs-loss { color: #ff8a7a; } .rs-ff { color: #ffd23f; } .rs-over { color: #fff9e7; }
.rs-mid { margin: 0; font-size: clamp(22px, 4vw, 30px); font-weight: 950; font-style: italic; color: #fff9e7; }
.rs-sub { margin: 0; text-align: center; color: #c8d4c8; font-size: 13px; }
.rs-why { margin: 0; color: #e4ecdf; font-size: 13.5px; line-height: 1.5; }
.rs-games { display: flex; justify-content: center; flex-wrap: wrap; gap: 8px; }
.rs-games span { display: inline-flex; flex-direction: column; align-items: center; min-width: 72px; padding: 6px 10px; border-radius: 10px; background: rgba(255,255,255,0.08); font: 900 20px/1.1 inherit; }
.rs-games span.w { background: rgba(125,255,138,0.16); box-shadow: inset 0 0 0 1px rgba(125,255,138,0.45); }
.rs-games small { font-size: 10px; letter-spacing: 0.1em; text-transform: uppercase; color: #b7c6bc; }
.rs-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; padding: 10px; border-radius: 12px; background: rgba(0,0,0,0.22); }
.rs-lv { display: flex; align-items: baseline; justify-content: center; gap: 12px; font-weight: 950; }
.rs-lv span { font-size: 28px; color: #b7c6bc; } .rs-lv i { font-style: normal; color: #b7c6bc; } .rs-lv b { font-size: 52px; color: #fff9e7; }
.rs-lv em { font-style: normal; font-size: 20px; padding: 2px 8px; border-radius: 8px; }
.rs-lv em.up { color: #7dff8a; background: rgba(125,255,138,0.14); } .rs-lv em.down { color: #ff8a7a; background: rgba(255,138,122,0.14); }
.rs-coins { display: flex; align-items: baseline; justify-content: space-between; } .rs-coins b { font-size: 30px; font-weight: 950; }
.rs-chest { display: flex; align-items: center; gap: 12px; padding: 10px; border-radius: 12px; background: rgba(255,255,255,0.07); }
.rs-chest span { display: flex; flex-direction: column; } .rs-chest small { color: #c8d4c8; }
.rs-q { display: grid; grid-template-columns: 1fr auto; gap: 4px 10px; font-size: 13px; } .rs-q .k-bar { grid-column: 1 / -1; }
.rs-q.done b { color: #7dff8a; }
.rs-sum { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; } .rs-sum span { padding: 6px 10px; border-radius: 10px; background: rgba(255,255,255,0.08); font-weight: 800; font-size: 13px; }
.rs-act { display: flex; justify-content: center; flex-wrap: wrap; gap: 10px; }
.rs-moment { position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 24px; background: radial-gradient(circle at 50% 45%, rgba(255,210,63,0.35), rgba(4,10,7,0.97) 60%); }
.rs-m-arena { background: radial-gradient(circle at 50% 45%, rgba(91,200,255,0.35), rgba(4,10,7,0.97) 60%); }
.rs-pop { text-align: center; animation: rs-pop 0.6s cubic-bezier(0.2, 1.6, 0.4, 1) both; }
.rs-pop small { display: block; font: 900 14px/1 inherit; letter-spacing: 0.3em; text-transform: uppercase; color: #ffd23f; }
.rs-pop b { display: block; margin: 8px 0; font-size: clamp(54px, 13vw, 120px); font-weight: 950; font-style: italic; line-height: 1; color: #fff9e7; text-shadow: 0 6px 30px rgba(255,210,63,0.5); }
.rs-pop p { margin: 0; color: #e4ecdf; font-size: 15px; }
@keyframes rs-in { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
@keyframes rs-pop { 0% { opacity: 0; transform: scale(0.4); } 60% { opacity: 1; transform: scale(1.12); } 100% { transform: scale(1); } }
@media (max-height: 520px) {
  .rs-card { max-height: calc(100vh - 12px); padding: 10px 16px; gap: 8px; }
  .rs-layer { padding: 6px; }
  .rs-big { font-size: 44px; } .rs-lv b { font-size: 36px; } .rs-pop b { font-size: 56px; }
  .rs-stats { grid-template-columns: repeat(6, 1fr); padding: 6px; }
  .rs-moment { gap: 12px; }
}
@media (prefers-reduced-motion: reduce) {
  .rs-card, .rs-pop { animation: none; }
  .rs-layer .k-bar > i { transition: none; }
}
`);
