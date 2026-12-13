// Calibration (not part of `npm test`: it plays real engine matches and takes
// a few minutes). Measures how the share of points moves with the Level gap
// when the game's own bots play each other, to set SHARE_SLOPE in
// src/meta/rating.js. Anchors from the architecture (section 3.1):
// easy = Level 2.0, medium = 3.5, hard = 5.0, pro = 6.5.
// The engine's test autoplayer on the near side is a Hard bot with a Hard
// body, so every pairing below is "<difficulty> (far) v Hard (near)".
//
//   node test/meta-calibrate.mjs [--n=24]
import { Game } from '../src/game.js';

const args = process.argv.slice(2);
const N = Number((args.find((a) => a.startsWith('--n=')) || '--n=24').slice(4));
const LEVEL = { easy: 2.0, medium: 3.5, hard: 5.0, pro: 6.5 };
const quietHud = new Proxy({}, { get: () => () => {} });

const rows = [];
for (const d of ['easy', 'medium', 'hard', 'pro']) {
  let pf = 0, pa = 0, rf = 0, ra = 0, gf = 0, ga = 0, unfinished = 0;
  for (let m = 0; m < N; m++) {
    const g = new Game({ autoplay: true, hud: quietHud });
    g.newMatch({ difficulty: d, bestOf: 1, seed: 9001 + m * 7919 });
    let t = 0;
    while (g.state !== 'over' && t < 2400) { g.update(1 / 60); t += 1 / 60; }
    if (g.state !== 'over') { unfinished++; continue; }
    for (const x of g.match.history) { pf += x.far; pa += x.near; }
    rf += g.stats.far.rallies; ra += g.stats.near.rallies;
    gf += g.match.games.far; ga += g.match.games.near;
  }
  const gap = LEVEL[d] - LEVEL.hard;
  rows.push({ d, gap, share: pf / (pf + pa), rally: rf / (rf + ra), points: pf + pa, gamesWon: gf, games: gf + ga, unfinished });
}

// weighted least squares through the origin on logit(share) = k * gap
// (weight = points * s * (1 - s), the inverse variance of the logit)
const logit = (s) => Math.log(s / (1 - s));
const clampS = (s, n) => Math.min(1 - 0.5 / n, Math.max(0.5 / n, s));
let num = 0, den = 0, numR = 0, denR = 0;
for (const r of rows) {
  if (r.gap === 0) continue;
  const s = clampS(r.share, r.points), w = r.points * s * (1 - s);
  num += w * r.gap * logit(s); den += w * r.gap * r.gap;
  const q = clampS(r.rally, r.points), wr = r.points * q * (1 - q);
  numR += wr * r.gap * logit(q); denR += wr * r.gap * r.gap;
}
console.log(`Engine calibration, ${N} games to 11 per pairing (far bot v near Hard bot):`);
for (const r of rows) {
  console.log(`  ${r.d.padEnd(6)} gap ${r.gap >= 0 ? '+' : ''}${r.gap.toFixed(1)}  points share ${r.share.toFixed(3)}  rally share ${r.rally.toFixed(3)}  games won ${r.gamesWon}/${r.games}  points ${r.points}${r.unfinished ? `  unfinished ${r.unfinished}` : ''}`);
}
console.log(`  fitted points-share slope k = ${(num / den).toFixed(3)} per Level (logistic), rally-share slope = ${(numR / denR).toFixed(3)}`);
