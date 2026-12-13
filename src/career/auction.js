// The player auction (career progression Slice 4, design 2026-12-12 §9.15): each league sells its players once a
// season, one league a week (weeks 34, 35 and 36 of the season). The pool is every player whose contract ends and who
// was not retained, free agents of the league's region, and you if your agent works with that league. Clubs bid
// against each other in rounds from their own valuations (what the division pays a player of that Level, how much the
// club needs one, its budget); the winning bid is the salary per season and the club sets the length, 1 to 3 seasons.
// Nobody bids: unsold, back to the circuit, and the pool again next season.
//
// Club ownership auctions are a different thing (auctions.js). Pure: no DOM, no clock, no Math.random.
import { rngFor, weeklyPay, NATIONS, LEAGUE_REGIONS } from './world.js';
import { CALENDAR, seasonOf, weekOfSeason, absWeek } from './calendar.js';

export const PA = {
  WEEK: { americas: 34, euroafrica: 35, asiapacific: 36 }, // week of the season of each league's auction
  SEASON_PAY_WEEKS: CALENDAR.SEASON_WEEKS,                 // a salary per season is paid over its weeks
  BASES: { low: 0.6, fair: 0.9, high: 1.3 },               // base price as a share of what you are worth to a typical club
  INCREMENT: 0.06,                                          // a raise is at least this share of the price ...
  MIN_INCREMENT: 250,                                       // ... and never less than this
  MAX_ROUNDS: 60,
  VALUATION: [0.8, 1.3],                                    // a club's own view, as a share of the division's pay
  NEED: { short: 1.35, upgrade: 1.1, none: 0 },             // how much a club wants a player it needs
  BUDGET_SHARE: 0.4,                                        // the most a club spends on one player, as a share of its budget
  RETAIN: 0.55,                                             // the share of ending contracts clubs keep (the best first)
  WAR_MARK: 2.0,                                            // past this multiple of the base with two clubs still bidding: a bidding war
  STYLES: { cautious: 0.55, steady: 0.8, bold: 0.95 },      // how readily a club raises
};
export const AGENT_LEAGUES = { basic: 1, standard: 2, elite: 3 }; // leagues an agent works with, by tier

const round50 = (x) => Math.round(x / 50) * 50;
const genderOf = (career, id) => (id === 'me' ? career.me.gender : career.world.players[id]?.gender);
const levelOf = (career, id) => (id === 'me' ? career.me.level : career.world.players[id]?.level || 3);
export const leagueOrder = () => Object.keys(PA.WEEK).sort((a, b) => PA.WEEK[a] - PA.WEEK[b]);
export const auctionWeek = (season, league) => absWeek(season, PA.WEEK[league]);
export const leagueName = (id) => LEAGUE_REGIONS[id]?.name || id;
const homeLeague = (career) => NATIONS[career.me.nation]?.region || 'americas';
// What a player of this Level is worth for a season to a club of a division (the pay table, per season).
export const seasonValue = (level, division) => weeklyPay(level, division) * PA.SEASON_PAY_WEEKS;
// What you are worth to a typical club of the league: a Premier club once you are good enough, else a Challenger one.
export function myValue(career) {
  const lv = career.me.level;
  const v = Math.max(seasonValue(lv, 1), lv >= 5 ? seasonValue(lv, 0) * 0.9 : 0);
  return round50(v * (1 + Math.min(0.4, (career.me.draw || 0) / 200)));
}
// The leagues your agent works with: your home league first.
export function leaguesFor(career) {
  const tier = career.agent?.tier;
  if (!tier) return [];
  const home = homeLeague(career);
  return [home, ...leagueOrder().filter((x) => x !== home)].slice(0, AGENT_LEAGUES[tier] || 1);
}

// ---------------------------------------------------------------- your entry
const rec = (career) => career.pauction || (career.pauction = { seasons: {}, sold: 0, unsold: 0 });
// Put your name in the pool for this season (the meeting with your agent): base 'low' | 'fair' | 'high'.
export function enterPool(career, base = 'fair') {
  if (!career.agent) return { ok: false, reason: 'agent', message: 'Only an agent can put your name in the pool.' };
  const season = seasonOf(career.week);
  const leagues = leaguesFor(career).filter((l) => auctionWeek(season, l) >= career.week);
  if (!leagues.length) return { ok: false, reason: 'late', message: 'This season’s auctions are over.' };
  const price = round50(myValue(career) * (PA.BASES[base] || PA.BASES.fair));
  rec(career).seasons[season] = { base, price, leagues, block: null, results: {}, done: false };
  return { ok: true, price, leagues };
}
export const myEntry = (career, season = seasonOf(career.week)) => career.pauction?.seasons[season] || null;
// The league whose auction is this week, if you are in its pool and not sold yet.
export function myAuctionNow(career) {
  const e = myEntry(career);
  if (!e || e.done) return null;
  return e.leagues.find((l) => auctionWeek(seasonOf(career.week), l) === career.week && !e.results[l]) || null;
}
export const myNextAuction = (career) => { const e = myEntry(career); if (!e || e.done) return null; const s = seasonOf(career.week); return e.leagues.filter((l) => !e.results[l] && auctionWeek(s, l) >= career.week).sort((a, b) => PA.WEEK[a] - PA.WEEK[b])[0] || null; };

// ---------------------------------------------------------------- the clubs
function clubsOf(career, league) { return career.world.leagues[league].divisions.flatMap((d) => d.clubs.map((id) => career.world.clubs[id])); }
// Does this club want a player? 'short' (fewer than four of that gender after releases), 'upgrade' (better than its
// weakest), or 'none'.
function needOf(career, club, id, released) {
  const g = genderOf(career, id), lv = levelOf(career, id);
  const mine = club.squad.filter((x) => x !== id && !released.has(x) && genderOf(career, x) === g);
  if (mine.length < 4) return 'short';
  const weakest = Math.min(...mine.map((x) => levelOf(career, x)));
  return lv > weakest + 0.15 ? 'upgrade' : 'none';
}
const styleOf = (club) => (club.style === 'aggressive' || club.style === 'stars' ? 'bold' : club.style === 'youth' || club.style === 'careful' ? 'cautious' : 'steady');

// Before the auction: clubs keep the best of their ending contracts; the rest go into the pool.
export function releases(career, league, season) {
  const out = [];
  for (const club of clubsOf(career, league)) {
    const ending = club.squad.filter((id) => id !== 'me' && career.world.players[id]?.contract && career.world.players[id].contract.until <= season);
    ending.sort((a, b) => levelOf(career, b) - levelOf(career, a));
    const keep = Math.round(ending.length * PA.RETAIN);
    ending.slice(keep).forEach((id) => out.push({ id, from: club.id }));
  }
  return out;
}

// One lot: clubs bid in rounds until nobody raises. Returns { sold, club, price, seasons, bids: [{ club, price }],
// war, interested }. block: a club your agent tells you will not sign (it drops out).
export function runLot(career, league, id, base, { released = new Set(), block = null, spent = {}, tag = '' } = {}) {
  const r = rngFor(career.seed, 'pauction', league, id, career.week, tag);
  const lv = levelOf(career, id);
  const bidders = [];
  for (const club of clubsOf(career, league)) {
    if (club.id === block) continue;
    const need = needOf(career, club, id, released);
    if (need === 'none') continue;
    const cap = club.budget * PA.BUDGET_SHARE - (spent[club.id] || 0);
    const val = Math.min(cap, seasonValue(lv, club.division) * (PA.VALUATION[0] + r() * (PA.VALUATION[1] - PA.VALUATION[0])) * PA.NEED[need]);
    if (val >= base) bidders.push({ club: club.id, max: round50(val), style: styleOf(club) });
  }
  const bids = [];
  let price = base, leader = null;
  // the first paddle: the keenest club opens at the base
  if (bidders.length) {
    const first = bidders.slice().sort((a, b) => b.max - a.max || (a.club < b.club ? -1 : 1))[Math.floor(r() * Math.min(2, bidders.length))];
    leader = first.club; bids.push({ club: leader, price });
  }
  let war = false;
  for (let round = 0; leader && round < PA.MAX_ROUNDS; round++) {
    const inc = Math.max(PA.MIN_INCREMENT, round50(price * PA.INCREMENT));
    const next = price + inc;
    const keen = bidders.filter((b) => b.club !== leader && b.max >= next && r() < PA.STYLES[b.style]);
    if (!keen.length) break;
    const b = keen[Math.floor(r() * keen.length)];
    price = next; leader = b.club; bids.push({ club: leader, price });
    if (!war && price >= base * PA.WAR_MARK && bidders.filter((x) => x.max >= price).length >= 2) war = true;
  }
  if (!leader) return { sold: false, bids, interested: bidders.map((b) => b.club), war: false };
  // the buying club sets the length: young and good players longer
  const age = id === 'me' ? career.me.age : career.world.players[id]?.age || 26;
  const seasons = age <= 24 && lv >= 4.5 ? 3 : age >= 32 ? 1 : 1 + Math.floor(r() * 2) + (lv >= 5.5 ? 1 : 0);
  return { sold: true, club: leader, price, seasons: Math.min(3, seasons), bids, war, interested: bidders.map((b) => b.club) };
}

// The whole auction of a league (in its week): computer lots first in order of Level, then yours at its place in
// the order. The computer players move clubs here. Returns { league, lots: [{ id, ... }], mine }.
export function runAuction(career, league, { onSoldMine } = {}) {
  const season = seasonOf(career.week);
  const out = rec(career);
  const key = `${season}:${league}`;
  out.run = out.run || {};
  if (out.run[key]) return out.run[key];
  const rel = releases(career, league, season);
  const released = new Set(rel.map((x) => x.id));
  // free agents of the region join the pool
  const region = league;
  const free = Object.values(career.world.players).filter((p) => !p.club && !p.retired && NATIONS[p.nation]?.region === region && p.level >= 3.8).map((p) => ({ id: p.id, from: null }));
  const lots = [...rel, ...free].sort((a, b) => levelOf(career, b.id) - levelOf(career, a.id));
  const entry = myEntry(career, season);
  const mineIn = entry && entry.leagues.includes(league) && !entry.done;
  if (mineIn) {
    // your lot comes up among players of your Level
    const i = lots.findIndex((x) => levelOf(career, x.id) < career.me.level);
    lots.splice(i < 0 ? lots.length : i, 0, { id: 'me', from: null });
  }
  const spent = {}, results = [];
  let mine = null;
  for (const lot of lots) {
    if (lot.id === 'me') {
      const res = runLot(career, league, 'me', entry.price, { released, block: entry.block, spent });
      mine = { ...res, league };
      entry.results[league] = mine;
      if (res.sold) { entry.done = true; spent[res.club] = (spent[res.club] || 0) + res.price; out.sold++; if (onSoldMine) onSoldMine(mine); }
      results.push({ id: 'me', ...res });
      continue;
    }
    const p = career.world.players[lot.id];
    const base = round50(seasonValue(p.level, 1) * 0.7);
    const res = runLot(career, league, lot.id, base, { released, spent });
    results.push({ id: lot.id, ...res });
    if (res.sold) {
      const to = career.world.clubs[res.club];
      if (lot.from && lot.from !== res.club) { const f = career.world.clubs[lot.from]; f.squad = f.squad.filter((x) => x !== lot.id); }
      if (!to.squad.includes(lot.id)) to.squad.push(lot.id);
      p.club = res.club;
      p.contract = { pay: Math.round(res.price / PA.SEASON_PAY_WEEKS), until: season + res.seasons };
      spent[res.club] = (spent[res.club] || 0) + res.price;
      released.delete(lot.id);
    } else if (lot.from) {
      // unsold and released: a free agent now
      const f = career.world.clubs[lot.from]; f.squad = f.squad.filter((x) => x !== lot.id); p.club = null; p.contract = null;
    }
  }
  if (mineIn && mine && !mine.sold && entry.leagues.every((l) => entry.results[l])) { entry.done = true; out.unsold++; }
  const summary = { league, lots: results.length, sold: results.filter((x) => x.sold).length, mine, top: results.filter((x) => x.sold).sort((a, b) => b.price - a.price).slice(0, 3).map((x) => ({ id: x.id, club: x.club, price: x.price })) };
  out.run[key] = summary;
  return summary;
}
// The clubs that would bid for you if your auction were today (the agent's whisper before the hall).
export function interestNow(career, league) {
  const e = myEntry(career);
  if (!e) return [];
  const res = runLot(career, league, 'me', e.price, { released: new Set(releases(career, league, seasonOf(career.week)).map((x) => x.id)), tag: 'preview' });
  return res.interested;
}

// ---------------------------------------------------------------- what the screens show
export function view(career) {
  const e = myEntry(career);
  const nx = myNextAuction(career);
  return {
    entered: !!e, base: e?.base || null, price: e?.price || null, value: myValue(career),
    leagues: (e?.leagues || leaguesFor(career)).map((l) => ({ id: l, name: leagueName(l), week: auctionWeek(seasonOf(career.week), l), inWeeks: auctionWeek(seasonOf(career.week), l) - career.week, result: e?.results[l] ? (e.results[l].sold ? 'sold' : 'unsold') : null })),
    next: nx ? { id: nx, name: leagueName(nx), inWeeks: auctionWeek(seasonOf(career.week), nx) - career.week } : null,
    sold: career.pauction?.sold || 0, unsold: career.pauction?.unsold || 0,
  };
}
export const weekOfAuction = (career) => leagueOrder().find((l) => weekOfSeason(career.week) === PA.WEEK[l]) || null;
