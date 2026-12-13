// Career core paths: the national team is decline-only, injuries become
// public only by a forfeit, a withdrawal or the media (a niggle never),
// management's final say on an injured player, money never below zero,
// plan validation, stale results, analysts, doubles partners and retiring.
import assert from 'node:assert/strict';
import * as C from '../src/career/index.js';
import { openNow, isOpen } from '../src/career/unlocks.js';
import { simMatch } from '../src/career/sim.js';
import { managementCall, joinClub } from '../src/career/clubs.js';
import { recordsForPlayer, TOUR } from '../src/career/tour.js';
import { summarize } from '../src/match-record.js';
import { addInjury } from '../src/career/body.js';
import * as Life from '../src/career/life-adapter.js';

const T = { bhErr: 1, fhErr: 1, lowErr: 1, highErr: 1, lobDefense: 1, pace: 1, stamina: 1, nerves: 1 };
const make = (seed, extra = {}) => C.newCareer({ name: 'Ada Quill', gender: 'f', age: 23, nation: 'NGA', seed, ...extra });
function result(spec, level, { forfeit = false, seed = 1 } = {}) {
  const near = [{ id: 'me', name: 'me', level, style: 'allround', traits: T, injuries: [] }, ...(spec.bots.near1 ? [{ ...spec.bots.near1, injuries: [] }] : [])];
  const r = simMatch({ seed: spec.seed + seed, format: spec.format, doubles: spec.doubles, a: near, b: spec.bots.far.map((b) => ({ ...b, injuries: [] })), full: true });
  const rec = r.record;
  if (forfeit) { rec.games = rec.games.slice(0, 1); rec.forfeit = 'near'; rec.winner = 'far'; }
  return { winner: rec.winner, games: rec.games, forfeit: rec.forfeit, record: rec };
}
const toWeek = (c, week) => { while (c.week < week) { for (let m = C.nextMatch(c); m; m = C.nextMatch(c)) C.skipMatch(c, m, 'withdraw'); assert.ok(C.advanceWeek(c).ok); } };
const injure = (c, region, grade) => { c.body = addInjury(c.body, { region, grade }, 7).body; };

// ---------------------------------------------------------------- national: decline only
{
  const c = make(11);
  openNow(c, 'ranking'); openNow(c, 'national');
  c.me.level = 7.4; // test set-up: the best player of the nation
  assert.ok(!Object.keys(C).some((k) => /leave|quit|resign/i.test(k)), 'there is no way to leave the national team');
  toWeek(c, 5); // the call-up week for the first window (week 7 of the season)
  const o = C.weekOptions(c);
  const nat = o.fixtures.find((f) => f.kind === 'national');
  assert.ok(nat && nat.selected && nat.declinable, 'the committee picked the athlete');
  assert.equal(C.planWeek(c, { withdraw: ['s1-n2'] }).ok, false, 'cannot decline a tour you are not named for');
  const d = C.planWeek(c, { withdraw: [nat.id] });
  assert.ok(d.ok, 'declining availability for a tour is allowed');
  assert.ok(!c.national.squads.w0.NGA.f.includes('me') && c.national.squads.w0.NGA.f.length === 4, 'the next player takes the place');
  assert.equal(C.planWeek(c, { withdraw: [nat.id] }).ok, false, 'declined once is enough');
  toWeek(c, 13); // the next call-up
  assert.ok(c.national.squads.w1.NGA.f.includes('me'), 'declining is not held against the athlete');
  toWeek(c, 14);
  const m = C.nextMatch(c);
  assert.ok(m && m.type === 'national' && m.controls === 'pro' && m.format.bestOf === 3, 'national matches use Pro controls');
  assert.ok(m.bots.far.every((b) => b.gamePlan), 'national analysts brief the opponents');
  assert.ok(C.applyMatch(c, m, result(m, 7.4)).ok);
  assert.equal(c.me.caps, 1, 'a cap for a national rubber');
}

// ---------------------------------------------------------------- injuries: public only by forfeit, withdrawal, media
{
  const c = make(12);
  const o = C.weekOptions(c);
  const open = o.fixtures.find((f) => f.status === 'entries');
  assert.ok(C.planWeek(c, { enter: [open.id] }).ok, 'entered the first open');
  toWeek(c, open.week);
  injure(c, 'calf', 'niggle');
  assert.equal(Life.publicizeInjuries(c, 'media').length, 0, 'a niggle is never announced');
  injure(c, 'ankle', 'moderate');
  assert.equal(Life.publicInjuriesOf(c).length, 0, 'a new injury is private');
  assert.equal(Life.publicizeInjuries(c, 'gossip').length, 0, 'no other way makes it public');
  const m = C.nextMatch(c);
  const rep = C.skipMatch(c, m, 'injury');
  assert.ok(rep.ok && rep.walkover && rep.publicInjuries.length === 1, 'an injury withdrawal makes the injury known');
  assert.deepEqual(Life.publicInjuriesOf(c).map((i) => i.source), ['withdrawal']);
  assert.equal(C.nextMatch(c), null, 'ruled out of the rest of the open');

  const f = make(13);
  const fo = C.weekOptions(f).fixtures.find((x) => x.status === 'entries');
  C.planWeek(f, { enter: [fo.id] });
  toWeek(f, fo.week);
  injure(f, 'hamstring', 'minor');
  const fm = C.nextMatch(f);
  const before = f.me.level;
  const fr = C.applyMatch(f, fm, result(fm, 3.5, { forfeit: true }));
  assert.ok(fr.ok && fr.forfeit === 'near' && !fr.won, 'a forfeit counts as a loss');
  assert.ok(Life.publicInjuriesOf(f).some((i) => i.source === 'forfeit' && i.region === 'hamstring'), 'a forfeit makes the injury known');
  const full = (TOUR.LEVEL_K_MAX) * (fr.level.actual - fr.level.expected);
  assert.ok(Math.abs(fr.level.delta - full * TOUR.FORFEIT_WEIGHT) < 0.02 && f.me.level !== before, `a forfeit moves Level at half weight (${fr.level.delta} v ${full.toFixed(3)})`);
  // the opponents' analyst now sees it
  const pub = Life.publicInjuriesOf(f).map((i) => i.region);
  const report = Life.scout(f.records, { id: 'me', injuries: Life.publicInjuriesOf(f) }, () => 0.5);
  assert.ok(report.lines.some((l) => pub.includes(l.region)), 'public injuries reach the opponents\' analyst');
}

// ---------------------------------------------------------------- management has the final say
{
  const c = make(14);
  injure(c, 'knee', 'moderate');
  const cert = Life.assess(c).certificate;
  assert.equal(cert, 'unfit', 'a fresh moderate injury: unfit');
  const rng = () => 0.5;
  assert.equal(managementCall(c, { style: 'cautious' }, true, rng).play, false, 'a cautious manager follows the physio');
  const wn = managementCall(c, { style: 'win-now' }, true, rng);
  assert.ok(wn.play && wn.overruled === 'played-unfit', 'a win-now manager overrules the physio in a big match');
  assert.equal(managementCall(c, { style: 'win-now' }, false, rng).play, false, 'but not in an ordinary one');
  const club = Object.values(c.world.clubs).find((x) => x.division === 1);
  assert.ok(joinClub(c, club.id, { pay: 200, until: 1 }, () => 0.5).ok, 'joined a club');
  Life.noteSelection(c, { you: 'picked', overruled: 'played-unfit' });
  const rel = c.people.rel[club.staff.manager];
  assert.ok(rel && rel.causes.some((x) => x.kind === 'played-unfit'), 'being overruled is recorded with the manager');
}

// ---------------------------------------------------------------- money, validation, stale results
{
  const c = make(15);
  assert.equal(C.planWeek(c, { day: ['not-a-thing'] }).reason, 'day', 'unknown activities are refused');
  assert.equal(C.planWeek(c, { day: ['rest', 'rest', 'rest'] }).reason, 'too-many', 'two daytime activities at most');
  assert.equal(C.planWeek(c, { evening: 'party' }).reason, 'evening', 'nightlife is not open at the start');
  const o = C.weekOptions(c);
  const open = o.fixtures.find((f) => f.status === 'entries');
  assert.equal(C.planWeek(c, { enter: [`${open.id}:doubles`] }).ok, false, 'doubles are not open at the start');
  assert.equal(C.planWeek(c, { enter: [`${open.id}:singles:pro`] }).ok, false, 'the Pro division is not open at the start');
  c.money = 10;
  const poor = C.planWeek(c, { enter: [open.id] });
  assert.ok(!poor.ok && poor.results[0].reason === 'money' && c.money === 10, 'an entry you cannot afford is refused and nothing is taken');
  c.money = 1500;
  C.planWeek(c, { enter: [open.id] });
  toWeek(c, open.week);
  const m = C.nextMatch(c);
  assert.equal(C.applyMatch(c, { ...m, id: 'nope' }, result(m, 4)).reason, 'stale', 'a result for another match is refused');
  assert.equal(C.applyMatch(c, m, { games: [] }).reason, 'bad-result', 'a result needs a winner');
  assert.equal(C.advanceWeek(c).reason, 'match-pending', 'the week waits for the athlete\'s match');
  assert.equal(C.planWeek(c, { day: ['rest'] }).reason, 'locked', 'the week has started');
  assert.ok(C.applyMatch(c, m, result(m, 4)).ok);
  c.money = 0;
  for (let i = 0; i < 3; i++) { for (let x = C.nextMatch(c); x; x = C.nextMatch(c)) C.skipMatch(c, x, 'withdraw'); assert.ok(C.advanceWeek(c).ok); assert.ok(c.money >= 0, 'money never below zero'); }
}

// ---------------------------------------------------------------- data for analysts, doubles partners, retiring
{
  const c = make(16);
  const npc = Object.values(c.world.players).find((p) => p.level > 5);
  const recs = recordsForPlayer(c, npc.id, 3);
  assert.ok(recs.length >= 1, 'any player can be scouted from matches played on the computer');
  for (const r of recs) {
    const side = r.sides.near.some((s) => s.id === npc.id) ? 'near' : 'far';
    assert.ok(summarize(r, side).shots > 0, 'synthetic records read like real ones');
  }
  openNow(c, 'ranking'); openNow(c, 'doubles');
  const o = C.weekOptions(c);
  const open = o.fixtures.find((f) => f.status === 'entries');
  const dbl = open.options.find((x) => x.disc === 'doubles');
  const mate = dbl.divisions[0].partners[0];
  assert.ok(mate, 'willing partners are offered');
  assert.ok(C.planWeek(c, { enter: [{ event: open.id, disc: 'doubles', div: dbl.divisions[0].id, partner: mate.id }] }).ok, 'entered doubles with a chosen partner');
  toWeek(c, open.week);
  let m = C.nextMatch(c);
  while (m && !m.doubles) { C.applyMatch(c, m, result(m, 3.5)); m = C.nextMatch(c); }
  assert.ok(m && m.bots.near1.id === mate.id && Number.isFinite(m.bots.near1.chemistry), 'the partner bot plays with its chemistry');
  assert.ok(C.applyMatch(c, m, result(m, 3.5)).ok);
  assert.equal(c.partnerHistory[mate.id], 1, 'matches together are remembered');
  const r = C.retire(c);
  assert.ok(r.ok && r.summary.matches >= 1 && Number.isFinite(r.summary.prizeMoney), 'retiring gives a career summary');
  assert.ok(isOpen(c, 'academy') && c.unlocks.order.indexOf('academy') < (c.unlocks.order.indexOf('auctions') === -1 ? 99 : c.unlocks.order.indexOf('auctions')), 'a retired player can start an academy');
  assert.ok(isOpen(c, 'auctions') && c.unlocks.order.indexOf('academy') < c.unlocks.order.indexOf('auctions'), 'and watch the club auctions, academy first');
  const ao = C.careerView(c).academy;
  assert.ok(ao && Array.isArray(ao.students), 'the academy slice exists');
  const focus = C.planWeek(c, { academy: { focus: 'balanced' } });
  assert.ok(focus.ok, `the academy is still run after retiring (${focus.message || ''})`);
  assert.equal(C.nextMatch(c), null, 'no more matches');
  assert.equal(C.planWeek(c, { day: ['rest'] }).reason, 'retired');
  assert.ok(C.advanceWeek(c).ok, 'the world goes on');
}

console.log('Career core path tests passed.');
