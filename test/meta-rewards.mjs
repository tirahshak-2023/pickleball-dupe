// One reward report per match (src/meta/rewards.js): modes, chests, caps,
// repeats, forfeits, bots, sides and determinism.
import assert from 'node:assert/strict';
import { freshProfile } from '../src/save.js';
import { applyMatch, matchPreview, completedScore, ensureMeta } from '../src/meta/rewards.js';
import { dropChest } from '../src/meta/chests.js';
import { COINS, CHESTS } from '../src/meta/economy.js';
import { RATING } from '../src/meta/rating.js';

const H = 3_600_000;
const T = Date.UTC(2026, 11, 9, 12);
const human = (id, level = 4) => ({ id, level });
const won = (near = 5, far = 3) => ({ winner: near > far ? 'near' : 'far', games: [{ near, far }], forfeit: null, summary: { near: { pointsWon: near, longestRally: 12 }, far: { pointsWon: far } } });
// a profile whose singles Level is already placed at 4.00
function placed() {
  const p = freshProfile(T);
  ensureMeta(p, T);
  p.ladder.level.singles = { lv: 4, rel: 0.9, n: 40, best: 4, at: T };
  p.ladder.peak.singles = 2;
  return p;
}

// refused cleanly
assert.equal(applyMatch(placed(), { mode: 'career' }, won(), T).reason, 'career');
assert.equal(applyMatch(placed(), { mode: 'arcade' }, won(), T).reason, 'mode');
assert.equal(applyMatch(placed(), { mode: 'online', opponent: human('a') }, { winner: null, games: [] }, T).reason, 'no-result');

// Quick Play: small Coins, quests, no Level, no chest
const qp = placed();
const q = applyMatch(qp, { mode: 'quick', opponent: { id: 'bot', level: 4, isBot: true } }, won(), T);
assert.ok(q.ok && !q.ranked && !q.level.counted && q.chest === null);
assert.equal(q.coins.parts.find((x) => x.why === 'match').coins, COINS.quick.win);
assert.equal(q.coins.total, qp.coins - placed().coins);
let paid = 0;
for (let i = 0; i < 40; i++) paid += applyMatch(qp, { mode: 'quick', opponent: { id: 'bot', level: 4, isBot: true } }, won(), T + i * 60_000).coins.parts.find((x) => x.why === 'match')?.coins || 0;
assert.equal(paid + COINS.quick.win, COINS.practiceDayCap, 'practice Coins stop at the daily cap');

// Online ranked: Level, a chest, Coins and season points
const on = placed();
const c0 = on.coins;
const w = applyMatch(on, { mode: 'online', ladder: 'singles', opponent: human('p1') }, won(5, 1), T);
assert.ok(w.ranked && w.level.counted && w.level.delta > 0 && w.chest.dropped && w.season.added > 0);
assert.equal(w.coins.total, on.coins - c0);
assert.ok(w.notes[0].startsWith('You won 5 of 6 points'));
const l = applyMatch(on, { mode: 'online', opponent: human('p2') }, won(2, 5), T);
assert.ok(!l.won && l.level.delta < 0 && l.chest === null);
const fr = applyMatch(placed(), { mode: 'online-friendly', opponent: human('p3') }, won(), T);
assert.ok(!fr.level.counted && fr.chest === null, 'friendlies never move Level or drop chests');

// slots full: the preview warns and the drop is lost, with a note
const full = placed();
for (let i = 0; i < CHESTS.slots; i++) dropChest(full, {}, null, T);
assert.ok(matchPreview(full, { mode: 'online', opponent: human('p4') }, T).slotsFull);
const lost = applyMatch(full, { mode: 'online', opponent: human('p4') }, won(), T);
assert.ok(!lost.chest.dropped && lost.chest.reason === 'slots-full' && lost.notes.some((n) => /slots were full/.test(n)));

// the same opponent again: less each time, and no chest past the repeat limit
const rp = placed();
const reps = [0, 1, 2].map((i) => applyMatch(rp, { mode: 'online', opponent: human('same') }, won(), T + i * H));
assert.ok(reps[1].coins.parts[0].coins < reps[0].coins.parts[0].coins && reps[2].chest.reason === 'repeat');
assert.ok(matchPreview(rp, { mode: 'online', opponent: human('same') }, T + 3 * H).repeat < 1);
assert.equal(applyMatch(rp, { mode: 'crew-battle', scheduled: true, opponent: human('same') }, won(), T + 4 * H).level.repeat, 1, 'scheduled Crew matches count fully');

// forfeits: the leaver takes a full loss and earns nothing; the stayer wins with less
assert.deepEqual(completedScore([{ near: 3, far: 1 }], { target: 5, bestOf: 1, winBy: 2 }, 'far'), [{ near: 3, far: 5 }]);
assert.deepEqual(completedScore([{ near: 4, far: 3 }], { target: 11, bestOf: 3, winBy: 2 }, 'far'), [{ near: 4, far: 11 }, { near: 0, far: 11 }]);
const leaver = applyMatch(placed(), { mode: 'online', opponent: human('f1') }, { winner: null, games: [{ near: 3, far: 1 }], forfeit: 'near' }, T);
assert.ok(!leaver.won && leaver.forfeit === 'me' && leaver.coins.total === 0 && leaver.level.delta < 0 && leaver.quests.progressed.length === 0);
assert.deepEqual(leaver.score.games, [{ near: 3, far: 5 }]);
const stayer = applyMatch(placed(), { mode: 'online', opponent: human('f2') }, { winner: null, games: [{ near: 1, far: 3 }], forfeit: 'far' }, T);
assert.ok(stayer.won && stayer.forfeit === 'opponent' && stayer.level.delta >= 0 && stayer.chest.dropped);
assert.equal(stayer.coins.parts.find((x) => x.why === 'match').coins, Math.round(COINS.online.win * COINS.forfeitStayer));
const early = applyMatch(placed(), { mode: 'online', opponent: human('f3') }, { winner: null, games: [{ near: 0, far: 1 }], forfeit: 'far' }, T);
assert.equal(early.chest.reason, 'forfeit-short');

// bots in Online: placement counts; afterwards a bot fill-in pays like Quick Play
const np = freshProfile(T);
const bot = { id: 'bot', level: 2.5, isBot: true };
const first = applyMatch(np, { mode: 'online', opponent: bot }, won(5, 2), T);
assert.ok(first.level.counted && first.level.placement && first.chest === null && matchPreview(np, { mode: 'online', opponent: bot }, T).placement);
const after = applyMatch(placed(), { mode: 'online', opponent: { ...bot, level: 4 } }, won(), T);
assert.ok(!after.level.counted && after.chest === null && after.coins.parts[0].coins === COINS.quick.win);
assert.ok(after.notes.some((n) => /counted as Quick Play/.test(n)));
assert.ok(applyMatch(placed(), { mode: 'crew-battle', opponent: { id: 'm1', level: 4, isBot: true, standIn: true } }, won(), T).chest.dropped, 'demo stand-ins count like people');

// sides: a player on the far side who wins is the winner
const far = applyMatch(placed(), { mode: 'online', side: 'far', opponent: human('n1') }, won(2, 5), T);
assert.ok(far.won && far.score.for === 5 && far.level.delta > 0);

// ranked Coins stop at the daily cap; chests and Level still count
const cap = placed();
let ranked = 0;
for (let i = 0; i < 20; i++) ranked += applyMatch(cap, { mode: 'online', opponent: human(`o${i}`) }, won(), T + i * 60_000).coins.parts.find((x) => x.why === 'match')?.coins || 0;
assert.equal(ranked, COINS.rankedDayCap);

// the same profile and the same matches give the same result; saves stay JSON-safe
const run = () => { const p = placed(); for (let i = 0; i < 12; i++) applyMatch(p, { mode: i % 3 ? 'online' : 'quick', opponent: human(`d${i % 4}`, 3 + (i % 5) / 2) }, won(5, i % 6), T + i * H); return JSON.stringify(p); };
assert.equal(run(), run());
assert.ok(RATING.provisional > 1 && JSON.parse(run()).ladder.level.singles.n > 40);

console.log('Meta rewards: modes, chests, caps, repeats, forfeits, bots, sides and determinism passed.');
