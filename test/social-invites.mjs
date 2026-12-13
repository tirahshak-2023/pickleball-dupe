// Invites and gestures: preset gestures for the HUD (no chat) with a spam
// guard; a followed real friend gets a private room code in their inbox; a
// computer-run friend gets a local friendly or doubles-partner match spec;
// and the Friends screen drives both.
import assert from 'node:assert/strict';
import { GESTURES, GESTURE_IDS, isGesture, canGesture, recordGesture, GESTURE_RULES } from '../src/social/gestures.js';
import { LIMITS } from '../src/crew-service.js';
import { DEBUG } from '../src/crew-ops.js';
import { CPU } from '../src/social/world.js';
import { CrewClient } from '../src/crew-client.js';
import { MemoryAdapter, freshProfile } from '../src/save.js';

DEBUG.onError = (e) => { throw e; };
// ---------------------------------------------------------------- gestures
assert.deepEqual(GESTURE_IDS, ['clap', 'thumbs-up', 'good-game', 'sorry', 'nice-shot', 'lets-go']);
for (const g of GESTURES) assert.ok(g.label && /^[Mm]/.test(g.path), `${g.id} has a label and an icon`);
assert.ok(isGesture('clap') && !isGesture('hello there') && !isGesture('toString'));
let log = [];
let g = recordGesture(log, 'clap', 1000);
assert.ok(g.ok && g.gesture.label === 'Clap');
log = g.sent;
assert.equal(recordGesture(log, 'clap', 1000 + GESTURE_RULES.COOLDOWN_MS - 1).reason, 'cooldown');
log = recordGesture(log, 'nice-shot', 1000 + GESTURE_RULES.COOLDOWN_MS).sent;
log = recordGesture(log, 'sorry', 1000 + 2 * GESTURE_RULES.COOLDOWN_MS).sent;
const burst = canGesture(log, 1000 + 3 * GESTURE_RULES.COOLDOWN_MS);
assert.equal(burst.reason, 'burst', `at most ${GESTURE_RULES.BURST} in ${GESTURE_RULES.BURST_WINDOW_MS / 1000} s`);
assert.ok(canGesture(log, 1000 + GESTURE_RULES.BURST_WINDOW_MS).ok);
assert.equal(recordGesture(log, 'free text', 99_999).reason, 'bad-gesture');

// ---------------------------------------------------------------- invites in the service (local mode)
let now = Date.UTC(2026, 11, 9, 20, 0, 0), n = 0;
const lv = { singles: 4, doubles: 3.8, mixed: 3.8 };
const calls = [];
const progression = { levelOf: (p, l) => lv[l], applyMatch: (p, ctx) => { calls.push(ctx); return { ok: true, coins: 5 }; } };
const profile = freshProfile(now);
profile.name = 'HOST';
Object.assign(profile.crew, { id: 'phostplayer1', key: 'host-key-0123456789abcdef' });
const client = new CrewClient({ getProfile: () => profile, save() {}, adapter: new MemoryAdapter(), fetchImpl: null, progression, now: () => now, ids: (p) => `${p}${(++n).toString(36).padStart(5, '0')}` });
await client.connect();
const svc = client.transport.svc;
const me = profile.crew.id;
const friend = 'pfriendhuman1', stranger = 'pstrangerhum1';
svc.upsertPlayer(friend, { name: 'Pal', levels: { singles: 4.1, doubles: 4, mixed: 4 } });
svc.upsertPlayer(stranger, { name: 'Who', levels: { singles: 3 } });
const cpuFriend = Object.values(svc.state.players).find((p) => p.cpu && !p.crewId).id;
assert.equal((await client.call('sendInvite', { playerId: friend, kind: 'friendly', code: 'QWERT' })).reason, 'not-followed', 'only players you follow');
assert.ok((await client.call('follow', { playerId: friend })).ok);
assert.equal((await client.call('sendInvite', { playerId: friend, kind: 'friendly', code: 'QWERT' })).reason, 'not-followed', 'and only once they accept');
assert.ok(svc.respondFollow(friend, me, true).accepted);
assert.equal((await client.call('sendInvite', { playerId: friend, kind: 'friendly', code: 'Q!' })).reason, 'bad-code');
assert.equal((await client.call('sendInvite', { playerId: friend, kind: 'chat', code: 'QWERT' })).reason, 'bad-kind', 'no free-text messages');
const sent = await client.call('sendInvite', { playerId: friend, kind: 'friendly', code: 'qwe-rt' });
assert.ok(sent.ok);
assert.deepEqual([sent.invite.code, sent.invite.format, sent.invite.until - sent.invite.at], ['QWERT', 'singles', LIMITS.inboxTtlMs]);
assert.equal(svc.inboxFor(friend).length, 1);
assert.ok((await client.call('sendInvite', { playerId: friend, kind: 'partner', code: 'ZXCVB' })).ok);
assert.deepEqual(svc.inboxFor(friend).map((x) => [x.code, x.format]), [['ZXCVB', 'team']], 'a newer invite from the same friend replaces the older one');
now += LIMITS.inboxTtlMs + 1;
await client.call('card');
assert.equal(svc.inboxFor(friend).length, 0, 'invites end with the room code (10 minutes)');
assert.equal(svc.state.inbox[friend], undefined);
// computer-run friends are never sent room codes; they play a local match instead
assert.ok((await client.call('follow', { playerId: cpuFriend })).ok);
now += CPU.REPLY_MS + 1000;
await client.call('card');
assert.equal((await client.call('sendInvite', { playerId: cpuFriend, kind: 'friendly', code: 'ABCDE' })).reason, 'offline');
assert.equal((await client.friendSpec(friend)).reason, 'live', 'a real friend joins online');
assert.equal((await client.friendSpec(stranger)).reason, 'not-followed');
const fs = await client.friendSpec(cpuFriend, 'friendly');
assert.ok(fs.ok);
const cpu = svc.player(cpuFriend);
assert.deepEqual([fs.spec.mode, fs.spec.ladder, fs.spec.format.target, fs.spec.flags.friendly, fs.spec.flags.ranked, fs.spec.rewardCtx.mode, fs.spec.rewardCtx.weight], ['friendly', 'singles', 5, true, false, 'quick', 0]);
assert.deepEqual(fs.spec.bots.far, [{ level: cpu.levels.singles, style: cpu.style, traits: null, gamePlan: null }]);
assert.equal(fs.spec.sides.far[0].name, cpu.name);
const ps = await client.friendSpec(cpuFriend, 'partner');
assert.ok(ps.ok && ps.spec.doubles && ps.spec.sides.near[1].id === cpuFriend && ps.spec.bots.near1.level === cpu.levels.doubles);
assert.equal(ps.spec.sides.far.length, 2);
const pair = (lv.doubles + cpu.levels.doubles) / 2;
for (const o of ps.spec.levels.opp) assert.ok(Math.abs(o - pair) < 0.6, `opponents near the pair's Level ${pair.toFixed(2)} (${o})`);
const rep = await client.finishMatch(fs.spec, { winner: 'near', games: [{ near: 5, far: 3 }] });
assert.ok(rep.ok && rep.counted && rep.crew === null);
assert.deepEqual([calls.at(-1).mode, calls.at(-1).friendly, calls.at(-1).weight], ['quick', true, 0], 'a friendly never moves Level');

// ---------------------------------------------------------------- the Friends screen
const root = { innerHTML: '', addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], contains: () => true, isConnected: true, closest: () => null };
globalThis.document = { getElementById: () => root, activeElement: null, head: { appendChild() {} }, createElement: () => ({}) };
const { FriendsScreen } = await import('../src/ui-crew.js');
const hosted = [], played = [], joined = [];
const ctx = {
  client, profile: () => profile, commit() {}, toast() {}, confirm: (o) => o.onOk?.(), autoRefresh: false,
  host: async (o) => { hosted.push(o); return { code: 'ROOM7' }; },
  play: async (spec) => { played.push(spec); return { winner: 'far', games: [{ near: 2, far: 5 }] }; },
  joinRoom: async (code, inv) => { joined.push([code, inv.kind]); return null; },
};
const screen = new FriendsScreen(ctx);
await screen.open();
assert.ok(root.innerHTML.includes('PAL') && root.innerHTML.includes('FRIENDLY') && root.innerHTML.includes('DOUBLES PARTNER'));
await screen.handlers.friendly.call(screen, { id: friend });
assert.deepEqual(hosted.map((h) => h.format), ['singles'], 'a real friend: the screen opens a private room');
assert.deepEqual(svc.inboxFor(friend).map((x) => [x.code, x.kind]), [['ROOM7', 'friendly']], 'and its code lands in the friend\'s inbox');
await screen.handlers.partner.call(screen, { id: friend });
assert.equal(hosted.at(-1).format, 'team');
await screen.handlers.friendly.call(screen, { id: cpuFriend });
assert.equal(played.at(-1).mode, 'friendly', 'a computer-run friend: a local match starts');
await screen.handlers.partner.call(screen, { id: cpuFriend });
assert.ok(played.at(-1).doubles);
// an invite in my inbox: JOIN hands the code to the online client
svc.follow(friend, me); svc.respondFollow(me, friend, true);
svc.sendInvite(friend, { to: me, kind: 'friendly', code: 'PALS1' });
await screen.reload();
assert.ok(root.innerHTML.includes('PAL invited you to a friendly'));
await screen.handlers['join-room'].call(screen, { id: svc.inboxFor(me)[0].id });
assert.deepEqual(joined, [['PALS1', 'friendly']]);
assert.equal(svc.inboxFor(me).length, 0);
console.log(`Social invites: ${GESTURES.length} preset gestures with a spam guard; room codes only to accepted follows, replaced by newer ones, gone after ${LIMITS.inboxTtlMs / 60_000} minutes; computer-run friends get local friendly and partner specs (never ranked); the Friends screen hosts a room for a real friend, plays locally with a computer-run one and joins from the inbox passed.`);
