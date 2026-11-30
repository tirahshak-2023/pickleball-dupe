// Prints how each rally ended along with the last shot's parameters.
import { Game } from '../src/game.js';
const d = process.argv[2] || 'medium';
const g = new Game({ autoplay: true });
g.newMatch({ difficulty: d, bestOf: 1 });
let last = null;
const ph = g.performHit.bind(g);
g.performHit = (a) => {
  const b = g.ball, sw = a.swing;
  const pre = { side: a.side, spec: sw.spec, kind: sw.kind, C: [b.px, b.py, b.pz].map(v => v.toFixed(2)), aim: sw.aim && [sw.aim.x.toFixed(2), sw.aim.z.toFixed(2)], depth: a.depth.toFixed(2), err: sw.shot && sw.shot.errMode };
  ph(a);
  if (sw.hit) { last = { ...pre, v: Math.hypot(b.vx, b.vy, b.vz).toFixed(1), elev: (Math.atan2(b.vy, Math.hypot(b.vx, b.vz)) * 57.3).toFixed(1) }; }
  else console.log('   whiff', pre);
};
const er = g.endRally.bind(g);
g.endRally = (loser, reason, kind) => {
  if (g.ref.live) console.log(`${reason.padEnd(22)} loser=${loser} shots=${g.rallyShots}`, JSON.stringify(last));
  er(loser, reason, kind);
};
let t = 0;
while (g.state !== 'over' && t < 2400) { g.update(1 / 60); t += 1 / 60; }
console.log('final', g.match.games, g.stats.near, g.stats.far);
