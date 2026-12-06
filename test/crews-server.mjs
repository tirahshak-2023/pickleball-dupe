// Shared crews over HTTP: auth, rate limits, persistence, and the same rules as the service.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGameServer } from '../server/index.js';

const dir = mkdtempSync(join(tmpdir(), 'crews-'));
const file = join(dir, 'crews.json');
let app = createGameServer({ crewFile: file });
let { port } = await app.listen(0);
const call = (who, op, args = {}, id = who.id, key = who.key) =>
  fetch(`http://127.0.0.1:${port}/api/crew`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, key, op, args }) }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
const me = (id) => ({ id, key: `secret-key-for-${id}-0123456789` });
const ava = me('pavaava001'), ben = me('pbenben002'), cai = me('pcaicai003');
for (const [p, name] of [[ava, 'Ava'], [ben, 'Ben'], [cai, 'Cai']]) assert.ok((await call(p, 'hello', { card: { name, level: 6, rating: 1200, look: { skin: 1, top: '#112233' } } })).ok);

// auth: the id is claimed by its first key; strangers and unknown ids are refused
assert.equal((await call(ava, 'mine', {}, ava.id, 'wrong-key-wrong-key-wrong')).status, 403);
assert.equal((await call(me('pnobody999'), 'mine')).status, 401);
assert.equal((await call(ava, 'mine', {}, 'BAD!', ava.key)).status, 400);
assert.equal((await call(ava, 'nope')).reason, 'unknown-op');

// crew life through the API
const made = await call(ava, 'create', { name: 'Server Crew', tag: 'svc', policy: 'request' });
assert.ok(made.ok, made.message);
const cid = made.crew.id;
assert.equal((await call(ben, 'join', { crewId: cid })).requested, true);
assert.equal((await call(ben, 'decideRequest', { crewId: cid, playerId: ben.id, accept: true })).reason, 'not-member');
assert.ok((await call(ava, 'decideRequest', { crewId: cid, playerId: ben.id, accept: true })).joined);
const mine = await call(ben, 'mine');
assert.equal(mine.crew.name, 'SERVER CREW');
assert.equal(mine.me.can.editBanner, false);
assert.equal((await call(ava, 'mine')).me.can.editBanner, true);
assert.ok((await call(ben, 'deposit', { crewId: cid, amount: 900 })).ok);
assert.equal((await call(ben, 'setBanner', { crewId: cid, primary: '#445566' })).reason, 'no-permission');
assert.ok((await call(ava, 'setBanner', { crewId: cid, primary: '#445566' })).ok);
assert.equal((await call(ava, 'leave')).reason, 'transfer-captain');
assert.ok((await call(ava, 'setRole', { crewId: cid, playerId: ben.id, role: 'treasurer', on: true })).ok);
const al = await call(ben, 'raiseAllotment', { crewId: cid, to: ava.id, amount: 100 });
assert.ok(al.ok);
assert.ok((await call(ava, 'decideAllotment', { crewId: cid, id: al.allotment.id, approve: true })).approved);
assert.equal((await call(ava, 'mine')).payout, 100);
assert.equal((await call(ava, 'claim')).coins, 100);
assert.equal((await call(ava, 'mine')).payout, 0);
// directory and strangers
const dirv = await call(cai, 'directory', { query: 'server' });
assert.equal(dirv.crews.length, 1);
assert.equal(dirv.crews[0].treasury, undefined, 'the directory never shows the treasury');
assert.equal((await call(cai, 'view', { crewId: cid })).member, false);
// follow by friend code
const code = (await call(ben, 'mine')).code;
assert.ok((await call(ava, 'follow', { code })).ok);
assert.equal((await call(ava, 'viewProfile', { playerId: ben.id })).reason, 'not-followed');
assert.ok((await call(ben, 'respondFollow', { playerId: ava.id, accept: true })).offerBack);
const prof = await call(ava, 'viewProfile', { playerId: ben.id });
assert.ok(prof.ok && prof.profile.crew.tag === 'SVC' && prof.profile.level === 6);
// a time window shorter than an hour is refused
const now = Date.now();
assert.equal((await call(ava, 'createEvent', { crewId: cid, kind: 'doubles', windows: [{ start: now + 3_600_000, end: now + 3_600_000 + 60_000 }] })).reason, 'bad-window');
assert.ok((await call(ava, 'createEvent', { crewId: cid, kind: 'doubles', windows: [{ start: now + 3_600_000, end: now + 4 * 3_600_000 }] })).ok);

// rate limit and body size
let limited = 0;
for (let i = 0; i < 60; i++) if ((await call(cai, 'directory')).status === 429) limited++;
assert.ok(limited > 0, 'a flood of requests is rate limited');
const big = await fetch(`http://127.0.0.1:${port}/api/crew`, { method: 'POST', body: 'x'.repeat(20_000) }).then((r) => r.status).catch(() => 'closed');
assert.ok(big === 413 || big === 'closed', 'oversized body refused');
assert.equal((await fetch(`http://127.0.0.1:${port}/api/crew`)).status, 405);

// persistence: a restart keeps crews and keys
app.crews.flush();
await app.close();
app = createGameServer({ crewFile: file });
({ port } = await app.listen(0));
const again = await call(ava, 'mine');
assert.equal(again.crew.name, 'SERVER CREW');
assert.equal((await call(ava, 'mine', {}, ava.id, 'wrong-key-wrong-key-wrong')).status, 403, 'keys survive a restart');
await app.close();
rmSync(dir, { recursive: true, force: true });
console.log('Crews server: auth, roles, treasury approval, follow, windows, rate limit and persistence passed.');
