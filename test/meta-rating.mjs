// Level and rank rules (src/meta/rating.js): the bands, the expected share,
// how a match moves Level, reliability, placement and doubles.
import assert from 'node:assert/strict';
import {
  RANKS, RATING, LEVEL_MIN, LEVEL_MAX, START_LEVEL, rankOf, rankIndex, expectedShare, teamLevel, updateLevel, updateTeam,
  freshEntry, isProvisional, reliability, stepSize, placementLevel, placeLevel, formatLevel, roundLevel, clampLevel,
} from '../src/meta/rating.js';

const DAY = 86_400_000;
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// --- rank bands (architecture section 3)
const bands = [
  ['beginner', 2.0, 2.99], ['amateur', 3.0, 3.74], ['intermediate', 3.75, 4.49], ['advanced', 4.5, 5.49],
  ['pro', 5.5, 6.24], ['epic', 6.25, 6.74], ['legend', 6.75, 7.14], ['grandmaster', 7.15, 8.0],
];
assert.equal(RANKS.length, 8);
bands.forEach(([id, lo, hi], i) => {
  assert.equal(RANKS[i].id, id);
  assert.equal(RANKS[i].min, lo);
  assert.equal(RANKS[i].max, hi);
  assert.equal(rankOf(lo).id, id, `${lo} is ${id}`);
  assert.equal(rankOf(hi).id, id, `${hi} is ${id}`);
  assert.equal(rankIndex(lo), i);
  if (i > 0) assert.ok(near(RANKS[i].min, RANKS[i - 1].max + 0.01, 1e-9), 'bands are contiguous at two decimals');
});
assert.equal(rankOf(1.2).id, 'beginner', 'below 2.00 clamps to Beginner');
assert.equal(rankOf(9).id, 'grandmaster', 'above 8.00 clamps to Grandmaster');
assert.equal(rankOf(2.996).id, 'amateur', 'ranks follow the shown (rounded) Level');
assert.equal(rankOf(3.744).id, 'amateur');
assert.equal(formatLevel(3.5), '3.50');
assert.equal(roundLevel(4.567), 4.57);
assert.equal(clampLevel(1), LEVEL_MIN);
assert.equal(clampLevel(10), LEVEL_MAX);
assert.equal(clampLevel('x'), START_LEVEL, 'junk becomes the start Level');

// --- expected share
assert.equal(expectedShare(4, 4), 0.5);
for (const [a, b] of [[2, 3], [4.2, 3.1], [7.9, 2.0]]) assert.ok(near(expectedShare(a, b) + expectedShare(b, a), 1, 1e-12));
assert.ok(near(expectedShare(5, 4), 1 / (1 + Math.exp(-RATING.shareSlope))));
assert.ok(expectedShare(5, 4) > expectedShare(4.5, 4) && expectedShare(4.5, 4) > 0.5, 'a bigger gap means a bigger expected share');
assert.equal(teamLevel([3, 5]), 4, 'a team is the partners\u2019 average');

// --- one match
const settled = { lv: 4, rel: 1, n: 40, best: 4.2, at: 0 };
const win = updateLevel(settled, { oppLevel: 4, pointsFor: 5, pointsAgainst: 2 });
assert.ok(win.delta > 0 && win.entry.lv > 4, 'beating an equal raises Level');
assert.ok(near(win.delta, Math.round(RATING.kSettled * (5 / 7 - 0.5) * 10000) / 10000, 1e-4), 'step = k x (actual - expected)');
const loss = updateLevel(settled, { oppLevel: 4, pointsFor: 2, pointsAgainst: 5 });
assert.ok(loss.delta < 0, 'losing to an equal lowers Level');
assert.ok(near(win.delta, -loss.delta, 1e-4), 'mirror results move by the same amount');
const closeLoss = updateLevel({ ...settled, lv: 3 }, { oppLevel: 4, pointsFor: 4, pointsAgainst: 5 });
assert.ok(closeLoss.delta > 0, 'a close loss to a stronger player can raise Level');
assert.match(closeLoss.reason, /You won 4 of 9 points \(44%\)/);
assert.match(closeLoss.reason, /goes up/);
assert.deepEqual(settled, { lv: 4, rel: 1, n: 40, best: 4.2, at: 0 }, 'the input entry is never changed');
assert.equal(win.entry.n, 41);
assert.equal(win.entry.best, Math.max(4.2, win.entry.lv));

// weight and repeat scale the step; zero weight or no points change nothing
const half = updateLevel(settled, { oppLevel: 4, pointsFor: 5, pointsAgainst: 2, weight: 0.5 });
assert.ok(near(half.delta, win.delta / 2, 1e-4), 'weight 0.5 moves half as far');
const rep = updateLevel(settled, { oppLevel: 4, pointsFor: 5, pointsAgainst: 2, repeat: 0.25 });
assert.ok(near(rep.delta, win.delta / 4, 1e-4), 'a repeat factor scales the step');
const zero = updateLevel(settled, { oppLevel: 4, pointsFor: 5, pointsAgainst: 2, weight: 0 });
assert.equal(zero.delta, 0);
assert.equal(zero.entry.n, 40, 'a match that does not count is not counted');
assert.match(zero.reason, /does not count/);
assert.equal(updateLevel(settled, { oppLevel: 4, pointsFor: 0, pointsAgainst: 0 }).delta, 0);

// reliability: new players move faster, and the step is capped
const fresh = freshEntry();
assert.deepEqual(fresh, { lv: START_LEVEL, rel: 0, n: 0, best: START_LEVEL, at: 0 });
assert.equal(stepSize(0), RATING.kNew);
assert.equal(stepSize(1), RATING.kSettled);
const newWin = updateLevel({ ...fresh, lv: 4 }, { oppLevel: 4, pointsFor: 5, pointsAgainst: 4 });
const oldWin = updateLevel(settled, { oppLevel: 4, pointsFor: 5, pointsAgainst: 4 });
assert.ok(near(newWin.step / oldWin.step, RATING.kNew / RATING.kSettled, 1e-9), 'a new player moves kNew/kSettled times as far');
assert.ok(Math.abs(newWin.delta / oldWin.delta - RATING.kNew / RATING.kSettled) < 0.1, 'the same, after Levels are rounded to 4 decimals');
const big = updateLevel({ ...fresh, lv: 3 }, { oppLevel: 7, pointsFor: 5, pointsAgainst: 0 });
assert.ok(near(big.delta, RATING.maxStep, 1e-9), `one match moves at most ${RATING.maxStep}`);
assert.ok(newWin.entry.rel > 0 && newWin.entry.rel < 1, 'reliability grows with each match');
assert.ok(near(newWin.entry.rel, RATING.relGain, 1e-4));

// reliability fades after a grace period away
const t = 1_000 * DAY;
const r1 = { ...settled, at: t };
assert.equal(reliability(r1, t + RATING.relGraceDays * DAY), 1, 'no fade within the grace period');
assert.ok(near(reliability(r1, t + (RATING.relGraceDays + RATING.relHalfLifeDays) * DAY), 0.5, 1e-9), 'halves after one half-life');
const back = updateLevel(r1, { oppLevel: 4, pointsFor: 5, pointsAgainst: 2, now: t + 200 * DAY });
assert.ok(back.delta > win.delta, 'a returning player moves faster again');

// limits and floors
assert.equal(updateLevel({ ...fresh, lv: 2.0 }, { oppLevel: 4, pointsFor: 0, pointsAgainst: 5 }).entry.lv, LEVEL_MIN);
assert.equal(updateLevel({ ...fresh, lv: 7.95 }, { oppLevel: 7, pointsFor: 5, pointsAgainst: 0 }).entry.lv, LEVEL_MAX);
const floored = updateLevel(settled, { oppLevel: 3, pointsFor: 2, pointsAgainst: 3, floor: 0 });
assert.equal(floored.delta, 0, 'a floor of 0 means Level cannot go down');

// best only counts after RATING.bestFrom matches
let e = freshEntry();
for (let i = 0; i < RATING.bestFrom - 1; i++) e = updateLevel(e, { oppLevel: 4, pointsFor: 5, pointsAgainst: 3 }).entry;
assert.equal(e.best, START_LEVEL, 'best is not set before bestFrom matches');
e = updateLevel(e, { oppLevel: 4, pointsFor: 5, pointsAgainst: 3 }).entry;
assert.equal(e.n, RATING.bestFrom);
assert.equal(e.best, e.lv, 'from bestFrom matches the best Level follows the highest held');
assert.ok(isProvisional({ n: RATING.provisional - 1 }) && !isProvisional({ n: RATING.provisional }));

// --- doubles: one expectation from the partners' average, each moves by their own reliability
const [a, b] = updateTeam([{ ...settled, lv: 3.5 }, { ...fresh, lv: 4.5 }], { oppLevel: 4.2, pointsFor: 5, pointsAgainst: 3 });
assert.ok(a.delta > 0 && b.delta > 0, 'partners move the same way');
assert.ok(b.delta > a.delta, 'the less reliable partner moves further');
assert.ok(near(a.expected, expectedShare(4, 4.2), 1e-12) && near(b.expected, a.expected, 1e-12), 'both use the team average (4.00)');
assert.match(a.reason, /a team averaging Level 4\.20/);

// --- placement: the Level that fits all placement matches together
assert.equal(placementLevel([]), null);
const fit = placementLevel(Array.from({ length: 5 }, () => ({ opp: 4, partner: null, pf: 600, pa: Math.round(600 * (1 - expectedShare(5, 4)) / expectedShare(5, 4)), w: 1 })));
assert.ok(Math.abs(fit - 5) < 0.01, `records won at the rate of a 5.00 place the player at 5.00 (got ${fit.toFixed(4)})`);
const allWins = placementLevel([{ opp: 3, partner: null, pf: 5, pa: 0, w: 1 }]);
assert.ok(allWins > 3 && allWins < LEVEL_MAX, 'a 5-0 gives a finite Level (smoothing)');
assert.ok(allWins <= 4 + 1e-9, `a 5-0 against a 3.00 places at most one Level above them (got ${allWins.toFixed(2)})`);
const oneShort = placementLevel([{ opp: 2.7, partner: null, pf: 5, pa: 0, w: 1 }]);
assert.ok(oneShort <= 3.7 + 1e-9, `one short game against a 2.70 never makes a Pro (got ${oneShort.toFixed(2)})`);
assert.ok(placementLevel([{ opp: 2.7, partner: null, pf: 5, pa: 0, w: 1 }, { opp: 4.5, partner: null, pf: 11, pa: 9, w: 1 }]) > 3.7, 'beating stronger sides lifts the ceiling');
const doublesFit = placementLevel([{ opp: 4, partner: 3, pf: 5, pa: 5, w: 1 }]);
assert.ok(Math.abs(doublesFit - 5) < 0.01, 'a doubles record rates the team as the average of player and partner');
const placed = placeLevel(fresh, { oppLevel: 4, pointsFor: 5, pointsAgainst: 3, records: [{ opp: 4, partner: null, pf: 5, pa: 3, w: 1 }] });
assert.equal(placed.entry.n, 1);
assert.ok(placed.entry.lv > 4, 'winning a placement match against a 4.00 places above 4.00');
assert.match(placed.reason, /Placement: you have won 5 of 8 points/);
assert.match(placed.reason, /4 placement matches to go/);

// --- same inputs, same outputs
assert.deepEqual(updateLevel(settled, { oppLevel: 4.37, pointsFor: 3, pointsAgainst: 5, now: 5 }), updateLevel(settled, { oppLevel: 4.37, pointsFor: 3, pointsAgainst: 5, now: 5 }));

console.log('meta-rating passed.');
