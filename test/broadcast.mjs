// The broadcast (umpire voice and commentary): clip keys equal the pickleball-heroes render's, the number words, and
// the director's rules over many headless matches: rallies silent, no overlap, nothing past the next serve, most
// routine points silent, no line repeated within 15 points, the same seed says the same thing. Headless: the voice
// packs are not loaded; every clip counts as recorded with an estimated length.
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { Director } from '../src/broadcast/director.js';
import { pointFact } from '../src/broadcast/facts.js';
import { partKey, numberWords, leaderScoreWords, scoreCallWords, expandTemplate, nameParts } from '../src/broadcast/text.js';
import { COMMENTARY, UMPIRE } from '../src/broadcast/lines.js';
import { UMPIRE_EXTRA } from '../src/broadcast/extra.js';

// ---- keys and words ------------------------------------------------------------------------------------------------
assert.equal(partKey('Good point for '), 'b3f67b5e23f39ac5', 'static key = FNV-1a 64 of the text, as the Unreal build');
assert.equal(partKey('.'), '44bd55d473cd3ef7');
assert.equal(numberWords(0), 'zero');
assert.equal(numberWords(21), 'twenty-one');
assert.equal(numberWords(104), 'one hundred four');
assert.equal(leaderScoreWords(5, 7), 'seven to five');
assert.equal(leaderScoreWords(5, 5), 'five all');
assert.deepEqual(scoreCallWords(true, 3, 2, 1).map((w) => w.word + w.style), ['threec', 'twoc', 'onef']);
assert.deepEqual(scoreCallWords(false, 3, 2).map((w) => w.style), ['c', 'f']);
const ex = expandTemplate('Good point for {winner}.', { winner: 'Kai' });
assert.deepEqual(ex.map((p) => p.text), ['Good point for ', 'Kai', '.']);
assert.equal(ex[1].key, partKey('Kai', true));
assert.deepEqual(nameParts('Isak Allman').map((p) => p.text), ['Isak']);
assert.deepEqual(nameParts('KAI & maya').map((p) => p.text), ['Kai', ' and ', 'Maya']);
assert.equal(nameParts('You'), null);
assert.ok(Object.keys(COMMENTARY.tags).length >= 50, 'the commentary library is in');
assert.ok(UMPIRE.rules['R-FLT-1'].lines.includes('Out.'));
for (const lines of Object.values(UMPIRE_EXTRA)) for (const l of lines) assert.ok(!/\d/.test(l), `no digits in umpire lines: ${l}`);

// ---- the director over headless matches ----------------------------------------------------------------------------
// An audio stub that keeps every fact and runs them through a director, as the player does.
function broadcastRun(seed, opts = {}) {
  const log = { facts: [], cues: [], umpire: [] };
  let director = null;
  const audio = new Proxy({
    matchStart: ({ seed: s, names }) => { director = new Director({ seed: s, names: names.map(nameParts) }); },
    pointFact: (f) => { log.facts.push(f); if (director) log.cues.push({ f, c: director.onFact(f) }); },
    umpire: (spoken, cues) => log.umpire.push(cues),
  }, { get: (t, p) => t[p] || (() => {}) });
  const g = new Game({ autoplay: true, hud: new Proxy({}, { get: () => () => {} }), audio });
  g.newMatch({ difficulty: 'hard', seed, names: { near: 'Kai Lindqvist', far: 'Maya Ortez' }, format: { target: 11, bestOf: 1, winBy: 2 }, ...opts });
  for (let t = 0; t < 3600 && g.state !== 'over'; t += 1 / 60) g.update(1 / 60);
  assert.equal(g.state, 'over', 'the match finishes');
  return { g, log };
}

let routine = 0, routineSilent = 0, lines = 0;
const hashes = [];
for (const seed of [3, 17, 41, 77, 123]) {
  const { g, log } = broadcastRun(seed);
  const points = log.cues.filter((x) => x.f.kind === 'point');
  assert.equal(points.length, g.stats.rallies, 'one fact per rally');
  assert.equal(log.facts[0].kind, 'start', 'the match start comes first');
  const lastUsed = new Map();
  points.forEach(({ f, c }, i) => {
    // the fact matches the score
    assert.ok(f.after[0] + f.after[1] >= f.before[0] + f.before[1]);
    // no two voices at once, nothing past the next serve
    const sp = [...c.speech].sort((a, b) => a.start - b.start);
    for (let k = 1; k < sp.length; k++) assert.ok(sp[k].start >= sp[k - 1].start + sp[k - 1].dur - 1e-6, `voices overlap at point ${i}`);
    for (const q of sp) assert.ok(q.start + q.dur <= c.gap + 1e-6, `a line runs past the serve at point ${i}`);
    // a fault is called by the umpire, a clean winner is not
    if (f.rule && f.rule !== 'R-FLT-3') assert.ok(sp.some((q) => q.who === 'umpire'), `the umpire calls ${f.rule}`);
    // lines are not repeated within 15 points
    for (const q of sp) if (q.who !== 'umpire') {
      if (lastUsed.has(q.id)) assert.ok(i - lastUsed.get(q.id) >= 15, `line ${q.id} repeated after ${i - lastUsed.get(q.id)} points`);
      lastUsed.set(q.id, i);
      lines++;
      assert.ok(!/\d/.test(q.text), `commentary says numbers as words: ${q.text}`);
    }
    if (c.topTier === 0 && !f.gameEnded) { routine++; if (c.silent) routineSilent++; }
  });
  assert.ok(points.at(-1).f.matchEnded, 'the last fact is the match point');
  assert.ok(points.at(-1).c.speech.some((q) => q.tag === 'match_won' || q.who === 'umpire'), 'the match end is spoken');
  hashes.push(JSON.stringify(log.cues.map(({ c }) => c.speech.map((q) => [q.who, q.id, q.start.toFixed(3)]))));
}
const share = routineSilent / routine;
assert.ok(share >= 0.4 && share <= 0.75, `most routine points are silent: ${(share * 100).toFixed(0)}%`);
assert.ok(lines > 40, `the commentators speak: ${lines} lines`);
// the same seed says the same thing
const again = broadcastRun(3).log;
assert.equal(JSON.stringify(again.cues.map(({ c }) => c.speech.map((q) => [q.who, q.id, q.start.toFixed(3)]))), hashes[0], 'same seed, same broadcast');

// ---- a name with no clip: lines naming that player are passed over, never half-said --------------------------------
{
  const d = new Director({ seed: 5, names: [nameParts('Zzyzx'), nameParts('Kai')], has: (who, key) => key !== partKey('Zzyzx', true) });
  for (let i = 0; i < 40; i++) {
    const c = d.onFact({ kind: 'point', winner: 0, loser: 1, rule: 'R-FLT-3', rallyHits: 14, winShot: 'drop', before: [i % 9, 3], after: [i % 9 + 1, 3], games: [0, 0], serverBefore: 0, serverAfter: 0, serverNumber: 1, doubles: false, target: 11, gamesToWin: 1, gameNo: 1, sideOut: false, gameEnded: false, matchEnded: false, gap: 6.5 });
    for (const q of c.speech) assert.ok(!q.text.includes('Zzyzx'), 'an unrecorded name is never said');
  }
}

// ---- the toss is voiced: the umpire's cues reach the audio --------------------------------------------------------
{
  const { log } = broadcastRun(9, { toss: { human: null, ceremony: true } });
  const evs = log.umpire.flat().filter(Boolean).map((c) => c.ev);
  assert.ok(evs.includes('toss_call') && evs.includes('toss_options') && evs.some((e) => e === 'toss_heads' || e === 'toss_tails'), `toss lines: ${evs.join(' ')}`);
  for (const e of evs) assert.ok(UMPIRE_EXTRA[e] || UMPIRE.events[e], `every umpire cue has lines: ${e}`);
}

// ---- doubles: the facts carry the server number and the second server is called ------------------------------------
{
  const { log } = broadcastRun(31, { doubles: true });
  const pts = log.cues.filter((x) => x.f.kind === 'point');
  assert.ok(pts.some(({ f }) => f.doubles && f.nextCall && f.nextCall.length === 3));
  assert.ok(pts.some(({ f, c }) => f.secondServer && c.speech.some((q) => q.id.startsWith('ev.second_server'))), 'second server is called');
}

console.log(`broadcast passed. (${lines} commentary lines, ${(share * 100).toFixed(0)}% of routine points silent)`);
