// The ladder slice and the arenas (src/meta/ladder.js, src/meta/arenas.js):
// which matches move Level, placement, repeat opponents, the per-opponent
// cap, all-crew fours, forfeits, doubles partners and arenas by best Level.
import assert from 'node:assert/strict';
import { freshProfile } from '../src/save.js';
import { ensureLadder, applyLadderResult, repeatFactor, levelOf, ladderCard, publicLevels, needsPlacement, LADDER, LADDERS } from '../src/meta/ladder.js';
import { RATING, START_LEVEL, RANKS } from '../src/meta/rating.js';
import { ARENAS, arenaForLevel, arenasBetween, nextArena, arenaById } from '../src/meta/arenas.js';
import { LOOKS, LIGHTS } from '../src/arenas.js';
import { START } from '../src/meta/economy.js';
import { owns } from '../src/gear.js';

const DAY = 86_400_000, HOUR = 3_600_000;
const T = Date.UTC(2026, 11, 9, 10); // a Wednesday
const profile = () => { const p = freshProfile(T); ensureLadder(p, T); return p; };
const res = (o = {}) => ({ mode: 'online', ladder: 'singles', won: true, opponents: [{ id: 'opp', level: 4 }], pointsFor: 5, pointsAgainst: 3, playedPoints: 8, forfeit: null, ...o });
// a settled player: placement done, reliable, at `lv`
function settledProfile(lv = 4, ladder = 'singles') {
  const p = profile();
  Object.assign(p.ladder.level[ladder], { lv, rel: 1, n: 40, best: lv, at: T });
  p.ladder.peak[ladder] = 2;
  return p;
}

// --- the arenas: eight, by Level, pictures only, on existing 3D looks
assert.equal(ARENAS.length, 8);
assert.deepEqual(ARENAS.map((a) => a.minLevel), [2.0, 3.0, 3.75, 4.5, 5.5, 6.25, 6.75, 7.15]);
ARENAS.forEach((a, i) => {
  assert.equal(a.id, `a${i + 1}`);
  assert.equal(a.order, i + 1);
  assert.ok(LOOKS[a.look], `${a.id} uses an existing 3D look (${a.look})`);
  assert.ok(LIGHTS[a.light], `${a.id} uses an existing light (${a.light})`);
  assert.ok(typeof a.picture === 'string' && a.picture.length > 40, `${a.id} has a picture brief`);
  assert.equal(a.name, undefined, 'no venue names in the game');
  assert.ok(a.gearTier >= 1 && a.gearTier <= 4);
  if (i) assert.ok(a.gearTier >= ARENAS[i - 1].gearTier, 'the gear tier never drops as arenas rise');
});
assert.equal(arenaForLevel(2.0).id, 'a1');
assert.equal(arenaForLevel(2.999).id, 'a2', 'Levels compare at two decimals (3.00)');
assert.equal(arenaForLevel(4.49).id, 'a3');
assert.equal(arenaForLevel(4.5).id, 'a4');
assert.equal(arenaForLevel(7.15).id, 'a8');
assert.equal(arenaForLevel(8).id, 'a8');
assert.deepEqual(arenasBetween(arenaById('a2'), arenaById('a4')).map((a) => a.id), ['a3', 'a4']);
assert.equal(nextArena(arenaById('a8')), null);
assert.equal(nextArena(arenaById('a1')).id, 'a2');

// --- the slice and the start grant
const p0 = freshProfile(T);
const coins0 = p0.coins;
const L0 = ensureLadder(p0, T);
assert.equal(L0.v, LADDER.v);
assert.deepEqual(Object.keys(L0.level), LADDERS);
for (const l of LADDERS) assert.deepEqual(L0.level[l], { lv: START_LEVEL, rel: 0, n: 0, best: START_LEVEL, at: 0 });
assert.equal(p0.coins, coins0 + START.coins, 'the start grant pays START.coins once');
for (const id of START.items) assert.ok(owns(p0, id), `starter item ${id}`);
assert.equal(p0.equipped.paddle, 'pd-driftwood');
assert.equal(p0.equipped.head, 'hw-cap');
assert.equal(L0.arena, 'a1');
ensureLadder(p0, T + DAY);
assert.equal(p0.coins, coins0 + START.coins, 'never granted twice');
assert.equal(p0.inventory.length, START.items.length);
delete p0.ladder.stats; delete p0.ladder.hist.mixed;
p0.ladder.level.singles.lv = 3.3;
ensureLadder(p0, T);
assert.ok(p0.ladder.stats.singles && Array.isArray(p0.ladder.hist.mixed), 'missing parts are filled in');
assert.equal(p0.ladder.level.singles.lv, 3.3, 'an existing slice is never replaced');
assert.ok(JSON.parse(JSON.stringify(p0.ladder)), 'JSON-safe');

// --- only Online ranked and Crew battles move Level
for (const mode of ['quick', 'online-friendly', 'crew-practice', 'practice']) {
  const p = settledProfile();
  const r = applyLadderResult(p, res({ mode }), T);
  assert.equal(r.counted, false, `${mode} never moves Level`);
  assert.equal(r.reason, 'mode');
  assert.equal(p.ladder.level.singles.lv, 4);
  assert.equal(p.ladder.stats.singles.played, 0);
}
for (const mode of ['online', 'crew-battle']) {
  const p = settledProfile();
  const r = applyLadderResult(p, res({ mode }), T);
  assert.ok(r.counted && r.delta > 0, `${mode} moves Level`);
  assert.equal(r.reason, 'counted');
  assert.equal(levelOf(p), Math.round((4 + r.delta) * 100) / 100);
  assert.equal(p.ladder.stats.singles.won, 1);
  assert.match(r.why, /You won 5 of 8 points/);
}
assert.equal(applyLadderResult(settledProfile(), res({ opponents: [] }), T).reason, 'no-opponent');

// --- bots: placement only; stand-ins for people are rated like people
{
  const p = profile();
  assert.ok(needsPlacement(p));
  const r = applyLadderResult(p, res({ opponents: [{ id: 'bot', level: 2.5, isBot: true }] }), T);
  assert.ok(r.counted && r.placement && r.vsBot, 'a placement match against a labelled bot counts');
  const s = settledProfile();
  assert.equal(applyLadderResult(s, res({ opponents: [{ id: 'bot', level: 4, isBot: true }] }), T).reason, 'bot', 'after placement bots never move Level');
  assert.ok(applyLadderResult(s, res({ opponents: [{ id: 'crew-bot', level: 4, isBot: true, standIn: true }] }), T).counted, 'a stand-in is rated');
}

// --- placement: provisional for RATING.provisional matches, then one "placed" moment
{
  const p = profile();
  let moments = [];
  for (let i = 0; i < RATING.provisional; i++) {
    const r = applyLadderResult(p, res({ opponents: [{ id: `o${i}`, level: 4 }], pointsFor: 5, pointsAgainst: 4 }), T + i * HOUR);
    assert.equal(r.placement, true);
    assert.equal(r.placementLeft, RATING.provisional - i - 1);
    moments = moments.concat(r.moments);
  }
  assert.equal(needsPlacement(p), false);
  assert.deepEqual(p.ladder.placed.singles, [], 'placement records are cleared once placed');
  assert.equal(moments.filter((m) => m.kind === 'placed').length, 1);
  assert.ok(p.ladder.level.singles.lv > 4, 'winning most points against 4.00 places above 4.00');
  const card = ladderCard(p);
  assert.equal(card.provisional, false);
  assert.equal(card.matches, RATING.provisional);
  assert.equal(publicLevels(p).levels.singles.provisional, false);
}

// --- repeat opponents earn less each time (unscheduled); scheduled counts in full
{
  const p = settledProfile();
  assert.equal(repeatFactor(p, ['opp'], T), 1);
  const r1 = applyLadderResult(p, res(), T);
  assert.equal(r1.repeat, 1);
  assert.equal(repeatFactor(p, ['opp'], T + HOUR), LADDER.repeatDay);
  const r2 = applyLadderResult(p, res(), T + HOUR);
  assert.equal(r2.repeat, LADDER.repeatDay);
  assert.match(r2.why, /counted 50%/);
  assert.equal(repeatFactor(p, ['opp'], T + 2 * HOUR), LADDER.repeatDay ** 2);
  assert.equal(repeatFactor(p, ['opp'], T + 2 * HOUR, true), 1, 'scheduled matches always count in full');
  assert.ok(Math.abs(repeatFactor(p, ['opp'], T + DAY) - LADDER.repeatWeek ** 2) < 1e-12, 'the next day: 15% less per match this week');
  assert.equal(repeatFactor(p, ['opp'], T + 7 * DAY), 1, 'a new week starts fresh');
  assert.equal(repeatFactor(p, ['someone-else'], T + HOUR), 1);
  // the same result counts less the second time
  const a = settledProfile(), b = settledProfile();
  const first = applyLadderResult(a, res(), T).delta;
  applyLadderResult(b, res(), T);
  Object.assign(b.ladder.level.singles, { lv: 4, best: 4 });
  const second = applyLadderResult(b, res(), T + HOUR).delta;
  assert.ok(Math.abs(second - first * LADDER.repeatDay) < 2e-4, `second match moves half as far (${first} then ${second})`);
}

// --- no single opponent can move a Level more than LADDER.opponentNetCap (net)
{
  const p = settledProfile(4);
  let total = 0, capped = false;
  for (let i = 0; i < 40; i++) {
    const r = applyLadderResult(p, res({ scheduled: true, pointsFor: 5, pointsAgainst: 0 }), T + i * 10 * 60_000);
    total += r.delta;
    capped ||= r.capped;
  }
  assert.ok(capped, 'the cap was reached');
  assert.ok(total <= LADDER.opponentNetCap + 1e-9, `40 wins over one opponent moved Level ${total.toFixed(4)} (cap ${LADDER.opponentNetCap})`);
  const other = applyLadderResult(p, res({ opponents: [{ id: 'new', level: 4 }], pointsFor: 5, pointsAgainst: 0 }), T + DAY);
  assert.ok(other.delta > 0, 'other opponents still count');
}

// --- all-crew fours count less; a caller's weight is not applied twice
{
  const dbl = (o) => res({ mode: 'crew-battle', ladder: 'doubles', scheduled: true, opponents: [{ id: 'x', level: 4 }, { id: 'y', level: 4 }], partner: { level: 4 }, ...o });
  const full = applyLadderResult(settledProfile(4, 'doubles'), dbl(), T).delta;
  const crew = applyLadderResult(settledProfile(4, 'doubles'), dbl({ allCrew: true }), T);
  assert.ok(Math.abs(crew.delta - full * LADDER.allCrew) < 2e-4, `an all-crew four counts ${LADDER.allCrew}`);
  assert.match(crew.why, /All four players were from one crew/);
  const both = applyLadderResult(settledProfile(4, 'doubles'), dbl({ allCrew: true, weight: 0.5 }), T).delta;
  assert.equal(both, crew.delta, 'the Crew service weight 0.5 plus allCrew is still half');
  assert.equal(applyLadderResult(settledProfile(4, 'doubles'), dbl({ weight: 0 }), T).reason, 'weight');
  // a weak bot partner cannot pull the team expectation down
  const withBot = applyLadderResult(settledProfile(4, 'doubles'), dbl({ partner: { level: 2, isBot: true } }), T).delta;
  assert.equal(withBot, full, 'a bot partner counts at the player\u2019s own Level when weaker');
  const withWeak = applyLadderResult(settledProfile(4, 'doubles'), dbl({ partner: { level: 2 } }), T).delta;
  assert.ok(withWeak > full, 'a weaker human partner lowers the expectation, so the same win gains more');
}

// --- forfeits: the stayer cannot drop, short matches do not count; the leaver loses
{
  const s = settledProfile(4);
  assert.equal(applyLadderResult(s, res({ forfeit: 'opponent', playedPoints: 2, pointsFor: 1, pointsAgainst: 1 }), T).reason, 'forfeit-short');
  const st = applyLadderResult(settledProfile(4), res({ forfeit: 'opponent', opponents: [{ id: 'o', level: 3 }], playedPoints: 6, pointsFor: 2, pointsAgainst: 4 }), T);
  assert.ok(st.counted && st.delta === 0, 'a stayer who was behind keeps their Level');
  const lv = applyLadderResult(settledProfile(4), res({ won: false, forfeit: 'me', pointsFor: 2, pointsAgainst: 5 }), T);
  assert.ok(lv.delta < 0, 'the leaver loses Level');
  assert.match(lv.why, /You left the match/);
}

// --- arenas open by best Level (after RATING.bestFrom matches) and never lock again
{
  const p = profile();
  const opened = [];
  let i = 0;
  while (p.ladder.level.singles.n < RATING.bestFrom - 1) {
    applyLadderResult(p, res({ opponents: [{ id: `p${i}`, level: 6 }], pointsFor: 5, pointsAgainst: 2 }), T + i++ * HOUR);
  }
  assert.ok(p.ladder.level.singles.lv > 3.75, 'Level climbed');
  assert.equal(p.ladder.arena, 'a1', 'no arena opens before RATING.bestFrom counted matches');
  const r = applyLadderResult(p, res({ opponents: [{ id: `p${i}`, level: 6 }], pointsFor: 5, pointsAgainst: 2 }), T + i++ * HOUR);
  const up = r.moments.find((m) => m.kind === 'arena-up');
  assert.ok(up, 'the tenth counted match opens the arenas the Level reached');
  opened.push(...up.opened.map((a) => a.id));
  assert.equal(p.ladder.arena, arenaForLevel(p.ladder.level.singles.lv).id, 'arena = highest arena whose minLevel <= best Level');
  assert.deepEqual(opened, ARENAS.slice(1, arenaById(p.ladder.arena).order).map((a) => a.id));
  const held = p.ladder.arena;
  for (let k = 0; k < 30; k++) applyLadderResult(p, res({ won: false, opponents: [{ id: `q${k}`, level: 2 }], pointsFor: 0, pointsAgainst: 5 }), T + (i + k) * HOUR);
  assert.ok(p.ladder.level.singles.lv < RANKS[1].max, 'Level fell back');
  assert.equal(p.ladder.arena, held, 'an arena never locks again');
  assert.equal(ladderCard(p).rank.id, 'beginner');
  assert.ok(p.ladder.hist.singles.length <= LADDER.historyKept);
}

console.log('meta-ladder passed.');
