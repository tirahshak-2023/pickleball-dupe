// Club ownership (owner, 2026-12-11). Clubs in every league change hands, and
// a club costs far more than a player saves in a career, so nobody buys one
// alone: a consortium of businesspeople comes together. The story:
//   1. Pitch investors, a meeting at a time. Each has a business, money they
//      could put in and something they want (a seat on the board, dividends,
//      quick success, or patience). Your name is what they are buying into.
//   2. Each league holds its auction in the off-season (Americas and
//      Euro-Africa in week 35, Asia-Pacific in week 36). Study the clubs.
//   3. Bid, round by round, against rival consortiums (computer-run until
//      online auctions exist). You must put in at least a fifth yourself.
//   4. Win and take over: the board, the manager (keep or replace), the squad,
//      the season's goal. Then the club's weeks: money in and out, results,
//      board meetings every twelve weeks, and the goal judged at season end.
// Every bid goes through auctions.js placeBid, so real users can replace the
// computer bidders later. Pure logic: seeded streams, no clock.
import * as Auc from './auctions.js';
import { makeName, makePerson } from './people.js';
import { rngFor, clamp, round2, NATIONS, nationName, LEAGUE_REGIONS, DIVISION_NAMES } from './world.js';
import { weekOfSeason, seasonOf } from './calendar.js';
import { clubOf, standings } from './clubs.js';

export const OWN = {
  PRICE: [1100000, 380000],      // a typical club's price, Premier and Challenger ...
  PRICE_PRESTIGE: 0.7,           // ... from (1 - this/2) to (1 + this/2) with prestige
  WINDOWS: { americas: 35, euroafrica: 35, asiapacific: 36 }, // week of the season of each league's auction
  LOTS_PER_LEAGUE: 2,            // clubs put up for sale in each league's window (one per division)
  INVESTORS: 6,                  // businesspeople who will take a meeting each season
  WEALTH: [120000, 900000],      // what one investor could put into a club
  MIN_COMMIT: 40000,             // nobody joins for less
  PITCHES_PER_WEEK: 2,           // meetings a week
  DECLINED_WEEKS: 4,             // weeks before a no can be asked again
  MIN_OWN_SHARE: 0.2,            // you must put in at least this share of the price
  BOARD_EVERY: 12,               // weeks between board meetings
  BROADCAST: [3400, 1300],       // league money a week
  GATE: [2600, 900],             // gate money of a home week at full fans
  SPONSOR_SHARE: 0.0011,         // weekly sponsorship as a share of the club's price
  STAFF_COST: [1600, 650],       // manager, coaches and physio a week
  WIN_BONUS: [700, 250],         // prize money per tie won
  MANAGER_PAYOFF: 12000,
  SEASON_PRIZE: [70000, 24000],
  HOLD_WEEKS: 12,                 // buyers come for a club only after you have owned it this long   // league prize money for first place (it falls by a sixth a place)         // compensation for a manager let go
  RIVALS: ['Harbourline Group', 'Northgate Partners', 'Silver Fern Capital', 'Crestway Holdings', 'Lantern Bay Ventures', 'Redstone Associates', 'Meridian Sports Fund', 'Blue Heron Partners', 'Oakmere Investments', 'Summit Ridge Group'],
  BUSINESSES: ['a logistics firm', 'a chain of gyms', 'a software company', 'three hotels', 'a property business', 'a food company', 'a shipping line', 'a health clinic group', 'a media company', 'a solar energy firm'],
  WANTS: {
    seat: { name: 'A seat on the board', text: 'wants a vote in the big decisions' },
    dividend: { name: 'Dividends', text: 'wants a share of the profits paid out' },
    winning: { name: 'Quick success', text: 'wants results this season, not in five years' },
    patient: { name: 'Patience', text: 'is in it for the long run' },
  },
  GOALS: {
    title: { name: 'Win the league', text: 'Champions, or the season is a failure.' },
    promotion: { name: 'Win promotion', text: 'Finish as Challenger champions and go up.', div: 1 },
    'top-half': { name: 'Finish in the top half', text: 'A solid season, top three.' },
    survive: { name: 'Stay up', text: 'Avoid finishing last.', div: 0 },
    develop: { name: 'Build for the future', text: 'Results matter less than the young players.' },
  },
};

const fail = (reason, message) => ({ ok: false, reason, message });
// who may buy into a club: a retired player, Try everything, or a playing career that has opened ownership (gate 34)
export const canBuy = (career) => !!(career.retired || career.tryAll || career.unlocks?.got?.auctions != null);
const r1000 = (x) => Math.round(x / 1000) * 1000;
const pick = (R, list) => list[Math.floor(R() * list.length) % list.length];

// The ownership slice (made when the player first opens the path).
export function freshOwners(career) {
  return { v: 1, investors: [], season: null, own: 0, pitchedWeek: null, pitches: 0, lots: {}, windows: {}, club: null, history: [], log: [] };
}
export function ensureOwners(career) {
  if (!career.owners) career.owners = freshOwners(career);
  const O = career.owners;
  const season = seasonOf(career.week);
  if (O.season !== season) newInvestors(career, season);
  return O;
}

// Your name, as the investors see it: titles, the Level you reached, the cup.
export function fameOf(career) {
  const s = career.stats || {};
  const v = 0.25 + 0.05 * (s.titles || 0) + 0.14 * ((s.proTitles || 0) + (s.proFinalsTitles || 0)) + 0.12 * (s.cupTitles || 0) + 0.05 * (s.leagueTitles || 0)
    + 0.12 * clamp((career.me.best || 2.5) - 4, -1, 3) + 0.002 * (career.me.draw || 0);
  return round2(clamp(v, 0.1, 1));
}

function newInvestors(career, season) {
  const O = career.owners;
  const R = rngFor(career.seed, 'investors', season);
  const keep = O.investors.filter((i) => i.status === 'in' && (i.wants === 'patient' || i.wants === 'seat'));
  const n = OWN.INVESTORS - keep.length;
  const nation = career.me.nation;
  const fresh = [];
  for (let i = 0; i < n; i++) {
    const gender = R() < 0.5 ? 'f' : 'm';
    const from = R() < 0.6 ? nation : pick(R, Object.keys(NATIONS));
    fresh.push({
      id: `inv-${season}-${i}`, name: makeName(R, { gender, nation: from }), nation: from, business: pick(R, OWN.BUSINESSES),
      wealth: r1000(OWN.WEALTH[0] + (OWN.WEALTH[1] - OWN.WEALTH[0]) * Math.pow(R(), 1.4)),
      wants: pick(R, Object.keys(OWN.WANTS)), taste: round2(0.6 + 0.4 * R()), status: 'new', commit: 0, lastWeek: null, said: null,
    });
  }
  O.investors = [...keep, ...fresh];
  O.season = season;
}

// The most an investor would put in behind you right now (hidden from the player; they hear words).
const appetite = (career, inv) => r1000(inv.wealth * clamp(fameOf(career) * inv.taste * 1.2, 0.05, 1));

// A meeting: you ask an investor for an amount. They say yes, offer less, or no.
export function pitch(career, invId, ask) {
  if (!canBuy(career)) return fail('not-retired', 'Clubs can be bought once your playing career is over.');
  const O = ensureOwners(career);
  if (O.club) return fail('owner', 'You already own a club.');
  const inv = O.investors.find((x) => x.id === invId);
  if (!inv) return fail('unknown', 'That investor is not taking meetings.');
  if (inv.status === 'in') return fail('in', `${inv.name} is already in.`);
  if (O.pitchedWeek !== career.week) { O.pitchedWeek = career.week; O.pitches = 0; }
  if (O.pitches >= OWN.PITCHES_PER_WEEK) return fail('busy', 'That is all the meetings you can fit in this week.');
  if (inv.status === 'declined' && career.week - inv.lastWeek < OWN.DECLINED_WEEKS) return fail('declined', `${inv.name} said no recently. Give it a few weeks.`);
  const amount = r1000(Number(ask) || 0);
  if (amount < OWN.MIN_COMMIT) return fail('small', `Ask for at least $${OWN.MIN_COMMIT.toLocaleString('en-US')}.`);
  O.pitches++;
  inv.lastWeek = career.week;
  const most = appetite(career, inv);
  let out;
  if (amount <= most) {
    inv.status = 'in'; inv.commit = amount;
    inv.said = `"I am in for $${amount.toLocaleString('en-US')}." ${inv.name} ${OWN.WANTS[inv.wants].text}.`;
    out = { ok: true, answer: 'yes', amount };
  } else if (most >= OWN.MIN_COMMIT) {
    inv.status = 'offer'; inv.offer = most;
    inv.said = amount > inv.wealth ? `"That is more than I put into anything. I could do $${most.toLocaleString('en-US')}."` : `"I like it, but not at that size. I could do $${most.toLocaleString('en-US')}."`;
    out = { ok: true, answer: 'counter', amount: most };
  } else {
    inv.status = 'declined';
    inv.said = `"${fameOf(career) < 0.35 ? 'I need a bigger name to sell this to my partners.' : 'It is not for me. Good luck with it.'}"`;
    out = { ok: true, answer: 'no' };
  }
  O.log.push({ week: career.week, text: `Met ${inv.name} (${inv.business}): ${out.answer === 'yes' ? 'in' : out.answer === 'counter' ? 'offered less' : 'said no'}.` });
  return { ...out, said: inv.said };
}
// Take an investor's smaller offer, or let an investor go.
export function acceptOffer(career, invId) {
  const O = ensureOwners(career), inv = O.investors.find((x) => x.id === invId);
  if (!inv || inv.status !== 'offer') return fail('no-offer', 'There is no offer from them.');
  inv.status = 'in'; inv.commit = inv.offer; delete inv.offer;
  inv.said = `"Then we have a deal." ${inv.name} ${OWN.WANTS[inv.wants].text}.`;
  return { ok: true };
}
export function releaseInvestor(career, invId) {
  const O = ensureOwners(career), inv = O.investors.find((x) => x.id === invId);
  if (!inv || inv.status !== 'in') return fail('not-in', 'They are not in your consortium.');
  if (O.club) return fail('owner', 'They own part of your club now.');
  inv.status = 'out'; inv.commit = 0; inv.said = '"No hard feelings."';
  return { ok: true };
}
// What you put in yourself (held, not paid, until you win a club).
export function setOwn(career, amount) {
  const O = ensureOwners(career);
  const a = r1000(clamp(Number(amount) || 0, 0, career.money));
  O.own = a;
  return { ok: true, own: a };
}

const commits = (O) => O.investors.filter((i) => i.status === 'in').reduce((t, i) => t + i.commit, 0);
export const buyingPower = (career) => { const O = ensureOwners(career); return Math.min(O.own, career.money) + commits(O); };

// ---------------------------------------------------------------- the clubs for sale
export function clubPrice(club) {
  const base = OWN.PRICE[club.division] ?? OWN.PRICE[1];
  return r1000(base * (1 - OWN.PRICE_PRESTIGE / 2 + OWN.PRICE_PRESTIGE * clamp(club.prestige, 0, 1)));
}
// Everything a buyer may study about a club (no hidden numbers): its league,
// last results, squad Levels as ranks, wages, venue, the manager.
export function dossier(career, clubId) {
  const c = clubOf(career, clubId);
  if (!c) return null;
  const league = career.world.leagues[c.league];
  const div = league.divisions[c.division];
  const table = standings(career, div.id);
  const pos = table.findIndex((r) => r.id === c.id) + 1;
  const squad = c.squad.map((id) => (id === 'me' ? null : career.world.players[id])).filter(Boolean);
  const wages = squad.reduce((t, p) => t + (p.contract?.pay || 0), 0);
  const mgr = career.world.people[c.staff.manager];
  return {
    id: c.id, name: c.name, city: c.city, nation: nationName(c.nation), league: league.name, division: DIVISION_NAMES[c.division], position: pos || null, teams: table.length,
    titles: c.titles || 0, fans: c.prestige >= 0.75 ? 'big following' : c.prestige >= 0.5 ? 'loyal following' : 'small following', venue: c.venue?.look || null,
    squad: squad.map((p) => ({ name: p.name, gender: p.gender, age: p.age, level: round2(p.level) })).sort((a, b) => b.level - a.level),
    wages, staffCost: OWN.STAFF_COST[c.division] ?? OWN.STAFF_COST[1], price: clubPrice(c),
    manager: mgr ? { name: mgr.name, style: c.style } : null,
    income: estIncome(c), costs: wages + (OWN.STAFF_COST[c.division] ?? OWN.STAFF_COST[1]),
  };
}
const estIncome = (c) => Math.round((OWN.BROADCAST[c.division] ?? 0) + clubPrice(c) * OWN.SPONSOR_SHARE + (OWN.GATE[c.division] ?? 0) * clamp(c.prestige, 0, 1) * 0.35);

// The leagues whose auction is this week (week of the season).
export const windowLeagues = (week) => Object.keys(OWN.WINDOWS).filter((id) => OWN.WINDOWS[id] === weekOfSeason(week));

// A league's window opens: one club from each division goes on the block.
export function openWindow(career, leagueId) {
  const O = ensureOwners(career);
  if (!career.auctions) career.auctions = Auc.freshAuctions({ week: career.week });
  const R = rngFor(career.seed, 'owner-window', career.week, leagueId);
  const league = career.world.leagues[leagueId];
  const clubs = [];
  for (const div of league.divisions) {
    const pool = div.clubs.map((id) => clubOf(career, id)).filter((c) => c && c.id !== career.me.club && c.owner !== 'me' && !c.squad.includes('me'));
    if (pool.length) clubs.push(pick(R, pool));
  }
  const lots = clubs.slice(0, OWN.LOTS_PER_LEAGUE).map((c) => ({ id: c.id, name: c.name, value: clubPrice(c), level: 4, fans: c.prestige, facilities: 0.5, computer: true }));
  const res = Auc.openAuctions(career.auctions, lots, { week: career.week, nation: league.region === 'asiapacific' ? 'SGP' : 'USA', bidderName: (r) => pick(r, OWN.RIVALS) }, R);
  career.auctions = res.auctions;
  O.windows[`${seasonOf(career.week)}:${leagueId}`] = { league: leagueId, week: career.week, lots: res.lots.map((l) => l.id) };
  for (const l of res.lots) O.lots[l.id] = { league: leagueId, clubId: l.clubId, joined: false, rounds: [] };
  return res.lots;
}

const lotOf = (career, lotId) => career.auctions?.lots.find((l) => l.id === lotId) || null;
export function lotView(career, lotId) {
  const l = lotOf(career, lotId);
  if (!l) return null;
  const O = ensureOwners(career);
  const meta = O.lots[lotId] || {};
  const name = (id) => (id === 'me' ? 'Your consortium' : l.bidders[id]?.name || id);
  return {
    id: l.id, clubId: l.clubId, name: l.name, league: career.world.leagues[meta.league]?.name || null, status: l.status, price: l.price, reserve: l.reserve,
    next: l.status === 'open' ? Auc.minBid(l) : null, leader: l.leader ? name(l.leader) : null, leading: l.leader === 'me', joined: !!meta.joined,
    rivals: Object.values(l.bidders).filter((b) => b.kind === 'bot').map((b) => ({ name: b.name, active: b.active })),
    bids: l.bids.slice(-12).map((b) => ({ round: b.round, who: name(b.bidder), amount: b.amount, mine: b.bidder === 'me' })),
    rounds: meta.rounds || [],
  };
}
export const openLots = (career) => (career.auctions?.lots || []).filter((l) => l.status === 'open').map((l) => lotView(career, l.id));

export function joinBidding(career, lotId) {
  if (!canBuy(career)) return fail('not-retired', 'Clubs can be bought once your playing career is over.');
  const O = ensureOwners(career);
  if (O.club) return fail('owner', 'You already own a club.');
  const l = lotOf(career, lotId);
  if (!l || l.status !== 'open') return fail('closed', 'That auction is closed.');
  if (!commits(O)) return fail('alone', 'No investor is with you yet. Nobody buys a club alone.');
  const r = Auc.joinLot(career.auctions, lotId, { id: 'me', name: 'Your consortium' });
  if (!r.ok) return r;
  career.auctions = r.auctions;
  O.lots[lotId].joined = true;
  return { ok: true };
}

// One round: you bid (amount) or pass (amount null); then the rival
// consortiums answer; a quiet round closes the lot.
export function bidRound(career, lotId, amount = null) {
  const O = ensureOwners(career);
  const meta = O.lots[lotId];
  const l0 = lotOf(career, lotId);
  if (!l0 || l0.status !== 'open') return fail('closed', 'That auction is closed.');
  if (!meta?.joined) return fail('not-bidder', 'Join the bidding first.');
  const log = [];
  if (amount != null) {
    const a = Math.round(Number(amount) || 0);
    const power = buyingPower(career);
    if (a > power) return fail('power', `Your consortium can raise $${power.toLocaleString('en-US')}. Bring in more investors or put in more yourself.`);
    const own = Math.min(O.own, career.money);
    if (own < OWN.MIN_OWN_SHARE * a) return fail('share', `Your investors want you to put in at least a fifth of the price yourself: $${r1000(OWN.MIN_OWN_SHARE * a).toLocaleString('en-US')}.`);
    const r = Auc.placeBid(career.auctions, lotId, 'me', a, { money: power });
    if (!r.ok) return r;
    career.auctions = r.auctions;
    log.push({ who: 'Your consortium', amount: a, mine: true });
  }
  const bt = Auc.botTurn(career.auctions, lotId, rngFor(career.seed, 'owner-round', lotId, l0.round));
  career.auctions = bt.auctions;
  const lot = lotOf(career, lotId);
  for (const b of bt.bids) log.push({ who: lot.bidders[b.bidder]?.name || b.bidder, amount: b.amount, mine: false });
  const res = Auc.closeRound(career.auctions, lotId);
  career.auctions = res.auctions;
  meta.rounds.push({ round: lot.round, bids: log });
  let won = null;
  if (res.closed && res.result.status === 'sold' && res.result.winner?.id === 'me') won = takeOver(career, lotId);
  return { ok: true, log, closed: res.closed, result: res.result, won, lot: lotView(career, lotId) };
}
export function dropOut(career, lotId) {
  const r = Auc.dropOut(career.auctions, lotId, 'me');
  if (!r.ok) return r;
  career.auctions = r.auctions;
  return { ok: true };
}

// The week ends: lots still open run on without you (a bid of yours stands).
export function closeWeekLots(career) {
  const events = [];
  for (const l of (career.auctions?.lots || []).filter((x) => x.status === 'open')) {
    const res = Auc.runLot(career.auctions, l.id, { id: 'me', maxBid: 0 }, rngFor(career.seed, 'owner-close', l.id));
    career.auctions = res.auctions;
    const r = res.result;
    if (!r) continue;
    if (r.status === 'sold' && r.winner?.id === 'me') { const w = takeOver(career, l.id); events.push({ kind: 'won', text: `Your consortium has bought ${r.name} for $${r.price.toLocaleString('en-US')}.`, won: w }); }
    else events.push({ kind: r.status, text: r.status === 'sold' ? `${r.name} sold to ${r.winner.name} for $${r.price.toLocaleString('en-US')}.` : `${r.name} did not reach its reserve and stays with its owners.` });
  }
  return events;
}

// ---------------------------------------------------------------- owning a club
function takeOver(career, lotId) {
  const O = ensureOwners(career);
  const lot = lotOf(career, lotId);
  const price = lot.price;
  const own = Math.min(O.own, career.money);
  const ins = O.investors.filter((i) => i.status === 'in');
  const total = own + ins.reduce((t, i) => t + i.commit, 0);
  const myPay = Math.round(price * own / total);
  career.money -= myPay;
  career.ledger.push({ week: career.week, amount: -myPay, label: `Your share of ${lot.name}` });
  const claim = Auc.claimLot(career.auctions, lotId, 'me');
  if (claim.ok) career.auctions = claim.auctions;
  const c = clubOf(career, lot.clubId);
  c.owner = 'me';
  O.club = {
    clubId: c.id, name: c.name, since: career.week, paid: price, value: price, myPay,
    stakes: [{ id: 'me', name: career.me.name, share: round2(own / total) }, ...ins.map((i) => ({ id: i.id, name: i.name, share: round2(i.commit / total), wants: i.wants, business: i.business }))],
    balance: 0, ledger: [], board: { mood: 60, next: career.week + OWN.BOARD_EVERY, agenda: null, minutes: [] },
    setup: { board: false, manager: false, squad: false, goal: false }, goal: null, goalSeason: seasonOf(career.week),
  };
  for (const i of ins) i.status = 'partner';
  O.own = 0;
  O.history.push({ week: career.week, text: `Bought ${c.name} for $${price.toLocaleString('en-US')}.` });
  return { clubId: c.id, name: c.name, price, myPay };
}

// The handover, step by step: meet the board, the manager, the squad; set the goal.
export function setupStep(career, step, choice = null) {
  const O = ensureOwners(career), own = O.club;
  if (!own) return fail('no-club', 'You do not own a club.');
  const c = clubOf(career, own.clubId);
  if (step === 'board' || step === 'squad') { own.setup[step] = true; return { ok: true }; }
  if (step === 'manager') {
    if (choice === 'keep') { own.setup.manager = true; return { ok: true }; }
    if (choice === 'replace') return replaceManager(career, true);
    return fail('choice', 'Keep the manager or replace them.');
  }
  if (step === 'goal') {
    const g = OWN.GOALS[choice];
    if (!g || (g.div != null && g.div !== c.division)) return fail('goal', 'Choose a goal that fits the club.');
    own.goal = choice; own.goalSeason = seasonOf(career.week) + (weekOfSeason(career.week) >= OWN.WINDOWS.americas ? 1 : 0); own.setup.goal = true;
    return { ok: true };
  }
  return fail('step', 'Unknown step.');
}
export function replaceManager(career, setup = false) {
  const O = ensureOwners(career), own = O.club;
  if (!own) return fail('no-club', 'You do not own a club.');
  if (career.money < OWN.MANAGER_PAYOFF * (own.stakes[0]?.share || 1) && own.balance < OWN.MANAGER_PAYOFF) return fail('money', 'The club cannot afford to pay the manager off.');
  const c = clubOf(career, own.clubId);
  const old = career.world.people[c.staff.manager];
  const R = rngFor(career.seed, 'new-manager', career.week);
  const p = makePerson(R, { role: 'manager', nation: c.nation });
  const id = `q${career.world.nextId++}`;
  career.world.people[id] = { id, name: p.name, gender: p.gender, nation: c.nation, role: 'manager', club: c.id, age: p.age, strict: round2(R()), favour: round2(R()), warmth: round2(R()), skill: round2(0.45 + 0.5 * R()) };
  c.staff.manager = id;
  c.style = pick(R, ['cautious', 'balanced', 'win-now']);
  own.balance -= OWN.MANAGER_PAYOFF;
  own.ledger.push({ week: career.week, income: 0, costs: OWN.MANAGER_PAYOFF, note: `Paid off ${old?.name || 'the manager'}` });
  if (setup) own.setup.manager = true;
  own.board.mood = clamp(own.board.mood + (own.stakes.some((s) => s.wants === 'winning') ? 4 : -2), 0, 100);
  return { ok: true, old: old?.name || null, new: career.world.people[id].name };
}

// The club's week: money in (league, gate, sponsors, wins) and out (wages,
// staff). lines: this week's league ties (clubs.finishLeagueWeek).
export function ownerWeek(career, lines = []) {
  const own = career.owners?.club;
  if (!own) return null;
  const c = clubOf(career, own.clubId);
  const d = c.division;
  const mine = lines.filter((l) => l.home === c.id || l.away === c.id);
  const wins = mine.filter((l) => l.winner === c.id).length;
  const home = mine.some((l) => l.home === c.id);
  const wages = c.squad.reduce((t, id) => t + (career.world.players[id]?.contract?.pay || 0), 0);
  const income = Math.round(OWN.BROADCAST[d] + own.value * OWN.SPONSOR_SHARE + (home ? OWN.GATE[d] * clamp(c.prestige, 0.1, 1) : 0) + wins * OWN.WIN_BONUS[d]);
  const costs = Math.round(wages + OWN.STAFF_COST[d]);
  own.balance = Math.round(own.balance + income - costs);
  if (mine.length) c.prestige = round2(clamp(c.prestige + (wins ? 0.01 : -0.01), 0.1, 1));
  own.ledger.push({ week: career.week, income, costs, results: mine.map((l) => ({ won: l.winner === c.id, vs: clubOf(career, l.home === c.id ? l.away : l.home)?.name, score: `${l.score[l.home === c.id ? 'home' : 'away']}-${l.score[l.home === c.id ? 'away' : 'home']}` })) });
  while (own.ledger.length > 40) own.ledger.shift();
  own.board.mood = clamp(own.board.mood + wins * 1 - (mine.length && !wins ? 1 : 0), 0, 100);
  if (career.week >= own.board.next && !own.board.agenda) own.board.agenda = boardAgenda(career);
  return { income, costs, results: own.ledger[own.ledger.length - 1].results };
}

// A board meeting: what the partners want depends on the money and the results.
function boardAgenda(career) {
  const own = career.owners.club;
  const items = [];
  if (own.balance > 20000) items.push({ id: 'profit', text: `The club has $${own.balance.toLocaleString('en-US')} in the bank.${own.stakes.some((s) => s.wants === 'dividend') ? ' Your dividend partners want a payout.' : ''}`, choices: [
    { id: 'dividend', label: 'Pay half out as dividends' }, { id: 'reinvest', label: 'Reinvest in the venue (more fans)' }, { id: 'keep', label: 'Keep it in the bank' }] });
  else if (own.balance < -15000) items.push({ id: 'loss', text: `The club is $${(-own.balance).toLocaleString('en-US')} in the red.`, choices: [
    { id: 'capital', label: 'Everyone puts in more money (by stake)' }, { id: 'sell-star', label: 'Sell the best-paid player' }, { id: 'wait', label: 'Ride it out' }] });
  if (own.board.mood < 35) items.push({ id: 'results', text: 'Results are not what the partners were promised. Some want the manager gone.', choices: [
    { id: 'sack', label: 'Replace the manager' }, { id: 'back', label: 'Back the manager' }] });
  if (!items.length) items.push({ id: 'calm', text: 'A calm meeting: the club is on track. The partners thank you.', choices: [{ id: 'ok', label: 'Close the meeting' }] });
  return { week: career.week, items, answered: {} };
}
export function boardAnswer(career, itemId, choice) {
  const own = career.owners?.club;
  const ag = own?.board.agenda;
  if (!ag) return fail('no-meeting', 'There is no board meeting now.');
  const item = ag.items.find((i) => i.id === itemId);
  if (!item || !item.choices.some((x) => x.id === choice)) return fail('choice', 'That is not one of the choices.');
  if (ag.answered[itemId]) return fail('answered', 'Already decided.');
  const myShare = own.stakes.find((s) => s.id === 'me')?.share || 0;
  let note = '';
  if (choice === 'dividend') {
    const out = Math.round(own.balance / 2);
    own.balance -= out;
    const mine = Math.round(out * myShare);
    career.money += mine; career.ledger.push({ week: career.week, amount: mine, label: `Dividend from ${own.name}` });
    own.board.mood = clamp(own.board.mood + 8, 0, 100); note = `Dividends paid. Your share: $${mine.toLocaleString('en-US')}.`;
  } else if (choice === 'reinvest') {
    const cost = Math.round(own.balance * 0.6);
    own.balance -= cost; const c = clubOf(career, own.clubId); c.prestige = round2(clamp(c.prestige + 0.06, 0.1, 1));
    own.board.mood = clamp(own.board.mood + (own.stakes.some((s) => s.wants === 'dividend') ? -3 : 3), 0, 100); note = 'New seats and lights: more fans will come.';
  } else if (choice === 'capital') {
    const need = -own.balance + 10000;
    const mine = Math.round(need * myShare);
    if (career.money < mine) return fail('money', `Your share is $${mine.toLocaleString('en-US')}; you have $${career.money.toLocaleString('en-US')}.`);
    career.money -= mine; career.ledger.push({ week: career.week, amount: -mine, label: `Capital call: ${own.name}` });
    own.balance += need; own.board.mood = clamp(own.board.mood - 4, 0, 100); note = 'Everyone put money in. The club is back in the black.';
  } else if (choice === 'sell-star') {
    const c = clubOf(career, own.clubId);
    const star = c.squad.map((id) => career.world.players[id]).filter(Boolean).sort((a, b) => (b.contract?.pay || 0) - (a.contract?.pay || 0))[0];
    if (star) { c.squad = c.squad.filter((id) => id !== star.id); star.club = null; star.contract = null; own.balance += Math.round(OWN.PRICE[c.division] * 0.02); note = `${star.name} has been sold. The squad is weaker.`; }
  } else if (choice === 'sack') { const r = replaceManager(career); note = r.ok ? `${r.old} is out; ${r.new} takes over.` : r.message; }
  else if (choice === 'back') { own.board.mood = clamp(own.board.mood - 6, 0, 100); note = 'You backed the manager. Some partners are not happy.'; }
  else if (choice === 'wait') { own.board.mood = clamp(own.board.mood - 5, 0, 100); note = 'Nothing changes. The partners will be watching.'; }
  else note = 'Meeting closed.';
  ag.answered[itemId] = choice;
  if (ag.items.every((i) => ag.answered[i.id])) { own.board.minutes.push({ week: career.week, items: ag.items.map((i) => ({ text: i.text, choice: i.choices.find((x) => x.id === ag.answered[i.id])?.label })) }); own.board.agenda = null; own.board.next = career.week + OWN.BOARD_EVERY; }
  return { ok: true, note };
}

// The season's end: the goal judged (board mood), investors who wanted quick success may walk.
export function ownerSeasonEnd(career, ends) {
  const own = career.owners?.club;
  if (!own || !own.goal) return null;
  const c = clubOf(career, own.clubId);
  const div = career.world.leagues[c.league].divisions[c.division];
  const table = standings(career, div.id);
  const pos = table.findIndex((r) => r.id === c.id) + 1;
  const champ = ends?.champions?.[div.id] === c.id;
  const met = { title: champ, promotion: champ && c.division === 1, 'top-half': pos > 0 && pos <= 3, survive: pos > 0 && pos < table.length, develop: true }[own.goal];
  own.board.mood = clamp(own.board.mood + (met ? 20 : -15), 0, 100);
  const prize = pos > 0 ? Math.round((OWN.SEASON_PRIZE[c.division] ?? 0) * (1 - (pos - 1) / table.length)) : 0;
  if (prize) { own.balance += prize; own.ledger.push({ week: career.week, income: prize, costs: 0, note: 'League prize money' }); }
  const text = `${c.name} finished ${pos}${pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th'} of ${table.length}. Goal: ${OWN.GOALS[own.goal].name}: ${met ? 'met' : 'missed'}.${prize ? ` League prize money: $${prize.toLocaleString('en-US')}.` : ''}`;
  own.history = [...(own.history || []), { season: seasonOf(career.week), pos, goal: own.goal, met }];
  own.setup.goal = false; // a new goal for the new season
  return { pos, met, text };
}

// Sell your stake: a rival consortium's offer, by the club's standing now.
export function saleOffer(career) {
  const own = career.owners?.club;
  if (!own) return null;
  if (career.week - own.since < OWN.HOLD_WEEKS) return null;
  const c = clubOf(career, own.clubId);
  const value = r1000(clubPrice(c) * (0.85 + own.board.mood / 400));
  const share = own.stakes.find((s) => s.id === 'me')?.share || 0;
  return { value, mine: r1000(value * share), buyer: pick(rngFor(career.seed, 'buyer', career.week), OWN.RIVALS) };
}
export function sellStake(career) {
  const O = career.owners, own = O?.club;
  if (!own) return fail('no-club', 'You do not own a club.');
  const o = saleOffer(career);
  if (!o) return fail('too-soon', 'Nobody will buy a club you bought only weeks ago.');
  career.money += o.mine; career.ledger.push({ week: career.week, amount: o.mine, label: `Sold your stake in ${own.name}` });
  clubOf(career, own.clubId).owner = null;
  O.history.push({ week: career.week, text: `Sold your stake in ${own.name} to ${o.buyer} for $${o.mine.toLocaleString('en-US')}.` });
  O.past = [...(O.past || []), { ...own, sold: career.week }];
  O.club = null;
  return { ok: true, amount: o.mine };
}

export function ownerView(career) {
  const O = career.owners;
  if (!O) return null;
  const own = O.club;
  const week = weekOfSeason(career.week);
  const windows = Object.entries(OWN.WINDOWS).map(([id, wk]) => ({ league: LEAGUE_REGIONS[id].name, id, week: wk, now: wk === week, weeksAway: (wk - week + 36) % 36 }));
  return {
    fame: fameOf(career) >= 0.7 ? 'a big name' : fameOf(career) >= 0.45 ? 'a known name' : 'a modest name',
    investors: O.investors.map((i) => ({ id: i.id, name: i.name, business: i.business, wants: OWN.WANTS[i.wants].name, wantsText: OWN.WANTS[i.wants].text, status: i.status, commit: i.commit, offer: i.offer || null, said: i.said, size: i.wealth >= 600000 ? 'very wealthy' : i.wealth >= 300000 ? 'wealthy' : 'comfortable', canMeet: i.status !== 'in' && i.status !== 'partner' && !(i.status === 'declined' && career.week - i.lastWeek < OWN.DECLINED_WEEKS) })),
    own: O.own, committed: commits(O), power: buyingPower(career), meetingsLeft: O.pitchedWeek === career.week ? Math.max(0, OWN.PITCHES_PER_WEEK - O.pitches) : OWN.PITCHES_PER_WEEK,
    windows, lots: openLots(career), recent: (career.auctions?.history || []).slice(-6).reverse(),
    club: own ? {
      ...own, division: DIVISION_NAMES[clubOf(career, own.clubId).division], league: career.world.leagues[clubOf(career, own.clubId).league].name,
      dossier: dossier(career, own.clubId), manager: career.world.people[clubOf(career, own.clubId).staff.manager]?.name || null,
      goalName: own.goal ? OWN.GOALS[own.goal].name : null, goals: Object.entries(OWN.GOALS).filter(([, g]) => g.div == null || g.div === clubOf(career, own.clubId).division).map(([id, g]) => ({ id, ...g })),
      sale: saleOffer(career), boardMood: own.board.mood >= 70 ? 'delighted' : own.board.mood >= 50 ? 'content' : own.board.mood >= 30 ? 'uneasy' : 'angry',
    } : null,
    history: O.history.slice(-8), log: O.log.slice(-8), past: O.past || [],
  };
}
