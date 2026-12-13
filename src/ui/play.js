// The PLAY side sheet: pick the mode (Quick Play against bots, Online, or
// Crew), the format and the opponent, see what the match can earn
// (rewards.matchPreview), then PLAY hands one match config to ctx.play.
// The last choices are remembered in p.seen.playPrefs, so the hub's PLAY is
// two taps from a match. Also exports the shared chip and arena picture
// helpers the other Quick Play screens use.
import { Screen, injectStyle, btn, esc, lv, note, coins } from './kit.js';
import { matchPreview, ensureMeta } from '../meta/rewards.js';
import { levelOf, arenaOf, LADDERS, LADDER_NAMES } from '../meta/ladder.js';
import { ARENAS, arenaById } from '../meta/arenas.js';
import { rankOf, LEVEL_MIN, LEVEL_MAX } from '../meta/rating.js';
import { COINS } from '../meta/economy.js';

export const BOT_STYLES = [
  ['allround', 'All-round', 'A bit of everything'],
  ['banger', 'Banger', 'Hits hard and low'],
  ['dinker', 'Dinker', 'Soft game at the kitchen'],
  ['lobber', 'Lobber', 'Pushes you back with lobs'],
  ['counter', 'Counter', 'Blocks and counters your pace'],
];
export const ONLINE_FORMATS = [
  ['partner', 'Friend Match', 'You vs a friend, each with a computer partner'],
  ['team', 'Team Up', 'You and a friend vs a computer pair'],
  ['full', 'Full Court', 'Four players on four devices'],
];
const MODE_CHIPS = [['quick', 'Quick Play', 'Against bots'], ['online', 'Online', 'Against people'], ['crew', 'Crew', 'Your crew']];
const LEVEL_STEP = 0.25; // the bot Level moves in steps of this size
const ONLINE_TARGET = 5; // Online games are always to 5
const PREF_DEFAULTS = { v: 1, mode: 'quick', ladder: 'singles', target: 11, bestOf: 1, botLevel: null, botStyle: 'allround', arena: null, ranked: true, onlineFormat: 'partner', onlineBestOf: 1 };
const STYLE_IDS = BOT_STYLES.map((s) => s[0]);
const ONLINE_IDS = ONLINE_FORMATS.map((s) => s[0]);

const snap = (x) => Math.max(LEVEL_MIN, Math.min(LEVEL_MAX, Math.round((Number(x) || LEVEL_MIN) / LEVEL_STEP) * LEVEL_STEP));
export const defaultBotLevel = (p, ladder) => snap(levelOf(p, ladder));
export const unlockedArenas = (p) => ARENAS.filter((a) => a.order <= arenaOf(p).order);

// The remembered choices, always complete and valid.
export function playPrefs(p) {
  const s = p?.seen && typeof p.seen.playPrefs === 'object' && p.seen.playPrefs ? p.seen.playPrefs : {};
  const o = { ...PREF_DEFAULTS, ...s };
  if (!['quick', 'online'].includes(o.mode)) o.mode = 'quick';
  if (!LADDERS.includes(o.ladder)) o.ladder = 'singles';
  o.target = Number(o.target) === 5 ? 5 : 11;
  o.bestOf = Number(o.bestOf) === 3 ? 3 : 1;
  o.onlineBestOf = Number(o.onlineBestOf) === 3 ? 3 : 1;
  o.botLevel = o.botLevel == null || !Number.isFinite(Number(o.botLevel)) ? null : snap(o.botLevel);
  if (!STYLE_IDS.includes(o.botStyle)) o.botStyle = 'allround';
  if (!ONLINE_IDS.includes(o.onlineFormat)) o.onlineFormat = 'partner';
  o.ranked = o.ranked !== false;
  return o;
}

export function savePlayPrefs(p, patch = {}) {
  if (!p.seen || typeof p.seen !== 'object') p.seen = {};
  p.seen.playPrefs = { ...playPrefs(p), ...patch };
  return playPrefs(p);
}

// The config ctx.play receives.
export function playConfig(p, prefs = playPrefs(p)) {
  const online = prefs.mode === 'online';
  const arenas = unlockedArenas(p);
  const arena = arenas.find((a) => a.id === prefs.arena) || arenaOf(p);
  return {
    kind: online ? (prefs.ranked ? 'online' : 'online-friendly') : 'quick',
    ladder: prefs.ladder,
    format: online ? { target: ONLINE_TARGET, bestOf: prefs.ranked ? 1 : prefs.onlineBestOf, winBy: 2 } : { target: prefs.target, bestOf: prefs.bestOf, winBy: 2 },
    botLevel: online ? null : prefs.botLevel ?? defaultBotLevel(p, prefs.ladder),
    botStyle: online ? null : prefs.botStyle,
    arena: online ? arenaOf(p).id : arena.id,
    onlineFormat: online ? (prefs.ladder === 'singles' ? 'singles' : prefs.onlineFormat) : null,
  };
}

const KIND_NAMES = { quick: 'Quick Play', online: 'Online ranked', 'online-friendly': 'Online friendly' };
// "Quick Play · Singles · 1 game to 11"
export function formatLabel(cfg) {
  const f = cfg.format;
  const len = f.bestOf === 3 ? `best of 3 to ${f.target}` : `1 game to ${f.target}`;
  return `${KIND_NAMES[cfg.kind] || 'Quick Play'} · ${LADDER_NAMES[cfg.ladder] || 'Singles'} · ${len}`;
}

// The reward preview context for rewards.matchPreview.
export const previewCtx = (cfg) => ({ mode: cfg.kind, ladder: cfg.ladder, format: cfg.format, opponent: cfg.kind === 'quick' ? { isBot: true, level: cfg.botLevel } : null });

// A selectable chip (a real button: keyboard, gamepad and touch).
export function chip(label, act, id, on, sub = '', extra = '') {
  return `<button type="button" class="k-btn k-ghost ui-chip${on ? ' on' : ''}" data-act="${esc(act)}" data-id="${esc(id)}" aria-pressed="${on ? 'true' : 'false'}"${extra}>`
    + `<span class="k-btn-l">${label}</span>${sub ? `<small>${sub}</small>` : ''}</button>`;
}

// The arena picture placeholder: theme colours and a court, the art
// direction as its text alternative (no venue names anywhere).
// decor: a small swatch inside a labelled control (hidden from screen readers).
export function arenaArt(arena, { cls = '', label = true, decor = false } = {}) {
  const t = arena.theme;
  const role = decor ? 'aria-hidden="true"' : `role="img" aria-label="${esc(arena.picture)}"`;
  return `<span class="ui-art ${cls}" ${role} style="--ar-p:${t.primary};--ar-s:${t.secondary};--ar-a:${t.accent}">`
    + `<i class="ui-art-sky" aria-hidden="true"></i><i class="ui-art-court" aria-hidden="true"></i>`
    + (label ? `<span class="ui-art-n">Arena ${arena.order} of ${ARENAS.length}</span>` : '') + '</span>';
}

const group = (label, body, cls = '') => `<div class="ps-group ${cls}"><div class="ps-label">${label}</div><div class="ps-chips">${body}</div></div>`;

export class PlaySheet extends Screen {
  constructor(ctx) {
    super(ctx);
    this._input = (e) => this.onRange(e, false);
    this._change = (e) => this.onRange(e, true);
    this.on({
      close: () => this.ctx.go('hub'),
      mode: (d) => (d.id === 'crew' ? this.ctx.go('crew') : this.set({ mode: d.id })),
      ladder: (d) => this.set({ ladder: d.id, botLevel: null }),
      target: (d) => this.set({ target: Number(d.id) }),
      bestof: (d) => this.set({ bestOf: Number(d.id) }),
      obestof: (d) => this.set({ onlineBestOf: Number(d.id) }),
      ranked: (d) => this.set({ ranked: d.id === 'ranked' }),
      ofmt: (d) => this.set({ onlineFormat: d.id }),
      style: (d) => this.set({ botStyle: d.id }),
      arena: (d) => this.set({ arena: d.id }),
      'lvl-down': () => this.set({ botLevel: snap(this.cfg().botLevel - LEVEL_STEP) }),
      'lvl-up': () => this.set({ botLevel: snap(this.cfg().botLevel + LEVEL_STEP) }),
      'lvl-me': () => this.set({ botLevel: null }),
      go: () => this.go(),
    });
  }

  mount(root) {
    if (this.root !== root) {
      this.root?.removeEventListener('input', this._input);
      this.root?.removeEventListener('change', this._change);
      root.addEventListener('input', this._input);
      root.addEventListener('change', this._change);
    }
    return super.mount(root);
  }

  p() { const p = this.ctx.profile(); ensureMeta(p, this.ctx.now()); return p; }
  cfg() { return playConfig(this.p()); }
  set(patch) { savePlayPrefs(this.p(), patch); this.ctx.commit(); this.render(); }

  // The bot Level slider: live text while dragging, saved when let go.
  onRange(e, done) {
    const el = e.target;
    if (!el?.dataset || el.dataset.input !== 'botLevel') return;
    const v = snap(el.value);
    savePlayPrefs(this.p(), { botLevel: v });
    if (done) { this.ctx.commit(); this.render(); return; }
    const out = this.root?.querySelector('[data-out="botLevel"]');
    if (out) out.textContent = `${lv(v)} · ${rankOf(v).name}`;
  }

  go() {
    const p = this.p();
    const cfg = this.cfg();
    const pre = matchPreview(p, previewCtx(cfg), this.ctx.now());
    if (pre.slotsFull) {
      this.ctx.confirm({
        title: 'Chest slots full — play anyway?',
        html: `<p>All four chest slots are full, so a win now will not drop a chest.</p><p>Open or unlock a chest first to make room, or play anyway.</p>`,
        ok: 'Play anyway',
        onOk: () => this.ctx.play(cfg),
      });
      return;
    }
    this.ctx.play(cfg);
  }

  quickBody(p, prefs, cfg) {
    const mine = defaultBotLevel(p, prefs.ladder);
    const arenas = unlockedArenas(p);
    const next = ARENAS[arenaOf(p).order] || null;
    return group('Format', LADDERS.map((l) => chip(LADDER_NAMES[l], 'ladder', l, prefs.ladder === l)).join(''))
      + group('Game to', [5, 11].map((t) => chip(String(t), 'target', t, prefs.target === t)).join('')
        + [1, 3].map((n) => chip(n === 3 ? 'Best of 3' : '1 game', 'bestof', n, prefs.bestOf === n)).join(''))
      + `<div class="ps-group"><div class="ps-label">Bot Level</div><div class="ps-level">`
      + btn('−', 'lvl-down', { disabled: cfg.botLevel <= LEVEL_MIN, cls: 'ps-step', title: 'Lower bot Level' })
      + `<b class="ps-lv" data-out="botLevel" aria-live="polite">${lv(cfg.botLevel)} · ${esc(rankOf(cfg.botLevel).name)}</b>`
      + btn('+', 'lvl-up', { disabled: cfg.botLevel >= LEVEL_MAX, cls: 'ps-step', title: 'Raise bot Level' })
      + chip('My Level', 'lvl-me', 'me', prefs.botLevel == null || prefs.botLevel === mine, lv(mine)) + '</div>'
      + `<input class="ps-range" type="range" min="${LEVEL_MIN}" max="${LEVEL_MAX}" step="${LEVEL_STEP}" value="${cfg.botLevel}" data-input="botLevel" aria-label="Bot Level"></div>`
      + group('Bot style', BOT_STYLES.map(([id, name, sub]) => chip(name, 'style', id, prefs.botStyle === id, sub)).join(''), 'wide')
      + group('Arena', arenas.map((a) => chip(`${arenaArt(a, { cls: 'mini', label: false, decor: true })}Arena ${a.order}`, 'arena', a.id, cfg.arena === a.id)).join('')
        + (next ? `<small class="ps-more">Arena ${next.order} opens at Level ${lv(next.minLevel)}</small>` : ''), 'wide');
  }

  onlineBody(p, prefs) {
    return group('Match', chip('Ranked', 'ranked', 'ranked', prefs.ranked, 'Moves your Level') + chip('Friendly', 'ranked', 'friendly', !prefs.ranked, 'No Level change'))
      + group('Format', LADDERS.map((l) => chip(LADDER_NAMES[l], 'ladder', l, prefs.ladder === l, `Level ${lv(levelOf(p, l))}`)).join(''))
      + (prefs.ladder === 'singles' ? '' : group('Who plays', ONLINE_FORMATS.map(([id, name, sub]) => chip(name, 'ofmt', id, prefs.onlineFormat === id, sub)).join(''), 'wide'))
      + (prefs.ranked ? `<p class="ps-fixed">Ranked matches are one game to ${ONLINE_TARGET}, win by 2.</p>`
        : group(`Games to ${ONLINE_TARGET}`, [1, 3].map((n) => chip(n === 3 ? 'Best of 3' : '1 game', 'obestof', n, prefs.onlineBestOf === n)).join('')));
  }

  previewBody(p, cfg) {
    const pre = matchPreview(p, previewCtx(cfg), this.ctx.now());
    const pay = COINS[cfg.kind] || COINS.quick;
    return `<div class="ps-preview" aria-label="What this match can earn">`
      + `<span class="k-pill">${coins(pay.win)} win · ${coins(pay.loss)} loss</span>`
      + `<span class="k-pill">${pre.levelMoves ? '▲▼ Level moves' : '— Level stays'}</span>`
      + `<span class="k-pill">${pre.chestPossible ? '▣ Chest on a win' : '□ No chest'}</span></div>`
      + pre.notes.map((n) => note(esc(n), pre.slotsFull ? 'bad' : '')).join('');
  }

  render() {
    if (!this.root) return;
    const p = this.p();
    const prefs = playPrefs(p);
    const cfg = playConfig(p, prefs);
    this.paint(`<div class="ps-scrim" data-act="close" aria-hidden="true"></div>`
      + `<aside class="ps-sheet" role="dialog" aria-label="Play">`
      + `<div class="ps-top"><h2>Play</h2>${btn('✕', 'close', { kind: 'ghost', title: 'Close', cls: 'ps-x' })}</div>`
      + `<div class="ps-modes">${MODE_CHIPS.map(([id, name, sub]) => chip(name, 'mode', id, prefs.mode === id, sub)).join('')}</div>`
      + `<div class="ps-body">${prefs.mode === 'online' ? this.onlineBody(p, prefs) : this.quickBody(p, prefs, cfg)}${this.previewBody(p, cfg)}</div>`
      + `<div class="ps-foot"><small>${esc(formatLabel(cfg))}</small>${btn('Play', 'go', { kind: 'primary', cls: 'ps-go' })}</div>`
      + '</aside>');
  }
}

injectStyle('ui-play', `
.ui-chip { min-height: 44px; min-width: 44px; text-transform: none; letter-spacing: 0.02em; font-size: 12.5px; }
.ui-chip.on { background: rgba(220,232,106,0.2); box-shadow: inset 0 0 0 2px var(--k-accent, #dce86a), 0 3px 0 rgba(0,0,0,0.35); color: #fff9e7; }
.ui-chip.on > .k-btn-l::before { content: '✓ '; }
.ui-art { position: relative; display: block; overflow: hidden; min-height: 120px; border-radius: 14px; background: linear-gradient(180deg, var(--ar-s) 0%, var(--ar-p) 100%); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.18); }
.ui-art-sky { position: absolute; inset: 0; background: radial-gradient(circle at 72% 18%, var(--ar-a) 0, transparent 32%), linear-gradient(180deg, transparent 55%, rgba(0,0,0,0.35)); opacity: 0.75; }
.ui-art-court { position: absolute; left: 20%; right: 20%; bottom: 8%; height: 46%; border: 2px solid var(--ar-a); background: linear-gradient(90deg, transparent 49%, var(--ar-a) 49%, var(--ar-a) 51%, transparent 51%), rgba(0,0,0,0.2); transform: perspective(260px) rotateX(52deg); transform-origin: bottom; }
.ui-art-n { position: absolute; left: 10px; bottom: 8px; padding: 3px 9px; border-radius: 999px; background: rgba(0,0,0,0.45); font-size: 11px; font-weight: 900; letter-spacing: 0.08em; color: #fff; }
.ui-art.mini { display: inline-block; width: 34px; min-height: 0; height: 22px; margin-right: 6px; vertical-align: middle; border-radius: 6px; }
.ui-art.mini .ui-art-court { border-width: 1px; }
.ps-scrim { position: fixed; inset: 0; z-index: 40; background: rgba(0,0,0,0.45); }
.ps-sheet { position: fixed; top: 0; right: 0; bottom: 0; z-index: 41; width: min(460px, 94vw); display: flex; flex-direction: column; gap: 10px; padding: 14px max(14px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) 14px; background: rgba(9,24,20,0.97); box-shadow: -12px 0 32px rgba(0,0,0,0.45); color: #f3f0e2; animation: ps-in 0.22s ease-out; }
@keyframes ps-in { from { transform: translateX(40px); opacity: 0; } to { transform: none; opacity: 1; } }
.ps-top { display: flex; justify-content: space-between; align-items: center; }
.ps-top h2 { margin: 0; font-size: 26px; font-weight: 950; font-style: italic; }
.ps-x { min-width: 44px; min-height: 44px; }
.ps-modes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.ps-body { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; padding-right: 4px; scrollbar-width: thin; }
.ps-label { margin-bottom: 4px; font-size: 9.5px; font-weight: 900; letter-spacing: 0.18em; text-transform: uppercase; color: #9fb2a7; }
.ps-chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.ps-group.wide .ui-chip { flex: 1 1 128px; }
.ps-level { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ps-step { min-width: 48px; min-height: 44px; font-size: 20px; }
.ps-lv { min-width: 130px; text-align: center; font-size: 16px; font-variant-numeric: tabular-nums; }
.ps-range { width: 100%; height: 32px; margin-top: 4px; accent-color: var(--k-accent, #dce86a); }
.ps-more, .ps-fixed { color: #a9bbaf; font-size: 11.5px; margin: 0; }
.ps-preview { display: flex; flex-wrap: wrap; gap: 6px; }
.ps-foot { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding-top: 8px; border-top: 1px solid rgba(255,255,255,0.12); }
.ps-foot small { color: #c8d4c8; font-size: 11.5px; }
.ps-go { min-height: 56px; min-width: 150px; font-size: 18px; }
@media (max-height: 520px) {
  .ps-sheet { gap: 6px; padding-top: 8px; padding-bottom: max(8px, env(safe-area-inset-bottom)); }
  .ps-top h2 { font-size: 20px; }
  .ps-body { gap: 6px; }
  .ps-group.wide .ui-chip { flex-basis: 110px; }
  .ui-chip small { font-size: 9px; }
  .ps-go { min-height: 48px; }
  .ui-art { min-height: 90px; }
}
@media (prefers-reduced-motion: reduce) { .ps-sheet { animation: none; } }
`);
