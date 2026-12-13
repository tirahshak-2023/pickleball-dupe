// Career world: generation (determinism and distribution), names, the
// match sim against the rating formula, synthetic records read by the
// Match owner's summarize(), the calendar, draw seeding, the reveal graph
// and the coach's lines for each system.
import assert from 'node:assert/strict';
import { generateWorld, lookOf, traitsOf, NATION_CODES, STYLES, WORLD } from '../src/career/world.js';
import { isBlockedSurname } from '../src/career/names.js';
import { simMatch, expectedShare } from '../src/career/sim.js';
import { summarize } from '../src/match-record.js';
import { CALENDAR, weekInfo } from '../src/career/calendar.js';
import { bracketOrder } from '../src/career/tour.js';
import { SYSTEMS } from '../src/career/unlocks.js';
import { systemLines } from '../src/guide/script.js';

// ---------------------------------------------------------------- generation
const w1 = generateWorld(12345), w2 = generateWorld(12345), w3 = generateWorld(777);
assert.equal(JSON.stringify(w1), JSON.stringify(w2), 'same seed, same world');
assert.notEqual(JSON.stringify(w1), JSON.stringify(w3), 'another seed, another world');
assert.deepEqual(JSON.parse(JSON.stringify(w1)), w1, 'the world is JSON-safe');

const ps = Object.values(w1.players);
const men = ps.filter((p) => p.gender === 'm').length, women = ps.filter((p) => p.gender === 'f').length;
assert.ok(ps.length >= 400, `several hundred players (${ps.length})`);
assert.equal(men, women, 'as many men as women');
const lefty = ps.filter((p) => p.hand === 'left').length / ps.length;
assert.ok(lefty > 0.27 && lefty < 0.4, `about a third left-handed (${lefty.toFixed(3)})`);
const lv = ps.map((p) => p.level).sort((a, b) => a - b);
const q = (f) => lv[Math.floor(f * (lv.length - 1))];
assert.ok(lv[0] >= WORLD.LEVEL_MIN && lv[lv.length - 1] <= WORLD.LEVEL_MAX, 'Levels within 2.5..7.5');
assert.ok(q(0.1) < 3.4 && q(0.5) > 4.0 && q(0.5) < 5.0 && q(0.9) > 6.0, `Levels spread (p10 ${q(0.1)}, p50 ${q(0.5)}, p90 ${q(0.9)})`);
for (const code of NATION_CODES) assert.equal(ps.filter((p) => p.nation === code).length, WORLD.PLAYERS_PER_NATION, `${code} has a full pool`);
for (const s of STYLES) assert.ok(ps.some((p) => p.style === s), `style ${s} present`);
assert.ok(ps.every((p) => p.age >= WORLD.AGE_MIN && p.age <= WORLD.AGE_MAX), 'adult touring ages');
assert.equal(new Set(ps.map((p) => p.name)).size, ps.length, 'names are unique');
assert.ok(ps.every((p) => !isBlockedSurname(p.name.split(' ').pop())), 'no real players\' surnames');
assert.ok(ps.every((p) => Array.isArray(p.traits) && p.traits.length === 8 && p.traits.every((t) => t >= 0.5 && t <= 1.6)), 'eight hidden traits in range');
const weak = ps.filter((p) => Object.entries(traitsOf(p)).some(([k, v]) => (k === 'pace' || k === 'stamina' ? v <= 0.86 : v >= 1.18))).length;
assert.ok(weak / ps.length > 0.9, `nearly everyone has a real weakness (${weak}/${ps.length})`);
const look = lookOf(w1, ps[0]);
for (const k of ['skin', 'hair', 'hairColor', 'top', 'shorts', 'shoes', 'paddle', 'build', 'height', 'hand']) assert.ok(look[k] !== undefined, `look has ${k}`);
assert.equal(JSON.stringify(lookOf(w1, ps[0])), JSON.stringify(lookOf(w2, ps[0])), 'looks rebuild the same');

const clubs = Object.values(w1.clubs);
assert.equal(clubs.length, 36, 'three leagues x two divisions x six clubs');
for (const c of clubs) {
  const g = (x) => c.squad.filter((id) => w1.players[id].gender === x).length;
  assert.equal(g('m'), 4, `${c.name}: four men`);
  assert.equal(g('f'), 4, `${c.name}: four women`);
  for (const role of ['owner', 'manager', 'coach', 'analyst', 'physio', 'referee']) assert.ok(w1.people[c.staff[role]], `${c.name} has a ${role}`);
}
const premAvg = clubs.filter((c) => c.division === 0).flatMap((c) => c.squad).reduce((s, id) => s + w1.players[id].level, 0) / 144;
const chalAvg = clubs.filter((c) => c.division === 1).flatMap((c) => c.squad).reduce((s, id) => s + w1.players[id].level, 0) / 144;
assert.ok(premAvg > chalAvg + 0.5, `Premier squads are stronger (${premAvg.toFixed(2)} v ${chalAvg.toFixed(2)})`);
assert.equal(w1.opens.length, 8, 'eight recognised opens');
assert.equal(w1.agents.length, 9, 'three agents per tier');
const brands = Object.values(w1.sponsors).map((s) => s.name.split(' ')[0]);
assert.equal(new Set(brands).size, brands.length, 'every sponsor is a different invented brand');
const histTitles = w1.history.seasons.reduce((n, s) => n + Object.keys(s.opens).length * 2 + 2, 0);
assert.equal(ps.reduce((n, p) => n + p.titles, 0), histTitles, 'title counts match the history');

// ---------------------------------------------------------------- the sim
const T = { bhErr: 1, fhErr: 1, lowErr: 1, highErr: 1, lobDefense: 1, pace: 1, stamina: 1, nerves: 1 };
const P = (id, level, traits = T) => ({ id, name: id, level, style: 'allround', traits, form: 0, fatigue: 0, injuries: [], age: 26 });
const measured = [];
for (const [la, lb] of [[4.5, 4], [5, 4]]) {
  let pf = 0, pa = 0, wins = 0;
  const n = 300;
  for (let i = 0; i < n; i++) {
    const r = simMatch({ seed: 100 + i, a: [P('a', la)], b: [P('b', lb)] });
    for (const [x, y] of r.games) { pf += x; pa += y; }
    if (r.winner === 'a') wins++;
  }
  const share = pf / (pf + pa);
  measured.push(`${la} v ${lb}: points ${share.toFixed(3)} (formula ${expectedShare(la, lb).toFixed(3)}), matches ${(wins / n).toFixed(3)}`);
  assert.ok(Math.abs(share - expectedShare(la, lb)) < 0.03, `point share follows the rating formula (${share.toFixed(3)})`);
}
let same = true, sumsMatch = true;
const bh = { weak: [0, 0], fine: [0, 0] }, fh = { weak: [0, 0], fine: [0, 0] };
for (let i = 0; i < 40; i++) {
  const args = { seed: 900 + i, a: [P('weak', 5, { ...T, bhErr: 1.45 })], b: [P('fine', 5)] };
  const lite = simMatch(args), full = simMatch({ ...args, full: true });
  if (JSON.stringify(lite.games) !== JSON.stringify(full.games) || lite.winner !== full.winner) same = false;
  const rec = full.record;
  if (JSON.stringify(summarize(rec, 'near')) !== JSON.stringify(rec.summary.near)) sumsMatch = false;
  for (const [side, key] of [['near', 'weak'], ['far', 'fine']]) {
    const s = summarize(rec, side);
    bh[key][0] += s.byHand.bh.err; bh[key][1] += s.byHand.bh.n; fh[key][0] += s.byHand.fh.err; fh[key][1] += s.byHand.fh.n;
  }
}
assert.ok(same, 'the record never changes the score (stream A alone decides it)');
assert.ok(sumsMatch, 'synthetic records are read by src/match-record.js summarize()');
const ratio = (k) => (bh[k][0] / bh[k][1]) / (fh[k][0] / fh[k][1]);
measured.push(`backhand/forehand error-rate ratio: weak backhand ${ratio('weak').toFixed(2)}, normal ${ratio('fine').toFixed(2)}`);
assert.ok(ratio('weak') > ratio('fine') * 1.15, 'a weak backhand shows in the data');
const dbl = simMatch({ seed: 5, doubles: true, full: true, a: [P('a1', 5), P('a2', 5)], b: [P('b1', 5), P('b2', 5)] });
assert.equal(dbl.record.sides.near.length, 2, 'doubles records have two players a side');
const five = simMatch({ seed: 6, format: { target: 11, bestOf: 5, winBy: 2 }, a: [P('a', 5)], b: [P('b', 5)] });
assert.ok(Math.max(...[0, 1].map((s) => five.games.filter((g) => g[s] > g[1 - s]).length)) === 3, 'best of 5 goes to three games');
for (const [x, y] of five.games) assert.ok(Math.max(x, y) >= 11 && Math.abs(x - y) >= 2, 'games to 11, win by 2');

// ---------------------------------------------------------------- calendar, seeding, reveal graph, the coach
const kinds = [];
for (let wk = 0; wk < CALENDAR.SEASON_WEEKS; wk++) {
  const i = weekInfo(wk);
  const busy = [i.open !== null, i.league !== null, !!i.playoff, i.national !== null, i.finals].filter(Boolean).length;
  assert.ok(busy <= 1, `week ${wk + 1} has one competition at most`);
  kinds.push(i);
}
assert.equal(kinds.filter((i) => i.open !== null).length, 8, 'eight opens a season');
assert.equal(kinds.filter((i) => i.national !== null).length, 3, 'three national windows');
const order = bracketOrder(32);
assert.ok(order.indexOf(1) < 16 && order.indexOf(2) >= 16, 'Seeds 1 and 2 in different halves');
assert.ok([3, 4].every((s) => Math.floor(order.indexOf(s) / 8) !== Math.floor(order.indexOf(1) / 8) && Math.floor(order.indexOf(s) / 8) !== Math.floor(order.indexOf(2) / 8)), 'Seeds 3 and 4 in the other quarters');
const seen = new Set();
for (const s of SYSTEMS) { for (const r of s.requires) assert.ok(seen.has(r), `${s.id} needs ${r}, listed before it`); seen.add(s.id); }
for (const s of SYSTEMS) assert.ok(systemLines(s.id).length > 0, `${s.id} has the coach\u2019s talk`);
assert.deepEqual(systemLines('no-such-system'), [], 'unknown systems say nothing');

for (const line of measured) console.log(`  ${line}`);
console.log(`Career world tests passed (${ps.length} players, ${clubs.length} clubs, Levels p10 ${q(0.1)} p50 ${q(0.5)} p90 ${q(0.9)}, ${(lefty * 100).toFixed(1)}% left-handed).`);
