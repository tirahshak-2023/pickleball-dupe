// Career, rewards, gear and save-system checks (headless).
import assert from 'node:assert/strict';
import { SaveStore, MemoryAdapter, freshProfile, SAVE_VERSION } from '../src/save.js';
import { applyResult, xpToNext, dailyChallenge, grantItem, profileGear, ACHIEVEMENTS, buyArena, ownsArena, arenaPrice } from '../src/progress.js';
import { EVENTS, startEvent, currentMatch, eventUnlocked, RIVALS, ARENA_ORDER, FREE_ARENAS, ARENA_PRICE } from '../src/career.js';
import { CATALOG, BY_ID, shopStock, gearStats, gearEffects, rollItem, seeded } from '../src/gear.js';
import { rivalProfile, DIFFICULTY } from '../src/ai.js';
import { kitFromLook, rivalKit } from '../src/looks.js';

const win = (mode, difficulty, extra = {}) => ({
  won: true, mode, difficulty, doubles: false, score: { for: 11, against: 4 }, games: [{ near: 11, far: 4 }], maxDeficit: 0,
  stats: { aces: 1, winners: 3, fastestMph: 41, longest: 9 }, ...extra,
});
const loss = (mode, difficulty) => ({ ...win(mode, difficulty), won: false, score: { for: 6, against: 11 }, games: [{ near: 6, far: 11 }] });

// save: round trip, backup recovery, migration from v1, export / import
{
  const ad = new MemoryAdapter();
  const s = new SaveStore(ad);
  s.profile.name = 'TESTER';
  s.profile.coins = 999;
  s.save();
  s.profile.coins = 5;
  s.save();
  ad.write('pickleball3d.profile', '{broken');
  const back = new SaveStore(ad);
  assert.equal(back.profile.coins, 999, 'falls back to the backup copy when the save is corrupt');
  const old = { v: 1, name: 'OLD', coins: 7, stats: { matches: 3 }, career: { events: {}, trophies: [], current: null } };
  const ad2 = new MemoryAdapter();
  ad2.write('pickleball3d.profile', JSON.stringify(old));
  const mig = new SaveStore(ad2);
  assert.equal(mig.profile.v, SAVE_VERSION);
  assert.equal(mig.profile.name, 'OLD');
  assert.equal(mig.profile.stats.matches, 3);
  assert.equal(mig.profile.stats.wins, 0, 'new stat fields are filled in');
  assert.ok(mig.profile.daily && mig.profile.shop, 'v1 -> v2 migration adds daily and shop');
  assert.deepEqual([...mig.profile.arenas].sort(), [...FREE_ARENAS].sort(), 'old saves get the free arenas');
  // v2 -> v3: free arenas are added, nothing already unlocked is lost
  const ad3 = new MemoryAdapter();
  ad3.write('pickleball3d.profile', JSON.stringify({ v: 2, name: 'V2', arenas: ['park', 'night'], stats: {}, career: { events: {}, trophies: [], current: null } }));
  const m3 = new SaveStore(ad3).profile;
  for (const a of [...FREE_ARENAS, 'night']) assert.ok(m3.arenas.includes(a), `v2 save keeps / gains ${a}`);
  assert.ok(!m3.arenas.includes('stadium'));
  assert.equal(new Set(m3.arenas).size, m3.arenas.length, 'no duplicate arenas');
  const code = s.exportCode();
  const other = new SaveStore(new MemoryAdapter());
  other.importCode(code);
  assert.equal(other.profile.name, 'TESTER');
  assert.throws(() => other.importCode('nonsense'));
}

// career: full tour from the park league to the world finals
{
  const p = freshProfile();
  assert.ok(eventUnlocked(p, EVENTS[0]));
  assert.ok(!eventUnlocked(p, EVENTS[1]));
  for (const ev of EVENTS) {
    assert.ok(eventUnlocked(p, ev), `${ev.id} unlocks in order`);
    startEvent(p, ev.id);
    for (let r = 0; r < 3; r++) {
      const cm = currentMatch(p);
      assert.equal(cm.ev.id, ev.id);
      assert.equal(cm.round, r);
      assert.ok(RIVALS[cm.rivalId], `rival ${cm.rivalId} exists`);
      const rw = applyResult(p, win('career', cm.rival.level));
      if (r < 2) assert.equal(rw.career.kind, 'advance');
      else {
        assert.equal(rw.career.kind, 'champion');
        // a duplicate prize is sold back for coins instead
        assert.ok(rw.items.length >= 1 || rw.notes.some((n) => n.startsWith('Duplicate')), 'a title always awards gear');
      }
    }
    assert.ok(p.career.events[ev.id].won);
    assert.equal(p.career.current, null);
  }
  assert.equal(p.career.trophies.length, EVENTS.length);
  assert.deepEqual([...p.arenas].sort(), [...ARENA_ORDER].sort(), 'every arena unlocked by the end');
  assert.equal(new Set(p.arenas).size, p.arenas.length, 'no duplicate arenas');
  assert.ok(p.achievements['all-arenas']);
  assert.ok(p.achievements['title-all'] && p.achievements['title-1'] && p.achievements['first-win']);
  assert.ok(p.inventory.some((i) => i.id === 'kt-gold'), "Champion's Gold for the world title");
  assert.ok(p.level > 5, `levels gained (${p.level})`);
  // losing knocks you out but keeps the record
  startEvent(p, 'harbor-open');
  const rw = applyResult(p, loss('career', 'medium'));
  assert.equal(rw.career.kind, 'out');
  assert.equal(p.career.current, null);
  assert.ok(p.career.events['harbor-open'].won, 'a later loss does not take the title away');
}

// arenas: four free at the start, the rest bought or won
{
  const p = freshProfile();
  assert.deepEqual([...p.arenas].sort(), [...FREE_ARENAS].sort(), 'a new player owns the four free arenas');
  for (const id of ARENA_ORDER) assert.equal(ownsArena(p, id), FREE_ARENAS.includes(id), id);
  for (const id of ARENA_ORDER.filter((a) => !FREE_ARENAS.includes(a))) assert.ok(arenaPrice(id) > 0, `${id} has a price`);
  assert.equal(arenaPrice('night'), ARENA_PRICE.night);
  p.coins = ARENA_PRICE.night - 1;
  const poor = buyArena(p, 'night');
  assert.ok(!poor.ok && poor.reason === 'coins' && poor.short === 1, 'cannot buy without the coins');
  assert.ok(!ownsArena(p, 'night'));
  assert.equal(buyArena(p, 'park').reason, 'owned', 'free arenas are already owned');
  p.coins = ARENA_PRICE.night + 10;
  assert.ok(buyArena(p, 'night').ok);
  assert.ok(ownsArena(p, 'night'));
  assert.equal(p.coins, 10, 'the price is charged');
  assert.equal(buyArena(p, 'night').reason, 'owned', 'cannot buy twice');
  assert.equal(p.coins, 10);
  p.coins = ARENA_PRICE.stadium;
  const st = buyArena(p, 'stadium');
  assert.ok(st.ok && st.achievements.some((a) => a.id === 'all-arenas'), 'owning every arena earns Globetrotter');
  assert.equal(buyArena(p, 'nowhere').ok, false);

  // winning the event at a locked venue unlocks it for free; a bought one stays as it is
  const q = freshProfile();
  for (const ev of EVENTS.filter((e) => e.tier < 5)) q.career.events[ev.id] = { best: 3, won: true, plays: 1 };
  assert.ok(!ownsArena(q, 'night'));
  startEvent(q, 'metro-night');
  let last;
  for (let r = 0; r < 3; r++) last = applyResult(q, win('career', currentMatch(q).rival.level));
  assert.equal(last.career.kind, 'champion');
  assert.equal(last.career.arena, 'night', 'the win reports the unlocked arena');
  assert.ok(ownsArena(q, 'night') && !ownsArena(q, 'stadium'), 'only the event arena unlocks');
  startEvent(q, 'metro-night');
  for (let r = 0; r < 3; r++) last = applyResult(q, win('career', currentMatch(q).rival.level));
  assert.equal(last.career.arena, null, 'nothing new to unlock on a defence');
  assert.equal(q.arenas.filter((a) => a === 'night').length, 1);

  // the daily challenge only uses free arenas
  for (let d = 1; d <= 28; d++) assert.ok(FREE_ARENAS.includes(dailyChallenge(`2026-02-${String(d).padStart(2, '0')}`).arena));
}

// XP curve, rating, streaks and achievements
{
  const p = freshProfile();
  assert.ok(xpToNext(1) < xpToNext(10));
  const r0 = p.rating;
  applyResult(p, win('quick', 'pro'));
  assert.ok(p.rating > r0, 'beating a pro raises rating');
  const r1 = p.rating;
  applyResult(p, loss('quick', 'easy'));
  assert.ok(p.rating < r1, 'losing to easy lowers rating');
  for (let i = 0; i < 5; i++) applyResult(p, win('quick', 'medium'));
  assert.ok(p.achievements['streak-5']);
  applyResult(p, win('quick', 'medium', { games: [{ near: 11, far: 0 }], stats: { aces: 0, winners: 0, fastestMph: 55, longest: 31 }, maxDeficit: 6 }));
  for (const id of ['shutout', 'speed-50', 'rally-15', 'rally-30', 'comeback']) assert.ok(p.achievements[id], id);
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, ACHIEVEMENTS.length);
}

// daily challenge: deterministic per day, pays out once
{
  assert.deepEqual(dailyChallenge('2026-12-02'), dailyChallenge('2026-12-02'));
  const p = freshProfile();
  const dc = dailyChallenge();
  p.daily.day = dc.day;
  const c0 = p.coins;
  const a = applyResult(p, win('daily', dc.rival.level));
  assert.ok(a.notes.includes('Daily challenge complete'));
  const b = applyResult(p, win('daily', dc.rival.level));
  assert.ok(!b.notes.includes('Daily challenge complete'), 'only once per day');
  assert.ok(p.coins > c0 + dc.coins);
}

// gear: catalogue sanity, caps, effects stay small, shop is stable for a day
{
  for (const g of CATALOG) {
    assert.ok(BY_ID[g.id] === g);
    for (const v of Object.values(g.stats)) assert.ok(v > 0 && v <= 6);
    for (const k of Object.keys(g.stats)) assert.ok(['endurance', 'recovery', 'support', 'grip'].includes(k), `${g.id}: gear only manages fatigue (${k})`);
  }
  const all = Object.fromEntries(['pd-aurora', 'sh-feather', 'kt-gold'].map((id) => [BY_ID[id].slot, id]));
  const st = gearStats(all);
  for (const v of Object.values(st)) assert.ok(v <= 10);
  const fx = gearEffects({ endurance: 10, recovery: 10, support: 10, grip: 10 });
  assert.deepEqual(Object.keys(fx).sort(), ['drain', 'grip', 'recovery', 'strain'], 'gear only touches stamina');
  assert.ok(fx.drain >= 0.7 && fx.recovery <= 1.4 && fx.strain >= 0.5 && fx.grip >= 0.6);
  assert.deepEqual(shopStock('2026-01-01').map((g) => g.id), shopStock('2026-01-01').map((g) => g.id));
  assert.equal(new Set(shopStock('2026-03-04').map((g) => g.id)).size, 4, 'four different items');
  const r = seeded(42);
  const counts = { common: 0, rare: 0, epic: 0, legendary: 0 };
  for (let i = 0; i < 4000; i++) counts[rollItem(r).rarity]++;
  assert.ok(counts.common > counts.rare && counts.rare > counts.epic && counts.epic > counts.legendary, JSON.stringify(counts));
  const p = freshProfile();
  grantItem(p, 'pd-hornet');
  assert.equal(p.equipped.paddle, 'pd-hornet', 'first item in a slot is equipped');
  assert.ok(profileGear(p).grip > 0);
}

// rivals and kits
{
  for (const [id, r] of Object.entries(RIVALS)) {
    const d = rivalProfile(r.level, r.style);
    assert.ok(d.speed === DIFFICULTY[r.level].speed, id);
    assert.ok(d.drop > 0 && d.drop < 1 && d.attack > 0 && d.attack < 1, id);
    const k = rivalKit(r);
    assert.ok(k.skin && k.shirt && k.paddleA, id);
  }
  assert.ok(rivalProfile('hard', 'lobber').lobBack > rivalProfile('hard', 'banger').lobBack);
  const k = kitFromLook(freshProfile().look, { name: 'a very long name here', equipped: { paddle: 'pd-apex', kit: 'kt-night' } });
  assert.equal(k.paddleA, BY_ID['pd-apex'].color);
  assert.equal(k.shirt, BY_ID['kt-night'].colors[0]);
  assert.ok(k.name.length <= 12);
}

// stamina: everyone tires, gear slows it, food helps, fresh players are unchanged
{
  const { Game } = await import('../src/game.js');
  const { qualityFactor, speedFactor, FUEL } = await import('../src/stamina.js');
  const run = (gear) => {
    const g = new Game({ autoplay: true });
    g.newMatch({ difficulty: 'hard', bestOf: 1, seed: 7, gear });
    for (let t = 0; t < 60 * 60 * 4; t++) { g.update(1 / 60); if (g.state === 'over') break; }
    return g;
  };
  const plain = run(null);
  assert.ok(plain.near.energy < 1 && plain.far.energy < 1, 'players tire');
  assert.ok(plain.near.energy > 0.15, `not exhausted by one game (${plain.near.energy.toFixed(2)})`);
  const fresh = { energy: 1, staminaFx: { grip: 1 } };
  assert.equal(qualityFactor(fresh), 1, 'a fresh player plays at full quality');
  assert.equal(speedFactor(fresh), 1, 'a fresh player runs at full speed');
  assert.ok(qualityFactor({ energy: 0.1, staminaFx: { grip: 0.6 } }) > qualityFactor({ energy: 0.1, staminaFx: { grip: 1 } }), 'grip softens fatigue');
  const g = new Game({ autoplay: false });
  g.newMatch({ difficulty: 'medium', fuel: { banana: 1, drink: 0, shake: 0, tape: 0 } });
  g.near.energy = 0.4;
  let used = null;
  g.onFuel = (id) => { used = id; };
  assert.ok(g.useFuel('banana') && used === 'banana' && g.fuel.banana === 0);
  assert.ok(!g.useFuel('banana'), 'cannot use what you do not have');
  assert.ok(g.near.boost > 0, 'a banana releases energy over time');
  const o = new Game({ autoplay: false });
  o.newMatch({ online: true, seed: 3, fuel: { banana: 3 } });
  assert.ok(!o.useFuel('banana'), 'no food online');
  assert.ok(FUEL.tape.price > FUEL.banana.price);
}

console.log('Career, rewards, gear, daily challenge and save system passed.');
