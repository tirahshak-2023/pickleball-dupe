// The week, day by day (2026-12-11): seven days, each with a daytime and an
// evening choice, rest on any day, the coach's pick, match days kept free,
// played sessions changing only their own gains, and the old two-pick plan
// still working. Pure logic only.
import assert from 'node:assert/strict';
import * as C from '../src/career/index.js';
import { WEEK, compileWeek, mergeNights, coachPick, sessionQuality, normalizeDays, mainEvening } from '../src/career/week-plan.js';
import { dayEffect } from '../src/career/training.js';
import { openNow } from '../src/career/unlocks.js';

const make = (seed) => C.newCareer({ name: 'Ada Quill', gender: 'f', age: 23, nation: 'NGA', seed });
const days = (list) => list.map(([day, evening]) => ({ day, evening }));
const close = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

// ---- compile: shares, rest days, money and people unscaled
{
  const w = compileWeek(days([['train-hard', null], ['technical', null], [null, null], ['strength', null], ['clinic', null], [null, 'party'], ['rest', null]]),
    { worldDay: { clinic: { id: 'clinic', rpe: 3, minutes: 120, load: 360, tags: ['work'], money: 0, people: [] } } });
  assert.equal(w.sessions, 7, 'every day is a session (empty days are rest)');
  assert.equal(w.restDays, 3, 'two empty days and one rest day');
  const th = w.day[0], base = dayEffect('train-hard');
  assert.ok(close(th.load, base.load * WEEK.DAY_SHARE), 'a daily session is a share of a weekly pick');
  assert.ok(close(th.stim.power, base.stim.power * WEEK.DAY_SHARE), 'its stimulus too');
  assert.ok(close(th.hazard, base.hazard * WEEK.DAY_SHARE), 'and its injury exposure');
  assert.equal(w.day[4].load, 360 * WEEK.DAY_SHARE, 'world-day sessions (the clinic) scale the same way');
  assert.deepEqual(w.dayIds, ['train-hard', 'technical', 'strength', 'clinic', 'rest'], 'the ids of the planned days');
  const total = w.day.reduce((t, d) => t + d.load, 0);
  const old = dayEffect('train-hard').load + dayEffect('technical').load;
  assert.ok(total < old * 1.6 && total > old * 0.6, 'a normal pro week stays near the old two-pick calibration');
  assert.ok(w.day.some((d) => d.tags.includes('rest')), 'a week with a day off keeps its rest tag');
}
{
  const grind = compileWeek(days(Array(7).fill(['train-hard', null])));
  assert.equal(grind.restDays, 0);
  assert.ok(!grind.day.some((d) => d.tags.includes('rest')), 'no day off means no rest tag: a grind');
}
// ---- match days are kept free
{
  const w = compileWeek(days([['technical', null], [null, null], [null, null], [null, null], ['train-hard', 'party'], ['train-hard', null], [null, null]]), { matchDays: [5, 6] });
  assert.equal(w.sessions, 5, 'match days add no session (the match brings its own load)');
  assert.ok(!w.day.some((d) => d.day === 5 || d.day === 6));
}
// ---- nights: average sleep, the night before a match counts in full
{
  const one = mergeNights(normalizeDays(days([[null, 'party']])), new Set());
  const before = mergeNights(normalizeDays(days([[null, 'party']])), new Set([1]));
  assert.ok(before.nextRisk > one.nextRisk, 'a party the night before a match day weighs more on it');
  assert.ok(close(before.nextRisk, 1.3), 'in full');
  const quiet = mergeNights(normalizeDays([]));
  assert.equal(quiet, null, 'no evenings planned: an ordinary week of nights');
  const early = mergeNights(normalizeDays(days(Array(7).fill([null, 'early-sleep']))));
  assert.equal(early.sleep, 1, 'seven early nights is the best sleep');
  const party3 = mergeNights(normalizeDays(days([[null, 'party'], [null, 'party'], [null, 'party']])));
  assert.equal(party3.money, -270, 'every night out is paid in full');
  assert.equal(mainEvening(['party', 'quiet-night', 'party']), 'party');
}
// ---- played sessions: quality only changes gains
{
  assert.equal(sessionQuality(0), WEEK.QUALITY[0]);
  assert.equal(sessionQuality(1), WEEK.QUALITY[1]);
  const plain = compileWeek(days([['strength', null]]));
  const good = compileWeek(days([['strength', null]]), { quality: { 0: 1.1 } });
  const slip = compileWeek(days([['strength', null]]), { quality: { 0: 0.9 }, slips: { 0: true } });
  assert.ok(good.day[0].stim.power > plain.day[0].stim.power, 'a good session builds more');
  assert.equal(good.day[0].load, plain.day[0].load, 'but costs the same');
  assert.equal(good.day[0].hazard, plain.day[0].hazard, 'and risks the same');
  assert.ok((slip.day[0].concern.back || 0) > (plain.day[0].concern.back || 0), 'poor form leaves a small back concern');
}
// ---- the coach's pick
{
  const all = new Set(['technical', 'strength', 'footwork', 'train-hard', 'yoga', 'recovery', 'ball-machine', 'practice-games']);
  const ev = new Set(['early-sleep', 'quiet-night']);
  const fresh = coachPick({ available: all, evenings: ev, fatigue: 10 });
  assert.equal(fresh.days.length, 7);
  assert.ok(fresh.days.some((d) => d.day === null), 'the coach always leaves a day off');
  assert.ok(fresh.days.some((d) => d.day === 'train-hard'), 'and a fresh athlete trains hard once');
  assert.ok(fresh.days.every((d) => d.day === null || all.has(d.day)), 'only open activities');
  assert.ok(typeof fresh.why === 'string' && !/\d/.test(fresh.why), 'the reason is words, never numbers');
  const tired = coachPick({ available: all, evenings: ev, fatigue: 70 });
  assert.ok(!tired.days.some((d) => ['train-hard', 'strength', 'footwork'].includes(d.day)), 'a worn-out athlete gets a light week');
  const hurt = coachPick({ available: all, evenings: ev, fatigue: 10, stage: 2 });
  assert.ok(hurt.days.every((d) => [null, 'recovery', 'yoga'].includes(d.day)), 'an injured athlete only recovers');
  const games = coachPick({ available: all, evenings: ev, fatigue: 10, matchDays: [4, 5, 6] });
  assert.ok([4, 5, 6].every((i) => games.days[i].day === null), 'match days are left free');
  assert.ok(!['train-hard', 'strength', 'footwork', 'practice-games'].includes(games.days[3].day), 'the day before is light');
  assert.equal(games.days[3].evening, 'early-sleep', 'and the night before is early');
}
// ---- the career: plan by day, lock, play sessions, old plans unchanged
{
  const c = make(41);
  openNow(c, 'body');
  const o = C.weekOptions(c);
  assert.ok(o.week7 && o.week7.names.length === 7, 'the week view has seven days');
  const pick = C.coachPick(c);
  assert.ok(pick.ok && pick.days.length === 7);
  const r = C.planWeek(c, { days: pick.days, coach: true });
  assert.ok(r.ok, r.message);
  assert.equal(c.wk.plan.days.length, 7);
  assert.ok(c.wk.plan.coach);
  const i = c.wk.plan.days.findIndex((d) => d.day);
  assert.ok(C.sessionResult(c, i, { score: 1 }).ok, 'a planned session can be played');
  assert.equal(c.wk.plan.quality[i], WEEK.QUALITY[1]);
  assert.equal(C.sessionResult(c, c.wk.plan.days.findIndex((d) => !d.day), { score: 1 }).ok, false, 'a rest day has nothing to play');
  // changing another day keeps that result; changing that day drops it
  const again = c.wk.plan.days.map((d) => ({ ...d }));
  const other = again.findIndex((d, k) => k !== i && d.day);
  again[other].day = null;
  assert.ok(C.planWeek(c, { days: again }).ok);
  assert.equal(c.wk.plan.quality[i], WEEK.QUALITY[1], 'a played session keeps its result');
  again[i].day = again[i].day === 'yoga' ? 'recovery' : 'yoga';
  assert.ok(C.planWeek(c, { days: again }).ok);
  assert.equal(c.wk.plan.quality[i], undefined, 'a new activity starts unplayed');
  assert.equal(C.planWeek(c, { days: days([['no-such-thing', null]]) }).ok, false, 'unknown activities are refused');
  assert.equal(C.planWeek(c, { days: days([[null, 'date']]) }).ok, false, 'evenings that are not open are refused');
  const rest = days(Array(7).fill([null, null]));
  assert.ok(C.planWeek(c, { days: rest }).ok, 'a whole week of rest is allowed');
  for (let m = C.nextMatch(c); m; m = C.nextMatch(c)) C.skipMatch(c, m, 'withdraw');
  const before = c.body.fatigue;
  assert.ok(C.advanceWeek(c).ok, 'the week runs');
  assert.ok(c.body.fatigue <= before, 'a week of rest does not tire the athlete');
  assert.equal(C.sessionResult(make(3), 0, { score: 1 }).ok, false, 'no day plan, nothing to play');
}
{
  // the old two-pick plan is untouched (older saves)
  const c = make(42);
  assert.ok(C.planWeek(c, { day: ['rest', 'technical'], evening: 'early-sleep' }).ok);
  assert.equal(C.planWeek(c, { day: ['rest', 'rest', 'rest'] }).reason, 'too-many');
  assert.equal(c.wk.plan.days, undefined);
}
// ---- determinism: the same plan gives the same week
{
  const run = () => { const c = make(77); openNow(c, 'body'); C.planWeek(c, { days: C.coachPick(c).days }); for (let m = C.nextMatch(c); m; m = C.nextMatch(c)) C.skipMatch(c, m, 'withdraw'); C.advanceWeek(c); return JSON.stringify(c.body); };
  assert.equal(run(), run(), 'same seed, same plan, same body');
}
console.log('career-week7: day-by-day weeks, coach pick, match days and played sessions OK');
