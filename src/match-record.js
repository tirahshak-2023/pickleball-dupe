// The match record and its stat sheet (architecture §3.2). The game feeds a
// MatchLog from read-only hooks (a shot, a bounce, a ball left to go out,
// the end of a rally, time in the kitchen, timeouts); nothing here changes
// play or draws a random number. The record is plain JSON (it rides along in
// online rollback snapshots and in saves); summarize() turns it into the
// sheet quests and analysts read, for a side or one player of a side.
import { COURT } from './constants.js';

export const RECORD_VERSION = 1;

// Shot rows: [side, player, kind, hand, height, x, z, tx, tz, mph, outcome, special]
//   side 0 near / 1 far · player 0, or 1 for the partner · kind: index into KINDS
//   hand 0 forehand / 1 backhand · height: index into HEIGHTS (contact height bands)
//   x, z: where it was struck · tx, tz: where it got to (its first bounce, or where
//   the other side struck it or it hit a body; null if neither happened), metres
//   mph: launch speed · outcome 0 still in play, 1 won the rally (it ended the
//   rally in the hitter's favour), 2 lost it (it ended the rally against the hitter)
//   special: column 12, after the eleven §3.2 columns: 0 none, else index into SPECIALS
export const SHOT_COLUMNS = ['side', 'player', 'kind', 'hand', 'height', 'x', 'z', 'tx', 'tz', 'mph', 'outcome', 'special'];
export const SIDE_CODES = ['near', 'far'];
export const KINDS = ['serve', 'return', 'drive', 'drop', 'dink', 'lob', 'smash', 'volley', 'reset', 'block'];
export const HANDS = ['fh', 'bh'];
export const HEIGHTS = ['low', 'mid', 'high'];
export const OUTCOMES = ['play', 'won', 'err'];
export const SPECIALS = ['', 'erne', 'atp', 'dive', 'tweener'];
export const EFFORT_KEYS = ['sprints', 'longSprints', 'reversals', 'lunges', 'dives', 'hardStops', 'metres', 'highSpeedMetres'];

const REC = {
  LOW_Y: 0.5, // contact below this height (m) is a low ball (the bots' lowErr trait uses the same line)
  HIGH_Y: 1.4, // contact above this is a high ball (highErr)
  BLOCK_SPEED: 12, // m/s: a soft volley against a ball coming faster than this is a block
  MPH: 2.237, // m/s to mph
  METRES: 100, // positions kept to the centimetre
  SECONDS: 100, // rally lengths kept to 1/100 s
  KITCHEN: 10, // kitchen time kept to 1/10 s
};

// Rally ends where the ball bounced outside the lines (a ball the other side could leave).
const OUT_REASONS = ['OUT', 'FAULT · LONG'];
// Rally ends that are a fault on the serve itself (when the rally was one shot long).
const SERVE_FAULT_REASONS = ['FAULT · SHORT', 'FAULT · LONG', 'FAULT · WRONG SERVICE COURT', 'NET'];

// Shot names (human shots, with any style word taken off the front) by kind.
const LABEL_KIND = {
  Block: 'block',
  Overhead: 'smash', 'Put-away': 'smash',
  Lob: 'lob', 'Offensive Lob': 'lob',
  'Punch Volley': 'volley', 'Roll Volley': 'volley', Counter: 'volley', 'Drop Volley': 'volley', Volley: 'volley',
  Dink: 'dink', Roll: 'dink',
  Drop: 'drop', 'Third-Shot Drop': 'drop',
  Reset: 'reset', 'Soft Reset': 'reset', Chop: 'reset', 'Chip Return': 'reset',
  Drive: 'drive', 'Third-Shot Drive': 'drive', 'Speed-up': 'drive', Flick: 'drive', 'Soft Drive': 'drive', 'Deep Return': 'drive',
};
// Computer shots (shots.js recipe names) by kind.
const SPEC_KIND = {
  drive: 'drive', smash: 'smash', dink: 'dink', drop: 'drop', reset: 'reset', lob: 'lob', return: 'drive',
  serve: 'serve', softServe: 'serve', lobServe: 'serve',
};

const round = (v, k) => Math.round(v * k) / k;
const sideCode = (side) => (side === 'far' ? 1 : 0);
const other = (side) => (side === 'near' ? 'far' : 'near');

export function emptyEffort() {
  return Object.fromEntries(EFFORT_KEYS.map((k) => [k, 0]));
}

export function sumEffort(list = []) {
  const out = emptyEffort();
  for (const e of list) for (const k of EFFORT_KEYS) out[k] += Number.isFinite(e?.[k]) ? e[k] : 0;
  for (const k of EFFORT_KEYS) out[k] = round(out[k], 100);
  return out;
}

// What kind of shot this was, for humans (by the shot's name) and computer players (by recipe).
export function shotKind({ serve = false, hitsBefore = 0, volley = false, label = null, spec = null, inSpeed = 0 } = {}) {
  if (serve) return 'serve';
  if (hitsBefore === 1) return 'return';
  const base = (label && LABEL_KIND[label]) || SPEC_KIND[spec] || 'drive';
  if (base === 'smash' || base === 'lob' || base === 'block' || base === 'volley') return base;
  if (volley) return inSpeed > REC.BLOCK_SPEED && (base === 'reset' || base === 'dink' || base === 'drop') ? 'block' : 'volley';
  return base === 'serve' ? 'drive' : base;
}

export const heightCode = (y) => (y < REC.LOW_Y ? 0 : y > REC.HIGH_Y ? 2 : 1);
export const specialCode = (name) => Math.max(0, SPECIALS.indexOf({ Erne: 'erne', 'Around the Post': 'atp', 'Diving Save': 'dive', Tweener: 'tweener' }[name] || ''));

// One match being written. All state is in own fields (no closures), so a
// rollback snapshot of the game restores it exactly.
export class MatchLog {
  constructor({ mode = 'quick', format = { target: 11, bestOf: 1, winBy: 2 }, doubles = false, sides = null } = {}) {
    const n = doubles ? 2 : 1;
    const team = (side) => {
      const list = Array.isArray(sides?.[side]) ? sides[side] : [];
      return Array.from({ length: n }, (_, i) => ({
        id: String(list[i]?.id ?? `${side}${i}`),
        name: String(list[i]?.name ?? (i ? 'PARTNER' : side === 'near' ? 'YOU' : 'OPPONENT')),
      }));
    };
    this.record = {
      v: RECORD_VERSION, mode: String(mode), format: { target: format.target, bestOf: format.bestOf, winBy: format.winBy }, doubles: !!doubles,
      sides: { near: team('near'), far: team('far') },
      winner: null, forfeit: null, endReason: 'finished',
      games: [], ends: [], rallies: [], shots: [],
      effort: { near: Array.from({ length: n }, emptyEffort), far: Array.from({ length: n }, emptyEffort) },
      timeouts: [], injuries: [],
      // seconds each player spent with a foot in the kitchen during live rallies (an addition to §3.2)
      kitchen: { near: Array(n).fill(0), far: Array(n).fill(0) },
    };
    this.rallyStart = 0; // first shot row of the rally in play
    this.open = -1; // the last shot row, until it gets a landing spot
    this.watch = null; // the side the last shot went to: { side, whiffed, by } (balls left to go out)
  }

  // The venue end each side starts a game at ({ near: 'a' | 'b', far }).
  startGame(ends) {
    this.record.ends.push({ near: ends.near, far: ends.far });
  }

  // A rally starts with the serve.
  serve() {
    this.rallyStart = this.record.shots.length;
    this.open = -1;
    this.watch = null;
  }

  shot({ side, player = 0, kind, backhand = false, y, x, z, speed, special = 0 }) {
    const rows = this.record.shots;
    // the last shot got as far as this contact (a volley: it never bounced)
    this.land(x, z);
    rows.push([sideCode(side), player ? 1 : 0, Math.max(0, KINDS.indexOf(kind)), backhand ? 1 : 0, heightCode(y),
      round(x, REC.METRES), round(z, REC.METRES), null, null, round(speed * REC.MPH, 10), 0, special]);
    this.open = rows.length - 1;
    this.watch = { side: other(side), whiffed: false, by: null };
  }

  // The first place the last shot got to (a bounce, a body, the other side's paddle).
  land(x, z) {
    const row = this.record.shots[this.open];
    if (!row || row[7] !== null) return;
    row[7] = round(x, REC.METRES);
    row[8] = round(z, REC.METRES);
  }

  // Someone on `side` swung at the ball coming to them and missed it.
  whiff(side) {
    if (this.watch?.side === side) this.watch.whiffed = true;
  }

  // A player chose to let the ball go (it looked out).
  letGo(side, player) {
    if (this.watch?.side === side && this.watch.by === null) this.watch.by = player;
  }

  addKitchen(side, player, dt) {
    const k = this.record.kitchen[side];
    if (k && player < k.length) k[player] += dt;
  }

  // info: { game, server, winner, loser, reason, kind, shots, secs, startEnd, by, nearest }
  //   by: the player the rally is credited to (the winner's last hitter, or the player who erred)
  //   nearest: the player of the winning side closest to where the ball landed
  rallyEnd(info) {
    const rows = this.record.shots;
    const last = rows.length > this.rallyStart ? rows[rows.length - 1] : null;
    if (last) last[10] = last[0] === sideCode(info.winner) ? 1 : 2;
    const left = OUT_REASONS.includes(info.reason) && this.watch?.side === info.winner && !this.watch.whiffed
      ? (this.watch.by ?? info.nearest ?? 0) : null;
    this.record.rallies.push({
      game: info.game, server: info.server, winner: info.winner, reason: info.reason, kind: info.kind,
      shots: info.shots, secs: round(Math.max(0, info.secs), REC.SECONDS), startEnd: info.startEnd,
      // additions to §3.2: who the result is credited to, and who left an out ball alone
      by: info.by ? 1 : 0, left: left === null ? null : left ? 1 : 0,
    });
    this.open = -1;
    this.watch = null;
  }

  // The last rally was given to the other side: the volleyer's momentum carried them into the kitchen.
  reverse(volleyerSide, volleyerPlayer) {
    const rally = this.record.rallies.at(-1);
    if (!rally) return;
    rally.winner = other(volleyerSide);
    rally.kind = 'fault';
    rally.reason = 'NVZ FAULT';
    rally.by = volleyerPlayer ? 1 : 0;
    rally.left = null;
    const rows = this.record.shots, from = rows.length - rally.shots;
    let theirs = -1;
    for (let i = Math.max(0, from); i < rows.length; i++) {
      rows[i][10] = 0;
      if (rows[i][0] === sideCode(volleyerSide) && rows[i][1] === (volleyerPlayer ? 1 : 0)) theirs = i;
    }
    if (theirs >= 0) rows[theirs][10] = 2;
  }

  timeout({ game, side = null, kind, at, player = null }) {
    const t = { game, side, kind, at: { near: at.near, far: at.far } };
    if (player !== null) t.player = player;
    this.record.timeouts.push(t);
  }

  // The finished record (a copy): games, result, and the Career effort and injuries.
  finish({ games, winner = null, forfeit = null, endReason = 'finished', effort = null, injuries = null }) {
    const r = JSON.parse(JSON.stringify(this.record));
    r.games = games.map((g) => ({ near: g.near, far: g.far }));
    r.winner = winner;
    r.forfeit = forfeit;
    r.endReason = endReason;
    for (const side of SIDE_CODES) {
      r.kitchen[side] = r.kitchen[side].map((s) => round(s, REC.KITCHEN));
      if (Array.isArray(effort?.[side])) r.effort[side] = r.effort[side].map((e, i) => ({ ...e, ...sumEffort([effort[side][i]]) }));
    }
    if (Array.isArray(injuries)) r.injuries = JSON.parse(JSON.stringify(injuries));
    return r;
  }
}

// ------------------------------------------------------------------ the stat sheet
// For one side, or one player of it (player 0 / 1). Points are scoreboard
// points (side-out scoring: a point is a rally the serving side won):
// `points` both sides together, `pointsWon` this side's. Team-wide numbers
// (points, rallies, pointsByEnd) stay team-wide in a player's sheet.
export function summarize(record, side, player = null) {
  const s = sideCode(side);
  const mine = (p) => player === null || p === player;
  const byKind = Object.fromEntries(KINDS.map((k) => [k, { n: 0, won: 0, err: 0 }]));
  const byHand = { fh: { n: 0, err: 0 }, bh: { n: 0, err: 0 } };
  const byHeight = { low: { n: 0, err: 0 }, mid: { n: 0, err: 0 }, high: { n: 0, err: 0 } };
  const specials = { erne: 0, atp: 0, dive: 0, tweener: 0 };
  let shots = 0, fastest = 0;
  for (const r of record.shots) {
    if (r[0] !== s || !mine(r[1])) continue;
    shots++;
    const k = byKind[KINDS[r[2]]], err = r[10] === 2;
    k.n++;
    if (r[10] === 1) k.won++; else if (err) k.err++;
    byHand[HANDS[r[3]]].n++;
    if (err) byHand[HANDS[r[3]]].err++;
    byHeight[HEIGHTS[r[4]]].n++;
    if (err) byHeight[HEIGHTS[r[4]]].err++;
    if (r[11]) specials[SPECIALS[r[11]]]++;
    fastest = Math.max(fastest, r[9]);
  }
  const rallies = record.rallies;
  const credited = (r, team) => team === side && mine(r.by);
  let winners = 0, errors = 0, faults = 0, aces = 0, serveFaults = 0, ballsLeft = 0, longest = 0, total = 0;
  const pointsByEnd = { a: { won: 0, played: 0 }, b: { won: 0, played: 0 } };
  const drops = { n: 0, good: 0 };
  let offset = 0;
  for (const r of rallies) {
    const loser = other(r.winner);
    if (r.kind === 'winner' && credited(r, r.winner)) { winners++; if (r.reason === 'ACE') aces++; }
    if (r.kind === 'error' && credited(r, loser)) errors++;
    if (r.kind === 'fault' && credited(r, loser)) faults++;
    if (r.shots === 1 && SERVE_FAULT_REASONS.includes(r.reason) && credited(r, loser)) serveFaults++;
    if (r.winner === side && r.left !== null && mine(r.left)) ballsLeft++;
    longest = Math.max(longest, r.shots);
    total += r.shots;
    // a point is a rally won by the serving side
    if (r.winner === r.server) {
      const end = side === 'near' ? r.startEnd : r.startEnd === 'a' ? 'b' : 'a';
      if (pointsByEnd[end]) {
        pointsByEnd[end].played++;
        if (r.winner === side) pointsByEnd[end].won++;
      }
    }
    // the third shot of the rally, if it was this side's drop
    const third = record.shots[offset + 2];
    if (r.shots >= 3 && third && third[0] === s && mine(third[1]) && KINDS[third[2]] === 'drop') {
      drops.n++;
      const toward = s === 0 ? -1 : 1;
      if (third[7] !== null && Math.sign(third[8]) === toward && Math.abs(third[8]) <= COURT.nvz && Math.abs(third[7]) <= COURT.halfW) drops.good++;
    }
    offset += r.shots;
  }
  const games = record.games || [];
  const kitchen = (record.kitchen?.[side] || []).filter((_, i) => mine(i)).reduce((a, b) => a + b, 0);
  return {
    points: games.reduce((n, g) => n + g.near + g.far, 0),
    pointsWon: games.reduce((n, g) => n + g[side], 0),
    rallies: rallies.length,
    shots, winners, errors, faults, aces, serveFaults,
    byKind, byHand, byHeight,
    thirdShotDrops: drops,
    longestRally: longest,
    avgRally: rallies.length ? round(total / rallies.length, 100) : 0,
    fastestMph: round(fastest, 10),
    specials,
    ballsLeft,
    kitchenSecs: round(kitchen, REC.KITCHEN),
    pointsByEnd,
    effort: sumEffort((record.effort?.[side] || []).filter((_, i) => mine(i))),
  };
}
