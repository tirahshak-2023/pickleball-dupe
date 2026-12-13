// Shared crews over HTTP (POST /api/crew): auth, the computer-run world,
// roles, two-signature spends, follow and profile cards, match invites in the
// inbox, windows, rate limits and persistence. Same rules as the service.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGameServer } from '../server/index.js';
import { STATE_VERSION } from '../src/crew-service.js';

const dir = mkdtempSync(join(tmpdir(), 'crews-'));
const file = join(dir, 'crews.json');
let app = createGameServer({ crewFile: file });
let { port } = await app.listen(0);
const call = (who, op, args = {}, id = who.id, key = who.key) =>
  fetch(`http://127.0.0.1:${port}/api/crew`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, key, op, args }) }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
const me = (id) => ({ id, key: `secret-key-for-${id}-0123456789` });
const ava = me('pavaava001'), ben = me('pbenben002'), cai = me('pcaicai003');
const card = (name, lv) => ({ card: { name, levels: { singles: lv, doubles: lv - 0.1, mixed: lv - 0.2 }, chests: 2, look: { skin: 1, top: '#112233', hair: 'ponytail' } } });
for (const [p, name, lv] of [[ava, 'Ava', 4.2], [ben, 'Ben', 3.9], [cai, 'Cai', 3.1]]) assert.ok((await call(p, 'hello', card(name, lv))).ok);

// auth: an id is claimed by its first key; strangers and unknown ids are refused
assert.equal((await call(ava, 'mine', {}, ava.id, 'wrong-key-wrong-key-wrong')).status, 403);
assert.equal((await call(me('pnobody999'), 'mine')).status, 401);
assert.equal((await call(ava, 'mine', {}, 'BAD!', ava.key)).status, 400);
assert.equal((await call(ava, 'nope')).reason, 'unknown-op');

// the server has computer-run crews for everyone, across the Level bands
const world = await call(cai, 'directory', { limit: 60 });
assert.ok(world.ok && world.crews.length >= 10, 'rival crews exist from the start');
const levels = world.crews.map((c) => c.level);
assert.ok(Math.min(...levels) < 3 && Math.max(...levels) > 6.5, `crews span the bands (${Math.min(...levels)} to ${Math.max(...levels)})`);
// a computer-run player's id cannot be claimed by a browser
const agents = await call(cai, 'agents', { near: 3 });
assert.ok(agents.ok && agents.players.length > 0);
assert.equal((await call(me(agents.players[0].id), 'hello', card('Thief', 5))).status, 403);

// crew life through the API
const made = await call(ava, 'create', { name: 'Server Crew', tag: 'svc', policy: 'request', size: 18 });
assert.ok(made.ok, made.message);
const cid = made.crew.id;
assert.equal((await call(ben, 'join', { crewId: cid })).requested, true);
assert.equal((await call(ben, 'decideRequest', { crewId: cid, playerId: ben.id, accept: true })).reason, 'not-member');
assert.ok((await call(ava, 'decideRequest', { crewId: cid, playerId: ben.id, accept: true })).joined);
let mine = await call(ben, 'mine');
assert.equal(mine.crew.name, 'SERVER CREW');
assert.equal(mine.crew.capacity, 18);
assert.equal(mine.me.can.raiseSpend, false);
assert.equal((await call(ava, 'mine')).me.can.raiseSpend, true);
assert.ok((await call(ben, 'deposit', { crewId: cid, amount: 900 })).ok);
assert.equal((await call(ben, 'raiseSpend', { crewId: cid, kind: 'banner', primary: '#445566' })).reason, 'no-permission');
assert.equal((await call(ava, 'raiseSpend', { crewId: cid, kind: 'travel' })).reason, 'bad-kind');
assert.equal((await call(ava, 'leave')).reason, 'transfer-captain');
assert.ok((await call(ava, 'setRole', { crewId: cid, playerId: ben.id, role: 'treasurer', on: true })).ok);
// a spend: raised by the Treasurer, paid only after the Captain signs
const sp = await call(ben, 'raiseSpend', { crewId: cid, kind: 'banner', primary: '#445566', emblem: 'star' });
assert.ok(sp.ok && sp.signedAs === 'treasurer');
mine = await call(ava, 'mine');
const card0 = mine.crew.spends[0];
assert.ok(card0.canSign && card0.signAs === 'captain' && card0.signed.treasurer === 'BEN' && card0.signed.captain === null, 'the pending card shows who signed');
assert.equal((await call(ben, 'signSpend', { crewId: cid, id: sp.spend.id })).reason, 'same-person');
assert.ok((await call(ava, 'signSpend', { crewId: cid, id: sp.spend.id })).approved);
mine = await call(ava, 'mine');
assert.equal(mine.crew.primary, '#445566');
assert.equal(mine.crew.treasury, 700);
// a prize bonus to a member's own Coins
const bo = await call(ben, 'raiseSpend', { crewId: cid, kind: 'bonus', to: [ava.id], each: 100 });
assert.ok((await call(ava, 'signSpend', { crewId: cid, id: bo.spend.id })).approved);
assert.equal((await call(ava, 'mine')).payout, 100);
assert.equal((await call(ava, 'claim')).coins, 100);
assert.equal((await call(ava, 'mine')).payout, 0);
// directory and strangers
const dirv = await call(cai, 'directory', { query: 'server' });
assert.equal(dirv.crews.length, 1);
assert.equal(dirv.crews[0].treasury, undefined, 'the directory never shows the treasury');
assert.equal((await call(cai, 'view', { crewId: cid })).member, false);
assert.equal((await call(cai, 'join', { crewId: cid })).requested, true);
// follow by friend code; the profile card only after the accept
const code = (await call(ben, 'mine')).code;
assert.ok((await call(ava, 'follow', { code })).ok);
assert.equal((await call(ava, 'viewProfile', { playerId: ben.id })).reason, 'not-followed');
assert.ok((await call(ben, 'respondFollow', { playerId: ava.id, accept: true })).offerBack);
const prof = await call(ava, 'viewProfile', { playerId: ben.id });
assert.ok(prof.ok);
assert.equal(prof.profile.crew.tag, 'SVC');
assert.deepEqual(prof.profile.levels, { singles: 3.9, doubles: 3.8, mixed: 3.7 });
assert.equal(prof.profile.ranks.singles, 'Intermediate');
assert.equal(prof.profile.chests, 2);
assert.ok(prof.profile.crew.roles.includes('treasurer'));
// a match invite: a private room code to a followed player's inbox
assert.equal((await call(ava, 'sendInvite', { playerId: ben.id, kind: 'friendly', code: 'no' })).reason, 'bad-code');
assert.equal((await call(cai, 'sendInvite', { playerId: ben.id, kind: 'friendly', code: 'ABCDE' })).reason, 'not-followed');
assert.ok((await call(ava, 'sendInvite', { playerId: ben.id, kind: 'partner', code: 'abcde' })).ok);
const inbox = (await call(ben, 'mine')).inbox;
assert.equal(inbox.length, 1);
assert.deepEqual([inbox[0].code, inbox[0].kind, inbox[0].format, inbox[0].fromName], ['ABCDE', 'partner', 'team', 'AVA']);
assert.ok((await call(ben, 'dismissInvite', { id: inbox[0].id })).ok);
assert.equal((await call(ben, 'inbox')).inbox.length, 0);
// windows shorter than an hour are refused; a member match needs a crew-mate or a crew member
const now = Date.now();
assert.equal((await call(ava, 'createEvent', { crewId: cid, kind: 'practice', windows: [{ start: now + 3_600_000, end: now + 3_600_000 + 60_000 }] })).reason, 'bad-window');
assert.ok((await call(ava, 'createEvent', { crewId: cid, kind: 'practice', windows: [{ start: now + 3_600_000, end: now + 4 * 3_600_000 }] })).ok);
assert.ok((await call(ava, 'createEvent', { crewId: cid, kind: 'duel', opponents: [ben.id], windows: [{ start: now + 3_600_000, end: now + 4 * 3_600_000 }] })).ok);
const battle = await call(ava, 'createEvent', { crewId: cid, kind: 'battle', invite: [world.crews[0].id], windows: [{ start: now + 3_600_000, end: now + 4 * 3_600_000 }] });
assert.ok(battle.ok, battle.message);
assert.equal((await call(ava, 'mine')).events.length, 3);

// rate limit and body size
let limited = 0;
for (let i = 0; i < 60; i++) if ((await call(cai, 'directory')).status === 429) limited++;
assert.ok(limited > 0, 'a flood of requests is rate limited');
const big = await fetch(`http://127.0.0.1:${port}/api/crew`, { method: 'POST', body: 'x'.repeat(20_000) }).then((r) => r.status).catch(() => 'closed');
assert.ok(big === 413 || big === 'closed', 'oversized body refused');
assert.equal((await fetch(`http://127.0.0.1:${port}/api/crew`)).status, 405);

// persistence: a restart keeps crews, events, the world and keys
app.crews.flush();
await app.close();
assert.equal(JSON.parse(readFileSync(file, 'utf8')).state.v, STATE_VERSION);
app = createGameServer({ crewFile: file });
({ port } = await app.listen(0));
const again = await call(ava, 'mine');
assert.equal(again.crew.name, 'SERVER CREW');
assert.equal(again.events.length, 3);
assert.equal((await call(ava, 'directory', { limit: 60 })).crews.length, world.crews.length + 1, 'the world is not seeded twice');
assert.equal((await call(ava, 'mine', {}, ava.id, 'wrong-key-wrong-key-wrong')).status, 403, 'keys survive a restart');
await app.close();
rmSync(dir, { recursive: true, force: true });
console.log(`Crews server: auth, ${world.crews.length} computer-run crews from Level ${Math.min(...levels)} to ${Math.max(...levels)}, roles, two-signature spends, follow and cards, room-code invites, windows, rate limit and persistence passed.`);
