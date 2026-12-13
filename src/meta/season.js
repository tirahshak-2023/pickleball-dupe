// The season: a fixed four-week period counted from a fixed first day
// (economy.js SEASON). Season points from matches and quests climb a free
// track whose tier rewards are paid at once. When a season ends, its report
// waits in `pending` for the season-end screen; the reward depends on the
// highest arena reached this season (the arena of the best Level held after
// a ranked match this season, never above the arenas opened). Level itself never resets. A paid pass is a
// later round and does not exist here.
//
// profile.season = {
//   v, id, index,                 'S3', 3
//   points, tier,                 season points and the highest tier reached (its rewards are paid)
//   best, ranked,                 best Level held after a ranked match this season (0 = none), ranked matches
//   matches, wins, quests,        every match this season, wins, quests completed
//   start: { level: { singles, doubles, mixed }, arena },
//   pending: report | null,       last season's report and reward, until claimed
//   history: [{ id, tier, arena, best, coins }],
// }
import { SEASON, SEASON_TRACK, SEASON_END, DUPLICATE_COINS } from './economy.js';
import { seasonIndex, seasonBounds, DAY_MS } from './rng.js';
import { arenaForLevel, arenaById } from './arenas.js';
import { ensureLadder, LADDERS } from './ladder.js';
import { openInstantChest } from './chests.js';
import { grantItem, owns, BY_ID } from '../gear.js';

const HISTORY_KEPT = 12; // past seasons remembered

// The free track: [{ tier, cost, need (cumulative points), reward }].
export const TRACK = (() => {
  let need = 0;
  return SEASON_TRACK.rewards.map((reward, i) => {
    const cost = SEASON_TRACK.firstTier + SEASON_TRACK.step * i;
    need += cost;
    return { tier: i + 1, cost, need, reward };
  });
})();
export const tierFor = (points) => TRACK.filter((t) => points >= t.need).length;
export const seasonItemFor = (index) => SEASON.items[((index - 1) % SEASON.items.length + SEASON.items.length) % SEASON.items.length];

const levelsNow = (L) => Object.fromEntries(LADDERS.map((l) => [l, L.level[l].lv]));

function startSeason(p, index, keep = {}) {
  const L = ensureLadder(p);
  return {
    v: 1, id: `S${index}`, index,
    points: 0, tier: 0, best: 0, ranked: 0, matches: 0, wins: 0, quests: 0,
    start: { level: levelsNow(L), arena: L.arena },
    pending: keep.pending ?? null, history: keep.history ?? [],
  };
}

// The report for a season that is ending (or the current one, for previews).
// The arena a season pays for: the one its best Level opens, but never above
// the arenas actually opened (placement swings do not pay an arena early).
export function seasonArena(p, s = p.season) {
  if (!(s.ranked > 0)) return null;
  const opened = arenaById(ensureLadder(p).arena);
  const held = arenaForLevel(s.best);
  return held.order <= opened.order ? held : opened;
}

export function seasonReport(p, s = p.season) {
  const L = ensureLadder(p);
  const arena = seasonArena(p, s);
  const eligible = !!arena && s.ranked >= SEASON.endMinRanked;
  const reward = eligible ? { ...SEASON_END[arena.order - 1] } : null;
  const message = eligible
    ? `Best Level this season: ${s.best.toFixed(2)}. Your season reward comes from that arena.`
    : `Play at least ${SEASON.endMinRanked} ranked matches in a season to earn a season-end reward.`;
  return {
    id: s.id, index: s.index, points: s.points, tier: s.tier, tiers: TRACK.length,
    matches: s.matches, wins: s.wins, ranked: s.ranked, quests: s.quests,
    best: s.ranked > 0 ? s.best : null, arena: arena ? arena.id : null,
    levels: { start: { ...s.start.level }, end: levelsNow(L) }, arenaStart: s.start.arena, arenaEnd: L.arena,
    reward, message,
  };
}

// Creates the slice, or rolls into a new season: last season's report goes to
// `pending` (an older unclaimed report is paid first). Seasons only move forward.
export function ensureSeason(p, now) {
  const index = seasonIndex(now);
  if (!p.season || typeof p.season !== 'object') { p.season = startSeason(p, index); return p.season; }
  const s = p.season;
  if (index > s.index) {
    if (s.pending) claimSeasonEnd(p, now);
    const report = s.matches > 0 ? seasonReport(p, s) : null;
    const history = s.history || [];
    p.season = startSeason(p, index, { pending: report, history });
  }
  return p.season;
}

// Pay the waiting season-end reward. Returns { ok, report, coins, contents }.
export function claimSeasonEnd(p, now) {
  const s = p.season;
  if (!s?.pending) return { ok: false, reason: 'none', message: 'No season-end reward is waiting.' };
  const r = s.pending;
  s.pending = null;
  let contents = null;
  if (r.reward) {
    p.coins = Math.max(0, Number(p.coins) || 0) + r.reward.coins;
    contents = openInstantChest(p, r.reward.chest, now, `season-end:${r.id}`);
  }
  s.history.push({ id: r.id, tier: r.tier, arena: r.arena, best: r.best, coins: r.reward?.coins || 0 });
  if (s.history.length > HISTORY_KEPT) s.history.splice(0, s.history.length - HISTORY_KEPT);
  return { ok: true, report: r, coins: r.reward?.coins || 0, contents };
}

function payTier(p, s, t, now) {
  const out = { tier: t.tier, coins: 0, contents: null, item: null };
  const r = t.reward;
  if (r.coins) { p.coins = Math.max(0, Number(p.coins) || 0) + r.coins; out.coins += r.coins; }
  if (r.chest) out.contents = openInstantChest(p, r.chest, now, `track:${s.id}:${t.tier}`);
  if (r.item === 'season') {
    const id = seasonItemFor(s.index);
    const g = BY_ID[id];
    if (g && !owns(p, id)) { grantItem(p, id, now); out.item = { id, name: g.name, rarity: g.rarity, dup: false }; }
    else if (g) {
      const dup = DUPLICATE_COINS[g.rarity] || 0;
      p.coins = Math.max(0, Number(p.coins) || 0) + dup;
      out.coins += dup;
      out.item = { id, name: g.name, rarity: g.rarity, dup: true, coins: dup };
    }
  }
  return out;
}

// Add season points; every tier reached pays its reward at once.
// Returns { added, points, tierBefore, tierAfter, rewards: [{ tier, coins, contents, item }] }.
export function addSeasonPoints(p, n, now) {
  const s = ensureSeason(p, now);
  const add = Math.max(0, Math.round(Number(n) || 0));
  const before = s.tier;
  s.points += add;
  const after = tierFor(s.points);
  const rewards = [];
  for (let t = before + 1; t <= after; t++) rewards.push(payTier(p, s, TRACK[t - 1], now));
  s.tier = after;
  return { added: add, points: s.points, tierBefore: before, tierAfter: after, rewards };
}

// Record a match in the season's counters (src/meta/rewards.js).
export function noteSeasonMatch(p, { won = false, ranked = false, level = null, quests = 0 } = {}, now) {
  const s = ensureSeason(p, now);
  s.matches++;
  if (won) s.wins++;
  if (ranked && Number.isFinite(level)) { s.ranked++; s.best = Math.max(s.best, level); }
  s.quests += quests;
  return s;
}

// Everything the season screen shows.
export function seasonView(p, now) {
  const s = ensureSeason(p, now);
  const { end } = seasonBounds(s.index);
  const msLeft = Math.max(0, end - now);
  const next = TRACK[s.tier] || null;
  return {
    id: s.id, index: s.index, msLeft, daysLeft: Math.ceil(msLeft / DAY_MS), points: s.points, tier: s.tier,
    track: TRACK.map((t) => ({ ...t, reached: s.tier >= t.tier })),
    next: next ? { tier: next.tier, need: next.need, toGo: next.need - s.points } : null,
    arena: seasonArena(p, s), ranked: s.ranked, endMinRanked: SEASON.endMinRanked,
    startArena: arenaById(s.start.arena), pending: s.pending,
  };
}
