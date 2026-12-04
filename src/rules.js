import { COURT, isInCourt, otherSide, sideOfZ, sideSign } from './constants.js';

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
