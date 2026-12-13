// Career core: a scripted athlete plays several seasons through the facade
// (src/career/index.js), with match results from a fake result generator
// (the Career sim, playing the athlete at a scripted true Level). Checks: no
// dead ends, money never negative, the reveal order and nothing shown before
// it is earned, rankings and seeds, finals best of 5, controls by event,
// national decline-only, injuries public only by forfeit, withdrawal or
// media, JSON round trips, and same seed + same choices = same career.
import assert from 'node:assert/strict';
import * as C from '../src/career/index.js';
import { systemLines } from '../src/guide/script.js';
import { simMatch } from '../src/career/sim.js';
import { SYSTEMS, isOpen } from '../src/career/unlocks.js';
import { rankingList, rankOf, CATS } from '../src/career/tour.js';
import { traitsOf } from '../src/career/world.js';
import * as Life from '../src/career/life-adapter.js';

const SEASONS = 3;
const WEEKS = 36 * SEASONS;
const REQUIRES = Object.fromEntries(SYSTEMS.map((s) => [s.id, s.requires]));
const PUBLIC_WAYS = new Set(['forfeit', 'withdrawal', 'media']);
const T = { bhErr: 1, fhErr: 1, lowErr: 1, highErr: 1, lobDefense: 1, pace: 1, stamina: 1, nerves: 1 };

// The athlete's true playing strength rises over the seasons (they get better at the game).
const trueLevel = (week) => Math.min(6.6, 3.8 + 0.9 * (week / 36));

function fakeResult(c, spec, n, forfeitAfterOne) {
  const near = spec.recordMeta.sides.near.map((s, i) => (i === 0
    ? { id: 'me', name: s.name, level: trueLevel(c.week), style: 'allround', traits: T, form: 0, fatigue: 0, injuries: [], age: c.me.age }
    : { ...spec.bots.near1, injuries: [] }));
  const far = spec.bots.far.map((b) => ({ ...b, injuries: [] }));
  const r = simMatch({ seed: (spec.seed + n * 7919) >>> 0, format: spec.format, doubles: spec.doubles, a: near, b: far, full: true });
  const rec = r.record;
  if (forfeitAfterOne) {
    rec.games = rec.games.slice(0, 1);
    rec.forfeit = 'near';
    rec.winner = 'far';
    rec.endReason = 'forfeit';
  }
  return { winner: rec.winner, games: rec.games, forfeit: rec.forfeit, record: rec, summary: rec.summary };
}

// One week of the scripted athlete. st collects what the checks need.
function playWeek(c, st) {
  if (c.retired) { const r = C.advanceWeek(c); assert.ok(r.ok, 'a retired career still moves on'); return r; }
  const o = C.weekOptions(c);
  assert.ok(o.ok, 'week options');
  const plan = { decide: {} };
  for (const d of o.decisions) {
    if (d.kind === 'club' || d.kind === 'renewal' || d.kind === 'trial') plan.decide[d.id] = 'accept';
    else if (d.kind === 'sponsor') plan.decide[d.id] = 'accept';
    else if (d.kind === 'agent-renew') plan.decide[d.id] = c.money > 6000 ? 'accept' : 'decline';
    else if (d.kind === 'story') plan.decide[d.id] = d.choices[0].id;
  }
  if (o.agents && !C.careerView(c).agent?.agent) {
    const pick = o.agents.filter((a) => a.willing && c.money - a.fee >= 1500).sort((a, b) => b.fee - a.fee)[0];
    if (pick) plan.agent = pick.id;
  }
  if (o.staff) {
    const have = new Set(o.staff.team.personal.map((m) => m.role));
    for (const role of ['coach', 'physio', 'analyst']) {
      const cand = o.staff.market.filter((m) => m.role === role).sort((a, b) => a.wage - b.wage)[0];
      if (!have.has(role) && cand && c.money > cand.wage * 14 + 2000) { plan.hire = [cand.id]; break; }
    }
  }
  const injured = Life.injuriesOf(c).some((i) => i.grade !== 'niggle');
  const avail = (id) => o.day.some((a) => a.id === id && a.available);
  let day = injured ? ['rest', 'recovery'] : c.week % 2 ? ['train-hard', 'recovery'] : ['technical', 'footwork'];
  if (c.money < 500) day = ['clinic', 'rest'];
  if (avail('sponsor-event') && c.week % 6 === 3) day = ['sponsor-event', day[1]];
  plan.day = day.filter(avail);
  const nightOut = o.evening.find((e) => e.id === 'drinks-friends' && e.available);
  plan.evening = nightOut && c.week % 7 === 0 ? 'drinks-friends' : 'early-sleep';
  plan.food = o.food.filter((f) => f.cost <= 20).slice(0, o.foodPicks).map((f) => f.id);
  plan.enter = [];
  plan.partners = {};
  if (o.assessment && Life.injuriesOf(c).some((i) => i.stage === 6)) plan.assessment = true;
  for (const f of o.fixtures) {
    if (injured || f.status !== 'entries' || f.week !== c.week + 1) continue;
    let budget = c.money - 400 - f.travel;
    for (const opt of f.options) {
      const div = opt.divisions.find((d) => d.accepted);
      if (!div || budget < div.fee || opt.entered) continue;
      if (opt.disc !== 'singles') {
        const mate = div.partners[0];
        if (!mate) continue;
        plan.partners[`${f.id}:${opt.disc}`] = mate.id;
      }
      plan.enter.push({ event: f.id, disc: opt.disc, div: div.id, partner: plan.partners[`${f.id}:${opt.disc}`] || null });
      budget -= div.fee;
      st.entries++;
    }
    if (!o.fixtures.some((x) => x.kind === 'open' && x.status === 'drawn')) st.entered = true;
  }
  plan.withdraw = [];
  for (const f of o.fixtures) {
    if (f.kind === 'national' && f.declinable && st.declines < 2 && (st.natSeen++ % 2 === 0)) { plan.withdraw.push(f.id); st.declineWindow = f.id; }
  }
  const p = C.planWeek(c, plan);
  assert.ok(p.results, `the plan is accepted (${p.message || ''})`);
  for (const r of p.results) if (!r.ok && r.kind !== 'hire' && r.kind !== 'agent') st.planFailures.push(`${r.kind}:${r.reason}`);
  if (plan.withdraw.length && p.results.some((r) => r.kind === 'withdraw' && r.ok)) st.declines++;
  assert.ok(c.money >= 0, 'money never negative after planning');
  let m;
  let guard = 0;
  while ((m = C.nextMatch(c))) {
    assert.ok(guard++ < 40, 'a week ends: no endless matches');
    st.check(m);
    const hurt = Life.injuriesOf(c).some((i) => i.grade !== 'niggle');
    const k = st.n++;
    let rep;
    if (hurt && st.forfeits < 2) { rep = C.applyMatch(c, m, fakeResult(c, m, k, true)); st.forfeits++; }
    else if (hurt) { rep = C.skipMatch(c, m, m.type === 'open' || m.type === 'finals' ? 'injury' : 'withdraw'); st.withdrawals++; }
    else if (k % 37 === 5) rep = C.skipMatch(c, m, 'withdraw');
    else rep = C.applyMatch(c, m, fakeResult(c, m, k, false));
    assert.ok(rep.ok, `match settles (${rep.message || ''})`);
    assert.ok(c.money >= 0, 'money never negative after a match');
    st.matches++;
  }
  const r = C.advanceWeek(c);
  assert.ok(r.ok, `the week can always end (${r.message || ''})`);
  assert.ok(c.money >= 0, 'money never negative after a week');
  return r;
}

function newState() {
  return { n: 0, matches: 0, entries: 0, declines: 0, natSeen: 0, withdrawals: 0, forfeits: 0, planFailures: [], specs: { open: 0, finals: 0, league: 0, national: 0, trial: 0 }, finalsSeen: 0, check: () => {} };
}

function specChecks(c, st) {
  return (m) => {
    st.specs[m.type]++;
    if (m.type === 'trial') assert.equal(m.format.bestOf, 1, 'a trial is one game');
    else assert.equal(m.format.bestOf, m.context.isFinal ? 5 : 3, 'finals best of 5, other rounds best of 3');
    if (m.context.isFinal) st.finalsSeen++;
    assert.ok(m.format.target === 11 && m.format.winBy === 2, 'games to 11, win by 2');
    assert.equal(m.controls, m.type === 'league' || m.type === 'trial' ? 'any' : 'pro', `controls for ${m.type}`);
    assert.equal(m.career.trackEffort, m.controls === 'pro', 'effort tracked with Pro controls');
    for (const b of m.bots.far) assert.deepEqual(b.traits, traitsOf(c.world.players[b.id]), 'opponents play with their real hidden traits');
    if (m.bots.near1) assert.deepEqual(m.bots.near1.traits, traitsOf(c.world.players[m.bots.near1.id]), 'the partner too');
    assert.equal(m.career.modifiers.near.length, m.doubles ? 2 : 1, 'modifiers for our side');
    assert.equal(m.career.modifiers.far.length, m.bots.far.length, 'modifiers for theirs');
    assert.ok(m.recordMeta.sides.near[0].id === 'me' && m.looks.near.length === m.names.near.length, 'record sides, names and looks');
    assert.ok(!/"draw"/.test(JSON.stringify(m.context)), 'the hidden draw never shows');
  };
}

function weeklyChecks(c) {
  const order = c.unlocks.order;
  order.forEach((id, i) => REQUIRES[id].forEach((r) => assert.ok(order.indexOf(r) >= 0 && order.indexOf(r) < i, `${id} is revealed after ${r}`)));
  const v = C.careerView(c), o = C.weekOptions(c);
  assert.ok(!/"draw"|"traits"|"potential"/.test(JSON.stringify(v)), 'the view holds no hidden numbers');
  for (const [key, sys] of [['club', 'clubs'], ['agent', 'agents'], ['sponsors', 'sponsors'], ['national', 'national'], ['staff', 'staff'], ['people', 'relationships'], ['tourRank', 'ranking'], ['academy', 'academy'], ['auctions', 'auctions']]) {
    if (!isOpen(c, sys)) assert.equal(v[key], null, `${key} stays hidden until ${sys} is revealed`);
  }
  if (!isOpen(c, 'nightlife')) assert.ok(!o.evening.some((e) => ['party', 'drinks-friends', 'drinks-team', 'date'].includes(e.id)), 'nightlife hidden');
  if (!isOpen(c, 'body')) assert.equal(o.food.length, 0, 'food choices hidden until the body is revealed');
  if (!isOpen(c, 'staff')) assert.ok(o.staff === null && !o.day.some((d) => d.group === 'staff'), 'staff hidden');
  if (!isOpen(c, 'sponsors')) assert.ok(!o.decisions.some((d) => d.kind === 'sponsor') && !o.day.some((d) => d.id === 'sponsor-event'), 'sponsors hidden');
  for (const f of o.fixtures.filter((x) => x.status === 'entries')) {
    if (!isOpen(c, 'doubles')) assert.ok(f.options.every((x) => x.disc === 'singles'), 'doubles hidden');
    if (!isOpen(c, 'pro')) assert.ok(f.options.every((x) => x.divisions.every((d) => d.id !== 'pro')), 'the Pro division hidden');
  }
  for (const id of order) if (isOpen(c, id)) assert.ok(systemLines(id).length > 0, `${id} opened with the coach\u2019s talk`);
  // rankings and seeds
  const list = rankingList(c, 'singles');
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].pts >= list[i].pts, 'the ranking is sorted by Tour Points');
  if (v.tourRank) assert.deepEqual(v.tourRank.singles, rankOf(c, 'me', 'singles'), 'the view shows the real ranking');
  for (const d of Object.values(c.tour.draws)) {
    const seeded = d.entrants.filter((e) => e.seed).sort((a, b) => a.seed - b.seed);
    const unseeded = d.entrants.filter((e) => !e.seed);
    seeded.forEach((e, i) => { assert.equal(e.seed, i + 1, 'seeds numbered from 1'); if (i) assert.ok(seeded[i - 1].pts >= e.pts, 'Seed 1 has the most points'); });
    if (seeded.length && unseeded.length) assert.ok(seeded[seeded.length - 1].pts >= Math.max(...unseeded.map((e) => e.pts)), 'seeds have the most points');
    if (!d.finals) assert.equal(seeded.length, Math.min(d.entrants.length, d.size / 4), 'a quarter of the draw is seeded');
  }
  // injuries are public only by a forfeit, a withdrawal or the media; a niggle never
  for (const p of Object.values(c.world.players)) for (const i of p.injuries) if (i.public) assert.ok(PUBLIC_WAYS.has(i.how) && i.grade !== 'niggle', `public injury by ${i.how}`);
  for (const i of Life.publicInjuriesOf(c)) assert.ok(PUBLIC_WAYS.has(i.source) && i.grade !== 'niggle', `the athlete's injury public by ${i.source}`);
}

function run(seed, weeks, { checks = true, switchAt = null } = {}) {
  let c = C.newCareer({ name: 'Rhea Calloway', gender: 'f', age: 20, nation: 'PHI', seed });
  const st = newState();
  const reports = [];
  for (let w = 0; w < weeks; w++) {
    if (switchAt === w) c = JSON.parse(JSON.stringify(c)); // save and load mid-career
    st.check = checks ? specChecks(c, st) : () => {};
    const r = playWeek(c, st);
    reports.push(`${r.week}:${r.unlocked.join(',')}:${r.money.end}:${c.me.level}`);
    if (checks) weeklyChecks(c);
    if (checks && w % 12 === 0) assert.deepEqual(JSON.parse(JSON.stringify(c)), c, 'the save round-trips through JSON');
  }
  return { c, st, reports };
}

const t0 = Date.now();
const A = run(31337, WEEKS);
const ms = Date.now() - t0;
const c = A.c;
assert.equal(c.week, WEEKS, 'every week of every season ended');
assert.ok(A.st.matches >= 60, `a full career of matches (${A.st.matches})`);
for (const id of ['ranking', 'body', 'doubles', 'staff', 'agents']) assert.ok(isOpen(c, id), `${id} revealed in ${SEASONS} seasons`);
assert.ok(c.money >= 0, 'money never negative');
assert.ok(c.me.level > 2.5, `Career Level rose from 2.50 (${c.me.level})`);
assert.ok(A.st.finalsSeen >= 1, 'finals were reached and played best of 5');
const json = JSON.stringify(c);

// same seed, same choices: the same career, also through a save and load
const B = run(31337, WEEKS / 2, { checks: false });
const A2 = run(31337, WEEKS / 2, { checks: false, switchAt: WEEKS / 4 });
assert.equal(JSON.stringify(B.c), JSON.stringify(A2.c), 'a career saved and loaded mid-way plays on identically');
assert.deepEqual(B.reports, A2.reports, 'week reports match after a save and load');
const B2 = run(31337, WEEKS / 2, { checks: false });
assert.equal(JSON.stringify(B2.c), JSON.stringify(B.c), 'same seed and same choices give the same career');
const D = run(4242, WEEKS / 6, { checks: false });
assert.notEqual(JSON.stringify(D.c.world.players), JSON.stringify(B.c.world.players), 'another seed, another world');

const unlocked = c.unlocks.order.map((id) => `${id}@${c.unlocks.got[id]}`).join(' ');
console.log(`  ${SEASONS} seasons in ${ms} ms: ${A.st.matches} matches (${Object.entries(A.st.specs).map(([k, v]) => `${k} ${v}`).join(', ')}), ${c.stats.wins} won, ${c.stats.titles} titles, Level ${c.me.level}, money ${c.money}, save ${(json.length / 1024).toFixed(0)} KB`);
console.log(`  revealed (week): ${unlocked}`);
console.log(`  save by slice (KB): ${Object.keys(c).map((k) => [k, JSON.stringify(c[k]).length]).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `${k} ${(n / 1024).toFixed(0)}`).join(', ')}`);
console.log(`  forfeits ${A.st.forfeits}, injury withdrawals ${A.st.withdrawals}, national declines ${A.st.declines}, finals played ${A.st.finalsSeen}, plan refusals ${A.st.planFailures.length}`);
console.log('Career core tests passed.');
