// Headless check of the human control path: a simple scripted "human" plays
// through the real inputs (aim + press/hold/release) against each CPU level.
// Usage: node test/human.mjs [difficulty ...] [--n=3]
import { Game } from '../src/game.js';
import { rand, isInCourt } from '../src/constants.js';
import { predictPath, Path } from '../src/physics.js';
import { planContact } from '../src/shots.js';

const args = process.argv.slice(2);
const n = Number((args.find((a) => a.startsWith('--n=')) || '--n=3').slice(4));
const preset = (args.find((a) => a.startsWith('--controls=')) || '--controls=standard').slice(11);
const PRESETS = {
  casual: { movement: 'auto', timing: 'auto', safe: true },
  standard: { movement: 'hybrid', timing: 'auto', safe: true },
  pro: { movement: 'manual', timing: 'manual', safe: false },
  manual: { movement: 'manual', timing: 'auto', safe: true },
  timing: { movement: 'auto', timing: 'manual', safe: true },
};
const diffs = args.filter((a) => !a.startsWith('--'));
const list = diffs.length ? diffs : ['easy', 'medium', 'hard', 'pro'];
const CHARGE_T = 0.8;
const path = new Path();

// Picks a shot for the incoming ball; returns null to let it go.
function plan(g) {
  const me = g.near;
  const fb = predictPath(g.ball, path).firstBounce;
  if (fb && fb.z > 0 && !isInCourt(fb.x, fb.z) && Math.random() < 0.85) return null;
  const r = Math.random();
  if (me.depth < 3.6) {
    if (r < 0.75) return { aim: { x: rand(-2.2, 2.2), z: -rand(1.0, 2.0) }, power: rand(0.05, 0.3), style: 'slice' };
    return { aim: { x: rand(-2.0, 2.0), z: -rand(4.0, 5.8) }, power: rand(0, 1), style: 'drive' };
  }
  if (r < 0.5) return { aim: { x: rand(-2.1, 2.1), z: -rand(4.4, 5.9) }, power: rand(0, 1), style: 'drive' };
  if (r < 0.9) return { aim: { x: rand(-1.8, 1.8), z: -rand(1.0, 1.9) }, power: rand(0.05, 0.35), style: 'slice' };
  return { aim: { x: rand(-2, 2), z: -rand(5.0, 6.0) }, power: rand(0, 0.3), style: 'lob' };
}

// Runs the player like a keyboard would (manual movement): toward the ball's contact spot, else home.
function steer(g) {
  const me = g.near, ref = g.ref;
  let tx = 0, tz = me.sgn * 2.5;
  if (g.state === 'preServe') { g.moveInput.x = g.moveInput.z = 0; return; }
  if (ref.live && ref.lastHitter === 'far') {
    const p = planContact(me, predictPath(g.ball, path), g.time, { needBounce: ref.needBounce, reactUntil: g.time });
    if (p) { tx = p.ideal.x; tz = p.ideal.z; }
  } else if (ref.hits < 3) tz = 6.9;
  const dx = tx - me.pos.x, dz = tz - me.pos.z, d = Math.hypot(dx, dz);
  g.moveInput.x = d > 0.12 ? dx / d : 0;
  g.moveInput.z = d > 0.12 ? dz / d : 0;
}

function pilot(g, st) {
  const ref = g.ref;
  if (g.controls.movement === 'manual') steer(g);
  if (g.state === 'preServe' && g.match.server === 'near') {
    if (!st.serveAt) st.serveAt = g.time + rand(1.0, 1.5);
    if (g.time >= st.serveAt && !g.charge.holding) {
      const sx = g.match.serverX();
      g.aim = { x: -sx * rand(0.8, 2.2), z: -rand(4.4, 5.9) };
      st.releaseAt = g.time + rand(0.3, 0.75) * CHARGE_T;
      g.pressShot();
    } else if (g.charge.holding && g.time >= st.releaseAt) {
      g.releaseShot();
      st.serveAt = 0;
    }
    return;
  }
  if (!ref.live) return;
  if (ref.lastHitter === 'far') {
    if (st.hitT !== ref.lastHitT) {
      st.hitT = ref.lastHitT;
      st.decideAt = ref.lastHitT + rand(0.2, 0.38);
      st.shot = undefined;
    }
    if (st.shot === undefined && g.time >= st.decideAt) {
      st.shot = plan(g);
      if (st.shot) {
        g.aim = st.shot.aim;
        st.releaseAt = g.time + st.shot.power * CHARGE_T;
        st.jit = rand(-0.04, 0.04);
        g.pressShot(st.shot.style);
      }
    }
    if (st.shot && g.charge.holding) {
      if (g.controls.timing === 'manual') {
        const p = g.idealContact(g.time);
        if (!p || g.time >= p.t - 0.2 + st.jit) g.releaseShot();
      } else if (g.time >= st.releaseAt) g.releaseShot();
    }
  }
}

for (const d of list) {
  const calls = {};
  const fb = {};
  let won = 0, lost = 0, rallies = 0, ptsFor = 0, ptsAgainst = 0;
  const agg = { near: {}, far: {} };
  for (let m = 0; m < n; m++) {
    const hud = new Proxy({}, {
      get: (_, k) => {
        if (k === 'call') return (big) => { calls[big] = (calls[big] || 0) + 1; };
        if (k === 'feedback') return (t, q) => { const key = q ? `${t}/${q}` : t; fb[key] = (fb[key] || 0) + 1; };
        return () => {};
      },
    });
    const g = new Game({ hud });
    g.controls = { ...PRESETS[preset] };
    g.newMatch({ difficulty: d, bestOf: 1 });
    const st = {};
    let t = 0;
    while (g.state !== 'over' && t < 3600) {
      pilot(g, st);
      g.update(1 / 60);
      if (g.state === 'dead' && g.time - g.stateT > 0.8) g.skip();
      t += 1 / 60;
    }
    if (g.match.winner === 'near') won++; else lost++;
    ptsFor += g.match.history[0]?.near ?? g.match.score.near;
    ptsAgainst += g.match.history[0]?.far ?? g.match.score.far;
    rallies += g.stats.rallies;
    for (const s of ['near', 'far']) {
      for (const [k, v] of Object.entries(g.stats[s])) agg[s][k] = (agg[s][k] || 0) + v;
    }
  }
  const fmt = (o) => Object.entries(o).filter(([k]) => k !== 'fastest').map(([k, v]) => `${k}=${v}`).join(' ');
  console.log(`\n=== scripted human vs CPU ${d} x${n}: matches ${won}-${lost}, points ${ptsFor}-${ptsAgainst}, rallies ${rallies}`);
  console.log('  human:', fmt(agg.near));
  console.log('  cpu:  ', fmt(agg.far));
  console.log('  calls:', Object.entries(calls).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(', '));
  console.log('  feedback:', Object.entries(fb).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k}:${v}`).join(', '));
}
