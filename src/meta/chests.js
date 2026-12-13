// Chests: four slots on the hub. A win in Online ranked or a Crew battle
// drops a chest into a free slot (Quick Play and friendlies never do). Each
// chest has an unlock timer and only one timer runs at a time; chests can be
// queued, and the next one starts by itself the moment the previous timer
// ends, so a player who rests is not punished. Coins can skip the wait (never
// real money). If every slot is full the chest is lost, so the UI asks "slots
// full, play anyway?" before the match (canReceiveChest). A free chest refills
// on its own timer. What is inside is fixed by a seed stored when the chest
// drops, so reloading can never change it.
//
// profile.chests = {
//   v, seed,                       this player's chest stream
//   drops, lost, opened,           chests dropped, lost to full slots, opened
//   slots: [chest | null] x4,      chest = { uid, type, arena, seed, at, start, ready, queued }
//   queue: [uid], busyUntil,       chests waiting to unlock, in order; when the running timer ends (ms)
//   free: { stored, at },          free chests waiting; when the running timer started (null = paused)
//   freeOpened, nextUid,
// }
import { CHESTS, CHEST_TYPES, FREE_CHEST, ITEM_RARITY_WEIGHTS, DUPLICATE_COINS } from './economy.js';
import { seededRandom, hash, nextSeed, shuffle, randInt, pickWeighted, HOUR_MS } from './rng.js';
import { BY_ID, DROPPABLE, RARITIES, grantItem, owns } from '../gear.js';
import { ensureLadder } from './ladder.js';
import { arenaById } from './arenas.js';

const MINUTE_MS = 60_000;
const CYCLE = CHEST_TYPES.flatMap((t) => Array(CHESTS.cycle[t]).fill(t));

export function freshChests(p, now = null) {
  return {
    v: 1,
    seed: hash(`chests:${p?.createdAt || 0}`),
    drops: 0, lost: 0, opened: 0,
    slots: Array(CHESTS.slots).fill(null),
    queue: [], busyUntil: 0,
    free: { stored: FREE_CHEST.start, at: Number.isFinite(now) && now > 0 ? now : null },
    freeOpened: 0, nextUid: 1,
  };
}

export function ensureChests(p, now = null) {
  if (!p.chests || typeof p.chests !== 'object') p.chests = freshChests(p, now);
  const c = p.chests;
  if (!Array.isArray(c.slots)) c.slots = Array(CHESTS.slots).fill(null);
  while (c.slots.length < CHESTS.slots) c.slots.push(null);
  if (!Array.isArray(c.queue)) c.queue = [];
  if (!Number.isFinite(c.busyUntil)) c.busyUntil = 0;
  if (!c.free) c.free = { stored: 0, at: null };
  if (Number.isFinite(now) && now > 0) { settleQueue(c, now); refreshFree(c, now); }
  return c;
}

// ------------------------------------------------------------ state
export const unlockHours = (type) => CHESTS.hours[type] ?? CHESTS.hours.common;
export function chestState(chest, now) {
  if (!chest) return 'empty';
  if (chest.start == null) return chest.queued ? 'queued' : 'locked';
  return now >= chest.ready ? 'ready' : 'unlocking';
}
export const canReceiveChest = (p) => ensureChests(p).slots.some((x) => !x);
// Chests sitting in the slots (profile cards, Crew member lists).
export const chestCount = (p) => ensureChests(p).slots.filter(Boolean).length;
const unlockingSlot = (c, now) => c.slots.findIndex((x) => chestState(x, now) === 'unlocking');

// Queued chests start one after another, each the moment the previous timer ended.
function settleQueue(c, now) {
  while (c.queue.length && c.busyUntil <= now) {
    const uid = c.queue.shift();
    const chest = c.slots.find((x) => x && x.uid === uid);
    if (!chest || chest.start != null) continue;
    chest.queued = false;
    chest.start = c.busyUntil;
    chest.ready = chest.start + unlockHours(chest.type) * HOUR_MS;
    c.busyUntil = chest.ready;
  }
}
// When a queued chest will be ready, if nothing changes.
function queuedReady(c, uid) {
  let t = c.busyUntil;
  for (const id of c.queue) {
    const chest = c.slots.find((x) => x && x.uid === id);
    if (chest) t += unlockHours(chest.type) * HOUR_MS;
    if (id === uid) return t;
  }
  return null;
}

// The type of the next chest: a fixed 40-chest mix, shuffled per player per run.
export function nextChestType(c) {
  const run = Math.floor(c.drops / CYCLE.length);
  return shuffle(seededRandom(hash(`${c.seed}:cycle:${run}`)), CYCLE)[c.drops % CYCLE.length];
}

// Coins to skip the rest of a chest's timer (0 when it is ready).
export function speedUpCost(chest, now) {
  if (!chest) return 0;
  const left = chest.start == null ? unlockHours(chest.type) * HOUR_MS : Math.max(0, chest.ready - now);
  if (left <= 0) return 0;
  return Math.max(CHESTS.speedUpMin, Math.ceil((Math.ceil(left / MINUTE_MS) * CHESTS.speedUpPerHour) / 60));
}

// The hub's left rail: every slot with its state, and the free chest.
// msLeft: time until ready (for a queued chest, counting the chests ahead of it).
export function chestSummary(p, now) {
  const c = ensureChests(p, now);
  return {
    slots: c.slots.map((x, slot) => ({
      slot, chest: x, state: chestState(x, now),
      msLeft: !x ? 0 : x.queued ? queuedReady(c, x.uid) - now : x.start == null ? unlockHours(x.type) * HOUR_MS : Math.max(0, x.ready - now),
      queuePos: x?.queued ? c.queue.indexOf(x.uid) + 1 : 0,
      cost: speedUpCost(x, now),
    })),
    full: !c.slots.some((x) => !x),
    unlocking: unlockingSlot(c, now),
    queue: c.queue.length,
    free: freeChestState(p, now),
    lost: c.lost,
  };
}

// ------------------------------------------------------------ drops
// Drop a chest after a winning ranked match or Crew battle (src/meta/rewards.js
// decides whether this match earns one). ctx.type may force a type.
export function dropChest(p, ctx = {}, rng = null, now = 0) {
  const c = ensureChests(p, now);
  const slot = c.slots.findIndex((x) => !x);
  if (slot < 0) {
    c.lost++;
    return { ok: false, reason: 'slots-full', message: 'All four chest slots were full, so this win could not drop a chest.' };
  }
  const type = CHEST_TYPES.includes(ctx.type) ? ctx.type : nextChestType(c);
  const chest = {
    uid: c.nextUid++, type, arena: ensureLadder(p, now).arena,
    seed: typeof rng === 'function' ? nextSeed(rng) : hash(`${c.seed}:drop:${c.drops}`),
    at: now, start: null, ready: null,
  };
  c.drops++;
  c.slots[slot] = chest;
  return { ok: true, slot, chest };
}

// Start a chest's timer, or queue it behind the one running (one timer at a time).
// Returns { ok, slot, queued, ready } (ready: when it will open, if nothing changes).
export function startUnlock(p, slot, now) {
  const c = ensureChests(p, now);
  const chest = c.slots[slot];
  if (!chest) return { ok: false, reason: 'empty', message: 'There is no chest in that slot.' };
  if (chest.start != null) return { ok: false, reason: 'started', message: 'That chest is already unlocking.' };
  if (chest.queued) return { ok: false, reason: 'queued', message: 'That chest is already queued.' };
  if (c.busyUntil > now) {
    chest.queued = true;
    c.queue.push(chest.uid);
    return { ok: true, slot, queued: true, ready: queuedReady(c, chest.uid) };
  }
  chest.start = now;
  chest.ready = now + unlockHours(chest.type) * HOUR_MS;
  c.busyUntil = chest.ready;
  return { ok: true, slot, queued: false, ready: chest.ready };
}

// Take a chest out of the queue (it goes back to locked).
export function unqueue(p, slot, now) {
  const c = ensureChests(p, now);
  const chest = c.slots[slot];
  if (!chest?.queued) return { ok: false, reason: 'not-queued', message: 'That chest is not queued.' };
  chest.queued = false;
  c.queue = c.queue.filter((uid) => uid !== chest.uid);
  return { ok: true, slot };
}

// Skip the wait with Coins. Works on a locked, queued or unlocking chest.
export function speedUp(p, slot, now) {
  const c = ensureChests(p, now);
  const chest = c.slots[slot];
  if (!chest) return { ok: false, reason: 'empty', message: 'There is no chest in that slot.' };
  const cost = speedUpCost(chest, now);
  if (cost === 0) return { ok: true, slot, cost: 0 };
  const coins = Math.max(0, Number(p.coins) || 0);
  if (coins < cost) return { ok: false, reason: 'coins', need: cost - coins, message: `You need ${cost - coins} more Coins to open it now.` };
  p.coins = coins - cost;
  const running = chestState(chest, now) === 'unlocking';
  if (chest.queued) { chest.queued = false; c.queue = c.queue.filter((uid) => uid !== chest.uid); }
  if (chest.start == null) chest.start = now;
  chest.ready = now;
  if (running) { c.busyUntil = now; settleQueue(c, now); }
  return { ok: true, slot, cost };
}

// ------------------------------------------------------------ contents
const arenaIndex = (arenaId) => arenaById(arenaId).order - 1;
const coinScale = (arenaId) => 1 + CHESTS.arenaCoinStep * arenaIndex(arenaId);

function pickItem(rng, rarity, owned, taken) {
  const pool = DROPPABLE.filter((g) => g.rarity === rarity && !taken.has(g.id));
  const fresh = pool.filter((g) => !owned.has(g.id));
  const from = fresh.length ? fresh : pool.length ? pool : DROPPABLE.filter((g) => g.rarity === rarity);
  return from[Math.floor(rng() * from.length)];
}

function rollItems(rng, n, arenaId, floor, owned) {
  const weights = Object.entries(ITEM_RARITY_WEIGHTS[arenaIndex(arenaId)]);
  const taken = new Set(), ids = [];
  for (let i = 0; i < n; i++) {
    let rarity = pickWeighted(rng, weights);
    if (i === 0 && RARITIES.indexOf(rarity) < RARITIES.indexOf(floor)) rarity = floor;
    const g = pickItem(rng, rarity, owned, taken);
    taken.add(g.id);
    ids.push(g.id);
  }
  return ids;
}

// What a chest holds (pure): { type, arena, coins, items: [ids] }. `owned`
// steers the draw toward items not owned yet.
export function chestContents(type, arenaId, seed, owned = []) {
  const rng = seededRandom(seed);
  const [lo, hi] = CHESTS.coins[type];
  const coins = Math.round(randInt(rng, lo, hi) * coinScale(arenaId));
  const items = rollItems(rng, CHESTS.items[type], arenaId, CHESTS.floor[type], new Set(owned));
  return { type, arena: arenaById(arenaId).id, coins, items };
}

export function freeChestContents(arenaId, seed, owned = []) {
  const rng = seededRandom(seed);
  const [lo, hi] = FREE_CHEST.coins;
  const coins = Math.round(randInt(rng, lo, hi) * coinScale(arenaId));
  const items = rng() < FREE_CHEST.itemChance ? rollItems(rng, 1, arenaId, 'common', new Set(owned)) : [];
  return { type: 'free', arena: arenaById(arenaId).id, coins, items };
}

// Put contents in the Locker: new items are added, duplicates become Coins.
// Returns { type, arena, coins (total, duplicates included), items: [{ id, name, rarity, slot, dup, coins }] }.
export function grantContents(p, contents, now = 0) {
  let coins = Math.max(0, Math.round(contents.coins || 0));
  const items = [];
  for (const id of contents.items || []) {
    const g = BY_ID[id];
    if (!g) continue;
    if (owns(p, id)) {
      const dup = DUPLICATE_COINS[g.rarity] || 0;
      coins += dup;
      items.push({ id, name: g.name, rarity: g.rarity, slot: g.slot, dup: true, coins: dup });
    } else {
      grantItem(p, id, now);
      items.push({ id, name: g.name, rarity: g.rarity, slot: g.slot, dup: false, coins: 0 });
    }
  }
  p.coins = Math.max(0, Number(p.coins) || 0) + coins;
  return { type: contents.type, arena: contents.arena, coins, items };
}

const ownedIds = (p) => (p.inventory || []).map((i) => i.id);

// Open a ready chest: contents go to the profile and the slot is freed.
// `rng` is not used: the contents were fixed by the seed stored at the drop
// (it stays in the signature of the architecture, section 4).
export function openChest(p, slot, rng = null, now = 0) {
  const c = ensureChests(p, now);
  const chest = c.slots[slot];
  if (!chest) return { ok: false, reason: 'empty', message: 'There is no chest in that slot.' };
  if (chestState(chest, now) !== 'ready') return { ok: false, reason: 'locked', message: 'That chest is not unlocked yet.' };
  c.slots[slot] = null;
  c.opened++;
  return { ok: true, slot, contents: grantContents(p, chestContents(chest.type, chest.arena, chest.seed, ownedIds(p)), now) };
}

// Chests that skip the slots and open at once (store purchases, season rewards).
export function openInstantChest(p, type, now = 0, salt = '') {
  const c = ensureChests(p, now);
  const arena = ensureLadder(p, now).arena;
  const seed = hash(`${c.seed}:instant:${c.opened}:${salt}`);
  c.opened++;
  return grantContents(p, chestContents(CHEST_TYPES.includes(type) ? type : 'common', arena, seed, ownedIds(p)), now);
}

// ------------------------------------------------------------ the free chest
function refreshFree(c, now) {
  const f = c.free, iv = FREE_CHEST.hours * HOUR_MS;
  if (f.stored >= FREE_CHEST.max) { f.at = null; return; }
  if (f.at == null) { f.at = now; return; }
  while (f.stored < FREE_CHEST.max && now >= f.at + iv) { f.stored++; f.at += iv; }
  if (f.stored >= FREE_CHEST.max) f.at = null;
}

export function freeChestState(p, now) {
  const c = ensureChests(p, now);
  const f = c.free;
  return { stored: f.stored, max: FREE_CHEST.max, msToNext: f.at == null ? 0 : Math.max(0, f.at + FREE_CHEST.hours * HOUR_MS - now) };
}

export function openFreeChest(p, now) {
  const c = ensureChests(p, now);
  if (c.free.stored < 1) {
    const s = freeChestState(p, now);
    return { ok: false, reason: 'not-ready', msToNext: s.msToNext, message: 'The free chest is not ready yet.' };
  }
  c.free.stored--;
  if (c.free.at == null) c.free.at = now;
  const seed = hash(`${c.seed}:free:${c.freeOpened}`);
  c.freeOpened++;
  return { ok: true, contents: grantContents(p, freeChestContents(ensureLadder(p, now).arena, seed, ownedIds(p)), now) };
}
