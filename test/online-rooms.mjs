// Online rooms: names and kits, formats and lengths in matchmaking, private
// room codes, the ready-to-skip warm-up, stamped inputs and the new press.
import assert from 'node:assert/strict';
import { ONLINE_SIMULATION_VERSION } from '../src/constants.js';
import { sanitizeName, sanitizeKit } from '../src/online-state.js';
import { KITS } from '../src/athlete.js';
import { createGameServer } from '../server/index.js';

function client(url) {
  const socket = new WebSocket(url);
  const messages = [];
  const waiters = [];
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    for (let i = 0; i < waiters.length; i++) {
      if (waiters[i].predicate(message)) {
        const [waiter] = waiters.splice(i, 1);
        clearTimeout(waiter.timer);
        waiter.resolve(message);
        return;
      }
    }
    messages.push(message);
  });
  const peer = {
    socket,
    messages,
    open: new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    }),
    send(message) { socket.send(JSON.stringify({ simulationVersion: ONLINE_SIMULATION_VERSION, ...message })); },
    waitFor(predicate, timeout = 6000) {
      const index = messages.findIndex(predicate);
      if (index >= 0) return Promise.resolve(messages.splice(index, 1)[0]);
      return new Promise((resolve, reject) => {
        const waiter = {
          predicate, resolve,
          timer: setTimeout(() => reject(new Error(`timed out; got ${messages.map((m) => m.type).slice(-12).join(',')}`)), timeout),
        };
        waiters.push(waiter);
      });
    },
  };
  return peer;
}

const type = (t) => (message) => message.type === t;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// sanitising
assert.equal(sanitizeName('  ann  a!<b>  '), 'ANN AB');
assert.equal(sanitizeName("o'neil-smith jr."), "O'NEIL-SMITH");
assert.equal(sanitizeName('@@@'), null);
const kit = sanitizeKit({ shirt: '#ABCDEF', shorts: 'red', headwear: 'crown', glasses: 'yes', number: '123', extra: 1 }, 'zoe', KITS.near);
assert.equal(kit.name, 'ZOE');
assert.equal(kit.shirt, '#abcdef');
assert.equal(kit.shorts, KITS.near.shorts);
assert.equal(kit.headwear, KITS.near.headwear);
assert.equal(kit.glasses, false);
assert.equal(kit.number, KITS.near.number);
assert.equal(kit.extra, undefined);

const app = createGameServer({ serveStatic: false, trackInputs: true, codeIdleMs: 400 });
const address = await app.listen(0);
const url = `ws://127.0.0.1:${address.port}/match`;
const peers = [];
const open = async () => { const peer = client(url); peers.push(peer); await peer.open; return peer; };

try {
  // matchmaking pairs only the same format; every online match is one game to 5,
  // so an older client asking for best of 3 is paired too; names and kits are relayed
  const a = await open(), b = await open(), c = await open();
  a.send({ type: 'join', format: 'singles', bestOf: 1, name: 'ana', kit: { shirt: '#123456' } });
  b.send({ type: 'join', format: 'partner', bestOf: 1, name: 'ben' });
  c.send({ type: 'join', format: 'singles', bestOf: 3, name: 'ana', kit: { shirt: '#123456' } });
  const [ma, mc] = await Promise.all([a.waitFor(type('matched')), c.waitFor(type('matched'))]);
  assert.equal(b.messages.some(type('matched')), false, 'another format is not paired');
  assert.deepEqual(ma.slots, mc.slots, 'both players see identical names and kits');
  assert.equal(ma.bestOf, 1);
  assert.equal(mc.bestOf, 1, 'a best of 3 request is played as one game');
  assert.equal(ma.target, 5);
  assert.equal(ma.slots.near1, null);
  const names = [ma.slots.near0.name, ma.slots.far0.name].sort();
  assert.deepEqual(names, ['ANA', 'ANA 2'], 'equal names are told apart');
  assert.notEqual(ma.slots.near0.kit.shirt, ma.slots.far0.kit.shirt, 'the far team changes a clashing shirt');
  assert.equal(ma.slots.near0.kit.name, ma.slots.near0.name);

  // stamped inputs wait for their tick; late ones apply at once; far-ahead stamps are clamped
  const room = [...app.rooms.values()].find((r) => r.id === ma.roomId);
  const side = ma.side;
  const now = room.tick;
  a.send({ type: 'press', side, style: 'drive', seq: 1, tick: now + 12 });
  a.send({ type: 'release', side, seq: 2, tick: now + 14 });
  await sleep(450);
  const log = room.inputLog.filter((i) => i.side === side);
  assert.equal(log[0].applied, now + 12, 'a press stamped ahead is applied at its tick');
  assert.equal(log[1].applied, now + 14);
  const at = room.tick;
  a.send({ type: 'press', side, style: 'drive', seq: 3, tick: at - 20 });
  a.send({ type: 'release', side, seq: 4, tick: at + 500 });
  await sleep(150);
  const late = room.inputLog.find((i) => i.seq === 3), far = room.inputLog.find((i) => i.seq === 4);
  assert.ok(late && late.applied > late.stamp && late.applied <= at + 6, 'a late input is applied when it arrives');
  assert.ok(!far || far.stamp <= at + 31, 'stamps are clamped to 30 ticks ahead');
  a.send({ type: 'press', side, style: 'drive', seq: 3, tick: at });
  await sleep(100);
  assert.equal(room.inputLog.filter((i) => i.seq === 3).length, 1, 'a repeated seq is ignored');
  const frame = await a.waitFor((m) => m.type === 'tick' && m.acks[side] >= 3);
  assert.ok(frame.acks[side] >= 3, 'frames acknowledge applied inputs');

  // new single-press controls: soft / chop, attack flag, locked aim
  const aim = { x: 1.25, z: side === 'near' ? -4.5 : 4.5 };
  a.send({ type: 'press', side, style: 'chop', attack: true, aim, seq: 10, tick: room.tick + 3 });
  const withPress = await a.waitFor((m) => m.type === 'tick' && m.actions.some((x) => x.style === 'chop'));
  const action = withPress.actions.find((x) => x.style === 'chop');
  assert.deepEqual(action, { type: 'press', side, style: 'chop', attack: true, aim, tick: withPress.tick });
  a.send({ type: 'press', side, style: 'soft', attack: 'yes', seq: 11 });
  assert.match((await a.waitFor(type('error'))).message, /attack/);
  a.send({ type: 'press', side, style: 'soft', aim: { x: 0, z: side === 'near' ? 4 : -4 }, seq: 12 });
  assert.match((await a.waitFor(type('error'))).message, /aim/);

  // both ready: the warm-up ends early, and the match is to 5
  a.send({ type: 'ready' });
  const readyState = await c.waitFor(type('ready-state'));
  assert.equal(readyState.ready[side], true);
  c.send({ type: 'ready' });
  const start = await a.waitFor(type('match-start'));
  assert.ok(start.tick < 30 * 60, 'warm-up skipped');
  assert.equal(room.game.match.target, 5);
  assert.equal(room.game.match.winBy, 2);
  assert.equal(room.game.practice, false);

  // private rooms: code, join (any case), friend doubles with AI partners
  const host = await open(), friend = await open(), stranger = await open();
  host.send({ type: 'host', format: 'partner', bestOf: 3, name: 'hana' });
  const hosted = await host.waitFor(type('hosted'));
  assert.match(hosted.code, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/);
  stranger.send({ type: 'join', code: 'ZZZZZ', name: 'x' });
  assert.equal((await stranger.waitFor(type('error'))).code, 'room-not-found');
  friend.send({ type: 'join', code: hosted.code.toLowerCase(), name: 'fred', format: 'singles', bestOf: 1 });
  const [mh, mf] = await Promise.all([host.waitFor(type('matched')), friend.waitFor(type('matched'))]);
  assert.equal(mh.format, 'partner');
  assert.equal(mf.bestOf, 1, 'the host chooses the format; every online match is one game');
  assert.equal(mf.private, true);
  assert.deepEqual(mh.slots, mf.slots);
  for (const id of ['near1', 'far1']) {
    assert.equal(mf.slots[id].kind, 'ai');
    assert.ok(mf.slots[id].name && !['HANA', 'FRED'].includes(mf.slots[id].name));
    assert.equal(mf.slots[id].kit.shirt, mf.slots[id[0] === 'n' ? 'near0' : 'far0'].kit.shirt, 'AI partners wear their team colours');
  }
  assert.notEqual(mf.slots.near1.name, mf.slots.far1.name);
  const again = await open();
  again.send({ type: 'join', code: hosted.code });
  assert.equal((await again.waitFor(type('error'))).code, 'room-not-found', 'a code works once');

  // an unused code expires
  const idle = await open();
  idle.send({ type: 'host', format: 'singles', bestOf: 1 });
  const idleCode = (await idle.waitFor(type('hosted'))).code;
  assert.equal((await idle.waitFor(type('error'), 2000)).code, 'room-expired');
  assert.equal(app.invites.has(idleCode), false);
} finally {
  for (const peer of peers) if (peer.socket.readyState === WebSocket.OPEN) peer.socket.close();
  await app.close();
}
console.log('Online rooms: names and kits, format/length matchmaking, private codes, ready skip, stamped inputs and single-press actions passed.');
