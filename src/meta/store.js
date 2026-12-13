// The store: daily deals (the same for everyone on the same day), chests,
// eyewear, and Crew slots. Everything costs Coins; money never buys Level or
// skill, and legendary items are never sold directly. Pure: takes `now`.
//
// profile.shop = { v, day, bought: [deal index], spent, purchases }
import { STORE, CREW_SLOTS } from './economy.js';
import { dayKey, rngFor, pickOne, msToNextDay } from './rng.js';
import { BY_ID, CATALOG, DROPPABLE, owns, grantItem, priceOf } from '../gear.js';
import { openInstantChest } from './chests.js';

const fail = (reason, message, extra = {}) => ({ ok: false, reason, message, ...extra });
const coinsOf = (p) => Math.max(0, Number(p.coins) || 0);
const roundPrice = (x) => Math.max(STORE.priceStep, Math.round(x / STORE.priceStep) * STORE.priceStep);

export function ensureShop(p, now) {
  if (!p.shop || typeof p.shop !== 'object') p.shop = { v: 1, day: '', bought: [], spent: 0, purchases: 0 };
  const s = p.shop;
  if (!Array.isArray(s.bought)) s.bought = [];
  const d = dayKey(now);
  if (s.day !== d) { s.day = d; s.bought = []; }
  return s;
}

// Today's deals (pure; the same for every player on the same day).
// [{ index, kind: 'chest' | 'item', type?, id?, rarity?, slot?, price, full, discount, free? }]
export function dailyDeals(day) {
  const rng = rngFor('store', day);
  const used = new Set();
  return STORE.deals.map((d, index) => {
    if (d.kind === 'chest') {
      if (d.free) return { index, kind: 'chest', type: d.type, price: 0, full: 0, discount: 1, free: true };
      const full = STORE.chestPrice[d.type];
      const discount = pickOne(rng, STORE.discounts);
      return { index, kind: 'chest', type: d.type, price: roundPrice(full * (1 - discount)), full, discount };
    }
    const pool = DROPPABLE.filter((g) => d.rarities.includes(g.rarity) && g.rarity !== 'legendary' && !used.has(g.id));
    const g = pickOne(rng, pool);
    used.add(g.id);
    const full = priceOf(g);
    const discount = pickOne(rng, STORE.discounts);
    return { index, kind: 'item', id: g.id, rarity: g.rarity, slot: g.slot, price: roundPrice(full * (1 - discount)), full, discount };
  });
}

// Everything the store screen shows for this player now.
export function storeView(p, now) {
  const s = ensureShop(p, now);
  const coins = coinsOf(p);
  return {
    day: s.day, msToReset: msToNextDay(now), coins,
    deals: dailyDeals(s.day).map((d) => ({
      ...d, bought: s.bought.includes(d.index), owned: d.kind === 'item' && owns(p, d.id), affordable: coins >= d.price,
    })),
    chests: Object.entries(STORE.chestPrice).map(([type, price]) => ({ type, price, affordable: coins >= price })),
    items: CATALOG.filter((g) => g.store).map((g) => ({ id: g.id, slot: g.slot, rarity: g.rarity, price: priceOf(g), owned: owns(p, g.id), affordable: coins >= priceOf(g) })),
  };
}

function pay(p, s, price) {
  p.coins = coinsOf(p) - price;
  s.spent += price;
  s.purchases++;
}

// Buy one of today's deals. Items go to the Locker; chests open at once.
export function buyDeal(p, index, now) {
  const s = ensureShop(p, now);
  const deal = dailyDeals(s.day)[index];
  if (!deal) return fail('no-deal', 'That deal does not exist.');
  if (s.bought.includes(index)) return fail('sold', 'You already took that deal today.');
  if (deal.kind === 'item' && owns(p, deal.id)) return fail('owned', `You already have ${BY_ID[deal.id].name}.`);
  if (coinsOf(p) < deal.price) return fail('coins', `You need ${deal.price - coinsOf(p)} more Coins.`, { need: deal.price - coinsOf(p) });
  pay(p, s, deal.price);
  s.bought.push(index);
  if (deal.kind === 'item') {
    grantItem(p, deal.id, now);
    return { ok: true, deal, item: BY_ID[deal.id] };
  }
  return { ok: true, deal, contents: openInstantChest(p, deal.type, now, `deal:${s.day}:${index}`) };
}

// Buy a chest from the store; it opens at once (no slot, no timer).
export function buyChest(p, type, now) {
  const s = ensureShop(p, now);
  const price = STORE.chestPrice[type];
  if (!price) return fail('not-sold', 'That chest is not sold in the store.');
  if (coinsOf(p) < price) return fail('coins', `You need ${price - coinsOf(p)} more Coins.`, { need: price - coinsOf(p) });
  pay(p, s, price);
  return { ok: true, type, price, contents: openInstantChest(p, type, now, `store:${s.purchases}`) };
}

// Buy an item from the always-on catalogue (items marked store: true).
export function buyItem(p, id, now) {
  const s = ensureShop(p, now);
  const g = BY_ID[id];
  if (!g || !g.store) return fail('not-sold', 'That item is not sold in the store.');
  if (owns(p, id)) return fail('owned', `You already have ${g.name}.`);
  const price = priceOf(g);
  if (coinsOf(p) < price) return fail('coins', `You need ${price - coinsOf(p)} more Coins.`, { need: price - coinsOf(p) });
  pay(p, s, price);
  grantItem(p, id, now);
  return { ok: true, item: g, price };
}

// ------------------------------------------------------------ Crew slots
// Every price on the schedule: the first paid slot, then CREW_SLOTS.step more each.
export const crewSlotPrices = () => Array.from({ length: CREW_SLOTS.maxCap - CREW_SLOTS.freeCap }, (_, k) => CREW_SLOTS.firstPrice + CREW_SLOTS.step * k);

// The price of growing a crew by one slot (Coins). `offer` is the current
// capacity (slots above CREW_SLOTS.freeCap are paid), or the Crew service's
// { capacity, extraSlots?, price? }: the Crew service knows the crew's free
// base (its Captain picks 15 to 20), so its paid-slot count or its quoted
// price decides which step of the schedule applies; a quoted price that is
// not on the schedule is refused.
export function crewSlotPrice(offer) {
  const o = offer && typeof offer === 'object' ? offer : { capacity: offer };
  const cap = Math.floor(Number(o.capacity));
  if (!Number.isFinite(cap) || cap < 0) return fail('bad-capacity', 'That is not a crew size.');
  if (cap >= CREW_SLOTS.maxCap) return fail('max', `A crew holds at most ${CREW_SLOTS.maxCap} players.`);
  let price;
  if (o.extraSlots != null) {
    const extra = Math.floor(Number(o.extraSlots));
    if (!Number.isFinite(extra) || extra < 0) return fail('bad-capacity', 'That is not a number of paid slots.');
    price = CREW_SLOTS.firstPrice + CREW_SLOTS.step * extra;
  } else if (o.price != null) {
    price = Number(o.price);
    if (!crewSlotPrices().includes(price)) return fail('bad-price', 'That slot price is not on the Crew slot schedule.');
  } else {
    price = cap < CREW_SLOTS.freeCap ? 0 : CREW_SLOTS.firstPrice + CREW_SLOTS.step * (cap - CREW_SLOTS.freeCap);
  }
  return { ok: true, price, capacity: cap + 1 };
}

// A player pays for one more Crew slot from their own Coins (the Crew service
// then adds it to the crew). `offer` as crewSlotPrice.
// Returns { ok, price, capacity } (the new capacity) or an error value.
export function buyCrewSlot(p, offer, now) {
  const q = crewSlotPrice(offer);
  if (!q.ok) return q;
  const s = ensureShop(p, now);
  if (coinsOf(p) < q.price) return fail('coins', `You need ${q.price - coinsOf(p)} more Coins.`, { need: q.price - coinsOf(p) });
  pay(p, s, q.price);
  return { ok: true, price: q.price, capacity: q.capacity };
}
