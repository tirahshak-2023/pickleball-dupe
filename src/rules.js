import { COURT, isInCourt, otherSide, sideOfZ, sideSign } from './constants.js';

// Match formats (architecture §3): side-out scoring, a game to 11 or 5, one
// game or the best of 3 or 5, win by 2.
export const FORMAT = {
  TARGET_MIN: 1, // shortest game allowed (tests use games to 1)
  TARGET_MAX: 21, // longest game allowed
  BEST_OF: [1, 3, 5], // match lengths
  WIN_BY_MAX: 2, // the usual margin
  DEFAULT: Object.freeze({ target: 11, bestOf: 1, winBy: 2 }),
};

// A format from any input: unknown or out-of-range values fall back to the default.
export function normalizeFormat(format = {}, fallback = FORMAT.DEFAULT) {
  const int = (v) => (Number.isInteger(v) ? v : NaN);
  const target = int(format?.target), bestOf = int(format?.bestOf), winBy = int(format?.winBy);
  return {
    target: target >= FORMAT.TARGET_MIN && target <= FORMAT.TARGET_MAX ? target : fallback.target,
    bestOf: FORMAT.BEST_OF.includes(bestOf) ? bestOf : fallback.bestOf,
    winBy: winBy >= 1 && winBy <= FORMAT.WIN_BY_MAX ? winBy : fallback.winBy,
  };
}

// Side-out scoring for singles and doubles: only the serving side scores.
export class Match {
  constructor({ bestOf = 1, target = 11, winBy = 2, firstServer = 'near', doubles = false, startingRightPlayer = 0 } = {}) {
    this.bestOf = bestOf;
    this.target = target;
    this.winBy = winBy;
    this.doubles = doubles;
    this.startingRightPlayer = startingRightPlayer === 1 ? 1 : 0;
    this.games = { near: 0, far: 0 };
    this.score = { near: 0, far: 0 };
    this.server = firstServer;
    this.serverNumber = doubles ? 2 : 1;
    this.rightPlayerIndex = { near: this.startingRightPlayer, far: 0 };
    this.serverPlayer = doubles ? this.rightPlayerIndex[firstServer] : 0;
    this.firstServer = firstServer;
    this.gameNo = 1;
    this.history = [];
    this.winner = null;
  }

  // The toss decided who serves first (only before the first rally of the match).
  setFirstServer(side) {
    if (this.gameNo !== 1 || this.score.near || this.score.far || this.history.length) return false;
    this.firstServer = side;
    this.server = side;
    this.serverNumber = this.doubles ? 2 : 1;
    this.serverPlayer = this.doubles ? this.rightPlayerIndex[side] : 0;
    return true;
  }

  get receiver() { return otherSide(this.server); }

  // Return the serving athlete's service-court side in global court coordinates.
  serverX() {
    const even = this.doubles
      ? this.serverPlayer === this.rightPlayerIndex[this.server]
      : this.score[this.server] % 2 === 0;
    return (even ? 1 : -1) * sideSign(this.server);
  }

  callout() {
    const score = `${this.score[this.server]}-${this.score[this.receiver]}`;
    return this.doubles ? `${score}-${this.serverNumber}` : score;
  }

  rallyWon(winner) {
    const res = { winner, point: false, sideOut: false, gameWon: null, matchWon: null };
    if (winner === this.server) {
      this.score[winner]++;
      res.point = true;
      if (this.doubles) this.rightPlayerIndex[winner] = 1 - this.rightPlayerIndex[winner];
      const loser = otherSide(winner);
      if (this.score[winner] >= this.target && this.score[winner] - this.score[loser] >= this.winBy) {
        this.games[winner]++;
        res.gameWon = winner;
        this.history.push({ near: this.score.near, far: this.score.far });
        if (this.games[winner] > this.bestOf / 2) {
          this.winner = winner;
          res.matchWon = winner;
        }
      }
    } else {
      if (this.doubles && this.serverNumber === 1) {
        this.serverNumber = 2;
        this.serverPlayer = 1 - this.serverPlayer;
      } else {
        this.server = winner;
        this.serverNumber = 1;
        this.serverPlayer = this.doubles ? this.rightPlayerIndex[winner] : 0;
        res.sideOut = true;
      }
    }
    return res;
  }

  startNextGame() {
    this.gameNo++;
    this.score = { near: 0, far: 0 };
    this.firstServer = otherSide(this.firstServer);
    this.server = this.firstServer;
    this.serverNumber = this.doubles ? 2 : 1;
    this.rightPlayerIndex = { near: this.startingRightPlayer, far: 0 };
    this.serverPlayer = this.doubles ? this.rightPlayerIndex[this.server] : 0;
  }
}

export class Referee {
  constructor() {
    this.live = false;
    this.hits = 0;
    this.lastHitter = null;
    this.lastAthlete = null;
    this.bounces = 0;
  }

  start(server, serverX) {
    this.live = true;
    this.server = server;
    this.hits = 0;
    this.lastHitter = null;
    this.lastAthlete = null;
    this.bounces = 0;
    this.lastHitT = 0;
    this.serveBoxX = -serverX; // serve goes cross-court
  }

  // Return of serve and the third shot must be played off the bounce.
  get needBounce() { return this.hits === 1 || this.hits === 2; }

  // x: where the player stands across the court. The kitchen ends at the
  // sidelines, so a volley from outside them (an erne) is legal.
  hitFault(side, volley, depth, x = 0) {
    if (volley && (this.hits === 1 || this.hits === 2)) return 'FAULT · TWO-BOUNCE RULE';
    if (volley && depth < COURT.nvz && Math.abs(x) <= COURT.halfW + 0.05) return 'NVZ FAULT';
    return null;
  }

  onHit(side, t, athleteIndex = 0) {
    this.hits++;
    this.lastHitter = side;
    this.lastAthlete = athleteIndex;
    this.bounces = 0;
    this.lastHitT = t;
  }

  // Returns { loser, reason, kind } when the bounce ends the rally.
  onBounce(x, z) {
    if (!this.live || !this.lastHitter) return null;
    this.bounces++;
    const side = sideOfZ(z);
    const hitter = this.lastHitter;
    if (this.bounces === 1) {
      if (side === hitter) return { loser: hitter, reason: 'NET', kind: 'error' };
      const inC = isInCourt(x, z);
      if (this.hits === 1) {
        const depth = Math.abs(z);
        if (inC && depth <= COURT.nvz) return { loser: hitter, reason: 'FAULT · SHORT', kind: 'fault' };
        if (!inC) return { loser: hitter, reason: 'FAULT · LONG', kind: 'fault' };
        if (x * this.serveBoxX < -COURT.lineW / 2) return { loser: hitter, reason: 'FAULT · WRONG SERVICE COURT', kind: 'fault' };
        return null;
      }
      if (!inC) return { loser: hitter, reason: 'OUT', kind: 'error' };
      return null;
    }
    // second bounce: whoever had to play it lost the rally (even if backspin carried it back over)
    return { loser: otherSide(hitter), reason: this.hits === 1 ? 'ACE' : 'WINNER', kind: 'winner' };
  }
}

// ------------------------------------------------------------------ the toss
// The winner of the coin toss chooses to serve, to receive, a starting end
// ('end-a' / 'end-b': the venue's ends) or to defer. The other team then
// takes its pick from what is left (serve or receive after an end, an end
// after serve or receive). Deferring passes the first pick to the other team.
export const TOSS_CHOICES = ['serve', 'receive', 'end-a', 'end-b', 'defer'];
const TOSS_CATEGORY = { serve: 'order', receive: 'order', 'end-a': 'end', 'end-b': 'end' };

// Who picks next and from what, after `picks` ([{ side, choice }]); chooser null = the toss is complete.
export function tossNext(winner, picks = []) {
  const real = picks.filter((p) => p.choice !== 'defer');
  if (real.length >= 2) return { chooser: null, options: [] };
  if (!picks.length) return { chooser: winner, options: [...TOSS_CHOICES] };
  if (!real.length) return { chooser: otherSide(winner), options: ['serve', 'receive', 'end-a', 'end-b'] };
  const first = real[0];
  return {
    chooser: otherSide(first.side),
    options: TOSS_CATEGORY[first.choice] === 'order' ? ['end-a', 'end-b'] : ['serve', 'receive'],
  };
}

// The outcome of a complete toss: the first server and the venue end each team starts at.
export function tossOutcome(picks = []) {
  let server = null, ends = null;
  for (const { side, choice } of picks) {
    if (choice === 'serve') server = side;
    else if (choice === 'receive') server = otherSide(side);
    else if (choice === 'end-a' || choice === 'end-b') {
      const mine = choice === 'end-a' ? 'a' : 'b';
      ends = side === 'near' ? { near: mine, far: mine === 'a' ? 'b' : 'a' } : { near: mine === 'a' ? 'b' : 'a', far: mine };
    }
  }
  return server && ends ? { server, ends } : null;
}

// A computer player's pick by personality: a strong player likes to receive
// (prefs.choice), anyone may defer (prefs.defer), and an end by prefs.end.
export function botTossPick(options, prefs = {}) {
  if (prefs.defer && options.includes('defer')) return 'defer';
  if (prefs.choice && options.includes(prefs.choice)) return prefs.choice;
  const end = prefs.end === 'b' ? 'end-b' : 'end-a';
  if (options.includes(end)) return end;
  return options.find((o) => o !== 'defer') || options[0];
}

// ------------------------------------------------------------------ timeouts
// Default timeouts (the first side to DEFAULT_AT in a game to 11 or more, and
// a break between games), one player-called timeout per team per game, and in
// Career one medical timeout per player per match. Lengths are in seconds of
// match time; a person may end a timeout early after MIN_SECS.
export const TIMEOUTS = {
  PER_TEAM_PER_GAME: 1, // player-called timeouts each team may take in a game
  DEFAULT_AT: 6, // a default timeout when the first side reaches this score...
  DEFAULT_MIN_TARGET: 11, // ...in games to at least this many points (none in a game to 5)
  BETWEEN_GAMES: true, // a break after every game of a multi-game match
  MEDICAL_PER_PLAYER: 0, // Career sets 1
  SECS: { player: 60, default: 60, between: 90, medical: 180 }, // how long each kind lasts
  MIN_SECS: 5, // a person may resume after this long
  BOT_RUN: { long: 4, short: 3 }, // a computer team calls its timeout after this many points in a row against it (games to 11+ / shorter)
};

// The timeout settings of a match from the newMatch spec (null = no timeouts at all).
export function timeoutRules(spec, { target = 11 } = {}) {
  if (spec === null) return null;
  const s = spec || {};
  const secs = { ...TIMEOUTS.SECS, ...(s.secs || {}) };
  const defaultAt = s.defaultAt === null ? null : Number.isInteger(s.defaultAt) ? s.defaultAt : TIMEOUTS.DEFAULT_AT;
  return {
    perTeamPerGame: Number.isInteger(s.perTeamPerGame) ? Math.max(0, s.perTeamPerGame) : TIMEOUTS.PER_TEAM_PER_GAME,
    defaultAt: target >= TIMEOUTS.DEFAULT_MIN_TARGET ? defaultAt : null,
    betweenGames: s.betweenGames === undefined ? TIMEOUTS.BETWEEN_GAMES : !!s.betweenGames,
    medicalPerPlayer: Number.isInteger(s.medicalPerPlayer) ? Math.max(0, s.medicalPerPlayer) : TIMEOUTS.MEDICAL_PER_PLAYER,
    secs,
    minSecs: Number.isFinite(s.minSecs) ? Math.max(0, s.minSecs) : TIMEOUTS.MIN_SECS,
    botRun: target >= TIMEOUTS.DEFAULT_MIN_TARGET ? TIMEOUTS.BOT_RUN.long : TIMEOUTS.BOT_RUN.short,
  };
}
