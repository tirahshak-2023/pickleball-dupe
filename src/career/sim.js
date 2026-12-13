// Career sim: computer-vs-computer matches played point by point with real
// side-out scoring (game to 11 or 5, win by 2, best of 1/3/5, two servers a
// side in doubles). Who wins each rally comes from both sides' Levels, form,
// fatigue, injuries, nerves, doubles chemistry and any analyst game plan that
// targets a real weakness, so results agree with the Levels the bots use in a
// real match.
//
// Two seeded streams keep it deterministic and cheap: stream A decides the
// score (rally winners, rally lengths, injuries) and is all a quick "lite" run
// uses; stream B only paints the shots of each rally (kind, forehand or
// backhand, height, spot, speed, outcome) for a full synthetic match record in
// the architecture §3.2 shape. The same seed always gives the same score with
// or without the record, so a record can be rebuilt later for an analyst
// instead of being stored. Shot errors follow each player's hidden traits, so
// scouting from these records is truthful.
import { seededRandom, COURT } from '../constants.js';
import { summarize } from '../match-record.js';
import { hash32, clamp, sigmoid, round2, between, pickWeighted, LEG_REGIONS, ARM_REGIONS, REGIONS, GRADES, REGION_WEIGHTS, GRADE_WEIGHTS } from './world.js';

export const SIM = {
  RALLY_PER_LEVEL: 0.42,   // logit of the rally win chance per Level of difference (a 1.0 gap gives about 70% of points)
  SERVE_EDGE: -0.12,       // logit edge of the serving side (the receivers have the edge in pickleball)
  FORM_LEVEL: 0.15,        // Level gained from top form (form runs -1..1)
  FATIGUE_LEVEL: 0.3,      // Level lost when a player starts fully fatigued
  TIRE_PER_RALLY: 0.0012,  // Level lost per average rally played (stamina 1)
  NERVES_LEVEL: 0.6,       // Level lost per unit of nerves above 1 when the game is close late on
  CLOSE_FROM: 3,           // "late on": within this many points of the target
  CLOSE_GAP: 2,            // "close": a score gap of at most this
  PLAN_EDGE: 0.25,         // Level gained per unit of real weakness a game plan targets
  PLAN_MISS: 0.12,         // Level lost per unit of strength a game plan wrongly targets
  CHEM_LEVEL: 0.1,         // Level gained by a doubles pair with full chemistry
  INJURY_LEVEL: { niggle: 0.08, minor: 0.2, moderate: 0.45, severe: 0.9 }, // Level lost while carrying an injury
  INJURY_PER_RALLY: 0.00011, // chance of a new injury per rally for a fresh 25-year-old
  INJURY_AGE_FROM: 30,     // injury risk rises from this age ...
  INJURY_AGE_STEP: 0.08,   // ... by this much per year
  INJURY_FATIGUE: 2,       // extra risk factor at full fatigue
  INJURY_NIGGLE: 1.6,      // risk factor while playing through a niggle
  RETIRE_CHANCE: { niggle: 0, minor: 0.3, moderate: 0.85, severe: 1 }, // chance a player retires hurt when injured in a match
  SERVE_END: 0.045,        // share of rallies that end on the serve at Level 5
  SERVE_END_PER_LEVEL: 0.012, // more serve-end rallies per Level below 5
  RALLY_BASE: 4.2,         // average shots per rally at Level 2
  RALLY_PER_LEVEL_SHOTS: 1.15, // more shots per Level above 2
  RALLY_DOUBLES: 2.2,      // doubles rallies are longer
  STYLE_RALLY: { allround: 0, banger: -1.4, dinker: 2, lobber: 0.8, counter: 0.6 }, // shots added by style
  ERROR_END: 0.64,         // share of rallies ending on an error (the rest end on a winner) at Level 4
  ERROR_END_PER_LEVEL: -0.03, // fewer errors per Level above 4
  SECS_BASE: 5,            // seconds of a rally with no shots
  SECS_PER_SHOT: 1.5,      // seconds per shot
  SECS_BETWEEN: 22,        // seconds between points
  SECS_BREAK: 90,          // seconds between games
  LOAD_TIRED: 0.5,         // share of in-match tiredness carried into the week's fatigue
  LOAD_MINUTES: 1200,      // minutes on court that add a full point of fatigue
};

export const SHOT_KINDS = ['serve', 'return', 'drive', 'drop', 'dink', 'lob', 'smash', 'volley', 'reset', 'block'];
export const HEIGHTS = ['low', 'mid', 'high'];
// Shot row outcome codes (src/match-record.js OUTCOMES): in play, won the rally, lost it.
export const OUTCOME = { PLAY: 0, WON: 1, ERR: 2 };

// Expected share of points for a side Level `a` against `b` under side-out
// scoring: rallies won p, points won p² / (p² + (1-p)²).
export function expectedShare(a, b) {
  const p = sigmoid(SIM.RALLY_PER_LEVEL * (a - b));
  return (p * p) / (p * p + (1 - p) * (1 - p));
}

const regionFactor = (region) => (LEG_REGIONS.has(region) ? 1 : ARM_REGIONS.has(region) ? 0.8 : 0.9);
export function injuryPenalty(injuries) {
  let pen = 0;
  for (const i of injuries || []) pen += (SIM.INJURY_LEVEL[i.grade] || 0) * regionFactor(i.region);
  return pen;
}

// How much Level a game plan gains against these traits (and injuries):
// targeting a real weakness pays, targeting a strength costs a little.
export function planEdge(plan, traits, injuries = []) {
  if (!plan || !traits) return 0;
  let good = 0, bad = 0;
  const add = (w, v) => { if (v > 0) good += w * v; else bad += w * -v; };
  if (plan.targetSide === 'bh') add(1, traits.bhErr - 1);
  if (plan.targetSide === 'fh') add(1, traits.fhErr - 1);
  add(plan.low || 0, traits.lowErr - 1);
  add(plan.lobs || 0, traits.lobDefense - 1);
  add(plan.corners || 0, (1 - traits.stamina) + 0.5 * (traits.lobDefense - 1));
  add(plan.slices || 0, 0.5 * (traits.lowErr - 1));
  add(plan.body || 0, 1 - traits.pace);
  const legs = (injuries || []).some((i) => LEG_REGIONS.has(i.region));
  const arms = (injuries || []).some((i) => ARM_REGIONS.has(i.region));
  if (legs) good += 0.4 * ((plan.corners || 0) + (plan.lobs || 0));
  if (arms) good += 0.4 * (plan.slices || 0);
  return SIM.PLAN_EDGE * good - SIM.PLAN_MISS * bad;
}

const avg = (list, f) => list.reduce((s, x) => s + f(x), 0) / list.length;

// Strength of a side before in-match tiredness and nerves: it only changes
// when someone picks up an injury, so it is computed once and on injuries.
function baseStrength(players, plan, oppPlayers, chem) {
  let s = avg(players, (p) => p.level + SIM.FORM_LEVEL * (p.form || 0) - SIM.FATIGUE_LEVEL * (p.fatigue || 0) - injuryPenalty(p.injuries));
  s += SIM.CHEM_LEVEL * (chem || 0);
  if (plan) s += avg(oppPlayers, (o) => planEdge(plan, o.traits, o.injuries));
  return s;
}

function meanShots(a, b, doubles) {
  const lv = (avg(a, (p) => p.level) + avg(b, (p) => p.level)) / 2;
  const style = (avg(a, (p) => SIM.STYLE_RALLY[p.style] || 0) + avg(b, (p) => SIM.STYLE_RALLY[p.style] || 0)) / 2;
  return Math.max(3, SIM.RALLY_BASE + (lv - 2) * SIM.RALLY_PER_LEVEL_SHOTS + style + (doubles ? SIM.RALLY_DOUBLES : 0));
}

// ---------------------------------------------------------------- the match
// opts: { seed, format: { target, bestOf, winBy }, doubles, a: [P], b: [P],
//         plans: { a, b }, chem: { a, b }, full, meta }
// P = { id, name, level, style, traits, form, fatigue, injuries, age }
// Returns { winner: 'a'|'b', games: [[a, b]], retired, rallies, minutes,
//           injuries: [{ side, index, region, grade }], load: { a: [], b: [] }, record }
export function simMatch(opts) {
  const { seed, format = { target: 11, bestOf: 3, winBy: 2 }, doubles = false, full = false, meta = {} } = opts;
  const plans = opts.plans || {}, chem = opts.chem || {};
  const sides = { a: opts.a.map((p) => ({ ...p, injuries: (p.injuries || []).map((i) => ({ region: i.region, grade: i.grade })) })), b: opts.b.map((p) => ({ ...p, injuries: (p.injuries || []).map((i) => ({ region: i.region, grade: i.grade })) })) };
  const rA = seededRandom(hash32(seed, 'A'));
  const paint = full ? newPainter(seededRandom(hash32(seed, 'B')), sides, plans, doubles, format, meta) : null;
  const tired = { a: sides.a.map(() => 0), b: sides.b.map(() => 0) };
  const mean = meanShots(sides.a, sides.b, doubles);
  const avgLevel = (avg(sides.a, (p) => p.level) + avg(sides.b, (p) => p.level)) / 2;
  const serveEnd = clamp(SIM.SERVE_END + (5 - avgLevel) * SIM.SERVE_END_PER_LEVEL, 0.02, 0.12);
  const need = Math.ceil(format.bestOf / 2);
  const games = [];
  const won = { a: 0, b: 0 };
  const injuries = [];
  let rallies = 0, secs = 0, retired = null;
  const firstServer = rA() < 0.5 ? 'a' : 'b';
  const base = { a: 0, b: 0 };
  const rebase = () => {
    base.a = baseStrength(sides.a, plans.a, sides.b, chem.a);
    base.b = baseStrength(sides.b, plans.b, sides.a, chem.b);
  };
  rebase();
  const nerves = {
    a: SIM.NERVES_LEVEL * Math.max(0, avg(sides.a, (p) => (p.traits?.nerves ?? 1) - 1)),
    b: SIM.NERVES_LEVEL * Math.max(0, avg(sides.b, (p) => (p.traits?.nerves ?? 1) - 1)),
  };
  const meanTired = (list) => list.reduce((s, t) => s + t, 0) / list.length;

  for (let g = 0; won.a < need && won.b < need && !retired; g++) {
    const score = { a: 0, b: 0 };
    // serving first alternates game by game
    let server = g % 2 === 0 ? firstServer : (firstServer === 'a' ? 'b' : 'a');
    // doubles: the first service turn of a game has only one server ("0-0-2")
    let serverNo = 2;
    paint?.startGame(g);
    while (!retired) {
      const other = server === 'a' ? 'b' : 'a';
      const late = Math.max(score.a, score.b) >= format.target - SIM.CLOSE_FROM && Math.abs(score.a - score.b) <= SIM.CLOSE_GAP;
      let sa = base.a - meanTired(tired.a);
      let sb = base.b - meanTired(tired.b);
      if (late) { sa -= nerves.a; sb -= nerves.b; }
      const edge = SIM.RALLY_PER_LEVEL * (sa - sb) + (server === 'a' ? SIM.SERVE_EDGE : -SIM.SERVE_EDGE);
      const winner = rA() < sigmoid(edge) ? 'a' : 'b';
      // rally length (stream A, so fatigue does not depend on the painting)
      const len = rA() < serveEnd ? 1 : 2 + Math.floor(-Math.log(1 - rA() * 0.999) * (mean - 2));
      const rSecs = SIM.SECS_BASE + len * SIM.SECS_PER_SHOT;
      rallies++;
      secs += rSecs + SIM.SECS_BETWEEN;
      for (const s of ['a', 'b']) {
        sides[s].forEach((p, i) => {
          tired[s][i] += SIM.TIRE_PER_RALLY * (len / mean) / clamp(p.traits?.stamina ?? 1, 0.5, 1.5) / (doubles ? 1.6 : 1);
        });
      }
      paint?.rally({ game: g, server, serverNo, winner, len, secs: rSecs, score, late, tired });
      // injuries: a small hazard each rally, rising with fatigue, age, effort and a niggle
      for (const s of ['a', 'b']) {
        const oppPlan = s === 'a' ? plans.b : plans.a;
        const effort = 1 + 0.5 * ((oppPlan?.corners || 0) + (oppPlan?.lobs || 0));
        sides[s].forEach((p, i) => {
          const age = Math.max(0, (p.age || 25) - SIM.INJURY_AGE_FROM) * SIM.INJURY_AGE_STEP;
          const niggle = p.injuries.some((x) => x.grade === 'niggle') ? SIM.INJURY_NIGGLE : 1;
          const h = SIM.INJURY_PER_RALLY * (len / mean) * (1 + SIM.INJURY_FATIGUE * ((p.fatigue || 0) + tired[s][i])) * (1 + age) * niggle * effort / clamp(p.traits?.stamina ?? 1, 0.5, 1.5);
          if (rA() < h) {
            const region = REGIONS[pickWeighted(rA, REGION_WEIGHTS)];
            const grade = GRADES[pickWeighted(rA, GRADE_WEIGHTS)];
            p.injuries.push({ region, grade });
            injuries.push({ side: s, index: i, region, grade, game: g, at: { a: score.a, b: score.b } });
            paint?.injury(s, i, region, grade, g, score);
            if (!retired && rA() < SIM.RETIRE_CHANCE[grade]) retired = s;
            rebase();
          }
        });
      }
      if (retired) break;
      if (winner === server) {
        score[server]++;
        if (score[server] >= format.target && score[server] - score[other] >= format.winBy) break;
      } else if (doubles && serverNo === 1) {
        serverNo = 2;
      } else {
        server = other;
        serverNo = 1;
      }
    }
    games.push([score.a, score.b]);
    if (!retired) {
      won[score.a > score.b ? 'a' : 'b']++;
      secs += SIM.SECS_BREAK;
      // a short break lets everyone breathe a little
      for (const s of ['a', 'b']) tired[s] = tired[s].map((t) => t * 0.85);
    }
  }
  const winner = retired ? (retired === 'a' ? 'b' : 'a') : (won.a > won.b ? 'a' : 'b');
  const minutes = Math.round(secs / 60);
  // fatigue carried out of the match (0..1 scale of a player's weekly fatigue)
  const carry = (t) => round2(SIM.LOAD_TIRED * t + minutes / SIM.LOAD_MINUTES);
  const load = { a: tired.a.map(carry), b: tired.b.map(carry) };
  const out = { winner, games, retired, rallies, minutes, injuries, load, record: null };
  if (paint) out.record = paint.finish({ winner, games, retired, injuries, minutes });
  return out;
}

// ---------------------------------------------------------------- the painter (stream B)
// Builds rallies, shot rows, effort, kitchen time and timeouts in exactly the
// record format of src/match-record.js, so its summarize() reads them.
const KIND = Object.fromEntries(SHOT_KINDS.map((k, i) => [k, i]));
const BH_SHARE = { serve: 0, return: 0.35, drive: 0.4, drop: 0.42, dink: 0.6, lob: 0.35, smash: 0.05, volley: 0.5, reset: 0.5, block: 0.55 };
const HEIGHT_MIX = {
  serve: [0.1, 0.9, 0], return: [0.3, 0.7, 0], drive: [0.2, 0.65, 0.15], drop: [0.35, 0.6, 0.05], dink: [0.75, 0.25, 0],
  lob: [0.2, 0.6, 0.2], smash: [0, 0, 1], volley: [0.25, 0.55, 0.2], reset: [0.6, 0.4, 0], block: [0.3, 0.6, 0.1],
};
const MPH = {
  serve: [30, 44], return: [24, 38], drive: [34, 52], drop: [14, 24], dink: [7, 14], lob: [18, 28], smash: [44, 60],
  volley: [20, 38], reset: [11, 19], block: [14, 28],
};
// Kind mix while both sides are at the kitchen, and in transition.
const KITCHEN_MIX = { dink: 0.62, volley: 0.12, drive: 0.06, reset: 0.06, block: 0.08, lob: 0.04, smash: 0.02 };
const TRANSITION_MIX = { drive: 0.3, volley: 0.2, reset: 0.18, block: 0.14, drop: 0.1, lob: 0.05, smash: 0.03 };
const THIRD_DROP = { allround: 0.6, banger: 0.25, dinker: 0.78, lobber: 0.35, counter: 0.5 };
const WINNER_MIX = {
  allround: { drive: 0.3, volley: 0.3, smash: 0.2, dink: 0.1, lob: 0.1 },
  banger: { drive: 0.5, smash: 0.25, volley: 0.2, lob: 0.05 },
  dinker: { volley: 0.35, dink: 0.25, drive: 0.15, smash: 0.15, lob: 0.1 },
  lobber: { lob: 0.4, drive: 0.25, smash: 0.15, volley: 0.2 },
  counter: { block: 0.3, volley: 0.35, drive: 0.25, smash: 0.1 },
};
const ERR_BASE = { serve: 0.02, return: 0.04, drive: 0.12, drop: 0.11, dink: 0.035, lob: 0.09, smash: 0.07, volley: 0.07, reset: 0.08, block: 0.07 };
const NVZ_SHARE = 0.05;        // share of kitchen-phase volley errors that are kitchen (NVZ) faults
const KITCHEN_SECS = 1.5;      // seconds in the kitchen per kitchen-phase shot
const SPECIAL = { erne: 1, atp: 2, dive: 3, tweener: 4 }; // src/match-record.js SPECIALS

function newPainter(r, sides, plans, doubles, format, meta) {
  const sideName = { a: 'near', b: 'far' };
  const rallies = [], shots = [], timeouts = [], ends = [], injuries = [];
  const blankEffort = () => ({ sprints: 0, longSprints: 0, reversals: 0, lunges: 0, dives: 0, hardStops: 0, metres: 0, highSpeedMetres: 0 });
  const effort = { a: sides.a.map(blankEffort), b: sides.b.map(blankEffort) };
  const kitchen = { a: sides.a.map(() => 0), b: sides.b.map(() => 0) };
  let startEnd = { a: 'a', b: 'b' };
  let lastTimeoutGame = -1;
  const sgn = (s) => (s === 'a' ? 1 : -1);
  // which player of a side hits: doubles splits the shots
  const hitter = (s) => (sides[s].length === 1 ? 0 : (r() < 0.5 ? 0 : 1));
  const bhShare = (s, kind) => {
    const opp = s === 'a' ? plans.b : plans.a;
    let share = BH_SHARE[kind];
    if (opp?.targetSide === 'bh') share += 0.15;
    if (opp?.targetSide === 'fh') share -= 0.15;
    return clamp(share, 0, 0.9);
  };
  const heightMix = (s, kind) => {
    const opp = s === 'a' ? plans.b : plans.a;
    const m = HEIGHT_MIX[kind].slice();
    if (opp?.low) { m[0] += 0.2 * opp.low; m[1] = Math.max(0.01, m[1] - 0.1 * opp.low); }
    return m;
  };
  // end: null (in play), 'winner', 'out', 'net', 'long', 'short'
  function row(s, i, kind, hand, height, end, special) {
    const k = sgn(s);
    const deep = kind === 'serve' || kind === 'return' || (kind === 'drive' && r() < 0.6) || kind === 'lob';
    const depth = deep ? between(r, 5.6, 6.6) : kind === 'reset' || kind === 'drop' ? between(r, 3.2, 6.2) : between(r, 2.2, 2.9);
    const x = round2(between(r, -2.8, 2.8));
    const z = round2(k * depth);
    let tx = round2(between(r, -2.9, 2.9));
    let tz = round2(-k * (kind === 'dink' || kind === 'drop' || kind === 'reset' ? between(r, 0.6, COURT.nvz - 0.05) : between(r, 3.6, 6.5)));
    if (end === 'out' || end === 'long') { if (r() < 0.6 || end === 'long') tz = round2(-k * between(r, COURT.halfL + 0.1, COURT.halfL + 0.9)); else tx = round2((r() < 0.5 ? -1 : 1) * between(r, COURT.halfW + 0.05, COURT.halfW + 0.6)); }
    if (end === 'net') { tx = x; tz = 0; }
    if (end === 'short') tz = round2(-k * between(r, 0.3, COURT.nvz - 0.05));
    const [lo, hi] = MPH[kind];
    let mph = between(r, lo, hi);
    if (sides[s][i].style === 'banger' && (kind === 'drive' || kind === 'smash')) mph += 4;
    shots.push([s === 'a' ? 0 : 1, i, KIND[kind], hand, height, x, z, tx, tz, Math.round(mph * 10) / 10, end === null ? OUTCOME.PLAY : end === 'winner' ? OUTCOME.WON : OUTCOME.ERR, special || 0]);
  }
  function addEffort(s, i, kind, height, chasedLob, plan) {
    const e = effort[s][i];
    const corners = plan?.corners || 0;
    const p = sides[s][i];
    if (r() < 0.22 + 0.3 * corners) { e.sprints++; e.highSpeedMetres += 3.5; }
    if (chasedLob && r() < 0.6 * clamp(p.traits?.lobDefense ?? 1, 0.5, 1.6)) { e.longSprints++; e.reversals++; e.highSpeedMetres += 6; }
    if (r() < 0.07 + 0.1 * corners) e.reversals++;
    if (height === 0 && r() < 0.14) e.lunges++;
    if (r() < 0.1) e.hardStops++;
    e.metres += 2.5 + (kind === 'lob' ? 4 : 0);
  }
  return {
    startGame(g) {
      if (g > 0) startEnd = { a: startEnd.b, b: startEnd.a };
      ends.push({ near: startEnd.a, far: startEnd.b });
    },
    rally({ game, server, serverNo, winner, len, secs, score, late }) {
      const loser = winner === 'a' ? 'b' : 'a';
      const other = server === 'a' ? 'b' : 'a';
      const lv = (avg(sides.a, (p) => p.level) + avg(sides.b, (p) => p.level)) / 2;
      // the rally ends on an error or a winner; the length's parity must match who hits last
      let n = len;
      let endsOnError;
      if (n === 1) endsOnError = winner !== server; // a serve fault, or an ace
      else {
        endsOnError = r() < clamp(SIM.ERROR_END + (lv - 4) * SIM.ERROR_END_PER_LEVEL, 0.4, 0.8);
        const lastHitter = n % 2 === 1 ? server : other;
        if (lastHitter !== (endsOnError ? loser : winner)) n++;
      }
      let phase = 'transition';
      let prevKind = null;
      let reason = 'WINNER', kindOfEnd = 'winner', by = 0, left = null;
      for (let k = 1; k <= n; k++) {
        const s = k % 2 === 1 ? server : other;
        const i = k === 1 ? (doubles ? Math.min(serverNo - 1, sides[s].length - 1) : 0) : hitter(s);
        const p = sides[s][i];
        const plan = s === 'a' ? plans.b : plans.a; // the plan aimed at this hitter
        const last = k === n;
        let kind;
        if (k === 1) kind = 'serve';
        else if (k === 2) kind = 'return';
        else if (k === 3) {
          kind = r() < (THIRD_DROP[p.style] ?? 0.5) ? 'drop' : (p.style === 'lobber' && r() < 0.4 ? 'lob' : 'drive');
          if (kind === 'drop') phase = 'kitchen';
        } else kind = pickWeighted(r, phase === 'kitchen' ? KITCHEN_MIX : TRANSITION_MIX);
        if (k >= 4 && phase === 'transition' && (kind === 'reset' || kind === 'drop') && r() < 0.5) phase = 'kitchen';
        let end = null, special = 0;
        let hand = kind === 'serve' ? 0 : (r() < bhShare(s, kind) ? 1 : 0);
        let height = pickWeighted(r, heightMix(s, kind));
        if (last && endsOnError) {
          // the error lands where this player is weak: hand, height, the ball they were made to chase
          const t = p.traits || {};
          if (n > 1) {
            const kinds = {};
            const mix = k === 2 ? { return: 1 } : k === 3 ? { drop: 0.5, drive: 0.5 } : (phase === 'kitchen' ? KITCHEN_MIX : TRANSITION_MIX);
            for (const [kk, w] of Object.entries(mix)) {
              let ww = w * ERR_BASE[kk] * 10;
              if (prevKind === 'lob' && (kk === 'smash' || kk === 'lob' || kk === 'reset')) ww *= clamp(t.lobDefense ?? 1, 0.5, 2) * 1.6;
              if ((prevKind === 'drive' || prevKind === 'smash') && (kk === 'block' || kk === 'volley' || kk === 'reset')) ww *= 1.4 / clamp(t.pace ?? 1, 0.5, 1.5);
              if (p.injuries.some((x) => ARM_REGIONS.has(x.region)) && (kk === 'drive' || kk === 'smash')) ww *= 1.5;
              kinds[kk] = ww;
            }
            kind = pickWeighted(r, kinds);
          }
          const bh = bhShare(s, kind) * clamp(t.bhErr ?? 1, 0.5, 2);
          const fh = (1 - bhShare(s, kind)) * clamp(t.fhErr ?? 1, 0.5, 2);
          hand = kind === 'serve' ? 0 : (r() * (bh + fh) < bh ? 1 : 0);
          const hm = heightMix(s, kind);
          const legs = p.injuries.some((x) => LEG_REGIONS.has(x.region));
          height = pickWeighted(r, [hm[0] * clamp(t.lowErr ?? 1, 0.5, 2) * (legs ? 1.3 : 1), hm[1], hm[2] * clamp(t.highErr ?? 1, 0.5, 2)]);
          by = i;
          if (kind === 'serve') {
            const u = r();
            end = u < 0.45 ? 'net' : u < 0.8 ? 'long' : 'short';
            reason = end === 'net' ? 'NET' : end === 'long' ? 'FAULT · LONG' : 'FAULT · SHORT';
            kindOfEnd = end === 'net' ? 'error' : 'fault';
          } else if (phase === 'kitchen' && kind === 'volley' && r() < NVZ_SHARE) {
            end = 'net';
            reason = 'NVZ FAULT';
            kindOfEnd = 'fault';
          } else {
            end = r() < 0.55 ? 'net' : 'out';
            reason = end === 'net' ? 'NET' : 'OUT';
            kindOfEnd = 'error';
            // a ball sailing out is usually left alone by the side that wins the point
            if (end === 'out' && r() < 0.85) left = sides[winner].length > 1 && r() < 0.5 ? 1 : 0;
          }
        } else if (last) {
          const mix = { ...(WINNER_MIX[p.style] || WINNER_MIX.allround) };
          const o = sides[s === 'a' ? 'b' : 'a'];
          if (mix.lob) mix.lob *= avg(o, (q) => q.traits?.lobDefense ?? 1);
          if (mix.drive) mix.drive /= avg(o, (q) => q.traits?.pace ?? 1);
          kind = n === 1 ? 'serve' : pickWeighted(r, mix);
          if (kind === 'serve') hand = 0;
          height = pickWeighted(r, heightMix(s, kind));
          end = 'winner';
          reason = n === 1 ? 'ACE' : 'WINNER';
          kindOfEnd = 'winner';
          by = i;
          if (kind === 'volley' && phase === 'kitchen' && p.style !== 'banger' && r() < 0.04) special = SPECIAL.erne;
          else if (kind === 'drive' && r() < 0.01) special = SPECIAL.atp;
          else if (r() < 0.003) special = SPECIAL.tweener;
        }
        if (!special && kind !== 'serve' && r() < (p.style === 'counter' ? 0.006 : 0.002)) { special = SPECIAL.dive; effort[s][i].dives++; }
        row(s, i, kind, hand, height, end, special);
        addEffort(s, i, kind, height, prevKind === 'lob', plan);
        if (phase === 'kitchen' && k >= 3) kitchen[s][i] += KITCHEN_SECS;
        prevKind = kind;
      }
      rallies.push({
        game, server: sideName[server], winner: sideName[winner], reason, kind: kindOfEnd, shots: n, secs: round2(secs),
        startEnd: startEnd.a, by, left,
      });
      // the default timeout when the first side reaches 6 in a game to 11
      if (format.target === 11 && lastTimeoutGame !== game && Math.max(score.a, score.b) >= 6) {
        lastTimeoutGame = game;
        timeouts.push({ game, side: null, kind: 'default', at: { near: score.a, far: score.b } });
      }
      // a tiring or nervous player calls a timeout late on now and then
      if (late && r() < 0.03) timeouts.push({ game, side: sideName[loser], kind: 'player', at: { near: score.a, far: score.b } });
    },
    injury(s, i, region, grade, g, score) {
      injuries.push({ side: sideName[s], player: i, region, grade, at: { game: g, near: score.a, far: score.b } });
      if (grade !== 'niggle' && r() < 0.5) timeouts.push({ game: g, side: sideName[s], kind: 'medical', at: { near: score.a, far: score.b }, player: i });
    },
    finish({ winner, games, retired, minutes }) {
      for (const s of ['a', 'b']) effort[s].forEach((e) => { e.metres = Math.round(e.metres); e.highSpeedMetres = Math.round(e.highSpeedMetres); });
      const record = {
        v: 1, mode: 'career-sim', synthetic: true, format: { ...format }, doubles,
        sides: { near: sides.a.map((p) => ({ id: p.id, name: p.name })), far: sides.b.map((p) => ({ id: p.id, name: p.name })) },
        winner: sideName[winner], forfeit: retired ? sideName[retired] : null, endReason: retired ? 'forfeit' : 'finished',
        games: games.map(([a, b]) => ({ near: a, far: b })), ends, rallies, shots,
        effort: { near: effort.a, far: effort.b }, timeouts, injuries,
        kitchen: { near: kitchen.a.map((x) => Math.round(x * 10) / 10), far: kitchen.b.map((x) => Math.round(x * 10) / 10) },
        minutes, meta: { ...meta },
      };
      record.summary = {
        near: summarize(record, 'near'), far: summarize(record, 'far'),
        players: { near: sides.a.map((_, i) => summarize(record, 'near', i)), far: sides.b.map((_, i) => summarize(record, 'far', i)) },
      };
      return record;
    },
  };
}

// ---------------------------------------------------------------- summary
// A §3.2 summary from any record: the one kept on a synthetic record, else
// src/match-record.js summarize() on the record's rows.
export function summaryOf(record, side, player = null) {
  if (!record) return null;
  if (record.summary) {
    if (player === null) return record.summary[side] || null;
    return record.summary.players?.[side]?.[player] || null;
  }
  return Array.isArray(record.shots) && Array.isArray(record.rallies) ? summarize(record, side, player) : null;
}
