import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { seededRandom } from '../src/constants.js';
import { onlineStateHash } from '../src/online-state.js';
import { chooseBackhandGrip } from '../src/shots.js';
import { Athlete, KITS } from '../src/athlete.js';
import * as THREE from 'three';

const a = seededRandom(42), b = seededRandom(42);
assert.deepEqual(Array.from({ length: 10 }, a), Array.from({ length: 10 }, b));
assert.notEqual(seededRandom(42)(), seededRandom(43)());

assert.equal(chooseBackhandGrip({ hand: -1, kind: 'ground', style: 'drive' }), 'double');
assert.equal(chooseBackhandGrip({ hand: -1, kind: 'dink', style: 'drive', lateralReach: 0.2 }), 'double');
assert.equal(chooseBackhandGrip({ hand: -1, kind: 'dink', style: 'drive', lateralReach: 1.0 }), 'single');
assert.equal(chooseBackhandGrip({ hand: -1, kind: 'ground', style: 'slice' }), 'single');
assert.equal(chooseBackhandGrip({ hand: -1, kind: 'volley', style: 'drive' }), 'single');

const plan = {
  C: { x: -0.5, y: 0.8, z: 0.5 }, t: 0.7, b: 1,
  stroke: { kind: 'ground', hand: -1 }, ideal: { x: 0, z: 0 }, feasible: true,
};
const athlete = new Athlete({ side: 'near', kit: KITS.near });
const swing = athlete.commitSwing(plan, { spec: 'drive', target: { x: 0, z: -5 } }, 0);
assert.equal(swing.twoHanded, true);
for (let frame = 1; frame <= 29; frame++) {
  const now = frame / 60;
  athlete.update(1 / 60, now);
  athlete.updatePose(1 / 60, now, new THREE.Vector3(0, 1, 0));
}
assert.ok(Math.abs(athlete.offHand.distanceTo(athlete.hand) - 0.085) < 0.02);
for (let frame = 69; frame <= 74; frame++) {
  const now = frame / 60;
  athlete.update(1 / 60, now);
  athlete.updatePose(1 / 60, now, new THREE.Vector3(0, 1, 0));
}
assert.ok(athlete.offHand.distanceTo(athlete.hand) > 0.15);

function create(seed) {
  const game = new Game({ autoplay: true });
  game.newMatch({ difficulty: 'medium', bestOf: 1, seed });
  return game;
}

const first = create(123456);
const second = create(123456);
for (let tick = 0; tick < 900; tick++) {
  first.update(1 / 60);
  second.update(1 / 60);
  assert.equal(onlineStateHash(first), onlineStateHash(second), `simulation diverged at tick ${tick}`);
}

const online = new Game();
online.time = 123;
online.clock = 456;
online.newMatch({ bestOf: 1, seed: 777, online: true, localSide: 'far' });
assert.equal(online.time, 0);
assert.equal(online.clock, 0);
assert.equal(online.bot, null);
assert.equal(online.nearBot, null);
assert.equal(online.clampAim({ x: 1, z: 4 }, 'far').z, 4);

const replayHints = [];
const transitionHud = new Proxy({}, {
  get: (_, property) => property === 'replayHint' ? (show) => replayHints.push(show) : () => {},
});
const onlinePoint = new Game({ hud: transitionHud });
onlinePoint.newMatch({ bestOf: 1, seed: 778, online: true });
onlinePoint.recorder = {};
onlinePoint.state = 'rally';
onlinePoint.ref.live = true;
onlinePoint.rallyShots = 1;
onlinePoint.endRally('far', 'OUT', 'error');
assert.equal(onlinePoint.between.phase, 'routine');
assert.equal(onlinePoint.between.routine.left, 0);
assert.equal(replayHints.at(-1), false);
let transitionTime = 0;
while (onlinePoint.state === 'dead' && transitionTime < 1) {
  onlinePoint.update(1 / 60);
  transitionTime += 1 / 60;
}
assert.equal(onlinePoint.state, 'preServe');
assert.ok(transitionTime <= 0.55, `online point transition took ${transitionTime.toFixed(2)}s`);

console.log('Deterministic simulation, online-side setup, and contextual backhands passed.');
