// Level: the skill rating of Quick Play, Online and Crew, from 2.00 to 8.00.
// After a match it moves by the gap between the share of points a player was
// expected to win and the share they actually won, so a close loss to a
// stronger player can raise it. A reliability value (0..1) grows with
// matches played and fades with time away, so new and returning players
// move faster. Pure functions on plain entries; no clock, no randomness.
//
// Entry (saved): { lv, rel, n, best, at }
//   lv   current Level          rel  reliability 0..1      n  matches counted
//   best highest Level held once RATING.bestFrom matches are counted   at last counted match (ms)

export const LEVEL_MIN = 2.0;
export const LEVEL_MAX = 8.0;
export const START_LEVEL = 2.5; // every ladder starts here, provisional

export const RATING = {
  // Logistic slope of the expected points share per Level of gap. Measured
  // 2026-12-09 with test/meta-calibrate.mjs --n=24: 96 engine games to 11,
  // bots at Levels 2.0/3.5/5.0/6.5 against a Level 5.0 bot, fit 0.920
  // (points shares 0.043 / 0.227 / 0.506 / 0.805).
  shareSlope: 0.92,
  kNew: 1.0, // Level moved per unit of (actual - expected) share for a brand-new player
  kSettled: 0.12, // the same for a fully reliable player
  relGain: 0.1, // each fully counted match closes this share of the gap between rel and 1
  relGraceDays: 14, // days away before reliability starts to fade
  relHalfLifeDays: 45, // after the grace period, reliability halves every this many days away
  maxStep: 0.5, // the most a single match can move a Level
  provisional: 5, // placement: counted matches before a Level is shown without "provisional"
  placementSmooth: 0.25, // points added to each side of a placement match, so a 5-0 still gives a finite Level
  placementAbove: 1.0, // † placement never rates you more than this above the strongest side you played (a 5-0 in one short game was a jump from 2.50 to 6.01)
  bestFrom: 10, // counted matches before a Level can set the best Level (which opens arenas for good)
};

export const RANKS = [
  { id: 'beginner', name: 'Beginner', min: 2.0, max: 2.99 },
  { id: 'amateur', name: 'Amateur', min: 3.0, max: 3.74 },
  { id: 'intermediate', name: 'Intermediate', min: 3.75, max: 4.49 },
  { id: 'advanced', name: 'Advanced', min: 4.5, max: 5.49 },
  { id: 'pro', name: 'Pro', min: 5.5, max: 6.24 },
  { id: 'epic', name: 'Epic', min: 6.25, max: 6.74 },
  { id: 'legend', name: 'Legend', min: 6.75, max: 7.14 },
  { id: 'grandmaster', name: 'Grandmaster', min: 7.15, max: 8.0 },
];

const DAY_MS = 86_400_000;
const round4 = (x) => Math.round(x * 10000) / 10000;
export const clampLevel = (l) => Math.max(LEVEL_MIN, Math.min(LEVEL_MAX, Number(l) || START_LEVEL));
// Levels are shown with two decimals; ranks follow the shown value.
export const roundLevel = (l) => Math.round(clampLevel(l) * 100) / 100;
export const formatLevel = (l) => roundLevel(l).toFixed(2);

export function rankIndex(level) {
  const l = roundLevel(level);
  let i = 0;
  while (i + 1 < RANKS.length && l >= RANKS[i + 1].min) i++;
  return i;
}
export const rankOf = (level) => ({ ...RANKS[rankIndex(level)], index: rankIndex(level) });

// Expected share of the points for a player (or team) at Level a against b.
export const expectedShare = (a, b) => 1 / (1 + Math.exp(-RATING.shareSlope * (a - b)));
// A doubles team's Level for expectations: the partners' average.
export const teamLevel = (levels) => levels.reduce((s, l) => s + clampLevel(l), 0) / Math.max(1, levels.length);

export const freshEntry = () => ({ lv: START_LEVEL, rel: 0, n: 0, best: START_LEVEL, at: 0 });
export const isProvisional = (entry) => (entry?.n || 0) < RATING.provisional;

// Reliability now, after any time away.
export function reliability(entry, now = null) {
  const rel = Math.max(0, Math.min(1, entry?.rel || 0));
  if (now === null || !entry?.at) return rel;
  const away = (Number(now) - entry.at) / DAY_MS - RATING.relGraceDays;
  return away > 0 ? rel * Math.pow(0.5, away / RATING.relHalfLifeDays) : rel;
}

// How far a full-weight match can move a player with this reliability.
export const stepSize = (rel) => RATING.kSettled + (RATING.kNew - RATING.kSettled) * (1 - Math.max(0, Math.min(1, rel)));

const pct = (x) => `${Math.round(x * 100)}%`;

// The entry after a match that moved the Level to `lv` with match weight `w`.
function advance(e, lv, w, now, rel) {
  const n = e.n + 1;
  const l = round4(clampLevel(lv));
  return {
    lv: l,
    rel: round4(Math.min(1, rel + (1 - rel) * RATING.relGain * Math.min(1, w))),
    n,
    best: n >= RATING.bestFrom ? Math.max(e.best, l) : e.best,
    at: now ?? e.at,
  };
}
// The same entry with its Level moved to `lv` (after a cap); keeps n, rel and at.
export function withLevel(entry, lv) {
  const l = round4(clampLevel(lv));
  return { ...entry, lv: l, best: entry.n >= RATING.bestFrom ? Math.max(entry.best, l) : entry.best };
}

// Placement: the Level at which the expected share of points over all the
// placement matches equals the share actually won (pooled, weighted by
// points). Each record: { opp, partner (null in singles), pf, pa, w }.
// Doubles records count the team as the average of this player and the partner.
export function placementLevel(records) {
  const d = RATING.placementSmooth;
  const rows = records.filter((r) => r.pf + r.pa > 0 && r.w > 0);
  if (!rows.length) return null;
  const f = (L) => rows.reduce((s, r) => {
    const own = r.partner == null ? L : (L + r.partner) / 2;
    return s + r.w * (r.pf + r.pa) * ((r.pf + d) / (r.pf + r.pa + 2 * d) - expectedShare(own, r.opp));
  }, 0);
  // no higher than RATING.placementAbove over the strongest side played (doubles: the team's average)
  const cap = Math.min(LEVEL_MAX, Math.max(...rows.map((r) => (r.partner == null ? r.opp + RATING.placementAbove : 2 * (r.opp + RATING.placementAbove) - r.partner))));
  let lo = LEVEL_MIN, hi = Math.max(LEVEL_MIN, cap);
  if (f(lo) <= 0) return lo;
  if (f(hi) >= 0) return hi;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (f(mid) > 0) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

// A placement match: the Level becomes placementLevel(records) (records
// include this match). opts as updateLevel, plus `records`.
export function placeLevel(entry, opts = {}) {
  const e = { ...freshEntry(), ...entry };
  const pf = Math.max(0, Number(opts.pointsFor) || 0), pa = Math.max(0, Number(opts.pointsAgainst) || 0);
  const w = Math.max(0, Number(opts.weight ?? 1)) * Math.max(0, Number(opts.repeat ?? 1));
  const target = placementLevel(opts.records || []);
  if (target === null || pf + pa === 0 || w === 0) return updateLevel(entry, opts);
  let lv = target;
  if (opts.floor !== null && opts.floor !== undefined) lv = Math.max(e.lv + opts.floor, lv);
  const out = advance(e, lv, w, opts.now ?? null, reliability(e, opts.now ?? null));
  const delta = round4(out.lv - e.lv);
  const all = (opts.records || []).reduce((s, r) => ({ f: s.f + r.pf, t: s.t + r.pf + r.pa }), { f: 0, t: 0 });
  const left = Math.max(0, RATING.provisional - out.n);
  const reason = `Placement: you have won ${all.f} of ${all.t} points (${pct(all.f / Math.max(1, all.t))}) in your placement matches, which fits a Level of ${formatLevel(out.lv)}. ${left ? `${left} placement ${left === 1 ? 'match' : 'matches'} to go.` : 'Placement complete.'}`;
  return { entry: out, delta, reason, expected: expectedShare(opts.teamLevel ?? e.lv, clampLevel(opts.oppLevel)), actual: pf / (pf + pa), step: null };
}

// One player's Level after a match.
// opts: { oppLevel, pointsFor, pointsAgainst, weight = 1, repeat = 1,
//         teamLevel = null (doubles: the partners' average), now = null,
//         floor = null (e.g. 0 so a win by forfeit can never lower a Level) }
// Returns { entry, delta, reason, expected, actual, step } and never changes the input entry.
export function updateLevel(entry, opts = {}) {
  const e = { ...freshEntry(), ...entry };
  const pf = Math.max(0, Number(opts.pointsFor) || 0), pa = Math.max(0, Number(opts.pointsAgainst) || 0);
  const w = Math.max(0, Number(opts.weight ?? 1)) * Math.max(0, Number(opts.repeat ?? 1));
  if (pf + pa === 0 || w === 0) {
    return { entry: e, delta: 0, reason: pf + pa === 0 ? 'No points were played, so your Level does not change.' : 'This match does not count toward your Level.', expected: null, actual: null, step: 0 };
  }
  const own = opts.teamLevel ?? e.lv;
  const opp = clampLevel(opts.oppLevel);
  const expected = expectedShare(clampLevel(own), opp);
  const actual = pf / (pf + pa);
  const rel = reliability(e, opts.now ?? null);
  const step = stepSize(rel) * w;
  let delta = Math.max(-RATING.maxStep, Math.min(RATING.maxStep, step * (actual - expected)));
  if (opts.floor !== null && opts.floor !== undefined) delta = Math.max(opts.floor, delta);
  const out = advance(e, e.lv + delta, w, opts.now ?? null, rel);
  delta = round4(out.lv - e.lv);
  const against = opts.teamLevel != null ? `a team averaging Level ${formatLevel(opp)}` : `a Level ${formatLevel(opp)}`;
  const move = delta > 0 ? 'so your Level goes up' : delta < 0 ? 'so your Level goes down' : 'so your Level holds';
  const reason = `You won ${pf} of ${pf + pa} points (${pct(actual)}). Against ${against} you were expected to win ${pct(expected)}, ${move}.`;
  return { entry: out, delta, reason, expected, actual, step };
}

// Doubles: both partners share one expectation (the team average) and move
// the same way, each by their own reliability. entries: [entryA, entryB].
export function updateTeam(entries, opts = {}) {
  const tl = teamLevel(entries.map((x) => x.lv));
  return entries.map((x) => updateLevel(x, { ...opts, teamLevel: tl }));
}
