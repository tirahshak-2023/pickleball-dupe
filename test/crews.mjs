// Crews: sizes and slots, join policies, roles, leave/remove, the treasury's
// two signatures (Captain and Treasurer) on every spend, gear loans, time
// windows for every kind of event, and a JSON round trip.
import assert from 'node:assert/strict';
import { CrewService, LIMITS, SPEND_KINDS, friendCode, capacityOf, slotPrice } from '../src/crew-service.js';

let t = Date.UTC(2026, 11, 9, 9, 0, 0);
const H = 3_600_000, D = 24 * H;
let n = 0;
const svc = new CrewService(null, { now: () => t, ids: (p) => `${p}${(++n).toString(36).padStart(5, '0')}` });
const mk = (id, name, singles = 4, extra = {}) => { assert.ok(svc.upsertPlayer(id, { name, levels: { singles, doubles: singles - 0.1, mixed: singles - 0.1 }, ...extra }).ok); return id; };
const A = mk('paaaaaaaa1', 'Ava'), B = mk('pbbbbbbbb2', 'Ben'), C = mk('pcccccccc3', 'Cai'), Dee = mk('pdddddddd4', 'Dee'), E = mk('peeeeeeee5', 'Eli', 2.8), F = mk('pffffffff6', 'Fay');
const bad = (r, reason) => { assert.equal(r.ok, false, `expected failure ${reason}, got ${JSON.stringify(r)}`); if (reason) assert.equal(r.reason, reason, r.message); };

// ---------------------------------------------------------------- create, size
bad(svc.create(A, { name: 'Oak Hollow Aces', tag: 'oha', size: 14 }), 'bad-size');
bad(svc.create(A, { name: 'Oak Hollow Aces', tag: 'oha', size: 21 }), 'bad-size');
const made = svc.create(A, { name: 'Oak Hollow Aces', tag: 'oha', policy: 'request', size: 16, minLevel: 3 });
assert.ok(made.ok);
const crew = made.crew;
assert.deepEqual(svc.rolesOf(crew, A), ['captain', 'coach'], 'the founder is Captain and Coach, not Treasurer');
assert.equal(capacityOf(crew), 16, 'the Captain picks a free size from 15 to 20');
bad(svc.create(B, { name: 'Oak Hollow Aces', tag: 'x1' }), 'taken');
bad(svc.create(A, { name: 'Another', tag: 'an' }), 'in-crew');
assert.equal(friendCode(A), 'P-AAAAAA');

// ---------------------------------------------------------------- joining
let r = svc.join(B, crew.id);
assert.ok(r.ok && r.requested && !r.joined, 'by request: a request waits');
bad(svc.decideRequest(B, crew.id, B, true), 'not-member');
assert.ok(svc.decideRequest(A, crew.id, B, true).joined);
assert.equal(svc.crewOf(B).id, crew.id);
bad(svc.join(E, crew.id), 'level'); // Eli is Level 2.80, the crew asks 3.00
assert.equal(svc.join(E, crew.id).message, 'This crew asks for Level 3.00 or higher.');
assert.ok(svc.setPolicy(A, crew.id, 'open', 2).ok);
bad(svc.setPolicy(B, crew.id, 'open'), 'no-permission');
assert.ok(svc.join(C, crew.id).joined, 'open: straight in');
assert.ok(svc.setPolicy(A, crew.id, 'invite').ok);
bad(svc.join(Dee, crew.id), 'invite-only');
bad(svc.invite(B, crew.id, Dee), 'no-permission');
assert.ok(svc.invite(A, crew.id, Dee).ok);
assert.equal(svc.invitesFor(Dee).length, 1);
assert.ok(svc.join(Dee, crew.id).joined, 'an invited player joins');
assert.equal(crew.members.length, 4);
// the Vice Captain answers join requests too
assert.ok(svc.setPolicy(A, crew.id, 'request').ok);
assert.ok(svc.setRole(A, crew.id, C, 'vice', true).ok);
assert.ok(svc.join(F, crew.id).requested);
assert.ok(svc.decideRequest(C, crew.id, F, true).joined, 'a Vice Captain can accept a request');
bad(svc.decideRequest(Dee, crew.id, E, true), 'no-permission');

// ---------------------------------------------------------------- roles
bad(svc.setRole(B, crew.id, B, 'coach', true), 'no-permission');
assert.ok(svc.setRole(A, crew.id, B, 'treasurer', true).ok);
assert.ok(svc.setRole(A, crew.id, B, 'analyst', true).ok);
assert.deepEqual(svc.rolesOf(crew, B), ['treasurer', 'analyst'], 'one person can hold several roles');
assert.ok(svc.setRole(A, crew.id, C, 'coach', true).ok);
assert.deepEqual(svc.rolesOf(crew, C), ['vice', 'coach']);
assert.ok(svc.setRole(A, crew.id, A, 'coach', false).ok);
assert.equal(svc.can(crew, A, 'schedule'), false, 'with a Coach in the crew, the Captain does not schedule');
assert.ok(svc.setRole(A, crew.id, C, 'coach', false).ok);
assert.equal(svc.can(crew, A, 'schedule'), true, 'nobody is Coach: the Captain covers it');
assert.ok(svc.setRole(A, crew.id, C, 'coach', true).ok);
assert.ok(svc.setFocus(B, crew.id, 'dinker').ok);
bad(svc.setFocus(Dee, crew.id, 'dinker'), 'no-permission');
bad(svc.setRole(A, crew.id, B, 'captain', false), 'bad-role');

// ---------------------------------------------------------------- treasury: two signatures on every spend
assert.ok(svc.deposit(Dee, crew.id, 6000).ok, 'any member may deposit');
assert.equal(crew.treasury, 6000);
bad(svc.raiseSpend(Dee, crew.id, { kind: 'court' }), 'no-permission'); // a plain member cannot raise
bad(svc.raiseSpend(B, crew.id, { kind: 'travel' }), 'bad-kind'); // never a travel fund
bad(svc.raiseSpend(B, crew.id, { kind: 'fund' }), 'bad-kind');
assert.deepEqual(Object.keys(SPEND_KINDS).sort(), ['banner', 'bonus', 'court', 'entry', 'gear', 'locker', 'slot', 'training'].sort());
// raised by the Treasurer, signed by the Captain: then paid
const court = svc.raiseSpend(B, crew.id, { kind: 'court' });
assert.ok(court.ok && court.signedAs === 'treasurer');
assert.equal(crew.court, 0, 'nothing happens on one signature');
assert.equal(crew.treasury, 6000);
bad(svc.signSpend(B, crew.id, court.spend.id), 'same-person');
bad(svc.signSpend(Dee, crew.id, court.spend.id), 'no-permission');
let s = svc.signSpend(A, crew.id, court.spend.id);
assert.ok(s.approved);
assert.equal(crew.court, 1);
assert.equal(crew.treasury, 6000 - LIMITS.courtPrices[0]);
// raised by the Captain, signed by the Treasurer
const banner = svc.raiseSpend(A, crew.id, { kind: 'banner', primary: '#112233', emblem: 'wave' });
assert.ok(banner.ok && banner.signedAs === 'captain');
bad(svc.raiseSpend(A, crew.id, { kind: 'banner', primary: '#112233', emblem: 'wave' }), 'exists');
bad(svc.raiseSpend(A, crew.id, { kind: 'banner', primary: 'red' }), 'bad-colour');
assert.ok(svc.signSpend(B, crew.id, banner.spend.id).approved);
assert.equal(crew.primary, '#112233');
assert.equal(crew.emblem, 'wave');
// one person holding Captain and Treasurer can never pass a spend alone
assert.ok(svc.setRole(A, crew.id, A, 'treasurer', true).ok);
const solo = svc.raiseSpend(A, crew.id, { kind: 'training' });
assert.ok(solo.ok && solo.signedAs === 'captain');
bad(svc.signSpend(A, crew.id, solo.spend.id), 'same-person');
assert.equal(svc.trainingActive(crew), false);
assert.ok(svc.signSpend(B, crew.id, solo.spend.id).approved, 'the other Treasurer signs it');
assert.ok(svc.trainingActive(crew));
bad(svc.raiseSpend(B, crew.id, { kind: 'training' }), 'active');
assert.ok(svc.setRole(A, crew.id, A, 'treasurer', false).ok);
// upgrades: a member slot and a bigger locker
const cap0 = capacityOf(crew), price0 = slotPrice(crew);
const slot = svc.raiseSpend(B, crew.id, { kind: 'slot' });
assert.equal(slot.spend.amount, price0);
assert.ok(svc.signSpend(A, crew.id, slot.spend.id).approved);
assert.equal(capacityOf(crew), cap0 + 1);
assert.equal(slotPrice(crew), price0 + LIMITS.slotStep, 'each extra slot costs more');
const lock = svc.raiseSpend(A, crew.id, { kind: 'locker' });
assert.ok(svc.signSpend(B, crew.id, lock.spend.id).approved);
assert.equal(crew.lockerSize, LIMITS.lockerStart + LIMITS.lockerStep);
// gear for loans
const gear = svc.raiseSpend(B, crew.id, { kind: 'gear', itemId: 'pd-driftwood' });
assert.ok(gear.ok && gear.spend.amount === LIMITS.gearPrices.common);
assert.ok(svc.signSpend(A, crew.id, gear.spend.id).approved);
assert.ok(crew.locker.some((g) => g.id === 'pd-driftwood'));
bad(svc.raiseSpend(B, crew.id, { kind: 'gear', itemId: 'pd-driftwood' }), 'owned');
// prize bonus: Coins to members' own purses, theirs even if they leave
const bonus = svc.raiseSpend(B, crew.id, { kind: 'bonus', to: [Dee, F], each: 100 });
assert.ok(bonus.ok && bonus.spend.amount === 200);
bad(svc.raiseSpend(B, crew.id, { kind: 'bonus', to: [E], each: 10 }), 'not-member');
assert.ok(svc.signSpend(A, crew.id, bonus.spend.id).approved);
assert.equal(svc.payoutFor(Dee), 100);
assert.equal(svc.payoutFor(F), 100);
// decline and withdraw
const dec = svc.raiseSpend(B, crew.id, { kind: 'banner', secondary: '#445566' });
assert.ok(svc.declineSpend(A, crew.id, dec.spend.id).declined);
assert.equal(crew.secondary, '#1c2433', 'a declined spend changes nothing');
assert.equal(crew.spendLog[0].status, 'declined');
const wd = svc.raiseSpend(B, crew.id, { kind: 'banner', secondary: '#445566' });
bad(svc.withdrawSpend(A, crew.id, wd.spend.id), 'no-permission');
assert.ok(svc.withdrawSpend(B, crew.id, wd.spend.id).withdrawn);
// reserved Coins: pending spends hold their amount
const before = crew.treasury;
assert.equal(before, 6000 - 800 - 200 - 600 - 400 - 500 - 300 - 200, 'every paid spend came out of the treasury');
const big = svc.raiseSpend(B, crew.id, { kind: 'bonus', to: [Dee], each: 2000 });
assert.ok(big.ok);
bad(svc.raiseSpend(B, crew.id, { kind: 'bonus', to: [F], each: before - 2000 + 1 }), 'treasury'); // 1 more than is free
assert.ok(svc.raiseSpend(B, crew.id, { kind: 'bonus', to: [F], each: before - 2000 }).ok, 'exactly what is free is fine');
for (const x of [...crew.spends]) assert.ok(svc.withdrawSpend(B, crew.id, x.id).withdrawn);
// fully signed but short of Coins: it waits, then pays when Coins arrive
const ts = svc.state.crews[crew.id];
ts.treasury = 300;
const late = svc.raiseSpend(B, crew.id, { kind: 'bonus', to: [Dee], each: 300 });
assert.ok(late.ok);
ts.treasury = 100; // (another spend paid meanwhile)
s = svc.signSpend(A, crew.id, late.spend.id);
bad(s, 'treasury');
assert.equal(ts.spends.length, 1, 'still waiting, with both signatures');
assert.ok(svc.deposit(C, crew.id, 250).ok);
assert.equal(ts.spends.length, 0, 'paid as soon as the Coins arrived');
assert.equal(ts.treasury, 50);
assert.equal(svc.payoutFor(Dee), 400);
for (const name of ['travelFund', 'setBanner', 'buySlot', 'upgradeCourt', 'buyGear']) assert.equal(typeof svc[name], 'undefined', `${name} would bypass the signatures`);

// ---------------------------------------------------------------- gear loans (Treasurer)
ts.treasury = 2000;
bad(svc.loanGear(A, crew.id, 'pd-driftwood', Dee, 3), 'no-permission');
assert.ok(svc.loanGear(B, crew.id, 'pd-driftwood', Dee, 3).ok);
assert.deepEqual(svc.loansFor(Dee).map((l) => l.id), ['pd-driftwood']);
assert.equal(svc.loansFor(Dee)[0].until, t + 3 * D);
bad(svc.loanGear(B, crew.id, 'pd-driftwood', C), 'loaned');
t += 4 * D;
assert.deepEqual(svc.loansFor(Dee), [], 'an expired loan falls away');
t -= 4 * D;

// ---------------------------------------------------------------- sizes and paid slots
bad(svc.setSize(B, crew.id, 18), 'no-permission');
bad(svc.setSize(A, crew.id, 21), 'bad-size');
assert.ok(svc.setSize(A, crew.id, 20).ok);
const cap1 = capacityOf(crew);
const paid = svc.addPaidSlot(A, crew.id);
assert.ok(paid.ok && paid.capacity === cap1 + 1, 'a slot bought with the Captain\'s own Coins');
while (capacityOf(crew) < LIMITS.maxCap) assert.ok(svc.addPaidSlot(A, crew.id).ok);
bad(svc.addPaidSlot(A, crew.id), 'max');
bad(svc.raiseSpend(B, crew.id, { kind: 'slot' }), 'max');
assert.equal(capacityOf(crew), 30);

// ---------------------------------------------------------------- leaving and removing
const tre = crew.treasury;
bad(svc.leave(A), 'transfer-captain');
bad(svc.remove(Dee, crew.id, B), 'no-permission');
bad(svc.remove(B, crew.id, Dee), 'no-permission');
bad(svc.remove(C, crew.id, A), 'no-permission');
assert.equal(crew.locker.find((g) => g.id === 'pd-driftwood').loanedTo, Dee);
assert.ok(svc.leave(Dee).left);
assert.equal(svc.crewOf(Dee), null);
assert.equal(svc.payoutFor(Dee), 400, 'a leaver keeps what they earned');
assert.equal(crew.treasury, tre, 'the treasury stays with the crew');
assert.equal(crew.locker.find((g) => g.id === 'pd-driftwood').loanedTo, null, 'their loan comes back');
assert.ok(svc.remove(C, crew.id, F).removed, 'a Vice Captain can remove a member');
assert.equal(svc.payoutFor(F), 100);
assert.ok(svc.setRole(A, crew.id, B, 'vice', true).ok);
bad(svc.remove(C, crew.id, B), 'no-permission'); // only the Captain removes a Vice Captain
assert.equal(svc.claimPayout(Dee).coins, 400);
assert.equal(svc.payoutFor(Dee), 0);

// ---------------------------------------------------------------- windows, never one exact time
const rival = svc.create(Dee, { name: 'Harbor Dinkers', tag: 'hd', policy: 'open' }).crew;
assert.ok(svc.join(F, rival.id).joined);
const w = (h0, h1) => ({ start: t + h0 * H, end: t + h1 * H });
bad(svc.createEvent(C, crew.id, { kind: 'battle', invite: [rival.id], windows: [{ start: t + 5 * H, end: t + 5 * H }] }), 'bad-window');
bad(svc.createEvent(C, crew.id, { kind: 'battle', invite: [rival.id], windows: [w(5, 5.5)] }), 'bad-window');
bad(svc.createEvent(C, crew.id, { kind: 'battle', invite: [rival.id], windows: [w(24, 24 + 24 * 8)] }), 'bad-window');
bad(svc.createEvent(B, crew.id, { kind: 'battle', invite: [rival.id], windows: [w(5, 8)] }), 'no-permission');
bad(svc.createEvent(C, crew.id, { kind: 'battle', invite: [], windows: [w(5, 8)] }), 'bad-guests');
const ev = svc.createEvent(C, crew.id, { kind: 'battle', invite: [rival.id], windows: [w(24, 30), w(48, 52)] }).event;
assert.equal(ev.status, 'proposed');
assert.equal(ev.agreed, null);
bad(svc.respondEvent(E, ev.id, { accept: true }), 'not-invited');
assert.ok(svc.respondEvent(Dee, ev.id, { accept: true, windows: [w(26, 33)] }).ok);
assert.equal(ev.status, 'agreed');
assert.deepEqual(ev.agreed, w(26, 30), 'the agreed time is the stretch both sides can do');
assert.ok(ev.agreed.end - ev.agreed.start >= LIMITS.windowMin);
// two battles waiting or under way is the most for a crew
const ev2 = svc.createEvent(C, crew.id, { kind: 'battle', invite: [rival.id], windows: [w(24, 26)] });
assert.ok(ev2.ok);
bad(svc.createEvent(C, crew.id, { kind: 'battle', invite: [rival.id], windows: [w(24, 26)] }), 'busy');
assert.ok(svc.cancelEvent(C, ev.id).ok && svc.cancelEvent(C, ev2.event.id).ok);
bad(svc.cancelEvent(C, ev.id), 'closed');
// no overlap: the host offers new windows
const ev3 = svc.createEvent(C, crew.id, { kind: 'battle', invite: [rival.id], windows: [w(24, 26)] }).event;
assert.ok(svc.respondEvent(Dee, ev3.id, { accept: true, windows: [w(30, 33)] }).ok);
assert.equal(ev3.status, 'no-overlap');
assert.ok(svc.reproposeEvent(C, ev3.id, [w(30, 32)]).ok);
assert.ok(svc.respondEvent(Dee, ev3.id, { accept: true }).ok);
assert.equal(ev3.status, 'agreed');
// a declined battle is cancelled; a proposal whose windows all pass expires
const ev4 = svc.createEvent(C, crew.id, { kind: 'battle', invite: [rival.id], windows: [w(1, 3)] }).event;
t += 4 * H;
svc.tick();
assert.equal(ev4.status, 'expired');
t -= 4 * H;

// tournaments: 3 to 8 crews, everyone answers, entries paid by two signatures
const third = svc.create(E, { name: 'Palm Cove Crew', tag: 'pcc', policy: 'open' }).crew;
assert.ok(third, 'any Level can found a crew');
bad(svc.createEvent(C, crew.id, { kind: 'tournament', invite: [rival.id], windows: [w(60, 70)] }), 'bad-guests');
bad(svc.createEvent(C, crew.id, { kind: 'tournament', invite: [rival.id, third.id], entry: 333, windows: [w(60, 70)] }), 'bad-entry');
ts.treasury = 1000;
const tr = svc.createEvent(C, crew.id, { kind: 'tournament', invite: [rival.id, third.id], entry: 250, windows: [w(60, 70)] }).event;
const entry = crew.spends.find((x) => x.kind === 'entry');
assert.ok(entry && entry.system && entry.amount === 250, 'hosting raises our entry for signatures');
assert.equal(tr.entries[crew.id], 'due');
assert.ok(svc.signSpend(A, crew.id, entry.id).signed);
assert.ok(svc.signSpend(B, crew.id, entry.id).approved);
assert.equal(tr.entries[crew.id], 'paid');
assert.equal(tr.pool, 250);
assert.ok(svc.respondEvent(Dee, tr.id, { accept: true, windows: [w(62, 72)] }).ok);
assert.equal(tr.status, 'proposed', 'waits for every crew');
assert.ok(svc.respondEvent(E, tr.id, { accept: true, windows: [w(65, 75)] }).ok);
assert.deepEqual(tr.agreed, w(65, 70));
assert.ok(rival.spends.some((x) => x.kind === 'entry') && third.spends.some((x) => x.kind === 'entry'), 'each crew that accepts owes its entry');
// a cancelled tournament gives paid entries back
assert.ok(svc.cancelEvent(C, tr.id).ok);
assert.equal(crew.treasury, 1000, 'our 250 came back');
assert.ok(!rival.spends.some((x) => x.kind === 'entry'), 'unpaid entries are dropped');

// member-vs-member: both players agree on a window
const G = mk('pgggggggg7', 'Gus');
bad(svc.createEvent(B, crew.id, { kind: 'duel', opponents: [G], windows: [w(10, 12)] }), 'bad-opponents'); // Gus has no crew
bad(svc.createEvent(B, crew.id, { kind: 'duel', opponents: [C, A], windows: [w(10, 12)] }), 'bad-partner'); // doubles needs a partner
const du = svc.createEvent(B, crew.id, { kind: 'duel', opponents: [C], windows: [w(10, 12), w(20, 22)] }).event;
assert.equal(du.status, 'proposed');
bad(svc.respondEvent(A, du.id, { accept: true }), 'not-invited');
assert.ok(svc.respondEvent(C, du.id, { accept: true, windows: [w(21, 23)] }).ok);
assert.deepEqual(du.agreed, w(21, 22));
assert.deepEqual(du.sides, { a: [B], b: [C] });

// practice inside the crew: members sign up, the overlap of those who did is agreed
const pr = svc.createEvent(A, crew.id, { kind: 'practice', windows: [w(80, 90)] }).event;
assert.equal(pr.status, 'proposed', 'needs at least two people');
assert.ok(svc.respondEvent(C, pr.id, { accept: true, windows: [w(84, 95)] }).ok);
assert.deepEqual(pr.agreed, w(84, 90));
bad(svc.respondEvent(Dee, pr.id, { accept: true }), 'not-invited');

// ---------------------------------------------------------------- views and round trip
const strangerView = svc.view(crew.id, E);
assert.ok(strangerView.ok && strangerView.member === false && strangerView.crew.treasury === undefined, 'strangers see the public summary only');
const mv = svc.view(crew.id, A);
assert.ok(mv.crew.treasury >= 0 && mv.me.can.raiseSpend && !mv.me.can.gearLoans);
assert.equal(svc.view(crew.id, Dee).ok && svc.view(crew.id, Dee).member, false);
const copy = new CrewService(JSON.parse(JSON.stringify(svc.state)), { now: () => t });
assert.equal(copy.crewOf(A).name, 'OAK HOLLOW ACES');
assert.throws(() => new CrewService(null), /needs a clock/);
assert.equal(new CrewService({ v: 1, crews: { x: {} } }, { now: () => t }).state.crews.x, undefined, 'state from the old rules starts empty');
// the last member leaving closes the crew
assert.ok(svc.leave(E).disbanded);
assert.equal(svc.state.crews[third.id], undefined);
console.log(`Crews: sizes ${LIMITS.minCap}-${LIMITS.freeCap} free + paid slots to ${LIMITS.maxCap}, join policies, roles, leave/remove, Captain + Treasurer signatures on all ${Object.keys(SPEND_KINDS).length} spend kinds, loans, windows for battles/tournaments/member matches/practice passed.`);
