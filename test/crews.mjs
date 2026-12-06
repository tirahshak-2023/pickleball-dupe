// Crews: join policies, roles, leave/remove, treasury rules, scheduling windows, follow.
import assert from 'node:assert/strict';
import { CrewService, LIMITS, friendCode } from '../src/crew-service.js';

let t = Date.UTC(2026, 11, 7, 9, 0, 0);
const H = 3_600_000;
const svc = new CrewService(undefined, { now: () => t });
const mk = (id, name, level = 5) => { assert.ok(svc.upsertPlayer(id, { name, level }).ok); return id; };
const A = mk('paaaaaaaa1', 'Ava'), B = mk('pbbbbbbbb2', 'Ben'), C = mk('pcccccccc3', 'Cai'), D = mk('pdddddddd4', 'Dee'), E = mk('peeeeeeee5', 'Eli', 1);
const bad = (r, reason) => { assert.equal(r.ok, false, `expected failure ${reason}`); if (reason) assert.equal(r.reason, reason); };

// create: founder holds Captain, Coach and Treasurer
const made = svc.create(A, { name: 'Oak Hollow Aces', tag: 'oha', policy: 'request' });
assert.ok(made.ok);
const crew = made.crew;
assert.deepEqual(svc.rolesOf(crew, A), ['captain', 'coach', 'treasurer']);
bad(svc.create(B, { name: 'Oak Hollow Aces', tag: 'x1' }), 'taken');
bad(svc.create(A, { name: 'Another', tag: 'an' }), 'in-crew');
assert.equal(friendCode(A), 'P-AAAAAA');

// join by request: needs the Captain; a plain member cannot decide
let r = svc.join(B, crew.id);
assert.ok(r.ok && r.requested && !r.joined);
bad(svc.decideRequest(B, crew.id, B, true), 'not-member');
assert.ok(svc.decideRequest(A, crew.id, B, true).joined);
assert.equal(svc.crewOf(B).id, crew.id);
// open policy
assert.ok(svc.setPolicy(A, crew.id, 'open').ok);
bad(svc.setPolicy(B, crew.id, 'open'), 'no-permission');
assert.ok(svc.join(C, crew.id).joined);
// level gate
assert.ok(svc.setPolicy(A, crew.id, 'open', 3).ok);
bad(svc.join(E, crew.id), 'level');
// invite only
assert.ok(svc.setPolicy(A, crew.id, 'invite', 1).ok);
bad(svc.join(D, crew.id), 'invite-only');
bad(svc.invite(B, crew.id, D), 'no-permission');
assert.ok(svc.invite(A, crew.id, D).ok);
assert.equal(svc.invitesFor(D).length, 1);
assert.ok(svc.join(D, crew.id).joined, 'an invited player can join');
assert.equal(crew.members.length, 4);

// roles: several at once, Captain moves, only the Captain assigns
bad(svc.setRole(B, crew.id, B, 'coach', true), 'no-permission');
assert.ok(svc.setRole(A, crew.id, B, 'treasurer', true).ok);
assert.ok(svc.setRole(A, crew.id, B, 'analyst', true).ok);
assert.deepEqual(svc.rolesOf(crew, B), ['treasurer', 'analyst']);
assert.ok(svc.setRole(A, crew.id, A, 'treasurer', false).ok);
assert.ok(svc.setRole(A, crew.id, C, 'vice', true).ok);
assert.ok(svc.setRole(A, crew.id, C, 'coach', true).ok);
assert.deepEqual(svc.rolesOf(crew, C), ['vice', 'coach'], 'one person can be Vice Captain and Coach');
assert.ok(svc.setRole(A, crew.id, A, 'coach', false).ok);
assert.ok(svc.setFocus(B, crew.id, 'dinker').ok);
bad(svc.setFocus(A, crew.id, 'dinker'), 'no-permission');

// treasury: banner costs coins and is the Captain's alone
assert.ok(svc.deposit(D, crew.id, 5000).ok);
assert.equal(crew.treasury, 5000);
bad(svc.setBanner(B, crew.id, { primary: '#112233' }), 'no-permission');
assert.ok(svc.setBanner(A, crew.id, { primary: '#112233', emblem: 'wave' }).ok);
assert.equal(crew.treasury, 5000 - LIMITS.bannerPrice);
bad(svc.setBanner(A, crew.id, { primary: 'red' }), 'bad-colour');
// gear loans are the Treasurer's alone
bad(svc.buyGear(A, crew.id, 'pd-driftwood'), 'no-permission');
assert.ok(svc.buyGear(B, crew.id, 'pd-driftwood').ok);
assert.ok(svc.loanGear(B, crew.id, 'pd-driftwood', D, 3).ok);
assert.deepEqual(svc.loansFor(D), ['pd-driftwood']);
bad(svc.loanGear(B, crew.id, 'pd-driftwood', C), 'loaned');
t += 4 * 24 * H;
assert.deepEqual(svc.loansFor(D), [], 'an expired loan falls away');
t -= 4 * 24 * H;
// practice court (Treasurer), training week (Coach)
bad(svc.upgradeCourt(A, crew.id), 'no-permission');
assert.ok(svc.upgradeCourt(B, crew.id).ok);
assert.equal(crew.court, 1);
bad(svc.startTrainingWeek(B, crew.id), 'no-permission');
assert.ok(svc.startTrainingWeek(C, crew.id).ok);
assert.ok(svc.trainingActive(crew));
bad(svc.startTrainingWeek(C, crew.id), 'active');

// allotment: raised by the Treasurer, approved by the Captain, two different people
const al = svc.raiseAllotment(B, crew.id, D, 300);
assert.ok(al.ok);
bad(svc.raiseAllotment(A, crew.id, D, 10), 'no-permission');
bad(svc.decideAllotment(B, crew.id, al.allotment.id, true), 'no-permission');
const before = crew.treasury;
assert.ok(svc.decideAllotment(A, crew.id, al.allotment.id, true).approved);
assert.equal(crew.treasury, before - 300);
assert.equal(svc.payoutFor(D), 300);
// one person holding both roles cannot approve their own
assert.ok(svc.setRole(A, crew.id, A, 'treasurer', true).ok);
const own = svc.raiseAllotment(A, crew.id, D, 50);
assert.ok(own.ok);
bad(svc.decideAllotment(A, crew.id, own.allotment.id, true), 'same-person');
assert.ok(svc.setRole(A, crew.id, A, 'treasurer', false).ok);
bad(svc.raiseAllotment(B, crew.id, D, 10_000_000), 'treasury');
// no travel fund or prize bonus API exists
for (const name of ['travelFund', 'prizeBonus', 'bonus']) assert.equal(typeof svc[name], 'undefined');

// leaving and removing: leavers keep their earnings, the treasury stays
const tre = crew.treasury;
bad(svc.leave(A), 'transfer-captain');
bad(svc.remove(D, crew.id, B), 'no-permission');
bad(svc.remove(B, crew.id, D), 'no-permission');
bad(svc.remove(C, crew.id, A), 'no-permission');
assert.ok(svc.leave(D).left);
assert.equal(svc.crewOf(D), null);
assert.equal(svc.payoutFor(D), 300, 'a leaver keeps what they earned');
assert.equal(crew.treasury, tre, 'the treasury stays with the crew');
assert.deepEqual(svc.loansFor(D), []);
bad(svc.remove(C, crew.id, A), 'no-permission');
assert.ok(svc.remove(C, crew.id, B).removed, 'a Vice Captain can remove a member');
assert.equal(svc.payoutFor(D), 300);
assert.equal(svc.claimPayout(D).coins, 300);
assert.equal(svc.payoutFor(D), 0);

// capacity: 15-20 free, +1 slot costs coins up to 30
assert.equal(crew.capacity, 20);
bad(svc.buySlot(C, crew.id), 'no-permission');
crew.treasury = 400;
assert.ok(svc.buySlot(A, crew.id).ok);
assert.equal(crew.capacity, 21);
assert.equal(crew.treasury, 0);
bad(svc.buySlot(A, crew.id), 'treasury');

// scheduling: windows, never one exact time
assert.ok(svc.setRole(A, crew.id, A, 'coach', true).ok);
const rival = svc.create(D, { name: 'Harbor Dinkers', tag: 'hd', policy: 'open' }).crew;
const w = (h0, h1) => ({ start: t + h0 * H, end: t + h1 * H });
bad(svc.createEvent(A, crew.id, { kind: 'battle', invite: [rival.id], windows: [{ start: t + 5 * H, end: t + 5 * H }] }), 'bad-window');
bad(svc.createEvent(A, crew.id, { kind: 'battle', invite: [rival.id], windows: [w(5, 5.5)] }), 'bad-window');
bad(svc.createEvent(E, crew.id, { kind: 'battle', invite: [rival.id], windows: [w(5, 8)] }), 'not-member');
const ev = svc.createEvent(A, crew.id, { kind: 'battle', invite: [rival.id], windows: [w(24, 30), w(48, 52)] }).event;
assert.equal(ev.status, 'proposed');
assert.equal(ev.agreed, null);
bad(svc.respondEvent(E, ev.id, { accept: true }), 'not-invited');
// the other Coach counters with a narrower stretch that still overlaps
assert.ok(svc.respondEvent(D, ev.id, { accept: true, windows: [w(26, 33)] }).ok);
assert.equal(ev.status, 'agreed');
assert.deepEqual(ev.agreed, w(26, 30), 'the agreed time is a window, the overlap of both');
assert.ok(ev.agreed.end - ev.agreed.start >= LIMITS.windowMin);
// results: both Coaches must agree; prizes go to treasuries, not people
bad(svc.reportResult(A, ev.id, crew.id), 'too-early');
t += 27 * H;
assert.ok(svc.reportResult(A, ev.id, crew.id).waiting);
assert.ok(svc.reportResult(D, ev.id, rival.id).disputed);
assert.ok(svc.reportResult(A, ev.id, crew.id).waiting);
const tr0 = crew.treasury, tr1 = rival.treasury;
assert.ok(svc.reportResult(D, ev.id, crew.id).done);
assert.equal(crew.treasury - tr0, LIMITS.battleReward.winner);
assert.equal(rival.treasury - tr1, LIMITS.battleReward.loser);
assert.equal(crew.cups, 1);
t -= 27 * H;
// no overlap -> stays unsettled, host re-proposes
const ev2 = svc.createEvent(A, crew.id, { kind: 'battle', invite: [rival.id], windows: [w(24, 26)] }).event;
assert.ok(svc.respondEvent(D, ev2.id, { accept: true, windows: [w(30, 33)] }).ok);
assert.equal(ev2.status, 'no-overlap');
assert.ok(svc.reproposeEvent(A, ev2.id, [w(40, 44)]).ok);
assert.ok(svc.respondEvent(D, ev2.id, { accept: true }).ok);
assert.equal(ev2.status, 'agreed');
// tournament: three crews, everyone answers, the window is the common stretch
const third = svc.create(E, { name: 'Palm Cove Crew', tag: 'pcc', policy: 'open' });
assert.ok(third.ok, 'any level can found a crew');
const tour = svc.createEvent(A, crew.id, { kind: 'tournament', invite: [rival.id], windows: [w(60, 70)] });
bad(tour, 'bad-guests');
const tr = svc.createEvent(A, crew.id, { kind: 'tournament', invite: [rival.id, third.crew.id], windows: [w(60, 70)] }).event;
assert.ok(svc.respondEvent(D, tr.id, { accept: true, windows: [w(62, 72)] }).ok);
assert.equal(tr.status, 'proposed', 'waits for every crew');
assert.ok(svc.respondEvent(E, tr.id, { accept: true, windows: [w(65, 75)] }).ok);
assert.deepEqual(tr.agreed, w(65, 70));
assert.ok(svc.setLineup(A, tr.id, [A, C]).ok);
const F = mk('pfffffff6', 'Fay');
assert.ok(svc.setPolicy(A, crew.id, 'open').ok && svc.join(F, crew.id).joined);
bad(svc.setLineup(F, tr.id, [F]), 'no-permission');
bad(svc.setLineup(A, tr.id, [E]), 'not-member');

// doubles session inside the crew: members offer windows, the overlap is agreed
const ds = svc.createEvent(A, crew.id, { kind: 'doubles', windows: [w(80, 90)] }).event;
assert.equal(ds.status, 'proposed', 'needs at least two people');
assert.ok(svc.respondEvent(F, ds.id, { accept: true, windows: [w(84, 95)] }).ok);
assert.deepEqual(ds.agreed, w(84, 90));

// follow: profile only after the player accepts; one-way; offer to follow back
bad(svc.viewProfile(A, B), 'not-followed');
assert.ok(svc.follow(A, B).ok);
bad(svc.follow(A, B), 'exists');
bad(svc.follow(A, A), 'self');
bad(svc.viewProfile(A, B), 'not-followed');
assert.equal(svc.followState(B).incoming.length, 1);
const acc = svc.respondFollow(B, A, true);
assert.ok(acc.accepted && acc.offerBack);
const pv = svc.viewProfile(A, B);
assert.ok(pv.ok);
assert.equal(pv.profile.crew, null, 'Ben was removed, so no crew shows');
assert.equal(pv.profile.level, 5);
bad(svc.viewProfile(B, A), 'not-followed');
assert.ok(svc.follow(B, A).ok);
assert.ok(svc.respondFollow(A, B, false).declined);
assert.ok(svc.unfollow(A, B).ok);
bad(svc.viewProfile(A, B), 'not-followed');

// the last member leaving closes the crew; a stranger sees only the public summary
assert.ok(svc.leave(E).disbanded);
const strangerView = svc.view(crew.id, E);
assert.ok(strangerView.ok && strangerView.member === false && strangerView.crew.treasury === undefined);
assert.ok(svc.view(crew.id, A).crew.treasury >= 0);
// state survives a JSON round trip (server persistence, local save)
const copy = new CrewService(JSON.parse(JSON.stringify(svc.state)), { now: () => t });
assert.equal(copy.crewOf(A).name, 'OAK HOLLOW ACES');
console.log('Crews: join policies, roles, leave/remove, treasury approvals, time windows, results and follow passed.');
