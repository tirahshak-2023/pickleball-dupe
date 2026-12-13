// The first match (one game to 5 against an easy bot with Coach Rae) scores and ends at 5. It used to run in
// practice mode, where no rally ever scores, so a new player could never finish it. Also: with no coin toss
// played, the opening line says who serves and never "You won the toss"; and the test shortcut (?test=1)
// that wins a point at a time ends a match the same way a played one does.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game.js';

const hud = () => new Proxy({}, { get: () => () => {} });
const run = (g, maxT, until) => { let t = 0; while (!until() && t < maxT) { g.update(1 / 60); t += 1 / 60; } return t; };
const FIRST = { difficulty: 'easy', format: { target: 5, bestOf: 1, winBy: 2 }, bestOf: 1, toss: null, timeouts: null };

// the plan in src/main.js: the first match is a real game to 5, not practice
{
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const at = main.indexOf('no VS screen, no coin toss');
  assert.ok(at > 0, 'the first-match plan is where it was');
  const block = main.slice(at, main.indexOf('\n    };', at));
  assert.match(block, /practice: false/, 'the first match is not practice');
  assert.match(block, /target: 5/, 'one game to 5');
  assert.match(block, /toss: null/, 'no coin toss');
}

// played out (bots on both sides), it ends with someone on 5
{
  const g = new Game({ autoplay: true, hud: hud() });
  g.newMatch({ ...FIRST, seed: 21, practice: false });
  run(g, 1800, () => g.state === 'over');
  assert.equal(g.state, 'over', 'the first match finishes');
  const last = g.match.history.at(-1), w = g.match.winner;
  assert.ok(last[w] >= 5, `the winner reached 5 (${last.near}-${last.far})`);
}

// why it never ended: practice rallies never score
{
  const g = new Game({ autoplay: true, hud: hud() });
  g.newMatch({ ...FIRST, seed: 21, practice: true });
  run(g, 120, () => g.state === 'over');
  assert.notEqual(g.state, 'over');
  assert.deepEqual([g.match.score.near, g.match.score.far], [0, 0], 'practice keeps it at 0-0');
}

// no toss played: the opening line names the server only
{
  const g = new Game({ autoplay: false, hud: hud() });
  g.newMatch({ ...FIRST, seed: 5, practice: false });
  assert.ok(!/toss/i.test(g.tossLine()), `no toss line without a toss ("${g.tossLine()}")`);
  assert.match(g.tossLine(), /serve/);
  const t = new Game({ autoplay: false, hud: hud() });
  t.newMatch({ seed: 5, format: { target: 11, bestOf: 1, winBy: 2 }, toss: { human: 'near', callerSide: 'near', ceremony: false } });
  if (!t.toss.ceremony && t.toss.outcome) assert.match(t.tossLine(), /toss/, 'a toss that happened is still announced');
}

// the ?test=1 shortcut: one point at a time, and the match ends at 5 like a played one
{
  const g = new Game({ autoplay: false, hud: hud() });
  g.newMatch({ ...FIRST, seed: 9, practice: false });
  let given = 0;
  for (let i = 0; i < 40 && g.state !== 'over'; i++) {
    run(g, 30, () => !g.between || g.state === 'over');
    if (g.testPoint('near')) given++;
  }
  assert.equal(g.state, 'over', 'the shortcut finishes the match');
  assert.equal(g.match.winner, 'near');
  assert.ok(given >= 5, `points given one at a time (${given})`);
  assert.equal(g.testPoint('near'), false, 'nothing to give once it is over');
}

console.log('first match: scores, ends at 5, says who serves; test shortcut ends a match OK');
