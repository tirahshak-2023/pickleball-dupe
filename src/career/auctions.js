// Career auctions: each off-season the computer-run clubs go to auction. In
// the final game only real users bid (online); in this build the other
// bidders are computer-run and everything is marked as a demo. Every bid,
// bot or player, goes through the same placeBid rules, so real users can
// replace the bots later without changing the auction. A retired player who
// wins a club owns it: hires staff (staff.js on the club's own staff slice),
// and plays or simulates its matches (the Career world runs them).
import { seededRandom } from '../constants.js';
import { makeName } from './people.js';
import { freshStaff, staffView } from './staff.js';

export const AUCTION = {
  DEMO: true, // other bidders are computer-run (pending real users and a legal check)
  DEMO_LABEL: 'Demo: the other bidders are computer-run until online auctions exist.',
  OWNER_REQUIRES_RETIRED: true, // only a retired player may own a club in this build
  VALUE_BASE: 40000, // value of a club of Level 4 with average fans and facilities
  VALUE_LEVEL_EXP: 1.8, // how value grows with the club's Level
  RESERVE_SHARE: 0.7, // reserve price as a share of value
  OPENING_SHARE: 0.4, // the first bid must reach this share of value
  INCREMENT_SHARE: 0.04, // minimum raise as a share of value ...
  MIN_INCREMENT: 1000, // ... and never less than this
  BOTS: [3, 6], // computer-run bidders per lot
  VALUATION: [0.75, 1.3], // a bot's private valuation as a share of value
  BUDGET: [1.05, 1.6], // a bot's budget as a share of its valuation
  ROUNDS_PER_WEEK: 4, // bidding rounds run each week
  MAX_ROUNDS: 40, // a lot always closes by this round
  STYLES: { cautious: { chance: 0.6, jump: 1 }, steady: { chance: 0.8, jump: 1 }, bold: { chance: 0.95, jump: 2 } }, // how bots bid
  SPONSOR_SHARE: 0.0015, // weekly sponsorship income as a share of club value
  GATE_PER_FAN: 900, // weekly gate income at full fans (0..1)
  WIN_BONUS: 600, // income from a win
  FAN_WIN: 0.01, // fans gained from a win (lost from a loss)
};

const toRng = (r) => (typeof r === 'function' ? r : seededRandom(Number.isFinite(r) ? r : 1));
const clone = (o) => JSON.parse(JSON.stringify(o));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const round100 = (x) => Math.round(x / 100) * 100;
const fail = (reason, message) => ({ ok: false, reason, message });

// Can the player bid? ctx: { retired, money }.
export function auctionEligible(ctx = {}) {
  if (AUCTION.OWNER_REQUIRES_RETIRED && !ctx.retired) return fail('not-retired', 'Clubs can be bought once your playing career is over.');
  return { ok: true };
}

export function freshAuctions(opts = {}) {
  return { v: 1, demo: AUCTION.DEMO, label: AUCTION.DEMO_LABEL, week: Number.isFinite(opts.week) ? opts.week : 0, season: opts.season ?? null, lots: [], owned: [], history: [], nextId: 1 };
}

// A club's value from its Level, fans (0..1) and facilities (0..1).
export function clubValue(club) {
  const level = Number.isFinite(club.level) ? club.level : 4;
  return round100(AUCTION.VALUE_BASE * Math.pow(level / 4, AUCTION.VALUE_LEVEL_EXP) * (0.7 + 0.6 * clamp(club.fans ?? 0.5, 0, 1)) * (0.85 + 0.3 * clamp(club.facilities ?? 0.5, 0, 1)));
}

const increment = (lot) => Math.max(AUCTION.MIN_INCREMENT, round100(lot.value * AUCTION.INCREMENT_SHARE));
export const minBid = (lot) => (lot.leader ? lot.price + increment(lot) : round100(lot.value * AUCTION.OPENING_SHARE));

// A computer bidder's name: a rival consortium (ctx.bidderName) or a person, never twice in one lot.
function botName(R, ctx, lot) {
  const taken = new Set(Object.values(lot.bidders).map((b) => b.name));
  for (let i = 0; i < 8; i++) {
    const n = ctx.bidderName ? ctx.bidderName(R) : `${makeName(R, { gender: R() < 0.5 ? 'f' : 'm', nation: ctx.nation || 'USA' })} (demo bidder)`;
    if (!taken.has(n)) return n;
  }
  return `Bidder ${Object.keys(lot.bidders).length + 1}`;
}

// Put computer-run clubs on the block. clubs: [{ id, name, level, fans,
// facilities, computer }]. Returns { auctions, lots }.
export function openAuctions(auctions, clubs = [], ctx = {}, rng = null) {
  const s = clone(auctions);
  const R = toRng(rng);
  const made = [];
  for (const c of clubs || []) {
    if (c.computer === false || s.lots.some((l) => l.clubId === c.id && l.status === 'open') || s.owned.some((o) => o.clubId === c.id)) continue;
    const value = Number.isFinite(c.value) ? c.value : clubValue(c);
    const lot = {
      id: `lot${s.nextId++}`, clubId: c.id, name: c.name || c.id, level: c.level ?? null, fans: c.fans ?? 0.5, value,
      reserve: round100(value * AUCTION.RESERVE_SHARE), status: 'open', round: 0, price: 0, leader: null, bids: [], bidders: {},
      lastBidRound: -1, demo: AUCTION.DEMO, opened: Number.isFinite(ctx.week) ? ctx.week : s.week,
    };
    const n = Math.round(lerp(AUCTION.BOTS[0], AUCTION.BOTS[1], R()));
    const styles = Object.keys(AUCTION.STYLES);
    for (let i = 0; i < n; i++) {
      const valuation = round100(value * lerp(AUCTION.VALUATION[0], AUCTION.VALUATION[1], R()));
      const id = `bot${s.nextId++}`;
      lot.bidders[id] = {
        id, kind: 'bot', name: botName(R, ctx, lot),
        valuation, budget: round100(valuation * lerp(AUCTION.BUDGET[0], AUCTION.BUDGET[1], R())), style: styles[Math.floor(R() * styles.length) % styles.length], active: true,
      };
    }
    s.lots.push(lot);
    made.push({ id: lot.id, clubId: lot.clubId, name: lot.name, value: lot.value, reserve: lot.reserve, bidders: n, demo: lot.demo });
  }
  return { auctions: s, lots: made };
}

// The player (or later, any real user) joins a lot's bidding.
export function joinLot(auctions, lotId, user = {}) {
  const s = clone(auctions);
  const lot = s.lots.find((l) => l.id === lotId);
  if (!lot || lot.status !== 'open') return fail('closed', 'That auction is closed.');
  const id = user.id || 'me';
  lot.bidders[id] = { id, kind: 'user', name: user.name || 'You', valuation: null, budget: null, style: null, active: true };
  return { ok: true, auctions: s };
}

function bid(lot, bidder, amount) {
  lot.bids.push({ round: lot.round, bidder: bidder.id, amount });
  lot.price = amount;
  lot.leader = bidder.id;
  lot.lastBidRound = lot.round;
}

// One bid, by anyone. Rules: the lot is open, the bidder has joined and is
// still in, the amount is at least the minimum, a bot stays within its
// budget, a user within ctx.money (when given). Returns { ok, auctions }.
export function placeBid(auctions, lotId, bidderId, amount, ctx = {}) {
  const s = clone(auctions);
  const lot = s.lots.find((l) => l.id === lotId);
  if (!lot || lot.status !== 'open') return fail('closed', 'That auction is closed.');
  const b = lot.bidders[bidderId];
  if (!b) return fail('not-bidder', 'Join the auction first.');
  if (!b.active) return fail('out', 'You have dropped out of this auction.');
  if (lot.leader === bidderId) return fail('leading', 'You already have the highest bid.');
  const need = minBid(lot);
  const amt = Math.round(Number(amount) || 0);
  if (amt < need) return fail('too-low', `The next bid must be at least ${need}.`);
  if (b.kind === 'bot' && amt > b.budget) return fail('budget', 'Over budget.');
  if (b.kind === 'user' && Number.isFinite(ctx.money) && amt > ctx.money) return fail('money', `You have ${ctx.money}; that bid is ${amt}.`);
  bid(lot, b, amt);
  return { ok: true, auctions: s };
}

// A user's proxy: the most they will pay. Each round the auction bids the
// minimum for them (through placeBid) until that is reached. ctx: { money }.
export function setProxy(auctions, lotId, bidderId, maxBid, ctx = {}) {
  const s = clone(auctions);
  const lot = s.lots.find((l) => l.id === lotId);
  if (!lot || lot.status !== 'open') return fail('closed', 'That auction is closed.');
  const b = lot.bidders[bidderId];
  if (!b || b.kind !== 'user') return fail('not-bidder', 'Join the auction first.');
  const max = Math.round(Number(maxBid) || 0);
  if (Number.isFinite(ctx.money) && max > ctx.money) return fail('money', `You have ${ctx.money}; that limit is ${max}.`);
  b.maxBid = max;
  b.money = Number.isFinite(ctx.money) ? ctx.money : null;
  return { ok: true, auctions: s };
}

// Users' proxies bid for them (the minimum, within their limit).
export function proxyTurn(auctions, lotId) {
  let s = clone(auctions);
  const lot0 = s.lots.find((l) => l.id === lotId);
  if (!lot0 || lot0.status !== 'open') return { auctions: s, bids: [] };
  const made = [];
  for (const id of Object.keys(lot0.bidders).sort()) {
    const lot = s.lots.find((l) => l.id === lotId);
    const b = lot.bidders[id];
    if (b.kind !== 'user' || !b.active || !(b.maxBid > 0) || lot.leader === id) continue;
    const need = minBid(lot);
    if (need > b.maxBid) continue;
    const res = placeBid(s, lotId, id, need, { money: b.money ?? undefined });
    if (res.ok) { s = res.auctions; made.push({ bidder: id, amount: need }); }
  }
  return { auctions: s, bids: made };
}

// A user leaves a lot (bots leave when the price passes their valuation).
export function dropOut(auctions, lotId, bidderId) {
  const s = clone(auctions);
  const b = s.lots.find((l) => l.id === lotId)?.bidders[bidderId];
  if (!b) return fail('not-bidder', 'Not bidding there.');
  b.active = false;
  return { ok: true, auctions: s };
}

// The computer-run bidders take their turn (seeded order and choices).
// Returns { auctions, bids: [{ bidder, amount }] }.
export function botTurn(auctions, lotId, rng = null) {
  let s = clone(auctions);
  const R = toRng(rng);
  const made = [];
  const lot0 = s.lots.find((l) => l.id === lotId);
  if (!lot0 || lot0.status !== 'open') return { auctions: s, bids: made };
  const ids = Object.keys(lot0.bidders).filter((id) => lot0.bidders[id].kind === 'bot');
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  for (const id of ids) {
    const lot = s.lots.find((l) => l.id === lotId);
    const b = lot.bidders[id];
    if (!b.active || lot.leader === id) continue;
    const st = AUCTION.STYLES[b.style] || AUCTION.STYLES.steady;
    const need = minBid(lot);
    const cap = Math.min(b.valuation, b.budget);
    if (need > cap) { b.active = false; continue; }
    if (R() >= st.chance) continue;
    const amount = Math.min(cap, need + (lot.leader ? increment(lot) * (st.jump - 1) : 0));
    const res = placeBid(s, lotId, id, amount);
    if (res.ok) { s = res.auctions; made.push({ bidder: id, amount }); }
  }
  return { auctions: s, bids: made };
}

// End a bidding round: a lot with no new bid this round closes (sold to the
// leader at or above the reserve, else unsold). Returns { auctions, closed, result }.
export function closeRound(auctions, lotId) {
  const s = clone(auctions);
  const lot = s.lots.find((l) => l.id === lotId);
  if (!lot || lot.status !== 'open') return { auctions: s, closed: false, result: null };
  const quiet = lot.lastBidRound < lot.round;
  lot.round++;
  if (!quiet && lot.round < AUCTION.MAX_ROUNDS) return { auctions: s, closed: false, result: null };
  lot.status = lot.leader && lot.price >= lot.reserve ? 'sold' : 'unsold';
  const winner = lot.status === 'sold' ? lot.bidders[lot.leader] : null;
  const result = { lotId, clubId: lot.clubId, name: lot.name, status: lot.status, price: lot.price, winner: winner ? { id: winner.id, kind: winner.kind, name: winner.name } : null };
  s.history.push({ ...result, week: s.week });
  return { auctions: s, closed: true, result };
}

// Claim a club the player has won. Returns { ok, auctions, owned, cost }.
export function claimLot(auctions, lotId, userId = 'me') {
  const s = clone(auctions);
  const lot = s.lots.find((l) => l.id === lotId);
  if (!lot || lot.status !== 'sold' || lot.leader !== userId) return fail('not-won', 'You did not win that club.');
  if (s.owned.some((o) => o.clubId === lot.clubId)) return fail('owned', 'You already own that club.');
  const owned = {
    clubId: lot.clubId, name: lot.name, since: s.week, paid: lot.price, value: lot.value, fans: lot.fans,
    staff: freshStaff(), matchMode: 'sim', balance: 0, ledger: [], mood: 50,
  };
  s.owned.push(owned);
  lot.status = 'claimed';
  return { ok: true, auctions: s, owned: clone(owned), cost: lot.price };
}

// One week of auctions: open lots when the world sends this off-season's
// computer-run clubs (ctx.clubs), then run the week's bidding rounds. The
// player's bids are placed with placeBid during the week.
// ctx: { week, clubs, userId }. Returns { auctions, events }.
export function auctionsWeek(auctions, ctx = {}, rng = null) {
  let s = clone(auctions);
  const R = toRng(rng);
  s.week = Number.isFinite(ctx.week) ? ctx.week : s.week + 1;
  const events = [];
  if ((ctx.clubs || []).length && !s.lots.some((l) => l.status === 'open')) {
    const res = openAuctions(s, ctx.clubs, ctx, R);
    s = res.auctions;
    for (const l of res.lots) events.push({ kind: 'lot-open', lotId: l.id, text: `${l.name} is up for auction (reserve ${l.reserve}). ${AUCTION.DEMO ? AUCTION.DEMO_LABEL : ''}`.trim() });
  }
  const userId = ctx.userId || 'me';
  for (const lot of s.lots.filter((l) => l.status === 'open')) {
    for (let r = 0; r < AUCTION.ROUNDS_PER_WEEK; r++) {
      s = proxyTurn(s, lot.id).auctions;
      const wasLeader = s.lots.find((l) => l.id === lot.id).leader;
      s = botTurn(s, lot.id, R).auctions;
      const now = s.lots.find((l) => l.id === lot.id);
      if (wasLeader === userId && now.leader !== userId) events.push({ kind: 'outbid', lotId: lot.id, text: `You have been outbid for ${now.name} (now ${now.price}).` });
      const res = closeRound(s, lot.id);
      s = res.auctions;
      if (res.closed) {
        const r0 = res.result;
        events.push({ kind: r0.status, lotId: lot.id, text: r0.status === 'sold' ? `${r0.name} sold for ${r0.price} to ${r0.winner.kind === 'user' ? 'you' : r0.winner.name}.` : `${r0.name} did not reach its reserve.` });
        break;
      }
    }
  }
  return { auctions: s, events };
}

// Run one lot to the end for a user with a proxy limit of maxBid (0 = only
// watching). Returns { auctions, result }.
export function runLot(auctions, lotId, user = { id: 'me', maxBid: 0 }, rng = null) {
  let s = clone(auctions);
  const R = toRng(rng);
  const id = user.id || 'me';
  if (user.maxBid > 0) {
    s = joinLot(s, lotId, { ...user, id }).auctions;
    const res = setProxy(s, lotId, id, user.maxBid, { money: user.money });
    if (res.ok) s = res.auctions;
  }
  for (let r = 0; r < AUCTION.MAX_ROUNDS + 1; r++) {
    const lot = s.lots.find((l) => l.id === lotId);
    if (!lot || lot.status !== 'open') break;
    s = proxyTurn(s, lotId).auctions;
    s = botTurn(s, lotId, R).auctions;
    const res = closeRound(s, lotId);
    s = res.auctions;
    if (res.closed) return { auctions: s, result: res.result };
  }
  return { auctions: s, result: null };
}

// ---------------------------------------------------------------- ownership
export function setMatchMode(owned, mode) {
  if (mode !== 'play' && mode !== 'sim') return fail('mode', 'Choose to play or to simulate the matches.');
  return { ok: true, owned: { ...clone(owned), matchMode: mode } };
}

// A week of owning a club: sponsorship, gate and results in; staff and
// squad wages out. ctx: { results: [{ won }], home (a home match), squadWages }.
// Returns { owned, report: { income, costs, net } }.
export function ownerWeek(owned, ctx = {}) {
  const o = clone(owned);
  const wins = (ctx.results || []).filter((r) => r.won).length;
  const losses = (ctx.results || []).length - wins;
  o.fans = clamp((o.fans ?? 0.5) + (wins - losses) * AUCTION.FAN_WIN, 0, 1);
  const income = Math.round(o.value * AUCTION.SPONSOR_SHARE + (ctx.home ? o.fans * AUCTION.GATE_PER_FAN : 0) + wins * AUCTION.WIN_BONUS);
  const costs = Math.round(staffView(o.staff).wages + (ctx.squadWages || 0));
  o.balance = Math.round(o.balance + income - costs);
  o.ledger.push({ income, costs });
  while (o.ledger.length > 26) o.ledger.shift();
  o.mood = clamp(Math.round(o.mood + (wins - losses) * 2 + (income >= costs ? 1 : -2)), 0, 100);
  return { owned: o, report: { income, costs, net: income - costs } };
}
