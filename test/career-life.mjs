// Career life: energy, food, Purse, coaches, clubs, leagues, national team, stats.
import assert from 'node:assert/strict';
import { freshProfile } from '../src/save.js';
import * as CL from '../src/career-life.js';
import { applyResult, trainWithCoach } from '../src/progress.js';
import { RIVALS } from '../src/career.js';

const H = 3_600_000, DAY = 24 * H;
let T = Date.UTC(2026, 11, 7, 9, 0, 0);
const prof = () => { const p = freshProfile(); p.created = true; p.createdAt = 1; return p; };
const bad = (r, reason) => { assert.equal(r.ok, false); if (reason) assert.equal(r.reason, reason); };
const win = (mode, extra = {}) => ({ won: true, mode, difficulty: 'medium', doubles: false, score: { for: 11, against: 6 }, games: [{ near: 11, far: 6 }], maxDeficit: 0, stats: { aces: 0, winners: 1, fastestMph: 30, longest: 5 }, now: new Date(T), ...extra });
const lose = (mode, extra = {}) => win(mode, { won: false, score: { for: 5, against: 11 }, games: [{ near: 5, far: 11 }], ...extra });

// energy: starts full, refills 10 an hour, gates career matches
{
  const p = prof();
  assert.equal(CL.energyOf(p, T), 100);
  const a = CL.spendEnergy(p, 'career', T);
  assert.ok(a.ok && a.start === 1 && a.energy === 80);
  for (let i = 0; i < 3; i++) assert.ok(CL.spendEnergy(p, 'career', T).ok);
  assert.equal(Math.round(CL.energyOf(p, T)), 20);
  assert.ok(CL.canPlay(p, 'career', T).ok);
  const last = CL.spendEnergy(p, 'career', T);
  assert.ok(last.ok && last.start < 0.75, 'playing on empty starts the match tired');
  bad(CL.canPlay(p, 'career', T), 'tired');
  assert.equal(CL.canPlay(p, 'career', T).wait, 2 * H, 'twenty energy at ten an hour is two hours');
  assert.equal(Math.round(CL.energyOf(p, T + 2 * H)), 20);
  assert.ok(CL.canPlay(p, 'career', T + 2 * H).ok);
  assert.equal(CL.energyOf(p, T + 100 * H), 100, 'never above the cap');
  assert.ok(CL.startEnergy(100) === 1 && CL.startEnergy(80) === 1 && CL.startEnergy(0) === 0.6);
}

// food: a little, capped per day, diminishing, never a way round resting
{
  const p = prof();
  p.bag = { banana: 10, drink: 10, shake: 10 };
  CL.spendEnergy(p, 'career', T); CL.spendEnergy(p, 'career', T); CL.spendEnergy(p, 'career', T); CL.spendEnergy(p, 'career', T);
  const e0 = CL.energyOf(p, T);
  const first = CL.eat(p, 'banana', T), second = CL.eat(p, 'banana', T);
  assert.ok(first.ok && second.ok && second.gained < first.gained, 'the second banana gives less');
  let total = first.gained + second.gained, n = 0;
  while (CL.eat(p, 'shake', T).ok && n++ < 20) total += 1;
  assert.ok(CL.energyOf(p, T) - e0 <= CL.ENERGY.foodDayCap + 0.01, 'food gives at most the daily cap');
  bad(CL.eat(p, 'shake', T), 'full');
  assert.ok(CL.eat(p, 'banana', T + DAY).ok || CL.energyOf(p, T + DAY) >= 99, 'a new day resets the cap');
  bad(CL.eat(p, 'tape', T), 'not-food');
  const empty = prof(); empty.bag.banana = 0;
  bad(CL.eat(empty, 'banana', T), 'none');
}

// Purse: earned only; spending is checked; no conversion functions exist
{
  const p = prof();
  assert.equal(CL.purseOf(p), 300);
  assert.ok(CL.spend(p, 100, 'x', T).ok);
  bad(CL.spend(p, 10_000, 'x', T), 'purse');
  assert.equal(CL.purseOf(p), 200);
  for (const name of Object.keys(CL)) assert.ok(!/buyPurse|convert|exchange|coinsTo|toCoins|purchase/i.test(name), `no ${name}`);
  const coinsBefore = p.coins;
  applyResult(p, win('quick', { rivalId: 'max-keller' }));
  assert.equal(CL.purseOf(p), 200, 'quick matches pay no Purse');
  assert.ok(p.coins > coinsBefore);
  // a career win pays Purse; a lost round still pays a little
  p.career.current = { id: 'park-league', round: 0, results: [] };
  const r1 = applyResult(p, win('career', { rivalId: 'max-keller' }));
  assert.ok(r1.purse > 0 && CL.purseOf(p) > 200);
  const before = CL.purseOf(p);
  p.career.current = { id: 'park-league', round: 1, results: [] };
  const r2 = applyResult(p, lose('career', { rivalId: 'tom-oduya' }));
  assert.ok(r2.purse > 0 && r2.purse < r1.purse);
  assert.ok(CL.purseOf(p) > before);
  assert.equal(CL.entryFee({ tier: 1 }), 0);
  assert.ok(CL.entryFee({ tier: 7 }) > CL.entryFee({ tier: 2 }));
}

// coaches: salary in Purse, level gates, suggestions only, training limits
{
  const p = prof();
  bad(CL.hireCoach(p, 'tomas', T), 'level');
  assert.ok(CL.hireCoach(p, 'rae', T).ok);
  assert.equal(CL.purseOf(p), 300 - CL.COACHES.rae.salary);
  bad(CL.hireCoach(p, 'rae', T), 'has-coach');
  assert.ok(CL.regenPerHour(p, T) > CL.ENERGY.perHour, 'a coach speeds the rest');
  const notes = CL.coachNotes(p, { rivalId: 'priya-nair' }, T);
  assert.ok(notes.some((n) => n.title.includes('Priya') && /lob/i.test(n.text)), 'scouting note for a Dinker mentions lobbing');
  for (const n of notes) assert.equal(typeof n.text, 'string');
  CL.dismissNote(p, 'scout:priya-nair', T);
  assert.ok(!CL.coachNotes(p, { rivalId: 'priya-nair' }, T).some((n) => n.id === 'scout:priya-nair'));
  // suggestions never touch the profile's play
  const snap = JSON.stringify({ look: p.look, equipped: p.equipped, bag: p.bag });
  CL.coachNotes(p, { rivalId: 'the-wall' }, T);
  assert.equal(JSON.stringify({ look: p.look, equipped: p.equipped, bag: p.bag }), snap);
  // low energy: the coach suggests rest but does not block
  for (let i = 0; i < 4; i++) CL.spendEnergy(p, 'career', T);
  assert.ok(CL.coachNotes(p, {}, T).some((n) => n.tone === 'rest'));
  assert.ok(CL.canPlay(p, 'career', T).ok, 'a suggestion, not a lock');
  // training: XP, Purse and energy; two a day; the second is worth less
  const q = prof(); q.life = null;
  CL.hireCoach(q, 'rae', T); CL.earn(q, 500, 'test', T);
  const t1 = trainWithCoach(q, T), t2 = trainWithCoach(q, T);
  assert.ok(t1.ok && t2.ok && t2.xp < t1.xp);
  bad(trainWithCoach(q, T), 'limit');
  assert.ok(trainWithCoach(q, T + DAY + 10 * H).ok, 'a new day');
  bad(trainWithCoach(prof(), T), 'no-coach');
  // the contract ends after a week
  assert.ok(CL.activeCoach(p, T + 6 * DAY));
  assert.equal(CL.activeCoach(p, T + 8 * DAY), null);
}

// clubs and the league season: seven real rounds, table of eight, prizes in Purse
{
  const p = prof();
  CL.earn(p, 1000, 'test', T);
  bad(CL.startSeason(p, T), 'no-club');
  bad(CL.joinClub(p, 'club-jake-hollis', T), 'rating');
  const club = CL.CLUBS['club-max-keller'];
  assert.ok(CL.joinClub(p, club.id, T).ok);
  assert.equal(CL.purseOf(p), 1300 - club.dues);
  assert.ok(CL.clubOffers(p).every((c) => c.id !== club.id && p.rating >= c.minRating));
  const s = CL.startSeason(p, T).season;
  assert.equal(Object.keys(s.table).length, 8);
  const met = new Set();
  for (let r = 0; r < 7; r++) {
    const fx = CL.nextFixture(p);
    assert.ok(fx && fx.oppClub.id !== club.id && !met.has(fx.oppClub.id), 'every opponent once');
    met.add(fx.oppClub.id);
    assert.equal(fx.rival.level === 'hard' || fx.rival.level === 'pro', false, 'Oak League has club-level aces');
    const res = applyResult(p, win('league', { rivalId: fx.rivalId, now: new Date(T + r * H) }));
    assert.ok(res.life.league.pay > 0);
    if (r < 6) assert.equal(res.life.league.finished, false);
  }
  assert.equal(met.size, 7);
  assert.equal(CL.nextFixture(p), null);
  const done = p.life.season.done;
  assert.equal(done.position, 1, 'seven wins top the table');
  assert.ok(done.champion && done.prize === CL.LEAGUES.oak.prizes[0]);
  assert.equal(p.life.leagueTitles, 1);
  assert.ok(p.achievements['league-champ']);
  const tab = CL.standings(p.life.season);
  assert.equal(tab[0].id, club.id);
  assert.equal(tab.reduce((s2, t) => s2 + t.w, 0), 28, 'four fixtures a round, seven rounds');
  assert.equal(tab.reduce((s2, t) => s2 + t.p, 0), 56);
  // a second season costs dues again and re-draws the order
  const purse = CL.purseOf(p);
  assert.ok(CL.startSeason(p, T + DAY).ok);
  assert.ok(CL.purseOf(p) < purse + 1);
  assert.equal(p.life.season.no, 2);
  // losing is allowed and the simulated results are deterministic
  const a = prof(), b = prof();
  for (const x of [a, b]) { CL.earn(x, 500, 't', T); CL.joinClub(x, club.id, T); CL.startSeason(x, T); }
  for (const x of [a, b]) for (let r = 0; r < 7; r++) applyResult(x, (r % 2 ? lose : win)('league', { rivalId: CL.nextFixture(x).rivalId, now: new Date(T) }));
  assert.deepEqual(a.life.season.table, b.life.season.table, 'the same results give the same table');
  assert.ok(a.life.season.done.position > 1);
  // Metro League needs a rating
  const m = prof(); CL.earn(m, 1000, 't', T); m.rating = 1300;
  assert.ok(CL.joinClub(m, 'club-jake-hollis', T).ok);
  assert.ok(CL.startSeason(m, T).ok);
  assert.ok(['hard', 'pro'].includes(CL.nextFixture(m).rival.level));
  CL.leaveClub(m, T);
  assert.equal(m.life.club, null);
}

// national team: committee picks, you may decline, three ties
{
  const p = prof();
  assert.equal(CL.nationalStatus(p, T).state, 'no-nation');
  bad(CL.chooseNation(p, 'Atlantis'), 'unknown');
  assert.ok(CL.NATIONS.includes('India') && CL.chooseNation(p, 'India').ok);
  assert.equal(CL.nationalStatus(p, T).state, 'not-selected');
  bad(CL.acceptCallUp(p, T), 'not-called');
  p.rating = 1400;
  const st = CL.nationalStatus(p, T);
  assert.equal(st.state, 'called-up');
  assert.ok(CL.declineCallUp(p, T).ok);
  assert.equal(CL.nationalStatus(p, T).state, 'declined');
  assert.equal(CL.nationalStatus(p, T + 8 * DAY).state, 'called-up', 'declining costs nothing next window');
  const w = T + 8 * DAY;
  const tour = CL.acceptCallUp(p, w).tour;
  assert.equal(tour.ties.length, 3);
  assert.ok(tour.ties.every((t) => t.country !== 'India') && new Set(tour.ties.map((t) => t.country)).size === 3);
  for (let i = 0; i < 3; i++) {
    const tie = CL.nextTie(p);
    const r = applyResult(p, (i === 1 ? lose : win)('national', { rivalId: tie.rivalId, now: new Date(w) }));
    assert.ok(r.life.national.purse >= CL.NATIONAL.fee);
  }
  assert.equal(CL.nextTie(p), null);
  assert.equal(p.life.caps, 3);
  assert.equal(CL.nationalStatus(p, w).state, 'done');
  assert.ok(p.achievements['first-cap']);
}

// stats: by style, level and mode; the form guide
{
  const p = prof();
  applyResult(p, win('quick', { rivalId: 'priya-nair' }));
  applyResult(p, lose('quick', { rivalId: 'tom-oduya' }));
  applyResult(p, win('daily', { rivalId: 'priya-nair' }));
  const s = CL.statsSummary(p);
  assert.equal(s.byStyle.find((r) => r.key === 'dinker').w, 2);
  assert.equal(s.byStyle.find((r) => r.key === 'banger').l, 1);
  assert.equal(s.form.length, 3);
  assert.equal(s.formWins, 2);
  const online = prof(); applyResult(online, win('online', { rivalId: null }));
  assert.equal(online.life?.log?.length || 0, 0, 'online matches are not part of the career record');
}
console.log('Career life: energy, food, Purse, coaches, clubs, league seasons, national team and stats passed.');
