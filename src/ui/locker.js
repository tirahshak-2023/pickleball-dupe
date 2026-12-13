// The Locker: what you wear in each slot (paddle, shoes, apparel, grip and
// support, plus headwear and eyewear that are looks only). Effects are shown
// as small plain-English hints, with the tier lock of the player's arena.
// Equipping calls src/gear.js equip, then ctx.dress() so the 3D player
// changes at once. Also exports effectPhrases for the shop's cards.
import { Screen, injectStyle, btn, esc, head, tabs, note } from './kit.js';
import { ensureMeta } from '../meta/rewards.js';
import { ARENAS } from '../meta/arenas.js';
import { SLOTS, SLOT_ORDER, RARITIES, BY_ID, FX_INFO, effectLines, equip, unequip, equippedItems, owns, loanedIds, tierCap, gearTier, gearMod, modFromItems } from '../gear.js';
import { rarityTag } from './chests.js';

// What each match effect means, when it helps and when it costs.
const FX_WORDS = {
  power: ['a little more power', 'a little less power'],
  quality: ['a little more control', 'a little less control'],
  accel: ['a slightly quicker first step', 'a slightly slower first step'],
  strain: ['a little less strain on your body', 'a little more strain on your body'],
  recovery: ['recover a little faster between points', 'recover a little slower between points'],
  drain: ['tire a little more slowly', 'tire a little faster'],
  grip: ['keep your touch longer when tired', 'lose your touch sooner when tired'],
};
const MAX_TIER_TOTAL = 16; // four functional slots, tier 4 at most each
const pct = (v) => `${v > 0 ? '+' : '−'}${Math.abs(v)}%`;

// "▲ a little more power +1.5%" for an item (or an fx object).
export function effectPhrases(gOrFx) {
  if (gOrFx?.cosmetic) return '<span class="k-hint">Looks only: no effect on play.</span>';
  const lines = effectLines(gOrFx);
  if (!lines.length) return '<span class="k-hint">No effect on play.</span>';
  return lines.map((l) => `<span class="k-hint ${l.good ? 'up' : 'dn'}">${l.good ? '▲' : '▼'} ${esc(FX_WORDS[l.key]?.[l.good ? 0 : 1] || FX_INFO[l.key]?.name || l.key)} <small>${pct(l.pct)}</small></span>`).join(' ');
}

// An item's effect at no more than `cap` (the arena's tier lock), as fx deltas.
function cappedFx(g, cap) {
  const mod = modFromItems([g], cap);
  return Object.fromEntries(Object.keys(g.fx || {}).map((k) => [k, Math.round((mod[k] - 1) * 10000) / 10000]));
}
const tierArena = (tier) => ARENAS.find((a) => a.gearTier >= tier) || null;

export class LockerScreen extends Screen {
  constructor(ctx) {
    super(ctx);
    this.slot = 'paddle';
    this.on({
      back: () => this.ctx.go('hub'),
      slot: (d) => { this.slot = SLOTS[d.id] ? d.id : 'paddle'; this.render(); },
      equip: (d) => this.wear(d.id),
      'take-off': (d) => this.takeOff(d.id),
    });
  }

  wear(id) {
    const p = this.ctx.profile();
    const res = equip(p, id, this.ctx.now());
    if (!res.ok) { this.ctx.toast(esc(res.message), 2400); return; }
    this.ctx.commit();
    this.ctx.dress();
    this.render();
  }

  // Taking something off is always allowed. An empty slot falls back to what the creator chose
  // (your own shirt, shorts, paddle and colours), so you are never left without a look.
  takeOff(slot) {
    const p = this.ctx.profile();
    const worn = equippedItems(p, this.ctx.now())[slot];
    const res = unequip(p, slot);
    if (!res.ok) { this.ctx.toast(esc(res.message), 2400); return; }
    this.ctx.commit();
    this.ctx.dress();
    this.ctx.toast(`Took off <b>${esc(worn?.name || SLOTS[slot].name)}</b>. You are wearing your own ${esc(SLOTS[slot].name.toLowerCase())} now.`, 2200);
    this.render();
  }

  // Owned and loaned items for one slot, rarest first.
  items(p, slot, now) {
    const loaned = loanedIds(p, now);
    const ids = [...new Set([...(p.inventory || []).map((i) => i.id), ...loaned])].filter((id) => BY_ID[id]?.slot === slot);
    return ids.map((id) => ({ g: BY_ID[id], loan: !owns(p, id) }))
      .sort((a, b) => RARITIES.indexOf(b.g.rarity) - RARITIES.indexOf(a.g.rarity) || a.g.name.localeCompare(b.g.name));
  }

  itemCard({ g, loan }, worn, cap) {
    const locked = !g.cosmetic && g.tier > cap;
    const where = locked ? tierArena(g.tier) : null;
    const fx = locked ? effectPhrases(cappedFx(g, cap)) : effectPhrases(g);
    const action = worn
      ? btn('Take off', 'take-off', { kind: 'ghost', data: { id: g.slot } })
      : btn('Wear', 'equip', { kind: 'primary', data: { id: g.id } });
    return `<div class="k-card lk-item${worn ? ' hot' : ''}">`
      + `<div class="lk-top"><i class="lk-sw" style="background:${esc(g.color || '#888')}" aria-hidden="true"></i><div><b>${esc(g.name)}</b>`
      + `<small>${rarityTag(g.rarity)}${g.cosmetic ? ' · looks only' : ` · tier ${g.tier}`}${loan ? ' · on loan from your crew' : ''}${worn ? ' · worn' : ''}</small></div></div>`
      + `<div class="lk-fx">${fx}</div>`
      + (locked ? `<p class="lk-lock">🔒 Tier ${g.tier} item: your arena counts gear up to tier ${cap}, so it works at tier ${cap} for now${where ? ` (full effect from Arena ${where.order})` : ''}.</p>` : '')
      + (g.blurb ? `<p class="lk-blurb">${esc(g.blurb)}</p>` : '')
      + `<div class="k-card-a">${action}</div></div>`;
  }

  render() {
    if (!this.root) return;
    const p = this.ctx.profile();
    const now = this.ctx.now();
    ensureMeta(p, now);
    const cap = tierCap(p);
    const worn = equippedItems(p, now);
    const slot = this.slot;
    const list = this.items(p, slot, now);
    const mod = gearMod(p, { now });
    const total = Object.fromEntries(Object.keys(FX_INFO).map((k) => [k, Math.round(((mod[k] ?? 1) - 1) * 10000) / 10000]));
    this.paint(`<div class="k-screen lk">`
      + head('Locker', 'Gear gives only small edges, and your arena caps how much of it counts, so matches stay fair.', btn('‹ Back', 'back', { kind: 'ghost' }))
      + tabs(SLOT_ORDER.map((s) => [s, `${SLOTS[s].name}${worn[s] ? '' : ' · empty'}`]), slot, 'slot')
      + `<div class="lk-sum"><span class="k-pill">Arena tier lock: up to tier ${cap}</span><span class="k-pill">Gear tier total ${gearTier(p, { now })} / ${MAX_TIER_TOTAL}</span>`
      + `<span class="lk-total">All worn gear: ${effectPhrases(total)}</span></div>`
      + note(esc(SLOTS[slot].help) + (worn[slot] ? '' : ` <b>Nothing worn here:</b> you wear your own ${esc(SLOTS[slot].name.toLowerCase())} from the creator.`))
      + `<div class="lk-row">${list.length ? list.map((x) => this.itemCard(x, worn[slot]?.id === x.g.id, cap)).join('')
        : `<p class="k-empty">Nothing for this slot yet. Chests and the shop have more.</p>`}</div>`
      + '</div>');
  }
}

injectStyle('ui-locker', `
.lk-sum { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.lk-total { font-size: 11.5px; color: #c8d4c8; }
.lk-row { display: flex; gap: 10px; overflow-x: auto; padding: 4px 2px 10px; scroll-snap-type: x proximity; scrollbar-width: thin; }
.lk-item { flex: 0 0 240px; scroll-snap-align: start; }
.lk-top { display: flex; gap: 10px; align-items: center; }
.lk-top b { display: block; font-size: 13.5px; }
.lk-top small { display: block; margin-top: 2px; font-size: 11px; color: #c8d4c8; }
.lk-sw { flex: none; width: 30px; height: 30px; border-radius: 8px; box-shadow: inset 0 0 0 2px rgba(255,255,255,0.3); }
.lk-fx { display: flex; flex-wrap: wrap; gap: 2px 8px; }
.lk-fx .k-hint { white-space: normal; }
.lk-fx small, .lk-total small { opacity: 0.75; font-weight: 700; }
.lk-lock { margin: 0; font-size: 11px; color: #ffd23f; line-height: 1.4; }
.lk-blurb { margin: 0; font-size: 11.5px; color: #a9bbaf; line-height: 1.4; }
.lk-item .k-btn { min-height: 44px; min-width: 96px; }
.lk .k-tab { min-height: 44px; }
@media (max-height: 520px) {
  .lk-item { flex-basis: 210px; padding: 8px 10px; gap: 5px; }
  .lk-blurb { display: none; }
}
`);
