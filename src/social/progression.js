// Bridge from Crews and Friends to the Progression API (src/meta/, see the
// Phase 1 architecture, section 4). Crew code never imports src/meta itself:
// the Integrator passes the real functions to createProgression(), e.g.
//
//   createProgression({ levelOf, rankOf, applyMatch, dropChest, ensureChests, buyCrewSlot })
//
// Anything not passed falls back to the stand-ins below, which never write
// another owner's slice (no Level or chest is changed by a stand-in; coins,
// which live in the base save document, are the one exception).
import { clamp, round2, LEVEL_MIN, LEVEL_MAX } from './util.js';

export const FALLBACK = {
  START_LEVEL: 2.5, // Level shown before the ladder module reports one
  // rank bands (architecture section 3); the real table is src/meta/rating.js RANKS
  RANKS: [
    { id: 'beginner', name: 'Beginner', min: 2.0 },
    { id: 'amateur', name: 'Amateur', min: 3.0 },
    { id: 'intermediate', name: 'Intermediate', min: 3.75 },
    { id: 'advanced', name: 'Advanced', min: 4.5 },
    { id: 'pro', name: 'Pro', min: 5.5 },
    { id: 'epic', name: 'Epic', min: 6.25 },
    { id: 'legend', name: 'Legend', min: 6.75 },
    { id: 'grandmaster', name: 'Grandmaster', min: 7.15 },
  ],
  // expected share of points per Level of gap (logistic slope); 0.960 was
  // measured with test/meta-calibrate.mjs --n=16 (engine bots, games to 11)
  SHARE_SLOPE: 0.96,
  LEVEL_STEP: 0.3, // Level moved per unit of (actual - expected) share at full weight
  // stand-in Coins per crew match, by mode and outcome
  COINS: {
    'crew-battle': { win: 20, loss: 8 },
    'crew-practice': { win: 6, loss: 4 },
    quick: { win: 6, loss: 3 },
  },
  TRAINING_WEEK_COINS: 1.5, // practice Coins multiplier while a crew training week runs
};

export function fallbackRank(level) {
  const lv = Number(level) || FALLBACK.START_LEVEL;
  let out = FALLBACK.RANKS[0];
  for (const r of FALLBACK.RANKS) if (lv >= r.min) out = r;
  return out;
}

export const fallbackExpectedShare = (a, b) => 1 / (1 + Math.exp(-FALLBACK.SHARE_SLOPE * ((Number(a) || 0) - (Number(b) || 0))));

// The same inputs as src/meta/rating.js updateLevel; returns the step it would take.
export function fallbackLevelStep(level, { oppLevel, pointsFor, pointsAgainst, weight = 1 }) {
  const total = pointsFor + pointsAgainst;
  if (!(total > 0)) return { delta: 0, after: level };
  const delta = FALLBACK.LEVEL_STEP * weight * (pointsFor / total - fallbackExpectedShare(level, oppLevel));
  return { delta: round2(delta * 100) / 100, after: round2(clamp(level + delta, LEVEL_MIN, LEVEL_MAX)) };
}

// Points for and against from a game.result() (or a plain { games }) for one side.
export function pointsOf(result, side = 'near') {
  const other = side === 'near' ? 'far' : 'near';
  let pf = 0, pa = 0;
  for (const g of result?.games || []) { pf += Number(g[side]) || 0; pa += Number(g[other]) || 0; }
  return { pointsFor: pf, pointsAgainst: pa };
}

function fallbackApplyMatch(api, p, ctx, result) {
  const side = ctx.humanSide || 'near';
  const won = result?.winner === side;
  const { pointsFor, pointsAgainst } = pointsOf(result, side);
  const table = FALLBACK.COINS[ctx.mode] || FALLBACK.COINS.quick;
  let coins = won ? table.win : table.loss;
  if (ctx.mode === 'crew-practice' && ctx.perks?.trainingWeek) coins = Math.round(coins * FALLBACK.TRAINING_WEEK_COINS);
  api.grantCoins(p, coins, ctx.mode);
  const before = api.levelOf(p, ctx.ladder || 'singles');
  const preview = ctx.mode === 'crew-battle' && !ctx.friendly
    ? { ladder: ctx.ladder, before, weight: ctx.weight ?? 1, ...fallbackLevelStep(before, { oppLevel: ctx.oppLevel ?? before, pointsFor, pointsAgainst, weight: ctx.weight ?? 1 }) }
    : null;
  return { ok: true, mode: ctx.mode, won, coins, level: null, levelPreview: preview, chest: null, notes: [], standIn: true };
}

// api: any of { levelOf, rankOf, expectedShare, applyMatch, dropChest, ensureChests,
// chestCount, buyCrewSlot, grantCoins }. Returns the same names, always callable.
export function createProgression(api = {}) {
  const has = (k) => typeof api[k] === 'function';
  const out = {
    real: Object.fromEntries(['levelOf', 'rankOf', 'applyMatch', 'dropChest', 'chestCount', 'buyCrewSlot', 'grantCoins'].map((k) => [k, has(k)])),
    levelOf(p, ladder) {
      if (has('levelOf')) { const v = Number(api.levelOf(p, ladder)); if (Number.isFinite(v)) return round2(clamp(v, LEVEL_MIN, LEVEL_MAX)); }
      return FALLBACK.START_LEVEL;
    },
    rankName(level) {
      if (has('rankOf')) { const r = api.rankOf(level); if (typeof r === 'string') return r; if (r && (r.name || r.title)) return r.name || r.title; }
      return fallbackRank(level).name;
    },
    expectedShare(a, b) { return has('expectedShare') ? api.expectedShare(a, b) : fallbackExpectedShare(a, b); },
    grantCoins(p, n, source) {
      if (!(n > 0)) return;
      if (has('grantCoins')) api.grantCoins(p, n, source);
      else p.coins = Math.max(0, (Number(p.coins) || 0) + Math.floor(n));
    },
    applyMatch(p, ctx, result, now, rng) {
      if (has('applyMatch')) return api.applyMatch(p, ctx, result, now, rng) || { ok: true };
      return fallbackApplyMatch(out, p, ctx, result);
    },
    dropChest(p, ctx, rng, now) {
      if (!has('dropChest')) return { ok: false, reason: 'unavailable' };
      const r = api.dropChest(p, ctx, rng, now);
      return r && typeof r === 'object' ? { ok: r.ok !== false, ...r } : { ok: !!r, chest: r || null };
    },
    chestCount(p) {
      if (has('chestCount')) return Math.max(0, Math.floor(Number(api.chestCount(p)) || 0));
      if (has('ensureChests')) { const s = api.ensureChests(p); const slots = Array.isArray(s?.slots) ? s.slots : []; return slots.filter(Boolean).length; }
      return 0;
    },
    // Pays for one extra crew slot from the player's own Coins (src/meta/store.js).
    buyCrewSlot(p, offer, now) {
      if (has('buyCrewSlot')) { const r = api.buyCrewSlot(p, offer, now); return r && typeof r === 'object' ? r : { ok: !!r, price: offer.price }; }
      if ((Number(p.coins) || 0) < offer.price) return { ok: false, reason: 'coins', message: `An extra slot costs ${offer.price} Coins.` };
      p.coins -= offer.price;
      return { ok: true, price: offer.price };
    },
  };
  return out;
}

// Best-effort one-line summary of any reward report, for a toast.
export function rewardSummary(report) {
  if (!report || typeof report !== 'object') return '';
  const parts = [];
  const lvl = report.level && typeof report.level === 'object' ? report.level.delta : typeof report.levelDelta === 'number' ? report.levelDelta : null;
  if (typeof lvl === 'number' && lvl !== 0) parts.push(`Level ${lvl > 0 ? '+' : '−'}${Math.abs(lvl).toFixed(2)}`);
  if (report.coins > 0) parts.push(`+${report.coins} Coins`);
  if (report.chest) parts.push('a chest');
  return parts.join(' · ');
}
