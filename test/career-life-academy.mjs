// Career life, academy: who may open one, students who develop through time
// and weekly choices, facilities that help, intense weeks that hurt young
// bodies, graduation into the player's team, and money that buys facilities
// and places but never a ready player. Measured numbers only.
import assert from 'node:assert/strict';
import * as Ac from '../src/career/academy.js';
import { seededRandom } from '../src/constants.js';

const rng = (s) => seededRandom(s);
const bad = (r, reason) => { assert.equal(r.ok, false); if (reason) assert.equal(r.reason, reason); assert.ok(r.message); };

// who may open one
{
  bad(Ac.academyEligible({ wins: {} }), 'not-yet');
  for (const k of Ac.ACADEMY.TITLE_EVENTS) assert.ok(Ac.academyEligible({ wins: { [k]: 1 } }).ok, `after winning ${k}`);
  assert.ok(Ac.academyEligible({ retired: true }).ok, 'or after retiring');
}

// a new academy: raw applicants, a few places, JSON-safe, deterministic
{
  const a = Ac.freshAcademy({ week: 10, nation: 'IND' }, rng(3));
  assert.equal(a.v, 1);
  assert.deepEqual(a, Ac.freshAcademy({ week: 10, nation: 'IND' }, rng(3)));
  assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
  assert.equal(a.slots, Ac.ACADEMY.START_SLOTS);
  assert.ok(a.applicants.length >= 2 && a.applicants.every((s) => s.level <= Ac.ACADEMY.APPLICANT_LEVEL[1] && s.age <= Ac.ACADEMY.APPLICANT_AGE[1] + 1), 'every applicant arrives raw and young');
  const opts = Ac.academyOptions(a);
  assert.ok(opts.focus.length === Object.keys(Ac.FOCUS).length && opts.upgrades.every((u) => u.cost > 0) && opts.slot.cost > 0);
  assert.ok(opts.applicants.every((s) => !('potential' in s)), 'a student\'s ceiling stays hidden');
}

// money buys facilities and places, never a ready player
{
  let a = Ac.freshAcademy({ week: 0, nation: 'USA' }, rng(5));
  let spent = 0;
  for (const id of Object.keys(Ac.ACADEMY.FACILITIES)) {
    for (let l = 0; l < 3; l++) { const r = Ac.upgradeFacility(a, id, { money: 1e9 }); a = r.academy; spent += r.cost; }
    bad(Ac.upgradeFacility(a, id, { money: 1e9 }), 'max');
  }
  while (a.slots < 10) { const r = Ac.addSlot(a, { money: 1e9 }); a = r.academy; spent += r.cost; }
  bad(Ac.upgradeFacility(Ac.freshAcademy({}, rng(1)), 'gym', { money: 10 }), 'money');
  bad(Ac.upgradeFacility(a, 'spa', {}), 'unknown');
  for (const s of a.applicants.slice()) a = Ac.admit(a, s.id).academy;
  console.log(`spent ${spent} on every facility and ten places: ${a.students.length} students admitted, levels ${a.students.map((s) => s.level).join(', ')}, ready now: ${Ac.readyStudents(a).length}`);
  assert.equal(Ac.readyStudents(a).length, 0, 'no amount of money makes a student ready');
  for (const name of Object.keys(Ac)) assert.ok(!/buy|purchase/i.test(name) || name === 'academyEligible', `no ${name}`);
  bad(Ac.graduate(a, a.students[0].id), 'not-ready');
}

// development over time: facilities, coaching and the weekly focus
function grow({ facilities = 0, coach = false, focus = 'balanced', weeks = 104, seed = 7, every = 6 }) {
  let a = Ac.freshAcademy({ week: 0, nation: 'GBR' }, rng(seed));
  for (const id of Object.keys(Ac.ACADEMY.FACILITIES)) for (let l = 0; l < facilities; l++) a = Ac.upgradeFacility(a, id).academy;
  for (const s of a.applicants.slice()) a = Ac.admit(a, s.id).academy;
  const start = a.students.map((s) => s.level);
  let injuries = 0;
  let cost = 0;
  const events = [];
  for (let w = 1; w <= weeks; w++) {
    const f = typeof focus === 'function' ? focus(w) : focus;
    const r = Ac.academyWeek(a, { week: w, focus: every && w % every === 0 ? 'rest' : f, coach }, rng(seed * 1000 + w));
    a = r.academy;
    injuries += r.report.injuries.length;
    cost += r.cost;
    events.push(...r.events);
  }
  const gain = a.students.reduce((t, s, i) => t + (s.level - start[i]), 0) / a.students.length;
  return { a, gain, injuries, cost, events, morale: a.students.reduce((t, s) => t + s.morale, 0) / a.students.length };
}
{
  const bare = grow({});
  const built = grow({ facilities: 3, coach: true });
  console.log(`two years: mean Level gain ${bare.gain.toFixed(2)} with no facilities, ${built.gain.toFixed(2)} with every facility and the player coaching; upkeep ${bare.cost} vs ${built.cost}`);
  assert.ok(bare.gain > 0.3, 'students develop with time');
  assert.ok(built.gain > bare.gain, 'facilities and coaching help');
  assert.ok(built.cost > bare.cost, 'facilities cost upkeep');
  assert.ok(bare.events.some((e) => e.kind === 'intake'), 'new applicants arrive each intake');
  // intense focus every week: more overuse injuries and lower morale in young athletes
  let calm = 0;
  let hard = 0;
  let calmMorale = 0;
  let hardMorale = 0;
  for (let s = 1; s <= 30; s++) {
    const c = grow({ focus: 'technique', weeks: 52, seed: s, every: 0 });
    const h = grow({ focus: 'match-play', weeks: 52, seed: s, every: 0 });
    calm += c.injuries; hard += h.injuries; calmMorale += c.morale; hardMorale += h.morale;
  }
  console.log(`a year of one focus, 30 academies: overuse injuries ${calm} with technique weeks, ${hard} with match play every week; mean morale ${(calmMorale / 30).toFixed(1)} vs ${(hardMorale / 30).toFixed(1)}`);
  assert.ok(hard > calm && hardMorale < calmMorale, 'intense weeks without a break hurt young athletes');
}

// ready students join the team
{
  const g = grow({ facilities: 3, coach: true, weeks: 260, seed: 11 });
  const ready = Ac.readyStudents(g.a);
  console.log(`after five years: ${ready.length} of ${g.a.students.length} students ready (levels ${g.a.students.map((s) => s.level.toFixed(2)).join(', ')})`);
  assert.ok(ready.length > 0, 'students become ready in time');
  const r = Ac.graduate(g.a, ready[0].id);
  assert.ok(r.ok && r.player.fromAcademy && r.player.level >= Ac.ACADEMY.READY_LEVEL && r.player.age >= Ac.ACADEMY.READY_AGE);
  assert.ok(r.academy.reputation > g.a.reputation && r.academy.graduates.length === 1);
  assert.equal(Ac.readyStudents(g.a, 7.5).length, 0, 'ready means ready for this team: a top team needs more');
}

console.log('career-life academy tests passed.');
