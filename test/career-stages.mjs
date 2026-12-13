// Career progression (owner, 2026-12-12): Career is lived in stages (Student → Circuit → National → Pro → Retired).
// A staged career starts as an academy student and sees only what a student sees; nothing opens above its stage;
// stages only go forward; older saves keep working as before (they report the Pro stage). Pure logic only.
import assert from 'node:assert/strict';
import * as C from '../src/career/index.js';
import { isOpen, SYSTEMS } from '../src/career/unlocks.js';
import { staged, stageOf, stageAtLeast, setStage, STAGES, SYSTEM_STAGE, STAGED_WHEN, GATE, migrateStage, canOwn } from '../src/career/stages.js';

const make = (seed = 5, extra = {}) => C.newCareer({ name: 'Jo Park', gender: 'f', age: 18, nation: 'USA', seed, story: true, ...extra });
const legacy = (seed = 5) => C.newCareer({ name: 'Jo Park', gender: 'f', age: 24, nation: 'USA', seed });
function liveWeek(c, win) {
  C.storyAuto(c);
  const days = Array.from({ length: 7 }, (_, i) => ({ day: i < 5 ? 'academy-session' : null, evening: null }));
  const p = C.planWeek(c, { days });
  assert.ok(p.ok, `week ${c.week} plans (${p.message || ''})`);
  C.startWeek(c);
  for (let d = 0; d < 7; d++) {
    for (let m = C.nextMatch(c); m; m = C.nextMatch(c)) {
      const w = win(c);
      const r = C.applyMatch(c, m, { winner: w ? 'near' : 'far', games: [{ near: w ? 11 : 6, far: w ? 6 : 11 }] });
      assert.ok(r.ok, `match settles (${r.message || ''})`);
    }
    C.endDay(c);
  }
  const r = C.advanceWeek(c);
  assert.ok(r.ok, `week advances (${r.message || ''})`);
  return r;
}

// ---------------------------------------------------------------- a fresh staged career
{
  const c = make();
  assert.ok(staged(c), 'a story career is staged');
  assert.equal(stageOf(c), 'student', 'it starts as a student');
  assert.equal(C.careerView(c).stage, 'student', 'the view says so');
  assert.deepEqual(c.unlocks.order.filter((id) => SYSTEM_STAGE[id] !== 'student'), [], 'only student features are open');
  assert.equal(c.inbox.filter((m) => m.kind === 'reveal').length, 0, 'no reveal message');
  assert.ok(!c.inbox.some((m) => /tour/i.test(m.title)), 'no "welcome to the tour" for a student');
  // the money: family savings by age, not the old start money
  assert.equal(c.money, 3000, 'an 18-year-old starts with family savings');
  assert.equal(make(5, { age: 26 }).money, 2000, 'a 26-year-old with less');
  assert.equal(make(5, { age: 40 }).me.age, 30, 'Career starts at 30 at the latest');
  assert.equal(make(5, { age: 12 }).me.age, 16, 'and 16 at the earliest');
}

// ---------------------------------------------------------------- nothing opens above the stage
{
  const c = make(9);
  for (let w = 0; w < 14; w++) {
    liveWeek(c, (cc) => cc.week % 3 !== 1);
    for (const id of c.unlocks.order) assert.ok(stageAtLeast(c, SYSTEM_STAGE[id] || 'student'), `${id} is not open above the stage (week ${c.week})`);
    for (const id of c.unlocks.waiting || []) assert.ok(stageAtLeast(c, SYSTEM_STAGE[id] || 'student'), `${id} is not even waiting above the stage`);
  }
  for (const id of ['clubs', 'sponsors', 'staff', 'analyst', 'relationships', 'gifts', 'nightlife', 'body', 'agents', 'auction', 'opens', 'nc']) assert.ok(!isOpen(c, id), `${id} stays closed for a student`);
  const v = C.careerView(c);
  assert.ok(!v.sponsors?.length && !v.club, 'the view lists no sponsor and no club');
}

// ---------------------------------------------------------------- every system has a stage, every staged system a trigger
for (const s of SYSTEMS) {
  assert.ok(SYSTEM_STAGE[s.id], `${s.id} has a stage`);
  assert.ok(STAGES.includes(SYSTEM_STAGE[s.id]), `${s.id}'s stage is known`);
  if (SYSTEM_STAGE[s.id] !== 'student') assert.equal(typeof (STAGED_WHEN[s.id] || s.when), 'function', `${s.id} has a trigger`);
}

// ---------------------------------------------------------------- stages only go forward
{
  const c = make(3);
  assert.ok(setStage(c, 'circuit'), 'student → circuit');
  assert.ok(!setStage(c, 'student'), 'never back');
  assert.ok(!setStage(c, 'circuit'), 'not twice');
  assert.equal(stageOf(c), 'circuit');
  assert.deepEqual(c.stageLog.map((x) => x.stage), ['student', 'circuit'], 'the stage log');
  assert.ok(stageAtLeast(c, 'student') && stageAtLeast(c, 'circuit') && !stageAtLeast(c, 'national'), 'stageAtLeast');
}

// ---------------------------------------------------------------- older saves: unchanged (Pro, free reveal)
{
  const c = legacy();
  assert.ok(!staged(c), 'a career without the story is not staged');
  assert.equal(stageOf(c), 'pro', 'it reports the Pro stage');
  assert.equal(C.storyNext(c), null, 'no story moments');
  assert.equal(C.careerHome(c), null, 'no staged home');
  assert.equal(c.money, C.CAREER.START_MONEY, 'the old start money');
  assert.ok(c.inbox.some((m) => m.kind === 'welcome'), 'the old welcome');
  assert.equal(migrateStage({ ...c, retired: true }), 'retired');
  assert.equal(migrateStage({ ...c, me: { ...c.me, club: 'c1' } }), 'pro');
  assert.equal(migrateStage(c), 'student', 'nothing done yet: student');
}

// ---------------------------------------------------------------- owning an academy before retirement (design §6.4)
{
  const c = make(4);
  assert.ok(!canOwn(c), 'a student cannot own');
  c.me.best = GATE.OWN_LEVEL; c.me.draw = GATE.OWN_DRAW; c.money = GATE.OWN_MONEY;
  assert.ok(canOwn(c), 'Level, fame and a lot of money');
  c.money = GATE.OWN_MONEY - 1;
  assert.ok(!canOwn(c), 'money is a bar');
}

// ---------------------------------------------------------------- determinism
{
  const a = make(21), b = make(21);
  for (let w = 0; w < 6; w++) { liveWeek(a, (c) => c.week % 2 === 0); liveWeek(b, (c) => c.week % 2 === 0); }
  assert.equal(JSON.stringify(a.moments), JSON.stringify(b.moments), 'the same seed, the same story');
  assert.equal(a.money, b.money, 'the same money');
}

console.log('Career stage tests passed.');
