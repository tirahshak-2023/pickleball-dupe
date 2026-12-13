// Career life, staff: roles and their one effect each, tiers and wages, the
// hiring market of named computer characters, hiring, releasing, club staff,
// contracts, and quitting only on a clear bad trend. Measured numbers only.
import assert from 'node:assert/strict';
import * as S from '../src/career/staff.js';
import * as B from '../src/career/body.js';
import { seededRandom } from '../src/constants.js';

const rng = (s) => seededRandom(s);
const bad = (r, reason) => { assert.equal(r.ok, false); if (reason) assert.equal(r.reason, reason); assert.ok(typeof r.message === 'string' && r.message.length > 0); };

// roles: the design table, one clear effect each
{
  assert.deepEqual(S.STAFF_ROLES, ['coach', 'technical', 'strength', 'analyst', 'physio', 'massage', 'nutritionist', 'psychologist']);
  assert.deepEqual(S.CLUB_ROLES, ['owner', 'manager']);
  for (const r of [...S.STAFF_ROLES, ...S.CLUB_ROLES]) assert.ok(S.ROLE_INFO[r].name && S.ROLE_INFO[r].effect, `${r} has a name and an effect`);
  assert.equal(S.freshStaff().v, 1);
}

// the market: named candidates, tiers by Career Level, deterministic
{
  const m1 = S.staffMarket(S.freshStaff(), { week: 0, level: 2.6, nation: 'IND' }, rng(3)).staff;
  assert.deepEqual(m1, S.staffMarket(S.freshStaff(), { week: 0, level: 2.6, nation: 'IND' }, rng(3)).staff, 'same seed, same market');
  assert.deepEqual(JSON.parse(JSON.stringify(m1)), m1, 'JSON-safe');
  for (const role of S.STAFF_ROLES) assert.ok(m1.market.some((c) => c.role === role), `${role} on the market`);
  assert.ok(m1.market.every((c) => /\S+ \S+/.test(c.name) && c.wage > 0 && c.skill > 0), 'every candidate is a named person with a wage');
  const tiers = (m) => [...new Set(m.market.map((c) => c.tier))].sort();
  const m2 = S.staffMarket(S.freshStaff(), { week: 0, level: 6, nation: 'USA' }, rng(3)).staff;
  console.log(`market tiers: Level 2.6 -> ${tiers(m1).join(',')}, Level 6.0 -> ${tiers(m2).join(',')}; wages ${Math.min(...m1.market.map((c) => c.wage))}-${Math.max(...m1.market.map((c) => c.wage))} at 2.6, ${Math.min(...m2.market.map((c) => c.wage))}-${Math.max(...m2.market.map((c) => c.wage))} at 6.0`);
  assert.ok(Math.max(...tiers(m1)) <= 2 && Math.max(...tiers(m2)) === 4, 'better staff work with better players');
  const tech = m2.market.find((c) => c.role === 'technical');
  assert.equal(tech.specialties.length, S.STAFF.SPECIALTIES, 'a technical trainer has shot specialties');
  const same = S.staffMarket(m1, { week: 2, level: 2.6 }, rng(9)).staff;
  assert.deepEqual(same.market, m1.market, 'the market holds for a few weeks');
  const later = S.staffMarket(m1, { week: S.STAFF.MARKET_REFRESH, level: 2.6 }, rng(9)).staff;
  assert.notDeepEqual(later.market, m1.market, 'then it changes');
}

// hiring, money, a filled role, releasing early
{
  let s = S.staffMarket(S.freshStaff(), { week: 0, level: 4.5, nation: 'GBR' }, rng(5)).staff;
  const physio = s.market.find((c) => c.role === 'physio');
  bad(S.hire(s, physio.id, { week: 0, money: 1 }), 'money');
  bad(S.hire(s, 'nobody', { week: 0 }), 'unknown');
  const h = S.hire(s, physio.id, { week: 0, money: 100000, contract: 12 });
  assert.ok(h.ok && h.cost === physio.wage * S.STAFF.SIGN_WEEKS, 'signing costs the first wages up front');
  s = h.staff;
  assert.equal(S.staffOn(s, 'physio').name, physio.name);
  assert.equal(s.personal.physio.contract.left, 12);
  const other = S.staffMarket(s, { week: 0, level: 4.5, force: true }, rng(6)).staff;
  bad(S.hire(other, other.market.find((c) => c.role === 'physio').id, { week: 0, money: 100000 }), 'role-filled');
  const rel = S.release(s, 'physio', { week: 3 });
  assert.ok(rel.ok && rel.cost > 0 && rel.cost <= physio.wage * S.STAFF.SEVERANCE_WEEKS, 'releasing early costs some of the remaining wages');
  assert.equal(S.staffOn(rel.staff, 'physio'), null);
  assert.equal(rel.staff.history[0].how, 'released');
  bad(S.release(rel.staff, 'physio', {}), 'none');
}

// effects: one per role, bigger with better staff; club staff count too
{
  const none = S.staffEffects(null);
  assert.deepEqual(none.roles, []);
  assert.ok(none.trainGain === 1 && none.physio === 0 && none.psych === 1 && none.nutrition === 1 && none.fatigueRecovery === 1);
  const club = (role, skill) => S.setClubStaff(S.freshStaff(), [{ id: `${role}1`, name: 'Pat Example', role, skill }]).staff;
  for (const [role, key] of [['coach', 'trainGain'], ['technical', 'shotGain'], ['strength', 'conditioning'], ['massage', 'fatigueRecovery'], ['nutritionist', 'nutrition'], ['psychologist', 'psych'], ['analyst', 'analyst'], ['physio', 'physio']]) {
    const lo = S.staffEffects(club(role, 0.3))[key];
    const hi = S.staffEffects(club(role, 0.95))[key];
    assert.ok(hi > lo && lo > none[key], `${role}: ${key} ${none[key]} -> ${lo} -> ${hi}`);
  }
  const fx = S.staffEffects(club('physio', 0.9));
  assert.ok(fx.stageSpeed[1] > 0 && fx.stageSpeed[2] > 0 && fx.stageSpeed[3] === 0, 'a physio speeds stages one and two');
  assert.ok(S.staffEffects(club('strength', 0.9)).stageSpeed[3] > 0, 'strength trainer: stage three');
  assert.ok(S.staffEffects(club('massage', 0.9)).stageSpeed[2] > 0, 'massage therapist: stage two');
  const nut = S.staffEffects(club('nutritionist', 0.9)).stageSpeed;
  assert.ok([1, 2, 3, 4, 5].every((k) => nut[k] > 0), 'nutritionist: every stage');
  // world-shaped club people: roles the club has (referees are not staff)
  const world = S.setClubStaff(S.freshStaff(), [
    { id: 'q1', name: 'A Owner', role: 'owner', skill: 0.5 }, { id: 'q2', name: 'B Manager', role: 'manager', skill: 0.6 },
    { id: 'q3', name: 'C Coach', role: 'coach', skill: 0.7 }, { id: 'q4', name: 'D Ref', role: 'referee', skill: 0.4 },
  ]).staff;
  assert.deepEqual(Object.keys(world.club).sort(), ['coach', 'manager', 'owner']);
  assert.equal(S.staffView(world).wages, 0, 'club staff are paid by the club');
  // the massage therapist really speeds fatigue recovery in the body
  const R = rng(4);
  let b = B.freshBody({ age: 25 }, R);
  for (let i = 0; i < 3; i++) b = B.applyMatchEffort(b, { sprints: 80, longSprints: 6, reversals: 20, lunges: 20, dives: 0, hardStops: 40 }, 70, R).body;
  const plan = { day: ['technical', 'social'], evening: 'quiet-night', food: ['balanced-meals'] };
  const without = B.bodyWeek(b, plan, null, rng(1)).body.fatigue;
  const withM = B.bodyWeek(b, plan, club('massage', 0.9), rng(1)).body.fatigue;
  console.log(`fatigue after a three-match week and an ordinary week: ${without.toFixed(1)} without a massage therapist, ${withM.toFixed(1)} with an elite one`);
  assert.ok(withM < without);
}

// relationships: one bad week never makes anyone quit; a clear trend does
{
  let s = S.staffMarket(S.freshStaff(), { week: 0, level: 4.5, nation: 'GBR' }, rng(8)).staff;
  s = S.hire(s, s.market.find((c) => c.role === 'coach').id, { week: 0, money: 100000, contract: 52 }).staff;
  let once = S.staffWeek(s, { week: 1, causes: [{ role: 'coach', kind: 'unpaid' }, { role: 'coach', kind: 'ignored-advice' }, { role: 'coach', kind: 'ignored-advice' }] }).staff;
  for (let w = 2; w <= 10; w++) once = S.staffWeek(once, { week: w }).staff;
  assert.ok(once.personal.coach, 'still there after one bad week');
  assert.equal(once.personal.coach.rel.value, 0, 'a single bad week does not move the relationship');
  let t = s;
  let quit = null;
  for (let w = 1; w <= 30 && !quit; w++) {
    const r = S.staffWeek(t, { week: w, causes: [{ role: 'coach', kind: 'ignored-advice' }, { role: 'coach', kind: 'worry-nights' }] });
    t = r.staff;
    quit = r.events.find((e) => e.kind === 'quit') ? w : null;
    if (quit) assert.ok(r.events.find((e) => e.kind === 'quit').causes.some((c) => /advice/.test(c)), 'the card says why');
  }
  console.log(`a coach whose advice is ignored every week quits in week ${quit}`);
  assert.ok(quit !== null && quit >= 4, 'staff quit on a clear trend, not at once');
  let u = s;
  let unpaid = null;
  for (let w = 1; w <= 30 && !unpaid; w++) { const r = S.staffWeek(u, { week: w, paid: false }); u = r.staff; if (r.events.some((e) => e.kind === 'quit')) unpaid = w; }
  console.log(`unpaid every week: the coach quits in week ${unpaid}`);
  assert.ok(unpaid !== null);
  // happy staff: sessions together build the relationship
  let h = s;
  for (let w = 1; w <= 12; w++) h = S.staffWeek(h, { week: w, causes: [{ role: 'coach', kind: 'session' }, { role: 'coach', kind: 'tactics-talk' }] }).staff;
  assert.ok(h.personal.coach.rel.value > 20, 'time together builds it');
}

// contracts: notice, renewal (a raise; refused when unhappy), the end
{
  let s = S.staffMarket(S.freshStaff(), { week: 0, level: 3.2 }, rng(2)).staff;
  s = S.hire(s, s.market.find((c) => c.role === 'massage').id, { week: 0, money: 10000, contract: 12 }).staff;
  const events = [];
  let t = s;
  for (let w = 1; w <= 12; w++) { const r = S.staffWeek(t, { week: w }); t = r.staff; events.push(...r.events.map((e) => `${w}:${e.kind}`)); }
  assert.deepEqual(events, ['10:contract-ending', '12:left'], 'two weeks of notice, then the contract ends');
  assert.equal(S.staffOn(t, 'massage'), null);
  const wage = s.personal.massage.wage;
  const ren = S.renew(s, 'massage', 26);
  assert.ok(ren.ok && ren.wage > wage && ren.staff.personal.massage.contract.left === 26, 'renewal with a raise');
  const sour = JSON.parse(JSON.stringify(s));
  sour.personal.massage.rel.value = -30;
  bad(S.renew(sour, 'massage', 26), 'refused');
}

console.log('career-life staff tests passed.');
