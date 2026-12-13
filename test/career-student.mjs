// The Student stage (owner, 2026-12-12): an academy you pay for, a part-time job, classes paid every week, kit that
// does something, academy matches on Saturdays (one game to 11), and a coach whose readiness you never see. Pure logic.
import assert from 'node:assert/strict';
import * as C from '../src/career/index.js';
import * as St from '../src/career/student.js';
import { PROTECTIVE } from '../src/career/body.js';
import { GATE } from '../src/career/stages.js';

const make = (seed = 6, extra = {}) => C.newCareer({ name: 'Ada Kim', gender: 'f', age: 18, nation: 'USA', seed, story: true, ...extra });
const DAYS = (day = 'academy-session') => Array.from({ length: 7 }, () => ({ day, evening: 'video-games' }));
function playWeek(c, { days = DAYS(), win = () => true, quality = null } = {}) {
  const p = C.planWeek(c, { days });
  assert.ok(p.ok, `week ${c.week} plans (${p.message || ''})`);
  C.startWeek(c);
  let matches = 0;
  for (let d = 0; d < 7; d++) {
    for (let m = C.nextMatch(c); m; m = C.nextMatch(c)) {
      matches++;
      const w = win(c, m);
      const r = C.applyMatch(c, m, { winner: w ? 'near' : 'far', games: [{ near: w ? 11 : 8, far: w ? 8 : 11 }] });
      assert.ok(r.ok, `match settles (${r.message || ''})`);
    }
    C.endDay(c, quality ? { quality } : undefined);
  }
  const r = C.advanceWeek(c);
  assert.ok(r.ok, `advance (${r.message || ''})`);
  return { report: r, matches };
}
function enrol(c, { academy = 1, how = 'full', job = ['cafe', 2], cart = null } = {}) {
  C.storyPlay(c, 'approach', 'more');
  if (C.storyNext(c) === 'home-talk') C.storyPlay(c, 'home-talk', 'own');
  C.storyPlay(c, 'academy-visits', 'choose', { academy: c.student.academies[academy].id });
  C.storyPlay(c, 'registration', 'sign', {});
  assert.ok(C.storyPlay(c, 'money-talk', how).ok, 'paid the term');
  if (job) assert.ok(C.storyPlay(c, 'job-interview', 'take', { kind: job[0], days: job[1] }).ok, 'took the job');
  else C.storyPlay(c, 'job-interview', 'none');
  C.storyPlay(c, 'kit-list', 'shop');
  C.storyPlay(c, 'kit-shop', cart ? 'buy' : 'leave', { cart });
  C.storyPlay(c, 'first-night', 'sleep');
  assert.equal(C.storyNext(c), null, 'enrolled');
}

// ---------------------------------------------------------------- the academies
{
  const c = make();
  const A = c.student.academies;
  assert.deepEqual(A.map((a) => a.kind), ['community', 'club', 'elite']);
  assert.deepEqual(A.map((a) => a.fee), [1200, 2000, 3500], 'fees by kind');
  assert.equal(new Set(A.map((a) => a.name)).size, 3, 'three names');
  assert.ok(A.every((a) => c.world.people[a.coach]?.skill > 0), 'each with a head coach');
  const sk = A.map((a) => c.world.people[a.coach].skill);
  assert.ok(sk[0] < sk[1] && sk[1] < sk[2], 'the dearer the academy, the better the coach');
  assert.equal(c.student.mates.length, 3, 'three academy mates');
  assert.ok(c.student.mates.every((id) => c.world.players[id]?.academyMate), 'the mates are real players');
  assert.ok(c.cast.coach && c.cast.family && c.cast.mate1, 'the cast is set');
  const b = make(6);
  assert.deepEqual(b.student.academies.map((a) => a.name), A.map((a) => a.name), 'the same seed, the same academies');
}

// ---------------------------------------------------------------- the planner: five slots, the job's days, evenings rest
{
  const c = make(7);
  enrol(c, { job: ['shop', 3] });
  const choices = C.weekOptions(c);
  const ids = choices.day.map((d) => d.id);
  assert.deepEqual(choices.evening.map((e) => e.id), ['early-sleep'], 'a student’s evenings are rest');
  assert.deepEqual(choices.fixtures.filter((f) => f.kind === 'open'), [], 'no opens for a student');
  assert.ok(ids.includes('academy-session') && ids.includes('extra-lesson'), 'academy session and lesson offered');
  assert.ok(!ids.includes('yoga') && !ids.includes('strength'), 'no yoga or gym without the class');
  assert.ok(!ids.some((id) => id.startsWith('staff-')), 'no staff sessions');
  const p = C.planWeek(c, { days: DAYS() });
  assert.ok(p.ok);
  const plan = c.wk.plan.days;
  assert.deepEqual([0, 2, 4].map((i) => plan[i].day), ['job-shift', 'job-shift', 'job-shift'], 'Mon, Wed, Fri are shifts');
  assert.equal(plan[1].day, 'academy-session', 'Tuesday at the academy');
  assert.equal(plan[6].day, null, 'Sunday is empty: rest');
  assert.ok(plan.every((d) => d.evening === 'early-sleep'), 'evenings are rest');
  // the gym class opens the gym
  St.setExtra(c, 'gym', true);
  St.setExtra(c, 'yoga', true);
  const ids2 = C.weekOptions(c).day.map((d) => d.id);
  assert.ok(ids2.includes('strength') && ids2.includes('yoga'), 'classes open their activities');
}

// ---------------------------------------------------------------- money: pay, the weekly term part, classes, lessons, living
{
  const c = make(8);
  enrol(c, { how: 'plan', job: ['cafe', 2] });
  const weekly = Math.round(2000 * 1.1 / 12);
  assert.equal(c.student.term.plan.weekly, weekly);
  St.setExtra(c, 'yoga', true);
  const m0 = c.money;
  const days = DAYS();
  days[2].day = 'extra-lesson'; // Wednesday (the café takes Tuesday and Thursday)
  playWeek(c, { days });
  const expect = m0 + 2 * 55 - weekly - 25 - 60 - St.STUDENT.LIVING;
  assert.equal(c.money, expect, `the week's money adds up (${c.money} vs ${expect})`);
  assert.equal(c.student.term.plan.left, 11, 'one weekly part paid');
  const lines = c.ledger.filter((l) => l.week === 0).map((l) => l.label || l.what || '').join(' | ');
  assert.ok(/Pay/.test(lines) && /Term fee/.test(lines) && /Yoga/.test(lines), `the ledger names it (${lines})`);
}

// ---------------------------------------------------------------- academy matches: Saturdays, one game to 11, mates, visitors
{
  const c = make(9);
  enrol(c, { job: null });
  let r = playWeek(c);
  assert.equal(r.matches, 0, 'no match in the first week');
  C.storyAuto(c);
  C.planWeek(c, { days: DAYS() });
  C.startWeek(c);
  // walk to Saturday
  const spec = C.nextMatch(c);
  assert.ok(spec, 'a match in week 2');
  assert.equal(spec.type, 'academy');
  assert.equal(spec.day, 5, 'on Saturday');
  for (let d = 0; d < 5; d++) C.endDay(c);
  assert.equal(spec.format.bestOf, 1, 'one game');
  assert.equal(spec.format.target, 11, 'to 11');
  const opp = spec.context.opponents?.[0]?.id ?? spec.context.opponents?.[0];
  assert.ok(c.student.mates.includes(opp), `against a mate (${JSON.stringify(spec.context.opponents?.[0])?.slice(0, 80)})`);
  assert.ok(/Academy match/.test(spec.context.title), 'titled as an academy match');
  const lv = c.me.level;
  r = C.applyMatch(c, spec, { winner: 'near', games: [{ near: 11, far: 4 }] });
  assert.ok(r.ok);
  assert.equal(c.student.wins, 1);
  assert.ok(c.me.level !== lv, 'the match is rated');
  assert.equal(C.nextMatch(c), null, 'one academy match a week');
  for (let d = c.wk.cursor; d < 7; d++) C.endDay(c);
  C.advanceWeek(c);
  // visitors every fourth week of term
  let visitors = 0;
  for (let w = 0; w < 6; w++) { C.storyAuto(c); if (St.academyMatch(c)?.visiting) visitors++; playWeek(c, { win: () => w % 2 === 0 }); }
  assert.ok(visitors >= 1, 'a visiting academy comes');
}

// ---------------------------------------------------------------- readiness: hidden, grows with work and wins; words, never numbers
{
  const winner = make(10), loser = make(10);
  enrol(winner, { job: null }); enrol(loser, { job: null });
  const steps = new Set();
  for (let w = 0; w < 7; w++) {
    C.storyAuto(winner); C.storyAuto(loser);
    playWeek(winner, { win: () => true });
    playWeek(loser, { days: DAYS('rest'), win: () => false });
    const s = St.nextStep(winner);
    assert.ok(s && s.text && !/\d/.test(s.text), 'the next step is words only');
    steps.add(s.text);
  }
  assert.ok(winner.student.readiness > loser.student.readiness, 'work and wins move the coach');
  assert.ok(St.isReady(winner), 'seven good weeks: the coach believes');
  assert.ok(!St.isReady(loser), 'resting and losing: not yet');
  assert.ok(steps.size >= 2, 'the coach’s words change');
  const v = C.careerView(winner);
  assert.ok(!JSON.stringify(v).includes('readiness'), 'the view never shows readiness');
  assert.ok(!JSON.stringify(C.careerHome(winner)).includes('readiness'), 'nor the home');
  assert.ok(GATE.READY > 0, 'the gate is a backend number');
}

// ---------------------------------------------------------------- kit: shoes go on the body, a better paddle trains a little better
{
  const c = make(11);
  assert.ok(c.body.protect.includes('old-trainers'), 'you start in old trainers');
  assert.ok(PROTECTIVE['old-trainers'].risk.ankle > 1, 'which raise ankle risk');
  enrol(c, { cart: { shoes: 3, paddle: 1 } });
  assert.ok(c.body.protect.includes('pro-shoes') && !c.body.protect.includes('old-trainers'), 'new shoes replace them');
  const a = St.studentWorldDays(c)['academy-session'].stim.consistency;
  c.student.kit.paddle = 3;
  const b = St.studentWorldDays(c)['academy-session'].stim.consistency;
  assert.ok(b > a, 'a better paddle, a little more from each session');
  const poor = make(11);
  enrol(poor, { academy: 0 });
  const rich = make(11);
  enrol(rich, { academy: 2, how: 'plan' });
  assert.ok(St.studentWorldDays(rich)['academy-session'].stim.consistency > St.studentWorldDays(poor)['academy-session'].stim.consistency, 'a better academy, better sessions');
  assert.ok(St.studentWorldDays(rich)['academy-session'].hazard > St.studentWorldDays(poor)['academy-session'].hazard, 'and a harder one');
}

// ---------------------------------------------------------------- the job: missed shifts, the manager's view, losing it
{
  const c = make(12);
  enrol(c, { job: ['warehouse', 3] });
  assert.equal(c.student.job.pay, 70);
  assert.equal(St.takeJob(c, 'tutor', 2).ok, false, 'tutoring needs age 20');
  // skip shifts by hand (a story moment or an injury can do this): the manager notices
  for (let w = 0; w < 3; w++) {
    C.planWeek(c, { days: DAYS() });
    c.wk.plan.days.forEach((d) => { if (d.day === 'job-shift') d.day = 'rest'; });
    C.startWeek(c);
    for (let d = 0; d < 7; d++) { for (let m = C.nextMatch(c); m; m = C.nextMatch(c)) C.applyMatch(c, m, { winner: 'near', games: [{ near: 11, far: 5 }] }); C.endDay(c); }
    C.advanceWeek(c);
  }
  assert.ok(c.student.job.misses >= 6 && c.student.job.view < 0.3, 'missed shifts cost the manager’s trust');
  assert.ok(c.moments.q.some((x) => x.id === 'losing-job'), 'and the manager calls you in');
  C.storyPlay(c, 'losing-job', 'accept');
  assert.equal(c.student.job, null, 'the job is gone');
  assert.equal(c.student.pastJob.how, 'fired');
}

// ---------------------------------------------------------------- a whole term, simulated: money never goes far below zero, no stuck moments
for (const seed of [31, 32, 33, 34]) {
  const c = make(seed, { age: 16 + (seed % 14) });
  for (let w = 0; w < 14; w++) {
    C.storyAuto(c);
    assert.equal(C.storyNext(c), null, `seed ${seed} week ${w}: nothing stuck`);
    playWeek(c, { win: (cc) => (cc.week + seed) % 3 !== 0 });
  }
  assert.ok(c.money > -200, `seed ${seed}: money stays near zero or above (${c.money})`);
  assert.ok(c.student.matches >= 10, `seed ${seed}: academy matches played (${c.student.matches})`);
  assert.ok(c.moments.log.length >= 12, `seed ${seed}: moments played (${c.moments.log.length})`);
}

// the untouched student week: academy on free weekdays, job on its days, weekend off; names stay in the student's world
{
  const c = C.newCareer({ story: true, age: 19, seed: 77 }); C.storyAuto(c);
  const o = C.weekOptions(c);
  const jd = St.jobDays(c);
  o.week7.days.slice(0, 5).forEach((d, i) => assert.equal(d.day, jd.includes(i) ? 'job-shift' : 'academy-session', `default day ${i}`));
  assert.ok(o.week7.days.slice(5).every((d) => d.day === null), 'weekend off');
  assert.equal(o.title, 'Training week', 'a student week is not a tour week');
  const r0 = c.student.readiness || 0;
  const r = C.advanceWeek(c);
  assert.ok(r.ok, 'week advances');
  assert.ok(!/League|Pre-season|Open|Nations/.test(r.title + ' ' + r.next.title), `no tour words for a student: ${r.title} / ${r.next.title}`);
  assert.equal(r.next.title, 'Academy match', 'week two has the first academy match');
  assert.ok(c.student.readiness > r0, `the default week's academy sessions count (${r0} -> ${c.student.readiness})`);
}

console.log('Career student tests passed.');
