// Bot skill from Level, hidden traits and analyst game plans (architecture
// §3.1 and §3.3). The Level profile is continuous and monotonic, traits really
// change error rates where a scout looks (by hand, height, pace, score, lobs,
// stamina), and plans really move where and how a bot hits. Headless and
// deterministic: fixed seeds, so every number printed is a measurement.
// Usage: node test/match-bots.mjs [--quick]
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { PACE } from '../src/constants.js';
import { DIFFICULTY, LEVEL_CAP, rivalProfile, botProfileForLevel, normalizeTraits, normalizePlan } from '../src/ai.js';
import { FITNESS, initStamina, tickStamina } from '../src/stamina.js';

const QUICK = process.argv.includes('--quick');
const RALLIES = QUICK ? 100 : 140; // rallies per measured trait condition (3 standard errors need this many)
// The base, hand and height runs, whose "leaves the rest alone" checks compare
// error rates near 5% (per-shot binomial: per-seed counts show no over-dispersion).
// 3 standard errors of such a difference shrink to the 3-point margin only with
// ~1,000 shots a side; a bhErr run plays ~1.9 forehands a rally.
const SPLIT_RALLIES = QUICK ? RALLIES : 600;
const PLAN_RALLIES = QUICK ? 25 : 30; // rallies per game-plan condition (plans move the mix a lot)

// ------------------------------------------------------------ Level -> profile
const UP = ['speed', 'accel', 'read', 'drop', 'power', 'attack', 'erne', 'atp', 'dive', 'fitness'];
const DOWN = ['aim', 'angle', 'pace', 'err', 'margin'];
{
  for (const [L, name] of [[2, 'easy'], [3.5, 'medium'], [5, 'hard'], [6.5, 'pro']]) {
    const p = botProfileForLevel(L);
    for (const k of [...UP, ...DOWN]) if (k !== 'fitness') assert.equal(p[k], DIFFICULTY[name][k], `${k} at Level ${L}`);
    assert.deepEqual(p.react, DIFFICULTY[name].react, `react at Level ${L}`);
    assert.equal(p.fitness, FITNESS[name], `fitness at Level ${L}`);
  }
  const cap = botProfileForLevel(8);
  for (const k of [...UP, ...DOWN]) assert.equal(cap[k], LEVEL_CAP[k], `${k} at Level 8`);
  assert.deepEqual(botProfileForLevel(9.5), { ...cap, name: cap.name }, 'above 8 clamps to 8');
  assert.deepEqual(botProfileForLevel(1), botProfileForLevel(2), 'below 2 clamps to 2');
  assert.deepEqual(botProfileForLevel('not a level'), botProfileForLevel(2));

  // monotonic, and continuous: no step between Levels 0.001 apart is bigger than the steepest table slope allows
  const slope = {};
  const anchors = [[2, DIFFICULTY.easy, FITNESS.easy], [3.5, DIFFICULTY.medium, FITNESS.medium], [5, DIFFICULTY.hard, FITNESS.hard], [6.5, DIFFICULTY.pro, FITNESS.pro], [8, LEVEL_CAP, LEVEL_CAP.fitness]];
  const val = (row, k) => (k === 'fitness' ? row[2] : k === 'react0' ? row[1].react[0] : k === 'react1' ? row[1].react[1] : row[1][k]);
  const keys = [...UP, ...DOWN, 'react0', 'react1'];
  for (const k of keys) {
    slope[k] = 0;
    for (let i = 0; i < 4; i++) slope[k] = Math.max(slope[k], Math.abs(val(anchors[i + 1], k) - val(anchors[i], k)) / (anchors[i + 1][0] - anchors[i][0]));
  }
  const get = (p, k) => (k === 'react0' ? p.react[0] : k === 'react1' ? p.react[1] : p[k]);
  let prev = botProfileForLevel(2);
  const jump = Object.fromEntries(keys.map((k) => [k, 0]));
  for (let i = 1; i <= 6000; i++) {
    const p = botProfileForLevel(2 + i / 1000);
    for (const k of keys) {
      const d = get(p, k) - get(prev, k);
      if (UP.includes(k)) assert.ok(d >= -1e-12, `${k} falls at Level ${2 + i / 1000}`);
      else assert.ok(d <= 1e-12, `${k} rises at Level ${2 + i / 1000}`);
      jump[k] = Math.max(jump[k], Math.abs(d));
    }
    // never superhuman
    assert.ok(p.react[0] >= 0.1 && p.speed <= DIFFICULTY.pro.speed * 1.03 + 1e-12 && p.err >= LEVEL_CAP.err - 1e-12);
    prev = p;
  }
  for (const k of keys) assert.ok(jump[k] <= slope[k] * 0.001 * 1.0001 + 1e-15, `${k} jumps ${jump[k]} (slope ${slope[k]})`);
  // the old names still work, and a numeric Level goes through the same path
  const lob = rivalProfile('hard', 'lobber');
  assert.equal(lob.speed, DIFFICULTY.hard.speed);
  assert.ok(Math.abs(lob.drop - 0.6) < 1e-12 && lob.lobBack === 0.3 && lob.hangBack === 0.7 && lob.style === 'lobber');
  assert.deepEqual(rivalProfile(4.25, 'dinker'), botProfileForLevel(4.25, 'dinker'));
  console.log(`Level profile: anchors exact, monotonic over 6000 steps, largest step per key within the table slope (speed ${(jump.speed / 0.001).toFixed(3)} m/s per Level), Level 8: speed ${(cap.speed / PACE).toFixed(2)} (pre-pace) react ${cap.react.join('-')} s.`);
}

// traits are normalised; stamina makes a bot less fit
{
  assert.equal(normalizeTraits(null), null);
  assert.equal(normalizeTraits({ bhErr: 1, fhErr: 1 }), null, 'all-normal traits are no traits');
  const t = normalizeTraits({ bhErr: 9, pace: 0.1, nerves: 'x' });
  assert.equal(t.bhErr, 2.5);
  assert.equal(t.pace, 0.5);
  assert.equal(t.nerves, 1);
  const fresh = botProfileForLevel(5), weak = botProfileForLevel(5, 'allround', { stamina: 0.7 });
  assert.ok(Math.abs(weak.fitness - fresh.fitness * 0.7) < 1e-12);
  const run = (fit) => {
    const a = { vel: { x: 0, z: 0 }, maxSpeed: fresh.speed };
    initStamina(a, fit);
    for (let i = 0; i < 3600; i++) { a.vel.x = i % 120 < 60 ? fresh.speed : 0; tickStamina(a, 1 / 60, true); }
    return a.energy;
  };
  const eF = run(fresh.fitness), eW = run(weak.fitness);
  assert.ok(eW < eF - 0.05, `stamina 0.7 tires faster (${eW} vs ${eF})`);
  console.log(`Stamina trait 0.7: energy after a minute of shuttle runs ${eW.toFixed(3)} vs ${eF.toFixed(3)} normal.`);
  assert.equal(normalizePlan({ low: 0 }), null);
  assert.deepEqual(normalizePlan({ targetSide: 'bh', low: 2 }), { targetSide: 'bh', low: 1, corners: 0, lobs: 0, slices: 0, body: 0 });
}

// ------------------------------------------------------------ measured play
// Bot (far, Level 5) against the Hard autoplayer (near). Every shot is logged
// with its hand, contact height, incoming speed and outcome: an error is the
// shot that ended the rally against its hitter (out, net, fault).
// score: start every game there (8-8 puts every rally close and late);
// nearPlan: a plan for the near autoplayer (lobs, to feed the lob test).
function play({ seed, traits = null, plan = null, nearHs = 1, rallies = RALLIES, level = 5, score = null, nearPlan = null, nearProfile = null }) {
  const log = [];
  let done = 0, match = 0;
  let g = null;
  const start = () => {
    g = new Game({ autoplay: true });
    g.newMatch({ difficulty: 'hard', bestOf: 1, seed: seed + 7919 * match++, diffProfile: botProfileForLevel(level, 'allround', traits) });
    g.near.hs = nearHs;
    if (score) g.match.score = { ...score };
    if (plan) g.brainOf(g.far).setGamePlan(plan, seed + 31);
    if (nearPlan) g.brainOf(g.near).setGamePlan(nearPlan, seed + 37);
    if (nearProfile) g.brainOf(g.near).d = nearProfile; // a new object: game.diff is untouched
    const proto = Object.getPrototypeOf(g);
    g.performHit = function (a) {
      const sw = a.swing, b = this.ball, opp = this.athletesFor(a.side === 'near' ? 'far' : 'near')[0], m = this.match;
      const e = {
        rally: done, side: a.side, hand: sw.hand, y: b.py, inSpeed: Math.hypot(b.vx, b.vy, b.vz), serve: sw.kind === 'serve',
        spec: sw.shot?.spec, tx: sw.shot?.target?.x, tdepth: Math.abs(sw.shot?.target?.z ?? 0), oppX: opp.pos.x, oppDepth: opp.depth, myDepth: a.depth, slice: !!sw.shot?.slice,
        late: Math.max(m.score.near, m.score.far) >= m.target - 3 && Math.abs(m.score.near - m.score.far) <= 2, err: false,
      };
      log.push(e);
      proto.performHit.call(this, a);
      if (!sw.hit) { log.splice(log.indexOf(e), 1); return; }
      const h = Math.hypot(b.vx, b.vz) || 1;
      e.spin = (b.wx * b.vz - b.wz * b.vx) / h; // about the line of flight: + topspin, - backspin
    };
    g.onRallyEnd = (info) => {
      const last = log[log.length - 1];
      if (last && last.rally === done && last.side === info.loser && info.kind !== 'winner') last.err = true;
      log.push({ end: true, rally: done, loser: info.loser });
      done++;
    };
  };
  start();
  while (done < rallies) {
    g.update(1 / 60);
    if (g.state === 'dead' && g.time - g.stateT > 0.8) g.skip();
    if (g.state === 'over') start();
  }
  return log.filter((e) => e.rally < rallies);
}
const shotsOf = (log, side) => log.filter((e) => !e.end && e.side === side && !e.serve);
const rate = (list) => ({ n: list.length, err: list.filter((e) => e.err).length, r: list.length ? list.filter((e) => e.err).length / list.length : 0 });
const pct = (x) => `${(100 * x.r).toFixed(1)}% of ${x.n}`;

const base = play({ seed: 1000, rallies: SPLIT_RALLIES });
const farBase = shotsOf(base, 'far');
const B = {
  fh: rate(farBase.filter((e) => e.hand > 0)), bh: rate(farBase.filter((e) => e.hand < 0)),
  low: rate(farBase.filter((e) => e.y < 0.5)), mid: rate(farBase.filter((e) => e.y >= 0.5 && e.y <= 1.4)), high: rate(farBase.filter((e) => e.y > 1.4)),
  fast: rate(farBase.filter((e) => e.inSpeed >= 13)), late: rate(farBase.filter((e) => e.late)),
};
console.log(`Base Level 5 bot errors: fh ${pct(B.fh)}, bh ${pct(B.bh)}, low ${pct(B.low)}, mid ${pct(B.mid)}, high ${pct(B.high)}, vs fast balls ${pct(B.fast)}, close and late ${pct(B.late)}.`);

// a trait must lift its own error rate well clear of the base (by `by`
// points and by three standard errors) and leave the others near the base
const clearAbove = (x, b, by, label) => {
  const se = Math.sqrt(x.r * (1 - x.r) / Math.max(1, x.n) + b.r * (1 - b.r) / Math.max(1, b.n));
  assert.ok(x.r - b.r >= by && x.r - b.r >= 3 * se, `${label}: ${pct(x)} vs base ${pct(b)}`);
};
// ...and the same rule the other way round: a shift from the base counts only
// when it is over 3 points and over 3 standard errors (two-proportion z, pooled;
// a trait run diverges from the base's random stream at its first changed draw,
// so the samples are independent). A pass only means something if the sample
// could have seen the trait leaking at full strength (`lift`, its effect where it
// belongs): that leak must stand 4 standard errors out, to show 84% of the time.
const near = (x, b, label, lift) => {
  const p = (x.err + b.err) / Math.max(1, x.n + b.n), d = x.r - b.r;
  const se = Math.sqrt(p * (1 - p) * (1 / Math.max(1, x.n) + 1 / Math.max(1, b.n))) || 1;
  assert.ok(Math.abs(d) <= 0.03 || Math.abs(d) < 3 * se, `${label}: ${pct(x)} vs base ${pct(b)} (${(d / se).toFixed(1)} standard errors)`);
  // the power check needs the full sample; --quick (run by npm test) is a smoke check and only reports it
  if (!QUICK) assert.ok(lift >= 4 * se, `${label}: ${x.n} vs ${b.n} shots cannot see a ${(100 * lift).toFixed(1)}-point leak (standard error ${(100 * se).toFixed(1)} points)`);
  else if (lift < 4 * se) console.log(`  (quick sample: ${label} could only see a leak over ${(400 * se).toFixed(1)} points; the full run checks power)`);
  return `${(d / se).toFixed(1)} SE`;
};
{
  const far = shotsOf(play({ seed: 1000, rallies: SPLIT_RALLIES, traits: { bhErr: 2.5 } }), 'far');
  const fh = rate(far.filter((e) => e.hand > 0)), bh = rate(far.filter((e) => e.hand < 0));
  clearAbove(bh, B.bh, 0.04, 'bhErr: backhands');
  const z = near(fh, B.fh, 'bhErr: forehands', bh.r - B.bh.r);
  console.log(`bhErr 2.5: backhand errors ${pct(bh)} (base ${pct(B.bh)}), forehand ${pct(fh)} (base ${pct(B.fh)}, ${z}).`);
}
{
  const far = shotsOf(play({ seed: 1000, rallies: SPLIT_RALLIES, traits: { fhErr: 2.5 } }), 'far');
  const fh = rate(far.filter((e) => e.hand > 0)), bh = rate(far.filter((e) => e.hand < 0));
  clearAbove(fh, B.fh, 0.04, 'fhErr: forehands');
  const z = near(bh, B.bh, 'fhErr: backhands', fh.r - B.fh.r);
  console.log(`fhErr 2.5: forehand errors ${pct(fh)} (base ${pct(B.fh)}), backhand ${pct(bh)} (base ${pct(B.bh)}, ${z}).`);
}
{
  const far = shotsOf(play({ seed: 1000, rallies: SPLIT_RALLIES, traits: { lowErr: 2.5, highErr: 2.5 } }), 'far');
  const low = rate(far.filter((e) => e.y < 0.5)), mid = rate(far.filter((e) => e.y >= 0.5 && e.y <= 1.4)), high = rate(far.filter((e) => e.y > 1.4));
  clearAbove(low, B.low, 0.04, 'lowErr: low balls');
  assert.ok(high.r > B.high.r, `highErr: high balls ${pct(high)} vs base ${pct(B.high)}`);
  near(mid, B.mid, 'low/highErr: mid balls', low.r - B.low.r);
  console.log(`lowErr 2.5 + highErr 2.5: low-ball errors ${pct(low)} (base ${pct(B.low)}), high ${pct(high)} (base ${pct(B.high)}), mid ${pct(mid)} (base ${pct(B.mid)}).`);
}
{
  // an opponent who drives nearly every ball supplies the fast ones
  const banger = { ...DIFFICULTY.pro, drop: 0.02, attack: 0.99, lob: 0, lobBack: 0, hangBack: 0 };
  const n = Math.round(RALLIES * 2);
  const b = shotsOf(play({ seed: 5000, rallies: n, nearProfile: banger }), 'far');
  const far = shotsOf(play({ seed: 5000, rallies: n, nearProfile: banger, traits: { pace: 0.5 } }), 'far');
  const fast = rate(far.filter((e) => e.inSpeed >= 13)), slow = rate(far.filter((e) => e.inSpeed < 10));
  const bFast = rate(b.filter((e) => e.inSpeed >= 13)), bSlow = rate(b.filter((e) => e.inSpeed < 10));
  clearAbove(fast, bFast, 0.04, 'pace: fast balls');
  near(slow, bSlow, 'pace: slow balls', fast.r - bFast.r);
  console.log(`pace 0.5: errors against balls of 13 m/s or more ${pct(fast)} (base ${pct(bFast)}), under 10 m/s ${pct(slow)} (base ${pct(bSlow)}).`);
}
{
  // every game starts at 8-8, so most shots are played close and late
  const at = { near: 8, far: 8 }, n = Math.round(RALLIES * 0.6);
  const b = rate(shotsOf(play({ seed: 2000, score: at, rallies: n }), 'far').filter((e) => e.late));
  const far = shotsOf(play({ seed: 2000, score: at, rallies: n, traits: { nerves: 2.5 } }), 'far');
  const late = rate(far.filter((e) => e.late));
  clearAbove(late, b, 0.04, 'nerves: close and late');
  console.log(`nerves 2.5: errors when close and late ${pct(late)} (base ${pct(b)}).`);
}
{
  const lobsWon = (log) => {
    let n = 0, won = 0;
    for (let i = 0; i < log.length; i++) {
      const e = log[i];
      if (e.end || e.side !== 'near' || e.spec !== 'lob' || e.oppDepth > 4.6) continue;
      n++;
      for (let j = i + 1; j < log.length; j++) {
        const f = log[j];
        if (f.end) { if (f.loser === 'far') won++; break; }
        if (f.side === 'far') { if (f.err) won++; break; }
      }
    }
    return { n, won, r: n ? won / n : 0 };
  };
  // the near autoplayer lobs whenever the lob is on, to give the far bot plenty to chase
  const n = Math.round(RALLIES * 0.75), lobber = { lobs: 1 };
  const b = lobsWon(play({ seed: 3000, rallies: n, nearPlan: lobber }));
  const w = lobsWon(play({ seed: 3000, rallies: n, nearPlan: lobber, traits: { lobDefense: 2.5 } }));
  clearAbove({ n: w.n, r: w.r }, { n: b.n, r: b.r }, 0.08, 'lobDefense: lobs that win the point');
  console.log(`lobDefense 2.5: lobs over the bot that won the point ${(100 * w.r).toFixed(1)}% of ${w.n} (base ${(100 * b.r).toFixed(1)}% of ${b.n}).`);
}

// ------------------------------------------------------------ game plans
{
  const bhShare = (log) => { const s = shotsOf(log, 'near'); return s.filter((e) => e.hand < 0).length / s.length; };
  const n = PLAN_RALLIES;
  const p0 = bhShare(play({ seed: 4000, rallies: n })), p1 = bhShare(play({ seed: 4000, rallies: n, plan: { targetSide: 'bh' } }));
  const f1 = bhShare(play({ seed: 4000, rallies: n, plan: { targetSide: 'fh' } }));
  const l0 = bhShare(play({ seed: 4000, rallies: n, nearHs: -1 })), l1 = bhShare(play({ seed: 4000, rallies: n, nearHs: -1, plan: { targetSide: 'bh' } }));
  assert.ok(p1 >= p0 + 0.08 && f1 <= p0 - 0.15, `targetSide: backhand share ${p0} -> bh ${p1} / fh ${f1}`);
  assert.ok(l1 >= l0 + 0.08, `targetSide with a left-handed opponent: ${l0} -> ${l1}`);
  console.log(`targetSide: the opponent's share of backhands ${(100 * p0).toFixed(1)}% -> ${(100 * p1).toFixed(1)}% ('bh'), ${(100 * f1).toFixed(1)}% ('fh'); left-handed opponent ${(100 * l0).toFixed(1)}% -> ${(100 * l1).toFixed(1)}% ('bh').`);
}
{
  const mix = (log) => {
    const s = shotsOf(log, 'far');
    const soft = s.filter((e) => ['dink', 'drop', 'reset'].includes(e.spec)).length / s.length;
    const lob = s.filter((e) => e.spec === 'lob').length / s.length;
    const drives = s.filter((e) => e.spec === 'drive' || e.spec === 'return');
    const back = drives.filter((e) => e.spin < 0).length / drives.length;
    const wide = s.reduce((t, e) => t + Math.abs(e.tx), 0) / s.length;
    let alt = 0, pairs = 0;
    for (let i = 1; i < s.length; i++) if (s[i].rally === s[i - 1].rally) { pairs++; if (Math.sign(s[i].tx) !== Math.sign(s[i - 1].tx)) alt++; }
    // at the body: at the opponent's line and landing within a metre or so behind them
    const att = s.filter((e) => (e.spec === 'drive' || e.spec === 'smash') && e.oppDepth < 3.4);
    const body = att.filter((e) => Math.abs(e.tx - e.oppX) < 0.4 && e.tdepth - e.oppDepth < 1.2).length / Math.max(1, att.length);
    return { soft, lob, back, wide, alt: alt / pairs, body };
  };
  const n = PLAN_RALLIES;
  const m0 = mix(play({ seed: 4000, rallies: n }));
  const low = mix(play({ seed: 4000, rallies: n, plan: { low: 1 } })), lobs = mix(play({ seed: 4000, rallies: n, plan: { lobs: 1 } }));
  const corners = mix(play({ seed: 4000, rallies: n, plan: { corners: 1 } })), slices = mix(play({ seed: 4000, rallies: n, plan: { slices: 1 } }));
  const body = mix(play({ seed: 4000, rallies: n, plan: { body: 1 } }));
  assert.ok(low.soft >= m0.soft + 0.2, `low: ${m0.soft} -> ${low.soft}`);
  assert.ok(lobs.lob >= m0.lob + 0.1, `lobs: ${m0.lob} -> ${lobs.lob}`);
  assert.ok(corners.wide >= m0.wide + 0.5 && corners.alt >= m0.alt + 0.2, `corners: ${m0.wide}/${m0.alt} -> ${corners.wide}/${corners.alt}`);
  assert.ok(slices.back >= m0.back + 0.5, `slices: ${m0.back} -> ${slices.back}`);
  assert.ok(body.body >= m0.body + 0.15, `body: ${m0.body} -> ${body.body}`);
  console.log(`low 1: soft shots ${(100 * m0.soft).toFixed(1)}% -> ${(100 * low.soft).toFixed(1)}%; lobs 1: lobs ${(100 * m0.lob).toFixed(1)}% -> ${(100 * lobs.lob).toFixed(1)}%; corners 1: mean |x| ${m0.wide.toFixed(2)} -> ${corners.wide.toFixed(2)} m, side switches ${(100 * m0.alt).toFixed(1)}% -> ${(100 * corners.alt).toFixed(1)}%; slices 1: backspin drives ${(100 * m0.back).toFixed(1)}% -> ${(100 * slices.back).toFixed(1)}%; body 1: attacks at the body ${(100 * m0.body).toFixed(1)}% -> ${(100 * body.body).toFixed(1)}%.`);
}
console.log('Bot levels, traits and game plans passed.');
