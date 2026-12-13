// What the broadcast is told: the game's end of a point (or a break, the match start) as a plain fact the director
// reads. Teams are indexes: 0 near, 1 far. Read-only on the game; nothing here touches play.

// The game's rally-end reasons as rule ids of the pickleball-heroes rules spec (GAME.md section 2), so the umpire
// says the official words. index: which of the rule's lines (null: the director picks).
const RULES = {
  OUT: ['R-FLT-1', null],
  NET: ['R-FLT-2', null],
  'FAULT · SHORT': ['R-CRT-5', null],
  'FAULT · LONG': ['R-FLT-1', 0],
  'FAULT · WRONG SERVICE COURT': ['R-SRV-3', 0],
  'FAULT · WRONG RECEIVER': ['R-SOS-10', 3],
  'FAULT · LATE SERVE': ['R-SRV-8', 0],
  'FAULT · TWO-BOUNCE RULE': ['R-TWB-1', null],
  'BODY SHOT': ['R-FLT-4', null],
  'NVZ FAULT': ['R-KIT-1', null],
  ACE: ['R-FLT-3', null],
  WINNER: ['R-FLT-3', null],
};
// The match record's shot kinds as the commentary's shot words.
const SHOT_WORDS = { drive: 'drive', smash: 'smash', dink: 'dink', drop: 'drop', reset: 'drop', lob: 'lob', block: 'volley', volley: 'volley', return: 'drive' };

const T = (side) => (side === 'near' ? 0 : side === 'far' ? 1 : -1);
const pair = (o) => [o.near, o.far];

// Seconds from the end of a rally to the server being ready, as this game plays it (measured offline: about 7 s;
// a game or match end, a replay or a timeout adds to it, the director only plans inside this).
export const GAP = { POINT: 6.5, ONLINE: 3.2, MATCH_START: 5.5, FINAL: 12 };

// rally: { reason, kind, winner: 'near'|'far', shots, detail, lastShot: {near, far}, special: {near, far} }
export function pointFact(before, match, rally, { online = false } = {}) {
  const [rule, ruleIndex] = RULES[rally.reason] || [null, null];
  const w = T(rally.winner);
  const res = rally.res || {};
  const gamesToWin = Math.floor(match.bestOf / 2) + 1;
  let r = rule;
  if (rally.reason === 'NVZ FAULT' && rally.detail) r = 'R-KIT-2';
  if (rally.reason === 'FAULT · TWO-BOUNCE RULE') r = rally.shots <= 2 ? 'R-TWB-2' : 'R-TWB-1';
  const ended = !!res.gameWon;
  const nextCall = ended ? null : match.doubles
    ? [match.score[match.server], match.score[match.receiver], match.serverNumber]
    : [match.score[match.server], match.score[match.receiver], 0];
  const special = rally.special?.[rally.winner] || null;
  return {
    kind: 'point', winner: w, loser: 1 - w, rule: r, ruleIndex, rallyHits: rally.shots | 0,
    winShot: rally.kind === 'winner' ? (SHOT_WORDS[rally.lastShot?.[rally.winner]] || null) : null,
    before: pair(before.score), after: pair(match.score), games: pair(match.games),
    serverBefore: T(before.server), serverAfter: T(match.server), serverNumber: match.serverNumber,
    doubles: !!match.doubles, target: match.target, gamesToWin, gameNo: before.gameNo,
    decidingGame: before.games.near === gamesToWin - 1 && before.games.far === gamesToWin - 1,
    sideOut: !!res.sideOut, secondServer: !!match.doubles && !res.point && !res.sideOut,
    gameEnded: ended, matchEnded: !!res.matchWon, ace: rally.reason === 'ACE',
    erne: special === 'Erne', atp: special === 'Around the Post',
    nextCall, gap: res.matchWon ? GAP.FINAL : online ? GAP.ONLINE : GAP.POINT,
  };
}

export function startFact(match, { online = false } = {}) {
  return {
    kind: 'start', winner: -1, loser: -1, rule: null, rallyHits: 0, winShot: null,
    before: [0, 0], after: [0, 0], games: [0, 0], serverBefore: T(match.server), serverAfter: T(match.server), serverNumber: match.serverNumber,
    doubles: !!match.doubles, target: match.target, gamesToWin: Math.floor(match.bestOf / 2) + 1, gameNo: 1,
    nextCall: null, gap: online ? GAP.ONLINE : GAP.MATCH_START,
  };
}

// A timeout or the break between games. side: the team that called it (null for a default timeout or a break).
export function breakFact(match, { kind, side = null, seconds = 30 }) {
  return {
    kind: 'break', winner: -1, loser: -1, rule: null, rallyHits: 0, winShot: null,
    before: pair(match.score), after: pair(match.score), games: pair(match.games),
    serverBefore: T(match.server), serverAfter: T(match.server), serverNumber: match.serverNumber,
    doubles: !!match.doubles, target: match.target, gamesToWin: Math.floor(match.bestOf / 2) + 1, gameNo: match.gameNo,
    betweenGames: kind === 'between' || kind === 'change', medical: kind === 'medical', breakTeam: T(side),
    breakSeconds: seconds, nextCall: null, gap: seconds,
  };
}
