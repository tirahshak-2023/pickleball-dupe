// The circuit (career progression, design 2026-12-12 §9.7–9.8, §10, §10.1): local tournaments every three weeks
// (8 players, one game to 11, small fees and prizes) and regional tournaments every six (16 players, best of 3),
// with a regional ranking over the last year. Your coach enters you at first; after your first title you enter
// yourself. The regional field is a pool of real players (world.players), so the people you meet come back.
//
// The athlete's own matches are played for real (index.js pendingMatch → buildSpec). Matches between computer
// players are decided from their Levels with a seeded roll (cheap, so a whole regional field costs nothing).
// Pure: no DOM, no clock, no Math.random.
import { rngFor, makePlayer } from './world.js';
import { bracketOrder } from './tour.js';

export const CIRCUIT = {
  LOCAL_EVERY: 3,          // a local tournament every three weeks ...
  REGIONAL_EVERY: 6,       // ... and a regional every six (never in the same week)
  POOL: 40,                // players in your region
  RANK_WEEKS: 52,          // the regional ranking counts the last year
  AHEAD: 7,                // weeks of the calendar shown ahead
  local: {
    size: 8, fee: 25, travel: 0, format: { target: 11, bestOf: 1, winBy: 2 },
    prize: { W: 300, F: 150, SF: 75, QF: 0 }, points: { W: 100, F: 60, SF: 35, QF: 15 },
  },
  regional: {
    size: 16, fee: 50, travel: 40, format: { target: 11, bestOf: 3, winBy: 2 },
    prize: { W: 800, F: 400, SF: 200, QF: 60, R16: 0 }, points: { W: 400, F: 240, SF: 140, QF: 70, R16: 25 },
  },
  // the National Championship (design §9.11): once a season, by invitation, the best of your nation (nationals.js
  // makes the event and its field; the draw and the matches are the circuit's)
  nc: {
    size: 32, fee: 100, travel: 60, format: { target: 11, bestOf: 3, winBy: 2 },
    prize: { W: 5000, F: 2500, SF: 1200, QF: 600, R16: 250, R32: 100 }, points: {},
  },
  SPREAD: 2.4,             // how strongly a Level gap decides a computer match
};

const REGIONS = ['North', 'South', 'East', 'West', 'Central', 'Coastal', 'Valley', 'Lakes'];
const SEASON_WORDS = ['Winter', 'Spring', 'Summer', 'Autumn'];
const STAGE_OF = { 32: 'R32', 16: 'R16', 8: 'QF', 4: 'SF', 2: 'F' };
export const STAGE_WORDS = { R32: 'the first round', R16: 'the last 16', QF: 'the quarter-finals', SF: 'the semi-finals', F: 'the final', W: 'the title' };
export const stageOfRound = (draw, r) => STAGE_OF[draw.size / 2 ** r] || 'R16';
const ORDER = ['R32', 'R16', 'QF', 'SF', 'F', 'W']; // the National Championship's ranks: SF = 3 (gates 15, 16)
export const stageRankOf = (s) => ORDER.indexOf(s);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const round2 = (x) => Math.round(x * 100) / 100;

export const onCircuit = (career) => !!career.circuit;
export const regionName = (career) => career.circuit?.region || 'your region';

// ---------------------------------------------------------------- joining the circuit
// The coach puts your name down (gate 7): the region, its players (your academy mates among them), and the calendar.
export function joinCircuit(career) {
  if (career.circuit) return career.circuit;
  const r = rngFor(career.seed, 'circuit');
  // the region is made around a new player's Level (a Level that jumped after a few early wins would make it too strong)
  const me = career.me, lv = clamp(me.level || 2.5, 2.3, 3.0);
  const pool = [];
  const mates = (career.student?.mates || []).filter((id) => career.world.players[id]);
  pool.push(...mates);
  for (let i = pool.length; i < CIRCUIT.POOL; i++) {
    // most of the region plays about your Level; a few are much better, a few are just starting
    const u = r();
    const level = round2(clamp(lv - 0.4 + Math.pow(u, 1.6) * 1.15 + (r() - 0.5) * 0.2, 2.4, 4.1));
    const p = makePlayer(career.world, r, { nation: me.nation, gender: me.gender, level, age: Math.round(17 + r() * 16) });
    p.regional = true;
    p.potential = Math.min(p.potential ?? level, round2(level + 0.35)); // a local amateur levels off: most never get far past where they are
    pool.push(p.id);
  }
  career.circuit = {
    start: career.week, region: REGIONS[Math.floor(r() * REGIONS.length)], pool, events: {}, points: {},
    results: [], titles: { local: 0, regional: 0 }, finals: { local: 0, regional: 0 }, played: { local: 0, regional: 0 },
    selfEntry: false, earlyExits: 0, entered: {}, bestRank: 0, lastRank: 0,
  };
  // last year's results, so the ranking has a shape on day one (you start with nothing)
  const C = career.circuit;
  for (const id of pool) {
    const p = career.world.players[id];
    const base = Math.max(0, (p.level - 2.6) * 220 + r() * 120);
    if (base > 20) C.points[id] = [[career.week - 8 - Math.floor(r() * 30), Math.round(base)]];
  }
  ensureCalendar(career);
  return C;
}

// The weeks of local and regional tournaments: local in weeks start+1, +4, +7 ..., regional in start+3, +9, +15 ...
export function kindOfWeek(career, week) {
  const C = career.circuit;
  if (!C || week <= C.start) return null;
  const k = week - C.start;
  if (k % CIRCUIT.LOCAL_EVERY === 1) return 'local';
  if (k % CIRCUIT.REGIONAL_EVERY === 3) return 'regional';
  return null;
}
const evId = (kind, week) => `${kind === 'local' ? 'loc' : 'reg'}-${week}`;
function eventName(career, kind, week) {
  const season = SEASON_WORDS[Math.floor(((week % 48) + 48) % 48 / 12)];
  return kind === 'local' ? `${season} local tournament` : `${career.circuit.region} regional`;
}
export function ensureCalendar(career) {
  const C = career.circuit;
  if (!C) return;
  for (let w = career.week; w <= career.week + CIRCUIT.AHEAD; w++) {
    const kind = kindOfWeek(career, w);
    if (!kind) continue;
    const id = evId(kind, w);
    if (!C.events[id]) C.events[id] = { id, kind, week: w, name: eventName(career, kind, w), status: 'upcoming', draw: null, me: null };
  }
  for (const [id, e] of Object.entries(C.events)) if (e.status === 'done' && e.week < career.week - 12) delete C.events[id];
}
export const eventsOfWeek = (career, week = career.week) => Object.values(career.circuit?.events || {}).filter((e) => e.week === week);
export const upcoming = (career) => Object.values(career.circuit?.events || {}).filter((e) => e.status !== 'done' && e.week >= career.week).sort((a, b) => a.week - b.week);

// ---------------------------------------------------------------- entering
// Can this event be entered by you now? regionalOpen: the regional system is open (the letter came).
export function canEnter(career, ev, { regionalOpen = false, coach = false } = {}) {
  const C = career.circuit;
  if (!C || !ev) return { ok: false, reason: 'none', message: 'That tournament is not on your calendar.' };
  if (ev.status !== 'upcoming' || ev.week < career.week) return { ok: false, reason: 'closed', message: 'Entries for that tournament have closed.' };
  if (ev.week === career.week && career.wk?.locked) return { ok: false, reason: 'closed', message: 'Entries closed when the week started.' };
  if (C.entered[ev.id]) return { ok: false, reason: 'entered', message: 'You are already entered.' };
  if (Object.keys(C.entered).some((id) => id !== ev.id && C.events[id]?.week === ev.week)) return { ok: false, reason: 'clash', message: 'You are already playing a tournament that week.' };
  if (ev.kind === 'nc' && !ev.invited) return { ok: false, reason: 'invite', message: 'The National Championship is by invitation.' };
  if (ev.kind === 'regional' && !regionalOpen) return { ok: false, reason: 'locked', message: 'That tournament is not open to you.' };
  if (ev.kind === 'local' && !C.selfEntry && !coach) return { ok: false, reason: 'coach', message: 'Your coach enters you in local tournaments for now.' };
  return { ok: true };
}
export const costOf = (ev) => CIRCUIT[ev.kind].fee + CIRCUIT[ev.kind].travel;
export function enter(career, evIdOrEv, api, opts = {}) {
  const ev = typeof evIdOrEv === 'string' ? career.circuit?.events[evIdOrEv] : evIdOrEv;
  const ok = canEnter(career, ev, opts);
  if (!ok.ok) return ok;
  const P = CIRCUIT[ev.kind];
  const r = api.spend(P.fee, `Entry: ${ev.name}`);
  if (!r.ok) return r;
  if (P.travel) api.spendUpTo(P.travel, `Travel: ${ev.name}`);
  career.circuit.entered[ev.id] = career.week;
  return { ok: true, event: ev };
}
export function withdraw(career, id, api) {
  const C = career.circuit, ev = C?.events[id];
  if (!ev || !C.entered[id]) return { ok: false, reason: 'none', message: 'You are not entered.' };
  if (ev.draw) return { ok: false, reason: 'closed', message: 'The draw is made. Withdraw from the match instead.' };
  delete C.entered[id];
  api.earn(CIRCUIT[ev.kind].fee, `Entry refund: ${ev.name}`);
  return { ok: true };
}
export const enteredIn = (career, week = career.week) => eventsOfWeek(career, week).find((e) => career.circuit.entered[e.id]) || null;
// The coach enters you in every local tournament until you enter yourself (design §9.7).
export function coachEntries(career, api) {
  const C = career.circuit;
  if (!C || C.selfEntry) return [];
  // a coach does not enter a player who is hurt (a moderate or worse injury still in its return)
  if ((career.body?.injuries || []).some((i) => i.stage < 6 && (i.grade === 'moderate' || i.grade === 'severe'))) return [];
  const out = [];
  for (const ev of upcoming(career)) {
    if (ev.kind !== 'local' || C.entered[ev.id] || ev.week > career.week + 1) continue;
    const r = enter(career, ev, api, { coach: true });
    if (r.ok) out.push(ev.id);
  }
  return out;
}

// ---------------------------------------------------------------- the ranking
export function pointsOf(career, id) {
  const C = career.circuit;
  return (C?.points[id] || []).filter(([w]) => w > career.week - CIRCUIT.RANK_WEEKS).reduce((s, [, p]) => s + p, 0);
}
export function ranking(career) {
  const C = career.circuit;
  if (!C) return [];
  const ids = [...C.pool, 'me'];
  return ids.map((id) => ({ id, points: pointsOf(career, id) })).filter((x) => x.points > 0 || x.id === 'me')
    .sort((a, b) => b.points - a.points || (a.id === 'me' ? 1 : b.id === 'me' ? -1 : 0)).map((x, i) => ({ ...x, rank: i + 1 }));
}
export function myRank(career) {
  const list = ranking(career);
  const me = list.find((x) => x.id === 'me');
  return me && me.points > 0 ? me.rank : 0;
}
function addPoints(career, id, pts) {
  if (!pts) return;
  const C = career.circuit;
  (C.points[id] = C.points[id] || []).push([career.week, pts]);
  C.points[id] = C.points[id].filter(([w]) => w > career.week - CIRCUIT.RANK_WEEKS);
}

// ---------------------------------------------------------------- the draw
const levelOf = (career, id) => (id === 'me' ? career.me.level : career.world.players[id]?.level || 2.5);
function makeDraw(career, ev) {
  const C = career.circuit, P = CIRCUIT[ev.kind];
  const r = rngFor(career.seed, 'circuit-draw', ev.id);
  const mine = !!C.entered[ev.id];
  const lv = career.me.level;
  // who enters: the local tournament draws players near your Level; the regional draws the best of the region
  const fit = (ev.field || C.pool).filter((id) => { const p = career.world.players[id]; return p && !p.retired && !(p.injuries || []).some((i) => i.weeks > 0 && i.grade !== 'niggle'); });
  const scored = fit.filter((id) => id !== 'me').map((id) => ({ id, s: ev.kind === 'local' ? -Math.abs(levelOf(career, id) - lv) + r() * 0.8 : pointsOf(career, id) / 300 + levelOf(career, id) + r() * 0.9 }));
  scored.sort((a, b) => b.s - a.s);
  const need = P.size - (mine ? 1 : 0);
  const field = scored.slice(0, need).map((x) => x.id);
  if (mine) field.push('me');
  // seeds by ranking points, then Level
  field.sort((a, b) => pointsOf(career, b) - pointsOf(career, a) || levelOf(career, b) - levelOf(career, a));
  // the top quarter is seeded; the rest are drawn into the open slots
  const seeds = P.size / 4;
  const rest = field.slice(seeds);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  const ordered = [...field.slice(0, seeds), ...rest];
  const entrants = ordered.map((id, i) => ({ id, seed: i < seeds ? i + 1 : null }));
  const slots = bracketOrder(P.size).map((v) => (v <= entrants.length ? v - 1 : -1));
  const rounds = [];
  for (let n = P.size / 2, k = 0; n >= 1; n /= 2, k++) rounds.push(Array.from({ length: n }, (_, j) => ({ id: `${ev.id}:r${k + 1}m${j + 1}`, a: k === 0 ? slots[2 * j] : null, b: k === 0 ? slots[2 * j + 1] : null, w: null, games: null })));
  ev.draw = { size: P.size, entrants, rounds, champion: null };
  ev.status = 'live';
  ev.me = mine ? { out: null, stage: null } : null;
  return ev.draw;
}
const winnerOf = (m) => (m.w === 'a' ? m.a : m.w === 'b' ? m.b : null);
const loserOf = (m) => (m.w === 'a' ? m.b : m.w === 'b' ? m.a : null);
function fill(draw, k) {
  const next = draw.rounds[k + 1];
  if (!next) return;
  draw.rounds[k].forEach((m, j) => {
    const w = winnerOf(m);
    if (w === null) return;
    const t = next[Math.floor(j / 2)];
    if (j % 2 === 0) t.a = w; else t.b = w;
  });
}
const meIndex = (draw) => draw.entrants.findIndex((e) => e.id === 'me');
// A computer match: decided from the Levels with a seeded roll; the score looks like one.
function simOne(career, ev, m, k) {
  const draw = ev.draw;
  if (m.w || m.a === null || m.b === null) return;
  if (m.a < 0) { m.w = 'b'; m.bye = true; return; }
  if (m.b < 0) { m.w = 'a'; m.bye = true; return; }
  const A = draw.entrants[m.a], B = draw.entrants[m.b];
  if (A.id === 'me' || B.id === 'me') return;
  const r = rngFor(career.seed, 'circuit-match', m.id);
  const pa = 1 / (1 + Math.exp(-(levelOf(career, A.id) - levelOf(career, B.id)) * CIRCUIT.SPREAD * 1.6));
  const games = [];
  const bo = CIRCUIT[ev.kind].format.bestOf;
  let wa = 0, wb = 0;
  while (wa < Math.ceil(bo / 2) && wb < Math.ceil(bo / 2)) {
    const aw = r() < pa;
    const lose = Math.floor(r() * 10);
    games.push(aw ? [11, lose] : [lose, 11]);
    if (aw) wa++; else wb++;
  }
  m.w = wa > wb ? 'a' : 'b';
  m.games = games;
  for (const [id, won] of [[A.id, m.w === 'a'], [B.id, m.w === 'b']]) {
    const p = career.world.players[id];
    if (p) { if (won) p.wins = (p.wins || 0) + 1; else p.losses = (p.losses || 0) + 1; }
  }
  void k;
}
function simRound(career, ev, k) {
  for (const m of ev.draw.rounds[k]) simOne(career, ev, m, k);
  fill(ev.draw, k);
}

// Draws are made when the week starts (index.js beginWeek / lock). Returns the events made live.
export function startWeek(career) {
  const C = career.circuit;
  if (!C) return [];
  ensureCalendar(career);
  const out = [];
  for (const ev of eventsOfWeek(career)) {
    if (ev.status !== 'upcoming') continue;
    makeDraw(career, ev);
    out.push(ev);
  }
  return out;
}

// Your next match in this week's tournament, playing earlier computer matches as needed.
export function humanMatch(career) {
  const C = career.circuit;
  if (!C) return null;
  for (const ev of eventsOfWeek(career)) {
    if (!ev.draw || ev.status === 'done' || !C.entered[ev.id]) continue;
    const draw = ev.draw, h = meIndex(draw);
    if (h < 0) continue;
    for (let k = 0; k < draw.rounds.length; k++) {
      let m = draw.rounds[k].find((x) => x.a === h || x.b === h);
      if (!m && k > 0) { simRound(career, ev, k - 1); m = draw.rounds[k].find((x) => x.a === h || x.b === h); }
      if (!m) break;
      if (m.w) { if (winnerOf(m) !== h) break; continue; }
      if (m.a === null || m.b === null) { simRound(career, ev, k - 1); if (m.a === null || m.b === null) break; }
      if (m.a < 0 || m.b < 0) { m.w = m.a === h ? 'a' : 'b'; m.bye = true; fill(draw, k); continue; }
      const side = m.a === h ? 'a' : 'b';
      const opp = draw.entrants[side === 'a' ? m.b : m.a];
      return { ev, round: k, match: m, side, opponent: opp.id, oppSeed: opp.seed, mySeed: draw.entrants[h].seed, rounds: draw.rounds.length, final: k === draw.rounds.length - 1, stage: stageOfRound(draw, k) };
    }
  }
  return null;
}

function award(career, ev, idx, stage) {
  const e = ev.draw.entrants[idx];
  if (!e || e.awarded) return null;
  e.awarded = true;
  const P = CIRCUIT[ev.kind];
  const prize = P.prize[stage] || 0, pts = P.points[stage] || 0;
  addPoints(career, e.id, pts);
  const p = career.world.players[e.id];
  if (p && e.id !== 'me') { p.prize = (p.prize || 0) + prize; if (stage === 'W') p.titles = (p.titles || 0) + 1; }
  return { id: e.id, stage, prize, points: pts };
}

// A played match of yours. Returns { eliminated, champion, stage, award } (the prize is paid by the caller).
export function applyHuman(career, ctx, { won, games }) {
  const ev = career.circuit.events[ctx.evId];
  const draw = ev?.draw;
  const m = draw?.rounds[ctx.round]?.find((x) => x.id === ctx.matchId);
  if (!m || m.w) return { ok: false, reason: 'stale', message: 'That match has already been decided.' };
  m.w = won ? ctx.side : ctx.side === 'a' ? 'b' : 'a';
  m.games = games;
  const h = meIndex(draw), stage = stageOfRound(draw, ctx.round), final = ctx.round === draw.rounds.length - 1;
  const out = { ok: true, eliminated: false, champion: false, stage, award: null, final, kind: ev.kind, event: ev.name, opponent: draw.entrants[ctx.side === 'a' ? m.b : m.a]?.id };
  if (!won) {
    out.eliminated = true;
    out.award = award(career, ev, h, stage);
    ev.me = { out: stage, stage };
  } else if (final) {
    out.champion = true;
    out.award = award(career, ev, h, 'W');
    const l = loserOf(m); if (l !== null && l >= 0) award(career, ev, l, 'F');
    draw.champion = h;
    ev.me = { out: null, stage: 'W' };
  } else ev.me = { out: null, stage: stageOfRound(draw, ctx.round + 1) };
  simRound(career, ev, ctx.round);
  const C = career.circuit;
  if (out.award) noteResult(career, ev, out.award.stage);
  if (!won && ctx.round === 0) C.earlyExits++; else if (won && ctx.round >= 1) C.earlyExits = 0;
  void C;
  return out;
}
function noteResult(career, ev, stage) {
  const C = career.circuit;
  C.played[ev.kind] = (C.played[ev.kind] || 0) + 1;
  if (stage === 'W') C.titles[ev.kind] = (C.titles[ev.kind] || 0) + 1;
  if (stage === 'W' || stage === 'F') C.finals[ev.kind] = (C.finals[ev.kind] || 0) + 1;
  if (ev.kind === 'nc') {
    // the National Championship's record (gates 15 and 16 read the best round)
    const N = career.nc || (career.nc = { best: -1, titles: 0, played: 0, seasons: {} });
    N.played++; N.best = Math.max(N.best, stageRankOf(stage)); if (stage === 'W') N.titles++;
    N.last = { week: ev.week, stage };
    const s = N.seasons[ev.season]; if (s) s.stage = stage;
  }
  C.results.push({ id: ev.id, kind: ev.kind, name: ev.name, week: ev.week, stage });
  if (C.results.length > 40) C.results.shift();
}

// The week ends: every live tournament is played out (a match of yours still to play is a walkover), the field gets
// its points and prizes, the ranking moves. Returns lines for the week report and what you are owed.
export function finishWeek(career) {
  const C = career.circuit;
  if (!C) return { lines: [], mine: [] };
  const lines = [], mine = [];
  for (const ev of eventsOfWeek(career)) {
    if (ev.status === 'upcoming' && !ev.draw) makeDraw(career, ev);
    if (!ev.draw || ev.status === 'done') continue;
    const draw = ev.draw, h = meIndex(draw);
    for (let k = 0; k < draw.rounds.length; k++) {
      for (const m of draw.rounds[k]) {
        if (m.w || m.a === null || m.b === null) continue;
        if ((m.a === h || m.b === h) && h >= 0) { m.w = m.a === h ? 'b' : 'a'; m.wo = true; ev.me = { out: stageOfRound(draw, k), stage: stageOfRound(draw, k), walkover: true }; }
      }
      simRound(career, ev, k);
    }
    const final = draw.rounds[draw.rounds.length - 1][0];
    draw.champion = winnerOf(final);
    draw.rounds.forEach((round, k) => { for (const m of round) { const l = loserOf(m); if (l !== null && l >= 0 && !m.bye) { const a = award(career, ev, l, stageOfRound(draw, k)); if (a && a.id === 'me' && ev.me?.walkover) mine.push(a); } } });
    if (draw.champion !== null && draw.champion >= 0) award(career, ev, draw.champion, 'W');
    ev.status = 'done';
    const champ = draw.entrants[draw.champion];
    if (champ) lines.push({ event: ev.id, name: ev.name, kind: ev.kind, champion: champ.id });
  }
  const rk = myRank(career);
  C.lastRank = rk;
  if (rk && (!C.bestRank || rk < C.bestRank)) C.bestRank = rk;
  ensureCalendar(career);
  return { lines, mine };
}

// ---------------------------------------------------------------- what the screens show (no hidden number)
export function view(career, { regionalOpen = false } = {}) {
  const C = career.circuit;
  if (!C) return null;
  const nm = (id) => (id === 'me' ? career.me.name : career.world.players[id]?.name || '');
  const list = upcoming(career).filter((e) => e.kind === 'local' || e.kind === 'nc' || regionalOpen).slice(0, 4).map((e) => {
    const can = canEnter(career, e, { regionalOpen });
    return {
      id: e.id, kind: e.kind, name: e.name, week: e.week, inWeeks: e.week - career.week, entered: !!C.entered[e.id], live: e.status === 'live',
      cost: costOf(e), format: e.kind === 'local' ? 'one game to 11' : 'best of 3', size: CIRCUIT[e.kind].size, invited: !!e.invited,
      canEnter: can.ok, why: can.ok ? null : can.message, reason: can.ok ? null : can.reason, byCoach: e.kind === 'local' && !C.selfEntry,
      prize: CIRCUIT[e.kind].prize.W,
    };
  });
  const rk = regionalOpen ? ranking(career) : [];
  const me = rk.find((x) => x.id === 'me');
  const around = me ? rk.filter((x) => Math.abs(x.rank - me.rank) <= 2 || x.rank <= 3) : [];
  return {
    region: C.region, events: list, selfEntry: C.selfEntry,
    results: C.results.slice(-5).reverse().map((x) => ({ name: x.name, kind: x.kind, stage: x.stage, words: x.stage === 'W' ? 'Champion' : x.stage === 'F' ? 'Runner-up' : `Out in ${STAGE_WORDS[x.stage]}` })),
    titles: { ...C.titles },
    ranking: regionalOpen && me ? { rank: me.points > 0 ? me.rank : null, points: me.points, of: rk.length, rows: around.map((x) => ({ rank: x.rank, name: nm(x.id), points: x.points, me: x.id === 'me' })) } : null,
  };
}
// The draw of a live tournament as a board (check-in, the ceremony).
export function drawBoard(career, ev) {
  if (!ev?.draw) return null;
  const nm = (id) => (id === 'me' ? career.me.name : career.world.players[id]?.name || '');
  return { name: ev.name, rounds: ev.draw.rounds.map((round, k) => ({ stage: stageOfRound(ev.draw, k), matches: round.map((m) => ({ a: m.a >= 0 && m.a !== null ? nm(ev.draw.entrants[m.a].id) : m.a === -1 ? 'Bye' : '', b: m.b >= 0 && m.b !== null ? nm(ev.draw.entrants[m.b].id) : m.b === -1 ? 'Bye' : '', w: m.w, me: [m.a, m.b].includes(meIndex(ev.draw)) })) })) };
}
