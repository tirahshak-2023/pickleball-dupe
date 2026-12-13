// Career life, injuries: measured injury rates per 100 matches (rare against
// frequent desperate efforts, sensible weeks against grinding, age), recovery
// times by grade through the staged return, stage moves and setbacks,
// re-injury after a rushed return, careers ended by a run of severe
// injuries, protective gear, the certificate, and public versus hidden
// injuries. Prints measured numbers only.
import assert from 'node:assert/strict';
import * as B from '../src/career/body.js';
import * as S from '../src/career/staff.js';
import { seededRandom } from '../src/constants.js';

const rng = (s) => seededRandom(s);
const RARE = { sprints: 60, longSprints: 3, reversals: 15, lunges: 15, dives: 0, hardStops: 30, metres: 2000, highSpeedMetres: 150 };
const FREQ = { sprints: 130, longSprints: 22, reversals: 50, lunges: 45, dives: 3, hardStops: 80, metres: 2600, highSpeedMetres: 600 };
const SENSIBLE = { day: ['technical', 'recovery'], evening: 'early-sleep', food: ['balanced-meals', 'water', 'recovery-shake'] };
const GRIND = { day: ['train-hard', 'train-hard'], evening: 'party', food: ['takeaway', 'sweets'] };
const REHAB = { 1: ['rest', 'rest'], 2: ['yoga', 'staff-physio'], 3: ['strength', 'dance-cardio'], 4: ['ball-machine', 'footwork'], 5: ['practice-games', 'recovery'], 6: ['staff-physio', 'rest'] };
const rehabPlan = (stage) => ({ day: REHAB[stage], evening: 'early-sleep', food: ['balanced-meals', 'lean-protein', 'water'] });
const NEUTRAL = { day: ['social', 'sponsor-event'], evening: 'quiet-night', food: [] };
const PHYSIO = S.setClubStaff(S.freshStaff(), [{ id: 'cp', name: 'Club Physio', role: 'physio', skill: 0.5 }]).staff;
const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor((s.length - 1) / 2)]; };
const quant = (a, q) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(q * (s.length - 1))]; };

// Seasons of play: matches when fit, the staged return when not.
function seasons({ effort, plan, perWeek, minutes = 60, age = 25, weeks = 800, sims = 4, seed = 1, protect = [] }) {
  const st = { matches: 0, timeLoss: 0, niggles: 0, severe: 0, training: 0, ended: 0 };
  for (let s = 0; s < sims; s++) {
    const R = rng(seed * 1000 + s);
    let b = B.setProtection(B.freshBody({ age }, R), protect).body;
    for (let w = 0; w < weeks; w++) {
      if (b.careerOver) { st.ended++; b = B.setProtection(B.freshBody({ age }, R), protect).body; }
      const rs = B.returnStage(b);
      if (!rs) {
        for (let m = 0; m < perWeek; m++) {
          const r = B.applyMatchEffort(b, effort, minutes, R);
          b = r.body;
          st.matches++;
          for (const i of r.injuries) {
            if (i.worsened) continue;
            if (i.grade === 'niggle') st.niggles++;
            else { st.timeLoss++; if (i.grade === 'severe') st.severe++; }
          }
          if (B.returnStage(b)) break;
        }
      }
      const res = B.bodyWeek(b, rs ? rehabPlan(rs.stage) : plan, PHYSIO, R);
      st.training += res.report.injuries.filter((i) => i.grade !== 'niggle').length;
      b = res.body;
    }
  }
  st.per100 = (100 * st.timeLoss) / st.matches;
  st.nigglesPer100 = (100 * st.niggles) / st.matches;
  st.severeShare = st.severe / Math.max(1, st.timeLoss);
  return st;
}
const show = (name, s) => console.log(`  ${name.padEnd(30)} ${s.matches} matches: ${s.per100.toFixed(2)} time-loss injuries per 100 matches, ${s.nigglesPer100.toFixed(2)} niggles, ${(100 * s.severeShare).toFixed(1)}% severe, ${s.training} training injuries, ${s.ended} careers ended`);

// ---------------------------------------------------------------- rates per 100 matches
{
  console.log('injury rates (4 x 800 simulated weeks each, physio on hand, staged return when hurt):');
  const rare = seasons({ effort: RARE, plan: SENSIBLE, perWeek: 2 });
  const freq = seasons({ effort: FREQ, plan: SENSIBLE, perWeek: 2 });
  const grind = seasons({ effort: RARE, plan: GRIND, perWeek: 3 });
  const both = seasons({ effort: FREQ, plan: GRIND, perWeek: 3 });
  const older = seasons({ effort: RARE, plan: SENSIBLE, perWeek: 2, age: 38 });
  show('rare desperate efforts, 25', rare);
  show('frequent desperate efforts, 25', freq);
  show('rare efforts, grinding weeks', grind);
  show('frequent efforts, grinding', both);
  show('rare efforts, sensible, 38', older);
  console.log(`  ratios: frequent/rare ${(freq.per100 / rare.per100).toFixed(2)}, grinding/sensible ${(grind.per100 / rare.per100).toFixed(2)}, 38/25 ${(older.per100 / rare.per100).toFixed(2)}`);
  assert.ok(rare.per100 > 1 && rare.per100 < 6, 'doing it rarely is fairly safe');
  assert.ok(freq.per100 > 2.5 * rare.per100, 'frequent long sprints and desperate chases raise the risk a lot');
  assert.ok(grind.per100 > 2 * rare.per100, 'grinding without rest raises it');
  assert.ok(both.per100 > freq.per100 && both.per100 > grind.per100, 'both together are worst');
  assert.ok(older.per100 > rare.per100, 'risk rises with age');
  assert.ok(freq.severeShare > rare.severeShare, 'desperate efforts make the injuries worse too');
  assert.ok(grind.training > rare.training, 'hard sessions and no rest hurt in training as well');
}

// ---------------------------------------------------------------- auto movement: general load only
{
  const b = B.freshBody({ age: 25 }, rng(3));
  const auto = B.applyMatchEffort(b, null, 60, rng(4), { auto: true }).body;
  const manual = B.applyMatchEffort(b, FREQ, 60, rng(4)).body;
  assert.ok(auto.fatigue > b.fatigue && auto.load.week > 0, 'auto movement still builds general load');
  assert.ok(manual.load.week > auto.load.week, 'sprint and chase effort only counts with manual movement');
  assert.ok(Math.max(...Object.values(manual.concern)) > Math.max(...Object.values(auto.concern)), 'and so does the concern it builds');
}

// ---------------------------------------------------------------- recovery time by grade
function weeksToClear(grade, mode, seed, region = null, staff = PHYSIO) {
  const R = rng(seed);
  const reg = region || B.BODY_REGIONS[seed % B.BODY_REGIONS.length];
  const add = B.addInjury(B.freshBody({ age: 25 }, R), { region: reg, grade }, R);
  let b = add.body;
  const id = add.injury.id;
  for (let w = 1; w <= 150; w++) {
    const inj = b.injuries.find((i) => i.id === id);
    if (!inj) return w - 1;
    b = B.bodyWeek(b, mode === 'right' ? rehabPlan(inj.stage) : NEUTRAL, staff, R).body;
  }
  return 999;
}
{
  console.log('weeks to clearance (400 injuries per grade, regions rotating, club physio):');
  const med = {};
  for (const mode of ['right', 'neutral']) {
    for (const g of ['minor', 'moderate', 'severe']) {
      const ws = [];
      for (let s = 1; s <= 400; s++) ws.push(weeksToClear(g, mode, s));
      med[`${mode}-${g}`] = median(ws);
      console.log(`  ${mode === 'right' ? 'right activities' : 'nothing that helps'} ${g.padEnd(8)} min ${Math.min(...ws)}  p25 ${quant(ws, 0.25)}  median ${median(ws)}  p75 ${quant(ws, 0.75)}  max ${Math.max(...ws)}`);
    }
  }
  assert.ok(med['right-minor'] <= 3 && med['right-moderate'] >= 3 && med['right-moderate'] <= 9 && med['right-severe'] >= 8, 'grade ranges: minor weeks, moderate a month or two, severe longer');
  for (const g of ['minor', 'moderate', 'severe']) assert.ok(med[`neutral-${g}`] > med[`right-${g}`], `the right activities shorten the return (${g})`);
  // per region, with the right activities: medians against the catalogue's clinical ranges
  console.log('  medians by region with the right activities (catalogue range in weeks):');
  for (const r of B.BODY_REGIONS) {
    const parts = [];
    for (const g of ['minor', 'moderate', 'severe']) {
      const ws = [];
      for (let s = 1; s <= 40; s++) ws.push(weeksToClear(g, 'right', s * 13 + 7, r));
      const m = median(ws);
      const cat = B.INJURY_CATALOG[r][g];
      const lo = Math.min(...cat.map((c) => c.weeks[0]));
      const hi = Math.max(...cat.map((c) => c.weeks[1]));
      parts.push(`${g} ${m} (${lo}-${hi})`);
      assert.ok(m >= Math.floor(lo * 0.6) && m <= Math.ceil(hi * 1.15) + 1, `${r} ${g}: median ${m} weeks near the clinical ${lo}-${hi}`);
    }
    console.log(`    ${r.padEnd(9)} ${parts.join(' | ')}`);
  }
  // older bodies heal slower
  const at = (age) => { const ws = []; for (let s = 1; s <= 120; s++) { const R = rng(s); const a = B.addInjury(B.freshBody({ age }, R), { region: 'calf', grade: 'moderate' }, R); let b = a.body; let w = 0; while (b.injuries.some((i) => i.id === a.injury.id) && w < 100) { b = B.bodyWeek(b, rehabPlan(b.injuries.find((i) => i.id === a.injury.id).stage), PHYSIO, R).body; w++; } ws.push(w); } return median(ws); };
  const young = at(24);
  const old = at(40);
  console.log(`  moderate calf strain, median weeks: age 24 ${young}, age 40 ${old}`);
  assert.ok(old >= young, 'recovery slows with age');
}

// ---------------------------------------------------------------- the staged return: moves and setbacks
{
  const R = rng(21);
  let b = B.addInjury(B.freshBody({ age: 26 }, R), { region: 'hamstring', grade: 'moderate' }, R).body;
  const inj = () => b.injuries.find((i) => i.grade !== 'niggle');
  assert.equal(B.returnStage(b).stage, 1);
  assert.deepEqual(B.returnStage(b).helps, ['rest', 'diet', 'sleep']);
  // stage 1: drills set it back (nowhere lower to go: the stage gets longer)
  const days0 = inj().days;
  let r = B.bodyWeek(b, { day: ['train-hard', 'rest'], evening: 'early-sleep', food: ['balanced-meals'] }, PHYSIO, R);
  b = r.body;
  assert.equal(inj().stage, 1, 'still protecting');
  assert.ok(inj().days > days0 && r.report.stages.some((s) => s.kind === 'setback'), 'drills in Protect are a setback');
  // the right work moves it on
  const s0 = inj().stage;
  for (let w = 0; w < 2; w++) b = B.bodyWeek(b, rehabPlan(inj().stage), PHYSIO, R).body;
  assert.ok(inj().stage > s0, 'the right activities move it on');
  // the same injury put at a given stage (the slice is plain JSON)
  const atStage = (stage) => { const c = JSON.parse(JSON.stringify(b)); const i = c.injuries.find((x) => x.grade !== 'niggle'); i.stage = stage; i.progress = 0; return c; };
  // a party in Rebuild (a late night): back one stage
  r = B.bodyWeek(atStage(3), { day: ['strength', 'rest'], evening: 'party', food: ['balanced-meals'] }, PHYSIO, R);
  assert.equal(r.body.injuries.find((x) => x.grade !== 'niggle').stage, 2, 'late nights in Rebuild send the player back one stage');
  assert.ok(r.events.some((e) => e.kind === 'setback'), 'and the results card says so');
  // heavy weights in Recover: back one stage; the right work in Recover moves on
  r = B.bodyWeek(atStage(2), { day: ['train-hard', 'rest'], evening: 'early-sleep', food: ['balanced-meals'] }, PHYSIO, R);
  assert.equal(r.body.injuries.find((x) => x.grade !== 'niggle').stage, 1, 'heavy weights in Recover are a setback');
  b = atStage(5);
  // rushing straight to a match: back one stage, marked as rushed, no progress that week
  const m = B.applyMatchEffort(b, RARE, 50, R);
  b = m.body;
  assert.equal(inj().stage, 4, 'a match during the return is a setback');
  assert.ok(inj().rushed, 'and counts as rushing back');
  r = B.bodyWeek(b, rehabPlan(4), PHYSIO, R);
  b = r.body;
  assert.equal(inj().stage, 4, 'no progress in the week of the match');
  // clearance needs a physio: without one the last stage waits, then heals uncertified
  const R2 = rng(5);
  let c = B.addInjury(B.freshBody({ age: 26 }, R2), { region: 'calf', grade: 'minor' }, R2).body;
  let weeks = 0;
  while (B.returnStage(c) && B.returnStage(c).stage < 6 && weeks++ < 20) c = B.bodyWeek(c, rehabPlan(B.returnStage(c).stage), null, R2).body;
  assert.equal(B.returnStage(c).stage, 6);
  const cert = B.assess(c, null);
  assert.equal(cert.certificate, 'restricted', 'healed but nobody has cleared it');
  assert.equal(cert.by, 'self');
  const booked = B.bookedAssessment(c, null);
  assert.equal(booked.body.injuries.length, 0, 'a booked assessment clears it');
  assert.equal(booked.assessment.by, 'visiting physio');
  assert.ok(Number.isFinite(S.ASSESSMENT_FEE) && S.ASSESSMENT_FEE > 0, 'the fee is staff.ASSESSMENT_FEE');
  let d = c;
  for (let w = 0; w < B.BODY.STAGE6_MAX; w++) d = B.bodyWeek(d, { day: ['rest', 'rest'], evening: 'early-sleep', food: [] }, null, R2).body;
  assert.equal(d.injuries.filter((i) => i.grade !== 'niggle').length, 0, 'without any physio it heals anyway after a while');
  assert.equal(d.returns.calf.certified, false, 'uncertified');
  console.log('staged return: setback in Protect lengthens it, a late night in Rebuild and a match in Practice games each send it back one stage, clearance needs a physio or a booked assessment');
}

// ---------------------------------------------------------------- re-injury after a rushed return
{
  const trial = (rushed, seed) => {
    const R = rng(seed);
    let b = B.addInjury(B.freshBody({ age: 26 }, R), { region: 'hamstring', grade: 'moderate' }, R).body;
    let out = 0;
    let rushedOnce = false;
    for (let w = 0; w < 60 && B.returnStage(b); w++) {
      const st = B.returnStage(b).stage;
      // rushing: two matches as soon as the return drills start, then back to the plan
      if (rushed && !rushedOnce && st >= 4) {
        rushedOnce = true;
        for (let m = 0; m < 2; m++) b = B.applyMatchEffort(b, FREQ, 60, R).body;
      }
      b = B.bodyWeek(b, rehabPlan(B.returnStage(b)?.stage || 6), PHYSIO, R).body;
      out++;
    }
    // ten weeks back on court
    let re = 0;
    for (let w = 0; w < 10 && !re; w++) {
      for (let m = 0; m < 2 && !re; m++) {
        const r = B.applyMatchEffort(b, RARE, 60, R);
        b = r.body;
        if (r.injuries.some((i) => i.region === 'hamstring' && i.grade !== 'niggle')) re = 1;
      }
      b = B.bodyWeek(b, SENSIBLE, PHYSIO, R).body;
    }
    return { re, out };
  };
  const N = 1500;
  const cleared = { re: 0, out: 0 };
  const rushed = { re: 0, out: 0 };
  for (let s = 1; s <= N; s++) {
    const a = trial(false, s);
    const c = trial(true, s + 10000);
    cleared.re += a.re; cleared.out += a.out;
    rushed.re += c.re; rushed.out += c.out;
  }
  console.log(`re-injury of a moderate hamstring strain within 10 weeks of return (sensible play, ${N} each): cleared properly ${(100 * cleared.re / N).toFixed(1)}%, rushed back ${(100 * rushed.re / N).toFixed(1)}%; mean weeks out ${(cleared.out / N).toFixed(1)} vs ${(rushed.out / N).toFixed(1)}`);
  assert.ok(rushed.re > cleared.re * 1.3, 'rushing back raises re-injury risk');
  assert.ok(rushed.out > cleared.out, 'and the time out is longer in the end');
}

// ---------------------------------------------------------------- a run of severe injuries can end a career
{
  const N = 2000;
  let one = 0;
  let three = 0;
  let achilles = 0;
  for (let s = 1; s <= N; s++) {
    const R = rng(s);
    let b = B.freshBody({ age: 32 }, R);
    b = B.addInjury(b, { region: 'calf', grade: 'severe' }, R).body;
    if (b.careerOver) one++;
    let c = B.freshBody({ age: 32 }, R);
    for (const region of ['knee', 'calf', 'shoulder']) { if (!c.careerOver) c = B.addInjury(c, { region, grade: 'severe' }, R).body; }
    if (c.careerOver) three++;
    const a = B.addInjury(B.freshBody({ age: 32 }, R), { region: 'achilles', grade: 'severe' }, R).body;
    if (a.careerOver) achilles++;
  }
  console.log(`career ended (age 32, ${N} each): after one severe calf tear ${(100 * one / N).toFixed(1)}%, after a run of three severe injuries ${(100 * three / N).toFixed(1)}%, after one Achilles rupture ${(100 * achilles / N).toFixed(1)}%`);
  assert.ok(three > one * 3 && three > N * 0.3, 'a run of severe injuries can end a career');
  assert.ok(achilles > one, 'an Achilles rupture is a career threat on its own');
  const R = rng(9);
  let b = B.freshBody({ age: 33 }, R);
  for (const region of ['knee', 'achilles', 'shoulder', 'back']) b = B.addInjury(b, { region, grade: 'severe' }, R).body;
  assert.ok(B.careerOver(b) && /severe|rupture|tear/i.test(B.careerOver(b).reason), 'the reason is given');
}

// ---------------------------------------------------------------- protective gear
{
  const trial = (protect) => {
    let ankle = 0;
    let matches = 0;
    for (let s = 1; s <= 150; s++) {
      const R = rng(s);
      let b = B.setProtection(B.freshBody({ age: 27 }, R), protect).body;
      b.history.push({ region: 'ankle', grade: 'moderate', week: 0, days: 30, dx: 'earlier sprain' });
      for (let w = 0; w < 30; w++) {
        if (!B.returnStage(b)) {
          for (let m = 0; m < 2; m++) {
            const r = B.applyMatchEffort(b, FREQ, 60, R);
            b = r.body;
            matches++;
            if (r.injuries.some((i) => i.region === 'ankle' && i.grade !== 'niggle')) ankle++;
          }
        }
        const rs = B.returnStage(b);
        b = B.bodyWeek(b, rs ? rehabPlan(rs.stage) : SENSIBLE, PHYSIO, R).body;
      }
    }
    return (100 * ankle) / matches;
  };
  const without = trial([]);
  const brace = trial(['ankle-brace']);
  console.log(`ankle injuries per 100 matches after an earlier sprain: no brace ${without.toFixed(2)}, ankle brace ${brace.toFixed(2)}`);
  assert.ok(brace < without * 0.6, 'a brace protects a previously sprained ankle');
  // eyewear and the rare ball to the eye
  const eyes = (protect) => {
    let n = 0;
    const R = rng(77);
    let b = B.setProtection(B.freshBody({ age: 27 }, R), protect).body;
    for (let i = 0; i < 12000; i++) {
      const r = B.applyMatchEffort(b, null, 60, R, { doubles: true, auto: true });
      if (r.injuries.some((x) => x.region === 'eye')) n++;
    }
    return n;
  };
  const bare = eyes([]);
  const glasses = eyes(['eyewear']);
  console.log(`balls to the eye in 12000 doubles matches: without eyewear ${bare}, with eyewear ${glasses}`);
  assert.ok(bare > 0 && glasses < bare, 'protective eyewear prevents most eye injuries');
}

// ---------------------------------------------------------------- certificates; public and hidden injuries
{
  const R = rng(31);
  const fresh = B.freshBody({ age: 25 }, R);
  assert.equal(B.assess(fresh, PHYSIO).certificate, 'fit');
  const hurt = B.addInjury(fresh, { region: 'knee', grade: 'moderate' }, R).body;
  const a1 = B.assess(hurt, PHYSIO);
  assert.equal(a1.certificate, 'unfit');
  assert.ok(a1.notes.length && a1.notes.every((n) => typeof n === 'string'), 'with notes');
  assert.equal(B.assess(hurt, null).certificate, 'unfit');
  assert.ok(/assessment/i.test(B.assess(hurt, null).notes[0]), 'without a physio: book an assessment');
  const nig = B.addInjury(fresh, { region: 'elbow', grade: 'niggle' }, R).body;
  assert.equal(B.assess(nig, PHYSIO).certificate, 'restricted', 'a physio spots a niggle: fit with restrictions');
  assert.equal(B.assess(nig, null).certificate, 'fit', 'nobody else knows about it');
  const weak = S.setClubStaff(S.freshStaff(), [{ id: 'p', name: 'Physio', role: 'physio', skill: 0.2 }]).staff;
  assert.equal(B.assess(nig, weak).certificate, 'fit', 'a weak physio can miss a niggle');
  const burnt = { ...fresh, burnout: 80 };
  assert.equal(B.assess(burnt, PHYSIO).certificate, 'restricted', 'burnt out: a rest week is needed');
  // public and hidden
  assert.deepEqual(B.publicInjuries(hurt), [], 'injuries start private');
  assert.equal(B.makeInjuryPublic(nig, 'elbow', 'media').injury, null, 'a niggle played through is never announced');
  const pub = B.makeInjuryPublic(hurt, 'knee', 'withdrawal').body;
  assert.deepEqual(B.publicInjuries(pub).map((i) => [i.region, i.grade, i.source]), [['knee', 'moderate', 'withdrawal']]);
  const forfeit = B.applyMatchEffort(hurt, RARE, 20, R, { forfeited: true }).body;
  assert.ok(B.publicInjuries(forfeit).some((i) => i.region === 'knee' && i.source === 'forfeit'), 'a forfeit makes the injury known');
  const medical = B.applyMatchEffort(nig, RARE, 40, R, { medical: true }).body;
  assert.ok(medical.injuries.find((i) => i.region === 'elbow').observed, 'a medical timeout makes a niggle observable');
  assert.deepEqual(B.publicInjuries(medical), [], 'but not public');
  // injuries are never bought off: nothing in the body takes money
  for (const name of Object.keys(B)) assert.ok(!/buy|pay|purchase|heal(Now|Instant)/i.test(name), `no ${name}`);
}

console.log('career-life injury tests passed.');
