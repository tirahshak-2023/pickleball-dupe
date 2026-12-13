// The match boundary: the umpire's toss, formats, timeouts, forfeit, the
// match record and summary, and ends changing between games. Headless (no
// world), so it checks the rules and the data, not the pictures.
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { summarize } from '../src/match-record.js';

const hud = () => new Proxy({}, { get: () => () => {} });
const run = (g, maxT = 2400, until = () => g.state === 'over') => {
  let t = 0;
  while (!until() && t < maxT) { g.update(1 / 60); t += 1 / 60; }
  return t;
};
const fresh = (opts = {}) => {
  const g = new Game({ autoplay: true, hud: hud() });
  g.newMatch({ difficulty: 'hard', bestOf: 1, ...opts });
  return g;
};

// ---------------------------------------------------------------- formats
{
  const g = fresh({ seed: 11, format: { target: 5, bestOf: 1, winBy: 2 } });
  assert.equal(g.match.target, 5);
  run(g);
  assert.equal(g.state, 'over', 'a game to 5 finishes');
  const w = g.match.winner, l = w === 'near' ? 'far' : 'near';
  const last = g.match.history.at(-1);
  assert.ok(last[w] >= 5 && last[w] - last[l] >= 2, 'won to 5, by 2');
  const g3 = fresh({ seed: 12, format: { target: 11, bestOf: 3, winBy: 2 } });
  assert.equal(g3.match.bestOf, 3);
}

// ---------------------------------------------------------------- toss
{
  // headless with no toss spec: the coin alone picks the first server, as before tosses existed
  let heads = 0;
  const N = 400;
  for (let s = 1; s <= N; s++) {
    const g = fresh({ seed: s * 7919 });
    if (g.match.server === 'near') heads++;
  }
  const share = heads / N;
  assert.ok(share > 0.44 && share < 0.56, `first server is fair: ${share.toFixed(3)}`);
  // the same seed gives the same coin and the same match
  const a = fresh({ seed: 99 }), b = fresh({ seed: 99 });
  assert.equal(a.match.server, b.match.server);
  run(a); run(b);
  assert.deepEqual(a.match.history, b.match.history, 'same seed, same match');
}

// A person tosses: the match waits for the call and the choice.
function humanToss(seed, choice) {
  const g = new Game({ autoplay: true, hud: hud() });
  const seen = [];
  g.onToss = (v) => seen.push(v?.phase);
  g.newMatch({ difficulty: 'hard', bestOf: 1, seed, toss: { human: 'near', callerSide: 'near' } });
  run(g, 30, () => g.toss?.phase === 'call');
  assert.equal(g.toss.phase, 'call', 'the umpire waits for the call');
  const before = g.time;
  run(g, 5, () => false);
  assert.equal(g.toss.phase, 'call', 'still waiting: nothing bypasses a pending call');
  assert.ok(g.time > before);
  assert.equal(g.tossChoose('serve').ok, false, 'no choosing before the call');
  assert.equal(g.tossCall('edges').ok, false, 'only heads or tails');
  assert.equal(g.tossCall('heads').ok, true);
  run(g, 20, () => g.toss.phase === 'choose' || g.toss.phase === 'done');
  return { g, seen };
}
{
  let wins = 0, losses = 0;
  for (let s = 1; s <= 40 && (wins < 3 || losses < 1); s++) {
    const { g } = humanToss(1000 + s);
    const T = g.toss;
    if (T.winner === 'near' && T.phase === 'choose' && T.chooser === 'near') {
      wins++;
      assert.ok(T.options.includes('serve') && T.options.includes('receive') && T.options.includes('defer'));
      const pick = ['serve', 'receive', 'defer'][wins % 3];
      assert.equal(g.tossChoose(pick).ok, true);
      run(g, 30, () => g.toss.phase === 'done');
      if (pick === 'serve') assert.equal(g.match.server, 'near', 'winner chose to serve');
      if (pick === 'receive') assert.equal(g.match.server, 'far', 'winner chose to receive');
      if (pick === 'defer') assert.ok(g.toss.picks.length >= 1, 'a deferred choice passes to the other team');
    } else if (T.winner === 'far') {
      losses++;
      // the computer team chooses first (after a short pause); the human takes what is left
      run(g, 20, () => (T.phase === 'choose' && T.chooser === 'near') || T.phase === 'done');
      assert.ok(T.picks.length >= 1, 'the computer team made its choice');
      assert.ok(T.phase === 'done' || (T.chooser === 'near' && !T.options.includes(T.picks[0].choice)), 'the human takes what is left');
    }
  }
  assert.ok(wins >= 1 && losses >= 1, `saw both toss outcomes (won ${wins}, lost ${losses})`);
}

// ---------------------------------------------------------------- timeouts
// (sims and attract mode have none unless a match asks for them, so their rallies are unchanged)
{
  const quiet = new Game({ autoplay: true, hud: hud() });
  quiet.newMatch({ difficulty: 'hard', bestOf: 1, seed: 5150 });
  assert.equal(quiet.tcfg, null, 'autoplay without a timeout spec has no timeouts');
}
{
  const events = [];
  const g = new Game({ autoplay: true, hud: hud() });
  g.onTimeout = (info) => events.push(info);
  g.newMatch({ difficulty: 'hard', bestOf: 1, seed: 5150, format: { target: 11, bestOf: 1, winBy: 2 }, timeouts: {} });
  run(g);
  const starts = events.filter((e) => !e.end);
  const def = starts.filter((e) => e.kind === 'default');
  assert.ok(def.length >= 1, 'game to 11: a default timeout when a side reaches 6');
  assert.ok(events.some((e) => e.end), 'timeouts end');
  const g5 = new Game({ autoplay: true, hud: hud() });
  const ev5 = [];
  g5.onTimeout = (info) => ev5.push(info);
  g5.newMatch({ difficulty: 'hard', bestOf: 1, seed: 5150, format: { target: 5, bestOf: 1, winBy: 2 }, timeouts: {} });
  run(g5);
  assert.equal(ev5.filter((e) => !e.end && e.kind === 'default').length, 0, 'game to 5: no default timeout');
  // a called timeout: once per team per game, between points only
  const gc = fresh({ seed: 31, format: { target: 11, bestOf: 1, winBy: 2 }, timeouts: {} });
  run(gc, 60, () => gc.state === 'rally');
  const live = gc.callTimeout('near');
  assert.equal(live.ok, false, 'not during a rally');
  run(gc, 120, () => gc.state === 'dead' || gc.state === 'preServe');
  const first = gc.callTimeout('near');
  if (first.ok) {
    run(gc, 200, () => !gc.timeout);
    run(gc, 200, () => gc.state === 'dead' || gc.state === 'preServe');
    assert.equal(gc.callTimeout('near').ok, false, 'only one called timeout per team per game');
  } else assert.ok(first.message, 'a refusal says why');
}

// ---------------------------------------------------------------- record and summary
const KEYS = ['points', 'pointsWon', 'rallies', 'shots', 'winners', 'errors', 'faults', 'aces', 'serveFaults', 'byKind', 'byHand', 'byHeight',
  'thirdShotDrops', 'longestRally', 'avgRally', 'fastestMph', 'specials', 'ballsLeft', 'kitchenSecs', 'pointsByEnd', 'effort'].sort();
const KINDS = ['serve', 'return', 'drive', 'drop', 'dink', 'lob', 'smash', 'volley', 'reset', 'block'].sort();
for (const seed of [21, 22, 23]) {
  const g = fresh({ seed, format: { target: 11, bestOf: 1, winBy: 2 } });
  run(g);
  const r = g.result();
  assert.ok(r && r.record && r.summary.near && r.summary.far, 'result has a record and both summaries');
  assert.deepEqual(Object.keys(r.summary.near).sort(), KEYS, 'summary keys are exactly the contract list');
  assert.deepEqual(Object.keys(r.summary.near.byKind).sort(), KINDS);
  assert.deepEqual(Object.keys(r.summary.near.byHand).sort(), ['bh', 'fh']);
  assert.deepEqual(Object.keys(r.summary.near.byHeight).sort(), ['high', 'low', 'mid']);
  assert.equal(r.winner, g.match.winner);
  const s = r.summary;
  assert.equal(s.near.pointsWon + s.far.pointsWon, s.near.points, 'side-out: the points scored add up to the points played');
  assert.equal(s.near.rallies, g.stats.rallies, 'rallies agree with the game\u2019s own count');
  assert.equal(s.near.shots, g.stats.near.shots, 'shots agree with the game\u2019s own count');
  assert.equal(s.far.shots, g.stats.far.shots);
  const copy = JSON.parse(JSON.stringify(r.record));
  assert.deepEqual(summarize(copy, 'near'), s.near, 'the record round-trips through JSON');
}

// ---------------------------------------------------------------- forfeit
{
  const g = fresh({ seed: 77, format: { target: 11, bestOf: 3, winBy: 2 } });
  run(g, 90, () => g.match.score.near + g.match.score.far >= 3);
  const r = g.forfeit('near');
  assert.equal(r.ok, true);
  assert.equal(g.state, 'over');
  const res = g.result();
  assert.equal(res.winner, 'far', 'the other side wins');
  assert.equal(res.forfeit, 'near');
  assert.equal(res.record.endReason, 'forfeit');
  assert.ok(res.games.length >= 1, 'the unfinished game is kept');
  assert.equal(g.forfeit('far').ok, false, 'a finished match cannot be forfeited again');
}

// ---------------------------------------------------------------- ends change
{
  const g = fresh({ seed: 404, format: { target: 5, bestOf: 3, winBy: 2 } });
  const start = { ...g.ends };
  run(g);
  const rec = g.result().record;
  assert.ok(Array.isArray(rec.ends) && rec.ends.length === g.match.history.length, 'record.ends lists every game');
  if (rec.ends.length >= 2) assert.notDeepEqual(rec.ends[0], rec.ends[1], 'teams change ends between games');
  assert.deepEqual(rec.ends[0], start, 'the first game starts at the chosen ends');
  // rotating the venue is visual only: the same seed with ends fixed plays the same rallies
  const a = fresh({ seed: 404, format: { target: 5, bestOf: 3, winBy: 2 }, endsChange: true });
  const b = fresh({ seed: 404, format: { target: 5, bestOf: 3, winBy: 2 }, endsChange: false });
  run(a); run(b);
  assert.deepEqual(a.match.history, b.match.history, 'changing ends does not change play');
}

// a timeout phase whose clock has gone (seen once in a crew match): play goes on, nothing throws
{
  const g = fresh({ seed: 31, format: { target: 11, bestOf: 1, winBy: 2 }, timeouts: {} });
  run(g, 600, () => g.match.score.near + g.match.score.far >= 1 && !!g.between);
  if (g.between && g.state !== 'over') {
    g.startTimeout('player', 'far');
    assert.equal(g.between.phase, 'timeout');
    g.timeout = null;
    assert.doesNotThrow(() => { for (let i = 0; i < 30; i++) g.update(1 / 60); }, 'no error every frame');
    assert.notEqual(g.between?.phase, 'timeout', 'the players walk back out');
    run(g);
    assert.equal(g.state, 'over', 'and the match still finishes');
  }
}

console.log('Match flow: formats, toss (fair, blocking, choices), timeouts, record keys, forfeit and ends passed.');
