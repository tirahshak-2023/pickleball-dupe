// The shop: today's deals, chests that open at once, and cosmetics, all for
// Coins (money never buys Level or skill). Every purchase asks first, then
// calls src/meta/store.js; chests play the reveal. A Crew slot card appears
// only when the Crew screen hands over its offer (setCrewOffer), since the
// crew's size lives in the Crew service. Also exports the deal card and the
// buy flow the hub's daily deal uses.
import { Screen, injectStyle, btn, esc, head, coins, fmt, timeLeft, note } from './kit.js';
import { ensureMeta } from '../meta/rewards.js';
import { storeView, buyDeal, buyChest, buyItem, crewSlotPrice, buyCrewSlot } from '../meta/store.js';
import { BY_ID, SLOTS } from '../gear.js';
import { attachReveal, chestName, chestIcon, rarityTag } from './chests.js';
import { effectPhrases } from './locker.js';

export const dealName = (d) => (d.kind === 'chest' ? chestName(d.type) : BY_ID[d.id]?.name || 'Item');

// Ask before spending; refuse at once (with the reason) when Coins are short.
export function confirmBuy(ctx, { title, price, html = '' }, run) {
  const have = Math.max(0, Number(ctx.profile().coins) || 0);
  if (have < price) { ctx.toast(`You need ${fmt(price - have)} more Coins.`, 2600); return; }
  ctx.confirm({ title, html: `<p>Price: ${coins(price)} · you have ${coins(have)}.</p>${html}`, ok: `Buy · ${fmt(price)}`, onOk: run });
}

// Buy (or claim, when free) one of today's deals from any screen with a reveal.
export function buyDealFlow(screen, index) {
  const ctx = screen.ctx;
  const p = ctx.profile();
  const d = storeView(p, ctx.now()).deals[Number(index)];
  if (!d || d.bought || d.owned) return;
  const run = () => {
    const res = buyDeal(p, d.index, ctx.now());
    if (!res.ok) { ctx.toast(esc(res.message), 2600); return; }
    ctx.commit();
    if (res.contents) screen.reveal.open(res.contents, { title: d.free ? 'Daily gift' : chestName(d.type) });
    else { ctx.toast(`${esc(res.item.name)} is in your Locker.`, 2200); screen.render(); }
  };
  if (d.free) { run(); return; }
  confirmBuy(ctx, { title: `Buy ${esc(dealName(d))}?`, price: d.price, html: d.kind === 'chest' ? '<p>It opens at once: no slot, no timer.</p>' : '<p>It goes straight to your Locker.</p>' }, run);
}

// One deal as a card (shop row and hub rail).
export function dealCard(d) {
  const g = d.kind === 'item' ? BY_ID[d.id] : null;
  const price = d.free ? 'Free' : `${coins(d.price)}${d.discount > 0 && d.full > d.price ? ` <s>${fmt(d.full)}</s> <em>−${Math.round(d.discount * 100)}%</em>` : ''}`;
  const sub = g ? `${rarityTag(g.rarity)} · ${esc(SLOTS[g.slot]?.name || g.slot)}` : d.free ? 'Daily gift · opens at once' : 'Opens at once';
  const action = d.bought ? btn('Taken today', 'deal', { disabled: true, data: { id: d.index } })
    : d.owned ? btn('Owned', 'deal', { disabled: true, data: { id: d.index } })
      : btn(d.free ? 'Claim' : 'Buy', 'deal', { kind: 'buy', data: { id: d.index }, sub: d.free ? '' : `${fmt(d.price)} Coins` });
  return `<div class="k-card st-card${d.bought || d.owned ? ' dim' : ''}">`
    + `<div class="st-top">${g ? `<i class="st-sw" style="background:${esc(g.color)}" aria-hidden="true"></i>` : chestIcon(d.free ? 'free' : d.type)}<div><b>${esc(dealName(d))}</b><small>${sub}</small></div></div>`
    + (g ? `<div class="st-fx">${effectPhrases(g)}</div>` : '')
    + `<div class="st-price">${price}</div><div class="k-card-a">${action}</div></div>`;
}

export class StoreScreen extends Screen {
  constructor(ctx) {
    super(ctx);
    this.crewOffer = null;
    this.onCrewSlot = null;
    attachReveal(this);
    this.on({
      back: () => this.ctx.go('hub'),
      deal: (d) => buyDealFlow(this, d.id),
      chest: (d) => this.buyChest(d.id),
      item: (d) => this.buyItem(d.id),
      'crew-slot': () => this.buyCrewSlot(),
    });
  }

  // Hook for the Crew screen: offer = the Crew service's { capacity, extraSlots?, price? };
  // onBought(result) then adds the slot to the crew. Pass null to hide the card.
  setCrewOffer(offer, onBought = null) {
    this.crewOffer = offer || null;
    this.onCrewSlot = onBought;
    this.render();
  }

  buyChest(type) {
    const ctx = this.ctx;
    const c = storeView(ctx.profile(), ctx.now()).chests.find((x) => x.type === type);
    if (!c) return;
    confirmBuy(ctx, { title: `Buy a ${esc(chestName(type))}?`, price: c.price, html: '<p>It opens at once: no slot, no timer.</p>' }, () => {
      const res = buyChest(ctx.profile(), type, ctx.now());
      if (!res.ok) { ctx.toast(esc(res.message), 2600); return; }
      ctx.commit();
      this.reveal.open(res.contents, { title: chestName(type) });
    });
  }

  buyItem(id) {
    const ctx = this.ctx;
    const g = BY_ID[id];
    if (!g) return;
    const it = storeView(ctx.profile(), ctx.now()).items.find((x) => x.id === id);
    if (!it || it.owned) return;
    confirmBuy(ctx, { title: `Buy ${esc(g.name)}?`, price: it.price, html: '<p>It goes straight to your Locker.</p>' }, () => {
      const res = buyItem(ctx.profile(), id, ctx.now());
      if (!res.ok) { ctx.toast(esc(res.message), 2600); return; }
      ctx.commit();
      ctx.toast(`${esc(g.name)} is in your Locker.`, 2200);
      this.render();
    });
  }

  buyCrewSlot() {
    const ctx = this.ctx;
    const q = this.crewOffer ? crewSlotPrice(this.crewOffer) : null;
    if (!q?.ok) { ctx.toast(esc(q?.message || 'No crew slot is on offer.'), 2600); return; }
    confirmBuy(ctx, { title: 'Buy one more Crew slot?', price: q.price, html: `<p>Your crew grows to ${fmt(q.capacity)} players.</p>` }, () => {
      const res = buyCrewSlot(ctx.profile(), this.crewOffer, ctx.now());
      if (!res.ok) { ctx.toast(esc(res.message), 2600); return; }
      ctx.commit();
      ctx.toast(`Crew slot bought: room for ${fmt(res.capacity)} players.`, 2400);
      this.onCrewSlot?.(res);
      this.render();
    });
  }

  render() {
    if (!this.root) return;
    if (this.reveal.active) { this.paint(this.reveal.markup()); return; }
    const p = this.ctx.profile();
    const now = this.ctx.now();
    ensureMeta(p, now);
    const v = storeView(p, now);
    const slot = this.crewOffer && p.crew?.id ? crewSlotPrice(this.crewOffer) : null;
    this.paint(`<div class="k-screen st">`
      + head('Shop', 'Everything here costs Coins. Coins never buy Level or skill.', `<span class="k-pill st-coins">${coins(v.coins)}</span>${btn('‹ Back', 'back', { kind: 'ghost' })}`)
      + shelf('Today’s deals', `New deals in <span data-timer="deals">${timeLeft(v.msToReset)}</span>`, v.deals.map(dealCard).join(''))
      + shelf('Chests', 'Bought chests open at once: no slot, no timer.', v.chests.map(chestCard).join(''))
      + shelf('Looks', 'Cosmetics change how you look, never how you play.', v.items.map(itemCard).join(''))
      + (slot ? shelf('Crew', 'Room for one more player in your crew.', `<div class="k-card st-card"><div class="st-top"><div><b>Crew slot</b><small>${slot.ok ? `Grows your crew to ${fmt(slot.capacity)} players` : esc(slot.message)}</small></div></div>`
        + (slot.ok ? `<div class="st-price">${slot.price ? coins(slot.price) : 'Free'}</div><div class="k-card-a">${btn('Buy', 'crew-slot', { kind: 'buy', sub: `${fmt(slot.price)} Coins` })}</div>` : '') + '</div>') : '')
      + (v.coins < 100 ? note('Earn Coins from matches, quests, chests and the season track.') : '')
      + '</div>');
  }

  tick() {
    const el = this.root?.querySelector('[data-timer="deals"]');
    if (el) el.textContent = timeLeft(storeView(this.ctx.profile(), this.ctx.now()).msToReset);
  }
}

const shelf = (title, sub, cards) => `<section class="st-shelf"><div class="st-h"><b>${title}</b><small>${sub}</small></div><div class="st-row">${cards}</div></section>`;

function chestCard(c) {
  return `<div class="k-card st-card">`
    + `<div class="st-top">${chestIcon(c.type)}<div><b>${esc(chestName(c.type))}</b><small>${rarityTag(c.type)} · opens at once</small></div></div>`
    + `<div class="st-price">${coins(c.price)}</div><div class="k-card-a">${btn('Buy', 'chest', { kind: 'buy', data: { id: c.type }, sub: `${fmt(c.price)} Coins` })}</div></div>`;
}

function itemCard(it) {
  const g = BY_ID[it.id];
  return `<div class="k-card st-card${it.owned ? ' dim' : ''}">`
    + `<div class="st-top"><i class="st-sw" style="background:${esc(g.color)}" aria-hidden="true"></i><div><b>${esc(g.name)}</b><small>${rarityTag(g.rarity)} · ${esc(SLOTS[g.slot]?.name || g.slot)}</small></div></div>`
    + `<div class="st-fx">${esc(g.blurb || '')}</div>`
    + `<div class="st-price">${coins(it.price)}</div><div class="k-card-a">${it.owned ? btn('Owned', 'item', { disabled: true, data: { id: it.id } }) : btn('Buy', 'item', { kind: 'buy', data: { id: it.id }, sub: `${fmt(it.price)} Coins` })}</div></div>`;
}

injectStyle('ui-store', `
.st-shelf { display: flex; flex-direction: column; gap: 6px; }
.st-h { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.st-h b { font-size: 13px; letter-spacing: 0.12em; text-transform: uppercase; }
.st-h small { color: #a9bbaf; font-size: 11.5px; }
.st-row { display: flex; gap: 10px; overflow-x: auto; padding: 4px 2px 10px; scroll-snap-type: x proximity; scrollbar-width: thin; }
.st-card { flex: 0 0 210px; scroll-snap-align: start; }
.st-top { display: flex; gap: 10px; align-items: center; }
.st-top b { display: block; font-size: 13.5px; }
.st-top small { display: block; font-size: 11px; color: #c8d4c8; margin-top: 2px; }
.st-sw { flex: none; width: 30px; height: 30px; border-radius: 8px; box-shadow: inset 0 0 0 2px rgba(255,255,255,0.3); }
.st-fx { font-size: 11.5px; line-height: 1.45; color: #dfe7da; }
.st-price { font-size: 15px; font-weight: 900; }
.st-price s { color: #9fb2a7; font-weight: 700; font-size: 12px; }
.st-price em { color: #7dff8a; font-style: normal; font-size: 12px; }
.st-card .k-btn { min-height: 44px; min-width: 96px; }
.st-coins { font-size: 14px; padding: 6px 12px; }
@media (max-height: 520px) {
  .st-card { flex-basis: 180px; padding: 8px 10px; gap: 5px; }
  .st-row { padding-bottom: 6px; }
}
`);
