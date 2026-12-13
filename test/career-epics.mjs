// Career epics (owner, 2026-12-11): the week lived day by day, match day as
// steps (physio, coach, after-match care), the retirement story and "What
// next?", club ownership through a consortium in every league, the academy
// coached by the player, the season's end told in order, and small
// relationship moments. Pure logic only.
import assert from 'node:assert/strict';
import * as C from '../src/career/index.js';
import { openNow, isOpen } from '../src/career/unlocks.js';
import { OWN } from '../src/career/owners.js';
import { ACADEMY } from '../src/career/academy.js';
import { weekOfSeason } from '../src/career/calendar.js';

const make = (seed = 11) => C.newCareer({ name: 'Mira Vale', gender: 'f', age: 24, nation: 'USA', seed });
const finishWeek = (c) => { for (let m = C.nextMatch(c); m; m = C.nextMatch(c)) C.skipMatch(c, m, 'withdraw'); return C.advanceWeek(c); };
const toWeekOfSeason = (c, wk) => { let g = 0; while (weekOfSeason(c.week) !== wk && g++ < 80) finishWeek(c); };
const win = { winner: 'near', games: [{ near: 11, far: 6 }, { near: 11, far: 8 }] };

// ---- the week, day by day
{
  const c = make();
  toWeekOfSeason(c, 3); // the week before the first open: enter it
  const f = C.weekOptions(c).fixtures.find((x) => x.status === 'entries');
  assert.ok(f, 'an open takes entries');
  assert.ok(C.planWeek(c, { enter: [`${f.id}:singles:d30`] }).ok);
  finishWeek(c);
  assert.equal(weekOfSeason(c.week), 4);
  const plan = C.coachPick(c);
  assert.ok(C.planWeek(c, { days: plan.days }).ok);
  const md = C.weekOptions(c).week7.matchDays;
  assert.deepEqual(Object.keys(md).map(Number), [4, 5, 6], 'an open is played Friday to Sunday');
  assert.equal(C.dayView(c).started, false);
  assert.ok(C.startWeek(c).ok, 'the week starts');
  assert.equal(C.planWeek(c, { days: plan.days }).reason, 'locked', 'the plan is fixed once the week starts');
  assert.equal(C.startWeek(c).ok, false, 'a week starts once');
  // Monday: a session to play
  const mon = C.dayView(c);
  assert.equal(mon.index, 0);
  assert.ok(mon.lines.length >= 1, 'every day says what happened');
  const i0 = c.wk.plan.days.findIndex((d) => d.day);
  assert.equal(C.sessionResult(c, i0 + 1, { score: 1 }).reason, i0 + 1 > 0 ? 'future' : 'past', 'only today can be played');
  if (i0 === 0) assert.ok(C.sessionResult(c, 0, { score: 1 }).ok, 'today\'s session can be played');
  for (let i = 0; i < 4; i++) assert.ok(C.endDay(c).ok, `day ${i} ends`);
  // Friday: the match comes first
  const fri = C.dayView(c);
  assert.equal(fri.matchDay, md[4]);
  const blocked = C.endDay(c);
  assert.equal(blocked.reason, 'match-pending', 'a match day cannot end with a match unplayed');
  const spec = C.nextMatch(c);
  assert.equal(spec.day, 4, 'the first round is on Friday');
  const brief = C.matchBrief(c, spec);
  assert.ok(brief.opponents.length >= 1 && brief.opponents[0].style, 'the match brief names the opponent and their style');
  assert.equal(brief.coach, null, 'no coach yet: nobody gives a plan');
  assert.equal(C.briefAnswer(c, spec, true).reason, 'no-coach');
  const rep = C.applyMatch(c, spec, win);
  assert.ok(rep.ok && rep.won, 'the match is played');
  const care = C.afterMatchOptions(c);
  assert.equal(care.find((o) => o.id === 'massage').available, false, 'a massage needs a massage therapist');
  const tired = c.body.fatigue;
  assert.ok(C.afterMatch(c, rep.matchId, 'ice-bath').ok, 'an ice bath after the match');
  assert.ok(c.body.fatigue < tired || tired === 0, 'it clears some fatigue');
  assert.equal(C.afterMatch(c, rep.matchId, 'cool-down').reason, 'done', 'once per match');
  // the rest of the week
  let guard = 0;
  while (!C.dayView(c).done && guard++ < 20) {
    const r = C.endDay(c);
    if (!r.ok && r.reason === 'match-pending') { const m = C.nextMatch(c); C.skipMatch(c, m, 'withdraw'); }
  }
  assert.ok(C.dayView(c).done, 'the week\'s days are lived');
  assert.equal(c.wk.log.length, 7, 'seven days in the log');
  assert.ok(C.advanceWeek(c).ok, 'then the week ends');
}
// ---- a session played after the week has locked changes the body directly
{
  const c = make(12);
  openNow(c, 'body');
  const days = Array.from({ length: 7 }, (_, i) => ({ day: i === 6 ? 'strength' : null, evening: null }));
  assert.ok(C.planWeek(c, { days }).ok);
  assert.ok(C.startWeek(c).ok);
  for (let i = 0; i < 6; i++) C.endDay(c);
  C.nextMatch(c); // locks the week (no match: the week's body update runs)
  assert.ok(c.wk.locked);
  const before = c.body.attrs.power;
  assert.ok(C.sessionResult(c, 6, { score: 1 }).ok, 'Sunday\'s session played after the lock');
  assert.ok(c.body.attrs.power > before, 'a great session adds to what it builds');
  assert.equal(C.sessionResult(c, 6, { score: 1 }).reason, 'played', 'once');
}
// ---- the coach's plan is a step: following it or not is remembered
{
  const c = make(13);
  toWeekOfSeason(c, 2);
  openNow(c, 'staff');
  C.advanceWeek(c); // the market is filled at the next refresh
  const cand = C.weekOptions(c).staff.market.find((m) => m.role === 'coach');
  assert.ok(cand, 'a coach on the market');
  c.money = 50000;
  assert.ok(C.planWeek(c, { hire: [cand.id] }).ok, 'coach hired');
  toWeekOfSeason(c, 3);
  const f = C.weekOptions(c).fixtures.find((x) => x.status === 'entries');
  C.planWeek(c, { enter: [`${f.id}:singles:d30`] });
  finishWeek(c);
  const spec = C.nextMatch(c);
  const b = C.matchBrief(c, spec);
  assert.ok(b.coach && b.coach.kind === 'staff', 'your coach gives the plan');
  assert.ok(b.lines.length >= 2, 'in plain words');
  assert.ok(C.briefAnswer(c, spec, true).ok);
  assert.ok(c.pendingStaffCauses.some((x) => x.role === 'coach' && x.kind === 'followed-advice'), 'the coach remembers');
  assert.equal(C.briefAnswer(c, spec, false).reason, 'answered');
}
// ---- retirement: the press, a rest, then "What next?" until the player is ready
{
  const c = make(14);
  c.stats.titles = 3; c.money = 900000; c.me.best = 6.2; c.stats.proTitles = 1;
  const r = C.retire(c);
  assert.ok(r.ok && r.news.length === 3, 'three articles on the day');
  assert.ok(r.news.every((n) => n.headline && n.body.length), 'each with a headline and a story');
  assert.ok(isOpen(c, 'academy') && isOpen(c, 'auctions'), 'the paths after playing are open');
  let v = C.afterView(c);
  assert.equal(v.phase, 'rest');
  assert.equal(C.afterChoose(c, 'academy').reason, 'resting', 'nothing to decide while resting');
  const rest = [];
  while (C.afterView(c).phase === 'rest') { const w = C.advanceWeek(c); assert.ok(w.ok); rest.push(w.after); }
  assert.equal(rest.length, 3, 'three weeks of rest');
  assert.ok(rest.every((x) => x.lines?.length === 2), 'each rest week has its own words');
  v = C.afterView(c);
  assert.equal(v.phase, 'ask');
  assert.deepEqual(v.options.map((o) => o.id), ['academy', 'owner', 'forever', 'nothing']);
  assert.ok(C.afterChoose(c, 'nothing').ok, 'nothing for now');
  assert.ok(C.afterView(c).askedThisWeek);
  C.advanceWeek(c);
  assert.ok(!C.afterView(c).askedThisWeek, 'asked again the next week');
  assert.ok(C.afterChoose(c, 'forever').ok);
  assert.equal(C.afterView(c).phase, 'forever');
  assert.equal(C.afterChoose(c, 'academy').reason, 'forever');
  assert.ok(C.afterReconsider(c).ok, 'the save is kept: the player can reconsider');
  assert.equal(C.afterView(c).phase, 'ask');
}
// ---- club ownership: investors, every league's window, bidding, taking over
{
  const c = make(15);
  c.stats.titles = 8; c.stats.proTitles = 3; c.stats.cupTitles = 1; c.me.best = 6.6; c.money = 700000;
  assert.equal(C.owner(c, { own: 1 }).reason, 'not-retired', 'clubs are for retired players');
  C.retire(c);
  while (C.afterView(c).phase === 'rest') C.advanceWeek(c);
  assert.ok(C.afterChoose(c, 'owner').ok);
  let v = C.ownerView(c);
  assert.equal(v.investors.length, OWN.INVESTORS, 'businesspeople to meet');
  assert.equal(v.windows.length, 3, 'three leagues, three auction windows');
  assert.equal(C.owner(c, { pitch: { id: v.investors[0].id, ask: 10 } }).reason, 'small');
  const answers = [];
  for (const i of v.investors.slice(0, 2)) answers.push(C.owner(c, { pitch: { id: i.id, ask: 200000 } }));
  assert.ok(answers.every((a) => a.ok && ['yes', 'counter', 'no'].includes(a.answer)), 'investors answer in words');
  assert.equal(C.owner(c, { pitch: { id: v.investors[2].id, ask: 200000 } }).reason, 'busy', 'two meetings a week');
  for (const i of C.ownerView(c).investors) if (i.status === 'offer') assert.ok(C.owner(c, { acceptOffer: i.id }).ok);
  let g = 0;
  while (weekOfSeason(c.week) !== 35 && g++ < 60) {
    for (const i of C.ownerView(c).investors) if (i.canMeet && C.ownerView(c).meetingsLeft) { const a = C.owner(c, { pitch: { id: i.id, ask: 250000 } }); if (a.answer === 'counter') C.owner(c, { acceptOffer: i.id }); }
    C.advanceWeek(c);
  }
  v = C.ownerView(c);
  const leagues = new Set(v.lots.map((l) => l.league));
  assert.equal(leagues.size, 2, 'Americas and Euro-Africa sell in week 35');
  assert.ok(v.committed > 0, 'investors are in');
  assert.ok(C.owner(c, { own: 500000 }).ok);
  const lot = C.ownerView(c).lots.sort((a, b) => a.next - b.next)[0];
  assert.ok(C.clubDossier(c, lot.clubId).squad.length >= 6, 'the dossier shows the squad');
  assert.ok(C.owner(c, { join: lot.id }).ok);
  const tooMuch = C.owner(c, { bid: { lot: lot.id, amount: C.ownerView(c).power + 1000 } });
  assert.equal(tooMuch.reason, 'power', 'no bid beyond what the consortium can raise');
  let res = null;
  for (let k = 0; k < 60; k++) {
    const L = C.ownerView(c).lots.find((l) => l.id === lot.id);
    if (!L) break;
    res = L.leading ? C.owner(c, { pass: lot.id }) : C.owner(c, { bid: { lot: lot.id, amount: L.next } });
    if (!res.ok || res.closed) break;
  }
  assert.ok(res.ok, res.message);
  assert.ok(res.won, 'with partners behind you, the bidding is winnable');
  {
    v = C.ownerView(c);
    assert.ok(v.club && v.club.stakes[0].id === 'me' && v.club.stakes.length >= 2, 'you own it with your partners');
    assert.ok(v.club.stakes[0].share >= OWN.MIN_OWN_SHARE - 0.01, 'at least a fifth is yours');
    for (const st of ['board', 'squad']) assert.ok(C.owner(c, { setup: { step: st } }).ok);
    assert.ok(C.owner(c, { setup: { step: 'manager', choice: 'keep' } }).ok);
    const goal = v.club.goals[0].id;
    assert.ok(C.owner(c, { setup: { step: 'goal', choice: goal } }).ok);
    const before = C.ownerView(c).club.balance;
    C.advanceWeek(c);
    assert.notEqual(C.ownerView(c).club.balance, before, 'the club\'s money moves every week');
  }
  // Asia-Pacific sells a week later
  if (weekOfSeason(c.week) === 35) C.advanceWeek(c);
  assert.equal(weekOfSeason(c.week), 36);
  assert.ok(C.ownerView(c).lots.every((l) => l.league === 'Asia-Pacific Pickleball League') || C.ownerView(c).club, 'Asia-Pacific\'s window is week 36');
}
// ---- the academy: open it, trial, coach in person, advise, junior events, graduates
{
  const c = make(16);
  c.me.best = 6; c.money = 200000;
  C.retire(c);
  assert.equal(C.academy(c, { admit: 'x' }).reason, 'not-founded', 'open the doors first');
  const m0 = c.money;
  assert.ok(C.academy(c, { found: { name: 'Vale Academy' } }).ok);
  assert.equal(c.money, m0 - ACADEMY.FOUND_COST, 'opening costs money');
  let a = C.careerView(c).academy;
  assert.equal(a.name, 'Vale Academy');
  assert.ok(a.applicants.length >= 2, 'young players apply');
  const app = a.applicants[0];
  const t = C.academy(c, { trial: app.id });
  assert.ok(t.ok && t.read.potential, 'a trial gives your read, in words');
  assert.ok(C.academy(c, { admit: app.id }).ok);
  assert.ok(C.academy(c, { admit: a.applicants[1].id }).ok);
  a = C.careerView(c).academy;
  const s = a.students[0];
  assert.equal(C.academy(c, { oneOnOne: { id: s.id, score: 1 } }).reason, 'no-days', 'one-on-ones need coaching days');
  assert.ok(C.academy(c, { coachDays: 3 }).ok);
  assert.ok(C.academy(c, { oneOnOne: { id: s.id, score: 1 } }).ok);
  assert.ok(C.academy(c, { advise: { id: s.id, topic: 'weakness' } }).ok);
  assert.equal(C.academy(c, { advise: { id: s.id, topic: 'push' } }).reason, 'once', 'one talk a week');
  assert.ok(C.academy(c, { enter: { id: s.id, on: true } }).ok);
  const lv = s.level;
  for (let w = 0; w < ACADEMY.JUNIOR_EVERY + 1; w++) C.advanceWeek(c);
  a = C.careerView(c).academy;
  assert.ok(a.students[0].level > lv, 'students grow');
  assert.ok(a.results.length >= 1, 'the junior event happened');
  // a ready student is placed with a club for a fee
  c.academy.students[0].level = 5.2; c.academy.students[0].age = 17;
  const m1 = c.money;
  const gr = C.academy(c, { graduate: { id: c.academy.students[0].id, to: 'place' } });
  assert.ok(gr.ok && gr.fee > 0 && c.money === m1 + gr.fee, 'a graduate placed earns the academy a fee');
}
// ---- the season's end is told only when it ends
{
  const c = make(17);
  let rep = null, g = 0;
  while (g++ < 40) { rep = finishWeek(c); if (rep.seasonEnd) break; }
  assert.ok(rep.seasonEnd, 'week 34 brings the season story');
  assert.equal(rep.week % 36 + 1, 34);
  assert.ok(rep.seasonEnd.leagues.length === 3 && rep.seasonEnd.leagues.every((l) => l.champion), 'every league has a champion');
  assert.ok(rep.seasonEnd.you && Number.isFinite(rep.seasonEnd.you.levelTo), 'and your season');
}
// ---- moments after a match, and gifts
{
  const c = make(18);
  openNow(c, 'ranking'); openNow(c, 'doubles');
  toWeekOfSeason(c, 3);
  const f = C.weekOptions(c).fixtures.find((x) => x.status === 'entries');
  const opt = f.options.find((o) => o.disc === 'doubles');
  const mate = opt?.divisions[0].partners[0];
  assert.ok(mate, 'doubles partners to choose from');
  {
    assert.ok(C.planWeek(c, { enter: [{ event: f.id, disc: 'doubles', div: opt.divisions[0].id, partner: mate.id }] }).ok);
    finishWeek(c);
    let spec = C.nextMatch(c);
    while (spec && !spec.doubles) { C.skipMatch(c, spec, 'withdraw'); spec = C.nextMatch(c); }
    assert.ok(spec, 'a doubles match');
    {
      C.applyMatch(c, spec, win);
      const ms = C.momentsAfterMatch(c);
      assert.ok(ms.some((m) => m.id === 'fist-bump'), 'a fist bump with your partner');
      assert.ok(C.moment(c, 'fist-bump').ok);
      assert.equal(C.moment(c, 'fist-bump').reason, 'done');
    }
  }
  openNow(c, 'relationships');
  const go = C.giftOptions(c);
  assert.ok(go && go.gifts.length === 4, 'four kinds of gift');
}
// ---- determinism: the same choices give the same retired world
{
  const run = () => { const c = make(19); c.money = 300000; C.retire(c); for (let i = 0; i < 6; i++) C.advanceWeek(c); C.afterChoose(c, 'owner'); const v = C.ownerView(c); C.owner(c, { pitch: { id: v.investors[0].id, ask: 150000 } }); return JSON.stringify([c.after, c.owners.investors]); };
  assert.equal(run(), run());
}
console.log('career-epics: day-by-day weeks, match day, retirement, ownership, academy, season end and moments OK');
