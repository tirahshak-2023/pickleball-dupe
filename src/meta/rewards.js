// What a Quick Play, Online or Crew match earns, in one report: Coins, the
// Level change (ladder.js), a chest (chests.js), quest progress (quests.js)
// and season points (season.js), with plain-English notes and the moments the
// UI plays full screen (placement, rank-up, arena-up). Replaces src/progress.js
// for these modes; Career has its own economy and is refused here.
//
// ctx = {
//   mode: 'quick' | 'online' | 'online-friendly' | 'crew-battle' | 'crew-practice',
//   ladder: 'singles' | 'doubles' | 'mixed',
//   side: 'near' | 'far' (default 'near': the side this player was on),
//   opponent: { id, level, isBot, standIn } (or opponents: [{...}, {...}] in doubles; level may be the team average).
//     isBot: a labelled bot filling an empty queue: pays like Quick Play, never drops a chest, and moves
//     Level only as a placement match (ladder.js). standIn: a computer-run player standing in for a
//     person in the demo (Crew), rated and rewarded like a person.
//     The Crew service's shape also works: oppIds + oppLevels (or oppLevel), humanSide.
//   partnerLevel?, partnerIsBot?,        doubles
//   scheduled?, allCrew?,                Crew and tournament matches
//   weight?,                             0..1 Level weight from the Crew service (0 = not ranked)
//   friendly?,                           true: never ranked (Online pays as a friendly, a Crew battle as practice)
//   perks?: { trainingWeek },            Crew practice pays COINS.trainingWeek times more while it runs
//   format?: { target, bestOf, winBy },  else result.record.format, else the mode's usual format
//   summary?,                            this player's own summary (doubles), else result.summary[side]
// }
// result = game.result() (architecture section 3.3): { winner, games: [{ near, far }], forfeit, record, summary }
// When a match ends by forfeit, `games` should include the unfinished game's score.
import { COINS, SEASON_POINTS, CHESTS, RANKED_MODES, MODES } from './economy.js';
import { dayKey } from './rng.js';
import { ensureLadder, applyLadderResult, repeatFactor, needsPlacement, LADDERS } from './ladder.js';
import { ensureChests, dropChest, canReceiveChest } from './chests.js';
import { ensureQuests, questProgress } from './quests.js';
import { ensureSeason, addSeasonPoints, noteSeasonMatch } from './season.js';
import { ensureShop } from './store.js';

// The usual format by mode, when neither the context nor the record gives one.
const USUAL_FORMAT = {
  online: { target: 5, bestOf: 1, winBy: 2 },
  'crew-battle': { target: 5, bestOf: 1, winBy: 2 },
  other: { target: 11, bestOf: 1, winBy: 2 },
};

// Create every progression slice (and the start grant) once at load.
export function ensureMeta(p, now) {
  ensureLadder(p, now);
  ensureChests(p, now);
  ensureQuests(p, now);
  ensureSeason(p, now);
  ensureShop(p, now);
  return p;
}

const other = (side) => (side === 'near' ? 'far' : 'near');
const finished = (g, f) => Math.max(g.near, g.far) >= f.target && Math.abs(g.near - g.far) >= f.winBy;
const sumSide = (games, side) => games.reduce((s, g) => s + (Number(g[side]) || 0), 0);

// The score as if `stayer` won every remaining point: how a leaver is rated.
export function completedScore(games, format, stayer) {
  const leaver = other(stayer);
  const out = (games || []).map((g) => ({ near: Math.max(0, Number(g.near) || 0), far: Math.max(0, Number(g.far) || 0) }));
  const need = Math.floor(format.bestOf / 2) + 1;
  const won = (side) => out.filter((g) => finished(g, format) && g[side] > g[other(side)]).length;
  const last = out[out.length - 1];
  if (last && !finished(last, format)) last[stayer] = Math.max(format.target, last[leaver] + format.winBy);
  while (won(stayer) < need && won(leaver) < need) out.push({ [stayer]: format.target, [leaver]: 0 });
  return out;
}

function today(L, now) {
  const d = dayKey(now);
  if (L.today.day !== d) L.today = { day: d, practiceCoins: 0, practiceSeason: 0, rankedCoins: 0, rankedSeason: 0 };
  return L.today;
}

// Opponents from `opponents` / `opponent`, or from the Crew service's
// `oppIds` + `oppLevels` (or one `oppLevel`): computer-run crew players stand
// in for people, so they are rated like people.
function opponentsOf(ctx) {
  if (Array.isArray(ctx.opponents) && ctx.opponents.length) return ctx.opponents.filter(Boolean);
  if (ctx.opponent) return [ctx.opponent];
  if (!Array.isArray(ctx.oppIds) || !ctx.oppIds.length) return [];
  return ctx.oppIds.map((id, i) => ({ id, level: Number(ctx.oppLevels?.[i] ?? ctx.oppLevel), standIn: true }));
}
const partnerOf = (ctx) => ctx.partner || (ctx.partnerLevel != null ? { level: Number(ctx.partnerLevel), isBot: !!ctx.partnerIsBot } : null);
const isFillBot = (o) => !!o?.isBot && !o.standIn;
// The same match without ranking: what a friendly version of a mode pays.
const UNRANKED = { online: 'online-friendly', 'crew-battle': 'crew-practice' };

// What kind of match this is for rewards: ranked (moves Level, drops chests,
// ranked rates) only in Online ranked and Crew battles, against people, with
// a weight above 0 and not marked friendly. `pay` is the Coins table used.
function kindOf(ctx) {
  const opps = opponentsOf(ctx);
  const fillBot = opps.some(isFillBot);
  const weight = ctx.weight == null ? 1 : Math.max(0, Math.min(1, Number(ctx.weight) || 0));
  const rankedMode = RANKED_MODES.includes(ctx.mode) && ctx.friendly !== true && weight > 0;
  const ranked = rankedMode && !fillBot;
  const pay = ranked ? ctx.mode : fillBot ? 'quick' : UNRANKED[ctx.mode] || ctx.mode; // a bot filling the Online queue pays like Quick Play
  return { opps, fillBot, weight, rankedMode, ranked, pay };
}

// Before the match: what it can earn, for the PLAY sheet and the
// "slots full, play anyway?" prompt.
export function matchPreview(p, ctx = {}, now = 0) {
  ensureMeta(p, now);
  const { opps, fillBot, rankedMode, ranked } = kindOf(ctx);
  const placement = rankedMode && fillBot && opps.every(isFillBot) && needsPlacement(p, ctx.ladder);
  const repeat = ranked ? repeatFactor(p, opps.map((o) => String(o.id || '')).filter(Boolean), now, !!ctx.scheduled) : 1;
  const slotsFree = canReceiveChest(p);
  const notes = [];
  if (placement) notes.push('Placement match against a bot: it counts toward your Level, but drops no chest.');
  else if (!ranked) notes.push(fillBot ? 'Matches against bots never change your Level or drop chests.' : 'This match does not change your Level or drop chests.');
  if (ranked && !slotsFree) notes.push('All four chest slots are full: a win now will not drop a chest. Play anyway, or open a chest first.');
  if (ranked && repeat < 1) notes.push(`You have played this opponent recently: this match counts ${Math.round(repeat * 100)}% for Level, Coins and season points.`);
  if (ranked && repeat < CHESTS.repeatMin) notes.push('A win against this opponent again today will not drop a chest.');
  return { levelMoves: ranked || placement, placement, chestPossible: ranked && slotsFree && repeat >= CHESTS.repeatMin, slotsFull: ranked && !slotsFree, repeat, notes };
}

// The one reward report for a finished match. Mutates the profile.
export function applyMatch(p, ctx = {}, result = {}, now = 0, rng = null) {
  if (ctx.mode === 'career') return { ok: false, reason: 'career', message: 'Career matches are paid by Career, not here.' };
  if (!MODES.includes(ctx.mode)) return { ok: false, reason: 'mode', message: 'Unknown mode.' };
  ensureMeta(p, now);
  const mode = ctx.mode;
  const side = (ctx.side ?? ctx.humanSide) === 'far' ? 'far' : 'near';
  const opp = other(side);
  const ladder = LADDERS.includes(ctx.ladder) ? ctx.ladder : 'singles';
  const forfeit = result.forfeit === side ? 'me' : result.forfeit === opp ? 'opponent' : null;
  const winner = forfeit === 'me' ? opp : forfeit === 'opponent' ? side : result.winner;
  if (winner !== 'near' && winner !== 'far') return { ok: false, reason: 'no-result', message: 'The match has no result, so nothing changes.' };
  const won = winner === side;
  const coinsBefore = Math.max(0, Number(p.coins) || 0);
  p.coins = coinsBefore;

  const games = (Array.isArray(result.games) ? result.games : []).map((g) => ({ near: Number(g.near) || 0, far: Number(g.far) || 0 }));
  const format = { ...USUAL_FORMAT[USUAL_FORMAT[mode] ? mode : 'other'], ...(result.record?.format || {}), ...(ctx.format || {}) };
  const scored = forfeit === 'me' ? completedScore(games, format, opp) : games;
  const pf = sumSide(scored, side), pa = sumSide(scored, opp);
  const played = sumSide(games, side) + sumSide(games, opp);
  const { opps, fillBot, weight, rankedMode, ranked, pay } = kindOf(ctx);
  const practice = !ranked;
  const training = pay === 'crew-practice' && !!ctx.perks?.trainingWeek;
  const counted = ranked ? mode : pay; // the mode this match counts as (quests, totals): a bot match counts as Quick Play
  const L = ensureLadder(p, now);
  const day = today(L, now);
  const ids = opps.map((o) => String(o.id || '')).filter(Boolean);
  const repeat = ranked ? repeatFactor(p, ids, now, !!ctx.scheduled) : 1;
  const notes = [];
  const parts = [];

  // Level (only ranked modes move it, and bots only in placement; ladder.js explains why not otherwise)
  const level = applyLadderResult(p, {
    mode: rankedMode ? mode : 'practice', ladder, won, opponents: opps, partner: partnerOf(ctx),
    pointsFor: pf, pointsAgainst: pa, playedPoints: played, forfeit,
    scheduled: !!ctx.scheduled, allCrew: !!ctx.allCrew, weight,
  }, now);
  if (fillBot && rankedMode && !level.counted) level.message = 'This match was against a bot, so it counted as Quick Play: no Level change and no chest.';
  if (!rankedMode && RANKED_MODES.includes(mode)) level.message = 'This match was not ranked, so your Level does not change and no chest drops.';

  // Coins for the match (capped per day; leaving pays nothing)
  const table = COINS[pay];
  let coins = forfeit === 'me' ? 0 : forfeit === 'opponent' ? table.win * COINS.forfeitStayer : won ? table.win : table.loss;
  coins = Math.round(coins * repeat * (training ? COINS.trainingWeek : 1));
  const capKey = practice ? 'practiceCoins' : 'rankedCoins';
  const cap = practice ? Math.round(COINS.practiceDayCap * (training ? COINS.trainingWeek : 1)) : COINS.rankedDayCap;
  const paid = Math.max(0, Math.min(coins, cap - day[capKey]));
  day[capKey] += paid;
  if (paid > 0) { p.coins += paid; parts.push({ why: 'match', coins: paid }); }
  if (paid < coins) notes.push(practice ? 'You have reached today\u2019s Coins from practice matches. Quests still count.' : 'You have reached today\u2019s Coins from ranked matches. Chests, quests and Level still count.');
  if (forfeit === 'me') notes.push('You left the match, so it counts as a loss and pays nothing.');
  if (forfeit === 'opponent') notes.push('Your opponent left, so you win with reduced rewards.');

  // Chest (a ranked win only)
  let chest = null;
  if (ranked && won) {
    if (repeat < CHESTS.repeatMin) chest = { dropped: false, reason: 'repeat', message: 'No chest: you have played this opponent too often today.' };
    else if (forfeit === 'opponent' && played < CHESTS.forfeitMinPoints) chest = { dropped: false, reason: 'forfeit-short', message: 'No chest: your opponent left before enough points were played.' };
    else {
      const d = dropChest(p, {}, rng, now);
      chest = d.ok ? { dropped: true, slot: d.slot, type: d.chest.type, chest: d.chest } : { dropped: false, reason: d.reason, message: d.message };
    }
  }

  // Quests (every mode; a player who left gets no progress)
  const q = forfeit === 'me' ? { completed: [], progressed: [], rewards: { coins: 0, season: 0 }, bonus: null }
    : questProgress(p, { mode: counted, won, doubles: ladder !== 'singles', summary: ctx.summary ?? result.summary?.[side] ?? null, pointsWon: sumSide(games, side) }, now);
  if (q.rewards.coins) {
    p.coins += q.rewards.coins;
    parts.push({ why: 'quests', coins: q.rewards.coins });
  }

  // Season points (match points capped per day; quest points are not)
  const sp = SEASON_POINTS[pay];
  let pts = forfeit === 'me' ? 0 : forfeit === 'opponent' ? sp.win * SEASON_POINTS.forfeitStayer : won ? sp.win : sp.loss;
  pts = Math.round(pts * repeat);
  const sKey = practice ? 'practiceSeason' : 'rankedSeason';
  const sCap = practice ? SEASON_POINTS.practiceDayCap : SEASON_POINTS.rankedDayCap;
  const sPaid = Math.max(0, Math.min(pts, sCap - day[sKey]));
  day[sKey] += sPaid;
  const coinsBeforeTrack = p.coins;
  const season = addSeasonPoints(p, sPaid + q.rewards.season, now);
  if (p.coins > coinsBeforeTrack) parts.push({ why: 'season track', coins: p.coins - coinsBeforeTrack });
  noteSeasonMatch(p, { won, ranked: level.counted && !level.vsBot, level: level.counted ? level.exact.after : null, quests: q.completed.length }, now);

  // totals by mode
  const t = (L.totals[counted] ||= { played: 0, won: 0 });
  t.played++;
  if (won) t.won++;

  const moments = [...level.moments];
  if (chest?.dropped === false && chest.reason === 'slots-full') notes.push(chest.message);
  return {
    ok: true, mode, countedAs: counted, ladder, side, won, forfeit, ranked,
    score: { for: pf, against: pa, played, games: scored },
    coins: { total: p.coins - coinsBefore, parts },
    level, chest,
    quests: { completed: q.completed, progressed: q.progressed, bonus: q.bonus },
    season: { added: season.added, points: season.points, tierBefore: season.tierBefore, tierAfter: season.tierAfter, rewards: season.rewards },
    moments, rankUp: moments.some((m) => m.kind === 'rank-up'), arenaUp: moments.some((m) => m.kind === 'arena-up'),
    notes: [...(level.counted ? [level.why] : level.message ? [level.message] : []), ...notes],
  };
}
