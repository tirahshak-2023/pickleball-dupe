// Economy simulation: thousands of virtual players, each with a hidden true
// skill and a play pattern, play Online ranked and Quick Play for weeks
// through the real progression code (src/meta/*: applyMatch, chests, store,
// season). Measures where Levels settle, whether farming pays, time to each
// arena, Coin income against prices and whether chest timers keep pace.
// Prints the measured tables quoted in docs/economy.md, then asserts the
// design goals.
//
//   node test/economy-sim.mjs [--players=5000] [--days=56] [--seed=1] [--no-placement]
//
// Every new player first plays their placement matches against labelled bots
// at their own Level (src/meta/ladder.js); --no-placement skips that, to
// measure a ladder with no anchor (reported in docs/economy.md, not asserted).
//
// Outcome model: one game to 5, side-out scoring, singles. Each rally goes to
// a player with probability logistic(RALLY_SLOPE * (skill gap + form)), with
// RALLY_SLOPE measured in the real engine (test/meta-calibrate.mjs); that
// reproduces the measured points-share curve the rating expects. The stat
// sheet behind quests is synthetic (the match recorder is not built yet).
import assert from 'node:assert/strict';
import { freshProfile } from '../src/save.js';
import { seededRandom } from '../src/constants.js';
import { applyMatch, ensureMeta } from '../src/meta/rewards.js';
import { chestSummary, startUnlock, openChest, openFreeChest, speedUp, freeChestState, unlockHours } from '../src/meta/chests.js';
import { dailyDeals, buyDeal, buyChest, ensureShop } from '../src/meta/store.js';
import { claimSeasonEnd } from '../src/meta/season.js';
import { needsPlacement, LADDER } from '../src/meta/ladder.js';
import { RATING } from '../src/meta/rating.js';
import { ARENAS } from '../src/meta/arenas.js';
import { ITEM_PRICE, STORE, CREW_SLOTS, START } from '../src/meta/economy.js';
import { owns } from '../src/gear.js';

const arg = (name, d) => { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? Number(a.split('=')[1]) : d; };
const N = arg('players', 5000), DAYS = arg('days', 56), SEED = arg('seed', 1);
const PLACEMENT = !process.argv.includes('--no-placement');
LADDER.placementVsBots = PLACEMENT;
const DAY = 86_400_000, HOUR = 3_600_000, MIN = 60_000;
const T0 = Date.UTC(2026, 11, 7); // a Monday inside Season 1; the run crosses two season ends
const RALLY_SLOPE = 0.446; // rally share per Level of gap, measured in the engine (test/meta-calibrate.mjs)
const FORM_SD = 0.15; // match-to-match form, in Levels
const QUEUE_JITTER = 0.15; // how loosely the queue pairs players by Level
const FORFEIT_RATE = 0.02; // share of Online matches the trailing player leaves
const CHECKPOINTS = [7, 14, 28, 56];
const t0 = process.hrtime.bigint();
const rnd = seededRandom(0x5eed + SEED);
const gauss = () => { let u = 0; while (u === 0) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); };
const logistic = (x) => 1 / (1 + Math.exp(-x));

// ------------------------------------------------------------ population
// Play patterns: share (of 20), chance to play on a given day, sessions (hour range, matches), share Online.
const PATTERNS = {
  casual: { share: 7, play: 0.4, sessions: [{ h: [18, 22], n: 3 }], online: 0.8 },
  regular: { share: 7, play: 0.9, sessions: [{ h: [12, 13], n: 2 }, { h: [19, 21], n: 4 }], online: 0.85 },
  grinder: { share: 2, play: 1, sessions: [9, 12, 15, 18, 21].map((h) => ({ h: [h, h], n: 5 })), online: 0.95 },
  farmer: { share: 2, play: 1, sessions: [{ h: [13, 13], n: 6 }, { h: [20, 20], n: 6 }], online: 1 },
  smurf: { share: 2, play: 0.9, sessions: [{ h: [12, 13], n: 2 }, { h: [19, 21], n: 4 }], online: 0.9 },
};
const ORDER = Object.entries(PATTERNS).flatMap(([k, v]) => Array(v.share).fill(k));
const clampSkill = (x) => Math.max(2, Math.min(7.8, x));

const players = [];
for (let i = 0; i < N; i++) {
  const pattern = ORDER[i % ORDER.length];
  const p = freshProfile(T0 - DAY + i); // distinct createdAt = distinct chest and quest seeds
  p.name = `V${i}`;
  ensureMeta(p, T0);
  const skill = pattern === 'smurf' ? 6 + rnd() * 1.5 : clampSkill(4 + gauss());
  players.push({
    i, id: `v${i}`, pattern, skill, p, minCoins: p.coins,
    ranked: 0, wins: 0, quick: 0, placement: 0, played: 0, activeDays: 0,
    income: { match: 0, quests: 0, track: 0, chests: 0, free: 0, seasonEnd: 0 }, spent: { store: 0, speedUp: 0 }, storeReturn: 0,
    chest: { eligible: 0, dropped: 0, lost: 0, opened: 0, wait: 0 },
    arenaDay: { a1: 0 }, arenaMatches: { a1: 0 }, settledAt: null, levelAt: {}, left: 0,
    farmer: null, track: { S1: 0, S2: 0, S3: 0 }, seasonEnd: [],
  });
}
// farmers come in pairs: even pairs are "boost" pairs (the partner always throws), odd pairs play honestly
for (let i = 0; i + 1 < N; i++) {
  const a = players[i], b = players[i + 1];
  if (a.pattern === 'farmer' && b.pattern === 'farmer' && !a.farmer && !b.farmer) {
    const boost = Math.floor(i / ORDER.length) % 2 === 0;
    a.farmer = { partner: b, role: boost ? 'boosted' : 'pair' };
    b.farmer = { partner: a, role: boost ? 'thrower' : 'pair' };
    if (!boost) b.skill = clampSkill(a.skill + gauss() * 0.2);
  }
}

// ------------------------------------------------------------ one game to 5
function playGame(sa, sb, forfeitOn) {
  const p = logistic(RALLY_SLOPE * (sa - sb + gauss() * FORM_SD * Math.SQRT2));
  let a = 0, b = 0, serverA = rnd() < 0.5, rallies = 0, ra = 0, servesA = 0, servesB = 0, longest = 0;
  let forfeit = null;
  for (;;) {
    rallies++;
    if (serverA) servesA++; else servesB++;
    const len = 3 + Math.floor(rnd() * rnd() * 22);
    longest = Math.max(longest, len);
    const aWins = rnd() < p;
    if (aWins) ra++;
    if (aWins === serverA) { if (serverA) a++; else b++; } else serverA = aWins;
    if ((a >= 5 || b >= 5) && Math.abs(a - b) >= 2) break;
    if (forfeitOn && Math.abs(a - b) >= 2 && rnd() < 0.25) { forfeit = a < b ? 'near' : 'far'; break; }
  }
  return { a, b, rallies, ra, servesA, servesB, longest, forfeit };
}

// A synthetic stat sheet (architecture section 3.2 keys) for quests.
function summaryFor(skill, won, lost, rallies, serves, longest) {
  const shots = Math.round(rallies * (4 + rnd() * 4) / 2);
  const winners = Math.round(won * (0.45 + 0.05 * (skill - 2)));
  const share = { drive: 0.35, volley: 0.25, smash: 0.12, dink: 0.12, drop: 0.08, lob: 0.08 };
  const byKind = {};
  for (const k of ['serve', 'return', 'drive', 'drop', 'dink', 'lob', 'smash', 'volley', 'reset', 'block']) byKind[k] = { n: 0, won: 0, err: 0 };
  byKind.serve.n = serves;
  byKind.dink.n = Math.round(shots * 0.3); byKind.drive.n = Math.round(shots * 0.2); byKind.volley.n = Math.round(shots * 0.15);
  byKind.drop.n = Math.round(shots * 0.08); byKind.reset.n = Math.round(shots * 0.05); byKind.lob.n = Math.round(shots * 0.03); byKind.smash.n = Math.round(shots * 0.02);
  for (let w = 0; w < winners; w++) {
    let x = rnd();
    for (const [k, s] of Object.entries(share)) { x -= s; if (x < 0) { byKind[k].won++; break; } }
  }
  const tsd = Math.round(serves * 0.5);
  return {
    points: won + lost, pointsWon: won, rallies, shots, winners, errors: lost, faults: 0,
    aces: rnd() < 0.15 * serves / 4 ? 1 : 0, serveFaults: rnd() < 0.25 ? 1 : 0, byKind,
    byHand: { fh: { n: Math.round(shots * 0.6), err: 0 }, bh: { n: Math.round(shots * 0.4), err: 0 } },
    byHeight: { low: { n: 0, err: 0 }, mid: { n: 0, err: 0 }, high: { n: 0, err: 0 } },
    thirdShotDrops: { n: tsd, good: Math.round(tsd * Math.min(0.8, 0.25 + 0.08 * (skill - 2))) },
    longestRally: longest, avgRally: 6, fastestMph: Math.round(34 + 2.5 * skill + rnd() * 6),
    specials: { erne: rnd() < 0.01 * skill ? 1 : 0, atp: rnd() < 0.006 * skill ? 1 : 0, dive: rnd() < 0.06 ? 1 : 0, tweener: 0 },
    ballsLeft: Math.floor(rnd() * 3), kitchenSecs: Math.round(rallies * (3 + skill)), pointsByEnd: {}, effort: {},
  };
}

// ------------------------------------------------------------ bookkeeping
const day0 = (now) => Math.floor((now - T0) / DAY);
function record(pl, rep, now, ranked) {
  pl.played++;
  if (ranked) pl.ranked++;
  if (rep.won) pl.wins++;
  for (const part of rep.coins.parts) {
    if (part.why === 'match') pl.income.match += part.coins;
    else if (part.why === 'quests') pl.income.quests += part.coins;
    else pl.income.track += part.coins;
  }
  if (ranked && rep.won && rep.forfeit !== 'me') {
    pl.chest.eligible++;
    if (rep.chest?.dropped) pl.chest.dropped++;
    else if (rep.chest?.reason === 'slots-full') pl.chest.lost++;
  }
  for (const m of rep.moments) if (m.kind === 'arena-up') for (const a of m.opened) { pl.arenaDay[a.id] = day0(now); pl.arenaMatches[a.id] = pl.ranked + pl.placement; }
  if (pl.pattern === 'smurf' && pl.settledAt === null && rep.level.counted && Math.abs(rep.level.exact.after - pl.skill) < 0.3) pl.settledAt = pl.ranked + pl.placement;
  if (rep.forfeit === 'me') pl.left++;
  pl.minCoins = Math.min(pl.minCoins, pl.p.coins);
  assert.ok(Number.isInteger(pl.p.coins) && pl.p.coins >= 0, `coins went bad: ${pl.p.coins}`);
}

function match(A, B, now, rankedOnline) {
  const la = A.p.ladder.level.singles.lv, lb = B.p.ladder.level.singles.lv;
  const throwB = A.farmer?.partner === B && A.farmer.role === 'boosted';
  const throwA = B.farmer?.partner === A && B.farmer.role === 'boosted';
  const g = throwB ? { a: 5, b: 0, rallies: 10, ra: 10, servesA: 10, servesB: 0, longest: 4, forfeit: null }
    : throwA ? { a: 0, b: 5, rallies: 10, ra: 0, servesA: 0, servesB: 10, longest: 4, forfeit: null }
      : playGame(A.skill, B.skill, rankedOnline && rnd() < FORFEIT_RATE);
  const winner = g.forfeit ? (g.forfeit === 'near' ? 'far' : 'near') : g.a > g.b ? 'near' : 'far';
  const result = {
    winner, forfeit: g.forfeit, games: [{ near: g.a, far: g.b }],
    summary: { near: summaryFor(A.skill, g.a, g.b, g.rallies, g.servesA, g.longest), far: summaryFor(B.skill, g.b, g.a, g.rallies, g.servesB, g.longest) },
  };
  const mode = rankedOnline ? 'online' : 'online-friendly';
  const ra = applyMatch(A.p, { mode, ladder: 'singles', side: 'near', opponent: { id: B.id, level: lb } }, result, now);
  const rb = applyMatch(B.p, { mode, ladder: 'singles', side: 'far', opponent: { id: A.id, level: la } }, result, now);
  assert.ok(ra.ok && rb.ok);
  record(A, ra, now, rankedOnline);
  record(B, rb, now, rankedOnline);
}

// A labelled bot at the player's own Level (it plays exactly at that Level).
function botMatch(A, now, online) {
  const lv = A.p.ladder.level.singles.lv;
  const placing = online && PLACEMENT && needsPlacement(A.p, 'singles');
  const g = playGame(A.skill, lv, false);
  const result = { winner: g.a > g.b ? 'near' : 'far', forfeit: null, games: [{ near: g.a, far: g.b }], summary: { near: summaryFor(A.skill, g.a, g.b, g.rallies, g.servesA, g.longest) } };
  const rep = applyMatch(A.p, { mode: online ? 'online' : 'quick', ladder: 'singles', opponent: { id: 'bot', level: lv, isBot: true } }, result, now);
  assert.ok(rep.ok && !rep.chest && rep.level.counted === placing, 'bots move Level only in placement and never drop chests');
  if (placing) A.placement++; else A.quick++;
  record(A, rep, now, false);
}

// Hub visit: open what is ready, take the free chest and the daily gift,
// queue the rest, and spend a little (exercises every store path).
function checkIn(pl, now) {
  const p = pl.p;
  ensureShop(p, now);
  if (p.season.pending) {
    const before = p.coins;
    const r = claimSeasonEnd(p, now);
    if (r.ok) { pl.income.seasonEnd += p.coins - before; if (r.report.reward) pl.seasonEnd.push(r.report.arena); }
  }
  for (const s of chestSummary(p, now).slots) {
    if (s.state !== 'ready') continue;
    const at = s.chest.at;
    const r = openChest(p, s.slot, null, now);
    if (r.ok) { pl.income.chests += r.contents.coins; pl.chest.opened++; pl.chest.wait += now - at; }
  }
  while (freeChestState(p, now).stored > 0) { const r = openFreeChest(p, now); pl.income.free += r.contents.coins; }
  if (!p.shop.bought.includes(0)) { const before = p.coins; const r = buyDeal(p, 0, now); if (r.ok) pl.income.chests += p.coins - before; }
  // grinders pay to clear a full rack; everyone buys an item deal or a chest when well off
  const cs = chestSummary(p, now);
  if (pl.pattern === 'grinder' && cs.full && p.coins >= 900) {
    const cheapest = cs.slots.filter((s) => s.state !== 'ready' && s.state !== 'empty').sort((x, y) => x.cost - y.cost)[0];
    if (cheapest && cheapest.cost <= 300) {
      const r = speedUp(p, cheapest.slot, now);
      if (r.ok) {
        pl.spent.speedUp += r.cost;
        const at = cheapest.chest.at;
        const o = openChest(p, cheapest.slot, null, now);
        if (o.ok) { pl.income.chests += o.contents.coins; pl.chest.opened++; pl.chest.wait += now - at; }
      }
    }
  }
  const offer = dealsFor(p).find((d) => d.kind === 'item' && !p.shop.bought.includes(d.index) && !owns(p, d.id) && p.coins >= d.price + 600);
  if (offer) { const before = p.coins; const r = buyDeal(p, offer.index, now); if (r.ok) pl.spent.store += before - p.coins; }
  else if (p.coins >= 3000) { const r = buyChest(p, 'epic', now); if (r.ok) { pl.spent.store += r.price; pl.storeReturn += r.contents.coins; } }
  // queue every locked chest, shortest first (the queue starts each one by itself)
  const locked = chestSummary(p, now).slots.filter((s) => s.state === 'locked').sort((x, y) => unlockHours(x.chest.type) - unlockHours(y.chest.type));
  for (const s of locked) assert.ok(startUnlock(p, s.slot, now).ok);
  pl.minCoins = Math.min(pl.minCoins, p.coins);
  assert.ok(Number.isInteger(p.coins) && p.coins >= 0, `coins went bad at check-in: ${p.coins}`);
}
const dealCache = new Map();
function dealsFor(p) {
  if (!dealCache.has(p.shop.day)) dealCache.set(p.shop.day, dailyDeals(p.shop.day));
  return dealCache.get(p.shop.day);
}

// ------------------------------------------------------------ the run
const ALL_PATTERNS = Object.keys(PATTERNS);
const levelErr = {};
for (let d = 0; d < DAYS; d++) {
  // who plays today, and when
  const sessions = new Map(); // hour -> [{ pl, n, last }]
  for (const pl of players) {
    const pat = PATTERNS[pl.pattern];
    const plays = pl.farmer ? true : rnd() < pat.play;
    if (!plays) continue;
    pl.activeDays++;
    pat.sessions.forEach((s) => {
      const h = s.h[0] + Math.floor(rnd() * (s.h[1] - s.h[0] + 1));
      if (!sessions.has(h)) sessions.set(h, []);
      sessions.get(h).push({ pl, n: s.n });
    });
  }
  for (const h of [...sessions.keys()].sort((x, y) => x - y)) {
    const list = sessions.get(h);
    const start = T0 + d * DAY + h * HOUR;
    for (const s of list) checkIn(s.pl, start);
    const rounds = Math.max(...list.map((s) => s.n));
    for (let r = 0; r < rounds; r++) {
      const now = start + r * 6 * MIN;
      const queue = [];
      const farmersDone = new Set();
      for (const s of list) {
        if (r >= s.n) continue;
        const pl = s.pl;
        const online = pl.farmer ? true : rnd() < PATTERNS[pl.pattern].online;
        if (online && PLACEMENT && needsPlacement(pl.p, 'singles')) { botMatch(pl, now, true); continue; }
        if (pl.farmer) {
          if (farmersDone.has(pl)) continue;
          const mate = pl.farmer.partner;
          if (!needsPlacement(mate.p, 'singles') || !PLACEMENT) {
            if (list.some((x) => x.pl === mate && r < x.n)) { match(pl, mate, now, true); farmersDone.add(pl); farmersDone.add(mate); }
          }
          continue;
        }
        if (online) queue.push({ pl, key: pl.p.ladder.level.singles.lv + gauss() * QUEUE_JITTER });
        else botMatch(pl, now, false);
      }
      queue.sort((x, y) => x.key - y.key);
      for (let k = 0; k + 1 < queue.length; k += 2) match(queue[k].pl, queue[k + 1].pl, now, true);
      if (queue.length % 2) botMatch(queue[queue.length - 1].pl, now, true);
    }
    for (const s of list) checkIn(s.pl, start + s.n * 6 * MIN);
  }
  if (CHECKPOINTS.includes(d + 1)) {
    for (const pl of players) pl.levelAt[d + 1] = pl.p.ladder.level.singles.lv;
  }
  for (const pl of players) {
    const sid = pl.p.season.id;
    if (pl.track[sid] !== undefined) pl.track[sid] = pl.p.season.tier;
  }
}
const secs = Number(process.hrtime.bigint() - t0) / 1e9;

// ------------------------------------------------------------ measurements
const by = (pat) => players.filter((x) => x.pattern === pat);
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
const median = (a) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.floor((s.length - 1) / 2)]; };
const pctl = (a, q) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : '  - ');
const f0 = (x) => (Number.isFinite(x) ? String(Math.round(x)) : '-');
const pc = (x) => (Number.isFinite(x) ? `${(x * 100).toFixed(1)}%` : '-');
const totalMatches = players.reduce((s, x) => s + x.played, 0) / 1; // player-sides
const rankedGames = players.reduce((s, x) => s + x.ranked, 0) / 2;

console.log(`Economy simulation: ${N} players, ${DAYS} days, ${f0(rankedGames)} ranked games, ${f0(totalMatches)} player-matches through applyMatch, ${secs.toFixed(1)} s.`);
console.log(`Population: ${ALL_PATTERNS.map((k) => `${k} ${by(k).length}`).join(', ')}. Outcome slope ${RALLY_SLOPE}/Level (rallies), rating slope ${RATING.shareSlope}/Level (points share).`);

// 1. Levels against true skill (honest players: casual, regular, grinder, honest farmer pairs excluded)
const honest = players.filter((x) => ['casual', 'regular', 'grinder'].includes(x.pattern));
console.log('\n1. Level against hidden true skill (casual, regular, grinder; players with 20+ ranked matches)');
console.log('   day   players  mean|err|  bias(L-true)  RMSE   corr   pop mean Level / true');
for (const c of CHECKPOINTS.filter((c) => c <= DAYS)) {
  const xs = honest.filter((x) => x.levelAt[c] !== undefined && x.ranked >= 20);
  const errs = xs.map((x) => x.levelAt[c] - x.skill);
  const mx = mean(xs.map((x) => x.levelAt[c])), my = mean(xs.map((x) => x.skill));
  const cov = mean(xs.map((x) => (x.levelAt[c] - mx) * (x.skill - my)));
  const corr = cov / Math.sqrt(mean(xs.map((x) => (x.levelAt[c] - mx) ** 2)) * mean(xs.map((x) => (x.skill - my) ** 2)));
  levelErr[c] = { n: xs.length, mae: mean(errs.map(Math.abs)), bias: mean(errs), rmse: Math.sqrt(mean(errs.map((e) => e * e))), corr };
  console.log(`   ${String(c).padStart(3)}   ${String(xs.length).padStart(6)}   ${f2(levelErr[c].mae).padStart(8)}   ${f2(levelErr[c].bias).padStart(11)}  ${f2(levelErr[c].rmse)}   ${f2(corr)}   ${f2(mx)} / ${f2(my)}`);
}
const end = DAYS;
const bands = [[2, 3], [3, 4], [4, 5], [5, 6], [6, 7.8]];
console.log(`   by true skill at day ${end} (bias, mean|err|):`, bands.map(([lo, hi]) => {
  const xs = honest.filter((x) => x.skill >= lo && x.skill < hi && x.ranked >= 20);
  return `${lo}-${hi}: ${f2(mean(xs.map((x) => x.levelAt[end] - x.skill)))}, ${f2(mean(xs.map((x) => Math.abs(x.levelAt[end] - x.skill))))} (n=${xs.length})`;
}).join(' | '));
const rankedByPat = (k) => mean(by(k).map((x) => x.ranked));
console.log(`   ranked matches per player: ${ALL_PATTERNS.map((k) => `${k} ${f0(rankedByPat(k))}`).join(', ')}`);

// 2. Smurfs (high skill, new account at 2.50)
const smurfs = by('smurf');
const settled = smurfs.filter((x) => x.settledAt !== null).map((x) => x.settledAt);
console.log('\n2. Smurfs (true skill 6.0-7.5, new account at 2.50)');
console.log(`   reached within 0.30 of true skill: ${pc(settled.length / smurfs.length)}; counted matches needed (placement included): median ${f0(median(settled))}, 90th percentile ${f0(pctl(settled, 0.9))}`);
console.log(`   Level error at day ${end}: mean ${f2(mean(smurfs.map((x) => x.levelAt[end] - x.skill)))}, mean|err| ${f2(mean(smurfs.map((x) => Math.abs(x.levelAt[end] - x.skill))))}`);

// 3. Farming the same opponent
const boosted = players.filter((x) => x.farmer?.role === 'boosted');
const throwers = players.filter((x) => x.farmer?.role === 'thrower');
const pairs = players.filter((x) => x.farmer?.role === 'pair');
const regular = by('regular');
const perMatch = (xs, f) => mean(xs.map((x) => f(x) / Math.max(1, x.ranked)));
const perDay = (xs, f) => mean(xs.map((x) => f(x) / Math.max(1, x.activeDays)));
const earned = (x) => x.income.match + x.income.quests + x.income.track + x.income.chests + x.income.free + x.income.seasonEnd;
console.log('\n3. Farming: playing one opponent over and over (12 matches a day, every day)');
console.log('   group                   Coins/ranked match  chests/ranked match  Coins/active day  Level - true skill');
for (const [name, xs] of [['regular (varied queue)', regular], ['honest repeat pair', pairs], ['boosted (partner throws)', boosted], ['thrower', throwers]]) {
  console.log(`   ${name.padEnd(24)} ${f2(perMatch(xs, (x) => x.income.match)).padStart(10)}          ${f2(perMatch(xs, (x) => x.chest.dropped)).padStart(10)}       ${f0(perDay(xs, earned)).padStart(8)}           ${f2(mean(xs.map((x) => x.levelAt[end] - x.skill)))}`);
}
const boostGain = mean(boosted.map((x) => x.levelAt[end] - x.skill)) - mean(regular.filter((x) => x.ranked >= 20).map((x) => x.levelAt[end] - x.skill));

// 4. Arenas
console.log('\n4. Arenas (open by best Level ever reached). Per arena: share of players whose true skill qualifies (minLevel + 0.10) who reached it, and median days / ranked matches to get there');
console.log(`   pattern   ${ARENAS.slice(1).map((a) => `${a.id}(${a.minLevel.toFixed(2)})`.padEnd(17)).join('')}`);
const arenaRows = {};
for (const k of ALL_PATTERNS.filter((x) => x !== 'farmer')) {
  arenaRows[k] = ARENAS.slice(1).map((a) => {
    const elig = by(k).filter((x) => x.skill >= a.minLevel + 0.1);
    const got = elig.filter((x) => x.arenaDay[a.id] !== undefined);
    return { a: a.id, elig: elig.length, rate: got.length / Math.max(1, elig.length), days: median(got.map((x) => x.arenaDay[a.id] + 1)), matches: median(got.map((x) => x.arenaMatches[a.id])) };
  });
  console.log(`   ${k.padEnd(9)} ${arenaRows[k].map((r) => (r.elig ? `${pc(r.rate)} ${f0(r.days)}d/${f0(r.matches)}m` : 'no one').padEnd(17)).join('')}`);
}
const above = players.filter((x) => x.pattern !== 'farmer').map((x) => ARENAS.filter((a) => x.arenaDay[a.id] !== undefined && a.minLevel > x.skill + 0.5).length);
console.log(`   players holding an arena more than 0.50 above their true skill: ${pc(mean(above.map((n) => (n > 0 ? 1 : 0))))}`);

// 5. Coins
console.log('\n5. Coins per active day, by source, and what prices cost in days of play');
console.log('   pattern   match  quests  track  chests  free  season-end  total  spent');
const incomeRows = {};
for (const k of ALL_PATTERNS) {
  const xs = by(k);
  const row = ['match', 'quests', 'track', 'chests', 'free', 'seasonEnd'].map((s) => perDay(xs, (x) => x.income[s]));
  incomeRows[k] = { total: row.reduce((s, x) => s + x, 0), spent: perDay(xs, (x) => x.spent.store + x.spent.speedUp) };
  console.log(`   ${k.padEnd(9)} ${row.map((x) => f0(x).padStart(5)).join('  ')}      ${f0(incomeRows[k].total).padStart(5)}  ${f0(incomeRows[k].spent).padStart(5)}`);
}
const prices = [['common item', ITEM_PRICE.common], ['rare item', ITEM_PRICE.rare], ['epic item', ITEM_PRICE.epic], ['rare chest', STORE.chestPrice.rare], ['epic chest', STORE.chestPrice.epic], ['legendary chest', STORE.chestPrice.legendary], ['21st Crew slot', CREW_SLOTS.firstPrice]];
console.log(`   days of play to afford (casual / regular / grinder): ${prices.map(([n, v]) => `${n} ${v}: ${['casual', 'regular', 'grinder'].map((k) => (v / incomeRows[k].total).toFixed(1)).join('/')}`).join('; ')}`);
const minCoins = Math.min(...players.map((x) => x.minCoins));
console.log(`   lowest balance seen by any player at any time: ${minCoins} (start ${START.coins})`);

// 6. Chests
console.log('\n6. Chests: ranked wins that could drop one, how many dropped, lost to full slots, opened, wait from drop to open');
const chestRows = {};
for (const k of ALL_PATTERNS) {
  const xs = by(k);
  const elig = xs.reduce((s, x) => s + x.chest.eligible, 0), drop = xs.reduce((s, x) => s + x.chest.dropped, 0), lost = xs.reduce((s, x) => s + x.chest.lost, 0);
  const opened = xs.reduce((s, x) => s + x.chest.opened, 0), wait = xs.reduce((s, x) => s + x.chest.wait, 0);
  chestRows[k] = { lostShare: lost / Math.max(1, drop + lost), perDay: perDay(xs, (x) => x.chest.opened) };
  console.log(`   ${k.padEnd(9)} per active day: wins eligible ${f2(perDay(xs, (x) => x.chest.eligible))}, dropped ${f2(perDay(xs, (x) => x.chest.dropped))}, opened ${f2(chestRows[k].perDay)}; lost to full slots ${pc(chestRows[k].lostShare)}; mean wait ${f2(wait / Math.max(1, opened) / HOUR)} h (eligible ${elig})`);
}

// 7. Season
console.log('\n7. Season track tier reached (of 30) and season-end rewards');
for (const k of ALL_PATTERNS) {
  const xs = by(k);
  console.log(`   ${k.padEnd(9)} Season 1 (from day 1): median tier ${f0(median(xs.map((x) => x.track.S1)))}; Season 2 (full 28 days): median tier ${f0(median(xs.map((x) => x.track.S2)))}, finished track ${pc(mean(xs.map((x) => (x.track.S2 >= 30 ? 1 : 0))))}; season-end rewards paid ${xs.reduce((s, x) => s + x.seasonEnd.length, 0)}`);
}

// ------------------------------------------------------------ the design goals
const fin = levelErr[CHECKPOINTS.filter((c) => c <= DAYS).pop()];
assert.ok(fin.mae < 0.3, `Levels settle near true skill (mean |error| ${fin.mae.toFixed(3)})`);
assert.ok(Math.abs(fin.bias) < 0.2, `no drift of the whole ladder (bias ${fin.bias.toFixed(3)})`);
assert.ok(fin.corr > 0.95, `Level orders players by skill (corr ${fin.corr.toFixed(3)})`);
assert.ok(settled.length / smurfs.length > 0.9 && median(settled) <= 30, 'smurfs are placed within about 30 matches');
assert.ok(perMatch(pairs, (x) => x.income.match) < perMatch(regular, (x) => x.income.match), 'repeating one opponent earns fewer Coins per match');
assert.ok(perMatch(pairs, (x) => x.chest.dropped) < perMatch(regular, (x) => x.chest.dropped), 'repeating one opponent earns fewer chests per match');
assert.ok(perMatch(boosted, (x) => x.income.match) < perMatch(regular, (x) => x.income.match), 'a partner who throws does not pay in Coins');
assert.ok(boostGain < 0.3, `a partner who throws barely moves Level (${boostGain.toFixed(3)} above honest players)`);
assert.ok(minCoins >= 0, 'no balance ever goes below zero');
assert.ok(chestRows.casual.lostShare < 0.05 && chestRows.regular.lostShare < 0.1, 'chest timers keep pace for casual and regular players');
assert.ok(incomeRows.grinder.total < 3 * incomeRows.regular.total, 'grinding pays less than its extra hours');
assert.ok(secs < 90, `simulation runs in reasonable time (${secs.toFixed(1)} s)`);
console.log(`\nEconomy simulation passed (${secs.toFixed(1)} s).`);
