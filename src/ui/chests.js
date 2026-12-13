// The chest reveal: the chest shakes, bursts and its contents fly in one by
// one (CSS only), with a skip that shows everything at once. It reads the
// contents a meta call already granted (chests.openChest, openFreeChest,
// store purchases, season rewards); it never changes the profile itself.
// Use it alone (mount + open) or inside another screen with attachReveal.
import { Screen, injectStyle, btn, esc, coins, fmt } from './kit.js';
import { RARITY, SLOTS } from '../gear.js';

export const CHEST_NAMES = { common: 'Common chest', rare: 'Rare chest', epic: 'Epic chest', legendary: 'Legendary chest', free: 'Free chest' };
export const chestName = (type) => CHEST_NAMES[type] || 'Chest';

// Rarity as an icon, a word and a colour (never colour alone).
export const rarityTag = (rarity) => `<span class="ui-rar r-${esc(rarity)}">◆ ${esc(RARITY[rarity]?.name || rarity)}</span>`;
export const chestIcon = (type) => `<i class="ui-chest c-${esc(type)}" aria-hidden="true"><i></i></i>`;

const FLY_START = 1.5; // seconds before the first item flies in
const FLY_GAP = 0.35; // seconds between items

export class ChestReveal extends Screen {
  constructor(ctx) {
    super(ctx);
    this.state = null;
    this.host = null;
    this.on({ 'rv-skip': () => this.skip(), 'rv-done': () => this.close() });
  }

  get active() { return !!this.state; }
  focusCollect() { (this.host || this).root?.querySelector('[data-act="rv-done"]')?.focus({ preventScroll: true }); }

  // contents: { type, coins, items: [{ id, name, rarity, slot, dup, coins }] }
  // opts: { title, extraCoins (paid alongside, e.g. a season reward), onDone }
  open(contents, opts = {}) {
    this.state = { contents: contents || { type: 'common', coins: 0, items: [] }, title: opts.title || '', extra: Math.max(0, opts.extraCoins || 0), onDone: opts.onDone || null, skipped: false };
    this.render();
    this.focusCollect();
    return this;
  }

  skip() {
    if (!this.state || this.state.skipped) return;
    this.state.skipped = true;
    this.render();
    this.focusCollect();
  }

  close() {
    const done = this.state?.onDone;
    this.state = null;
    this.render();
    done?.();
  }

  markup() {
    const s = this.state;
    if (!s) return '';
    const c = s.contents;
    const total = (c.coins || 0) + s.extra;
    const lines = [`<li class="rv-item r-coins" style="--i:0">${coins(total)}<small>Coins${s.extra ? ` (${fmt(s.extra)} reward + ${fmt(c.coins || 0)} in the chest)` : ''}</small></li>`]
      .concat((c.items || []).map((it, i) => `<li class="rv-item r-${esc(it.rarity)}" style="--i:${i + 1}"><b>${esc(it.name)}</b><small>${rarityTag(it.rarity)} · ${esc(SLOTS[it.slot]?.name || it.slot)}`
        + `${it.dup ? ` · already owned, turned into ${fmt(it.coins)} Coins` : ' · new in your Locker'}</small></li>`));
    return `<div class="rv rv-${esc(c.type)}${s.skipped ? ' rv-skipped' : ''}" role="dialog" aria-modal="true" aria-label="${esc(s.title || chestName(c.type))} contents" data-act="rv-skip" style="--rv-c:${esc(RARITY[c.type]?.color || '#ffd23f')};--rv-start:${FLY_START}s;--rv-gap:${FLY_GAP}s">`
      + `<div class="rv-chest" aria-hidden="true"><i class="rv-burst"></i><i class="rv-box"></i><i class="rv-lid"></i></div>`
      + `<h2>${esc(s.title || chestName(c.type))}</h2>`
      + `<ul class="rv-items" aria-live="polite">${lines.join('')}</ul>`
      + `<div class="rv-actions">${s.skipped ? '' : btn('Skip', 'rv-skip', { kind: 'ghost' })}${btn('Collect', 'rv-done', { kind: 'primary', cls: 'rv-go' })}</div>`
      + `<p class="rv-hint">${s.skipped ? 'Everything is in your Locker.' : 'Tap anywhere to skip'}</p>`
      + '</div>';
  }

  render() {
    if (this.host) { this.host.render(); return; }
    if (this.root) this.paint(this.markup());
  }
}

// Put a reveal inside a host screen: the host draws reveal.markup() instead
// of its own page while it is open, and routes the reveal's buttons.
export function attachReveal(host) {
  const r = new ChestReveal(host.ctx);
  r.host = host;
  host.reveal = r;
  host.on({ 'rv-skip': () => r.skip(), 'rv-done': () => r.close() });
  return r;
}

injectStyle('ui-chests', `
.ui-rar { font-weight: 900; white-space: nowrap; }
.ui-rar.r-common, .rv-item.r-common b { color: ${RARITY.common.color}; }
.ui-rar.r-rare, .rv-item.r-rare b { color: ${RARITY.rare.color}; }
.ui-rar.r-epic, .rv-item.r-epic b { color: ${RARITY.epic.color}; }
.ui-rar.r-legendary, .rv-item.r-legendary b { color: ${RARITY.legendary.color}; }
.ui-chest { position: relative; display: inline-block; width: 34px; height: 26px; flex: none; border-radius: 6px 6px 4px 4px; background: linear-gradient(180deg, var(--ch-c, #b9c4cf), rgba(0,0,0,0.35)); box-shadow: inset 0 0 0 2px rgba(0,0,0,0.35), 0 2px 0 rgba(0,0,0,0.4); }
.ui-chest > i { position: absolute; left: 0; right: 0; top: 9px; height: 3px; background: rgba(0,0,0,0.4); }
.ui-chest.c-common { --ch-c: ${RARITY.common.color}; } .ui-chest.c-rare { --ch-c: ${RARITY.rare.color}; }
.ui-chest.c-epic { --ch-c: ${RARITY.epic.color}; } .ui-chest.c-legendary { --ch-c: ${RARITY.legendary.color}; }
.ui-chest.c-free { --ch-c: #7dff8a; }
.rv { position: fixed; inset: 0; z-index: 60; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 16px; background: radial-gradient(circle at 50% 35%, rgba(40,52,80,0.94), rgba(4,7,12,0.98)); color: #fff9e7; text-align: center; }
.rv h2 { margin: 0; font-size: clamp(20px, 3.4vw, 30px); font-weight: 950; font-style: italic; }
.rv-chest { position: relative; width: 120px; height: 90px; animation: rv-shake 0.3s ease-in-out 0s 4; }
.rv-box { position: absolute; left: 0; right: 0; bottom: 0; height: 62px; border-radius: 8px; background: linear-gradient(180deg, var(--rv-c), rgba(0,0,0,0.45)); box-shadow: inset 0 0 0 3px rgba(0,0,0,0.35); }
.rv-lid { position: absolute; left: -4px; right: -4px; top: 6px; height: 28px; border-radius: 10px 10px 4px 4px; background: linear-gradient(180deg, #fff6, var(--rv-c)); box-shadow: inset 0 0 0 3px rgba(0,0,0,0.3); transform-origin: 10% 100%; animation: rv-lid 0.35s ease-out 1.2s forwards; }
.rv-burst { position: absolute; left: 50%; top: 50%; width: 320px; height: 320px; margin: -160px 0 0 -160px; border-radius: 50%; background: radial-gradient(circle, var(--rv-c) 0, transparent 62%); opacity: 0; transform: scale(0.2); animation: rv-burst 0.7s ease-out 1.2s forwards; pointer-events: none; }
.rv-items { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; max-width: min(760px, 94vw); }
.rv-item { display: flex; flex-direction: column; gap: 3px; min-width: 150px; padding: 10px 14px; border-radius: 12px; background: rgba(9,24,20,0.9); box-shadow: inset 0 0 0 2px rgba(255,255,255,0.14); font-size: 15px; font-weight: 900; opacity: 0; transform: translateY(40px) scale(0.8); animation: rv-fly 0.45s cubic-bezier(0.2, 1.4, 0.4, 1) forwards; animation-delay: calc(var(--rv-start) + var(--i) * var(--rv-gap)); }
.rv-item small { font-size: 11px; font-weight: 700; color: #c8d4c8; }
.rv-item.r-rare { box-shadow: inset 0 0 0 2px ${RARITY.rare.color}; } .rv-item.r-epic { box-shadow: inset 0 0 0 2px ${RARITY.epic.color}; }
.rv-item.r-legendary { box-shadow: inset 0 0 0 2px ${RARITY.legendary.color}, 0 0 18px ${RARITY.legendary.color}; }
.rv-actions { display: flex; gap: 10px; }
.rv-go { min-width: 160px; min-height: 52px; font-size: 16px; }
.rv-hint { margin: 0; font-size: 11px; color: #a9bbaf; }
.rv-skipped .rv-chest, .rv-skipped .rv-lid, .rv-skipped .rv-burst, .rv-skipped .rv-item { animation: none; }
.rv-skipped .rv-item { opacity: 1; transform: none; }
.rv-skipped .rv-lid { transform: rotate(-28deg) translateY(-10px); }
@keyframes rv-shake { 0%, 100% { transform: rotate(0); } 25% { transform: rotate(-7deg) scale(1.03); } 75% { transform: rotate(7deg) scale(1.03); } }
@keyframes rv-lid { to { transform: rotate(-28deg) translateY(-10px); } }
@keyframes rv-burst { 0% { opacity: 0; transform: scale(0.2); } 40% { opacity: 0.9; } 100% { opacity: 0.35; transform: scale(1); } }
@keyframes rv-fly { to { opacity: 1; transform: none; } }
@media (max-height: 520px) {
  .rv { gap: 8px; padding: 8px; }
  .rv-chest { width: 80px; height: 60px; }
  .rv-box { height: 40px; } .rv-lid { height: 20px; top: 4px; }
  .rv-item { min-width: 130px; padding: 6px 10px; font-size: 13px; }
  .rv-go { min-height: 44px; }
}
@media (prefers-reduced-motion: reduce) {
  .rv-chest, .rv-lid, .rv-burst, .rv-item { animation: none; }
  .rv-item { opacity: 1; transform: none; }
  .rv-lid { transform: rotate(-28deg) translateY(-10px); }
}
`);
