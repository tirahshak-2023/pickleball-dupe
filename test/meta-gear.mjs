// Gear and the Locker (src/gear.js): a renderable catalogue, small tier-capped
// effects in the match `mod`, tier locks, matchmaking tiers and the old exports.
import assert from 'node:assert/strict';
import * as G from '../src/gear.js';
import { freshProfile } from '../src/save.js';
import { ensureLadder } from '../src/meta/ladder.js';
import { kitFromLook } from '../src/looks.js';

const { CATALOG, BY_ID, RARITY, SLOTS, MOD_CAPS, NEUTRAL_MOD } = G;
const HEX = /^#[0-9a-f]{6}$/i;
const T = Date.UTC(2026, 11, 9);

// the exports other files import today are all still there
for (const k of ['RARITY', 'RARITIES', 'SLOTS', 'CATALOG', 'BY_ID', 'PRICE', 'BOX_PRICE', 'rollItem', 'gearStats', 'gearEffects', 'dayKey', 'seeded', 'shopStock', 'STAT_NAMES', 'STAT_HELP']) {
  assert.ok(G[k] !== undefined, `gear.js still exports ${k}`);
}
for (const id of ['pd-driftwood', 'pd-hornet']) assert.ok(BY_ID[id], `${id} (used by the Crew tests) exists`);
assert.ok(G.PRICE.rare <= 2000 && G.PRICE.common < G.PRICE.rare && G.PRICE.epic < G.PRICE.legendary);

// every item is something the renderer can show today
for (const g of CATALOG) {
  assert.ok(SLOTS[g.slot] && RARITY[g.rarity] && BY_ID[g.id] === g, g.id);
  assert.ok(HEX.test(g.color) && g.name && g.blurb, g.id);
  if (g.slot === 'kit') assert.ok(g.colors.length === 2 && g.colors.every((c) => HEX.test(c)), g.id);
  if (g.slot === 'paddle') assert.ok(G.PADDLE_SHAPES[g.shape] && /^[A-Z][a-z]+$/.test(g.name.split(' ')[0]), `${g.id}: the face shows one plain word`);
  if (g.slot === 'shoes') assert.ok(G.SHOE_STYLES[g.style], g.id);
  if (g.slot === 'head') assert.ok(['cap', 'visor'].includes(g.headwear) && g.cosmetic, g.id);
  if (g.slot === 'eyes') assert.ok(g.glasses === true && g.cosmetic, g.id);
  // looks the body cannot show yet are never sold; supports are sold for their effect only
  assert.ok(!/sock|bag|watch|ring|pendant|towel|bottle|jacket|skirt|dress|headband/i.test(g.name), `${g.id}: not drawable yet`);
  if (/knee|elbow|ankle|calf|brace|sleeve|strap/i.test(g.name)) assert.ok(g.protective, `${g.id}: an undrawn support must be protective`);
  if (g.protective) assert.ok(Object.entries(g.fx).every(([k, v]) => k === 'strain' && v < 0), `${g.id}: protection lowers strain, never boosts a shot`);
}
assert.equal(new Set(CATALOG.map((g) => g.id)).size, CATALOG.length);

// effects: the architecture's mod shape; small, capped, never faster
assert.deepEqual(Object.keys(NEUTRAL_MOD).sort(), ['accel', 'drain', 'grip', 'injuries', 'power', 'quality', 'recovery', 'speed', 'startEnergy', 'strain']);
const best = ['pd-apex', 'sh-bastion', 'kt-gold', 'gr-tour'].map((id) => BY_ID[id]);
const top = G.modFromItems(best, 4);
for (const [k, [lo, hi]] of Object.entries(MOD_CAPS)) assert.ok(top[k] >= lo && top[k] <= hi, `${k} ${top[k]}`);
assert.equal(top.speed, 1);
const edge = Math.max(...['power', 'quality', 'accel'].map((k) => Math.abs(top[k] - 1)));
assert.ok(edge <= 0.03 + 1e-9, `a full legendary set moves power, control and acceleration by at most 3% (largest ${edge})`);
const guarded = G.modFromItems(['sh-bastion', 'bd-physio'].map((id) => BY_ID[id]), 4);
assert.ok(guarded.strain >= MOD_CAPS.strain[0] && guarded.power === 1 && guarded.quality === 1, 'support shoes and a brace lower strain only, within the cap');
assert.ok(top.power > 1 && top.quality < 1, 'the elongated shape trades control for power');
const ctl = G.modFromItems([BY_ID['pd-aurora']], 4);
assert.ok(ctl.quality > 1 && ctl.power < 1, 'the wide body trades power for control');
assert.deepEqual(G.modFromItems([BY_ID['hw-cap'], BY_ID['ey-glasses']], 4), { ...NEUTRAL_MOD, injuries: [] }, 'looks do nothing');
assert.ok(G.modFromItems([BY_ID['kt-gold'], BY_ID['kt-aurora']], 4).recovery <= MOD_CAPS.recovery[1], 'the caps hold whatever is passed');

// tier lock: an item works at no more than the arena's tier
const p = freshProfile(T);
ensureLadder(p, T);
for (const g of best) { G.grantItem(p, g.id, T); G.equip(p, g.id, T); }
assert.equal(G.tierCap(p), 1);
assert.deepEqual(G.gearMod(p, { now: T }), G.modFromItems(best, 1));
const commons = G.modFromItems(['pd-fiberglass', 'sh-canvas', 'kt-polo', 'gr-tacky'].map((id) => BY_ID[id]), 4);
assert.deepEqual(G.gearMod(p, { now: T }), commons, 'a legendary set at the first arena works like commons');
assert.equal(G.gearTier(p, { now: T }), 4);
p.ladder.arena = 'a8';
assert.equal(G.gearTier(p, { now: T }), 16);
assert.deepEqual(G.gearMod(p, { now: T }), top);

// the old stamina path gives the same numbers
const st = G.gearStats(G.equippedIds(p, T));
const fx = G.gearEffects(st);
for (const k of ['drain', 'recovery', 'strain', 'grip']) assert.ok(Math.abs(fx[k] - top[k]) < 1e-9, k);

// the Locker
const q = freshProfile(T);
assert.ok(G.grantItem(q, 'pd-hornet', T).equipped, 'the first paddle goes straight on');
assert.equal(G.grantItem(q, 'pd-hornet', T).reason, 'owned');
assert.equal(G.grantItem(q, 'nope', T).reason, 'unknown');
assert.equal(G.equip(q, 'pd-apex', T).reason, 'not-owned');
assert.ok(G.unequip(q, 'paddle').ok && q.equipped.paddle === null);
assert.equal(G.unequip(q, 'hat').reason, 'bad-slot');
q.crew = { ...q.crew, loans: ['pd-apex'], loanUntil: T + 1000 };
assert.ok(G.equip(q, 'pd-apex', T).ok && G.equippedItems(q, T).paddle.id === 'pd-apex', 'a Crew loan can be worn');
assert.equal(G.equippedItems(q, T + 2000).paddle, undefined, 'a lapsed loan stops counting');

// what the renderer draws
G.grantItem(q, 'hw-visor', T); G.equip(q, 'hw-visor', T);
G.grantItem(q, 'ey-glasses', T); G.equip(q, 'ey-glasses', T);
G.grantItem(q, 'kt-night', T);
const look = G.wornLook(q, T);
assert.ok(look.headwear === 'visor' && look.glasses === true);
const kit = kitFromLook(look, { equipped: G.equippedIds(q, T) });
assert.ok(kit.shirt === BY_ID['kt-night'].colors[0] && kit.headwear === 'visor' && kit.glasses);
// nothing worn in the head slot: the creator's choice decides (undefined = the renderer's default cap or visor)
assert.equal(G.wornLook(freshProfile(T), T).headwear, undefined);
const plain = freshProfile(T); plain.look.headwear = 'none';
assert.equal(G.wornLook(plain, T).headwear, 'none', 'a creator choice of no headwear is kept');
const off = { ...q, equipped: { ...q.equipped, head: null } };
assert.equal(G.wornLook(off, T).headwear, q.look.headwear, 'taking the visor off returns to the creator\u2019s own choice');
assert.ok(G.effectText(BY_ID['pd-apex']).includes('Power +3%'));

// legacy helpers stay deterministic
const r = G.seeded(7), r2 = G.seeded(7);
assert.equal(G.rollItem(r, 'rare').id, G.rollItem(r2, 'rare').id);
assert.deepEqual(G.shopStock('2026-12-09').map((g) => g.id), G.shopStock('2026-12-09').map((g) => g.id));
assert.ok(G.DROPPABLE.every((g) => g.drop) && !G.DROPPABLE.some((g) => g.season));

console.log('Meta gear: renderable catalogue, capped effects, tier locks, matchmaking tiers, Locker and old exports passed.');
