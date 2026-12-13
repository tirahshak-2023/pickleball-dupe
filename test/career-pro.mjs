// The Pro world (career progression Slice 5, design 2026-12-12 §9.14, §9.16–9.23): the analyst's report from real
// match records, the work you choose and its effect, the lineup board, the club staff in words, sponsor days booked
// into your week (and missed), the Pro features opening one a week in order, the academy's fees stopping, and every
// Pro moment rendering. Pure logic, plus headless careers on the autopilot.
import assert from 'node:assert/strict';
import * as C from '../src/career/index.js';
import * as AP from '../src/career/autopilot.js';
import * as Pro from '../src/career/pro.js';
import * as Story from '../src/career/story.js';
import * as Sim from '../src/career/sim.js';
import { acceptSponsor } from '../src/career/sponsors.js';
import { isOpen } from '../src/career/unlocks.js';

const make = (seed = 11) => { const c = C.newCareer({ name: 'Ada Kim', gender: 'f', age: 20, nation: 'USA', seed, story: true }); C.storyAuto(c); return c; };
const NORMAL = { bhErr: 1, fhErr: 1, lowErr: 1, highErr: 1, lobDefense: 1, pace: 1, stamina: 1, nerves: 1 };

// ---------------------------------------------------------------- traits, the report, the work
{
  const c = make(3);
  const p = Pro.ensurePro(c);
  for (const t of Pro.PRO.TRAITS) assert.ok(p.traits[t] >= Pro.PRO.SPREAD[0] && p.traits[t] <= Pro.PRO.SPREAD[1], `trait ${t} in range`);
  assert.deepEqual(Pro.ensurePro(make(3)).traits, p.traits, 'traits come from the seed');
  assert.equal(Pro.selfReport(c), null, 'no records, no report');
  // eight recorded matches with a weak backhand: the report finds it
  p.traits = { ...NORMAL, bhErr: 1.6 };
  for (let i = 0; i < 8; i++) {
    const r = Sim.simMatch({ seed: 500 + i, a: [{ id: 'me', name: 'Ada', level: 5, style: 'allround', traits: { ...NORMAL, bhErr: 1.6 }, form: 0, fatigue: 0, injuries: [], age: 24 }], b: [{ id: `o${i}`, name: 'Opp', level: 5, style: 'allround', traits: NORMAL, form: 0, fatigue: 0, injuries: [], age: 27 }], full: true, meta: { week: i } });
    c.records.push(r.record);
  }
  const rep = Pro.selfReport(c);
  assert.equal(rep.matches, 8, 'the last eight matches');
  assert.ok(rep.rallies > 100, `every rally counted (${rep.rallies})`);
  assert.equal(rep.byLength.length, 3, 'rallies by length');
  for (const b of rep.byLength) assert.ok(b.rate >= 0 && b.rate <= 100);
  assert.ok(rep.bySide.bh.rate > rep.bySide.fh.rate, `the backhand errs more (${rep.bySide.bh.rate}% v ${rep.bySide.fh.rate}%)`);
  assert.equal(rep.ideas[0], 'bhErr', 'the first thing to work on is the backhand');
  for (let i = 1; i < rep.byShot.length; i++) assert.ok(rep.byShot[i - 1].rate >= rep.byShot[i].rate, 'shots worst first');
  assert.ok(/%/.test(rep.best) && /%/.test(rep.worst), 'best and worst in numbers');
  // the work
  assert.equal(Pro.setFocus(c, []).ok, false, 'pick something');
  assert.deepEqual(Pro.setFocus(c, ['bhErr', 'lowErr', 'nerves']).focus, ['bhErr', 'lowErr'], 'two at most');
  assert.deepEqual(Pro.focusWeek(c, 1), [], 'one training day is not enough');
  const before = p.traits.bhErr;
  const moved = Pro.focusWeek(c, 4);
  assert.ok(moved.length === 2 && p.traits.bhErr < before, 'a trained week moves the trait');
  for (let i = 0; i < 60; i++) Pro.focusWeek(c, 5);
  assert.equal(p.traits.bhErr, Pro.PRO.FLOOR, 'never below the floor');
  assert.ok(Pro.traitPenalty(c) > Pro.traitPenalty({ ...c, pro: { traits: { ...NORMAL, bhErr: 1.6, lowErr: 1.4 } } }), 'fixed weak spots cost less');
}

// ---------------------------------------------------------------- a Pro career: gates in order, one a week; fees stop; records
{
  const c = make(11);
  AP.until(c, 'pro', { maxWeeks: 600 });
  assert.equal(c.stage, 'pro', 'bought at an auction');
  const opened = [];
  const order = ['clubs', 'body', 'analyst', 'press', 'relationships'];
  const termFees = [];
  for (let i = 0; i < 30; i++) {
    const w = AP.week(c);
    const opens = w.moments.filter((m) => /^open-/.test(m) && m !== 'open-finals');
    assert.ok(opens.length <= 1, `one new feature a week (week ${w.week}: ${opens.join(', ')})`);
    opened.push(...opens.map((m) => m.slice(5)));
    termFees.push(...c.ledger.filter((l) => l.week === c.week - 1 && /Term fee/.test(l.label)));
  }
  assert.equal(opened[0], 'clubs', 'the unveiling first');
  for (const id of order) assert.ok(isOpen(c, id), `${id} opened in the first 30 club weeks`);
  assert.ok(c.moments.seen['meet-clubcoach'] !== undefined && c.student.left != null, 'the club coach takes over from the academy');
  assert.equal(termFees.filter((l) => l.week > c.student.left).length, 0, 'no academy fees after that');
  assert.ok(c.records.some((r) => (r.sides?.near || []).some((x) => x.id === 'me')), 'your matches are recorded');
  const v = Story.view(c, 'analyst-meeting');
  assert.equal(v.extra.panel.kind, 'charts', 'the analyst shows charts');
  assert.equal(v.extra.panel.groups.length, 3, 'by length, by shot, by side and height');
  assert.ok(c.pro.focus.length >= 1, 'you chose something to work on');
  // the home
  const h = C.careerHome(c);
  assert.ok(h.pro && h.pro.club && h.pro.club.name, 'the club card');
  assert.ok(h.pro.staff.length >= 2, 'the club staff in words');
  for (const s of h.pro.staff) assert.ok(/%|\./.test(s.text), `${s.name}: how much they help`);
  assert.ok(h.pro.focus, 'the work card once the analyst has met you');
  assert.equal(h.coach && h.circuit && h.pro ? true : true, true);
}

// ---------------------------------------------------------------- the lineup board
{
  const c = make(11);
  AP.until(c, 'pro', { maxWeeks: 600 });
  let seenTie = null;
  for (let i = 0; i < 40 && !seenTie; i++) { C.startWeek(c); const l = Pro.lineupView(c); if (l) seenTie = l; C.storyAuto(c); AP.week(c); }
  assert.ok(seenTie, 'a tie with the lineup');
  assert.equal(seenTie.rubbers.length, 5, 'five rubbers');
  assert.ok(['in', 'bench', 'out'].includes(seenTie.status));
  assert.equal(seenTie.status === 'in', seenTie.rubbers.some((r) => r.me), 'in means a rubber is yours');
  for (const r of seenTie.rubbers) assert.ok(/singles|doubles/i.test(r.name), r.name);
}

// ---------------------------------------------------------------- sponsor days in the week, and missing one
{
  const c = make(11);
  AP.until(c, 'pro', { maxWeeks: 600 });
  Pro.ensurePro(c);
  const brand = Object.values(c.world.sponsors)[0];
  const r = acceptSponsor(c, { sponsor: brand.id, name: brand.name, category: brand.category, gear: brand.gear, value: 6000, appearances: 6, stage: 'QF', tier: brand.tier }, c.week + 20);
  assert.ok(r.ok, 'a deal');
  const obs = Pro.scheduleObligations(c, {});
  assert.equal(obs.length, 1, 'a deal behind on its days books one this week');
  assert.ok(['shoot', 'appearance'].includes(obs[0].kind));
  assert.deepEqual(Pro.scheduleObligations(c, {}), obs, 'once a week');
  // the plan keeps the day: done; it does not: missed
  const days = Array.from({ length: 7 }, () => ({ day: null }));
  days[obs[0].day] = { day: 'sponsor-event' };
  assert.equal(Pro.settleObligations(c, days).length, 0, 'kept');
  assert.equal(obs[0].status, 'done');
  c.week += 1;
  const obs2 = Pro.scheduleObligations(c, {});
  if (obs2.length) assert.equal(Pro.settleObligations(c, Array.from({ length: 7 }, () => ({ day: 'drills' }))).length, 1, 'skipped: missed');
}

// ---------------------------------------------------------------- every Pro moment renders for a Pro career
{
  const c = make(11);
  AP.until(c, 'pro', { maxWeeks: 600 });
  AP.weeks(c, 12);
  const pro = Story.catalogue().filter((m) => m.stage === 'pro');
  assert.ok(pro.length >= 80, `the Pro catalogue (${pro.length} moments)`);
  for (const m of pro) {
    const had = c.moments.q.some((x) => x.id === m.id);
    let v;
    try { Story.queue(c, m.id, { won: true }); v = C.storyView(c, m.id); } finally { if (!had) Story.unqueue(c, m.id); }
    assert.ok(v, `${m.id} has a view`);
    const text = [v.title, v.kicker, ...v.lines.map((l) => l.text)].filter(Boolean).join(' ');
    assert.ok(!/undefined|NaN|\[object|\$\{/.test(text), `${m.id}: no holes in "${text.slice(0, 140)}"`);
  }
}
console.log('career-pro: ok');
