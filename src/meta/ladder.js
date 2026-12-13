// The ladder slice of the profile: one Level per format (singles, doubles,
// mixed), the arena, repeat-opponent tracking and match records. Only Online
// ranked matches and Crew battles move Level; Quick Play against bots and
// friendlies never do. Arenas open by the best Level ever reached and never
// lock again. Pure: takes `now`, never reads the clock.
//
// Placement: during the first RATING.provisional counted matches of a ladder
// the Level is the one that fits all of them together (rating.js
// placementLevel), and these matches may be played against labelled bots,
// which count: a bot's Level is exact (src/ai.js botProfileForLevel plays at
// it), so placement ties every new Level to the bots' scale. Without that
// anchor a ladder of people who all start at 2.50 measures only who is better
// than whom, never how good, and sits far too low (measured in
// test/economy-sim.mjs, see docs/economy.md). After placement, bots never
// move Level. Computer-run players standing in for people in the demo
// (Crew opponents, `standIn: true`) are rated like people.
//
// profile.ladder = {
//   v, level: { singles, doubles, mixed },   rating entries (src/meta/rating.js)
//   arenaBest,                                best Level ever held after placement (any ladder)
//   arena,                                    id of the arena that Level opens (src/meta/arenas.js)
//   opponents: { [id]: { d, nd, w, nw, net, t } },  matches against each opponent today (nd) and this week (nw);
//                                             net Level change from them (fading), as of time t
//   stats: { singles, doubles, mixed },       counted (ranked) matches: played, won, lost, left, pf, pa, streak, bestStreak
//   hist: { singles, doubles, mixed },        recent Levels, newest last
//   peak: { singles, doubles, mixed },        highest rank index celebrated (-1 = not placed yet)
//   placed: { singles, doubles, mixed },      placement matches so far: [{ opp, partner, pf, pa, w }] (emptied once placed)
//   today: { day, practiceCoins, practiceSeason, rankedCoins, rankedSeason },  daily reward caps (src/meta/rewards.js)
//   totals: { [mode]: { played, won } },      every match by mode
// }
import { freshEntry, updateLevel, placeLevel, withLevel, rankOf, rankIndex, roundLevel, formatLevel, isProvisional, RATING, RANKS, START_LEVEL, teamLevel } from './rating.js';
import { arenaForLevel, arenasBetween, arenaById, nextArena } from './arenas.js';
import { dayKey, weekKey, DAY_MS } from './rng.js';
import { START, RANKED_MODES } from './economy.js';
import { grantItem, equip, BY_ID } from '../gear.js';

export const LADDERS = ['singles', 'doubles', 'mixed'];
export const LADDER_NAMES = { singles: 'Singles', doubles: 'Doubles', mixed: 'Mixed doubles' };

export const LADDER = {
  v: 1,
  repeatDay: 0.5, // each earlier match against the same opponent today halves what the next one counts for
  repeatWeek: 0.85, // each earlier match against them earlier this week counts 15% less again
  allCrew: 0.5, // a doubles four made only of players from one crew counts half
  forfeitMinPoints: 3, // a win by forfeit moves Level only if at least this many points were played
  opponentNetCap: 0.15, // no single opponent can move a Level by more than this, net (a partner who throws matches gains you little)
  opponentNetHalfLifeDays: 120, // that net memory halves every this many days (slowly, so the cap cannot be refilled by waiting)
  opponentsKept: 300, // most opponents remembered (this week's, plus older ones whose net still counts)
  historyKept: 30, // recent Levels kept per ladder
  placementVsBots: true, // placement matches against labelled bots count toward Level (see the header)
};

const freshStats = () => ({ played: 0, won: 0, lost: 0, left: 0, pf: 0, pa: 0, streak: 0, bestStreak: 0 });
const perLadder = (fn) => Object.fromEntries(LADDERS.map((l) => [l, fn()]));

export function freshLadder() {
  return {
    v: LADDER.v,
    level: perLadder(freshEntry),
    arenaBest: START_LEVEL,
    arena: arenaForLevel(START_LEVEL).id,
    opponents: {},
    stats: perLadder(freshStats),
    hist: perLadder(() => []),
    peak: perLadder(() => -1),
    placed: perLadder(() => []),
    pruned: '', // the week the opponent memory was last tidied
    today: { day: '', practiceCoins: 0, practiceSeason: 0, rankedCoins: 0, rankedSeason: 0 },
    totals: {},
  };
}

// Creates the slice on first use. That first time is also the new profile's
// start grant: START.coins and the starter Locker (worn from the first match).
// An existing slice is never replaced; missing parts are filled in.
const LADDER_KEYS = Object.keys(freshLadder());
const PER_LADDER_KEYS = ['level', 'stats', 'hist', 'peak', 'placed'];
const whole = (L) => LADDER_KEYS.every((k) => L[k] != null) && PER_LADDER_KEYS.every((k) => LADDERS.every((l) => L[k][l] != null));
export function ensureLadder(p, now = 0) {
  const L = p.ladder;
  if (L && typeof L === 'object') {
    if (!whole(L)) {
      const fresh = freshLadder();
      for (const k of LADDER_KEYS) if (L[k] == null) L[k] = fresh[k];
      for (const k of PER_LADDER_KEYS) for (const l of LADDERS) if (L[k][l] == null) L[k][l] = fresh[k][l];
    }
    return L;
  }
  p.ladder = freshLadder();
  p.coins = Math.max(0, Number(p.coins) || 0) + START.coins;
  for (const id of START.items) if (BY_ID[id]) grantItem(p, id, now);
  for (const id of START.equip) if (BY_ID[id]) equip(p, id, now);
  return p.ladder;
}

const entryOf = (p, ladder) => ensureLadder(p).level[LADDERS.includes(ladder) ? ladder : 'singles'];
export const levelOf = (p, ladder = 'singles') => roundLevel(entryOf(p, ladder).lv);
export const bestLevel = (p) => ensureLadder(p).arenaBest;
export const arenaOf = (p) => arenaById(ensureLadder(p).arena);
// Placement: true while this ladder still has provisional matches to play.
// The UI then offers a labelled placement bot at placementBotLevel.
export const needsPlacement = (p, ladder = 'singles') => isProvisional(entryOf(p, ladder));
export const placementBotLevel = (p, ladder = 'singles') => roundLevel(entryOf(p, ladder).lv);
// A bot that only fills an empty queue (not a stand-in for a person in the demo).
const isFillBot = (o) => !!o?.isBot && !o.standIn;

// What other players see on a profile card, the VS screen and in Crews.
export function publicLevels(p) {
  const L = ensureLadder(p);
  return {
    levels: Object.fromEntries(LADDERS.map((l) => [l, { level: roundLevel(L.level[l].lv), rank: rankOf(L.level[l].lv).id, provisional: isProvisional(L.level[l]) }])),
    best: roundLevel(L.arenaBest), arena: L.arena,
  };
}

// Everything the hub and the VS screen show about one ladder.
export function ladderCard(p, ladder = 'singles') {
  const e = entryOf(p, ladder);
  const r = rankOf(e.lv);
  const next = RANKS[r.index + 1] || null;
  const span = r.max + 0.01 - r.min;
  return {
    ladder, name: LADDER_NAMES[ladder], level: roundLevel(e.lv), text: formatLevel(e.lv), rank: r,
    provisional: isProvisional(e), placementLeft: Math.max(0, RATING.provisional - e.n), matches: e.n,
    progress: Math.max(0, Math.min(1, (roundLevel(e.lv) - r.min) / span)),
    next: next ? { rank: next, level: next.min } : null,
    stats: { ...ensureLadder(p).stats[ladder] }, hist: [...ensureLadder(p).hist[ladder]],
  };
}

// How much a match against these opponents would count, from the repeat
// tracking (1 = fully; scheduled Crew and tournament matches always count fully).
export function repeatFactor(p, oppIds, now, scheduled = false) {
  if (scheduled) return 1;
  const L = ensureLadder(p), d = dayKey(now), w = weekKey(now);
  let f = 1;
  for (const id of oppIds || []) {
    const o = L.opponents[id];
    if (!o) continue;
    const nd = o.d === d ? o.nd : 0, nw = o.w === w ? o.nw : 0;
    f = Math.min(f, Math.pow(LADDER.repeatDay, nd) * Math.pow(LADDER.repeatWeek, Math.max(0, nw - nd)));
  }
  return f;
}

// The net Level change one opponent has caused, faded to `now`.
const netNow = (o, now) => (o?.net ? o.net * Math.pow(0.5, Math.max(0, now - (o.t || now)) / (LADDER.opponentNetHalfLifeDays * DAY_MS)) : 0);
const r4 = (x) => Math.round(x * 10000) / 10000;

function noteOpponents(L, oppIds, now, delta) {
  const d = dayKey(now), w = weekKey(now);
  // once a week, forget opponents from earlier weeks whose net effect has faded away
  if (L.pruned !== w) {
    for (const [id, o] of Object.entries(L.opponents)) if (o.w !== w && Math.abs(netNow(o, now)) < 0.005) delete L.opponents[id];
    L.pruned = w;
  }
  for (const id of oppIds) {
    const o = L.opponents[id] || { d, nd: 0, w, nw: 0, net: 0, t: now };
    if (o.w !== w) { o.w = w; o.nw = 0; }
    if (o.d !== d) { o.d = d; o.nd = 0; }
    o.nd++; o.nw++;
    o.net = r4(netNow(o, now) + delta);
    o.t = now;
    delete L.opponents[id];
    L.opponents[id] = o; // newest last, so trimming drops the oldest
  }
  const ids = Object.keys(L.opponents);
  for (let i = 0; i < ids.length - LADDER.opponentsKept; i++) delete L.opponents[ids[i]];
}

// Limit a Level change so no opponent's net effect passes the cap.
function capByOpponents(L, oppIds, delta, now) {
  let d = delta;
  for (const id of oppIds) {
    const n = netNow(L.opponents[id], now);
    if (d > 0) d = Math.min(d, Math.max(0, LADDER.opponentNetCap - n));
    else if (d < 0) d = Math.max(d, Math.min(0, -LADDER.opponentNetCap - n));
  }
  return d;
}

// Applies one finished match to the ladder. Called by src/meta/rewards.js.
// res: {
//   mode, ladder, won,
//   opponents: [{ id, level, isBot }],        one in singles, two in doubles
//   partner: { level, isBot } | null,          doubles only
//   pointsFor, pointsAgainst,                  for a leaver: the completed score (src/meta/rewards.js)
//   playedPoints,                              points actually played
//   forfeit: null | 'me' | 'opponent',
//   scheduled, allCrew,
//   weight,                                    optional 0..1 from the caller (the Crew service's match weight);
//                                              an all-crew four never counts more than LADDER.allCrew
// }
// Returns { counted, reason, message, ladder, placement, vsBot, before, after, delta, exact, why,
//           repeat, provisional, placementLeft, rank: { before, after }, arena: { before, after, opened, next }, moments }
export function applyLadderResult(p, res, now) {
  const L = ensureLadder(p, now);
  const ladder = LADDERS.includes(res.ladder) ? res.ladder : 'singles';
  const e = L.level[ladder];
  const base = { counted: false, ladder, before: roundLevel(e.lv), after: roundLevel(e.lv), delta: 0, why: '', repeat: 1, moments: [] };
  const opps = (res.opponents || []).filter(Boolean);
  if (!RANKED_MODES.includes(res.mode)) {
    return { ...base, reason: 'mode', message: 'Only Online ranked matches and Crew battles change your Level.' };
  }
  if (!opps.length) return { ...base, reason: 'no-opponent', message: 'No opponent was recorded, so your Level does not change.' };
  const given = res.weight == null ? 1 : Math.max(0, Math.min(1, Number(res.weight) || 0));
  const weight = Math.min(given, res.allCrew ? LADDER.allCrew : 1);
  if (weight <= 0) return { ...base, reason: 'weight', message: 'This match does not count toward your Level.' };
  const placing = isProvisional(e);
  const vsBot = opps.some(isFillBot);
  if (vsBot && !(LADDER.placementVsBots && placing && opps.every(isFillBot))) {
    return { ...base, reason: 'bot', message: 'Matches against bots never change your Level (except placement matches).' };
  }
  const ids = vsBot ? [] : opps.map((o) => String(o.id || '')).filter(Boolean);
  const repeat = vsBot ? 1 : repeatFactor(p, ids, now, !!res.scheduled);

  const stayer = res.forfeit === 'opponent';
  if (stayer && (Number(res.playedPoints) || 0) < LADDER.forfeitMinPoints) {
    return { ...base, repeat, reason: 'forfeit-short', message: 'Your opponent left before enough points were played, so your Level does not change.' };
  }
  const doubles = ladder !== 'singles';
  let tl = null, partner = null;
  if (doubles) {
    // A bot partner can never pull the team's expectation down, so a weak bot
    // partner cannot be used to farm Level.
    partner = res.partner ? (res.partner.isBot ? Math.max(res.partner.level, e.lv) : res.partner.level) : e.lv;
    tl = teamLevel([e.lv, partner]);
  }
  const oppLevel = teamLevel(opps.map((o) => o.level));
  const opts = {
    oppLevel, teamLevel: tl, pointsFor: res.pointsFor, pointsAgainst: res.pointsAgainst,
    weight, repeat, now, floor: stayer ? 0 : null,
  };
  let u, capped = false;
  if (placing) {
    L.placed[ladder].push({ opp: oppLevel, partner, pf: Number(res.pointsFor) || 0, pa: Number(res.pointsAgainst) || 0, w: weight * repeat });
    u = placeLevel(e, { ...opts, records: L.placed[ladder] });
    if (!isProvisional(u.entry)) L.placed[ladder] = [];
  } else {
    u = updateLevel(e, opts);
    const d = capByOpponents(L, ids, u.delta, now);
    if (d !== u.delta) {
      capped = true;
      const entry = withLevel({ ...u.entry, best: e.best }, e.lv + d);
      u = { ...u, entry, delta: r4(entry.lv - e.lv) };
    }
  }
  if (ids.length) noteOpponents(L, ids, now, u.delta);
  const rankBefore = rankOf(e.lv), arenaBefore = arenaById(L.arena);
  L.level[ladder] = u.entry;
  const after = u.entry;

  // records
  const st = L.stats[ladder];
  st.played++;
  st.pf += Number(res.pointsFor) || 0; st.pa += Number(res.pointsAgainst) || 0;
  if (res.won) { st.won++; st.streak++; st.bestStreak = Math.max(st.bestStreak, st.streak); } else { st.lost++; st.streak = 0; }
  if (res.forfeit === 'me') st.left++;
  L.hist[ladder].push(after.lv);
  if (L.hist[ladder].length > LADDER.historyKept) L.hist[ladder].splice(0, L.hist[ladder].length - LADDER.historyKept);

  // full-screen moments: placement, a rank reached for the first time, new arenas
  const moments = [];
  if (!isProvisional(after)) {
    const ri = rankIndex(after.lv);
    if (L.peak[ladder] < 0) { L.peak[ladder] = ri; moments.push({ kind: 'placed', ladder, rank: rankOf(after.lv) }); }
    else if (ri > L.peak[ladder]) { L.peak[ladder] = ri; moments.push({ kind: 'rank-up', ladder, rank: rankOf(after.lv) }); }
  }
  L.arenaBest = Math.max(L.arenaBest, ...LADDERS.map((l) => L.level[l].best));
  const arenaAfter = arenaForLevel(L.arenaBest);
  const opened = arenaAfter.order > arenaBefore.order ? arenasBetween(arenaBefore, arenaAfter) : [];
  if (opened.length) {
    L.arena = arenaAfter.id;
    moments.push({ kind: 'arena-up', arena: arenaAfter, opened });
  }

  const notes = [];
  if (vsBot) notes.push('This placement match was against a bot: it counts while you are being placed.');
  if (repeat < 1) notes.push(`You have played this opponent recently, so this match counted ${Math.round(repeat * 100)}%.`);
  if (capped) notes.push(`One opponent can move your Level by at most ${LADDER.opponentNetCap.toFixed(2)} over a few weeks, so this change was limited.`);
  if (weight < 1) notes.push(res.allCrew ? `All four players were from one crew, so this match counted ${Math.round(weight * 100)}%.` : `This match counted ${Math.round(weight * 100)}% toward your Level.`);
  if (stayer) notes.push('Your opponent left: only the points played count, and your Level cannot go down.');
  if (res.forfeit === 'me') notes.push('You left the match: it counts as a loss, as if your opponent won every remaining point.');
  return {
    counted: true, reason: placing ? 'placement' : 'counted', message: '', ladder, placement: placing, vsBot, capped,
    before: roundLevel(e.lv), after: roundLevel(after.lv), delta: u.delta, exact: { before: e.lv, after: after.lv },
    why: [u.reason, ...notes].join(' '), repeat, expected: u.expected, actual: u.actual,
    provisional: isProvisional(after), placementLeft: Math.max(0, RATING.provisional - after.n),
    rank: { before: rankBefore, after: rankOf(after.lv) },
    arena: { before: arenaBefore, after: arenaById(L.arena), opened, next: nextArena(arenaById(L.arena)) },
    moments,
  };
}
