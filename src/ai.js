import { COURT, PACE, clamp, rand, gauss, isInCourt, otherSide, sideSign } from './constants.js';
import { predictPath, Path } from './physics.js';
import { planContact, standPos, chooseStroke } from './shots.js';
import { erneSpot, erneReachable, aroundPost, isTweener } from './moves.js';

export const DIFFICULTY = {
  easy: {
    name: 'Easy', speed: 3.9, accel: 16, react: [0.28, 0.38], aim: 0.46, angle: 1.25, pace: 0.058,
    read: 0.65, err: 0.04, drop: 0.5, power: 0.86, attack: 0.3, margin: 0.68, erne: 0.03, atp: 0.2, dive: 0.15,
  },
  medium: {
    name: 'Medium', speed: 4.47, accel: 18.3, react: [0.187, 0.273], aim: 0.333, angle: 0.84, pace: 0.036,
    read: 0.85, err: 0.0187, drop: 0.667, power: 0.933, attack: 0.48, margin: 0.533, erne: 0.1, atp: 0.4, dive: 0.35,
  },
  hard: {
    name: 'Hard', speed: 4.8, accel: 20, react: [0.15, 0.22], aim: 0.27, angle: 0.68, pace: 0.029,
    read: 0.91, err: 0.013, drop: 0.72, power: 0.96, attack: 0.56, margin: 0.48, erne: 0.22, atp: 0.6, dive: 0.55,
  },
  pro: {
    name: 'Pro', speed: 5.1, accel: 23, react: [0.12, 0.18], aim: 0.21, angle: 0.52, pace: 0.022,
    read: 0.96, err: 0.008, drop: 0.78, power: 0.99, attack: 0.66, margin: 0.42, erne: 0.4, atp: 0.8, dive: 0.7,
  },
};
for (const d of Object.values(DIFFICULTY)) { d.speed *= PACE; d.accel *= PACE; }

// How a rival's play style shifts their shot choices (career mode).
const STYLE_MODS = {
  allround: {},
  banger: { drop: -0.25, attack: 0.18, power: 0.03, lob: 0.02, lobBack: 0.06, erne: 0.15 },
  dinker: { drop: 0.16, attack: -0.12, lob: 0.03, lobBack: 0.08, aim: -0.03, atp: 0.1 },
  lobber: { drop: -0.12, lob: 0.16, lobBack: 0.3, hangBack: 0.7 },
  counter: { reactK: 0.85, attack: 0.06, angle: -0.06, dive: 0.15 },
};

export function rivalProfile(level, style = 'allround') {
  const d = { ...DIFFICULTY[level] };
  const m = STYLE_MODS[style] || {};
  for (const k of ['drop', 'attack', 'power', 'aim', 'angle', 'erne', 'atp', 'dive']) if (m[k]) d[k] = clamp(d[k] + m[k], 0.01, 0.99);
  d.hangBack = m.hangBack || 0;
  d.lob = m.lob ?? 0.04;
  d.lobBack = m.lobBack ?? 0.12;
  if (m.reactK) d.react = d.react.map((x) => x * m.reactK);
  d.style = style;
  return d;
}

export class BotBrain {
  constructor(ath, game, diff, random = Math.random) {
    this.ath = ath;
    this.game = game;
    this.d = diff;
    this.random = random;
    this.path = new Path();
    this.reactAt = 0;
    this.decided = false;
    this.letGo = false;
    this.serveAt = 0;
    this.lastSpec = null;
    this.lastTargetX = 0;
    this.dodge = null;
  }

  get profile() { return { aim: this.d.aim, angle: this.d.angle, pace: this.d.pace }; }

  resetPoint(now) {
    this.decided = false;
    this.letGo = false;
    this.dodge = null;
    this.lastSpec = null;
    this.lastTargetX = 0;
    this.serveAt = now + rand(0.5, 0.8, this.random);
  }

  onOpponentHit(now) {
    this.reactAt = now + rand(this.d.react[0], this.d.react[1], this.random);
    this.decided = false;
    this.letGo = false;
    this.dodge = null;
    this.ath.splitStep(now);
  }

  update(dt, now) {
    const g = this.game, ath = this.ath, ref = g.ref;
    if (g.state === 'dead') return; // the game walks the players back between points
    if (g.stackingEnabled && ath === g.receiverPartnerAthlete() && ref.hits === 1 && ref.lastHitter === g.match.server) {
      ath.moveTarget = null;
      return;
    }
    if (g.state === 'preServe') {
      ath.moveTarget = null;
      if (g.serverAthlete() === ath && now >= this.serveAt) this.serve();
      return;
    }
    if (g.state !== 'rally' && g.state !== 'serving') {
      ath.moveTarget = null;
      return;
    }
    const incoming = ref.lastHitter && ref.lastHitter !== ath.side;
    if (incoming) {
      if (g.doubles && g.chaserFor(ath.side, now) !== ath) {
        this.decided = true;
        this.letGo = true;
        ath.moveTarget = this.homeTarget();
        return;
      }
      if (!this.decided && now >= this.reactAt) this.decide(now);
      if (!this.decided) ath.moveTarget = null;
      else if (this.letGo) ath.moveTarget = this.dodge;
    } else if (ref.lastHitter === ath.side) {
      ath.moveTarget = this.homeTarget();
    }
  }

  // Commit to the ball: the CPU swings straight away.
  engage(plan, now) {
    this.ath.commitSwing(plan, this.chooseShot(plan), now);
  }

  decide(now) {
    this.decided = true;
    const g = this.game, ath = this.ath, sgn = ath.sgn;
    const path = predictPath(g.ball, this.path);
    const fb = path.firstBounce;
    if (!fb || fb.z * sgn <= 0) { this.letGo = true; return; } // it isn't coming over
    if (!isInCourt(fb.x, fb.z)) {
      const margin = Math.max(Math.abs(fb.x) - COURT.halfW, Math.abs(fb.z) - COURT.halfL);
      const p = clamp(this.d.read + margin * 0.8 - (margin < 0.12 ? 0.25 : 0), 0, 0.995);
      if (this.random() < p) {
        this.letGo = true;
        this.planDodge(path);
        g.onBotLetsGo?.(ath);
        return;
      }
    }
    const plan = planContact(ath, path, now, { needBounce: g.ref.needBounce, reactUntil: now, bounced: g.ref.bounces, noKitchenUntil: (ath.lastVolleyT ?? -9) + 0.9 });
    if (!plan) { this.letGo = true; return; }
    // a ball by the sideline at the kitchen: go for the erne (by level and style)
    if (plan.b === 0 && !g.ref.needBounce && this.random() < (this.d.erne ?? 0)) {
      const e = erneReachable(ath, plan, now);
      if (e) { plan.ideal = e; plan.erne = true; }
    }
    this.engage(plan, now);
    const sw = ath.swing;
    if (sw && sw.commitT === now) { sw.erne = !!plan.erne; sw.tweener = plan.b > 0 && isTweener(ath, plan.C, true); }
  }

  // Step out of the way of a ball that's sailing out.
  planDodge(path) {
    const ath = this.ath;
    for (let i = 0; i < path.n; i++) {
      if (path.b(i) > 0) break;
      const dx = path.x(i) - ath.pos.x, dz = path.z(i) - ath.pos.z;
      if (dx * dx + dz * dz < 0.36 && path.y(i) < 1.9) {
        const s = dx > 0 ? -1 : 1;
        this.dodge = { x: ath.pos.x + s * 1.0, z: ath.pos.z, urgency: 1 };
        return;
      }
    }
    this.dodge = null;
  }

  homeTarget() {
    const g = this.game, ath = this.ath, ref = g.ref, sgn = ath.sgn;
    if (
      g.stackingEnabled &&
      ath === g.receiverPartnerAthlete() &&
      ref.hits === 2 &&
      ref.lastHitter === ath.side
    ) {
      return { x: g.preferredX(ath), z: (COURT.nvz + 0.25) * sgn, urgency: 0.9 };
    }
    let depth;
    if (g.match.server === ath.side && ref.hits < 3) depth = COURT.halfL + 0.3;
    else if (this.lastSpec === 'drive' && ath.depth > 4.5) depth = 4.3;
    else depth = COURT.nvz + 0.25 + (this.d.hangBack || 0); // lobbers wait a step back
    const sideOffset = g.doubles
      ? g.stackingEnabled
        ? (g.stackSides[ath.side] === 'right' ? 1 : -1) * sideSign(ath.side) * (ath.teamIndex === 0 ? 0.85 : -0.85)
        : (g.match.rightPlayerIndex[ath.side] === ath.teamIndex ? 1 : -1) * sideSign(ath.side) * 0.85
      : 0;
    const x = clamp(this.lastTargetX * 0.3 + sideOffset, -2.0, 2.0);
    return { x, z: depth * sgn, urgency: 0.9 };
  }

  chooseShot(plan) {
    const g = this.game, ath = this.ath, d = this.d;
    const C = plan.C;
    const opp = g.opponentFor(ath);
    const osgn = -ath.sgn;
    const oppDepth = opp.pos.z * osgn;
    const oppAtNet = oppDepth < 3.4;
    const myDepth = plan.ideal.z * ath.sgn;
    const hits = g.ref.hits;
    const bhX = -sideSign(opp.side);
    const r = this.random();
    const m = d.margin;
    const T = (x, depth) => ({
      x: clamp(x, -COURT.halfW + m, COURT.halfW - m),
      z: osgn * clamp(depth, 0.5, COURT.halfL - m),
    });
    const away = () => (opp.pos.x > 0 ? -1 : 1) * rand(1.4, 2.5, this.random);
    // 0 for an easy player, 1 for a pro: better players punish balls that sit up a little
    const skill = clamp((d.attack - 0.3) / 0.36, 0, 1);
    // patience runs out: the longer the dink rally, the lower the ball anyone will speed up
    const itch = clamp(g.rallyShots / 14, 0, 1);
    const attackHeight = 0.95 - 0.27 * skill - 0.12 * itch;
    let spec, tgt;

    if (plan.erne) {
      // the erne: put it away down the line
      return { spec: 'drive', target: T(Math.sign(C.x) * rand(0.6, 1.8, this.random), rand(2.4, 4.6, this.random)), errMode: null };
    }
    if (aroundPost(C, ath, plan.b > 0) && this.random() < (d.atp ?? 0.4)) {
      // pulled out past the post: low around it, to the far sideline
      return { spec: 'drive', target: T(Math.sign(C.x) * rand(1.6, 2.6, this.random), rand(1.8, 4.2, this.random)), errMode: null };
    }
    if (hits === 1) {
      spec = r < 0.75 ? 'return' : 'drive';
      tgt = T(r < 0.55 ? bhX * rand(0.6, 2.0, this.random) : rand(-1, 1, this.random), rand(4.9, 6.0, this.random));
    } else if (hits === 2) {
      if (oppAtNet && this.random() < d.drop) {
        spec = 'drop';
        tgt = T(rand(-1.6, 1.6, this.random) + bhX * 0.4, rand(0.8, 1.7, this.random));
      } else {
        spec = 'drive';
        tgt = this.random() < 0.5 ? T(opp.pos.x * 0.5 + bhX * 0.6, rand(4.5, 6.0, this.random)) : T(away(), rand(4.6, 6.0, this.random));
      }
    } else if (C.y > 1.25 && myDepth < 5.2 && this.random() < d.attack + 0.3) {
      spec = C.y > 1.85 ? 'smash' : 'drive';
      tgt = this.random() < 0.5
        ? T(opp.pos.x + gauss(this.random) * 0.3, Math.max(oppDepth + 1.5, 3.5))
        : T(away() * 1.1, rand(3.5, 5.5, this.random));
    } else if (myDepth < 3.4) {
      if (oppAtNet) {
        if (C.y > attackHeight && this.random() < d.attack * (1 + 0.8 * itch)) {
          spec = 'drive';
          tgt = T(opp.pos.x + bhX * 0.25 + gauss(this.random) * 0.25, oppDepth + rand(1.5, 3, this.random));
        } else if (r < (d.lob ?? 0.04)) {
          spec = 'lob';
          tgt = T(away(), rand(5.3, 6.1, this.random));
        } else if (!g.doubles && C.y > 0.5 && r < 0.3 + 0.15 * skill) {
          // singles: one player can't cover the whole kitchen, so go for the pass
          spec = 'drive';
          tgt = T(away() * 1.2, rand(4.2, 5.8, this.random));
        } else {
          spec = 'dink';
          tgt = T(this.random() < 0.6 ? -C.x * 0.8 + gauss(this.random) * 0.4 : bhX * rand(0.6, 2.0, this.random), rand(0.8, 1.8, this.random));
        }
      } else if (r < 0.55) {
        spec = 'drive';
        tgt = T(away(), rand(4.5, 6.0, this.random));
      } else {
        spec = 'dink';
        tgt = T(away() * 0.8, rand(1.0, 1.8, this.random));
      }
    } else if (oppAtNet) {
      if (r < d.drop) {
        spec = myDepth < 5 ? 'reset' : 'drop';
        tgt = T(rand(-1.6, 1.6, this.random), rand(0.7, 1.7, this.random));
      } else if (r < d.drop + (d.lobBack ?? 0.12)) {
        spec = 'lob';
        tgt = T(away(), rand(5.2, 6.1, this.random));
      } else {
        spec = 'drive';
        tgt = T(opp.pos.x + gauss(this.random) * 0.4, oppDepth + 1.5);
      }
    } else if (r < 0.5) {
      spec = 'drive';
      tgt = T(away(), rand(4.8, 6.1, this.random));
    } else {
      spec = 'drop';
      tgt = T(rand(-1.5, 1.5, this.random), rand(0.8, 1.7, this.random));
    }

    let errMode = null;
    // long rallies wear on concentration, less so for better players
    const pressure = 1 + (g.rallyShots / 9) * (1.5 - 0.6 * skill);
    if (this.random() < d.err * pressure) errMode = this.random() < 0.55 ? 'net' : 'long';
    this.lastSpec = spec;
    this.lastTargetX = tgt.x;
    return { spec, target: tgt, errMode };
  }

  serve() {
    const g = this.game, ath = this.ath, d = this.d;
    const boxX = -g.match.serverX();
    const recvBh = -sideSign(otherSide(ath.side));
    const r = this.random();
    const spec = r < 0.62 ? 'serve' : r < 0.9 ? 'softServe' : 'lobServe';
    const m = d.margin;
    let x;
    const rr = this.random();
    if (rr < 0.45 && Math.sign(recvBh) === Math.sign(boxX)) x = boxX * rand(1.7, COURT.halfW - m, this.random);
    else if (rr < 0.75) x = boxX * rand(0.5, 1.1, this.random);
    else x = boxX * rand(1.0, COURT.halfW - m, this.random);
    const depth = spec === 'lobServe' ? rand(5.0, COURT.halfL - m, this.random) : rand(4.4, COURT.halfL - m - 0.15, this.random);
    const errMode = this.random() < d.err * 0.5 ? (this.random() < 0.5 ? 'net' : 'long') : null;
    this.lastSpec = spec;
    this.lastTargetX = x;
    g.startServe(ath, { spec, target: { x, z: -ath.sgn * depth }, errMode });
  }
}

// Moves the human's player like a good club player would: holds the baseline
// on the return, moves up behind the kitchen, runs down each ball, lets balls
// that are clearly going out pass, and recovers. The human picks the shot.
const PILOT = { react: [0.1, 0.14], read: 0.9, err: 0, margin: 0.5 };

export class Pilot extends BotBrain {
  constructor(ath, game, random = Math.random) {
    super(ath, game, PILOT, random);
  }

  update(dt, now) {
    const g = this.game, ath = this.ath;
    if (g.state === 'preServe') { ath.moveTarget = null; return; }
    if (g.controls.movement === 'manual') { ath.moveTarget = null; return; } // you run your player
    if (g.doubles && g.ref.live && g.ref.lastHitter && g.ref.lastHitter !== ath.side && g.chaserFor(ath.side, now) !== ath) {
      ath.moveTarget = this.homeTarget();
      return;
    }
    super.update(dt, now);
    // timing is yours: keep running to where the ball will be at its best moment, but don't swing
    const incoming = g.ref.lastHitter && g.ref.lastHitter !== ath.side;
    if (!incoming || !g.ref.live) this.chase = false;
    else if (this.chase && this.decided && !this.letGo && now - this.chaseAt > 0.1) {
      this.chaseAt = now;
      this.chaseTo(now);
    }
  }

  chaseTo(now) {
    const ideal = this.game.idealContact(now, this.ath.teamIndex ? `${this.ath.side}1` : this.ath.side);
    if (!ideal) return;
    // a ball by the sideline at the kitchen that you can get outside of: set up the erne
    const e = !this.game.ref.needBounce && (this.erneFor === this.game.ref.lastHitT || erneReachable(this.ath, ideal, now));
    if (e) { this.erneFor = this.game.ref.lastHitT; this.ath.moveTarget = { ...erneSpot(this.ath, ideal) || this.ath.moveTarget, urgency: 1 }; return; }
    this.ath.moveTarget = this.legalSpot(ideal);
  }

  // where to run for the ball: never into the kitchen for a volley
  legalSpot(plan) {
    const minD = COURT.nvz + 0.25, s = this.ath.sgn;
    const z = plan.b === 0 && plan.ideal.z * s < minD ? minD * s : plan.ideal.z;
    return { x: plan.ideal.x, z, urgency: 1 };
  }

  engage(plan, now) {
    if (this.game.controls.timing === 'manual') {
      const ideal = this.game.idealContact(now, this.ath.teamIndex ? `${this.ath.side}1` : this.ath.side) || plan;
      this.chase = true;
      this.chaseAt = now;
      this.chaseT = ideal.t;
      this.ath.moveTarget = this.legalSpot(ideal);
      return;
    }
    this.ath.commitSwing(plan, this.chooseShot(plan), now);
    const sw = this.ath.swing;
    if (sw && sw.commitT === now) sw.manual = true;
  }

  // Hybrid: you decide where to wait between shots; the pilot still runs the ball down.
  homeTarget() {
    const h = super.homeTarget();
    const b = this.game.homeBiases?.[this.ath.teamIndex ? `${this.ath.side}1` : this.ath.side] || this.game.homeBias;
    if (this.game.controls.movement !== 'hybrid' || !b) return h;
    if (b.depth !== null) h.z = b.depth * this.ath.sgn;
    if (b.x !== null) h.x = b.x;
    return h;
  }

  chooseShot() {
    return { type: 'user', spec: 'reset', target: this.game.clampAim(this.game.aims[this.ath.teamIndex ? `${this.ath.side}1` : this.ath.side], this.ath.side) };
  }

  noteShot(spec, targetX) {
    this.lastSpec = spec;
    this.lastTargetX = targetX;
  }
}
