// Rollback snapshots: capture, run on, restore, run again with the same
// inputs — every tick must hash and serialize exactly as the first time.
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { seededRandom } from '../src/constants.js';
import { capture, restore } from '../src/snapshot.js';
import { onlineState, onlineStateHash, startOnlineMatch } from '../src/online-state.js';

const ticks = Number(process.argv.find((a) => a.startsWith('--ticks='))?.slice(8) || 6000);

function record(game, n, step) {
  const out = [];
  for (let i = 0; i < n; i++) {
    step(i);
    out.push([onlineStateHash(game), JSON.stringify(onlineState(game))]);
  }
  return out;
}

function check(label, game, step, total, pick) {
  let checks = 0;
  for (let t = 0; t < total; t++) {
    if (pick()) {
      const snap = capture(game);
      const objects = { near: game.near, ball: game.ball, match: game.match, ref: game.ref };
      const n = 30 + Math.floor(pick.random() * 150);
      const first = record(game, n, (i) => step(t + i));
      restore(game, snap);
      assert.equal(game.near, objects.near);
      assert.equal(game.ball, objects.ball);
      const second = record(game, n, (i) => step(t + i));
      for (let i = 0; i < n; i++) {
        if (first[i][0] !== second[i][0] || first[i][1] !== second[i][1]) {
          const a = JSON.parse(first[i][1]), b = JSON.parse(second[i][1]);
          const diff = Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
          assert.fail(`${label}: replay after restore diverged ${i} ticks after tick ${t} in ${diff.join(', ')}`);
        }
      }
      t += n;
      checks++;
    } else step(t);
  }
  return checks;
}

function picker(seed, chance) {
  const random = seededRandom(seed);
  const pick = () => random() < chance;
  pick.random = random;
  return pick;
}

// Offline autoplay, singles and doubles: brains, rng, between-points director.
for (const doubles of [false, true]) {
  const game = new Game({ autoplay: true });
  game.newMatch({ difficulty: 'pro', bestOf: 3, seed: doubles ? 99 : 42, doubles });
  const step = () => {
    game.update(1 / 60);
    if (game.state === 'over') game.newMatch({ difficulty: 'hard', bestOf: 1, seed: game.seed + 1, doubles });
  };
  const n = check(doubles ? 'autoplay doubles' : 'autoplay singles', game, step, ticks, picker(doubles ? 7 : 3, 0.01));
  assert.ok(n > 10, 'enough rollback checks ran');
  assert.ok(game.near.energy < 1 || game.far.energy < 1, 'stamina is simulated');
}

// Online: scripted inputs for both sides, including partner AIs.
for (const format of ['singles', 'partner']) {
  const game = new Game();
  startOnlineMatch(game, { seed: 1234, format, bestOf: 3, practice: false });
  const inputs = seededRandom(format === 'partner' ? 11 : 5);
  const script = [];
  const inputAt = (t) => {
    while (script.length <= t) {
      const actions = [];
      for (const side of ['near', 'far']) {
        const r = inputs();
        if (r < 0.02) actions.push({ type: 'press', side, style: ['drive', 'slice', 'lob', 'flat'][Math.floor(inputs() * 4)] });
        else if (r < 0.05) actions.push({ type: 'release', side });
      }
      const state = (side) => ({
        move: { x: Math.round((inputs() * 2 - 1) * 100) / 100, z: Math.round((inputs() * 2 - 1) * 100) / 100 },
        aim: game.clampAim({ x: inputs() * 6 - 3, z: (side === 'near' ? -1 : 1) * (1 + inputs() * 5) }, side),
      });
      const prev = script.at(-1)?.states;
      script.push({ tick: script.length + 1, states: inputs() < 0.1 || !prev ? { near: state('near'), far: state('far') } : prev, actions });
    }
    return script[t];
  };
  const step = (t) => {
    const frame = inputAt(t);
    game.applyOnlineTick({ ...frame, tick: game.onlineTick + 1 });
  };
  const n = check(`online ${format}`, game, step, ticks, picker(format === 'partner' ? 17 : 13, 0.01));
  assert.ok(n > 10);
}

// Fields the lead added later are captured without changes to snapshot.js.
{
  const game = new Game({ autoplay: true });
  game.newMatch({ difficulty: 'pro', bestOf: 1, seed: 77 });
  let guard = 0;
  while (!(game.preRallyMatch && game.between) && guard++ < 20000) game.update(1 / 60);
  assert.ok(game.preRallyMatch && game.between, 'reached a dead ball with a pre-rally match copy');
  const snap = capture(game);
  const pre = game.preRallyMatch, between = game.between, energy = game.near.energy;
  const checked = between.momentumChecked;
  game.preRallyMatch = { ...pre, score: { near: 99, far: 99 } };
  between.momentumChecked = !checked;
  game.near.energy = -1;
  game.near.lateField = 1;
  restore(game, snap);
  assert.equal(game.preRallyMatch, pre);
  assert.equal(game.between.momentumChecked, checked);
  assert.equal(game.near.energy, energy);
  assert.equal('lateField' in game.near, false);
}

// Cost of one capture + restore on a doubles match in play.
const game = new Game({ autoplay: true });
game.newMatch({ difficulty: 'pro', bestOf: 1, seed: 5, doubles: true });
for (let i = 0; i < 900; i++) game.update(1 / 60);
let snap;
for (let i = 0; i < 200; i++) { snap = capture(game); restore(game, snap); }
const reps = 2000;
const t0 = performance.now();
for (let i = 0; i < reps; i++) snap = capture(game);
const t1 = performance.now();
for (let i = 0; i < reps; i++) restore(game, snap);
const t2 = performance.now();
const cap = (t1 - t0) / reps, res = (t2 - t1) / reps;
console.log(`Snapshot: ${snap.nodes.length / 4} objects; capture ${cap.toFixed(3)} ms, restore ${res.toFixed(3)} ms (doubles).`);
console.log('Rollback snapshots replay identically (singles, doubles, online singles and partner).');
