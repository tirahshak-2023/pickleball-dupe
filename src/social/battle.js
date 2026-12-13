// Crew competition, the parts that are plain maths: the lines of a battle,
// lineups, deterministic sims of lines no human plays, fixtures for
// tournaments (round robin and knockout), standings, the reward plan when an
// event ends, and the match spec for a human's own line. Pure and DOM-free;
// the crew service (src/crew-service.js) stores what these return.
import { rngFor, round2 } from './util.js';

// Which lines a battle (or a tournament tie) is made of, strongest first.
export const LINE_SETS = {
  small: ['singles', 'singles', 'doubles'],
  standard: ['singles', 'singles', 'singles', 'doubles', 'doubles'],
  singles: ['singles', 'singles', 'singles'],
  doubles: ['doubles', 'doubles', 'doubles'],
};
export const LINE_SET_NAMES = {
  small: '3 lines: 2 singles, 1 doubles',
  standard: '5 lines: 3 singles, 2 doubles',
  singles: '3 singles lines',
  doubles: '3 doubles lines',
};
// Game length, set by the event: a scheduled crew match is a game to 11; the
// short game to 5 is the Online format, used when two real players meet live.
export const LENGTHS = {
  full: { target: 11, bestOf: 1, winBy: 2 },
  short: { target: 5, bestOf: 1, winBy: 2 },
  long: { target: 11, bestOf: 3, winBy: 2 },
};
export const LENGTH_NAMES = { full: 'One game to 11', short: 'One game to 5', long: 'Best of 3 games to 11' };
export const LIVE_FORMAT = LENGTHS.short;

export const SIM = {
  // rally-win logistic slope per Level of gap, chosen so simulated games to 11
  // give the points share engine bots really get: 0.960 per Level, measured
  // with test/meta-calibrate.mjs --n=16 (test/crews-battle.mjs re-measures the sim)
  RALLY_SLOPE: 0.51,
  MAX_RALLIES: 5000, // safety stop for one simulated game
  // The Analyst's scouting focus: a crew that studied a style plays a simulated line as if this many Levels better
  // against opponents of that style (pro rata in doubles). Small on purpose: about +2% of rallies.
  FOCUS_EDGE: 0.15,
};

// The edge a crew's scouting focus gives it against these opponents (ids), in Levels.
export function scoutEdge(focus, ids, cards) {
  if (!focus || !ids.length) return 0;
  return SIM.FOCUS_EDGE * ids.filter((id) => (cards[id]?.style || 'allround') === focus).length / ids.length;
}

// How much a crew match counts toward Level (src/meta/ladder.js applies it).
export const WEIGHT = {
  scheduled: 1, // scheduled crew and tournament matches always count in full
  allCrewFour: 0.5, // doubles where all four players are crew members counts less
};

// What finished events pay. Treasury money goes to the crew; individual money
// is the player's own (kept if they leave); chests are dropped by Progression.
export const REWARDS = {
  battle: { treasuryWin: 300, treasuryLoss: 100, lineWin: 40, lineLoss: 15, crewWinBonus: 25 },
  tournament: { basePerCrew: 150, split: [0.5, 0.3, 0.2], lineWin: 30, lineLoss: 10, crewWinBonus: 40 },
  duel: { win: 30, loss: 10 },
};

export const ARENA_FOR = { battle: 'club', tournament: 'stadium', duel: 'club', practice: ['park', 'club', 'harbor', 'night'] };

export const lineSize = (kind) => (kind === 'doubles' ? 2 : 1);
export const ladderOf = (kind) => (kind === 'doubles' ? 'doubles' : 'singles');
const other = (s) => (s === 'a' ? 'b' : 'a');

// Share of rallies side A wins against side B (team Levels are partner averages).
export const rallyShare = (a, b) => 1 / (1 + Math.exp(-SIM.RALLY_SLOPE * (a - b)));

export function teamLevel(ids, cards, ladder) {
  const lv = ids.map((id) => cards[id]?.levels?.[ladder]).filter((v) => typeof v === 'number');
  return lv.length ? round2(lv.reduce((s, v) => s + v, 0) / lv.length) : null;
}

// One game, side-out scoring: only the serving side scores; in doubles both
// partners serve before a side-out, except the first service of the game.
export function simGame(pA, format, doubles, rng, firstServer = 'a') {
  const s = { a: 0, b: 0 };
  let server = firstServer, num = doubles ? 2 : 1;
  for (let n = 0; n < SIM.MAX_RALLIES; n++) {
    const winner = rng() < pA ? 'a' : 'b';
    if (winner === server) s[server]++;
    else if (doubles && num === 1) num = 2;
    else { server = winner; num = 1; }
    const hi = Math.max(s.a, s.b), lo = Math.min(s.a, s.b);
    if (hi >= format.target && hi - lo >= format.winBy) break;
  }
  if (s.a === s.b) s[rng() < pA ? 'a' : 'b']++; // only reachable if the safety stop hits
  return s;
}

export function simLine(levelA, levelB, { doubles = false, format = LENGTHS.full, rng }) {
  const pA = rallyShare(levelA, levelB);
  const need = Math.floor(format.bestOf / 2) + 1;
  const games = [];
  let wa = 0, wb = 0, first = rng() < 0.5 ? 'a' : 'b';
  while (wa < need && wb < need) {
    const g = simGame(pA, format, doubles, rng, first);
    games.push(g);
    if (g.a > g.b) wa++; else wb++;
    first = other(first);
  }
  return { winner: wa > wb ? 'a' : 'b', games };
}

// The seeded stream for one line, the same on the server and in the browser.
export const lineRng = (eventId, fixtureId, i) => rngFor('crew-line', eventId, fixtureId, i);

// Is a reported score possible in this format? games: [{ a, b }]
export function checkGames(games, format, { forfeit = false } = {}) {
  if (!Array.isArray(games) || !games.length || games.length > format.bestOf) return { ok: false, reason: 'bad-score', message: 'That score does not fit the match format.' };
  const need = Math.floor(format.bestOf / 2) + 1;
  let wa = 0, wb = 0;
  for (let i = 0; i < games.length; i++) {
    const g = games[i];
    const a = g?.a, b = g?.b;
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a > 99 || b > 99) return { ok: false, reason: 'bad-score', message: 'Scores are whole numbers.' };
    const hi = Math.max(a, b), lo = Math.min(a, b), last = i === games.length - 1;
    const done = hi >= format.target && hi - lo >= format.winBy && (hi === format.target || hi - lo === format.winBy);
    if (!done && !(forfeit && last)) return { ok: false, reason: 'bad-score', message: 'A game ends at the target, two points clear.' };
    if (done) { if (a > b) wa++; else wb++; }
    if (!last && (wa >= need || wb >= need)) return { ok: false, reason: 'bad-score', message: 'The match was already decided.' };
  }
  if (!forfeit && wa < need && wb < need) return { ok: false, reason: 'bad-score', message: 'The match is not finished.' };
  return { ok: true, wa, wb };
}

// A game.result() ({ winner: 'near'|'far', games: [{ near, far }], forfeit })
// seen from humanSide, turned into the fixture's a/b orientation.
export function toLineResult(result, humanSide, mySide) {
  const opp = humanSide === 'near' ? 'far' : 'near';
  const games = (result?.games || []).map((g) => (mySide === 'a' ? { a: Number(g[humanSide]), b: Number(g[opp]) } : { a: Number(g[opp]), b: Number(g[humanSide]) }));
  const iWon = result?.winner === humanSide;
  const forfeit = result?.forfeit ? (result.forfeit === humanSide ? mySide : other(mySide)) : null;
  return { winner: iWon ? mySide : other(mySide), games, forfeit };
}

// ---------------------------------------------------------------- lineups
// members: [{ id, levels }]; set: LINE_SETS[x]; keep: the Coach's lines
// (arrays of ids, may be partial); skip: ids sitting out; include: ids that
// must play (a computer-run Coach always picks the people who play live).
// Returns lines (arrays of ids), strongest first; short lines mean walkovers.
export function fillLineup(members, set, { keep = [], skip = [], include = [] } = {}) {
  const byId = Object.fromEntries(members.map((m) => [m.id, m]));
  const out = new Set(skip);
  const used = new Set();
  const auto = set.map(() => []);
  const lines = set.map((kind, i) => {
    const want = lineSize(kind);
    const kept = (Array.isArray(keep[i]) ? keep[i] : []).filter((id) => byId[id] && !out.has(id) && !used.has(id)).slice(0, want);
    kept.forEach((id) => used.add(id));
    return kept;
  });
  const lvl = (id, ladder) => byId[id]?.levels?.[ladder] ?? 0;
  const pool = (ladder) => members.filter((m) => !used.has(m.id) && !out.has(m.id)).sort((x, y) => lvl(y.id, ladder) - lvl(x.id, ladder) || (x.id < y.id ? -1 : 1));
  // singles lines take the best singles players first, then doubles pairs
  for (const kind of ['singles', 'doubles']) {
    set.forEach((k, i) => {
      if (k !== kind) return;
      while (lines[i].length < lineSize(k)) {
        const next = pool(ladderOf(k))[0];
        if (!next) break;
        lines[i].push(next.id); used.add(next.id); auto[i].push(next.id);
      }
    });
  }
  for (const id of include) {
    if (!byId[id] || out.has(id) || used.has(id)) continue;
    // take the place of the weakest automatic pick, singles first
    let best = null;
    set.forEach((k, i) => {
      for (const a of auto[i]) {
        const score = (k === 'singles' ? 100 : 0) - lvl(a, ladderOf(k));
        if (!best || score > best.score) best = { i, a, score };
      }
    });
    if (!best) {
      const open = set.findIndex((k, i) => lines[i].length < lineSize(k));
      if (open >= 0) { lines[open].push(id); used.add(id); }
      continue;
    }
    lines[best.i][lines[best.i].indexOf(best.a)] = id;
    auto[best.i] = auto[best.i].filter((x) => x !== best.a);
    used.delete(best.a); used.add(id);
  }
  return lines;
}

// ---------------------------------------------------------------- fixtures
export function makeFixture(id, a, b, set, round = 1, slot = 0) {
  return {
    id, a, b, round, slot, bye: !b, winner: b ? null : 'a',
    lines: b ? set.map((kind, i) => ({ i, kind, a: [], b: [], result: null, reports: {} })) : [],
  };
}

// Circle method: every crew meets every other once, in rounds.
export function roundRobin(ids) {
  const list = [...ids];
  if (list.length % 2) list.push(null);
  const n = list.length, rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs = [];
    for (let i = 0; i < n / 2; i++) if (list[i] && list[n - 1 - i]) pairs.push([list[i], list[n - 1 - i]]);
    rounds.push(pairs);
    list.splice(1, 0, list.pop());
  }
  return rounds;
}

// Seed order for a knockout draw of size P (a power of two): Seed 1 meets the
// lowest seed, and Seeds 1 and 2 can only meet in the final.
export function bracketOrder(P) {
  let order = [1];
  while (order.length < P) { const m = order.length * 2 + 1; order = order.flatMap((s) => [s, m - s]); }
  return order;
}

// seeds: crew ids, Seed 1 first. Returns first-round pairs [a, b|null].
export function knockoutPairs(seeds) {
  let P = 1;
  while (P < seeds.length) P *= 2;
  const order = bracketOrder(P);
  const pairs = [];
  for (let i = 0; i < P; i += 2) pairs.push([seeds[order[i] - 1] || null, seeds[order[i + 1] - 1] || null]);
  return pairs.map(([x, y]) => (x ? [x, y] : [y, x]));
}

// A fixture is decided once all its lines have results.
export function fixtureOutcome(fx) {
  if (fx.bye) return { done: true, winner: 'a', lines: { a: 0, b: 0 }, points: { a: 0, b: 0 } };
  const lines = { a: 0, b: 0 }, points = { a: 0, b: 0 };
  for (const l of fx.lines) {
    if (!l.result) return { done: false };
    if (l.result.winner) lines[l.result.winner]++;
    for (const g of l.result.games || []) { points.a += g.a; points.b += g.b; }
  }
  const winner = lines.a !== lines.b ? (lines.a > lines.b ? 'a' : 'b') : points.a !== points.b ? (points.a > points.b ? 'a' : 'b') : 'a';
  return { done: true, winner, lines, points };
}

// Round-robin table: wins first, then line difference, then point difference, then seed.
export function standings(fixtures, crewIds, seedOf = () => 0) {
  const t = Object.fromEntries(crewIds.map((id) => [id, { id, played: 0, won: 0, lost: 0, linesFor: 0, linesAgainst: 0, pointsFor: 0, pointsAgainst: 0 }]));
  for (const fx of fixtures) {
    if (fx.bye || !fx.winner) continue;
    const o = fixtureOutcome(fx);
    if (!o.done) continue;
    for (const [side, id] of [['a', fx.a], ['b', fx.b]]) {
      const r = t[id];
      if (!r) continue;
      const o2 = other(side);
      r.played++;
      if (fx.winner === side) r.won++; else r.lost++;
      r.linesFor += o.lines[side]; r.linesAgainst += o.lines[o2];
      r.pointsFor += o.points[side]; r.pointsAgainst += o.points[o2];
    }
  }
  return Object.values(t).sort((x, y) => y.won - x.won || (y.linesFor - y.linesAgainst) - (x.linesFor - x.linesAgainst)
    || (y.pointsFor - y.pointsAgainst) - (x.pointsFor - x.pointsAgainst) || seedOf(x.id) - seedOf(y.id));
}

// ---------------------------------------------------------------- rewards
// The plan for a finished battle or tournament; the service applies it.
// ranking: crew ids, winner first. Returns { treasury: {crewId: n},
// money: {playerId: n}, chests: [playerId], cup: crewId }.
export function rewardPlan(ev, ranking, { isCpu = () => false } = {}) {
  const R = ev.kind === 'tournament' ? REWARDS.tournament : REWARDS.battle;
  const treasury = {}, money = {}, chests = new Set();
  const add = (id, n) => { if (n > 0 && !isCpu(id)) money[id] = (money[id] || 0) + n; };
  const winner = ranking[0];
  if (ev.kind === 'tournament') {
    const pool = R.basePerCrew * ranking.length + (ev.pool || 0);
    const [first, second, rest] = R.split;
    ranking.forEach((id, place) => {
      const share = place === 0 ? first : place === 1 ? second : rest / Math.max(1, ranking.length - 2);
      treasury[id] = Math.floor(pool * share);
    });
  } else {
    for (const id of ranking) treasury[id] = id === winner ? R.treasuryWin : R.treasuryLoss;
  }
  const played = new Set();
  for (const fx of ev.fixtures || []) {
    for (const l of fx.lines) {
      const res = l.result;
      if (!res || !res.winner || res.how === 'walkover' || res.how === 'void') continue;
      for (const side of ['a', 'b']) for (const id of l[side]) { played.add(id); add(id, res.winner === side ? R.lineWin : R.lineLoss); }
    }
  }
  const lineupOf = (crewId) => (ev.lineups?.[crewId]?.lines || []).flat();
  for (const id of lineupOf(winner)) if (played.has(id)) { add(id, R.crewWinBonus); if (!isCpu(id)) chests.add(id); }
  return { treasury, money, chests: [...chests], cup: winner };
}

export function duelPlan(ev, winnerSide, { isCpu = () => false } = {}) {
  const money = {};
  const fx = ev.fixtures?.[0];
  const line = fx?.lines?.[0];
  if (!line?.result || line.result.how === 'walkover' || line.result.how === 'void') return { money };
  for (const side of ['a', 'b']) for (const id of line[side]) if (!isCpu(id)) money[id] = side === winnerSide ? REWARDS.duel.win : REWARDS.duel.loss;
  return { money };
}

// Weight toward Level of one crew match.
export function matchWeight({ scheduled = true, doubles = false, allCrew = false } = {}) {
  return (scheduled ? WEIGHT.scheduled : 1) * (doubles && allCrew ? WEIGHT.allCrewFour : 1);
}

// ---------------------------------------------------------------- match spec
const person = (c, human) => ({ id: c.id, name: c.name, look: c.look || null, style: c.style || 'allround', levels: c.levels, human: !!human });
const botOf = (c, ladder) => ({ level: c.levels?.[ladder] ?? 2.5, style: c.style || 'allround', traits: null, gamePlan: null });

// Builds the spec a human plays for one line. The match itself is the
// existing engine; this says who, what format, and how it counts.
// opts: { ev, fixture, line, me, cards (id -> card), names (crewId -> name), isHuman (id -> bool) }
export function lineSpec({ ev, fixture, line, me, cards, names = {}, isHuman = () => false }) {
  const mySide = line.a.includes(me) ? 'a' : line.b.includes(me) ? 'b' : null;
  if (!mySide) return null;
  const oppSide = other(mySide);
  const ladder = ladderOf(line.kind);
  const doubles = line.kind === 'doubles';
  const mine = line[mySide], theirs = line[oppSide];
  const partnerId = mine.find((id) => id !== me) || null;
  const liveOpp = theirs.some((id) => isHuman(id));
  const format = liveOpp ? LIVE_FORMAT : ev.format;
  const allCrew = doubles; // every player in a crew line is a crew member
  const weight = matchWeight({ scheduled: true, doubles, allCrew });
  const myCrew = mySide === 'a' ? fixture.a : fixture.b, oppCrew = mySide === 'a' ? fixture.b : fixture.a;
  const oppLevels = theirs.map((id) => cards[id]?.levels?.[ladder] ?? 2.5);
  const oppLevel = teamLevel(theirs, cards, ladder) ?? 2.5;
  const myLevel = cards[me]?.levels?.[ladder] ?? 2.5;
  const partnerLevel = partnerId ? cards[partnerId]?.levels?.[ladder] ?? 2.5 : null;
  const kind = ev.kind === 'tournament' ? 'tournament-line' : ev.kind === 'duel' ? 'duel' : 'battle-line';
  const near = [person(cards[me], true), ...(partnerId ? [person(cards[partnerId], isHuman(partnerId))] : [])];
  const far = theirs.map((id) => person(cards[id], isHuman(id)));
  const title = ev.kind === 'duel' ? 'Member match' : `${ev.kind === 'tournament' ? 'Crew tournament' : 'Crew battle'} · Line ${line.i + 1} · ${doubles ? 'Doubles' : 'Singles'}`;
  return {
    v: 1,
    key: `${ev.id}:${fixture.id}:${line.i}`,
    mode: 'crew-battle',
    kind,
    title,
    subtitle: ev.kind === 'duel' ? far.map((p) => p.name).join(' / ') : `${names[myCrew] || ''} vs ${names[oppCrew] || ''}`,
    ladder, doubles,
    format: { ...format },
    arena: ARENA_FOR[ev.kind] || 'club',
    humanSide: 'near',
    sides: { near, far },
    bots: {
      far: liveOpp ? [] : theirs.map((id) => botOf(cards[id], ladder)),
      ...(partnerId && !isHuman(partnerId) ? { near1: botOf(cards[partnerId], ladder) } : {}),
    },
    levels: { me: myLevel, partner: partnerLevel, team: teamLevel(mine, cards, ladder), opp: oppLevels, oppTeam: oppLevel },
    flags: { scheduled: true, allCrew, ranked: weight > 0, friendly: false, live: liveOpp || (!!partnerId && isHuman(partnerId)) },
    rewardCtx: {
      mode: 'crew-battle', kind, ladder, doubles, format: { ...format }, scheduled: true, allCrew, weight,
      oppLevel, oppLevels, partnerLevel, oppIds: [...theirs], partnerId, crewId: myCrew, oppCrewId: oppCrew, eventId: ev.id, humanSide: 'near',
    },
    crew: { eventId: ev.id, fixtureId: fixture.id, line: line.i, side: mySide, crewId: myCrew, oppCrewId: oppCrew },
    recordMeta: { mode: 'crew-battle', sides: { near: near.map((p) => ({ id: p.id, name: p.name })), far: far.map((p) => ({ id: p.id, name: p.name })) } },
    window: ev.agreed ? { ...ev.agreed } : null,
  };
}

// A practice or friendly match against computer-run players: same spec shape,
// never ranked. opts: { mode, kind, title, me, partner, opponents (cards), format, arena, perks, extra }
export function friendlySpec({ mode, kind, title, subtitle = '', me, partner = null, opponents, format, arena = 'club', perks = null, rewardMode, extra = {} }) {
  const doubles = opponents.length === 2;
  const ladder = doubles ? 'doubles' : 'singles';
  const near = [person(me, true), ...(partner ? [person(partner, false)] : [])];
  const far = opponents.map((c) => person(c, false));
  const oppIds = opponents.map((c) => c.id);
  const key = `${kind}:${[me.id, partner?.id, ...oppIds].filter(Boolean).join(',')}`;
  return {
    v: 1, key, mode, kind, title, subtitle, ladder, doubles,
    format: { ...format }, arena, humanSide: 'near',
    sides: { near, far },
    bots: { far: opponents.map((c) => botOf(c, ladder)), ...(partner ? { near1: botOf(partner, ladder) } : {}) },
    levels: { me: me.levels?.[ladder] ?? 2.5, partner: partner ? partner.levels?.[ladder] ?? 2.5 : null, opp: opponents.map((c) => c.levels?.[ladder] ?? 2.5) },
    flags: { scheduled: false, allCrew: false, ranked: false, friendly: true, live: false },
    rewardCtx: { mode: rewardMode || mode, kind, ladder, doubles, format: { ...format }, friendly: true, scheduled: false, allCrew: false, weight: 0, oppIds, partnerId: partner?.id || null, perks, humanSide: 'near', ...extra },
    crew: extra.eventId ? { eventId: extra.eventId, practice: true } : null,
    recordMeta: { mode, sides: { near: near.map((p) => ({ id: p.id, name: p.name })), far: far.map((p) => ({ id: p.id, name: p.name })) } },
    window: null,
  };
}

export const clampFormat = (f) => {
  const target = f?.target === 5 ? 5 : 11;
  const bestOf = [1, 3].includes(f?.bestOf) ? f.bestOf : 1;
  return { target, bestOf, winBy: 2 };
};
export const lengthKey = (f) => Object.keys(LENGTHS).find((k) => LENGTHS[k].target === f?.target && LENGTHS[k].bestOf === f?.bestOf) || 'full';
