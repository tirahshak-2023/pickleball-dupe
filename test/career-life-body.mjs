// Career life, body: determinism and JSON, the ageing curve, slow training
// gains, stamina capacity from care, burnout from grinding, the match
// modifiers (legs, arms, niggles, the medical timeout) and both bodyWeek call
// shapes. Prints measured numbers only.
import assert from 'node:assert/strict';
import * as B from '../src/career/body.js';
import * as S from '../src/career/staff.js';
import { dayEffect } from '../src/career/training.js';
import { eveningEffect } from '../src/career/evening.js';
import { foodEffect } from '../src/career/food.js';
import { seededRandom } from '../src/constants.js';

const rng = (s) => seededRandom(s);
const EFF = { sprints: 60, longSprints: 3, reversals: 15, lunges: 15, dives: 0, hardStops: 30, metres: 2000, highSpeedMetres: 150 };
const GOOD = { day: ['technical', 'recovery'], evening: 'early-sleep', food: ['balanced-meals', 'water', 'fruit-nuts'] };
const GRIND = { day: ['train-hard', 'train-hard'], evening: 'party', food: ['takeaway', 'sweets'] };
const POOR = { day: ['technical', 'social'], evening: 'drinks-friends', food: ['skip-meals', 'sweets'] };
const noNumbers = (hints) => hints.every((h) => Object.values(h).every((v) => typeof v !== 'number') && !/\d/.test(h.text || ''));

// ---------------------------------------------------------------- determinism, JSON, purity
{
  const a = B.freshBody({ age: 23, gender: 'f' }, rng(5));
  assert.deepEqual(a, B.freshBody({ age: 23, gender: 'f' }, rng(5)), 'same seed, same body');
  assert.equal(a.v, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), a, 'JSON-safe');
  const run = (seed) => {
    const R = rng(seed);
    let b = B.freshBody({ age: 23 }, R);
    for (let w = 0; w < 30; w++) {
      b = B.applyMatchEffort(b, EFF, 55, R).body;
      b = B.bodyWeek(b, w % 3 ? GOOD : GRIND, null, R).body;
    }
    return b;
  };
  const x = run(9);
  assert.equal(JSON.stringify(x), JSON.stringify(run(9)), 'thirty weeks replay exactly');
  assert.notEqual(JSON.stringify(x), JSON.stringify(run(10)), 'another seed differs');
  const copy = JSON.parse(JSON.stringify(x));
  assert.deepEqual(B.bodyWeek(copy, GOOD, null, rng(3)), B.bodyWeek(x, GOOD, null, rng(3)), 'a saved and loaded body behaves the same');
  const before = JSON.stringify(x);
  B.applyMatchEffort(x, EFF, 60, rng(1));
  B.bodyWeek(x, GRIND, null, rng(1));
  B.matchModifiers(x);
  B.assess(x, null);
  assert.equal(JSON.stringify(x), before, 'functions never change their input');
}

// ---------------------------------------------------------------- ageing: peak, then decline
{
  const ages = [18, 22, 26, 30, 34, 38, 42, 50];
  const row = (k) => ages.map((a) => B.ageFactor(k, a).toFixed(3)).join(' ');
  console.log(`ageing factors at ages ${ages.join(' ')}`);
  for (const k of ['speed', 'accel', 'power', 'consistency', 'stamina', 'recovery']) console.log(`  ${k.padEnd(11)} ${row(k)}`);
  assert.ok(B.ageFactor('speed', 18) < 1 && B.ageFactor('speed', 25) === 1, 'speed still rising at 18, at its peak at 25');
  assert.ok(B.ageFactor('speed', 34) < 1 && B.ageFactor('speed', 42) < B.ageFactor('speed', 34), 'speed declines after the peak');
  assert.ok(B.ageFactor('consistency', 33) === 1 && B.ageFactor('speed', 33) < 1, 'consistency peaks later than speed');
  assert.ok(B.ageRisk(24) === 1 && B.ageRisk(38) > B.ageRisk(32) && B.ageRisk(55) > B.ageRisk(45), 'injury risk rises with age');
  // the match feels it: an older body is slower with the same training
  const young = B.freshBody({ age: 26 }, rng(2));
  const old = { ...young, age: 41 };
  assert.ok(B.matchModifiers(old).speed < B.matchModifiers(young).speed, 'a 41-year-old is slower than the same body at 26');
}

// ---------------------------------------------------------------- training changes attributes slowly
{
  const R = rng(4);
  let b = B.freshBody({ age: 21 }, R);
  const start = { ...b.attrs };
  for (let w = 0; w < 26; w++) b = B.bodyWeek(b, { day: ['footwork', 'strength'], evening: 'early-sleep', food: ['balanced-meals', 'water'] }, null, R).body;
  const gain = (k) => b.attrs[k] - start[k];
  console.log(`26 weeks of footwork + strength at 21: speed +${gain('speed').toFixed(2)}, accel +${gain('accel').toFixed(2)}, power +${gain('power').toFixed(2)}, consistency ${gain('consistency').toFixed(2)}`);
  assert.ok(gain('accel') > 2 && gain('power') > 2, 'trained attributes rise');
  assert.ok(gain('accel') < 15, 'but slowly (a fraction of the range in half a season)');
  for (const k of B.ATTRS) assert.ok(b.attrs[k] <= b.pot[k], 'never past the hidden ceiling');
  // strength work only: speed and consistency get no stimulus and fade
  const R3 = rng(4);
  let d = B.freshBody({ age: 21 }, R3);
  const d0 = { ...d.attrs };
  for (let w = 0; w < 26; w++) d = B.bodyWeek(d, { day: ['strength', 'rest'], evening: 'early-sleep', food: ['balanced-meals'] }, null, R3).body;
  console.log(`26 weeks of strength only: speed ${(d.attrs.speed - d0.speed).toFixed(2)}, consistency ${(d.attrs.consistency - d0.consistency).toFixed(2)}, power +${(d.attrs.power - d0.power).toFixed(2)}`);
  assert.ok(d.attrs.speed < d0.speed && d.attrs.consistency < d0.consistency, 'untrained attributes fade (detraining)');
  // a head coach makes the same training worth more
  const coached = S.setClubStaff(S.freshStaff(), [{ id: 'c', name: 'Coach', role: 'coach', skill: 0.9 }]).staff;
  const R2 = rng(4);
  let c = B.freshBody({ age: 21 }, R2);
  for (let w = 0; w < 26; w++) c = B.bodyWeek(c, { day: ['footwork', 'strength'], evening: 'early-sleep', food: ['balanced-meals', 'water'] }, coached, R2).body;
  console.log(`  with an elite head coach: accel +${(c.attrs.accel - start.accel).toFixed(2)}, power +${(c.attrs.power - start.power).toFixed(2)}`);
  assert.ok(c.attrs.accel - start.accel > gain('accel'), 'a head coach gives bigger training gains');
}

// ---------------------------------------------------------------- stamina capacity from care; burnout from grinding
const careRun = (plan, perWeek, weeks, seed) => {
  const R = rng(seed);
  let b = B.freshBody({ age: 25 }, R);
  let firstOver = null;
  let firstBurnt = null;
  for (let w = 1; w <= weeks; w++) {
    for (let m = 0; m < perWeek; m++) b = B.applyMatchEffort(b, EFF, 60, R).body;
    b = { ...b, injuries: [] }; // isolate capacity and burnout from injuries here
    const r = B.bodyWeek(b, plan, null, R);
    b = r.body;
    if (firstOver === null && r.report.burnout !== 'none') firstOver = w;
    if (firstBurnt === null && r.report.burnout === 'burnt-out') firstBurnt = w;
  }
  return { cap: b.stamCap, burnout: b.burnout, fatigue: b.fatigue, firstOver, firstBurnt, mod: B.matchModifiers(b) };
};
{
  const start = B.freshBody({ age: 25 }, rng(3)).stamCap;
  const good = careRun(GOOD, 2, 24, 3);
  const grind = careRun(GRIND, 3, 24, 3);
  const rested = careRun({ day: ['train-hard', 'rest'], evening: 'early-sleep', food: ['balanced-meals', 'water'] }, 3, 24, 3);
  const poor = careRun(POOR, 2, 24, 3);
  console.log(`stamina capacity after 24 weeks (start ${start.toFixed(3)}): good routine ${good.cap.toFixed(3)}, grinding ${grind.cap.toFixed(3)}, hard training with rest ${rested.cap.toFixed(3)}, poor food and nights out ${poor.cap.toFixed(3)}`);
  console.log(`burnout: grinding overreached in week ${grind.firstOver}, burnt out in week ${grind.firstBurnt}; poor care overreached in week ${poor.firstOver}; with rest: ${rested.burnout.toFixed(1)} after 24 weeks`);
  assert.ok(good.cap > start && good.cap > grind.cap && good.cap > poor.cap, 'good routines raise stamina capacity; poor ones lower it');
  assert.ok(grind.firstOver !== null && grind.firstBurnt !== null && grind.firstBurnt > grind.firstOver, 'grinding without rest leads to burnout, over weeks');
  assert.ok(grind.firstOver >= 4, 'not overnight');
  assert.equal(rested.burnout, 0, 'the same hard training with rest and sleep does not burn out');
  assert.ok(good.mod.drain < grind.mod.drain && good.mod.startEnergy > grind.mod.startEnergy, 'the match feels it: drain and starting energy');
  assert.ok(grind.mod.quality < good.mod.quality, 'burnt out: contact quality drops');
}

// ---------------------------------------------------------------- the match modifiers
{
  const base = B.freshBody({ age: 25 }, rng(8));
  const m0 = B.matchModifiers(base);
  for (const k of ['speed', 'accel', 'power', 'quality', 'drain', 'recovery', 'strain', 'grip', 'startEnergy']) assert.ok(Number.isFinite(m0[k]), `mod.${k}`);
  assert.deepEqual(Object.keys(m0.shotQuality).sort(), ['dink', 'drive', 'drop', 'lob', 'serve', 'smash', 'volley']);
  assert.deepEqual(m0.injuries, []);
  assert.equal(m0.medical, null, 'no injury, no medical relief to give');
  const withInj = (region, grade) => B.addInjury(base, { region, grade }, rng(1)).body;
  const leg = B.matchModifiers(withInj('ankle', 'moderate'));
  const arm = B.matchModifiers(withInj('shoulder', 'moderate'));
  const nig = B.matchModifiers(withInj('calf', 'niggle'));
  const eye = B.matchModifiers(withInj('eye', 'minor'));
  console.log(`modifiers  fresh: speed ${m0.speed} accel ${m0.accel} power ${m0.power} quality ${m0.quality} drain ${m0.drain}`);
  console.log(`  moderate ankle:   speed ${leg.speed} accel ${leg.accel} power ${leg.power} quality ${leg.quality} drain ${leg.drain}`);
  console.log(`  moderate shoulder: speed ${arm.speed} power ${arm.power} quality ${arm.quality} serve ${arm.shotQuality.serve} dink ${arm.shotQuality.dink} drain ${arm.drain}`);
  console.log(`  calf niggle:      speed ${nig.speed} power ${nig.power} drain ${nig.drain} startEnergy ${nig.startEnergy}`);
  assert.ok(leg.speed < m0.speed && leg.accel < m0.accel && leg.power === m0.power, 'leg injuries cut speed and acceleration');
  assert.ok(arm.power < m0.power && arm.quality < m0.quality && arm.speed === m0.speed, 'arm injuries cut power and control');
  assert.ok(arm.shotQuality.serve < arm.shotQuality.dink, 'a shoulder hurts serves more than dinks');
  assert.ok(leg.drain > m0.drain && arm.drain > m0.drain && nig.drain > m0.drain, 'every injury drains stamina faster');
  assert.ok(nig.speed === m0.speed && nig.accel === m0.accel && nig.quality === m0.quality && nig.power < m0.power, 'a niggle shows only as less strength and stamina');
  assert.deepEqual(nig.shotQuality, m0.shotQuality, 'a niggle does not touch shot quality');
  assert.deepEqual(leg.injuries, [{ region: 'ankle', grade: 'moderate' }], 'the injury list for the match');
  assert.deepEqual(eye.injuries, [], 'an eye injury is never sent to the match (unfit while healing)');
  assert.ok(eye.quality < m0.quality, 'but playing with one is worse');
  // the medical timeout: temporary relief of a niggle
  assert.ok(nig.medical && nig.medical.region === 'calf' && nig.medical.minutes > 0, 'relief for the worst injury, for a while');
  assert.ok(nig.medical.power > nig.power && nig.medical.drain < nig.drain, 'relief eases the niggle');
  assert.ok(nig.medical.power <= m0.power, 'relief never makes the player better than fit');
  // tiredness: a heavy week leaves the feet slower and less energy at the start
  let tired = base;
  for (let i = 0; i < 4; i++) tired = B.applyMatchEffort(tired, EFF, 75, rng(i + 20)).body;
  const mt = B.matchModifiers(tired);
  console.log(`  after four long matches in a week: fatigue ${tired.fatigue.toFixed(1)}, speed ${mt.speed}, startEnergy ${mt.startEnergy}, strain ${mt.strain}`);
  assert.ok(mt.startEnergy < m0.startEnergy && mt.speed < m0.speed && mt.strain > m0.strain, 'fatigue carries into the next match');
  // concern shows as body language (no numbers): sore regions for the match
  let sore = base;
  const heavy = { sprints: 140, longSprints: 24, reversals: 55, lunges: 50, dives: 3, hardStops: 90 };
  for (let i = 0; i < 3; i++) sore = { ...B.applyMatchEffort(sore, heavy, 70, rng(40 + i)).body, injuries: [] };
  const ms = B.matchModifiers(sore);
  console.log(`  after three matches of desperate chasing: sore regions ${JSON.stringify(ms.sore)}`);
  assert.ok(ms.sore.length > 0, 'an injury concern shows');
}

// ---------------------------------------------------------------- the Career world adapter's call shapes
{
  const R = rng(12);
  const b = B.freshBody({ age: 24 }, R);
  const fx = S.staffEffects(null);
  const day = ['technical', 'recovery'].map((id) => dayEffect(id, { stage: 0 }));
  const evening = eveningEffect('early-sleep', {});
  const load = day.reduce((t, d) => t + d.load, 0);
  const food = foodEffect(['balanced-meals', 'water'], { load, injured: false, strength: false, nutrition: fx.nutrition, nutritionist: fx.nutritionist });
  const a = B.bodyWeek(b, { day, evening, food, staff: fx, mind: { morale: 5 }, age: 24, week: 3 }, rng(77));
  const c = B.bodyWeek(b, { ...GOOD, food: ['balanced-meals', 'water'] }, null, rng(77));
  assert.ok(a.body && a.report && Array.isArray(a.events), 'bodyWeek(body, week, rng) with ready-made effects');
  assert.equal(a.body.fatigue, c.body.fatigue, 'both call shapes give the same body');
  assert.ok(a.body.mind.morale > c.body.mind.morale, 'mind changes from the week are applied');
  const m = B.applyMatchEffort(b, EFF, 50, rng(5), [{ region: 'calf', grade: 'minor' }]);
  assert.ok(m.injuries.some((i) => i.region === 'calf' && i.grade === 'minor' && i.onset === 'in-match'), 'a plain array is read as the match\'s recorded injuries');
  const am = B.applyMind(b, { morale: -10, heartbreak: 30 });
  assert.equal(am.v, 1, 'applyMind returns the body itself');
  assert.ok(am.mind.heartbreak === 30 && am.mind.morale < b.mind.morale);
  assert.equal(B.ageBody(b, 30).age, 30, 'ageBody moves the age on');
  assert.equal(B.ageBody(B.ageBody(b, 30), 26).age, 30, 'and never back');
  const view = B.bodyView(b);
  assert.ok(['exhausted', 'tired', 'fine', 'fresh'].includes(view.freshness) && typeof view.attributes.speed === 'string', 'the view is words');
  const week = B.bodyWeek(b, GOOD, null, rng(2));
  assert.ok(noNumbers(week.report.hints), 'results-card hints carry no numbers');
  assert.ok(week.report.feel.every((f) => !/\d/.test(f)), 'feelings carry no numbers');
}

console.log('career-life body tests passed.');
