// Follow: one-way, waits for an accept, accepting offers a follow back,
// profile cards only after the accept, suggestions, and computer-run players
// who answer like people (after a delay; some follow back; some opponents
// follow after a crew match).
import assert from 'node:assert/strict';
import { CrewService } from '../src/crew-service.js';
import { dispatch, DEBUG } from '../src/crew-ops.js';
import { seedWorld, worldTick, afterMatch, CPU } from '../src/social/world.js';
import { rngFor } from '../src/social/util.js';

DEBUG.onError = (e) => { throw e; };
let t = Date.UTC(2026, 11, 9, 12, 0, 0), n = 0;
const svc = new CrewService(null, { now: () => t, ids: (p) => `${p}${(++n).toString(36).padStart(5, '0')}` });
const mk = (id, name) => { assert.ok(svc.upsertPlayer(id, { name, levels: { singles: 4 } }).ok); return id; };
const A = mk('paaaaaaaa1', 'Ava'), B = mk('pbbbbbbbb2', 'Ben'), C = mk('pcccccccc3', 'Cai');
const bad = (r, reason) => { assert.equal(r.ok, false); assert.equal(r.reason, reason, r.message); };

// one-way, waiting for an accept
bad(svc.follow(A, A), 'self');
bad(svc.follow(A, 'pnosuchone1'), 'no-player');
assert.ok(svc.follow(A, B).ok);
bad(svc.follow(A, B), 'exists');
let fa = svc.followState(A), fb = svc.followState(B);
assert.deepEqual(fa.sent.map((x) => x.id), [B]);
assert.deepEqual(fb.incoming.map((x) => x.id), [A]);
assert.equal(fa.following.length, 0, 'nothing until Ben accepts');
bad(svc.viewProfile(A, B), 'not-followed');
// accepting offers a follow back; following is still one-way
const acc = svc.respondFollow(B, A, true);
assert.ok(acc.accepted && acc.offerBack);
fa = svc.followState(A);
assert.deepEqual(fa.following.map((x) => x.id), [B]);
assert.equal(fa.following[0].card.name, 'BEN', 'the following list carries the profile card');
assert.ok(svc.viewProfile(A, B).ok);
bad(svc.viewProfile(B, A), 'not-followed');
assert.equal(svc.followState(B).followers[0].followBack, true, 'Ben sees a follow-back offer');
bad(svc.respondFollow(B, A, true), 'no-follow');
// follow back in one step: send mine (and accept theirs if it is waiting)
assert.ok(svc.follow(C, A).ok);
const fbk = svc.followBack(A, C);
assert.ok(fbk.accepted && fbk.sent, 'accepts Cai and sends a follow to Cai');
assert.ok(svc.viewProfile(C, A).ok);
bad(svc.viewProfile(A, C), 'not-followed');
assert.ok(svc.respondFollow(C, A, true).accepted && !svc.respondFollow(C, A, true).ok);
assert.ok(svc.viewProfile(A, C).ok);
// decline and unfollow
assert.ok(svc.follow(B, C).ok);
assert.ok(svc.respondFollow(C, B, false).declined);
assert.equal(svc.followState(B).sent.length, 0, 'a declined follow is gone and can be sent again');
assert.ok(svc.follow(B, C).ok);
assert.ok(svc.unfollow(A, B).ok);
bad(svc.viewProfile(A, B), 'not-followed');
// by friend code, through the ops table
assert.ok(dispatch(svc, B, 'follow', { code: 'P-AAAAAA' }).ok);
assert.equal(dispatch(svc, B, 'follow', { code: 'P-ZZZZZZ' }).reason, 'no-player');
assert.ok(dispatch(svc, A, 'followBack', { playerId: B }).ok);
// suggestions: crew-mates first, then people met in crew matches
const crew = svc.create(A, { name: 'Follow Club', tag: 'FCL', policy: 'open' }).crew;
const D = mk('pdddddddd4', 'Dee');
assert.ok(svc.join(D, crew.id).joined);
svc._met(A, [C, 'pnosuchone1']);
const sug = svc.suggestions(A).map((x) => [x.id, x.reason]);
assert.deepEqual(sug, [[D, 'crew']], 'Cai is already followed; unknown ids are skipped');

// computer-run players answer after a delay, and about half follow back
const W = new CrewService(null, { now: () => t, ids: (p) => `${p}${(++n).toString(36).padStart(5, '0')}` });
const me = 'pmetester01';
W.upsertPlayer(me, { name: 'Me', levels: { singles: 4 } });
seedWorld(W, { seed: me, around: 4, now: t, mode: 'local', human: me });
const cpus = Object.values(W.state.players).filter((p) => p.cpu).slice(0, 40).map((p) => p.id);
for (const id of cpus) assert.ok(W.follow(me, id).ok);
worldTick(W, t + CPU.REPLY_MS - 1000);
assert.equal(W.followState(me).following.length, 0, 'nobody answers instantly');
worldTick(W, t + CPU.REPLY_MS + 1000);
assert.equal(W.followState(me).following.length, cpus.length, 'every follow to a computer-run player is accepted after the delay');
const back = W.followState(me).incoming.length;
const expectBack = cpus.filter((id) => rngFor('follow-back', me, id)() < CPU.FOLLOW_BACK).length;
assert.equal(back, expectBack, 'follow-backs are deterministic');
assert.ok(back > 0 && back < cpus.length);
// after a crew match some opponents send a follow
const opp = Object.values(W.state.players).filter((p) => p.cpu && !cpus.includes(p.id)).slice(0, 30).map((p) => p.id);
afterMatch(W, me, opp, 'event-1');
const afterFollows = W.state.follows.filter((f) => f.to === me && opp.includes(f.from)).length;
afterMatch(W, me, opp, 'event-1');
assert.equal(W.state.follows.filter((f) => f.to === me && opp.includes(f.from)).length, afterFollows, 'never twice');
assert.ok(afterFollows > 0 && afterFollows < opp.length);
console.log(`Social follow: one-way follows, accept with a follow-back offer, follow back in one step, profiles only after accept, suggestions; computer-run players answered ${cpus.length}/${cpus.length} after ${CPU.REPLY_MS / 1000} s, ${back}/${cpus.length} followed back, ${afterFollows}/${opp.length} opponents followed after a match passed.`);
