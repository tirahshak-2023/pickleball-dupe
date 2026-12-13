// Career clubs and leagues: three regional leagues (no domestic layer), each
// with a Premier and a Challenger division of six clubs. A season is a double
// round robin of team ties (men's and women's singles, men's and women's
// doubles, mixed: five rubbers, best of 3; the final's rubbers best of 5),
// then semi-finals and a final for the top four. The Challenger winner goes
// up and the bottom Premier club goes down.
//
// Management picks every lineup from Level, form, the relationship and the
// hidden draw, and has the final say on an injured player: the physio's
// certificate is the advice, and overruling it (or being overruled) is
// recorded as a cause in the relationship. The human's rubber is played for
// real (auto movement allowed); the rest are simulated.
import { WORLD, rngFor, round2, clamp, pick, weeklyPay, nameOf, isOut, DIVISION_NAMES, LEAGUE_REGIONS } from './world.js';
import { CALENDAR, leagueRoundId, playoffId, weekInfo } from './calendar.js';
import { TOUR, playWorldMatch, personOf, npcPlan, historySeason } from './tour.js';
import * as Life from './life-adapter.js';

export const CLUB = {
  RUBBERS: ['MS', 'WS', 'MD', 'WD', 'XD'],  // the five rubbers of a tie, in playing order
  TIE_POINTS: 2,              // table points for winning a tie
  PLAYOFF_TEAMS: 4,           // clubs in the play-offs
  SELECT_FORM: 0.3,           // selection weight of form (form runs -1..1)
  SELECT_REL: 0.25,           // selection weight of how the manager feels about the human (per 100)
  SELECT_DRAW: 0.3,           // selection weight of the human's hidden draw (centred on 50)
  SELECT_FAVOUR: 0.25,        // extra weight for the manager's favourite
  SELECT_SIGNING: 0.35,       // a player the club bought this season: they paid for you, they want to see you
  SELECT_BENCH: 0.3,          // per tie you sat out in a row (at most three): the manager rotates the squad
  SHOWCASE_GAP: 0.35,         // a high-draw player within this many Levels of the best gets the singles
  SHOWCASE_DRAW: 55,          // draw from which a player is a showcase pick
  SQUAD_MAX: 10,              // a squad can grow to this many players
  MAX_RUBBERS: 2,             // most rubbers one player plays in a tie
  TITLE_BONUS: [4000, 1500],  // the human's bonus for a league title (Premier, Challenger)
  PLAYOFF_BONUS: [800, 300],  // for reaching the play-offs
  MATCH_FEE: [150, 50],       // per rubber played (Premier, Challenger)
  WIN_BONUS: [150, 60],       // per rubber won
  FACE_PAY: 1.3,              // pay multiplier for the face of the club
  CLUB_PRIZE: [30000, 18000, 12000, 8000, 5000, 3000], // budget prize by final position (Premier; Challenger half)
  RECENT_TIES: 6,             // ties remembered for the human's playing time
  PLAYING_LOW: 0.5,           // below this share of ties selected, playing time is low
  PLAYING_GOOD: 0.8,          // from this share, playing time is good
  BENCH_FIT_CHANCE: 0.3,      // a cautious manager may rest a just-cleared player
  BIG_MATCH_TOP: 2,           // a clash of the top two (or a play-off) is a big match
};

const CAT_NEED = { MS: ['m'], WS: ['f'], MD: ['m', 'm'], WD: ['f', 'f'], XD: ['m', 'f'] };
export const CAT_NAMES = { MS: "Men's singles", WS: "Women's singles", MD: "Men's doubles", WD: "Women's doubles", XD: 'Mixed doubles' };

// ---------------------------------------------------------------- state
export function freshLeague(career, season) {
  const divs = {};
  for (const league of Object.values(career.world.leagues)) {
    for (const div of league.divisions) {
      const table = {};
      for (const id of div.clubs) table[id] = { p: 0, w: 0, l: 0, rf: 0, ra: 0, gf: 0, ga: 0, pts: 0 };
      divs[div.id] = { table, schedule: schedule(div.clubs, rngFor(career.seed, 'fixtures', season, div.id)) };
    }
  }
  return { v: 1, season, divs, playoffs: {}, ties: {}, recent: [] };
}

// Double round robin by the circle method: everyone meets twice, home and away.
export function schedule(clubs, rng) {
  const a = clubs.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  const rounds = [];
  for (let r = 0; r < a.length - 1; r++) {
    const pairs = [];
    for (let i = 0; i < a.length / 2; i++) pairs.push(r % 2 ? [a[a.length - 1 - i], a[i]] : [a[i], a[a.length - 1 - i]]);
    rounds.push(pairs);
    a.splice(1, 0, a.pop());
  }
  return [...rounds, ...rounds.map((pairs) => pairs.map(([h, w]) => [w, h]))];
}

export const clubOf = (career, id) => career.world.clubs[id] || null;
export const humanClub = (career) => (career.me.club ? clubOf(career, career.me.club) : null);
export function divisionOfClub(career, clubId) {
  const c = clubOf(career, clubId);
  return c ? career.world.leagues[c.league].divisions[c.division] : null;
}

export function standings(career, divId) {
  const d = career.league?.divs?.[divId];
  if (!d) return [];
  return Object.entries(d.table).map(([id, t]) => ({ id, name: clubOf(career, id)?.name || id, ...t, rd: t.rf - t.ra, gd: t.gf - t.ga }))
    .sort((x, y) => y.pts - x.pts || y.rd - x.rd || y.gd - x.gd || (x.id < y.id ? -1 : 1));
}

// ---------------------------------------------------------------- selection
// The manager's view of a player for this tie. team: { favourite, managerId }
function selectionScore(career, team, id, cert) {
  const p = personOf(career, id);
  if (!p) return -99;
  let s = p.level + CLUB.SELECT_FORM * (id === 'me' ? (career.me.form || 0) : p.form);
  if (team.favourite === id) s += CLUB.SELECT_FAVOUR;
  if (id === 'me') {
    // game time for a fit signing and a benched player (never for one carrying an injury: that sets the return back)
    if (!cert || cert === 'fit') {
      if (career.me.contract?.since != null ? career.week - career.me.contract.since < 52 : career.me.clubSince != null && career.week - career.me.clubSince < 52) s += CLUB.SELECT_SIGNING;
      s += CLUB.SELECT_BENCH * Math.min(3, career.me.benchRun || 0);
    }
    if (team.managerId) s += CLUB.SELECT_REL * Life.relationValue(career, team.managerId) / 100;
    s += CLUB.SELECT_DRAW * ((career.me.draw || 0) - 50) / 100;
    if (cert === 'restricted') s -= 0.3;
  }
  return s;
}

// The human's certificate and what management decides about it.
// team: { style }. Returns { play: bool, doublesOnly, overruled:
// null|'played-unfit'|'benched-fit'|'backed-physio', cert, notes }.
export function managementCall(career, team, big, rng) {
  const a = Life.assess(career);
  const style = team.style;
  const recentlyHurt = (career.me.lastInjuryWeek ?? -99) >= career.week - 2;
  if (a.certificate === 'unfit') {
    if (style === 'win-now' && big) return { play: true, overruled: 'played-unfit', cert: a.certificate, notes: a.notes };
    return { play: false, overruled: 'backed-physio', cert: a.certificate, notes: a.notes };
  }
  if (a.certificate === 'restricted') {
    if (style === 'cautious') return { play: false, overruled: 'backed-physio', cert: a.certificate, notes: a.notes };
    return { play: true, doublesOnly: style === 'balanced', overruled: null, cert: a.certificate, notes: a.notes };
  }
  if (style === 'cautious' && recentlyHurt && rng() < CLUB.BENCH_FIT_CHANCE) return { play: false, overruled: 'benched-fit', cert: a.certificate, notes: a.notes };
  return { play: true, overruled: null, cert: a.certificate, notes: a.notes };
}

// A club's lineup for a tie: { MS: [id], WS: [id], MD: [id, id], WD: [...], XD: [m, f] }.
// For the human's club, also how management decided about the human.
export function pickLineup(career, clubId, tie, rng) {
  const club = clubOf(career, clubId);
  return pickTeamLineup(career, club.squad, { style: club.style, managerId: club.staff.manager, favourite: club.favourite }, tie.big, rng);
}

// Any team's lineup (a club or a national squad). team: { style, managerId, favourite }.
export function pickTeamLineup(career, squad, team, big, rng) {
  let call = null;
  const avail = [];
  for (const id of squad) {
    const p = personOf(career, id);
    if (!p) continue;
    if (id === 'me') {
      call = managementCall(career, team, big, rng);
      if (!call.play) continue;
    } else if (isOut(p)) continue;
    avail.push({ id, gender: p.gender, score: selectionScore(career, team, id, call?.cert), level: p.level });
  }
  const used = {};
  const lineup = {};
  const byGender = (g) => avail.filter((x) => x.gender === g).sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  // a high-draw human close to the best gets the singles (the showcase rubber)
  for (const g of ['m', 'f']) {
    const list = byGender(g);
    const me = list.find((x) => x.id === 'me');
    if (me && list[0] && list[0].id !== 'me' && (career.me.draw || 0) >= CLUB.SHOWCASE_DRAW && list[0].level - me.level <= CLUB.SHOWCASE_GAP) {
      list.splice(list.indexOf(me), 1);
      list.unshift(me);
    }
    avail.filter((x) => x.gender === g).forEach((x) => { x.order = list.indexOf(x); });
  }
  const order = (g) => avail.filter((x) => x.gender === g).sort((a, b) => a.order - b.order);
  for (const cat of CLUB.RUBBERS) {
    const ids = [];
    for (const g of CAT_NEED[cat]) {
      const list = order(g).filter((x) => !ids.includes(x.id) && !(call?.doublesOnly && x.id === 'me' && (cat === 'MS' || cat === 'WS')));
      // fresh players first, then anyone who has played only once
      const pickOne = list.find((x) => !used[x.id]) || list.find((x) => (used[x.id] || 0) < CLUB.MAX_RUBBERS);
      if (pickOne) { ids.push(pickOne.id); used[pickOne.id] = (used[pickOne.id] || 0) + 1; }
    }
    lineup[cat] = ids.length === CAT_NEED[cat].length ? ids : null;
  }
  // the human in the squad but not in the five: one more tie on the bench (the manager will rotate)
  if (squad.includes('me') && team.managerId !== undefined && !team.national) career.me.benchRun = used.me ? 0 : call && call.play && (!call.cert || call.cert === 'fit') ? (career.me.benchRun || 0) + 1 : 0;
  return { lineup, call };
}

// ---------------------------------------------------------------- ties
function newTie(career, id, divId, home, away, stage, rng) {
  const tie = { id, div: divId, home, away, stage, rubbers: [], done: false, winner: null, big: stage !== 'league' };
  if (stage === 'league') {
    const table = standings(career, divId);
    const top = table.slice(0, CLUB.BIG_MATCH_TOP).map((r) => r.id);
    tie.big = top.includes(home) && top.includes(away);
  }
  const h = pickLineup(career, home, tie, rng), a = pickLineup(career, away, tie, rng);
  tie.call = h.call || a.call || null;
  for (const cat of CLUB.RUBBERS) {
    const r = { id: `${id}:${cat}`, cat, home: h.lineup[cat], away: a.lineup[cat], w: null, games: null, ret: null, wo: false };
    // a side that cannot field this rubber gives it away (a walkover), so nobody is left to play an empty court
    if (!r.home !== !r.away) { r.w = r.home ? 'home' : 'away'; r.wo = true; }
    tie.rubbers.push(r);
  }
  return tie;
}

// Start a league or play-off week: make the ties and pick every lineup.
// Returns the human's tie (or null) with what management decided.
export function startLeagueWeek(career) {
  const info = weekInfo(career.week);
  const L = career.league;
  if (!L) return null;
  L.ties = {};
  const rng = rngFor(career.seed, 'lineups', career.week);
  let humanTie = null;
  for (const [divId, d] of Object.entries(L.divs)) {
    let pairs = [];
    let stage = 'league';
    let rid;
    if (info.league !== null) { pairs = d.schedule[info.league] || []; rid = leagueRoundId(info.season, info.league); }
    else if (info.playoff === 'semi') {
      const t = standings(career, divId).slice(0, CLUB.PLAYOFF_TEAMS).map((r) => r.id);
      if (t.length < 4) continue;
      pairs = [[t[0], t[3]], [t[1], t[2]]];
      L.playoffs[divId] = { semis: pairs.map((p) => p.slice()), final: null, champion: null };
      stage = 'semi';
      rid = playoffId(info.season, 'semi');
    } else if (info.playoff === 'final') {
      const po = L.playoffs[divId];
      if (!po?.final) continue;
      pairs = [po.final];
      stage = 'final';
      rid = playoffId(info.season, 'final');
    } else continue;
    for (const [home, away] of pairs) {
      const id = `${rid}:${home}-${away}`;
      const tie = newTie(career, id, divId, home, away, stage, rng);
      L.ties[id] = tie;
      if (home === career.me.club || away === career.me.club) humanTie = tie;
    }
  }
  if (humanTie) noteHumanSelection(career, humanTie);
  return humanTie;
}

export const tieHasHuman = (tie) => tie.rubbers.some((r) => r.home?.includes('me') || r.away?.includes('me'));
export function humanRubber(career) {
  for (const tie of Object.values(career.league?.ties || {})) {
    for (const [i, r] of tie.rubbers.entries()) {
      if (r.w) continue;
      if (r.home?.includes('me') || r.away?.includes('me')) return { tie, rubber: r, index: i, side: r.home?.includes('me') ? 'home' : 'away' };
    }
  }
  return null;
}

// Relationship causes from selection: picked with whom, dropped for whom,
// playing time over recent ties, a favourite, an overruled certificate.
function noteHumanSelection(career, tie) {
  const L = career.league;
  const mine = tie.home === career.me.club ? 'home' : 'away';
  const picked = tie.rubbers.find((r) => r[mine]?.includes('me'));
  L.recent.push(picked ? 1 : 0);
  while (L.recent.length > CLUB.RECENT_TIES) L.recent.shift();
  const share = L.recent.reduce((a, b) => a + b, 0) / L.recent.length;
  const club = humanClub(career);
  const sel = { you: picked ? 'picked' : 'bench' };
  if (picked) { const mate = picked[mine].find((id) => id !== 'me'); if (mate) sel.partnerId = mate; }
  else {
    const same = tie.rubbers.flatMap((r) => r[mine] || []).filter((id) => personOf(career, id)?.gender === career.me.gender);
    sel.replacedBy = same.sort((a, b) => (personOf(career, a)?.level || 0) - (personOf(career, b)?.level || 0))[0] || null;
  }
  if (club?.favourite && club.favourite !== 'me' && tie.rubbers.some((r) => r[mine]?.includes(club.favourite))) sel.favourite = club.favourite;
  if (L.recent.length >= 3) sel.playingTime = share < CLUB.PLAYING_LOW ? 'low' : share >= CLUB.PLAYING_GOOD ? 'good' : null;
  if (tie.call?.overruled) sel.overruled = tie.call.overruled;
  Life.noteSelection(career, sel);
  tie.selection = { picked: !!picked, rubber: picked?.cat || null, overruled: tie.call?.overruled || null, cert: tie.call?.cert || null };
}

function format(stage) { return stage === 'final' ? TOUR.FINAL_FORMAT : TOUR.FORMAT; }

// Play the computer rubbers of a tie up to (not including) index `upTo`.
export function simRubbers(career, tie, upTo = CLUB.RUBBERS.length) {
  for (let i = 0; i < Math.min(upTo, tie.rubbers.length); i++) {
    const r = tie.rubbers[i];
    if (r.w) continue;
    if (r.home?.includes('me') || r.away?.includes('me')) continue;
    if (!r.home || !r.away) { r.w = r.home ? 'home' : 'away'; r.wo = true; continue; }
    const clubH = clubOf(career, tie.home), clubA = clubOf(career, tie.away);
    const prng = rngFor(career.seed, 'clubplan', r.id);
    // club analysts give every squad player a plan
    const plans = { a: clubH.staff.analyst ? npcPlan(career, r.away, prng, analystQuality(career, clubH)) : null, b: clubA.staff.analyst ? npcPlan(career, r.home, prng, analystQuality(career, clubA)) : null };
    const res = playWorldMatch(career, { id: r.id, kind: 'league', format: format(tie.stage), a: r.home, b: r.away, plans });
    r.w = res.winner === 'a' ? 'home' : 'away';
    r.games = res.games;
    r.ret = res.retired;
  }
}

export const analystQuality = (career, club) => career.world.people[club.staff.analyst]?.skill ?? 0.5;

export function tieScore(tie) {
  const h = tie.rubbers.filter((r) => r.w === 'home').length, a = tie.rubbers.filter((r) => r.w === 'away').length;
  return { home: h, away: a };
}

// The human's rubber result. won: from the human's side. Returns pay earned.
export function applyHumanRubber(career, ctx, { won, games, retired = null, walkover = false }) {
  const tie = career.league.ties[ctx.tieId];
  const r = tie?.rubbers.find((x) => x.id === ctx.rubberId);
  if (!r || r.w) return { ok: false, reason: 'stale', message: 'That rubber has already been decided.' };
  const mine = r.home?.includes('me') ? 'home' : 'away';
  r.w = won ? mine : (mine === 'home' ? 'away' : 'home');
  r.games = games;
  r.ret = retired;
  r.wo = walkover;
  simRubbers(career, tie);
  const club = humanClub(career);
  const d = club ? club.division : 1;
  const pay = walkover ? 0 : CLUB.MATCH_FEE[d] + (won ? CLUB.WIN_BONUS[d] : 0);
  return { ok: true, pay, score: tieScore(tie) };
}

// End of a league week: finish every tie and update the tables (or the play-offs).
export function finishLeagueWeek(career) {
  const L = career.league;
  if (!L) return [];
  const lines = [];
  for (const tie of Object.values(L.ties)) {
    if (tie.done) continue;
    // a human rubber not played by the end of the week is a walkover
    for (const r of tie.rubbers) {
      if (!r.w && (r.home?.includes('me') || r.away?.includes('me'))) { r.w = r.home?.includes('me') ? 'away' : 'home'; r.wo = true; }
    }
    simRubbers(career, tie);
    const sc = tieScore(tie);
    tie.winner = sc.home > sc.away ? tie.home : tie.away;
    tie.done = true;
    const d = L.divs[tie.div];
    if (tie.stage === 'league') {
      const games = (side) => tie.rubbers.reduce((s, r) => s + (r.games || []).reduce((t, g) => t + (side === 'home' ? (g[0] > g[1] ? 1 : 0) : (g[1] > g[0] ? 1 : 0)), 0), 0);
      for (const [side, club] of [['home', tie.home], ['away', tie.away]]) {
        const t = d.table[club];
        const other = side === 'home' ? 'away' : 'home';
        t.p++;
        if (tie.winner === club) { t.w++; t.pts += CLUB.TIE_POINTS; } else t.l++;
        t.rf += sc[side]; t.ra += sc[other];
        t.gf += games(side); t.ga += games(other);
      }
    } else if (tie.stage === 'semi') {
      const po = L.playoffs[tie.div];
      po.winners = [...(po.winners || []), tie.winner];
      if (po.winners.length === 2) po.final = po.winners.slice();
    } else if (tie.stage === 'final') {
      const po = L.playoffs[tie.div];
      po.champion = tie.winner;
    }
    lines.push({ tie: tie.id, home: tie.home, away: tie.away, score: sc, winner: tie.winner, stage: tie.stage, human: tieHasHuman(tie) });
  }
  return lines;
}

// ---------------------------------------------------------------- the season's end
// Champions, prize money for clubs, promotion and relegation, history.
// Returns { champions: { divId: clubId }, moves: [...], human: { title, playoffs, bonus } }.
export function seasonEndLeagues(career) {
  const L = career.league;
  const out = { champions: {}, moves: [], human: { title: false, playoffs: false, bonus: 0, position: null, relegated: false, promoted: false } };
  if (!L) return out;
  const hist = historySeason(career, L.season);
  for (const league of Object.values(career.world.leagues)) {
    for (const div of league.divisions) {
      const po = L.playoffs[div.id];
      const table = standings(career, div.id);
      const champ = po?.champion || table[0]?.id;
      out.champions[div.id] = champ;
      if (champ) clubOf(career, champ).titles += div.tier === 0 ? 1 : 0;
      if (div.tier === 0) hist.leagues[league.id] = champ;
      table.forEach((row, i) => { const c = clubOf(career, row.id); c.budget += Math.round(CLUB.CLUB_PRIZE[i] * (div.tier === 0 ? 1 : 0.5)); });
      const mine = table.findIndex((r) => r.id === career.me.club);
      if (mine >= 0) {
        out.human.position = mine + 1;
        out.human.playoffs = mine < CLUB.PLAYOFF_TEAMS;
        out.human.title = champ === career.me.club;
        out.human.bonus = (out.human.title ? CLUB.TITLE_BONUS[div.tier] : 0) + (out.human.playoffs ? CLUB.PLAYOFF_BONUS[div.tier] : 0);
      }
    }
    // one up, one down
    const [prem, chal] = league.divisions;
    const down = standings(career, prem.id).slice(-1)[0]?.id;
    const up = out.champions[chal.id];
    if (down && up && down !== up) {
      prem.clubs = prem.clubs.filter((id) => id !== down).concat(up);
      chal.clubs = chal.clubs.filter((id) => id !== up).concat(down);
      clubOf(career, down).division = 1;
      clubOf(career, up).division = 0;
      out.moves.push({ league: league.id, up, down });
      if (down === career.me.club) out.human.relegated = true;
      if (up === career.me.club) out.human.promoted = true;
    }
  }
  return out;
}

// ---------------------------------------------------------------- joining and leaving
// The human signs for a club: squad, salary, club staff and teammates.
export function joinClub(career, clubId, contract, rng) {
  const club = clubOf(career, clubId);
  if (!club) return { ok: false, reason: 'no-club', message: 'That club does not exist.' };
  if (career.me.club === clubId) return { ok: false, reason: 'same', message: 'You already play for that club.' };
  if (career.me.club) leaveClub(career, rng);
  club.squad.push('me');
  career.me.club = clubId;
  career.me.contract = { club: clubId, pay: contract.pay, until: contract.until, face: !!contract.face, since: career.week, ...(contract.salary ? { salary: contract.salary } : {}) };
  const members = ['coach', 'analyst', 'physio', 'manager', 'owner'].map((role) => {
    const q = career.world.people[club.staff[role]];
    return q ? { id: q.id, name: q.name, role, skill: q.skill, gender: q.gender, nation: q.nation, age: q.age } : null;
  }).filter(Boolean);
  Life.joinClubLife(career, club, members, rng);
  if (career.league) career.league.recent = [];
  return { ok: true, club: club.name };
}

// Leaving is always the player's own choice (by accepting another offer or
// at the end of a contract); nobody is forced out.
export function leaveClub(career, rng) {
  const club = humanClub(career);
  if (!club) return { ok: false, reason: 'no-club', message: 'You are not in a club.' };
  club.squad = club.squad.filter((id) => id !== 'me');
  career.me.club = null;
  career.me.contract = null;
  Life.leaveClubLife(career, rng);
  return { ok: true };
}

// The manager's favourite changes now and then (hidden; shows through selection).
export function refreshFavourites(career, rng) {
  for (const club of Object.values(career.world.clubs)) {
    const manager = career.world.people[club.staff.manager];
    if (!manager || manager.favour < 0.5) { club.favourite = null; continue; }
    const squad = club.squad.filter((id) => id !== 'me' && career.world.players[id]);
    club.favourite = squad.length ? pick(rng, squad) : null;
  }
}

// What the human may see about their club (no hidden numbers).
export function clubView(career) {
  const club = humanClub(career);
  if (!club) return null;
  const div = divisionOfClub(career, club.id);
  const table = standings(career, div.id);
  return {
    id: club.id, name: club.name, city: club.city, nation: club.nation, league: career.world.leagues[club.league].name, division: div.name,
    position: table.findIndex((r) => r.id === club.id) + 1, table: table.map((r) => ({ id: r.id, name: r.name, p: r.p, w: r.w, l: r.l, rd: r.rd, pts: r.pts })),
    pay: career.me.contract?.pay || 0, until: career.me.contract?.until || null, face: !!career.me.contract?.face,
    manager: nameOf(career.world, club.staff.manager), owner: nameOf(career.world, club.staff.owner),
    squad: club.squad.map((id) => (id === 'me' ? { id, name: career.me.name, level: career.me.level, gender: career.me.gender } : { id, name: personOf(career, id)?.name, level: personOf(career, id)?.level, gender: personOf(career, id)?.gender })),
  };
}

export { DIVISION_NAMES, LEAGUE_REGIONS, WORLD, round2, clamp, weeklyPay, CALENDAR };
