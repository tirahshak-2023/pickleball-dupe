// The circuit (career progression Slice 2, design 2026-12-12 §9.7–9.10): the coach enters you, local tournaments of
// eight (one game to 11), the regional letter, regionals of sixteen (best of 3), the ranking, quitting the job, the
// local gear deal, the opens' invitation. Pure logic, plus headless careers on the autopilot.
import assert from 'node:assert/strict';
import * as C from '../src/career/index.js';
import * as Ci from '../src/career/circuit.js';
import * as St from '../src/career/student.js';
import * as AP from '../src/career/autopilot.js';
import { GATE } from '../src/career/stages.js';
import { isOpen } from '../src/career/unlocks.js';

const make = (seed = 21) => { const c = C.newCareer({ name: 'Ada Kim', gender: 'f', age: 19, nation: 'USA', seed, story: true }); C.storyAuto(c); return c; };
function playWeek(c, win = () => true) {
  C.startWeek(c);
  C.storyAuto(c);
  let n = 0;
  for (let d = 0; d < 7; d++) {
    for (let m = C.nextMatch(c); m; m = C.nextMatch(c)) {
      n++;
      const w = win(m);
      const bo = m.format.bestOf, need = Math.ceil(bo / 2);
      const games = Array.from({ length: need }, () => (w ? { near: 11, far: 6 } : { near: 6, far: 11 }));
      const r = C.applyMatch(c, m, { winner: w ? 'near' : 'far', games });
      assert.ok(r.ok, `match settles (${r.message || ''})`);
      C.storyAuto(c);
    }
    C.endDay(c);
    C.storyAuto(c);
  }
  const r = C.advanceWeek(c);
  assert.ok(r.ok, `advance (${r.message || ''})`);
  C.storyAuto(c);
  return { report: r, matches: n };
}
const makeReady = (c) => { c.student.readiness = GATE.READY + 0.2; c.student.term.start = Math.min(c.student.term.start, c.week - GATE.READY_WEEKS); };

// ---------------------------------------------------------------- the coach puts your name down
{
  const c = make();
  playWeek(c);
  assert.equal(c.stage, 'student');
  assert.equal(C.careerHome(c).circuit, null, 'a student sees no tournaments');
  assert.ok(!C.weekOptions(c).fixtures.some((f) => f.kind === 'open'), 'a student sees no opens');
  makeReady(c);
  playWeek(c); // the week hook queues the moment; storyAuto plays it
  assert.equal(c.stage, 'circuit', 'readiness takes you onto the circuit');
  assert.ok(c.moments.seen['name-down'] !== undefined, 'through the coach’s moment');
  assert.ok(c.circuit && c.circuit.pool.length === Ci.CIRCUIT.POOL, 'a region of real players');
  assert.ok(c.student.mates.every((id) => c.circuit.pool.includes(id)), 'your academy mates play the circuit too');
  const next = Ci.upcoming(c).find((e) => e.kind === 'local');
  assert.ok(next && c.circuit.entered[next.id], 'the coach entered you in the next local tournament');
  const h = C.careerHome(c);
  assert.ok(h.circuit && h.circuit.events.some((e) => e.entered && e.byCoach), 'the home shows the coach’s entry');
  assert.equal(h.circuit.ranking, null, 'no regional ranking before the regional letter');
  assert.ok(!h.circuit.events.some((e) => e.kind === 'regional'), 'regionals are not shown before the letter');
  assert.equal(C.circuitEnter(c, next.id).ok, false, 'already entered');

  // ---------------------------------------------------------------- a local tournament
  while (c.week < next.week) playWeek(c);
  assert.equal(C.weekOptions(c).title, next.name, 'the week is named after the tournament');
  C.startWeek(c);
  C.storyAuto(c);
  assert.equal(St.academyMatch(c), null, 'no academy match in a tournament week');
  const m = C.nextMatch(c);
  assert.ok(m, 'a tournament match waits');
  assert.equal(m.type, 'local');
  assert.deepEqual(m.format, { target: 11, bestOf: 1, winBy: 2 }, 'one game to 11');
  assert.equal(c.circuit.events[next.id].draw.entrants.length, 8, 'eight players');
  assert.ok([5, 6].includes(m.day), 'played at the weekend');
  assert.equal(m.context.title, next.name);
  const before = c.money;
  // win the tournament: three matches
  let played = 0;
  for (let d = 0; d < 7; d++) {
    for (let x = C.nextMatch(c); x; x = C.nextMatch(c)) { played++; const r = C.applyMatch(c, x, { winner: 'near', games: [{ near: 11, far: 5 }] }); assert.ok(r.ok); C.storyAuto(c); if (played === 3) assert.ok(r.champion, 'three wins make the champion'); }
    C.endDay(c); C.storyAuto(c);
  }
  assert.equal(played, 3, 'quarter-final, semi-final, final');
  assert.equal(c.money - before >= Ci.CIRCUIT.local.prize.W - 100, true, 'the winner’s prize is paid');
  C.advanceWeek(c); C.storyAuto(c);
  assert.equal(c.circuit.titles.local, 1, 'a local title');
  assert.ok(Ci.pointsOf(c, 'me') >= Ci.CIRCUIT.local.points.W, 'ranking points');
  assert.ok(c.moments.seen['first-title'] !== undefined && c.moments.seen['local-paper'] !== undefined, 'the trophy and the paper');
  playWeek(c);
  assert.equal(c.circuit.selfEntry, true, 'after the first title you enter yourself');
  assert.ok(isOpen(c, 'regional'), 'a first final brings the regional letter');
  assert.ok(c.moments.seen['open-regional'] !== undefined, 'through the letter');

  // ---------------------------------------------------------------- the regional
  const reg = Ci.upcoming(c).find((e) => e.kind === 'regional');
  assert.ok(reg, 'a regional on the calendar');
  const h2 = C.careerHome(c);
  assert.ok(h2.circuit.events.some((e) => e.id === reg.id) || reg.week - c.week > 3, 'regionals are shown now');
  const m0 = c.money;
  assert.ok(C.circuitEnter(c, reg.id).ok, 'you enter the regional yourself');
  assert.equal(m0 - c.money, Ci.CIRCUIT.regional.fee + Ci.CIRCUIT.regional.travel, 'fee and travel');
  assert.ok(C.circuitWithdraw(c, reg.id).ok, 'withdraw before the draw');
  assert.equal(c.money, m0 - Ci.CIRCUIT.regional.travel, 'the fee comes back, the travel does not');
  assert.ok(C.circuitEnter(c, reg.id).ok);
  while (c.week < reg.week) playWeek(c);
  C.startWeek(c); C.storyAuto(c);
  const rm = C.nextMatch(c);
  assert.equal(rm.type, 'regional');
  assert.equal(rm.format.bestOf, 3, 'best of 3 at regional level');
  assert.equal(c.circuit.events[reg.id].draw.entrants.length, 16, 'sixteen players');
}

// ---------------------------------------------------------------- quitting the job, the gear deal, the opens
{
  const c = make(33);
  makeReady(c); playWeek(c);
  assert.equal(c.stage, 'circuit');
  assert.ok(c.student.job, 'still working');
  c.stats.prizeLog = [[c.week, St.fullWeeklyCosts(c) * 10 + 1]];
  playWeek(c);
  assert.equal(c.student.job, null, '"Can you afford it?": the job ends (first answer)');
  assert.ok(c.moments.seen.notice !== undefined, 'the notice talk');
  const eves = C.weekOptions(c).evening.map((o) => o.id);
  assert.ok(eves.length > 1, `evenings open without the job (${eves.join(',')})`);
  // the gear deal after a regional title
  c.circuit.titles.regional = 1;
  const kit0 = { ...c.student.kit };
  playWeek(c);
  assert.ok(c.student.gear, 'the shop owner’s deal');
  assert.ok(c.student.kit.paddle > kit0.paddle && c.student.kit.shoes > kit0.shoes, 'free kit, one step up');
  let shopDays = 0;
  for (let i = 0; i < 4; i++) { const d = C.weekOptions(c).week7.days.filter((x) => x.day === 'shop-day').length; shopDays += d; playWeek(c); }
  assert.equal(shopDays, 1, 'a signing at the shop once every four weeks, as a fixed day');
  // the opens after a regional title
  playWeek(c);
  assert.ok(isOpen(c, 'opens'), 'a regional title brings the opens’ invitation');
  assert.ok(c.moments.seen['open-opens'] !== undefined);
  let saw = false;
  for (let i = 0; i < 12 && !saw; i++) { saw = C.weekOptions(c).fixtures.some((f) => f.kind === 'open' && f.status === 'entries'); if (!saw) playWeek(c); }
  assert.ok(saw, 'the opens appear in your entries');
}

// ---------------------------------------------------------------- headless careers on the autopilot
for (const seed of [3, 4, 5]) {
  const c = C.newCareer({ name: 'Sim', gender: seed % 2 ? 'm' : 'f', age: 18, nation: 'USA', seed, story: true });
  const r = AP.until(c, 'circuit', { maxWeeks: 30 });
  assert.ok(r.reached, `seed ${seed}: a diligent student reaches the circuit within 30 weeks (${r.weeks})`);
  AP.weeks(c, 30);
  const t = c.circuit.played.local + c.circuit.played.regional;
  assert.ok(t >= 6, `seed ${seed}: tournaments played (${t})`);
  assert.ok(isOpen(c, 'regional'), `seed ${seed}: the regional letter came`);
  assert.ok(Ci.myRank(c) > 0, `seed ${seed}: a regional ranking`);
}

console.log('Career circuit tests passed.');
