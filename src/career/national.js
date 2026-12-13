// Career national teams: the Nations Cup. Sixteen nations in four groups of
// four play two group tours (each a round robin in one national window) and
// the four group winners meet in the finals window (semi-finals and a final,
// whose rubbers are best of 5). A tie is five rubbers like a club tie.
//
// The selection committee decides every squad (four men, four women) from
// Level, form and fitness, a week before each window. The athlete can only
// decline availability for a tour; they never leave the squad and cannot ask
// to be picked. National matches are played with Pro controls.
import { NATIONS, NATION_CODES, rngFor, shuffle, isOut, round2, nameOf } from './world.js';
import { CALENDAR, nationalId, weekInfo, absWeek } from './calendar.js';
import { TOUR, playWorldMatch, personOf, npcPlan, historySeason, rankOf, rankingList } from './tour.js';
import { CLUB, pickTeamLineup, tieScore } from './clubs.js';
import * as Life from './life-adapter.js';

export const NATIONAL = {
  SQUAD_MEN: 4,              // the committee names four men ...
  SQUAD_WOMEN: 4,            // ... and four women
  GROUP_SIZE: 4,             // nations per group
  SELECT_FORM: 0.2,          // committee weight of form
  SELECT_RANK_TOP: 20,       // players ranked this high get a little extra
  SELECT_RANK_BONUS: 0.1,    // ... this much
  SHORTLIST: 6,              // the committee watches the best six of each gender
  MATCH_FEE: 400,            // per national rubber played
  WIN_BONUS: 300,            // per rubber won
  CUP_BONUS: 6000,           // for winning the Nations Cup
  STYLE: 'balanced',         // national coaches pick like a balanced club manager
  ANALYST_QUALITY: 0.75,     // national analysts work for every nation
};

const groupOfIndex = (i) => Math.floor(i / NATIONAL.GROUP_SIZE);

export function freshNational(career, season) {
  const rng = rngFor(career.seed, 'cup', season);
  // seeded groups: nations spread by strength
  const order = NATION_CODES.slice().sort((a, b) => NATIONS[b].strength - NATIONS[a].strength || (a < b ? -1 : 1));
  const pots = [0, 1, 2, 3].map((k) => shuffle(rng, order.slice(k * 4, k * 4 + 4)));
  const groups = [0, 1, 2, 3].map((g) => pots.map((pot) => pot[g]));
  const table = {};
  for (const code of NATION_CODES) table[code] = { p: 0, w: 0, l: 0, rf: 0, ra: 0, pts: 0 };
  return { v: 1, season, groups, table, squads: {}, declined: {}, ties: {}, finals: { semis: null, final: null, champion: null }, played: {} };
}

// Committee view of a player of a nation (the human included once they are on its radar).
function committeeScore(career, id, ranks = null) {
  const p = personOf(career, id);
  if (!p) return -99;
  let s = p.level + NATIONAL.SELECT_FORM * (id === 'me' ? (career.me.form || 0) : p.form);
  const r = ranks ? ranks.get(id) || null : rankOf(career, id, 'singles').rank;
  if (r && r <= NATIONAL.SELECT_RANK_TOP) s += NATIONAL.SELECT_RANK_BONUS;
  return s;
}

// The committee's ranking of a nation's players of one gender (for the
// shortlist reveal and for selection).
export function nationPool(career, code, gender, { withHuman = true } = {}) {
  const ids = Object.values(career.world.players).filter((p) => p.nation === code && p.gender === gender).map((p) => p.id);
  if (withHuman && career.me.nation === code && career.me.gender === gender) ids.push('me');
  // the singles ranking built once for the pool (it was rebuilt for every player: most of a week's time)
  const ranks = new Map(rankingList(career, 'singles').map((r, i) => [r.id, i + 1]));
  return ids.map((id) => ({ id, score: committeeScore(career, id, ranks) })).sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
}

// Where the athlete stands with the committee: index in the nation's pool (0 = best).
export function humanStanding(career) {
  const pool = nationPool(career, career.me.nation, career.me.gender);
  return pool.findIndex((x) => x.id === 'me');
}

// The committee names every squad for a window. The human is considered only
// once the national system is part of their career (considerHuman), only if
// fit enough, and not when they declined this tour.
export function selectSquads(career, window, considerHuman) {
  const N = career.national;
  const key = `w${window}`;
  const squads = {};
  const declined = !!N.declined[key];
  const cert = considerHuman ? Life.assess(career).certificate : 'unfit';
  for (const code of NATION_CODES) {
    squads[code] = { m: [], f: [] };
    for (const g of ['m', 'f']) {
      const pool = nationPool(career, code, g, { withHuman: considerHuman }).filter(({ id }) => {
        if (id === 'me') return !declined && cert !== 'unfit';
        return !isOut(personOf(career, id));
      });
      squads[code][g] = pool.slice(0, g === 'm' ? NATIONAL.SQUAD_MEN : NATIONAL.SQUAD_WOMEN).map((x) => x.id);
    }
  }
  N.squads[key] = squads;
  const mine = squads[career.me.nation][career.me.gender].includes('me');
  return { selected: mine, declined, cert };
}

// The athlete says they are not available for this tour. Allowed only while
// selected (or about to be) and before the window's ties start.
export function declineTour(career, window) {
  const N = career.national;
  const key = `w${window}`;
  if (N.played[key]) return { ok: false, reason: 'started', message: 'This tour has already started.' };
  if (N.declined[key]) return { ok: false, reason: 'declined', message: 'You have already told the committee you are not available.' };
  N.declined[key] = true;
  const sq = N.squads[key]?.[career.me.nation];
  if (sq) {
    const g = career.me.gender;
    if (sq[g].includes('me')) {
      // the next player in line takes the place
      const next = nationPool(career, career.me.nation, g, { withHuman: false }).find(({ id }) => !sq[g].includes(id) && !isOut(personOf(career, id)));
      sq[g] = sq[g].filter((id) => id !== 'me');
      if (next) sq[g].push(next.id);
    }
  }
  return { ok: true };
}

// Round-robin pairs within a group of four, three rounds.
function groupRounds(group, reverse) {
  const [a, b, c, d] = group;
  const rounds = [[[a, d], [b, c]], [[a, c], [d, b]], [[a, b], [c, d]]];
  return reverse ? rounds.map((r) => r.map(([h, w]) => [w, h])) : rounds;
}

function newTie(career, id, home, away, stage, squads, rng) {
  const team = (code) => {
    const s = squads[code];
    return { squad: [...s.m, ...s.f], style: NATIONAL.STYLE, managerId: career.world.nations[code].staff.coach, favourite: null, national: true };
  };
  const big = stage !== 'group';
  const h = pickTeamLineup(career, team(home).squad, team(home), big, rng);
  const a = pickTeamLineup(career, team(away).squad, team(away), big, rng);
  const tie = { id, home, away, stage, rubbers: [], done: false, winner: null, call: h.call || a.call || null };
  for (const cat of CLUB.RUBBERS) tie.rubbers.push({ id: `${id}:${cat}`, cat, home: h.lineup[cat], away: a.lineup[cat], w: null, games: null, ret: null, wo: false });
  return tie;
}

// Start a national window: the ties of the tour (all rounds of the week).
export function startNationalWeek(career) {
  const info = weekInfo(career.week);
  const N = career.national;
  if (info.national === null || !N) return [];
  const key = `w${info.national}`;
  const squads = N.squads[key];
  if (!squads) return [];
  N.played[key] = true;
  N.ties = {};
  const rng = rngFor(career.seed, 'natlineups', career.week);
  const rid = nationalId(info.season, info.national);
  if (info.national < 2) {
    N.groups.forEach((group) => {
      groupRounds(group, info.national === 1).forEach((pairs, r) => {
        for (const [home, away] of pairs) {
          const id = `${rid}:r${r + 1}:${home}-${away}`;
          N.ties[id] = newTie(career, id, home, away, 'group', squads, rng);
          N.ties[id].round = r;
        }
      });
    });
  } else {
    const winners = N.groups.map((g) => g.slice().sort((x, y) => N.table[y].pts - N.table[x].pts || (N.table[y].rf - N.table[y].ra) - (N.table[x].rf - N.table[x].ra) || (x < y ? -1 : 1))[0]);
    N.finals.semis = [[winners[0], winners[3]], [winners[1], winners[2]]];
    N.finals.semis.forEach(([home, away], i) => {
      const id = `${rid}:sf${i + 1}:${home}-${away}`;
      N.ties[id] = newTie(career, id, home, away, 'semi', squads, rng);
      N.ties[id].round = 0;
    });
  }
  return Object.values(N.ties).filter((t) => [t.home, t.away].includes(career.me.nation));
}

export const natTieHasHuman = (tie) => tie.rubbers.some((r) => r.home?.includes('me') || r.away?.includes('me'));

// The human's next national rubber this week (earlier rounds first).
export function humanNationalRubber(career) {
  const ties = Object.values(career.national?.ties || {}).sort((a, b) => a.round - b.round || (a.id < b.id ? -1 : 1));
  for (const tie of ties) {
    for (const [i, r] of tie.rubbers.entries()) {
      if (r.w) continue;
      if (r.home?.includes('me') || r.away?.includes('me')) return { tie, rubber: r, index: i, side: r.home.includes('me') ? 'home' : 'away' };
    }
  }
  return null;
}

const format = (stage) => (stage === 'final' ? TOUR.FINAL_FORMAT : TOUR.FORMAT);

export function simNationalRubbers(career, tie, upTo = CLUB.RUBBERS.length) {
  for (let i = 0; i < Math.min(upTo, tie.rubbers.length); i++) {
    const r = tie.rubbers[i];
    if (r.w || r.home?.includes('me') || r.away?.includes('me')) continue;
    if (!r.home || !r.away) { r.w = r.home ? 'home' : 'away'; r.wo = true; continue; }
    const prng = rngFor(career.seed, 'natplan', r.id);
    const plans = { a: npcPlan(career, r.away, prng, NATIONAL.ANALYST_QUALITY), b: npcPlan(career, r.home, prng, NATIONAL.ANALYST_QUALITY) };
    const res = playWorldMatch(career, { id: r.id, kind: 'national', format: format(tie.stage), a: r.home, b: r.away, plans });
    r.w = res.winner === 'a' ? 'home' : 'away';
    r.games = res.games;
    r.ret = res.retired;
  }
}

export function applyHumanNationalRubber(career, ctx, { won, games, retired = null, walkover = false }) {
  const tie = career.national.ties[ctx.tieId];
  const r = tie?.rubbers.find((x) => x.id === ctx.rubberId);
  if (!r || r.w) return { ok: false, reason: 'stale', message: 'That rubber has already been decided.' };
  const mine = r.home.includes('me') ? 'home' : 'away';
  r.w = won ? mine : (mine === 'home' ? 'away' : 'home');
  r.games = games;
  r.ret = retired;
  r.wo = walkover;
  simNationalRubbers(career, tie);
  if (!walkover) {
    career.me.caps = (career.me.caps || 0) + (r.capCounted ? 0 : 1);
    r.capCounted = true;
  }
  const pay = walkover ? 0 : NATIONAL.MATCH_FEE + (won ? NATIONAL.WIN_BONUS : 0);
  return { ok: true, pay, score: tieScore(tie) };
}

// Finish the window's ties; in the finals window the final is made and played
// after the semi-finals. Returns lines and whether a final is now waiting.
export function finishNationalTies(career, { onlyRound = null } = {}) {
  const N = career.national;
  const lines = [];
  for (const tie of Object.values(N.ties)) {
    if (tie.done || (onlyRound !== null && tie.round !== onlyRound)) continue;
    for (const r of tie.rubbers) if (!r.w && (r.home?.includes('me') || r.away?.includes('me'))) { r.w = r.home.includes('me') ? 'away' : 'home'; r.wo = true; }
    simNationalRubbers(career, tie);
    const sc = tieScore(tie);
    tie.winner = sc.home > sc.away ? tie.home : tie.away;
    tie.done = true;
    if (tie.stage === 'group') {
      for (const [side, code] of [['home', tie.home], ['away', tie.away]]) {
        const t = N.table[code];
        const other = side === 'home' ? 'away' : 'home';
        t.p++;
        if (tie.winner === code) { t.w++; t.pts += 2; } else t.l++;
        t.rf += sc[side]; t.ra += sc[other];
      }
    } else if (tie.stage === 'final') {
      N.finals.champion = tie.winner;
      career.world.nations[tie.winner].cup.won++;
      historySeason(career, N.season).cup = tie.winner;
    }
    lines.push({ tie: tie.id, home: tie.home, away: tie.away, score: sc, winner: tie.winner, stage: tie.stage, human: natTieHasHuman(tie) });
  }
  return lines;
}

// After both semi-finals, the final joins the week.
export function makeCupFinal(career) {
  const N = career.national;
  const semis = Object.values(N.ties).filter((t) => t.stage === 'semi');
  if (semis.length < 2 || !semis.every((t) => t.done) || N.finals.final) return null;
  const info = weekInfo(career.week);
  const [home, away] = semis.map((t) => t.winner);
  N.finals.final = [home, away];
  const id = `${nationalId(info.season, 2)}:f:${home}-${away}`;
  const rng = rngFor(career.seed, 'natfinal', career.week);
  N.ties[id] = newTie(career, id, home, away, 'final', N.squads.w2, rng);
  N.ties[id].round = 1;
  return N.ties[id];
}

// What the athlete sees of the national team (once it is part of their career).
export function nationalView(career) {
  const N = career.national;
  if (!N) return null;
  const code = career.me.nation;
  const info = weekInfo(career.week);
  const next = CALENDAR.NATIONAL_WEEKS.map((wk, i) => ({ window: i, week: absWeek(info.season, wk) })).find((x) => x.week >= career.week) || null;
  const key = next ? `w${next.window}` : null;
  return {
    nation: code, name: NATIONS[code].name, caps: career.me.caps || 0,
    selected: !!(key && N.squads[key]?.[code]?.[career.me.gender]?.includes('me')),
    declined: !!(key && N.declined[key]), nextWindow: next,
    table: N.groups.map((g) => g.map((c) => ({ code: c, name: NATIONS[c].name, ...N.table[c] }))),
    champion: N.finals.champion ? NATIONS[N.finals.champion].name : null,
    committee: nameOf(career.world, career.world.nations[code].staff.chair),
  };
}

export { round2, CALENDAR };
