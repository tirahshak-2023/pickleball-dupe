// Chests (src/meta/chests.js): four slots, the 40-chest type cycle, one
// unlock at a time with a queue, speed-ups, the free chest timer,
// "slots full", and contents fixed by the seed stored at the drop.
import assert from 'node:assert/strict';
import { freshProfile } from '../src/save.js';
import { ensureLadder } from '../src/meta/ladder.js';
import {
  ensureChests, dropChest, startUnlock, openChest, openFreeChest, freeChestState, chestSummary, chestState, speedUp, speedUpCost,
  unqueue, canReceiveChest, chestCount, chestContents, freeChestContents, grantContents, openInstantChest, nextChestType, unlockHours,
} from '../src/meta/chests.js';
import { CHESTS, CHEST_TYPES, FREE_CHEST, DUPLICATE_COINS } from '../src/meta/economy.js';
import { BY_ID, RARITIES, DROPPABLE } from '../src/gear.js';
import { seededRandom } from '../src/constants.js';

const HOUR = 3_600_000, MIN = 60_000;
const T = Date.UTC(2026, 11, 9, 9);
const profile = (created = T) => { const p = freshProfile(created); ensureLadder(p, T); ensureChests(p, T); return p; };

// --- the slice
{
  const p = profile();
  const c = p.chests;
  assert.equal(c.slots.length, CHESTS.slots);
  assert.ok(c.slots.every((x) => x === null));
  assert.equal(freeChestState(p, T).stored, FREE_CHEST.start, 'a new profile finds a free chest waiting');
  assert.equal(chestCount(p), 0);
  assert.deepEqual(JSON.parse(JSON.stringify(c)), c, 'JSON-safe');
}

// --- the type cycle: every run of 40 drops holds exactly the configured mix
{
  const p = profile();
  const counts = Object.fromEntries(CHEST_TYPES.map((t) => [t, 0]));
  const c = p.chests;
  for (let i = 0; i < 80; i++) { counts[nextChestType(c)]++; c.drops++; }
  for (const t of CHEST_TYPES) assert.equal(counts[t], CHESTS.cycle[t] * 2, `${t}: ${counts[t]} in 80 drops`);
  const q = profile(T + 1);
  const seqA = [], seqB = [];
  for (let i = 0; i < 40; i++) { seqA.push(nextChestType({ ...p.chests, drops: i })); seqB.push(nextChestType({ ...q.chests, drops: i })); }
  assert.notDeepEqual(seqA, seqB, 'each player has their own order');
  assert.deepEqual(seqA, Array.from({ length: 40 }, (_, i) => nextChestType({ ...p.chests, drops: i })), 'the order is fixed per player');
}

// --- drops, slots full
{
  const p = profile();
  for (let i = 0; i < CHESTS.slots; i++) {
    const d = dropChest(p, { type: 'common' }, null, T);
    assert.ok(d.ok && d.slot === i && d.chest.type === 'common');
    assert.equal(chestState(d.chest, T), 'locked');
    assert.equal(d.chest.arena, 'a1', 'a chest remembers the arena it dropped in');
  }
  assert.equal(chestCount(p), 4);
  assert.equal(canReceiveChest(p), false);
  const full = dropChest(p, {}, null, T);
  assert.equal(full.ok, false);
  assert.equal(full.reason, 'slots-full');
  assert.match(full.message, /full/);
  assert.equal(p.chests.lost, 1);
  assert.equal(chestSummary(p, T).full, true);
  // an rng makes the stored seed come from that stream
  const a = profile(), b = profile();
  assert.equal(dropChest(a, {}, seededRandom(7), T).chest.seed, dropChest(b, {}, seededRandom(7), T).chest.seed);
}

// --- one unlock at a time: the next queued chest starts when the timer ends
{
  const p = profile();
  dropChest(p, { type: 'rare' }, null, T);
  dropChest(p, { type: 'common' }, null, T);
  dropChest(p, { type: 'epic' }, null, T);
  const s0 = startUnlock(p, 0, T);
  assert.ok(s0.ok && !s0.queued && s0.ready === T + unlockHours('rare') * HOUR);
  assert.equal(startUnlock(p, 0, T).reason, 'started');
  const s1 = startUnlock(p, 1, T + HOUR);
  assert.ok(s1.ok && s1.queued, 'a second chest queues while one unlocks');
  assert.equal(s1.ready, T + (unlockHours('rare') + unlockHours('common')) * HOUR);
  assert.equal(startUnlock(p, 1, T + HOUR).reason, 'queued');
  const s2 = startUnlock(p, 2, T + HOUR);
  assert.equal(s2.ready, s1.ready + unlockHours('epic') * HOUR);
  let sum = chestSummary(p, T + HOUR);
  assert.deepEqual(sum.slots.slice(0, 3).map((x) => x.state), ['unlocking', 'queued', 'queued']);
  assert.equal(sum.slots[1].queuePos, 1);
  assert.equal(sum.slots[2].msLeft, s2.ready - (T + HOUR));
  assert.equal(sum.unlocking, 0);
  assert.equal(openChest(p, 1, null, T + HOUR).reason, 'locked');
  // later, with nobody looking: the queue ran on its own, back to back
  const later = T + (unlockHours('rare') + 1) * HOUR;
  sum = chestSummary(p, later);
  assert.deepEqual(sum.slots.slice(0, 3).map((x) => x.state), ['ready', 'unlocking', 'queued']);
  assert.equal(p.chests.slots[1].start, T + unlockHours('rare') * HOUR, 'the queued chest started the moment the first was ready');
  // take one out of the queue
  assert.ok(unqueue(p, 2, later).ok);
  assert.equal(chestState(p.chests.slots[2], later), 'locked');
  assert.equal(unqueue(p, 2, later).reason, 'not-queued');
  // open the ready one: contents land on the profile and the slot is free
  const coins = p.coins, inv = p.inventory.length;
  const o = openChest(p, 0, null, later);
  assert.ok(o.ok && o.contents.type === 'rare');
  assert.equal(p.coins, coins + o.contents.coins);
  assert.equal(p.inventory.length, inv + o.contents.items.filter((x) => !x.dup).length);
  assert.equal(p.chests.slots[0], null);
  assert.equal(openChest(p, 0, null, later).reason, 'empty');
  assert.equal(p.chests.opened, 1);
}

// --- speed-ups cost Coins by the minute left; a running timer hands over to the queue
{
  const p = profile();
  dropChest(p, { type: 'epic' }, null, T);
  dropChest(p, { type: 'common' }, null, T);
  startUnlock(p, 0, T);
  startUnlock(p, 1, T);
  const left = unlockHours('epic') * HOUR - 30 * MIN;
  const now = T + 30 * MIN;
  assert.equal(speedUpCost(p.chests.slots[0], now), Math.ceil((left / MIN) * CHESTS.speedUpPerHour / 60));
  p.coins = 5;
  const no = speedUp(p, 0, now);
  assert.equal(no.ok, false);
  assert.equal(no.reason, 'coins');
  assert.equal(p.coins, 5, 'a refused speed-up costs nothing');
  p.coins = 10_000;
  const yes = speedUp(p, 0, now);
  assert.ok(yes.ok && yes.cost > 0);
  assert.equal(p.coins, 10_000 - yes.cost);
  assert.equal(chestState(p.chests.slots[0], now), 'ready');
  assert.equal(chestState(p.chests.slots[1], now), 'unlocking', 'the queued chest starts at once');
  assert.equal(p.chests.slots[1].ready, now + unlockHours('common') * HOUR);
  assert.equal(speedUp(p, 0, now).cost, 0, 'a ready chest costs nothing');
  assert.equal(speedUpCost({ type: 'common', start: T, ready: T + 2 * MIN }, T + MIN), CHESTS.speedUpMin, 'the cheapest speed-up');
}

// --- contents: fixed by the seed, scaled by arena, floors by chest type
{
  for (const type of CHEST_TYPES) {
    for (let s = 1; s <= 200; s++) {
      const c = chestContents(type, 'a1', s);
      assert.deepEqual(c, chestContents(type, 'a1', s), 'same seed, same contents');
      const [lo, hi] = CHESTS.coins[type];
      assert.ok(c.coins >= lo && c.coins <= hi, `${type} coins ${c.coins} in [${lo}, ${hi}]`);
      assert.equal(c.items.length, CHESTS.items[type]);
      assert.ok(RARITIES.indexOf(BY_ID[c.items[0]].rarity) >= RARITIES.indexOf(CHESTS.floor[type]), `${type}: the first item is at least ${CHESTS.floor[type]}`);
      assert.equal(new Set(c.items).size, c.items.length, 'no item twice in one chest');
      assert.ok(c.items.every((id) => BY_ID[id].drop), 'only droppable items');
    }
  }
  const top = chestContents('legendary', 'a8', 99), low = chestContents('legendary', 'a1', 99);
  assert.equal(top.coins, Math.round(low.coins * (1 + 7 * CHESTS.arenaCoinStep)), 'arena 8 chests hold 70% more Coins');
  // the draw prefers items not owned yet: with every common but one owned, a common pick is that one
  const commons = DROPPABLE.filter((g) => g.rarity === 'common').map((g) => g.id);
  for (let s = 1; s <= 50; s++) {
    const first = chestContents('common', 'a1', s, commons.slice(1)).items[0];
    assert.ok(first === commons[0] || BY_ID[first].rarity !== 'common', 'an unowned item is picked first');
  }
  // free chest contents
  let withItem = 0;
  for (let s = 1; s <= 2000; s++) {
    const f = freeChestContents('a1', s);
    assert.ok(f.coins >= FREE_CHEST.coins[0] && f.coins <= FREE_CHEST.coins[1]);
    withItem += f.items.length;
  }
  assert.ok(Math.abs(withItem / 2000 - FREE_CHEST.itemChance) < 0.03, `free chests hold an item ${(withItem / 20).toFixed(1)}% of the time`);
}

// --- duplicates turn into Coins; reload never changes what a chest holds
{
  const p = profile();
  const id = 'pd-hornet';
  const g1 = grantContents(p, { type: 'rare', arena: 'a1', coins: 10, items: [id] }, T);
  assert.equal(g1.items[0].dup, false);
  const before = p.coins;
  const g2 = grantContents(p, { type: 'rare', arena: 'a1', coins: 10, items: [id] }, T);
  assert.equal(g2.items[0].dup, true);
  assert.equal(p.coins, before + 10 + DUPLICATE_COINS.rare);
  const a = profile(), b = JSON.parse(JSON.stringify(a));
  dropChest(a, { type: 'epic' }, null, T); dropChest(b, { type: 'epic' }, null, T);
  const c2 = JSON.parse(JSON.stringify(a)); // a saved and reloaded copy
  startUnlock(a, 0, T); startUnlock(c2, 0, T);
  const done = T + unlockHours('epic') * HOUR;
  assert.deepEqual(openChest(a, 0, null, done).contents, openChest(c2, 0, null, done).contents, 'a reloaded save opens the same chest');
  const inst = openInstantChest(p, 'rare', T, 'test');
  assert.equal(inst.type, 'rare');
  assert.equal(inst.items.length, CHESTS.items.rare);
}

// --- the free chest refills on its own timer, at most FREE_CHEST.max waiting
{
  const p = profile();
  const o1 = openFreeChest(p, T);
  assert.ok(o1.ok && o1.contents.type === 'free');
  const no = openFreeChest(p, T + HOUR);
  assert.equal(no.reason, 'not-ready');
  assert.equal(no.msToNext, FREE_CHEST.hours * HOUR - HOUR);
  assert.equal(freeChestState(p, T + FREE_CHEST.hours * HOUR).stored, 1);
  assert.equal(freeChestState(p, T + 100 * HOUR).stored, FREE_CHEST.max, 'the timer stops at the maximum');
  assert.equal(freeChestState(p, T + 100 * HOUR).msToNext, 0);
  assert.ok(openFreeChest(p, T + 100 * HOUR).ok);
  assert.equal(freeChestState(p, T + 100 * HOUR).msToNext, FREE_CHEST.hours * HOUR, 'taking one restarts the timer');
  const q = profile();
  for (let k = 0; k < 6; k++) openFreeChest(q, T + k * FREE_CHEST.hours * HOUR);
  assert.equal(q.chests.freeOpened, 6, 'one every FREE_CHEST.hours');
}

console.log('meta-chests passed.');
