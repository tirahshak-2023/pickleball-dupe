// Career match systems (design §3.1, §9.6; architecture §3.3): nothing changes
// without careerOpts; with them, effort load, graded injuries from it, the
// body's modifiers, hurt and tired bots playing carefully, and body language
// between points. Headless and deterministic; every number printed is measured.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as C from '../src/constants.js';
import * as physics from '../src/physics.js';
import * as shots from '../src/shots.js';
import * as stamina from '../src/stamina.js';
import * as moves from '../src/moves.js';
import * as ai from '../src/ai.js';
import * as ath from '../src/athlete.js';
import { Game } from '../src/game.js';
import { onlineStateHash, startOnlineMatch } from '../src/online-state.js';
import { createCareerMatch, humanPowerMul, serveQualityMul, normalizeMod, EFFORT_KEYS, INJURY_GRADES } from '../src/career-match.js';

const { seededRandom, PACE } = C;
const fold = (h, s) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; };
const hashOf = (list) => list.reduce((h, x) => fold(h, JSON.stringify(x)), 0x811c9dc5).toString(16).padStart(8, '0');

// ------------------------------------------------------------ 1. no Career, no change
// A fixed battery over the Match-B modules on default inputs (no Career, no
// plan, no traits), hashed per module. The goldens were recorded from the
// untouched modules before any Career work (2026-12-09), so any change to
// default play in these modules fails here, whatever game.js does.
// Exact fingerprints of float maths differ between Node versions and processors
// (athlete is e4ed635f on Node 22 arm64 and ff50affd on Node 26 arm64; Linux x64
// differs again), so they are compared only where they were recorded.
const RECORDED_ON = 'darwin-arm64-node26';
const HERE = `${process.platform}-${process.arch}-node${process.versions.node.split('.')[0]}`;
const MODULE_GOLDENS = { physics: '20da3559', shots: '71eb1e49', stamina: 'f278de1e', moves: '273f212b', ai: '04bcb9ee', athlete: 'ff50affd' };

function battery({ lefty = false } = {}) {
  const { COURT } = C;
  const out = {};
  {
    const r = seededRandom(101), rows = [];
    const path = new physics.Path();
    for (let i = 0; i < 60; i++) {
      const b = physics.newBall();
      Object.assign(b, { px: r() * 6 - 3, py: 0.3 + r() * 1.5, pz: -(1 + r() * 6), vx: r() * 4 - 2, vy: r() * 6 - 1, vz: 8 + r() * 12, wx: r() * 200 - 100, wy: r() * 20 - 10, wz: r() * 40 - 20 });
      physics.predictPath(b, path);
      rows.push([path.n, path.firstBounce, path.x(path.n - 1), path.y(path.n - 1), path.z(path.n - 1)]);
      const p0 = { x: r() * 6 - 3, y: 0.3 + r(), z: 1 + r() * 6 };
      const s = physics.solveShot(p0, { x: r() * 6 - 3, z: -(0.8 + r() * 5.5) }, shots.SHOTS[Object.keys(shots.SHOTS)[i % 10]]);
      const sp = physics.solvePaced(p0, { x: r() * 6 - 3, z: -(0.8 + r() * 5.5) }, r(), shots.pacedSpec(['ground', 'volley', 'serve', 'smash'][i % 4], r(), ['drive', 'flat', 'slice', 'chop', 'lob'][i % 5]));
      rows.push(s && [s.v, s.w, s.speed], sp && [sp.v, sp.speed]);
    }
    out.physics = hashOf(rows);
  }
  {
    const r = seededRandom(202), rows = [];
    const specs = Object.keys(shots.SHOTS);
    const profs = [ai.DIFFICULTY.easy, ai.DIFFICULTY.hard, ai.DIFFICULTY.pro].map((d) => ({ aim: d.aim, angle: d.angle, pace: d.pace }));
    for (let i = 0; i < 120; i++) {
      const Cp = { x: r() * 5 - 2.5, y: 0.2 + r() * 1.8, z: 0.5 + r() * 6.5 };
      const tgt = { x: r() * 5 - 2.5, z: -(0.8 + r() * 5.6) };
      const q = 0.2 + r() * 0.8, pw = 0.85 + r() * 0.15;
      try { const e = shots.executeShot(Cp, tgt, specs[i % specs.length], q, profs[i % 3], pw, r); rows.push([e.v, e.w, e.target]); } catch (err) { rows.push(String(err.message)); }
      const kind = ['ground', 'volley', 'serve', 'smash'][i % 4], style = ['drive', 'flat', 'slice', 'chop', 'lob'][i % 5];
      const pace = r(), q2 = 0.2 + r() * 0.8;
      try { const p = shots.executePaced(Cp, tgt, pace, q2, { aim: 0.32, angle: 0.78, pace: 0.03 }, kind, style, i % 2 === 0, r); rows.push([p.v, p.w, p.target]); } catch (err) { rows.push(String(err.message)); }
      rows.push(shots.shotQuality({ lead: r(), posErr: r() * 1.2, inSpeed: r() * 25, contactY: r() * 2, spec: specs[i % specs.length] }));
      rows.push(shots.humanQuality({ prep: r(), posErr: r(), inSpeed: r() * 25, contactY: r() * 2, pace: r(), moving: r() * 4, backhand: r() < 0.5, attack: r() < 0.5 }));
    }
    const path = new physics.Path();
    for (let i = 0; i < 40; i++) {
      const b = physics.newBall();
      Object.assign(b, { px: r() * 4 - 2, py: 0.6 + r(), pz: -(2 + r() * 4), vx: r() * 3 - 1.5, vy: r() * 4, vz: 7 + r() * 10, wx: r() * 100 - 50, wy: 0, wz: 0 });
      physics.predictPath(b, path);
      const fake = { side: 'near', pos: { x: r() * 4 - 2, z: 1 + r() * 6 }, hs: i % 3 ? 1 : -1, maxSpeed: 3.5 + r(), accel: 15 + r() * 5 };
      const plan = shots.planContact(fake, path, 0, { needBounce: i % 4 === 0, reactUntil: r() * 0.2, bounced: 0 });
      rows.push(plan && [plan.t, plan.C, plan.b, plan.stroke, plan.ideal, plan.feasible]);
    }
    out.shots = hashOf(rows);
  }
  {
    const r = seededRandom(303), rows = [];
    for (const fx of [stamina.NEUTRAL, stamina.staminaFx({ endurance: 5, recovery: 7, support: 3, grip: 9 })]) {
      const a = { vel: { x: 0, z: 0 }, maxSpeed: 4.1 };
      stamina.initStamina(a, 1.05, fx);
      for (let i = 0; i < 6000; i++) {
        a.vel.x = (r() * 2 - 1) * 4.2; a.vel.z = (r() * 2 - 1) * 4.2;
        stamina.tickStamina(a, 1 / 60, (i % 900) < 600);
        if (i % 97 === 0) stamina.swingCost(a, r(), r() < 0.2);
        if (i % 131 === 0) stamina.addStrain(a, r() * 0.4);
        if (i % 2000 === 1999) stamina.gameBreak(a);
        if (i % 50 === 0) rows.push([a.energy, a.spent, a.strain, a.tweaked, a.fatigueMul, stamina.qualityFactor(a), stamina.speedFactor(a), stamina.ceiling(a)]);
      }
    }
    out.stamina = hashOf(rows);
  }
  {
    const r = seededRandom(404), rows = [];
    const a = new ath.Athlete({ side: 'near', kit: ath.KITS.near, maxSpeed: 4.1, accel: 18 });
    for (let i = 0; i < 300; i++) {
      a.placeAt(r() * 7 - 3.5, 0.5 + r() * 4, Math.PI + r() * 0.6 - 0.3);
      const Cp = { x: r() * 8 - 4, y: r() * 2, z: r() * 4 };
      const plan = { b: i % 3 === 0 ? 1 : 0, C: Cp, t: r() * 1.2 };
      rows.push([moves.erneSpot(a, plan), moves.erneReachable(a, plan, 0), moves.aroundPost(Cp, a, i % 2 === 0), moves.canDive(a, Cp, r() * 2.5), moves.isTweener(a, Cp, true)]);
    }
    out.moves = hashOf(rows);
  }
  {
    const r = seededRandom(505), rows = [];
    const profiles = [ai.DIFFICULTY.easy, ai.DIFFICULTY.medium, ai.DIFFICULTY.hard, ai.DIFFICULTY.pro,
      ai.rivalProfile('hard', 'banger'), ai.rivalProfile('medium', 'dinker'), ai.rivalProfile('pro', 'lobber'), ai.rivalProfile('easy', 'counter')];
    for (let i = 0; i < 400; i++) {
      const me = new ath.Athlete({ side: 'far', kit: ath.KITS.far, maxSpeed: 3.8 + r() * 0.6, accel: 16 + r() * 4 });
      const opp = new ath.Athlete({ side: 'near', kit: ath.KITS.near });
      me.placeAt(r() * 4 - 2, -(1.5 + r() * 5.5));
      opp.placeAt(r() * 4 - 2, 1.5 + r() * 5.5);
      if (i % 5 === 0) opp.hs = lefty ? -1 : 1; // right-handers only: the default path
      const ball = physics.newBall();
      Object.assign(ball, { px: opp.pos.x, py: 0.5 + r() * 1.2, pz: opp.pos.z - 0.3, vx: r() * 3 - 1.5, vy: r() * 5, vz: -(7 + r() * 12), wx: r() * 120 - 60, wy: 0, wz: 0 });
      const served = [];
      const g = {
        ball, rallyShots: (r() * 20) | 0, doubles: false, state: 'rally', stackingEnabled: false,
        ref: { hits: 1 + ((r() * 5) | 0), lastHitter: 'near', needBounce: false, bounces: 0, live: true },
        match: { server: r() < 0.5 ? 'far' : 'near', score: { near: (r() * 11) | 0, far: (r() * 11) | 0 }, serverX: () => (r() < 0.5 ? 1 : -1) },
        opponentFor: () => opp, receiverAthlete: () => opp, startServe: (a, shot) => served.push(shot), onBotLetsGo: () => {},
      };
      g.ref.needBounce = g.ref.hits === 1 || g.ref.hits === 2;
      const brain = new ai.BotBrain(me, g, profiles[i % profiles.length], seededRandom(9000 + i));
      brain.onOpponentHit(i * 0.01);
      brain.decide(i * 0.01 + 0.2);
      const sw = me.swing;
      rows.push([brain.letGo, brain.dodge, brain.reactAt, sw && [sw.kind, sw.hand, sw.contactT, sw.C, sw.ideal, sw.shot, sw.erne, sw.tweener]]);
      const C2 = { x: r() * 6 - 3, y: 0.2 + r() * 2.2, z: -(0.4 + r() * 6.5) };
      const plan = { C: C2, b: r() < 0.6 ? 1 : 0, stroke: { kind: C2.y > 1.8 ? 'oh' : 'ground', hand: r() < 0.5 ? 1 : -1 }, ideal: { x: C2.x + 0.4, z: C2.z - 0.3 } };
      rows.push(brain.chooseShot(plan));
      if (i % 4 === 0) { brain.serve(); rows.push(served[0]); }
      rows.push(brain.homeTarget(), brain.profile);
    }
    out.ai = hashOf(rows);
  }
  {
    const r = seededRandom(606), rows = [];
    const look = new THREE.Vector3();
    for (const [side, hs] of [['near', 1], ['far', -1]]) {
      const a = new ath.Athlete({ side, kit: ath.KITS[side], maxSpeed: 4.1, accel: 18 });
      a.hs = hs;
      a.resetForMatch();
      a.energy = 0.45; a.fatigueMul = 0.95; a.tweaked = side === 'far';
      let now = 0;
      for (let f = 0; f < 1500; f++) {
        now += 1 / 60;
        if (f % 120 === 0) a.moveTarget = { x: r() * 5 - 2.5, z: a.sgn * (1 + r() * 6), urgency: 0.9 + r() * 0.1 };
        if (f % 300 === 40) a.input = { x: r() * 2 - 1, z: r() * 2 - 1 };
        if (f % 300 === 80) a.input = null;
        if (f % 200 === 60) {
          const Cp = { x: a.pos.x + r() * 2 - 1, y: 0.3 + r() * 1.6, z: a.pos.z - a.sgn * (0.3 + r() * 0.6) };
          const plan = { C: Cp, t: now + 0.4 + r() * 0.4, b: r() < 0.5 ? 1 : 0, stroke: { kind: Cp.y > 1.8 ? 'oh' : r() < 0.5 ? 'ground' : 'volley', hand: r() < 0.5 ? 1 : -1 }, ideal: { x: Cp.x + 0.6, z: Cp.z + a.sgn * 0.4 }, feasible: true };
          a.commitSwing(plan, { spec: ['drive', 'dink', 'lob', 'reset', 'smash'][f % 5], target: { x: r() * 4 - 2, z: -a.sgn * (1 + r() * 5) }, errMode: null }, now);
        }
        if (f % 400 === 300) a.react(['pump', 'shake', 'celebrate'][f % 3], now);
        if (f === 900) { a.gait = 'walk'; a.pose = 'relax'; a.moveTarget = { x: 1, z: a.sgn * 6, speed: 1.6, accel: 2.8, faceTravel: true }; }
        if (f === 1100) { a.gait = null; a.pose = 'bounce'; a.dip = { t0: now, tc: 0.5 }; }
        if (f === 1250) a.startDive(now, { x: 1, z: 0 });
        look.set(r() * 2 - 1, 1 + r(), -a.sgn * 3);
        a.update(1 / 60, now);
        a.updatePose(1 / 60, now, look);
        if (f % 5 === 0) {
          rows.push([a.pos, a.vel, a.yaw, a.hand, a.offHand, a.lunge, a.crouch, a.lean, a.roll, a.bob, a.paddleQ.toArray(), a.feet.map((x) => [x.disp, x.pitch, x.dispLift]), a.offHandTip, a.reaction, a.swing && [a.swing.lunge, a.swing.stepped]]);
        }
      }
    }
    out.athlete = hashOf(rows);
  }
  return out;
}
{
  const now = battery();
  if (HERE === RECORDED_ON) assert.deepEqual(now, MODULE_GOLDENS, 'default play in the Match-B modules is byte-for-byte as before');
  else assert.deepEqual(battery(), now, 'the same battery gives the same result twice');
  // the battery notices a change: the same bots facing a few left-handers decide differently
  assert.notEqual(battery({ lefty: true }).ai, now.ai, 'the battery is sensitive');
  console.log(`No Career: module battery identical to the untouched modules (${Object.entries(now).map(([k, v]) => `${k} ${v}`).join(', ')}).`);
}

// Whole matches without careerOpts, 2400 ticks each, onlineStateHash folded over
// every tick: recorded from the untouched pipeline at simulation version 14.
// game.js belongs to another owner; if it legitimately changes default play it
// must bump ONLINE_SIMULATION_VERSION, and then these are skipped (the module
// battery above still guards this module set).
const MATCH_GOLDENS = { version: 14, hard: 'b6aa2769', easy: '12dad1fa', lobber: 'fe0ade9b', doubles: 'e2785221', manual: 'e68ddc44', online: '7e161535' };

function matchPrints(ticks = 2400) {
  const run = (g, step = null, own = false) => {
    let h = 0x811c9dc5;
    for (let t = 0; t < ticks && g.state !== 'over'; t++) { step?.(g, t); if (!own) g.update(1 / 60); h = fold(h, onlineStateHash(g)); }
    return h.toString(16).padStart(8, '0');
  };
  const out = {};
  for (const [name, opts] of [['hard', { difficulty: 'hard', seed: 11 }], ['easy', { difficulty: 'easy', seed: 12 }],
    ['lobber', { difficulty: 'hard', seed: 21, diffProfile: ai.rivalProfile('hard', 'lobber') }], ['doubles', { difficulty: 'pro', seed: 31, doubles: true, bestOf: 3 }]]) {
    const g = new Game({ autoplay: true });
    g.newMatch({ bestOf: 1, ...opts });
    out[name] = run(g);
  }
  {
    const g = new Game({});
    g.controls = { movement: 'manual', timing: 'manual', safe: false };
    g.newMatch({ difficulty: 'medium', bestOf: 1, seed: 41 });
    const rnd = seededRandom(7), st = {};
    out.manual = run(g, (game) => {
      const live = game.ref.live && game.ref.lastHitter === 'far';
      const dx = (live ? game.ball.px : 0) - game.near.pos.x, dz = (live ? Math.max(0.5, game.ball.pz) : 3) - game.near.pos.z, dl = Math.hypot(dx, dz);
      game.moveInputs.near = dl > 0.15 ? { x: dx / dl, z: dz / dl } : { x: 0, z: 0 };
      if (game.state === 'preServe' && game.match.server === 'near' && game.time - game.stateT > 0.7) game.pressShot('drive', 'near', false, { aim: { x: -game.match.serverX() * 1.5, z: -5 } });
      if (game.state === 'dead' && game.time - game.stateT > 0.8) game.skip();
      if (live && st.hitT !== game.ref.lastHitT) { st.hitT = game.ref.lastHitT; st.style = ['drive', 'soft', 'lob', 'chop'][Math.floor(rnd() * 4)]; st.aim = { x: rnd() * 4 - 2, z: -(1 + rnd() * 4.8) }; st.done = false; }
      if (live && !st.done) { const p = game.idealContact(game.time); if (p && game.time >= p.t - 0.2) { st.done = true; game.pressShot(st.style, 'near', false, { aim: st.aim }); } }
    });
  }
  {
    const g = new Game();
    startOnlineMatch(g, { seed: 1234, format: 'partner', bestOf: 1, practice: false });
    const inputs = seededRandom(11);
    out.online = run(g, (game) => {
      const actions = inputs() < 0.03 ? [{ type: 'press', side: inputs() < 0.5 ? 'near' : 'far', style: ['drive', 'slice', 'lob'][Math.floor(inputs() * 3)] }] : [];
      const mv = () => ({ move: { x: Math.round((inputs() * 2 - 1) * 100) / 100, z: Math.round((inputs() * 2 - 1) * 100) / 100 }, aim: { x: 0, z: 0 } });
      const states = { near: mv(), far: mv() };
      states.near.aim = game.clampAim({ x: 1, z: -4 }, 'near'); states.far.aim = game.clampAim({ x: -1, z: 4 }, 'far');
      game.applyOnlineTick({ tick: (game.onlineTick || 0) + 1, states, actions });
    }, true);
  }
  return out;
}
if (C.ONLINE_SIMULATION_VERSION === MATCH_GOLDENS.version && HERE === RECORDED_ON) {
  const { version, ...want } = MATCH_GOLDENS;
  assert.deepEqual(matchPrints(), want, 'matches without careerOpts play exactly as before (every tick hashed)');
  console.log(`No Career: ${Object.keys(want).length} whole matches (singles, doubles, a rival style, manual movement, online) hash identically over 2400 ticks.`);
} else {
  console.log(`No Career: whole-match goldens skipped (simulation version ${C.ONLINE_SIMULATION_VERSION}, recorded at ${MATCH_GOLDENS.version}).`);
}
// ------------------------------------------------------------ 2. the hooks, as game.js calls them
// Until game.js creates the Career match itself (newMatch({ career })), this
// wires the agreed hooks at the agreed places: tick after tickStamina in every
// update, effort on a lunge (> 0.2 m, a hit) and a dive, rallyEnd and
// betweenPoints from onRallyEnd, rest between games.
function careerGame({ seed = 1, difficulty = 'hard', diffProfile = null, career, autoplay = true, controls = null, doubles = false, bestOf = 1 }) {
  const g = new Game({ autoplay });
  if (controls) g.controls = { ...controls };
  g.newMatch({ difficulty, bestOf, seed, diffProfile, doubles, career });
  const own = Object.values(g).find((v) => v && v.kind === 'career-match');
  if (own) return { g, c: own };
  const c = createCareerMatch(career, g);
  const proto = Game.prototype;
  g.update = function (dt) {
    const run = this.match && !this.paused && this.state !== 'replay' && this.state !== 'over';
    const live = this.state === 'rally';
    proto.update.call(this, dt);
    if (run) for (const a of this.activeAthletes()) c.tick(a, dt, live);
  };
  g.performHit = function (a) {
    const sw = a.swing, lunge = sw?.lunge ?? 0;
    proto.performHit.call(this, a);
    if (sw && sw.hit && sw.kind !== 'serve' && lunge > 0.2) c.effort(a, 'lunge', lunge);
  };
  for (const a of g.allAthletes()) a.startDive = function (now, dir) { ath.Athlete.prototype.startDive.call(this, now, dir); c.effort(this, 'dive', 1); };
  g.onRallyEnd = (info) => { c.rallyEnd(info); for (const a of g.activeAthletes()) c.betweenPoints(a); };
  g.nextGame = function (B) {
    const before = B?.nextGame;
    proto.nextGame.call(this, B);
    if (B?.nextGame && !before) for (const a of this.activeAthletes()) c.rest(a, 90, 'game');
  };
  return { g, c };
}
const playOut = (g, maxTicks = 90000, each = null) => {
  const hashes = [];
  for (let t = 0; t < maxTicks && g.state !== 'over'; t++) {
    g.update(1 / 60);
    if (g.state === 'dead' && g.time - g.stateT > 0.8) g.skip();
    each?.(t);
    if (t % 10 === 0) hashes.push(onlineStateHash(g));
  }
  return hashes;
};

const CAREER = (injuryRng) => ({
  trackEffort: true, injuryRng,
  modifiers: {
    near: [{ speed: 1.02, power: 0.97, drain: 1.1, injuries: [{ region: 'calf', grade: 'niggle' }] }],
    far: [{ quality: 0.97, startEnergy: 0.85, injuries: [{ region: 'shoulder', grade: 'minor' }] }],
  },
});
const FAR = ai.botProfileForLevel(5.25, 'counter', { bhErr: 1.4, nerves: 1.3, stamina: 0.9 });
{
  const runOnce = (injuryRng) => {
    const { g, c } = careerGame({ seed: 77, diffProfile: FAR, career: CAREER(injuryRng) });
    g.brainOf(g.far).setGamePlan({ targetSide: 'bh', corners: 0.5, slices: 0.4 }, 99);
    const hashes = playOut(g);
    return { hashes, rec: c.record(), score: g.match.history, state: g.state };
  };
  const a = runOnce(4242), b = runOnce(4242);
  assert.equal(a.state, 'over');
  assert.deepEqual(a.hashes, b.hashes, 'same seeds: the same match, tick for tick');
  assert.deepEqual(a.rec, b.rec, 'same seeds: the same effort and injuries');
  for (const side of ['near', 'far']) assert.deepEqual(Object.keys(a.rec.effort[side][0]), EFFORT_KEYS);
  console.log(`Career match, same seeds twice: identical (${a.hashes.length} state hashes, games ${JSON.stringify(a.score)}, injuries ${a.rec.injuries.length}, near effort ${JSON.stringify(a.rec.effort.near[0])}).`);
}
{
  // the Career match never draws from the match's random stream
  const { g, c } = careerGame({ seed: 5, career: CAREER(1) });
  for (let t = 0; t < 1200; t++) g.update(1 / 60);
  const before = g.rng.getState();
  for (let i = 0; i < 500; i++) for (const a of g.activeAthletes()) {
    a.vel.set(4 * Math.sin(i), 0, 4 * Math.cos(i * 1.3));
    c.tick(a, 1 / 60, true);
    if (i % 25 === 0) { c.effort(a, 'lunge', 0.4); c.effort(a, 'dive', 1); }
  }
  for (const a of g.activeAthletes()) { c.rallyEnd({}); c.betweenPoints(a); c.rest(a, 60, 'timeout'); c.rest(a, 90, 'game'); c.medical(a); }
  c.record();
  assert.equal(g.rng.getState(), before, 'injury rolls and gestures use their own streams');
  console.log('Career hooks: the shared random stream is untouched (injury and gesture streams are their own).');
}
// ------------------------------------------------------------ 3. effort and injury risk
// A person's player (manual movement) driven straight through tick/effort:
// 70 rallies of 8 s play and 10 s rest. P(injury) is exact (one minus the
// product over every effort of not being hurt, with the injury rolls switched
// off) and measured (300 injury seeds).
const DT = 1 / 60;
const runner = new ath.Athlete({ side: 'near', kit: ath.KITS.near, maxSpeed: 4.9 * PACE, accel: 21 * PACE });
function* move(dir, metres, frac) {
  const a = runner;
  let v = 0, x = 0;
  while (x < metres) {
    const left = metres - x;
    const want = Math.min(a.maxSpeed * a.fatigueMul * frac, Math.sqrt(2 * a.accel * 1.5 * left));
    v = want > v ? Math.min(want, v + a.accel * DT) : Math.max(want, v - a.accel * 1.5 * DT);
    x += v * DT;
    yield dir * v;
    if (v < 0.05 && left < 0.05) break;
  }
  while (v > 0) { v = Math.max(0, v - a.accel * 1.5 * DT); yield dir * v; }
}
function effortMatch({ seed, plan, energy = 1, manual = true, rallies = 70, never = false }) {
  const a = runner;
  stamina.initStamina(a, 1);
  a.manualMove = manual;
  const game = { activeAthletes: () => [a], isAthletePlayerControlled: () => true, match: { gameNo: 1, score: { near: 0, far: 0 } }, state: 'rally', ref: { live: true }, time: 0, doubles: false };
  const c = createCareerMatch({ injuryRng: never ? () => 0.999999 : seed }, game);
  const ps = [];
  if (never) { const risk = c.risk.bind(c); c.risk = (...args) => { const p = risk(...args); ps.push(p); return p; }; }
  for (let r = 0; r < rallies; r++) {
    let t = 0;
    for (const step of plan(r)) {
      if (step === 'dive') { c.effort(a, 'dive', 1); continue; }
      for (const vz of step) {
        a.energy = energy; a.fatigueMul = stamina.speedFactor(a);
        a.vel.set(0, 0, vz * a.sgn);
        c.tick(a, DT, true);
        t += DT;
      }
    }
    a.vel.set(0, 0, 0);
    for (; t < 8; t += DT) { a.energy = energy; a.fatigueMul = stamina.speedFactor(a); c.tick(a, DT, true); }
    c.tick(a, 10, false);
    c.rallyEnd({});
  }
  return { c, exact: 1 - ps.reduce((q, p) => q * (1 - p), 1) };
}
const chase = (dive) => [move(-1, 5.5, 1), move(1, 3.0, 1), ...(dive ? ['dive'] : [])]; // a long sprint in, a hard stop, sprint back out
const jog = () => [move(-1, 1.5, 0.35), move(1, 1.0, 0.35)];
const SCENARIOS = {
  'rare long sprints (one every 4th rally)': { plan: (r) => (r % 4 === 0 ? [move(-1, 5.5, 1)] : jog()) },
  'frequent desperate chases (two a rally, with dives)': { plan: () => [...chase(true), ...chase(true)] },
  'a hard chase every other rally, fresh': { plan: (r) => (r % 2 ? jog() : chase(false)) },
  'the same, tired (energy 0.3)': { plan: (r) => (r % 2 ? jog() : chase(false)), energy: 0.3 },
};
const injuryRates = {};
for (const [name, s] of Object.entries(SCENARIOS)) {
  const { c, exact } = effortMatch({ ...s, never: true });
  let hurt = 0;
  for (let k = 0; k < 300; k++) if (effortMatch({ ...s, seed: 1000 + k }).c.record().injuries.length) hurt++;
  injuryRates[name] = { exact, measured: hurt / 300 };
  console.log(`Injury risk, ${name}: exact ${(100 * exact).toFixed(2)}%, measured ${hurt}/300; effort ${JSON.stringify(c.record().effort.near[0])}.`);
}
{
  const [rare, frequent, fresh, tired] = Object.values(injuryRates);
  assert.ok(rare.exact < 0.01 && rare.measured <= 0.01, 'doing it rarely is safe');
  assert.ok(frequent.exact > 0.95 && frequent.measured > 0.9, 'frequent desperate chases make an injury likely');
  assert.ok(tired.exact > 2.5 * fresh.exact && tired.measured > 2 * fresh.measured, 'tiredness raises the risk');
  assert.ok(fresh.exact > rare.exact * 5, 'more hard chases, more risk');
  // a person on auto movement chooses none of the running: nothing is logged, nothing is rolled
  const auto = effortMatch({ plan: () => [...chase(true), ...chase(true)], manual: false, seed: 3 }).c.record();
  assert.deepEqual(auto.effort.near[0], Object.fromEntries(EFFORT_KEYS.map((k) => [k, 0])));
  assert.equal(auto.injuries.length, 0);
}
// ------------------------------------------------------------ 4. modifiers and injuries change the body
const loneGame = (a) => ({ activeAthletes: () => [a], isAthletePlayerControlled: () => true, match: { gameNo: 1, score: { near: 0, far: 0 } }, state: 'dead', ref: { live: false }, time: 0 });
function bodyWith(mod) {
  const a = new ath.Athlete({ side: 'near', kit: ath.KITS.near, maxSpeed: 4.9 * PACE, accel: 21 * PACE });
  stamina.initStamina(a, 1);
  if (mod) createCareerMatch({ modifiers: { near: [mod] } }, loneGame(a)).state(a);
  return a;
}
function sprintTest(mod) {
  const a = bodyWith(mod);
  a.placeAt(-5.8, 4);
  a.moveTarget = { x: 5.8, z: 4, urgency: 1 };
  let top = 0, t95 = null, now = 0;
  const trace = [];
  for (let i = 0; i < 240; i++) {
    now += DT;
    a.update(DT, now);
    stamina.tickStamina(a, DT, true);
    const v = Math.hypot(a.vel.x, a.vel.z);
    top = Math.max(top, v);
    trace.push([now, v]);
  }
  t95 = trace.find(([, v]) => v >= 0.95 * top)[0];
  return { top, t95, a };
}
{
  const base = sprintTest(null), slow = sprintTest({ speed: 0.9 }), stiff = sprintTest({ accel: 0.8 });
  const hurt = sprintTest({ injuries: [{ region: 'hamstring', grade: 'moderate' }] });
  assert.ok(Math.abs(slow.top / base.top - 0.9) < 0.005, `speed 0.9: ${slow.top / base.top}`);
  assert.ok(Math.abs(stiff.top / base.top - 1) < 0.005 && stiff.t95 > base.t95 * 1.15, `accel 0.8: ${stiff.t95} vs ${base.t95}`);
  assert.ok(Math.abs(hurt.top / base.top - 0.88) < 0.005 && hurt.t95 > base.t95, `hamstring (moderate): ${hurt.top / base.top}`);
  console.log(`Modifiers, legs: top speed x${(slow.top / base.top).toFixed(3)} with speed 0.9; time to 95% of top ${(base.t95).toFixed(3)} -> ${(stiff.t95).toFixed(3)} s with accel 0.8; a moderate hamstring strain: speed x${(hurt.top / base.top).toFixed(3)}, time to 95% ${(hurt.t95).toFixed(3)} s.`);
}
{
  // power: a bot's drive (through its brain's profile) and a person's (executePaced's power)
  const Cp = { x: 0.5, y: 0.9, z: 6.3 }, aim = { x: -1, z: -6 };
  const botSpeed = (powerMul) => {
    const s = shots.executeShot(Cp, aim, 'drive', 1, { aim: 0, angle: 0, pace: 0, ...(powerMul ? { powerMul } : {}) }, 0.96, seededRandom(3));
    return Math.hypot(s.v.x, s.v.y, s.v.z);
  };
  const arm = bodyWith({ injuries: [{ region: 'elbow', grade: 'severe' }] });
  const humanSpeed = (power) => {
    const s = shots.executePaced(Cp, aim, 0.95, 1, { aim: 0, angle: 0, pace: 0 }, 'ground', 'drive', true, seededRandom(3), power);
    return Math.hypot(s.v.x, s.v.y, s.v.z);
  };
  const b0 = botSpeed(null), b1 = botSpeed(arm.matchFx.power), h0 = humanSpeed(1), h1 = humanSpeed(humanPowerMul(arm));
  assert.ok(humanPowerMul(bodyWith(null)) === 1 && Math.abs(humanPowerMul(arm) - 0.82) < 1e-9);
  assert.ok(b1 < b0 * 0.95 && h1 < h0 * 0.95, `power: bot ${b1}/${b0}, person ${h1}/${h0}`);
  // quality: an arm injury and form, and a per-stroke coaching bonus (dinks)
  const formed = bodyWith({ quality: 0.9, shotQuality: { dink: 1.1, serve: 1.05 } });
  assert.ok(Math.abs(stamina.qualityFactor(arm) - 0.86) < 1e-9 && Math.abs(stamina.qualityFactor(formed) - 0.9) < 1e-9);
  formed.swing = { kind: 'dink', spec: 'dink', b: 1 };
  assert.ok(Math.abs(stamina.qualityFactor(formed) - 0.99) < 1e-9 && Math.abs(serveQualityMul(formed) - 0.945) < 1e-9);
  // ...which the shot's scatter feels: mean miss of the aimed spot over 400 shots
  const miss = (q) => { const r = seededRandom(8); let s = 0; for (let i = 0; i < 400; i++) { const e = shots.executeShot(Cp, aim, 'drive', q, ai.DIFFICULTY.hard, 0.96, r); s += Math.hypot(e.target.x - aim.x, e.target.z - aim.z); } return s / 400; };
  const m0 = miss(0.9), m1 = miss(0.9 * stamina.qualityFactor(arm));
  assert.ok(m1 > m0 * 1.1, `quality: miss ${m1} vs ${m0}`);
  // drain: every injury tires faster on the same running
  const tire = (mod) => { const a = bodyWith(mod); for (let i = 0; i < 3600; i++) { a.vel.set(i % 120 < 60 ? 3.6 : 0, 0, 0); stamina.tickStamina(a, DT, true); } return 1 - a.energy; };
  const d0 = tire(null), d1 = tire({ injuries: [{ region: 'wrist', grade: 'niggle' }] }), d2 = tire({ injuries: [{ region: 'wrist', grade: 'niggle' }, { region: 'knee', grade: 'moderate' }] });
  assert.ok(d1 > d0 * 1.03 && d2 > d1 * 1.1, `drain ${d0} ${d1} ${d2}`);
  assert.ok(bodyWith({ startEnergy: 0.7 }).energy <= 0.7);
  assert.equal(normalizeMod({ injuries: [{ region: 'knee', grade: 3 }, { region: 'nose', grade: 'minor' }] }).injuries[0].grade, 'moderate');
  console.log(`Modifiers, arms: a severe elbow injury drives at ${(b1 / b0 * 100).toFixed(1)}% (bot) and ${(h1 / h0 * 100).toFixed(1)}% (person) of the speed, contact quality x${stamina.qualityFactor(arm).toFixed(2)} (mean miss ${m0.toFixed(3)} -> ${m1.toFixed(3)} m); energy used in a minute of running ${d0.toFixed(3)} -> ${d1.toFixed(3)} (a niggle) -> ${d2.toFixed(3)} (plus a moderate knee).`);
}
// ------------------------------------------------------------ 5. hurt bots play carefully
// A Level 6.5 bot, healthy or with a severe shoulder injury (care without
// slower legs), against the Hard autoplayer: the same seeds, 150 rallies each.
function carefulRun(injuries) {
  const tally = { swings: 0, dives: 0, ernes: 0, kitchen: 0, attacks: 0, lunges: 0, rallies: 0, fast: 0 };
  let match = 0, g, c;
  const start = () => {
    ({ g, c } = careerGame({ seed: 600 + match++, diffProfile: ai.botProfileForLevel(6.5), career: { injuryRng: 5, modifiers: { far: [{ injuries }] } } }));
    g.brainOf(g.near).setGamePlan({ corners: 1 }, 5); // run the bot from side to side: chances to dive and stretch
    const hit = g.performHit;
    g.performHit = function (a) {
      const sw = a.swing, C0 = { y: this.ball.py };
      hit.call(this, a);
      if (a !== this.far || !sw.hit || sw.kind === 'serve') return;
      tally.swings++;
      if (sw.dove) tally.dives++;
      if (sw.erne) tally.ernes++;
      if (a.depth < 3.4 && C0.y <= 1.25 && this.near.depth < 3.4) { tally.kitchen++; if (sw.shot?.spec === 'drive') tally.attacks++; }
    };
    const end = g.onRallyEnd;
    g.onRallyEnd = (info) => { end?.(info); tally.rallies++; };
  };
  start();
  while (tally.rallies < 150) {
    g.update(1 / 60);
    if (g.state === 'dead' && g.time - g.stateT > 0.8) g.skip();
    if (g.state === 'over') { const e = c.record().effort.far[0]; tally.lunges += e.lunges; tally.fast += e.highSpeedMetres; start(); }
  }
  const e = c.record().effort.far[0];
  tally.lunges += e.lunges; tally.fast += e.highSpeedMetres;
  g.update(1 / 60); // a match that has only just begun has its Career body from its first step
  return { tally, brain: g.brainOf(g.far), far: g.far };
}
{
  const well = carefulRun([]), hurt = carefulRun([{ region: 'shoulder', grade: 'severe' }]);
  const per100 = (t, k) => (100 * t[k]) / t.swings;
  const w = well.tally, h = hurt.tally;
  // (the healthy bot gets a little careful too as it tires late in a match)
  const hb = hurt.brain;
  assert.ok(hb.care >= 0.75 && hb.d.dive < hb.base.dive * 0.4 && hb.d.erne < hb.base.erne * 0.4 && hb.d.chance < 0.6, 'a severe injury makes the bot careful');
  assert.ok(hurt.far.reachMul < 0.6 && hurt.far.reachMul < well.far.reachMul);
  assert.ok(w.dives >= 5 && per100(h, 'dives') < per100(w, 'dives') * 0.6, `dives ${h.dives}/${h.swings} vs ${w.dives}/${w.swings}`);
  // ernes are too rare in open play to count: 400 balls driven down the line at a bot on the kitchen corner
  const ernes = (injuries) => {
    let n = 0;
    for (let i = 0; i < 400; i++) {
      const me = new ath.Athlete({ side: 'far', kit: ath.KITS.far, maxSpeed: 4.3, accel: 19 });
      const opp = new ath.Athlete({ side: 'near', kit: ath.KITS.near });
      me.placeAt(2.75, -1.9);
      opp.placeAt(2.9, 5.2);
      const ball = physics.newBall();
      const p0 = { x: 3.0, y: 0.95, z: 5.0 };
      const sol = physics.solveShot(p0, { x: 3.0, z: -4.2 - (i % 7) * 0.1 }, { mode: 'clear', value: 0.12 + (i % 5) * 0.02, spin: 30, vmax: 16 });
      Object.assign(ball, { px: p0.x, py: p0.y, pz: p0.z, vx: sol.v.x, vy: sol.v.y, vz: sol.v.z, wx: sol.w.x, wy: sol.w.y, wz: sol.w.z });
      const g = {
        ball, rallyShots: 6, doubles: false, state: 'rally', stackingEnabled: false, seed: i,
        ref: { hits: 5, lastHitter: 'near', needBounce: false, bounces: 0, live: true },
        match: { score: { near: 3, far: 3 }, serverX: () => 1 }, opponentFor: () => opp, onBotLetsGo: () => {},
        activeAthletes: () => [me], isAthletePlayerControlled: () => false,
      };
      const brain = new ai.BotBrain(me, g, ai.DIFFICULTY.pro, seededRandom(70 + i));
      g.brainOf = () => brain;
      createCareerMatch({ injuryRng: 1, modifiers: { far: [{ injuries }] } }, g).state(me);
      brain.decide(0);
      if (me.swing?.erne) n++;
    }
    return n;
  };
  const e0 = ernes([]), e1 = ernes([{ region: 'shoulder', grade: 'severe' }]);
  assert.ok(e0 >= 60 && e1 < e0 * 0.6, `ernes ${e1} vs ${e0}`);
  assert.ok(h.attacks / h.kitchen < (w.attacks / w.kitchen) * 0.8, `speed-ups ${h.attacks}/${h.kitchen} vs ${w.attacks}/${w.kitchen}`);
  assert.ok(h.lunges / h.swings < w.lunges / w.swings, 'reaches less');
  console.log(`Careful bot (severe shoulder, care ${hurt.brain.care}): per 100 swings dives ${per100(w, 'dives').toFixed(2)} -> ${per100(h, 'dives').toFixed(2)}, ernes on a set-up ball ${e0}/400 -> ${e1}/400, lunges ${per100(w, 'lunges').toFixed(1)} -> ${per100(h, 'lunges').toFixed(1)}; speed-ups at the kitchen ${(100 * w.attacks / w.kitchen).toFixed(1)}% -> ${(100 * h.attacks / h.kitchen).toFixed(1)}%; high-speed metres per rally ${(w.fast / w.rallies).toFixed(2)} -> ${(h.fast / h.rallies).toFixed(2)}.`);
}
{
  // tired bots are careful too; a person's own player never is
  const { g, c } = careerGame({ seed: 9, autoplay: false, controls: { movement: 'manual', timing: 'auto', safe: true },
    career: { injuryRng: 2, modifiers: { near: [{ injuries: [{ region: 'knee', grade: 'severe' }] }] } } });
  for (let t = 0; t < 600; t++) g.update(1 / 60);
  g.far.energy = 0.25;
  c.rallyEnd({});
  assert.ok(g.brainOf(g.far).care >= 0.45, `a tired bot is careful (${g.brainOf(g.far).care})`);
  assert.equal(g.brainOf(g.near).care, undefined, 'the person is never made to hold back');
  assert.equal(g.near.reachMul, undefined);
  assert.ok(g.near.matchFx.speed < 0.85, 'but the injury is physical: slower legs');
  console.log(`Tired bot (energy 0.25): care ${g.brainOf(g.far).care}; the person's player with a severe knee: no care, top speed x${g.near.matchFx.speed.toFixed(3)}.`);
}
// ------------------------------------------------------------ 6. body language between points
const look = new THREE.Vector3(0, 1, -4);
function poseRun(kind, opts, frames = 100, still = null) {
  const a = new ath.Athlete({ side: 'near', kit: ath.KITS.near });
  a.resetForMatch();
  a.pose = 'relax';
  if (kind) a.react(kind, 0.1, opts);
  let peak = null;
  for (let f = 1; f <= frames; f++) {
    const now = f / 60;
    still?.(a, f);
    a.update(1 / 60, now);
    a.updatePose(1 / 60, now, look);
    if (f === 90) {
      const P = a.parts, mid = (u, v) => u.clone().add(v).multiplyScalar(0.5);
      peak = {
        lean: a.lean, crouch: a.crouch, offToKneeL: P.handL.position.distanceTo(P.shinL.position), padToKneeR: P.handR.position.distanceTo(P.shinR.position),
        offToThighL: P.handL.position.distanceTo(mid(P.thighL.position, P.shinL.position)), offToShoulderR: P.handL.position.distanceTo(P.upperR.position),
        stride: (a.feet[0].disp.x - a.feet[1].disp.x) * a.fwd.x + (a.feet[0].disp.z - a.feet[1].disp.z) * a.fwd.z,
      };
    }
  }
  return { a, peak };
}
{
  const pant = poseRun('pant').peak, leg = poseRun('holdLeg', { part: 'hamstring', limb: 1 }).peak;
  const arm = poseRun('holdArm', { part: 'shoulder', limb: -1 }).peak, stretch = poseRun('stretchTired').peak, idle = poseRun(null).peak;
  assert.ok(pant.lean > 0.8 && pant.offToKneeL < 0.16 && pant.padToKneeR < 0.2, `pant ${JSON.stringify(pant)}`);
  assert.ok(leg.lean > 0.45 && leg.offToThighL < 0.14, `holdLeg ${JSON.stringify(leg)}`);
  assert.ok(arm.offToShoulderR < 0.12, `holdArm ${JSON.stringify(arm)}`);
  assert.ok(stretch.lean > 0.75 && stretch.stride > 0.25 && stretch.offToKneeL < 0.2, `stretchTired ${JSON.stringify(stretch)}`);
  assert.ok(idle.lean < 0.1 && idle.offToKneeL > 0.35 && idle.offToShoulderR > 0.25, 'standing relaxed, for comparison');
  console.log(`Body language at 1.5 s: pant lean ${pant.lean.toFixed(2)} rad, hands ${pant.offToKneeL.toFixed(2)}/${pant.padToKneeR.toFixed(2)} m from the knees; holdLeg hand ${leg.offToThighL.toFixed(2)} m from the hamstring; holdArm hand ${arm.offToShoulderR.toFixed(2)} m from the paddle shoulder; stretch lean ${stretch.lean.toFixed(2)}, heel ${stretch.stride.toFixed(2)} m ahead (relaxed: lean ${idle.lean.toFixed(2)}, hand ${idle.offToKneeL.toFixed(2)} m from the knee).`);
  // what the simulation reads stays exactly as it would without the gesture
  const step = (a, f) => { if (f % 30 === 0) a.moveTarget = { x: Math.sin(f) * 0.2, z: 7 + Math.cos(f) * 0.2, urgency: 0.5 }; };
  const plain = poseRun(null, null, 240, step).a;
  for (const [kind, opts] of [['pant'], ['holdLeg', { part: 'calf', limb: -1 }], ['holdArm', { part: 'wrist' }], ['stretchTired']]) {
    const b = poseRun(kind, opts, 240, step).a;
    for (const k of ['pos', 'vel', 'lunge']) assert.ok(b[k].equals(plain[k]), `${kind} moved ${k}`);
    assert.ok(b.yaw === plain.yaw && b.swing === plain.swing && b.speed === plain.speed, `${kind} changed facing, swing or speed`);
  }
  // walking pauses a gesture; it plays once the player stands
  const walker = poseRun('pant', null, 60, (a) => { a.gait = 'walk'; a.moveTarget = { x: 0, z: 2, speed: 1.6, accel: 2.8 }; }).a;
  assert.ok((walker.reaction?.p ?? 0) < 0.15, `walking: ${walker.reaction?.p}`);
}
{
  // only between points, and never on the player holding the ball for the next serve
  const { g, c } = careerGame({ seed: 21, bestOf: 3, career: { injuryRng: 3, modifiers: { far: [{ injuries: [{ region: 'knee', grade: 'severe', limb: 'right' }] }] } } });
  while (!(g.state === 'rally' && g.ref.live)) g.update(1 / 60);
  assert.equal(c.betweenPoints(g.far), null, 'never during a live rally');
  let shown = 0, calls = 0, server = 0;
  for (let t = 0; t < 150000 && calls < 40 && g.state !== 'over'; t++) {
    g.update(1 / 60);
    if (g.state === 'dead' && g.between?.phase === 'react' && g.time - g.stateT < 1 / 60 + 1e-9) {
      if (g.serverAthlete() === g.far) { server++; assert.equal(c.betweenPoints(g.far), null, 'the server holds the ball'); continue; }
      g.far.reaction = null;
      calls++;
      const k = c.betweenPoints(g.far);
      if (k) { shown++; assert.equal(k, 'holdLeg'); assert.equal(g.far.reaction.part, 'knee'); assert.equal(g.far.reaction.limb, -g.far.hs); }
    }
  }
  assert.ok(calls >= 20 && shown >= calls * 0.6, `severe knee: shown ${shown}/${calls}`);
  console.log(`Body language: a severe knee held between ${shown} of ${calls} points (receiving); none on the ${server} points it served next; none during play.`);
}
// ------------------------------------------------------------ 7. timeouts, the medical timeout, the record
{
  const a = new ath.Athlete({ side: 'near', kit: ath.KITS.near, maxSpeed: 4.9 * PACE, accel: 21 * PACE });
  stamina.initStamina(a, 1);
  a.manualMove = true;
  const c = createCareerMatch({ injuryRng: 1, modifiers: { near: [{ injuries: [{ region: 'calf', grade: 'niggle', limb: 'left' }, { region: 'elbow', grade: 'minor' }] }] } }, loneGame(a));
  c.state(a);
  for (let i = 0; i < 12; i++) c.effort(a, 'lunge', 0.4);
  a.energy = 0.4; a.spent = 0.8;
  const load0 = c.state(a).load, e0 = a.energy;
  assert.ok(c.rest(a, 60, 'timeout').ok && a.energy > e0 + 0.2 && c.state(a).load < load0 * 0.6, 'a timeout: energy back, load down');
  const e1 = a.energy, load1 = c.state(a).load;
  c.rest(a, 90, 'game');
  const eff = Object.fromEntries(c.state(a).injuries.map((x) => [x.grade, x.effect]));
  assert.ok(eff.niggle === 0.6 && eff.minor === 1, 'between games a niggle eases; a strain does not');
  const before = { ...a.matchFx };
  const med = c.medical(a);
  assert.ok(med.ok && med.relief === 8 && med.observed.length === 2);
  assert.ok(a.matchFx.speed > before.speed && a.matchFx.power > before.power, 'treatment eases the injuries');
  const during = { ...a.matchFx };
  for (let i = 0; i < 8; i++) c.rallyEnd({});
  assert.ok(Math.abs(a.matchFx.speed - before.speed) < 1e-12 && Math.abs(a.matchFx.power - before.power) < 1e-12, 'for a few rallies only');
  assert.deepEqual(c.medical(a), { ok: false, reason: 'used', message: 'This player has already had their medical timeout.' });
  const rec = c.record();
  assert.equal(rec.injuries.length, 0);
  assert.deepEqual(rec.revealed.map((x) => [x.side, x.player, x.region, x.grade, Object.keys(x.at).join()]), [['near', 0, 'calf', 'niggle', 'game,near,far,rally'], ['near', 0, 'elbow', 'minor', 'game,near,far,rally']]);
  console.log(`Rest: a one-minute timeout took energy ${e0} -> ${e1.toFixed(3)} and load ${load0.toFixed(2)} -> ${load1.toFixed(2)}; the medical timeout eased speed x${before.speed.toFixed(4)} -> x${during.speed.toFixed(4)} and power x${before.power.toFixed(4)} -> x${during.power.toFixed(4)} for 8 rallies and put both injuries on the record.`);
}
{
  const { g, c } = careerGame({ seed: 3, doubles: true, career: { injuryRng: 9 } });
  for (let t = 0; t < 4000; t++) g.update(1 / 60);
  const rec = c.record();
  assert.ok(rec.effort.near.length === 2 && rec.effort.far.length === 2, 'one effort log per player');
  for (const side of ['near', 'far']) for (const e of rec.effort[side]) assert.deepEqual(Object.keys(e), EFFORT_KEYS);
  assert.deepEqual(JSON.parse(JSON.stringify(rec)), rec, 'JSON-safe');
  assert.ok(rec.effort.far[0].metres > 0 && rec.effort.far[1].metres > 0);
  const mr = await import('../src/match-record.js').catch(() => null);
  if (mr?.EFFORT_KEYS) assert.deepEqual(mr.EFFORT_KEYS, EFFORT_KEYS, 'the same effort keys as the match record');
  assert.deepEqual(INJURY_GRADES, ['niggle', 'minor', 'moderate', 'severe']);
}
console.log('Career match systems passed.');
