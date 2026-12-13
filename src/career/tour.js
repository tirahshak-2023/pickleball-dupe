// Career tour: the eight recognised opens and the Tour Finals. Amateur
// divisions (3.0 to 5.0) are entered by Career Level, the Pro division on Tour
// Points. Each open has singles, doubles and mixed draws in every division,
// seeded from the rolling Tour Points ranking (Seed 1 is the top). Rounds are
// best of 3 games to 11, finals best of 5. Tour Points and prize money go by
// the round reached. Computer players enter, pair up, withdraw when hurt and
// play each other through sim.js; the human's matches are played for real.
//
// This module also holds the match machinery the clubs and national teams
// share: turning world players into sim participants, applying a simulated
// result to them (fatigue, injuries, form) and keeping compact references so
// a synthetic match record can be rebuilt for an analyst.
import {
  DIVISIONS, DIVISION_BY_ID, NATIONS, rngFor, clamp, round2, pickWeighted, shuffle, traitsOf, divisionOfLevel,
  hash32, addInjury, isOut, REGIONS, GRADES, TRAIT_KEYS, nameOf, between,
} from './world.js';
import { CALENDAR, openId, finalsId, weekInfo, seasonOf, absWeek } from './calendar.js';
import { simMatch, expectedShare, summaryOf } from './sim.js';

export const TOUR = {
  DRAW_SIZE: { pro: { singles: 32, doubles: 16, mixed: 16 }, amateur: { singles: 16, doubles: 8, mixed: 8 } }, // places in each draw
  SEED_SHARE: 0.25,         // a quarter of each draw is seeded
  POINTS: { W: 1000, F: 600, SF: 360, QF: 180, R16: 90, R32: 45 }, // Tour Points for the round reached (Pro)
  FINALS_POINTS: { W: 1500, F: 900, SF: 500, QF: 250 },          // Tour Finals points (Pro)
  POINTS_MULT: { d30: 0.06, d35: 0.1, d40: 0.16, d45: 0.25, d50: 0.4, pro: 1 }, // points scale by division
  PRIZE: { W: 20000, F: 11000, SF: 6000, QF: 3200, R16: 1700, R32: 900 }, // prize money for the round reached (Pro singles)
  FINALS_PRIZE: { W: 40000, F: 22000, SF: 12000, QF: 6000 },
  PRIZE_MULT: { d30: 0.035, d35: 0.05, d40: 0.08, d45: 0.12, d50: 0.2, pro: 1 }, // prize scale by division
  DISC_PRIZE: { singles: 1, doubles: 0.6, mixed: 0.5 }, // doubles and mixed prizes are per team, split between partners
  ENTRY_FEE: { d30: 40, d35: 50, d40: 70, d45: 90, d50: 130, pro: 300 }, // per discipline entered
  TRAVEL: { home: 80, region: 220, away: 520 },                    // once per open, by distance from home
  ENTER_CHANCE: { singles: 0.82, doubles: 0.72, mixed: 0.6 },      // how often a computer player enters each discipline
  PRO_MIN_LEVEL: 5.0,       // Level from which the Pro division may be entered (on Tour Points)
  PLAY_UP: 1,               // amateur divisions above your own you may enter
  RANK_WINDOW: 36,          // weeks a result's Tour Points count for (one season, rolling)
  WILDCARDS: 2,             // Pro singles places kept for wildcards
  FINALS_SIZE: 8,           // qualifiers per Tour Finals draw
  FORMAT: { target: 11, bestOf: 3, winBy: 2 },       // rounds
  FINAL_FORMAT: { target: 11, bestOf: 5, winBy: 2 }, // finals
  LEVEL_K_MAX: 3.0,         // Career Level step for a provisional player (rises fast at first)
  LEVEL_K_MIN: 0.45,        // Career Level step once established
  REL_STEP: 0.06,           // reliability gained per rated match (provisional below 0.5)
  DOUBLES_WEIGHT: 0.8,      // doubles results move Career Level a little less
  FORFEIT_WEIGHT: 0.5,      // a match retired from counts at half weight
  TEAM_KEEP_GAP: 1.0,       // computer pairs split when their Levels drift this far apart
  REFS_KEEP: 500,           // recent computer matches kept as rebuildable records for analysts
  RECORDS_KEEP: 3,          // the human's own recent match records kept in full
  FORM_WIN: 0.18,           // form gained by a win (form runs -1..1)
  FORM_LOSS: 0.14,          // form lost by a defeat
  MEDIA_TOP_RANK: 30,       // injuries of players ranked this high reach the media
  SHOW_COURT_FROM: 'QF',    // rounds from here are on the show court
  SHOW_COURT_RANK: 8,       // top-ranked players are on the show court from the first round
};

export const CATS = {
  MS: { disc: 'singles', gender: 'm', name: "Men's singles" },
  WS: { disc: 'singles', gender: 'f', name: "Women's singles" },
  MD: { disc: 'doubles', gender: 'm', name: "Men's doubles" },
  WD: { disc: 'doubles', gender: 'f', name: "Women's doubles" },
  XD: { disc: 'mixed', gender: 'x', name: 'Mixed doubles' },
};
export const DISCS = ['singles', 'doubles', 'mixed'];
export const catFor = (disc, gender) => (disc === 'mixed' ? 'XD' : disc === 'doubles' ? (gender === 'f' ? 'WD' : 'MD') : (gender === 'f' ? 'WS' : 'MS'));
const STAGE_NAMES = { W: 'Champion', F: 'Final', SF: 'Semi-final', QF: 'Quarter-final', R16: 'Round of 16', R32: 'Round of 32' };
export const stageName = (s) => STAGE_NAMES[s] || s;
const stageOfRemaining = (n) => (n <= 2 ? 'F' : n <= 4 ? 'SF' : n <= 8 ? 'QF' : n <= 16 ? 'R16' : 'R32');
const STAGE_ORDER = ['R32', 'R16', 'QF', 'SF', 'F', 'W'];
export const stageRank = (s) => STAGE_ORDER.indexOf(s);

// ---------------------------------------------------------------- state
// points: { eventId: { week, season, divs: { divId: { singles: { id: pts }, doubles: { 'id+id': pts }, mixed: {...} } } } }
export function freshTour() {
  return { v: 1, events: {}, entries: {}, draws: {}, points: {}, teams: { doubles: {}, mixed: {} }, results: [], champions: {}, rankVersion: 0 };
}

// Who an id is: a world player or the human ('me').
export function personOf(career, id) {
  if (id === 'me') return career.me;
  return career.world.players[id] || null;
}
export const isHuman = (id) => id === 'me';

// ---------------------------------------------------------------- season events
export function ensureSeasonEvents(career, season) {
  const t = career.tour;
  const have = Object.values(t.events).some((e) => e.season === season);
  if (have) return;
  career.world.opens.forEach((o, i) => {
    const id = openId(season, i);
    t.events[id] = {
      id, key: o.key, kind: 'open', season, index: i, week: absWeek(season, CALENDAR.OPEN_WEEKS[i]),
      name: o.name, nation: o.nation, city: o.city, look: o.look, light: o.light, status: 'upcoming', draws: [],
    };
  });
  const f = career.world.finals;
  const id = finalsId(season);
  t.events[id] = {
    id, key: f.key, kind: 'finals', season, index: 8, week: absWeek(season, CALENDAR.FINALS_WEEK),
    name: f.name, nation: f.nation, city: f.city, look: f.look, light: f.light, status: 'upcoming', draws: [],
  };
  // forget events of seasons long gone
  for (const [eid, e] of Object.entries(t.events)) if (e.season < season - 1) delete t.events[eid];
}

export const eventsOfWeek = (career, week) => Object.values(career.tour.events).filter((e) => e.week === week);

// ---------------------------------------------------------------- rankings
const rankCache = new WeakMap();
export function bumpRanking(career) { career.tour.rankVersion++; }

// Rolling Tour Points per discipline: { id: pts } for results in the window.
export function pointsTable(career, disc) {
  const key = `${disc}:${career.tour.rankVersion}:${career.week}`;
  let cache = rankCache.get(career);
  if (!cache) { cache = {}; rankCache.set(career, cache); }
  if (cache[key]) return cache[key];
  const out = {};
  for (const ev of Object.values(career.tour.points)) {
    if (career.week - ev.week >= TOUR.RANK_WINDOW) continue;
    for (const dl of Object.values(ev.divs)) {
      for (const [k, pts] of Object.entries(dl[disc] || {})) for (const id of k.split('+')) out[id] = (out[id] || 0) + pts;
    }
  }
  for (const k of Object.keys(cache)) if (k.startsWith(`${disc}:`)) delete cache[k];
  cache[key] = out;
  return out;
}

// This season's points in one division: { key: pts } where a key is a player
// id (singles) or 'id+id' (a doubles team). Used for Tour Finals places.
export function seasonPoints(career, season, div, disc) {
  const out = {};
  for (const ev of Object.values(career.tour.points)) {
    if (ev.season !== season) continue;
    for (const [k, pts] of Object.entries(ev.divs[div]?.[disc] || {})) out[k] = (out[k] || 0) + pts;
  }
  return out;
}

export function rankingList(career, disc) {
  const pts = pointsTable(career, disc);
  // each person looked up once (the sort compares Levels many times); the order is the same as before
  const rows = [];
  for (const [id, p] of Object.entries(pts)) {
    if (!(p > 0)) continue;
    const person = personOf(career, id);
    if (!person) continue;
    rows.push({ id, pts: Math.round(p), lv: person.level || 0 });
  }
  rows.sort((a, b) => b.pts - a.pts || b.lv - a.lv || (a.id < b.id ? -1 : 1));
  return rows.map((r) => ({ id: r.id, pts: r.pts }));
}

export function rankOf(career, id, disc) {
  const list = rankingList(career, disc);
  const i = list.findIndex((r) => r.id === id);
  return i < 0 ? { rank: null, points: 0 } : { rank: i + 1, points: list[i].pts };
}

// Points of a doubles team (sum of both players' doubles points).
const teamPoints = (career, disc, ids) => ids.reduce((s, id) => s + (pointsTable(career, disc)[id] || 0), 0);

export function pruneOldPoints(career) {
  for (const [eid, ev] of Object.entries(career.tour.points)) if (career.week - ev.week >= TOUR.RANK_WINDOW) delete career.tour.points[eid];
  bumpRanking(career);
}

// ---------------------------------------------------------------- Career Level (the human's rating)
// Moves by the gap between the expected and actual share of points, fast while
// provisional. Returns { before, after, delta }.
export function rateHuman(career, { oppLevel, partnerLevel = null, pointsFor, pointsAgainst, weight = 1 }) {
  const me = career.me;
  const before = me.level;
  const total = pointsFor + pointsAgainst;
  if (!total || weight <= 0) return { before, after: before, delta: 0 };
  const mine = partnerLevel === null ? me.level : (me.level + partnerLevel) / 2;
  const expected = expectedShare(mine, oppLevel);
  const actual = pointsFor / total;
  const k = TOUR.LEVEL_K_MIN + (TOUR.LEVEL_K_MAX - TOUR.LEVEL_K_MIN) * (1 - me.rel);
  const delta = k * (actual - expected) * weight;
  me.level = round2(clamp(me.level + delta, 2, 8));
  me.rel = round2(Math.min(1, me.rel + TOUR.REL_STEP));
  me.best = Math.max(me.best, me.level);
  return { before, after: me.level, delta: round2(me.level - before), expected: round2(expected), actual: round2(actual) };
}

// ---------------------------------------------------------------- match machinery (shared)
const injCode = (i) => REGIONS.indexOf(i.region) * 4 + GRADES.indexOf(i.grade);
const injFromCode = (c) => ({ region: REGIONS[Math.floor(c / 4)], grade: GRADES[c % 4] });
const PLAN_KEYS = ['low', 'corners', 'lobs', 'slices', 'body'];
const packPlan = (p) => (p ? [p.targetSide === 'bh' ? 1 : p.targetSide === 'fh' ? 2 : 0, ...PLAN_KEYS.map((k) => round2(p[k] || 0))] : null);
const unpackPlan = (a) => (a ? { targetSide: a[0] === 1 ? 'bh' : a[0] === 2 ? 'fh' : null, ...Object.fromEntries(PLAN_KEYS.map((k, i) => [k, a[i + 1]])) } : null);

// A sim participant from a world player (or the human, for a partner's view).
export function participant(career, id) {
  const p = personOf(career, id);
  if (!p) return null;
  if (id === 'me') {
    // the human is only ever simulated for a walkover-free fallback; neutral traits
    return { id, name: p.name, level: p.level, style: 'allround', traits: traitsOf({}), form: 0, fatigue: 0, injuries: [], age: p.age, hand: p.hand };
  }
  return {
    id, name: p.name, level: p.level, style: p.style, traits: traitsOf(p), form: p.form, fatigue: p.fatigue,
    injuries: p.injuries.map((i) => ({ region: i.region, grade: i.grade })), age: p.age, hand: p.hand,
  };
}

// The plan a computer player's analyst brings: built from plenty of data, so
// it points at the opponents' real weaknesses (with some noise). Used only
// for computer-vs-computer matches; plans for and against the human come from
// the analyst module through the life adapter.
export function npcPlan(career, opponents, rng, quality = 0.7) {
  const ps = opponents.map((id) => personOf(career, id)).filter((p) => p && p !== career.me);
  if (!ps.length) return null;
  const t = ps.map(traitsOf);
  const mean = (k) => t.reduce((s, x) => s + x[k], 0) / t.length;
  const noise = () => (rng() - 0.5) * 0.3 * (1 - quality);
  const pubLegs = ps.some((p) => p.injuries.some((i) => i.public && ['ankle', 'knee', 'calf', 'hamstring'].includes(i.region)));
  const bh = mean('bhErr'), fh = mean('fhErr');
  return {
    targetSide: bh > fh + 0.1 ? 'bh' : fh > bh + 0.1 ? 'fh' : null,
    low: round2(clamp((mean('lowErr') - 1) * 2 + noise(), 0, 1)),
    corners: round2(clamp((1 - mean('stamina')) * 2.5 + (pubLegs ? 0.3 : 0) + noise(), 0, 1)),
    lobs: round2(clamp((mean('lobDefense') - 1) * 2 + noise(), 0, 1)),
    slices: 0,
    body: round2(clamp((1 - mean('pace')) * 2.5 + noise(), 0, 1)),
  };
}

// Doubles chemistry between two computer players: clubmates and compatriots
// who have played together gel better.
export function npcChemistry(career, ids) {
  if (ids.length < 2) return 0;
  const [a, b] = ids.map((id) => personOf(career, id));
  if (!a || !b) return 0;
  let c = 0.2;
  if (a.club && a.club === b.club) c += 0.35;
  if (a.nation === b.nation) c += 0.15;
  if (career.tour.teams.doubles[a.id] === b.id || career.tour.teams.mixed[a.id] === b.id) c += 0.2;
  return round2(clamp(c, 0, 1));
}

// Play a computer-vs-computer match and apply it to the world: fatigue,
// injuries (public if the player retires hurt), form, wins and losses, and a
// compact reference for rebuilding the record later.
export function playWorldMatch(career, { id, kind, format, a, b, plans = null, chem = null }) {
  const seed = hash32(career.seed, 'match', id);
  const pa = a.map((x) => participant(career, x)), pb = b.map((x) => participant(career, x));
  const doubles = a.length > 1;
  const rng = rngFor(career.seed, 'plan', id);
  const usePlans = plans || {
    a: a.some((x) => personOf(career, x)?.analyst) ? npcPlan(career, b, rng) : null,
    b: b.some((x) => personOf(career, x)?.analyst) ? npcPlan(career, a, rng) : null,
  };
  const useChem = chem || { a: npcChemistry(career, a), b: npcChemistry(career, b) };
  const state = [...pa, ...pb].map((p) => [p.level, round2(p.form), round2(p.fatigue), p.injuries.map(injCode)]);
  const res = simMatch({ seed, format, doubles, a: pa, b: pb, plans: usePlans, chem: useChem });
  const inj = rngFor(career.seed, 'injury', id);
  const side = { a, b };
  for (const s of ['a', 'b']) {
    side[s].forEach((pid, i) => {
      const p = personOf(career, pid);
      if (!p || pid === 'me') return;
      p.fatigue = round2(clamp(p.fatigue + res.load[s][i], 0, 1));
      const won = res.winner === s;
      p.form = round2(clamp(p.form + (won ? TOUR.FORM_WIN : -TOUR.FORM_LOSS), -1, 1));
      if (won) p.wins++; else p.losses++;
    });
  }
  for (const x of res.injuries) {
    const pid = side[x.side][x.index];
    const p = personOf(career, pid);
    if (!p || pid === 'me') continue;
    addInjury(p, inj, x.region, x.grade, career.week);
    // retiring hurt makes the injury public
    if (res.retired === x.side) { const last = p.injuries[p.injuries.length - 1]; last.public = true; last.how = 'forfeit'; }
  }
  // the reference holds what is needed to rebuild the same match exactly (the
  // seed comes from the match id): [id, week, bestOf, a, b, state, plans, chem]
  const packed = usePlans.a || usePlans.b ? [packPlan(usePlans.a), packPlan(usePlans.b)] : 0;
  career.refs.push([id, career.week, format.bestOf, a, b, state, packed, useChem.a || useChem.b ? [useChem.a, useChem.b] : 0]);
  if (career.refs.length > TOUR.REFS_KEEP) career.refs.splice(0, career.refs.length - TOUR.REFS_KEEP);
  return res;
}

const REF_KIND = { o: 'open', t: 'finals', l: 'league', n: 'national', s: 'league', f: 'league' };
const refKind = (id) => REF_KIND[(String(id).split('-')[1] || 'o').charAt(0)] || 'open';

// Rebuild the full synthetic record (architecture §3.2 shape) of a stored
// computer match. Same seed and inputs, so the same score.
export function rebuildRecord(career, ref) {
  const [id, week, bestOf, a, b, state, plans, chem] = ref;
  const seed = hash32(career.seed, 'match', id);
  const kind = refKind(id);
  const ids = [...a, ...b];
  const ps = ids.map((pid, i) => {
    const p = personOf(career, pid);
    const [level, form, fatigue, inj] = state[i];
    return {
      id: pid, name: p ? p.name : nameOf(career.world, pid), level, style: p?.style || 'allround', traits: p ? traitsOf(p) : traitsOf({}),
      form, fatigue, injuries: inj.map(injFromCode), age: p?.age || 27, hand: p?.hand || 'right',
    };
  });
  const res = simMatch({
    seed, format: { target: 11, bestOf, winBy: 2 }, doubles: a.length > 1, a: ps.slice(0, a.length), b: ps.slice(a.length),
    plans: plans ? { a: unpackPlan(plans[0]), b: unpackPlan(plans[1]) } : {}, chem: chem ? { a: chem[0], b: chem[1] } : {}, full: true,
    meta: { matchId: id, week, kind },
  });
  return res.record;
}

// Records of a player's recent matches: the human's own real records that
// involve them, then rebuilt computer matches. Newest first, at most n.
export function recordsForPlayer(career, pid, n = 5) {
  const out = [];
  for (let i = career.records.length - 1; i >= 0 && out.length < n; i--) {
    const r = career.records[i];
    const ids = [...(r.sides?.near || []), ...(r.sides?.far || [])].map((s) => s.id);
    if (ids.includes(pid)) out.push(r);
  }
  for (let i = career.refs.length - 1; i >= 0 && out.length < n; i--) {
    const ref = career.refs[i];
    if (ref[3].includes(pid) || ref[4].includes(pid)) out.push(rebuildRecord(career, ref));
  }
  return out;
}

// Keep one of the human's real match records (rounded to stay compact).
export function keepRecord(career, record, meta) {
  if (!record || typeof record !== 'object') return;
  const copy = JSON.parse(JSON.stringify(record, (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 10) / 10 : v)));
  copy.meta = { ...(copy.meta || {}), ...meta };
  delete copy.summary; // summarize() rebuilds it from the rows
  career.records.push(copy);
  if (career.records.length > TOUR.RECORDS_KEEP) career.records.splice(0, career.records.length - TOUR.RECORDS_KEEP);
}

export const summaryFor = (record, side, player) => summaryOf(record, side, player);

// ---------------------------------------------------------------- entering opens
export function travelCost(career, ev) {
  const home = career.me.nation;
  if (ev.nation === home) return TOUR.TRAVEL.home;
  if (NATIONS[ev.nation]?.region === NATIONS[home]?.region) return TOUR.TRAVEL.region;
  return TOUR.TRAVEL.away;
}

// The divisions the human may enter for a discipline right now.
export function eligibleDivisions(career, disc) {
  const me = career.me;
  const own = divisionOfLevel(me.level);
  const out = DIVISIONS.filter((d) => !d.byPoints && d.tier >= own.tier && d.tier <= own.tier + TOUR.PLAY_UP).map((d) => d.id);
  if (me.level >= TOUR.PRO_MIN_LEVEL) out.push('pro');
  return out;
}

// Would the human make the Pro cut right now? (on Tour Points, or a wildcard)
export function proAcceptance(career, disc, partner = null) {
  const pts = pointsTable(career, disc);
  const mine = (pts.me || 0) + (partner ? pts[partner] || 0 : 0);
  const size = TOUR.DRAW_SIZE.pro[disc];
  const places = disc === 'singles' ? size - TOUR.WILDCARDS : size;
  // count computer entries that would be ahead
  let ahead = 0;
  if (disc === 'singles') {
    for (const p of Object.values(career.world.players)) if (p.gender === career.me.gender && p.level >= TOUR.PRO_MIN_LEVEL && (pts[p.id] || 0) > mine) ahead++;
    ahead = Math.round(ahead * TOUR.ENTER_CHANCE.singles);
  } else {
    // teams: half the eligible players form teams with more points
    let n = 0;
    for (const p of Object.values(career.world.players)) if (p.level >= TOUR.PRO_MIN_LEVEL && (pts[p.id] || 0) * 2 > mine) n++;
    ahead = Math.round((n / 2) * TOUR.ENTER_CHANCE[disc] * (disc === 'mixed' ? 1 : 0.5));
  }
  const wildcard = career.wildcards?.[disc] > 0;
  return { accepted: ahead < places || wildcard, wildcard: ahead >= places && wildcard, ahead, places };
}

// Who would partner the human in a doubles or mixed draw of this division.
export function partnerCandidates(career, disc, div, limit = 8) {
  const me = career.me;
  const gender = disc === 'mixed' ? (me.gender === 'f' ? 'm' : 'f') : me.gender;
  const d = DIVISION_BY_ID[div];
  const out = [];
  for (const p of Object.values(career.world.players)) {
    if (p.gender !== gender || isOut(p)) continue;
    if (d.byPoints ? p.level < TOUR.PRO_MIN_LEVEL : divisionOfLevel(p.level).tier > d.tier) continue;
    // stronger players only partner someone near their Level, unless they know them
    const gap = p.level - me.level;
    const known = career.partnerHistory?.[p.id] || 0;
    const clubmate = me.club && p.club === me.club;
    const willing = gap < 0.6 + 0.2 * known + (clubmate ? 0.4 : 0);
    if (!willing) continue;
    out.push({ id: p.id, name: p.name, level: p.level, nation: p.nation, style: p.style, club: p.club, together: known, clubmate: !!clubmate });
  }
  return out.sort((a, b) => b.level - a.level || (a.id < b.id ? -1 : 1)).slice(0, limit);
}

export function entryOptions(career, ev, allowed) {
  const out = [];
  const entered = career.tour.entries[ev.id] || {};
  for (const disc of DISCS) {
    if (!allowed[disc]) continue;
    const divs = eligibleDivisions(career, disc).map((div) => {
      const acc = div === 'pro' ? proAcceptance(career, disc) : null;
      return {
        id: div, name: DIVISION_BY_ID[div].name, fee: TOUR.ENTRY_FEE[div], accepted: acc ? acc.accepted : true, wildcard: !!acc?.wildcard,
        partners: disc === 'singles' ? [] : partnerCandidates(career, disc, div),
      };
    });
    out.push({ disc, entered: entered[disc] || null, divisions: divs });
  }
  return { event: ev.id, travel: entered.travel ? 0 : travelCost(career, ev), options: out };
}

// discount: share off the fee and travel (an agent's paperwork).
export function enterEvent(career, ev, { disc, div, partner = null }, money, discount = 0) {
  const fail = (reason, message) => ({ ok: false, reason, message });
  if (!ev || ev.kind !== 'open') return fail('no-event', 'There is no open with that id.');
  if (ev.status !== 'upcoming') return fail('closed', 'Entries for that open have closed.');
  if (ev.week - career.week > CALENDAR.ENTRY_AHEAD) return fail('not-yet', 'Entries for that open are not open yet.');
  if (!DISCS.includes(disc)) return fail('bad-disc', 'Choose singles, doubles or mixed.');
  const entries = career.tour.entries[ev.id] || (career.tour.entries[ev.id] = {});
  if (entries[disc]) return fail('entered', 'You are already entered in that draw.');
  if (!eligibleDivisions(career, disc).includes(div)) return fail('division', 'Your Career Level does not allow that division.');
  if (div === 'pro' && !proAcceptance(career, disc, partner).accepted) return fail('pro-cut', 'Your Tour Points are not enough for the Pro draw yet.');
  if (disc !== 'singles') {
    if (!partner) return fail('partner', 'Choose a partner for this draw.');
    const ok = partnerCandidates(career, disc, div, 999).some((c) => c.id === partner);
    if (!ok) return fail('partner', 'That player will not partner you in this draw.');
    for (const d of DISCS) if (entries[d]?.partner === partner) return fail('partner', 'That player is already your partner in another draw.');
  }
  const fee = Math.round(TOUR.ENTRY_FEE[div] * (1 - discount));
  const travel = entries.travel ? 0 : Math.round(travelCost(career, ev) * (1 - discount));
  if (money < fee + travel) return fail('money', `Entry costs ${fee + travel} (fee ${fee}${travel ? `, travel ${travel}` : ''}). You do not have enough money.`);
  entries[disc] = { div, partner, fee };
  if (travel) entries.travel = travel;
  if (div === 'pro' && proAcceptance(career, disc, partner).wildcard) { career.wildcards[disc]--; entries[disc].wildcard = true; }
  return { ok: true, cost: fee + travel, fee, travel };
}

// Withdraw before the draw is made: the fee comes back, travel too if nothing is left.
export function withdrawEntry(career, ev, disc) {
  const entries = career.tour.entries[ev.id];
  if (!entries?.[disc]) return { ok: false, reason: 'not-entered', message: 'You are not entered in that draw.' };
  if (ev.status !== 'upcoming') return { ok: false, reason: 'drawn', message: 'The draw is made; withdrawing now gives a walkover.' };
  const refund = entries[disc].fee;
  if (entries[disc].wildcard) career.wildcards[disc]++;
  delete entries[disc];
  let travel = 0;
  if (!DISCS.some((d) => entries[d])) { travel = entries.travel || 0; delete career.tour.entries[ev.id]; }
  return { ok: true, refund: refund + travel };
}

// ---------------------------------------------------------------- the draw
export function bracketOrder(size) {
  let o = [1];
  while (o.length < size) {
    const n = o.length * 2;
    o = o.flatMap((x) => [x, n + 1 - x]);
  }
  return o;
}

function placeEntrants(entrants, size, rng, seedAll = false) {
  // entrants arrive sorted by points; the top quarter is seeded (everyone at the Tour Finals)
  const seeds = seedAll ? entrants.length : Math.min(Math.floor(size * TOUR.SEED_SHARE), entrants.length);
  entrants.forEach((e, i) => { e.seed = i < seeds ? i + 1 : null; });
  const order = bracketOrder(size);
  // within seed groups 3-4, 5-8, ... the placing is drawn
  const groupOf = (v) => (v <= 2 ? v : 2 ** Math.ceil(Math.log2(v)));
  const groups = {};
  for (let v = 1; v <= seeds; v++) (groups[groupOf(v)] = groups[groupOf(v)] || []).push(v);
  const seedSlot = {};
  for (const list of Object.values(groups)) {
    const perm = shuffle(rng, list);
    list.forEach((v, i) => { seedSlot[v] = perm[i]; });
  }
  const unseeded = shuffle(rng, entrants.slice(seeds).map((_, i) => seeds + i));
  return order.map((v) => {
    if (v > entrants.length) return -1;
    if (v <= seeds) return seedSlot[v] - 1;
    return unseeded[v - seeds - 1];
  });
}

export function makeDraw(career, { id, event, div, cat, entrants, size, rng, finals = false }) {
  const slots = placeEntrants(entrants, size, rng, finals);
  const rounds = [];
  for (let n = size / 2, r = 0; n >= 1; n /= 2, r++) {
    rounds.push(Array.from({ length: n }, (_, j) => ({ id: `${id}:r${r + 1}m${j + 1}`, a: r === 0 ? slots[2 * j] : null, b: r === 0 ? slots[2 * j + 1] : null, w: null, games: null, ret: null, wo: false })));
  }
  const draw = { id, event, div, cat, disc: CATS[cat].disc, size, finals, entrants, rounds, done: false, champion: null };
  // byes go straight through
  rounds[0].forEach((m) => {
    if (m.a === -1 && m.b === -1) { m.w = 'a'; m.bye = true; } else if (m.a === -1) { m.w = 'b'; m.bye = true; } else if (m.b === -1) { m.w = 'a'; m.bye = true; }
  });
  fillNextRound(draw, 0);
  return draw;
}

const winnerOf = (m) => (m.w === 'a' ? m.a : m.w === 'b' ? m.b : null);
const loserOf = (m) => (m.w === 'a' ? m.b : m.w === 'b' ? m.a : null);
export const roundStage = (draw, r) => stageOfRemaining(draw.size / 2 ** r);
export const roundName = (draw, r) => stageName(roundStage(draw, r));
export const isFinalRound = (draw, r) => r === draw.rounds.length - 1;

function fillNextRound(draw, r) {
  const next = draw.rounds[r + 1];
  if (!next) return;
  next.forEach((m, j) => {
    const fa = draw.rounds[r][2 * j], fb = draw.rounds[r][2 * j + 1];
    if (m.a === null && fa.w) m.a = winnerOf(fa);
    if (m.b === null && fb.w) m.b = winnerOf(fb);
    if (m.w === null && m.a !== null && m.b !== null) {
      if (m.a === -1 && m.b === -1) { m.w = 'a'; m.bye = true; } else if (m.a === -1) { m.w = 'b'; m.bye = true; } else if (m.b === -1) { m.w = 'a'; m.bye = true; }
    }
  });
  if (next.every((m) => m.w)) fillNextRound(draw, r + 1);
}

export const entrantHasHuman = (e) => e?.ids?.includes('me');
export const drawHasHuman = (draw) => draw.entrants.some(entrantHasHuman);
const humanEntrant = (draw) => draw.entrants.findIndex(entrantHasHuman);

// An entrant can play if nobody in it is out injured; otherwise it is a walkover.
function entrantFit(career, e) {
  return e.ids.every((id) => id === 'me' || (personOf(career, id) && !isOut(personOf(career, id))));
}

function makePublic(career, e, how) {
  for (const id of e.ids) {
    const p = personOf(career, id);
    if (!p || id === 'me') continue;
    for (const i of p.injuries) if (!i.public && (how !== 'withdrawal' || i.grade !== 'niggle')) { i.public = true; i.how = how; }
  }
}

// Play every computer match of round r (the human's match is skipped).
export function simRound(career, draw, r) {
  const ev = career.tour.events[draw.event];
  const format = isFinalRound(draw, r) ? TOUR.FINAL_FORMAT : TOUR.FORMAT;
  for (const m of draw.rounds[r]) {
    if (m.w || m.a === null || m.b === null) continue;
    const ea = draw.entrants[m.a], eb = draw.entrants[m.b];
    if (entrantHasHuman(ea) || entrantHasHuman(eb)) continue;
    const fa = entrantFit(career, ea), fb = entrantFit(career, eb);
    if (!fa || !fb) {
      // a withdrawal makes the injury known
      if (!fa) makePublic(career, ea, 'withdrawal');
      if (!fb) makePublic(career, eb, 'withdrawal');
      m.w = fa ? 'a' : 'b';
      m.wo = true;
      continue;
    }
    const res = playWorldMatch(career, { id: m.id, kind: ev?.kind || 'open', format, a: ea.ids, b: eb.ids });
    m.w = res.winner;
    m.games = res.games;
    m.ret = res.retired;
  }
  fillNextRound(draw, r);
}

// The human's next match in a draw, playing earlier computer matches as needed.
export function humanMatchIn(career, draw) {
  const h = humanEntrant(draw);
  if (h < 0 || draw.done) return null;
  for (let r = 0; r < draw.rounds.length; r++) {
    const round = draw.rounds[r];
    let m = round.find((x) => x.a === h || x.b === h);
    if (!m && r > 0) {
      // the human won the last round but the rest of it is still to be played
      simRound(career, draw, r - 1);
      m = round.find((x) => x.a === h || x.b === h);
    }
    if (!m) return null;
    if (m.w) {
      if (winnerOf(m) !== h) return null; // out
      continue;
    }
    if (m.a === null || m.b === null) {
      simRound(career, draw, r - 1);
      if (m.a === null || m.b === null) return null;
    }
    return { draw, round: r, match: m, side: m.a === h ? 'a' : 'b' };
  }
  return null;
}

// ---------------------------------------------------------------- results, points and prize
// Tour Points and prize money for the round an entrant reached. A defeat in
// the first round earns prize money but no Tour Points (except at the Finals).
function award(career, draw, entrantIndex, stage, firstRound = false) {
  const e = draw.entrants[entrantIndex];
  if (!e || e.awarded) return null;
  e.awarded = true;
  const ev = career.tour.events[draw.event];
  const table = draw.finals ? TOUR.FINALS_POINTS : TOUR.POINTS;
  const prizeTable = draw.finals ? TOUR.FINALS_PRIZE : TOUR.PRIZE;
  const pts = firstRound && !draw.finals ? 0 : Math.round((table[stage] || 0) * TOUR.POINTS_MULT[draw.div]);
  const prizeTeam = Math.round((prizeTable[stage] || 0) * TOUR.PRIZE_MULT[draw.div] * TOUR.DISC_PRIZE[draw.disc]);
  const prize = Math.round(prizeTeam / e.ids.length);
  if (pts > 0) {
    const ledger = career.tour.points[draw.event] || (career.tour.points[draw.event] = { week: ev.week, season: ev.season, divs: {} });
    const dl = ledger.divs[draw.div] || (ledger.divs[draw.div] = { singles: {}, doubles: {}, mixed: {} });
    const key = e.ids.length > 1 ? e.ids.slice().sort().join('+') : e.ids[0];
    dl[draw.disc][key] = (dl[draw.disc][key] || 0) + pts;
    bumpRanking(career);
  }
  for (const id of e.ids) {
    const p = personOf(career, id);
    if (p && id !== 'me') {
      p.prize += prize;
      if (stage === 'W') p.titles++;
      if (stage === 'W' || stage === 'F') p.finals++;
    }
  }
  return { stage, points: pts, prize, human: entrantHasHuman(e) };
}

// Apply a finished human match (played, retired or walked over) to the draw.
// Returns { eliminated, champion, award, nextRound } for the report.
export function applyHumanTourMatch(career, ctx, { won, games, retired = null, walkover = false }) {
  const draw = career.tour.draws[ctx.drawId];
  const m = draw.rounds[ctx.round].find((x) => x.id === ctx.matchId);
  if (!m || m.w) return { ok: false, reason: 'stale', message: 'That match has already been decided.' };
  const hs = ctx.side;
  m.w = won ? hs : (hs === 'a' ? 'b' : 'a');
  m.games = games;
  m.ret = retired;
  m.wo = walkover;
  const out = { ok: true, eliminated: false, champion: false, award: null, stage: roundStage(draw, ctx.round) };
  const h = humanEntrant(draw);
  if (!won) {
    out.eliminated = true;
    out.award = award(career, draw, h, roundStage(draw, ctx.round), ctx.round === 0);
  } else if (isFinalRound(draw, ctx.round)) {
    out.champion = true;
    draw.done = true;
    draw.champion = h;
    out.award = award(career, draw, h, 'W');
    const loser = loserOf(m);
    if (loser !== null && loser >= 0) award(career, draw, loser, 'F');
  }
  // the rest of the round is played, so the next opponent is known
  simRound(career, draw, ctx.round);
  return out;
}

// Finish every draw of an event: play what is left, give points and prizes,
// crown the champions and write history. Returns the champions and any award
// the human is still owed (prize money is paid by the caller).
export function completeEvent(career, ev) {
  if (ev.status === 'done') return { lines: [], human: [] };
  const lines = [];
  const human = [];
  for (const did of ev.draws) {
    const draw = career.tour.draws[did];
    if (!draw) continue;
    for (let r = 0; r < draw.rounds.length; r++) {
      // a human still in the draw at the end of the week gives a walkover
      for (const m of draw.rounds[r]) {
        if (m.w || m.a === null || m.b === null) continue;
        const ea = draw.entrants[m.a], eb = draw.entrants[m.b];
        if (entrantHasHuman(ea) || entrantHasHuman(eb)) { m.w = entrantHasHuman(ea) ? 'b' : 'a'; m.wo = true; }
      }
      simRound(career, draw, r);
    }
    const final = draw.rounds[draw.rounds.length - 1][0];
    draw.done = true;
    draw.champion = winnerOf(final);
    // award every entrant by the round they reached
    const give = (i, stage, first = false) => {
      const a = award(career, draw, i, stage, first);
      if (a?.human) human.push({ ...a, draw: draw.id, div: draw.div, disc: draw.disc, event: ev.id });
    };
    draw.rounds.forEach((round, r) => {
      for (const m of round) {
        const l = loserOf(m);
        if (l !== null && l >= 0 && !m.bye) give(l, roundStage(draw, r), r === 0);
      }
    });
    if (draw.champion !== null && draw.champion >= 0) give(draw.champion, 'W');
    const champ = draw.entrants[draw.champion];
    if (champ) {
      const champs = career.tour.champions[ev.id] || (career.tour.champions[ev.id] = {});
      champs[`${draw.div}:${draw.cat}`] = champ.ids.slice();
      lines.push({ draw: draw.id, div: draw.div, cat: draw.cat, champion: champ.ids.slice() });
    }
  }
  ev.status = 'done';
  // history keeps the Pro champions of every season
  const hist = historySeason(career, ev.season);
  const proChamps = {};
  for (const l of lines) if (l.div === 'pro') proChamps[l.cat.toLowerCase()] = l.champion.length === 1 ? l.champion[0] : l.champion;
  if (ev.kind === 'open') hist.opens[ev.key] = proChamps;
  else hist.finals = proChamps;
  // the event's draws are no longer needed in full
  for (const did of ev.draws) delete career.tour.draws[did];
  for (const k of Object.keys(career.tour.champions)) if (career.tour.events[k]?.season < ev.season - 1 || !career.tour.events[k]) delete career.tour.champions[k];
  delete career.tour.entries[ev.id];
  return { lines, human };
}

export function historySeason(career, season) {
  const list = career.world.history.seasons;
  let h = list.find((s) => s.season === season);
  if (!h) { h = { season, opens: {}, finals: {}, leagues: {}, cup: null }; list.push(h); }
  return h;
}

// ---------------------------------------------------------------- computer entries
// Stable computer partnerships: keep last event's partner when both enter.
function pairUp(career, list, disc, rng, mixed = false) {
  const teams = career.tour.teams[disc];
  const free = new Set(list.map((p) => p.id));
  const byId = Object.fromEntries(list.map((p) => [p.id, p]));
  const out = [];
  for (const p of list) {
    if (!free.has(p.id)) continue;
    const mate = teams[p.id];
    if (mate && free.has(mate) && Math.abs(byId[mate].level - p.level) <= TOUR.TEAM_KEEP_GAP && (!mixed || byId[mate].gender !== p.gender)) {
      free.delete(p.id); free.delete(mate);
      out.push([p.id, mate]);
    }
  }
  const rest = list.filter((p) => free.has(p.id)).sort((a, b) => b.level - a.level || (a.id < b.id ? -1 : 1));
  const used = new Set();
  for (const p of rest) {
    if (used.has(p.id)) continue;
    // prefer a clubmate or compatriot of similar Level, then the nearest Level
    const options = rest.filter((q) => q.id !== p.id && !used.has(q.id) && (!mixed || q.gender !== p.gender) && Math.abs(q.level - p.level) <= 0.75);
    if (!options.length) continue;
    const weights = options.map((q) => (q.club && q.club === p.club ? 4 : 1) * (q.nation === p.nation ? 2 : 1) / (0.2 + Math.abs(q.level - p.level)));
    const q = options[pickWeighted(rng, weights)];
    used.add(p.id); used.add(q.id);
    out.push([p.id, q.id]);
  }
  for (const [a, b] of out) { teams[a] = b; teams[b] = a; }
  return out;
}

// Make every draw of an open (or the Tour Finals) when its week begins.
// Returns { refunds: [{ disc, amount, why }] } for human entries that could
// not stand (a partner out injured, or too few players for the draw).
export function makeEventDraws(career, ev) {
  const refunds = [];
  if (ev.status !== 'upcoming') return { refunds };
  const rng = rngFor(career.seed, 'draw', ev.id);
  if (ev.kind === 'finals') { makeFinalsDraws(career, ev, rng); return { refunds }; }
  const entries = career.tour.entries[ev.id] || {};
  const me = career.me;
  // a partner who is out injured cannot play: the entry is refunded
  for (const disc of DISCS) {
    const e = entries[disc];
    if (!e?.partner) continue;
    const mate = personOf(career, e.partner);
    if (!mate || isOut(mate)) {
      refunds.push({ disc, amount: e.fee, why: `${mate ? mate.name : 'Your partner'} is injured and cannot play` });
      delete entries[disc];
    }
  }
  const players = Object.values(career.world.players);
  const reserved = new Set(DISCS.map((d) => entries[d]?.partner).filter(Boolean));
  for (const disc of DISCS) {
    const pts = pointsTable(career, disc);
    // who wants to play this discipline; an injured player who wanted to withdraws (and it becomes known)
    const want = [];
    for (const p of players) {
      if (reserved.has(p.id) && entries[disc]?.partner === p.id) continue;
      if (rng() >= TOUR.ENTER_CHANCE[disc] * (1 - 0.4 * p.fatigue)) continue;
      if (isOut(p)) { makePublic(career, { ids: [p.id] }, 'withdrawal'); continue; }
      want.push(p);
    }
    const byDiv = {};
    const put = (div, key, item) => { ((byDiv[div] = byDiv[div] || {})[key] = byDiv[div][key] || []).push(item); };
    if (disc === 'mixed') {
      const teams = pairUp(career, want, 'mixed', rng, true);
      const proTeams = teams.filter((t) => t.every((id) => career.world.players[id].level >= TOUR.PRO_MIN_LEVEL)).sort((x, y) => teamPoints(career, disc, y) - teamPoints(career, disc, x));
      const proIn = new Set(proTeams.slice(0, TOUR.DRAW_SIZE.pro.mixed - (entries.mixed?.div === 'pro' ? 1 : 0)).map((t) => t.join('+')));
      for (const t of teams) {
        const avgLv = (career.world.players[t[0]].level + career.world.players[t[1]].level) / 2;
        put(proIn.has(t.join('+')) ? 'pro' : divisionOfLevel(avgLv).id, 'x', t);
      }
    } else {
      for (const gender of ['m', 'f']) {
        const list = want.filter((p) => p.gender === gender);
        if (disc === 'singles') {
          const pro = list.filter((p) => p.level >= TOUR.PRO_MIN_LEVEL).sort((a, b) => (pts[b.id] || 0) - (pts[a.id] || 0) || b.level - a.level);
          const humanHere = entries.singles?.div === 'pro' && me.gender === gender;
          const direct = TOUR.DRAW_SIZE.pro.singles - TOUR.WILDCARDS - (humanHere ? 1 : 0);
          const accepted = pro.slice(0, direct);
          // wildcards: the promoters pick the strongest of the rest
          const rest = pro.slice(direct).sort((a, b) => b.level - a.level || (a.id < b.id ? -1 : 1));
          accepted.push(...rest.slice(0, TOUR.WILDCARDS));
          const inPro = new Set(accepted.map((p) => p.id));
          for (const p of list) put(inPro.has(p.id) ? 'pro' : divisionOfLevel(p.level).id, gender, [p.id]);
        } else {
          const teams = pairUp(career, list, 'doubles', rng);
          const proTeams = teams.filter((t) => t.every((id) => career.world.players[id].level >= TOUR.PRO_MIN_LEVEL)).sort((x, y) => teamPoints(career, disc, y) - teamPoints(career, disc, x));
          const humanHere = entries.doubles?.div === 'pro' && me.gender === gender;
          const proIn = new Set(proTeams.slice(0, TOUR.DRAW_SIZE.pro.doubles - (humanHere ? 1 : 0)).map((t) => t.join('+')));
          for (const t of teams) {
            const avgLv = (career.world.players[t[0]].level + career.world.players[t[1]].level) / 2;
            put(proIn.has(t.join('+')) ? 'pro' : divisionOfLevel(avgLv).id, gender, t);
          }
        }
      }
    }
    // the human's entry
    if (entries[disc]) {
      const key = disc === 'mixed' ? 'x' : me.gender;
      const ids = disc === 'singles' ? ['me'] : ['me', entries[disc].partner];
      put(entries[disc].div, key, ids);
    }
    for (const div of DIVISIONS.map((d) => d.id)) {
      for (const key of disc === 'mixed' ? ['x'] : ['m', 'f']) {
        const list = byDiv[div]?.[key] || [];
        if (list.length < 2) continue;
        const size = TOUR.DRAW_SIZE[div === 'pro' ? 'pro' : 'amateur'][disc];
        const total = (ids) => ids.reduce((s, id) => s + (pts[id] || 0), 0);
        const lv = (ids) => ids.reduce((s, id) => s + (personOf(career, id)?.level || 0), 0);
        let sorted = list.slice().sort((x, y) => total(y) - total(x) || lv(y) - lv(x) || (x[0] < y[0] ? -1 : 1));
        // the human always keeps their place; the lowest computer entries are cut
        if (sorted.length > size) {
          const human = sorted.find((ids) => ids.includes('me'));
          sorted = sorted.filter((ids) => !ids.includes('me')).slice(0, human ? size - 1 : size);
          if (human) sorted.push(human);
          sorted.sort((x, y) => total(y) - total(x) || lv(y) - lv(x) || (x[0] < y[0] ? -1 : 1));
        }
        const cat = catFor(disc, key === 'f' ? 'f' : 'm');
        const id = `${ev.id}:${div}:${cat}`;
        const drawSize = Math.max(2, 2 ** Math.ceil(Math.log2(Math.min(size, sorted.length))));
        const entrants = sorted.map((ids) => ({ ids, pts: Math.round(total(ids)) }));
        career.tour.draws[id] = makeDraw(career, { id, event: ev.id, div, cat, entrants, size: drawSize, rng });
        ev.draws.push(id);
      }
    }
  }
  // a human entry that ended up without a draw (too few players) is refunded
  for (const disc of DISCS) {
    if (!entries[disc]) continue;
    const inDraw = ev.draws.some((id) => career.tour.draws[id].disc === disc && drawHasHuman(career.tour.draws[id]));
    if (!inDraw) { refunds.push({ disc, amount: entries[disc].fee, why: 'Too few players entered that draw' }); delete entries[disc]; }
  }
  ev.status = 'drawn';
  return { refunds };
}

// The Tour Finals: the season's top eight in every division and draw.
function makeFinalsDraws(career, ev, rng) {
  for (const d of DIVISIONS) {
    for (const cat of Object.keys(CATS)) {
      const { disc, gender } = CATS[cat];
      const season = seasonPoints(career, ev.season, d.id, disc);
      let cands;
      if (disc === 'singles') {
        cands = Object.entries(season).filter(([id]) => {
          const p = personOf(career, id);
          return p && p.gender === gender && (id === 'me' || !isOut(p));
        }).map(([id, pts]) => ({ ids: [id], pts }));
      } else {
        cands = Object.entries(season).map(([key, pts]) => ({ ids: key.split('+'), pts })).filter(({ ids }) => {
          const ps = ids.map((id) => personOf(career, id));
          if (ps.some((p) => !p || (p !== career.me && isOut(p)))) return false;
          if (disc === 'mixed') return ps[0].gender !== ps[1].gender;
          return ps.every((p) => p.gender === gender);
        });
      }
      // nobody plays twice in one finals draw: best team first
      cands.sort((x, y) => y.pts - x.pts || (x.ids[0] < y.ids[0] ? -1 : 1));
      const used = new Set();
      const entrants = [];
      for (const c of cands) {
        if (c.ids.some((id) => used.has(id))) continue;
        c.ids.forEach((id) => used.add(id));
        // the human goes first in a team so their side is near
        if (c.ids.includes('me')) c.ids = ['me', ...c.ids.filter((id) => id !== 'me')];
        entrants.push({ ids: c.ids, pts: Math.round(c.pts) });
        if (entrants.length === TOUR.FINALS_SIZE) break;
      }
      if (entrants.length < 4) continue;
      const id = `${ev.id}:${d.id}:${cat}`;
      career.tour.draws[id] = makeDraw(career, { id, event: ev.id, div: d.id, cat, entrants, size: TOUR.FINALS_SIZE, rng, finals: true });
      ev.draws.push(id);
    }
  }
  ev.status = 'drawn';
}

// Did the human qualify for any Tour Finals draw? (for the reveal)
export function humanFinalsDraws(career, ev) {
  return ev.draws.map((id) => career.tour.draws[id]).filter((d) => d && drawHasHuman(d));
}

// ---------------------------------------------------------------- media
// Injuries of top-ranked computer players reach the media each week.
export function mediaWeek(career, rng) {
  const top = new Set(rankingList(career, 'singles').slice(0, TOUR.MEDIA_TOP_RANK).map((r) => r.id));
  const stories = [];
  for (const id of top) {
    const p = personOf(career, id);
    if (!p || id === 'me') continue;
    for (const i of p.injuries) {
      if (i.public || i.grade === 'niggle') continue;
      if (rng() < (i.grade === 'minor' ? 0.25 : 0.7)) {
        i.public = true;
        i.how = 'media';
        stories.push({ id, name: p.name, region: i.region, grade: i.grade });
      }
    }
  }
  return stories;
}

// Seed the ranking before the first season: play last season's eight opens
// through the same draws, so seeds, points and analyst data exist on day one.
export function bootstrapLastSeason(career) {
  const season = 0;
  const saveWeek = career.week;
  career.world.opens.forEach((o, i) => {
    const id = openId(season, i);
    const ev = {
      id, key: o.key, kind: 'open', season, index: i, week: absWeek(season, CALENDAR.OPEN_WEEKS[i]),
      name: o.name, nation: o.nation, city: o.city, look: o.look, light: o.light, status: 'upcoming', draws: [],
    };
    career.tour.events[id] = ev;
    career.week = ev.week;
    makeEventDraws(career, ev);
    completeEvent(career, ev);
    // a week of rest between the old events
    for (const p of Object.values(career.world.players)) { p.fatigue = 0; p.form = round2(p.form * 0.8); }
  });
  career.week = saveWeek;
  for (const [eid, e] of Object.entries(career.tour.events)) if (e.season === season) delete career.tour.events[eid];
  // everyone starts the career fit and fresh
  for (const p of Object.values(career.world.players)) { p.injuries = []; p.fatigue = 0; }
  bumpRanking(career);
}

export { seasonOf, weekInfo, between };
