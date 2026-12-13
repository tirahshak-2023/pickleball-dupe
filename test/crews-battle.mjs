// Crew battles end to end: deterministic sims (measured against the engine's
// points share), lineups, the human's own line as a match spec and its result,
// the reward plan (team cup, treasury money, individual money, chests), Level
// weights through the Progression API (full for scheduled singles, reduced for
// an all-crew four), walkovers, tournaments (round robin and knockout) with
// entries paid by two signatures, and a live line between two real players.
import assert from 'node:assert/strict';
import { CrewService, LIMITS } from '../src/crew-service.js';
import { dispatch, DEBUG } from '../src/crew-ops.js';
import { simLine, LENGTHS, LIVE_FORMAT, lineRng, rallyShare, SIM, WEIGHT, REWARDS, checkGames, fillLineup, roundRobin, knockoutPairs, matchWeight, LINE_SETS } from '../src/social/battle.js';
import { fallbackLevelStep } from '../src/social/progression.js';
import { CPU } from '../src/social/world.js';
import { CrewClient } from '../src/crew-client.js';
import { MemoryAdapter, freshProfile } from '../src/save.js';

DEBUG.onError = (e) => { throw e; };
const H = 3_600_000;

// ---------------------------------------------------------------- 1. sims: deterministic, and they match the engine
assert.deepEqual(simLine(4.2, 4, { format: LENGTHS.full, rng: lineRng('e1', 'f1', 0) }), simLine(4.2, 4, { format: LENGTHS.full, rng: lineRng('e1', 'f1', 0) }), 'the same line gives the same result');
assert.notDeepEqual(simLine(4.2, 4, { format: LENGTHS.full, rng: lineRng('e1', 'f1', 0) }), simLine(4.2, 4, { format: LENGTHS.full, rng: lineRng('e1', 'f1', 1) }));
assert.equal(rallyShare(4, 4), 0.5);
const N = 3000, logit = (s) => Math.log(s / (1 - s));
const measured = [];
let num = 0, den = 0;
for (const gap of [0, 0.25, 0.5, 1]) {
  let pf = 0, pa = 0, wins = 0;
  for (let i = 0; i < N; i++) {
    const r = simLine(4 + gap, 4, { format: LENGTHS.full, rng: lineRng('measure', String(gap), i) });
    assert.ok(checkGames(r.games, LENGTHS.full).ok, 'every simulated score is a legal score');
    for (const g of r.games) { pf += g.a; pa += g.b; }
    if (r.winner === 'a') wins++;
  }
  const share = pf / (pf + pa);
  if (gap > 0) { const w = (pf + pa) * share * (1 - share); num += w * gap * logit(share); den += w * gap * gap; }
  measured.push({ gap, share, wins: wins / N });
}
for (let i = 1; i < measured.length; i++) assert.ok(measured[i].share > measured[i - 1].share && measured[i].wins > measured[i - 1].wins, 'a bigger Level gap wins more');
assert.ok(Math.abs(measured[0].share - 0.5) < 0.02 && Math.abs(measured[0].wins - 0.5) < 0.03, 'equal Levels are even');
const slope = num / den;
assert.ok(Math.abs(slope - 0.96) < 0.08, `simulated points-share slope ${slope.toFixed(3)} is near the engine's 0.960`);
for (const sh of [0, 1, 2]) { const r = simLine(3, 3, { doubles: true, format: LENGTHS.long, rng: lineRng('bo3', 'f', sh) }); assert.ok(checkGames(r.games, LENGTHS.long).ok && r.games.length >= 2); }

// ---------------------------------------------------------------- 2. a battle between two crews, by hand
function world() {
  let t = Date.UTC(2026, 11, 9, 9, 0, 0), n = 0;
  const svc = new CrewService(null, { now: () => t, ids: (p) => `${p}${(++n).toString(36).padStart(5, '0')}` });
  const clock = { get t() { return t; }, set t(v) { t = v; } };
  const add = (id, singles, { cpu = true, doubles = singles - 0.05 } = {}) => { assert.ok(svc.upsertPlayer(id, { name: id.slice(1, 6).toUpperCase(), levels: { singles, doubles, mixed: doubles } }, { cpu }).ok, id); return id; };
  const crewOf = (cap, name, tag, levels) => {
    const c = svc.create(cap, { name, tag, policy: 'open' }).crew;
    for (const [i, lv] of levels.entries()) { const id = add(`p${tag.toLowerCase()}mem${i}x`, lv); svc._admit(c, id); }
    return c;
  };
  return { svc, clock, add, crewOf };
}
const W = world();
const { svc, clock } = W;
const human = W.add('phuman0001', 4.0, { cpu: false, doubles: 3.9 });
const capA = W.add('pcapaaaaa1', 4.3), capB = W.add('pcapbbbbb1', 4.4);
const A = W.crewOf(capA, 'Oak Hollow Aces', 'OHA', [4.25, 4.1, 3.95, 3.8, 3.7, 3.6]);
svc._admit(A, human);
const B = W.crewOf(capB, 'Harbor Dinkers', 'HBD', [4.3, 4.2, 4.05, 3.9, 3.85, 3.7]);
const coachA = A.members[1].id, treasA = A.members[2].id, coachB = B.members[1].id, treasB = B.members[2].id;
for (const [c, cap, coach, tr] of [[A, capA, coachA, treasA], [B, capB, coachB, treasB]]) {
  assert.ok(svc.setRole(cap, c.id, coach, 'coach', true).ok && svc.setRole(cap, c.id, cap, 'coach', false).ok && svc.setRole(cap, c.id, tr, 'treasurer', true).ok);
}
const t0 = clock.t;
const ev = svc.createEvent(coachA, A.id, { kind: 'battle', invite: [B.id], size: 'standard', windows: [{ start: t0 + H, end: t0 + 5 * H }] }).event;
assert.ok(svc.respondEvent(coachB, ev.id, { accept: true }).ok);
assert.equal(ev.status, 'agreed');
assert.equal(svc.matchSpec(human, ev.id).reason, 'not-open', 'no line before the window opens');
// the Coach of B sets part of a lineup; the rest is filled by Level
const bTop = [...B.members].sort((x, y) => svc.player(y.id).levels.singles - svc.player(x.id).levels.singles);
assert.ok(svc.setLineup(coachB, ev.id, [[bTop[2].id], [], [], [], []]).ok);
assert.equal(svc.setLineup(human, ev.id, [[human], [], [], [], []]).reason, 'no-permission');
clock.t = t0 + H + 1;
svc.tick();
assert.equal(ev.status, 'live');
const fx = ev.fixtures[0];
assert.equal(fx.lines.length, 5);
assert.deepEqual(fx.lines.map((l) => l.kind), LINE_SETS.standard);
assert.equal(fx.lines[0].b[0], bTop[2].id, 'the Coach\'s pick is kept');
const myLine = fx.lines.find((l) => l.a.includes(human));
assert.ok(myLine, 'a computer-run Coach always picks the person in the crew');
assert.equal(myLine.result, null, 'the human line waits for the human');
for (const l of fx.lines) if (l !== myLine) assert.equal(l.result.how, 'sim', 'every other line is simulated at once');
const lineupA = ev.lineups[A.id].lines.flat();
assert.equal(new Set(lineupA).size, 7, 'seven different players on five lines');
// the spec for my line
const sp = svc.matchSpec(human, ev.id);
assert.ok(sp.ok, sp.message);
const spec = sp.spec;
const doubles = myLine.kind === 'doubles';
assert.deepEqual(spec.format, { target: 11, bestOf: 1, winBy: 2 }, 'a scheduled crew match is one game to 11');
assert.equal(spec.ladder, doubles ? 'doubles' : 'singles');
assert.equal(spec.mode, 'crew-battle');
assert.equal(spec.flags.scheduled, true);
assert.equal(spec.flags.allCrew, doubles);
assert.equal(spec.rewardCtx.weight, doubles ? WEIGHT.allCrewFour : WEIGHT.scheduled);
assert.deepEqual(spec.levels.opp, myLine.b.map((id) => svc.player(id).levels[spec.ladder]));
assert.equal(spec.bots.far.length, myLine.b.length);
assert.equal(spec.sides.near[0].id, human);
assert.deepEqual(spec.crew, { eventId: ev.id, fixtureId: 'f1', line: myLine.i, side: 'a', crewId: A.id, oppCrewId: B.id });
// the same event replayed from a copy simulates the same way
const copy = new CrewService(JSON.parse(JSON.stringify(svc.state)), { now: () => clock.t });
assert.deepEqual(copy.state.events[ev.id].fixtures[0].lines.map((l) => l.result), fx.lines.map((l) => l.result));
// a bad score is refused; then the human reports a win (game.result() shape)
assert.equal(svc.reportLine(human, ev.id, { result: { winner: 'near', games: [{ near: 11, far: 10 }] } }).reason, 'bad-score');
assert.equal(svc.reportLine(human, ev.id, { result: { winner: 'far', games: [{ near: 11, far: 6 }] } }).reason, 'bad-score');
assert.equal(svc.reportLine(capB, ev.id, { result: { winner: 'near', games: [{ near: 11, far: 6 }] } }).reason, 'no-line');
const cupsA = A.cups, cupsB = B.cups, trA = A.treasury, trB = B.treasury;
const rep = svc.reportLine(human, ev.id, { result: { winner: 'near', games: [{ near: 11, far: 6 }] }, humanSide: 'near' });
assert.ok(rep.ok && rep.won && rep.done, 'the last open line finishes the battle');
assert.deepEqual(rep.line.games, [{ a: 11, b: 6 }]);
assert.equal(ev.status, 'done');
const res = ev.result;
const aLines = fx.lines.filter((l) => l.result.winner === 'a').length;
assert.equal(res.lines.a, aLines);
assert.equal(res.winner, aLines >= 3 ? A.id : B.id);
const winner = res.winner === A.id ? A : B, loser = winner === A ? B : A;
// team cup and treasury money
assert.equal(winner.cups, (winner === A ? cupsA : cupsB) + 1);
assert.equal(winner.trophies[0].eventId, ev.id);
assert.equal(loser.cups, winner === A ? cupsB : cupsA);
assert.equal(A.treasury - trA, winner === A ? REWARDS.battle.treasuryWin : REWARDS.battle.treasuryLoss);
assert.equal(B.treasury - trB, winner === B ? REWARDS.battle.treasuryWin : REWARDS.battle.treasuryLoss);
assert.ok(winner.wins >= 1 && loser.losses >= 1);
// individual money and the chest: only real people get them, never computer-run players
const expected = REWARDS.battle.lineWin + (winner === A ? REWARDS.battle.crewWinBonus : 0);
assert.equal(svc.payoutFor(human), expected);
assert.equal(res.money[human], expected);
assert.deepEqual(Object.keys(res.money), [human]);
assert.deepEqual(svc.awardsFor(human).map((x) => x.kind), winner === A ? ['chest'] : []);
assert.equal(svc.reportLine(human, ev.id, { result: { winner: 'near', games: [{ near: 11, far: 6 }] } }).reason, 'closed');
const battleSummary = `crew ${winner === A ? 'won' : 'lost'} ${res.lines.a}-${res.lines.b}, my line ${myLine.kind} 11-6, ${expected} Coins to me`;
// dual approvals on the prize money: the Treasurer raises a bonus, the Captain signs
const bonus = svc.raiseSpend(treasA, A.id, { kind: 'bonus', to: [human], each: 50 });
assert.ok(bonus.ok);
assert.equal(svc.payoutFor(human), expected, 'one signature pays nothing');
assert.equal(svc.signSpend(human, A.id, bonus.spend.id).reason, 'no-permission');
assert.ok(svc.signSpend(capA, A.id, bonus.spend.id).approved);
assert.equal(svc.payoutFor(human), expected + 50);
// claim: earnings are the person's own
assert.equal(svc.claimPayout(human).coins, expected + 50);

// ---------------------------------------------------------------- 3. Level weight: scheduled singles in full, an all-crew four counts less
assert.equal(matchWeight({ scheduled: true, doubles: false, allCrew: false }), 1);
assert.equal(matchWeight({ scheduled: true, doubles: true, allCrew: true }), 0.5);
assert.equal(matchWeight({ scheduled: true, doubles: true, allCrew: false }), 1, 'a crew pair against an online pair counts in full');
const full = fallbackLevelStep(4, { oppLevel: 4.2, pointsFor: 11, pointsAgainst: 6, weight: 1 });
const half = fallbackLevelStep(4, { oppLevel: 4.2, pointsFor: 11, pointsAgainst: 6, weight: 0.5 });
assert.ok(full.delta > 0 && Math.abs(half.delta - full.delta / 2) <= 0.0051, `weight 0.5 gives half the step (${full.delta} vs ${half.delta})`);

// ---------------------------------------------------------------- 4. lineups, walkovers, a live line
assert.deepEqual(fillLineup([{ id: 'x1', levels: { singles: 5 } }, { id: 'x2', levels: { singles: 4 } }], ['singles', 'singles', 'doubles']), [['x1'], ['x2'], []], 'short crews leave lines empty');
const lu = fillLineup([1, 2, 3, 4, 5].map((i) => ({ id: `m${i}`, levels: { singles: 6 - i, doubles: 6 - i } })), ['singles', 'doubles'], { skip: ['m1'], include: ['m5'] });
assert.deepEqual(lu, [['m5'], ['m3', 'm4']], 'a sitter-out is skipped and an included player takes the weakest automatic place');
{
  const W2 = world();
  const s2 = W2.svc;
  const h1 = W2.add('phumanaaa1', 4, { cpu: false }), h2 = W2.add('phumanbbb1', 4.1, { cpu: false });
  const ca = s2.create(h1, { name: 'Live One', tag: 'LV1', policy: 'open' }).crew;
  const cb = s2.create(h2, { name: 'Live Two', tag: 'LV2', policy: 'open' }).crew;
  for (const c of [ca, cb]) for (let i = 0; i < 3; i++) s2._admit(c, W2.add(`p${c.tag.toLowerCase()}cpumem${i}`, 3.5 + i * 0.1));
  const e2 = s2.createEvent(h1, ca.id, { kind: 'battle', invite: [cb.id], size: 'small', windows: [{ start: W2.clock.t, end: W2.clock.t + 2 * H }] }).event;
  assert.ok(s2.setLineup(h1, e2.id, [[h1], [], []]).ok && s2.setLineup(h2, e2.id, [[h2], [], []]).ok);
  assert.ok(s2.respondEvent(h2, e2.id, { accept: true }).ok);
  s2.tick();
  assert.equal(e2.status, 'live');
  const spec1 = s2.matchSpec(h1, e2.id).spec, spec2 = s2.matchSpec(h2, e2.id).spec;
  assert.deepEqual(spec1.format, LIVE_FORMAT, 'two real players meeting live play the Online game to 5');
  assert.ok(spec1.flags.live && spec2.flags.live && spec1.bots.far.length === 0);
  assert.ok(s2.reportLine(h1, e2.id, { result: { winner: 'near', games: [{ near: 5, far: 3 }] } }).waiting);
  assert.ok(s2.reportLine(h2, e2.id, { result: { winner: 'near', games: [{ near: 5, far: 2 }] } }).disputed, 'different stories: both report again');
  assert.ok(s2.reportLine(h1, e2.id, { result: { winner: 'near', games: [{ near: 5, far: 3 }] } }).waiting);
  const agreed = s2.reportLine(h2, e2.id, { result: { winner: 'far', games: [{ near: 3, far: 5 }] } });
  assert.ok(agreed.ok && agreed.won === false && agreed.done, 'the same story from both sides settles the line');
  assert.equal(e2.fixtures[0].lines[0].result.winner, 'a');
  // a window that closes with a human line unplayed: walkover against them
  W2.clock.t += 3 * H;
  const e3 = s2.createEvent(h1, ca.id, { kind: 'battle', invite: [cb.id], size: 'small', windows: [{ start: W2.clock.t, end: W2.clock.t + H }] }).event;
  assert.ok(s2.respondEvent(h2, e3.id, { accept: true }).ok);
  s2.setLineup(h2, e3.id, [[s2.state.crews[cb.id].members[1].id], [], []]);
  s2.tick();
  assert.equal(s2.matchSpec(h1, e3.id).spec.format.target, 11, 'against computer-run players the event format holds');
  W2.clock.t += H + LIMITS.reportGraceMs + 1;
  s2.tick();
  assert.equal(e3.status, 'done');
  const mine = e3.fixtures[0].lines.find((l) => l.a.includes(h1));
  assert.equal(mine.result.how, 'walkover');
  assert.equal(mine.result.winner, 'b');
  assert.equal(e3.result.money[h1] ?? 0, 0, 'no Coins for a line not played, even when the crew wins');
  assert.equal(s2.reportLine(h1, e3.id, { result: { winner: 'near', games: [{ near: 11, far: 2 }] } }).reason, 'closed');
}

// ---------------------------------------------------------------- 5. tournaments
assert.equal(roundRobin(['a', 'b', 'c', 'd']).flat().length, 6);
assert.equal(roundRobin(['a', 'b', 'c']).flat().length, 3);
assert.deepEqual(knockoutPairs(['s1', 's2', 's3', 's4', 's5']), [['s1', null], ['s4', 's5'], ['s2', null], ['s3', null]], 'Seed 1 is the top and byes go to the top seeds');
function tournament(nCrews) {
  const T = world();
  const s = T.svc;
  const crews = [];
  for (let i = 0; i < nCrews; i++) {
    const cap = T.add(`pcaptain${i}x`, 4 + i * 0.1);
    const c = T.crewOf(cap, `Crew ${String.fromCharCode(65 + i)} Club`, `CR${String.fromCharCode(65 + i)}`, [3.8 + i * 0.1, 3.9 + i * 0.1, 4 + i * 0.1, 3.7 + i * 0.1]);
    s.setRole(cap, c.id, c.members[1].id, 'treasurer', true);
    c.treasury = 1000;
    crews.push(c);
  }
  const host = crews[0];
  const before = crews.map((c) => c.treasury);
  const e = s.createEvent(host.members[0].id, host.id, { kind: 'tournament', invite: crews.slice(1).map((c) => c.id), entry: 100, size: 'small', windows: [{ start: T.clock.t + H, end: T.clock.t + 5 * H }] }).event;
  for (const c of crews.slice(1)) assert.ok(s.respondEvent(c.members[0].id, e.id, { accept: true }).ok);
  for (const c of crews) {
    const sp = c.spends.find((x) => x.kind === 'entry');
    assert.ok(s.signSpend(c.members[0].id, c.id, sp.id).signed);
    assert.equal(c.treasury, 1000, 'one signature pays no entry');
    assert.ok(s.signSpend(c.members[1].id, c.id, sp.id).approved);
  }
  assert.equal(e.pool, 100 * nCrews);
  T.clock.t += H + 1;
  s.tick();
  assert.equal(e.status, 'done', 'all computer-run: every tie is simulated at once');
  const pool = REWARDS.tournament.basePerCrew * nCrews + 100 * nCrews;
  const got = crews.map((c, i) => c.treasury - (before[i] - 100));
  assert.equal(got[crews.indexOf(crews.find((c) => c.id === e.result.winner))], Math.floor(pool * REWARDS.tournament.split[0]));
  assert.ok(got.reduce((x, y) => x + y, 0) <= pool && got.reduce((x, y) => x + y, 0) >= pool - nCrews, 'the whole pool is paid out (rounded down)');
  assert.equal(crews.find((c) => c.id === e.result.winner).cups, crews.find((c) => c.id === e.result.winner).trophies.length);
  return e;
}
const rr = tournament(4);
assert.equal(rr.format.rounds, 'round-robin');
assert.equal(rr.fixtures.length, 6);
assert.equal(rr.result.ranking.length, 4);
const ko = tournament(5);
assert.equal(ko.format.rounds, 'knockout');
assert.equal(ko.fixtures.length, 7, '5 crews: 4 first-round ties (3 byes), 2 semi-finals, 1 final');
assert.equal(ko.seeds.length, 5);
const final = ko.fixtures.find((f) => f.round === 3);
assert.equal(ko.result.winner, final.winner === 'a' ? final.a : final.b);

// ---------------------------------------------------------------- 6. through the client: rewards go through the Progression API
let tc = Date.UTC(2026, 11, 9, 18, 0, 0), nc = 0;
const calls = { apply: [], chest: [], coins: [] };
const lv = { singles: 3.6, doubles: 3.5, mixed: 3.5 };
const progression = {
  levelOf: (p, ladder) => lv[ladder],
  rankOf: (x) => ({ name: x >= 3.75 ? 'Intermediate' : 'Amateur' }),
  applyMatch: (p, ctx, result) => { calls.apply.push(ctx); const delta = ctx.weight * (result.winner === 'near' ? 0.06 : -0.06); lv[ctx.ladder] += delta; return { ok: true, coins: 12, level: { ladder: ctx.ladder, delta } }; },
  dropChest: (p, ctx) => { calls.chest.push(ctx); return { ok: true, chest: { rarity: 'rare' } }; },
  chestCount: () => calls.chest.length,
  grantCoins: (p, n, source) => { calls.coins.push([n, source]); p.coins += n; },
};
const profile = freshProfile(tc);
profile.name = 'TESTER';
profile.coins = 500;
Object.assign(profile.crew, { id: 'ptester00001', key: 'tester-key-0123456789abcdef' }); // a fixed identity: the same world every run
const client = new CrewClient({ getProfile: () => profile, save() {}, adapter: new MemoryAdapter(), fetchImpl: null, progression, now: () => tc, ids: (p) => `${p}${(++nc).toString(36).padStart(5, '0')}` });
assert.equal(await client.connect(), 'local');
assert.deepEqual(client.card().levels, { singles: 3.6, doubles: 3.5, mixed: 3.5 }, 'the card reads Levels from the ladder');
const dir = await client.call('directory', { near: 3.6 });
const open = dir.crews.find((c) => c.policy === 'open' && c.minLevel <= 3.6 && c.members < c.capacity);
assert.ok((await client.call('join', { crewId: open.id })).joined);
tc += 1000;
let mine = await client.refresh();
let battle = mine.events.find((e) => e.kind === 'battle');
assert.ok(battle && battle.status === 'proposed', 'the crew\'s computer-run Coach sets up a battle for the new member');
tc += CPU.REPLY_MS + 1;
mine = await client.refresh();
battle = mine.events.find((e) => e.id === battle.id);
assert.equal(battle.status, 'live', 'the rival Coach answered and the window is open');
assert.ok(battle.myLine);
const cs = await client.matchSpec(battle.id);
assert.ok(cs.ok, cs.message);
const coinsBefore = profile.coins;
const report = await client.finishMatch(cs.spec, { winner: 'near', games: [{ near: 11, far: 8 }], forfeit: null });
assert.ok(report.ok && report.counted && report.crew.ok);
const ctx = calls.apply.at(-1);
assert.equal(ctx.mode, 'crew-battle');
assert.equal(ctx.scheduled, true);
assert.equal(ctx.allCrew, cs.spec.doubles);
assert.equal(ctx.weight, cs.spec.doubles ? 0.5 : 1);
assert.equal(ctx.oppLevel, cs.spec.levels.oppTeam);
assert.equal(ctx.ladder, cs.spec.ladder);
assert.deepEqual(report.rewards, { ok: true, coins: 12, level: { ladder: ctx.ladder, delta: ctx.weight * 0.06 } });
const done = (await client.refresh()).events.find((e) => e.id === battle.id);
assert.equal(done.status, 'done');
const myMoney = done.result.money[profile.crew.id] || 0;
assert.equal(report.claimed, myMoney, 'battle money is claimed into my Coins');
assert.equal(profile.coins - coinsBefore, myMoney);
const crewWon = done.result.winner === mine.crew.id;
assert.equal(calls.chest.length, crewWon ? 1 : 0, 'a battle win drops a chest through Progression');
if (crewWon) assert.deepEqual([calls.chest[0].mode, calls.chest[0].source, calls.chest[0].eventId], ['crew-battle', 'crew-battle', battle.id]);
assert.equal((await client.refresh()).awards.length, 0, 'the chest award is claimed once');
// too late: a line reported after it was settled counts as practice, never toward Level
const late = await client.finishMatch(cs.spec, { winner: 'near', games: [{ near: 11, far: 3 }] });
assert.equal(late.counted, false);
assert.equal(calls.apply.at(-1).mode, 'crew-practice');
assert.equal(calls.apply.at(-1).weight, 0);
// ---------------------------------------------------------------- 7. with the real Progression API (src/meta, the client's default)
const { levelOf } = await import('../src/meta/ladder.js');
const { ensureChests } = await import('../src/meta/chests.js');
let nr = 0;
const rp = freshProfile(tc);
rp.name = 'REAL';
Object.assign(rp.crew, { id: 'prealplayer1', key: 'real-key-0123456789abcdef' });
const real = new CrewClient({ getProfile: () => rp, save() {}, adapter: new MemoryAdapter(), fetchImpl: null, now: () => tc, ids: (p) => `${p}r${(++nr).toString(36).padStart(5, '0')}` });
await real.connect();
const rlv = real.card().levels.singles;
const rOpen = (await real.call('directory', { near: rlv })).crews.find((c) => c.policy === 'open' && c.minLevel <= rlv && c.members < c.capacity);
assert.ok((await real.call('join', { crewId: rOpen.id })).joined);
tc += 1000; await real.refresh();
tc += CPU.REPLY_MS + 1;
const rb = (await real.refresh()).events.find((e) => e.kind === 'battle' && e.myLine);
const rs = (await real.matchSpec(rb.id)).spec;
const lvBefore = levelOf(rp, rs.ladder), chestsBefore = ensureChests(rp).slots.filter(Boolean).length;
const rrep = await real.finishMatch(rs, { winner: 'near', games: [{ near: 11, far: 8 }] });
assert.ok(rrep.rewards.ok && rrep.rewards.ranked && rrep.rewards.level.counted, 'a crew battle line is ranked');
assert.equal(rrep.rewards.level.ladder, rs.ladder);
assert.ok(levelOf(rp, rs.ladder) > lvBefore, 'the win moved my Level up on that ladder');
if (rs.doubles) assert.match(rrep.rewards.level.why, /counted 50%/, 'an all-crew four counts half');
assert.ok(ensureChests(rp).slots.filter(Boolean).length > chestsBefore, 'chests dropped into my slots');
const realSummary = `${rs.ladder} ${lvBefore} -> ${levelOf(rp, rs.ladder)}, chests ${chestsBefore} -> ${ensureChests(rp).slots.filter(Boolean).length}`;
console.log(`Crews battle: sims measured (points share ${measured.map((m) => `${m.gap}:${m.share.toFixed(3)}/win ${m.wins.toFixed(3)}`).join(', ')}; slope ${slope.toFixed(3)} vs engine 0.960); battle ${battleSummary}; weights 1 and 0.5; live line, walkover, round robin (6 ties) and knockout (7 ties) with signed entries; client rewards via Progression (${crewWon ? 'won, chest dropped' : 'lost, no chest'}); real src/meta: ${realSummary} passed.`);

// The Analyst's scouting focus: a small edge against opponents of the studied style, pro rata in doubles
{
  const { scoutEdge, SIM } = await import('../src/social/battle.js');
  const cards = { x: { style: 'banger' }, y: { style: 'dinker' } };
  if (scoutEdge('banger', ['x', 'y'], cards) !== SIM.FOCUS_EDGE / 2) throw new Error('focus edge pro rata');
  if (scoutEdge(null, ['x'], cards) !== 0 || scoutEdge('lobber', ['x', 'y'], cards) !== 0) throw new Error('no focus, no edge');
  console.log(`Scouting focus: +${SIM.FOCUS_EDGE} Level against the studied style (half in doubles against one of two).`);
}
