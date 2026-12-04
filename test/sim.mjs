// Headless bot-vs-bot matches to sanity check rules, physics and AI.
// Usage: node test/sim.mjs [difficulty ...] [--n=3]
import { Game } from '../src/game.js';

const args = process.argv.slice(2);
const n = Number((args.find((a) => a.startsWith('--n=')) || '--n=3').slice(4));
const diffs = args.filter((a) => !a.startsWith('--'));
const list = diffs.length ? diffs : ['easy', 'medium', 'hard', 'pro'];

for (const d of list) {
  const calls = {};
  let nearGames = 0, farGames = 0, rallies = 0, longest = 0, timeouts = 0, seconds = 0;
  const agg = { near: {}, far: {} };
  for (let m = 0; m < n; m++) {
    const hud = new Proxy({}, {
      get: (_, k) => (k === 'call' ? (big) => { calls[big] = (calls[big] || 0) + 1; } : () => {}),
    });
    const g = new Game({ autoplay: true, hud });
    g.newMatch({ difficulty: d, bestOf: 1 });
    let t = 0;
    while (g.state !== 'over' && t < 2400) { g.update(1 / 60); t += 1 / 60; }
    if (g.state !== 'over') timeouts++;
    seconds += t;
    nearGames += g.match.games.near;
    farGames += g.match.games.far;
    rallies += g.stats.rallies;
    longest = Math.max(longest, g.stats.longest);
    for (const s of ['near', 'far']) {
      for (const [k, v] of Object.entries(g.stats[s])) agg[s][k] = (agg[s][k] || 0) + v;
    }
  }
  const fmt = (o) => Object.entries(o).map(([k, v]) => `${k}=${k === 'fastest' ? (v / n * 2.237).toFixed(0) + 'mph' : v}`).join(' ');
  console.log(`\n=== CPU ${d} vs autoplayer(hard) x${n}: CPU won ${farGames} / autoplayer won ${nearGames} games, rallies ${rallies}, longest ${longest}, avg match ${(seconds / n / 60).toFixed(1)} min, timeouts ${timeouts}`);
  console.log('  near:', fmt(agg.near));
  console.log('  far: ', fmt(agg.far));
  console.log('  calls:', Object.entries(calls).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(', '));
}
