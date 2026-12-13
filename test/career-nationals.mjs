// The national stage (career progression Slice 3, design 2026-12-12 §9.11–9.12): the federation's letter (gate 14,
// stage 3), the yearly invitation, the National Championship (32 players of your nation, best of 3, $100, W $5,000),
// missing out, the call-up (gate 15), the national contract (weekly pay, review, losing it), walking away and coming
// back. Pure logic, plus headless careers on the autopilot.
import assert from 'node:assert/strict';
import * as C from '../src/career/index.js';
import * as Ci from '../src/career/circuit.js';
import * as Nat from '../src/career/nationals.js';
import * as AP from '../src/career/autopilot.js';
import { GATE } from '../src/career/stages.js';
import { isOpen } from '../src/career/unlocks.js';
import { humanStanding, nationPool } from '../src/career/national.js';
import { weekOfSeason } from '../src/career/calendar.js';

const make = (seed = 41) => { const c = C.newCareer({ name: 'Ada Kim', gender: 'f', age: 20, nation: 'USA', seed, story: true }); C.storyAuto(c); return c; };
function playWeek(c, win = () => true) {
  C.startWeek(c); C.storyAuto(c);
  let n = 0;
  for (let d = 0; d < 7; d++) {
    for (let m = C.nextMatch(c); m; m = C.nextMatch(c)) {
      n++;
      const w = win(m), need = Math.ceil(m.format.bestOf / 2);
      const r = C.applyMatch(c, m, { winner: w ? 'near' : 'far', games: Array.from({ length: need }, () => (w ? { near: 11, far: 6 } : { near: 6, far: 11 })) });
      assert.ok(r.ok, `match settles (${r.message || ''})`);
      C.storyAuto(c);
    }
    C.endDay(c); C.storyAuto(c);
  }
  const r = C.advanceWeek(c);
  assert.ok(r.ok, `advance (${r.message || ''})`);
  C.storyAuto(c);
  return { report: r, matches: n };
}
// onto the circuit quickly: ready, then the coach's name-down
function toCircuit(c) {
  c.student.readiness = GATE.READY + 0.2; c.student.term.start = Math.min(c.student.term.start, c.week - GATE.READY_WEEKS);
  playWeek(c);
  assert.equal(c.stage, 'circuit');
}
// a strong regional season: ranked first, a regional title, Level above the floor
const strong = (c, level = 3.6) => { c.me.level = level; c.circuit.points.me = [[c.week, 3000]]; c.circuit.played.regional = Math.max(1, c.circuit.played.regional); c.circuit.titles.regional = Math.max(1, c.circuit.titles.regional); c.circuit.finals.regional = Math.max(1, c.circuit.finals.regional); };

// ---------------------------------------------------------------- gate 14: the federation's letter
{
  const c = make();
  toCircuit(c);
  c.me.level = 3.2; c.circuit.points.me = [[c.week, 3000]]; c.circuit.played.regional = 1; c.circuit.titles.regional = 1; c.circuit.finals.regional = 1;
  playWeek(c);
  assert.ok(!isOpen(c, 'nc'), 'a Level 3.20 regional champion ranked first gets no letter yet (the Level floor)');
  assert.equal(C.careerHome(c).national, null, 'nothing national is shown');
  strong(c);
  playWeek(c);
  assert.ok(isOpen(c, 'nc'), 'a regional finalist in the top 5 at Level 3.40+ opens the National Championship');
  assert.equal(c.stage, 'national', 'the letter is the step into stage 3');
  assert.ok(c.moments.seen['open-nc'] !== undefined);
  const h = C.careerHome(c);
  assert.ok(h.national && h.national.nc.name.includes('National Championship'), 'the home shows the championship');
  assert.equal(h.national.team, false, 'the national team stays hidden');
  assert.equal(h.planner.slots, 7, 'seven day slots at national level');

  // ---------------------------------------------------------------- the invitation
  const nx = Nat.nextNcWeek(c);
  while (nx.week - c.week > Nat.NC.AHEAD) { strong(c); playWeek(c); }
  // a local tournament entered in the championship week is withdrawn when you accept
  strong(c);
  const clash = Object.values(c.circuit.events).find((e) => e.week === nx.week && e.kind !== 'nc');
  const money0 = c.money;
  playWeek(c);
  const ev = Nat.ncEvent(c, nx.season);
  assert.ok(ev && ev.invited, 'the invitation and the event on your calendar');
  assert.ok(c.moments.seen['nc-invite'] !== undefined, 'through the invitation letter');
  assert.ok(c.circuit.entered[ev.id], 'accepted (the first answer)');
  assert.equal(c.nc.seasons[nx.season].answered, 'yes');
  if (clash) assert.ok(!c.circuit.entered[clash.id], 'the clashing tournament was withdrawn');
  assert.ok(C.careerHome(c).circuit.events.some((e) => e.id === ev.id && e.entered), 'the championship is in your tournaments');
  void money0;

  // ---------------------------------------------------------------- the championship
  while (c.week < nx.week) playWeek(c);
  assert.equal(C.weekOptions(c).title, ev.name, 'the week is named after it');
  const before = c.money;
  C.startWeek(c); C.storyAuto(c); C.nextMatch(c);
  assert.equal(ev.draw.entrants.length, 32, 'thirty-two players');
  const nation = new Set(nationPool(c, 'USA', 'f', { withHuman: false }).map((x) => x.id));
  assert.ok(ev.draw.entrants.filter((e) => nation.has(e.id)).length >= 12, 'the best of your nation are in it');
  let played = 0, champion = false;
  for (let d = 0; d < 7; d++) {
    for (let m = C.nextMatch(c); m; m = C.nextMatch(c)) {
      assert.equal(m.type, 'nc'); assert.equal(m.format.bestOf, 3, 'best of 3');
      played++;
      const r = C.applyMatch(c, m, { winner: 'near', games: [{ near: 11, far: 7 }, { near: 11, far: 8 }] });
      assert.ok(r.ok); if (r.champion) champion = true;
      C.storyAuto(c);
    }
    C.endDay(c); C.storyAuto(c);
  }
  assert.equal(played, 5, 'five rounds to the title');
  assert.ok(champion, 'national champion');
  assert.ok(c.money - before + (c.agent?.fee || 0) >= Ci.CIRCUIT.nc.prize.W - 200, 'the $5,000 is paid'); // an agency may write the same week (the fee)
  assert.ok(c.moments.seen['nc-champion'] !== undefined && c.moments.seen['nc-paper'] !== undefined, 'the anthem and the front page');
  C.advanceWeek(c); C.storyAuto(c);
  assert.equal(c.nc.titles, 1); assert.equal(c.nc.best, 5);

  // ---------------------------------------------------------------- missing out the next year
  const n2 = Nat.nextNcWeek(c);
  c.circuit.points = {}; c.me.level = 2.0;
  assert.ok(Nat.invitedNow(c).why.some((w) => /quarter-finals/.test(w)), 'last year’s champion is invited back whatever the ranking says');
  c.nc.last.week -= 60; // ... but not two years on
  while (n2.week - c.week > Nat.NC.AHEAD) playWeek(c, () => false);
  c.circuit.points = {}; c.me.level = 2.0;
  playWeek(c, () => false);
  assert.ok(humanStanding(c) >= Nat.NC.STANDING, 'out of the committee’s view');
  assert.equal(c.nc.seasons[n2.season].invited, false, 'no invitation without results');
  assert.ok(c.moments.seen['nc-missed'] !== undefined, 'the coach tells you');
  assert.equal(Nat.ncEvent(c, n2.season), null, 'and no championship on your calendar');
}

// ---------------------------------------------------------------- gate 15: the call-up, the contract
{
  const c = make(43);
  toCircuit(c);
  strong(c);
  playWeek(c);
  assert.equal(c.stage, 'national');
  // the committee's best: a semi-final at the Championship and a Level at the top of the nation
  (c.nc ||= { best: -1, titles: 0, played: 0, seasons: {} }).best = 3; c.me.level = 7.5; c.me.form = 1;
  assert.ok(humanStanding(c) >= 0 && humanStanding(c) < 2, `top of the nation (${humanStanding(c)})`);
  playWeek(c);
  assert.ok(isOpen(c, 'national'), 'the call-up');
  assert.ok(c.moments.seen['open-national'] !== undefined && c.moments.seen['nat-contract'] !== undefined, 'the phone call, then the contract meeting');
  assert.equal(c.natContract.tier, 'A', 'tier A for the best in the country');
  assert.equal(c.natContract.weekly, Nat.TIERS[0].weekly);
  const r = playWeek(c);
  assert.ok(r.report.money.lines.some((l) => /National contract/.test(l.label) && l.amount === Nat.TIERS[0].weekly), 'paid every week');
  assert.ok(C.careerHome(c).national.contract && C.careerHome(c).national.team, 'the home shows the contract and the team');
  // the review: a season gone wrong and the contract is lost
  while (weekOfSeason(c.week) !== Nat.CONTRACT.REVIEW_WEEK) playWeek(c);
  c.me.level = 2.0; c.me.form = 0;
  playWeek(c);
  assert.equal(c.natContract, null, 'lost at the review');
  assert.ok(c.moments.seen['nat-review'] !== undefined, 'the federation’s letter');
  // coming back: form returns
  c.me.level = 7.5; c.me.form = 1;
  playWeek(c);
  assert.ok(c.moments.seen['come-back'] !== undefined, 'the national coach calls');
  assert.ok(c.natContract, 'a new contract');
  // walking away
  assert.ok(C.storyAsk(c, 'walk-away').ok, 'you can write your statement');
  const m = C.storyPlay(c, 'walk-away', 'send');
  assert.ok(m.ok, 'sent');
  C.storyAuto(c);
  assert.ok(c.natWalked && !c.natContract, 'no more national duty, no contract');
  assert.ok(c.moments.seen['walk-away-press'] !== undefined, 'then the press');
  assert.equal(Nat.availableForCountry(c), false, 'the committee stops picking you');
  assert.equal(C.storyAsk(c, 'walk-away').ok, false, 'only once');
}

// ---------------------------------------------------------------- the review clause softens a fall
{
  const c = make(45);
  toCircuit(c); strong(c); playWeek(c);
  while (weekOfSeason(c.week) !== Nat.CONTRACT.REVIEW_WEEK) playWeek(c);
  c.me.level = 7.5; c.me.form = 1;
  Nat.signContract(c, { clause: true });
  assert.ok(c.natContract.weekly < Nat.TIERS[0].weekly, 'a little less each week for the clause');
  c.me.level = 2.0; c.me.form = 0;
  const rv = Nat.review(c);
  assert.ok(rv && rv.kept && rv.saved && c.natContract.tier === 'D', `the clause keeps a development contract (${JSON.stringify(rv)} ${JSON.stringify(c.natContract)})`);
}

// ---------------------------------------------------------------- headless careers
let reached = 0;
for (const seed of [11, 12, 13, 14]) {
  const c = C.newCareer({ name: 'Sim', gender: seed % 2 ? 'f' : 'm', age: 18, nation: 'USA', seed, story: true });
  const r = AP.until(c, 'national', { maxWeeks: 240 });
  if (r.reached) {
    reached++;
    assert.ok(c.me.level >= GATE.NC_LEVEL - 0.25, `seed ${seed}: at Level ${c.me.level.toFixed(2)}`); // the Level can move in the week the letter comes
    AP.weeks(c, 40);
    assert.ok((c.nc?.played || 0) + Object.values(c.nc?.seasons || {}).filter((x) => !x.invited).length >= 1, `seed ${seed}: a championship decided`);
  }
}
assert.ok(reached >= 3, `diligent careers reach the national stage within 240 weeks (${reached} of 4)`);

console.log('Career national tests passed.');
