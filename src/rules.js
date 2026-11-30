import { COURT, isInCourt, otherSide, sideOfZ, sideSign } from './constants.js';

// Traditional side-out scoring for singles: only the server scores.
export class Match {
  constructor({ bestOf = 1, target = 11, winBy = 2, firstServer = 'near' } = {}) {
    this.bestOf = bestOf;
    this.target = target;
    this.winBy = winBy;
    this.games = { near: 0, far: 0 };
    this.score = { near: 0, far: 0 };
    this.server = firstServer;
    this.firstServer = firstServer;
    this.gameNo = 1;
    this.history = [];
    this.winner = null;
  }

  get receiver() { return otherSide(this.server); }

  // Server stands on their right when their score is even.
  serverX() {
    const even = this.score[this.server] % 2 === 0;
    return (even ? 1 : -1) * sideSign(this.server);
  }

  callout() { return `${this.score[this.server]} – ${this.score[this.receiver]}`; }

  rallyWon(winner) {
    const res = { winner, point: false, sideOut: false, gameWon: null, matchWon: null };
    if (winner === this.server) {
      this.score[winner]++;
      res.point = true;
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
      this.server = winner;
      res.sideOut = true;
    }
    return res;
  }

  startNextGame() {
    this.gameNo++;
    this.score = { near: 0, far: 0 };
    this.firstServer = otherSide(this.firstServer);
    this.server = this.firstServer;
  }
}

export class Referee {
  constructor() {
    this.live = false;
    this.hits = 0;
    this.lastHitter = null;
    this.bounces = 0;
  }

  start(server, serverX) {
    this.live = true;
    this.server = server;
    this.hits = 0;
    this.lastHitter = null;
    this.bounces = 0;
    this.lastHitT = 0;
    this.serveBoxX = -serverX; // serve goes cross-court
  }

  // Return of serve and the third shot must be played off the bounce.
  get needBounce() { return this.hits === 1 || this.hits === 2; }

  hitFault(side, volley, depth) {
    if (volley && (this.hits === 1 || this.hits === 2)) return 'TWO-BOUNCE RULE';
    if (volley && depth < COURT.nvz) return 'KITCHEN VOLLEY';
    return null;
  }

  onHit(side, t) {
    this.hits++;
    this.lastHitter = side;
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
        if (inC && depth <= COURT.nvz) return { loser: hitter, reason: 'FAULT — SHORT SERVE', kind: 'fault' };
        if (!inC) return { loser: hitter, reason: 'FAULT — SERVE OUT', kind: 'fault' };
        if (x * this.serveBoxX < -COURT.lineW / 2) return { loser: hitter, reason: 'FAULT — WRONG COURT', kind: 'fault' };
        return null;
      }
      if (!inC) return { loser: hitter, reason: 'OUT', kind: 'error' };
      return null;
    }
    return { loser: side, reason: this.hits === 1 ? 'ACE' : 'WINNER', kind: 'winner' };
  }
}
