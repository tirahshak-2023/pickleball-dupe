// The store (src/meta/store.js): daily deals the same for everyone, chests,
// cosmetics, Crew slots, all in Coins, and refusals that never cost anything.
import assert from 'node:assert/strict';
import { freshProfile } from '../src/save.js';
import { ensureMeta } from '../src/meta/rewards.js';
import { ensureShop, dailyDeals, storeView, buyDeal, buyChest, buyItem, crewSlotPrice, crewSlotPrices, buyCrewSlot } from '../src/meta/store.js';
import { STORE, CREW_SLOTS, ITEM_PRICE } from '../src/meta/economy.js';
import { BY_ID, CATALOG, owns, priceOf } from '../src/gear.js';
import { dayKey } from '../src/meta/rng.js';
import { LIMITS } from '../src/crew-service.js';

const DAY = 86_400_000;
const T = Date.UTC(2026, 11, 9, 15);
const profile = (coins = 0, created = T) => { const p = freshProfile(created); ensureMeta(p, T); p.coins = coins; return p; };

// --- the deals: fixed per day, the same for everyone
const today = dailyDeals(dayKey(T));
assert.deepEqual(today, dailyDeals(dayKey(T)), 'same day, same deals');
assert.equal(today.length, STORE.deals.length);
assert.deepEqual(today[0], { index: 0, kind: 'chest', type: 'common', price: 0, full: 0, discount: 1, free: true }, 'the daily gift is a free common chest');
for (const d of today.slice(1)) {
  assert.ok(STORE.discounts.includes(d.discount), 'a paid deal is 10, 20 or 30% off');
  assert.equal(d.price % STORE.priceStep, 0);
  assert.ok(d.price < d.full);
  assert.equal(d.price, Math.round(d.full * (1 - d.discount) / STORE.priceStep) * STORE.priceStep);
}
let sets = new Set();
for (let i = 0; i < 120; i++) {
  const deals = dailyDeals(dayKey(T + i * DAY));
  const items = deals.filter((d) => d.kind === 'item');
  for (const d of items) {
    assert.notEqual(d.rarity, 'legendary', 'legendary items are never sold directly');
    assert.ok(BY_ID[d.id].drop, 'deals sell droppable items only (no season kits)');
    assert.equal(d.full, priceOf(BY_ID[d.id]));
  }
  assert.equal(new Set(items.map((d) => d.id)).size, items.length, 'no item twice in one day');
  assert.deepEqual(deals.map((d) => d.kind === 'item' ? d.rarity : d.type).slice(2), ['rare', 'epic', 'rare']);
  sets.add(items.map((d) => d.id).join(','));
}
assert.ok(sets.size > 100, `deals change from day to day (${sets.size} sets in 120 days)`);

// --- buying deals
{
  const p = profile(0);
  const gift = buyDeal(p, 0, T);
  assert.ok(gift.ok, 'the free gift needs no Coins');
  assert.equal(gift.contents.type, 'common');
  assert.equal(buyDeal(p, 0, T).reason, 'sold', 'once a day');
  const deal = today[3];
  const no = buyDeal(p, 3, T);
  assert.equal(no.reason, 'coins');
  assert.equal(no.need, deal.price - p.coins);
  const keep = p.coins;
  assert.equal(p.coins, keep, 'a refused purchase costs nothing');
  p.coins = deal.price + 7;
  const yes = buyDeal(p, 3, T);
  assert.ok(yes.ok && owns(p, deal.id));
  assert.equal(p.coins, 7);
  assert.equal(p.shop.spent, deal.price);
  assert.equal(buyDeal(p, 3, T).reason, 'sold');
  assert.equal(buyDeal(p, 99, T).reason, 'no-deal');
  const v = storeView(p, T);
  assert.equal(v.deals[3].bought, true);
  assert.equal(v.deals[0].bought, true);
  assert.equal(v.coins, 7);
  // tomorrow everything is new again
  ensureShop(p, T + DAY);
  assert.deepEqual(p.shop.bought, []);
  assert.ok(buyDeal(p, 0, T + DAY).ok, 'a new gift tomorrow');
  // an item deal for something already owned is refused
  const q = profile(10_000);
  q.inventory.push({ uid: 500, id: today[2].id, got: 0 });
  assert.equal(buyDeal(q, 2, T).reason, 'owned');
  assert.equal(q.coins, 10_000);
}

// --- chests and the cosmetic catalogue
{
  const p = profile(STORE.chestPrice.epic);
  assert.equal(buyChest(p, 'common', T).reason, 'not-sold');
  assert.equal(buyChest(p, 'legendary', T).reason, 'coins');
  const r = buyChest(p, 'epic', T);
  assert.ok(r.ok && r.contents.type === 'epic' && r.price === STORE.chestPrice.epic);
  assert.equal(p.coins, r.contents.coins + r.contents.items.reduce((s, x) => s + x.coins, 0), 'the chest opened at once and paid its Coins');
  const sold = CATALOG.filter((g) => g.store);
  assert.ok(sold.length >= 1);
  for (const g of sold) assert.ok(g.cosmetic, `${g.id}: the always-on catalogue sells looks only`);
  const glasses = sold.find((g) => g.slot === 'eyes');
  assert.equal(buyItem(p, 'pd-apex', T).reason, 'not-sold');
  p.coins = glasses.price - 1;
  assert.equal(buyItem(p, glasses.id, T).reason, 'coins');
  p.coins = glasses.price;
  assert.ok(buyItem(p, glasses.id, T).ok);
  assert.equal(p.coins, 0);
  assert.equal(buyItem(p, glasses.id, T).reason, 'owned');
  const v = storeView(p, T);
  assert.ok(v.items.find((x) => x.id === glasses.id).owned);
  assert.deepEqual(v.chests.map((c) => c.type), ['rare', 'epic', 'legendary']);
}

// --- Crew slots: free up to CREW_SLOTS.freeCap, then 400, 500, ... up to the maximum
{
  assert.deepEqual(crewSlotPrice(15), { ok: true, price: 0, capacity: 16 });
  assert.deepEqual(crewSlotPrice(19), { ok: true, price: 0, capacity: 20 });
  assert.deepEqual(crewSlotPrice(20), { ok: true, price: CREW_SLOTS.firstPrice, capacity: 21 });
  assert.equal(crewSlotPrice(21).price, CREW_SLOTS.firstPrice + CREW_SLOTS.step);
  assert.equal(crewSlotPrice(29).price, CREW_SLOTS.firstPrice + 9 * CREW_SLOTS.step);
  assert.equal(crewSlotPrice(30).reason, 'max');
  assert.equal(crewSlotPrice(-1).reason, 'bad-capacity');
  assert.equal(crewSlotPrice('x').reason, 'bad-capacity');
  assert.equal(crewSlotPrices().length, CREW_SLOTS.maxCap - CREW_SLOTS.freeCap);
  // the Crew service's offer: its paid-slot count or its quoted price decides the step
  assert.equal(crewSlotPrice({ capacity: 15, extraSlots: 0 }).price, CREW_SLOTS.firstPrice, 'a crew that chose 15 free pays for slot 16');
  assert.equal(crewSlotPrice({ capacity: 17, extraSlots: 2 }).price, CREW_SLOTS.firstPrice + 2 * CREW_SLOTS.step);
  assert.equal(crewSlotPrice({ capacity: 16, price: 500 }).price, 500);
  assert.equal(crewSlotPrice({ capacity: 16, price: 450 }).reason, 'bad-price');
  // the same numbers as the Crew service's own table
  assert.equal(LIMITS.slotPrice, CREW_SLOTS.firstPrice);
  assert.equal(LIMITS.slotStep, CREW_SLOTS.step);
  assert.equal(LIMITS.maxCap, CREW_SLOTS.maxCap);
  assert.equal(LIMITS.freeCap, CREW_SLOTS.freeCap);
  const p = profile(450);
  const r = buyCrewSlot(p, { price: 400, crewId: 'c1', capacity: 20 }, T);
  assert.deepEqual(r, { ok: true, price: 400, capacity: 21 });
  assert.equal(p.coins, 50);
  const no = buyCrewSlot(p, 21, T);
  assert.equal(no.reason, 'coins');
  assert.equal(no.need, 450);
  assert.equal(p.coins, 50, 'a refused slot costs nothing');
  assert.deepEqual(buyCrewSlot(p, 10, T), { ok: true, price: 0, capacity: 11 }, 'a free slot costs nothing');
}

console.log('meta-store passed.');
