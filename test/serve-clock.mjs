// Online, a server who never serves faults 10 seconds after the score call (USA Pickleball's 10-second rule), so the
// other player is never stuck at the serve. Offline nobody is kept waiting, so no clock.
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { startOnlineMatch } from '../src/online-state.js';
import { SERVE_CLOCK } from '../src/constants.js';

const run = (online) => {
  const g = new Game({ autoplay: false });
  if (online) startOnlineMatch(g, { seed: 7, format: 'singles', toss: null });
  else g.newMatch({ seed: 7, practice: false });
  let waited = 0, armedAt = null, ended = null;
  const score0 = JSON.stringify(g.match.score), server0 = g.match.server;
  for (let i = 0; i < 60 * 150 && !ended; i++) {
    g.update(1 / 60);
    if (g.state === 'preServe' && armedAt === null) armedAt = g.time;
    if (armedAt !== null && g.state !== 'preServe') ended = { after: g.time - armedAt, state: g.state };
    waited = armedAt === null ? 0 : g.time - armedAt;
  }
  return { armedAt, ended, waited, score0, server0, serverNow: g.match.server, score: JSON.stringify(g.match.score) };
};

const on = run(true);
assert.ok(on.armedAt !== null, 'online: the score was called');
assert.ok(on.ended, 'online: the serve clock ended the wait');
assert.ok(Math.abs(on.ended.after - SERVE_CLOCK) < 0.1, `online: after ${SERVE_CLOCK} s (was ${on.ended.after.toFixed(2)})`);
assert.notEqual(on.serverNow, on.server0, 'online: a late serve is a fault: side out in singles');

const off = run(false);
if (off.armedAt !== null) assert.ok(!off.ended || off.ended.after > SERVE_CLOCK + 5 || off.ended.state !== 'dead', 'offline: no serve clock');
console.log(`serve clock: online fault after ${on.ended.after.toFixed(2)} s and side out; offline the serve waits (${off.waited.toFixed(0)} s)`);
