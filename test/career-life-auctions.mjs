// Career life, auctions and ownership: only retired players may buy, only
// computer-run clubs go on the block, every bid (bot or player) goes through
// the same rules, bots never bid past their valuation or budget, the reserve
// holds, the demo is labelled, and an owned club has staff, finances and a
// play-or-simulate choice. Measured numbers only.
import assert from 'node:assert/strict';
import * as Au from '../src/career/auctions.js';
import * as S from '../src/career/staff.js';
import { seededRandom } from '../src/constants.js';

const rng = (s) => seededRandom(s);
const bad = (r, reason) => { assert.equal(r.ok, false); if (reason) assert.equal(r.reason, reason); assert.ok(r.message); };
const CLUBS = [
  { id: 'c1', name: 'Willowmere PC', level: 5, fans: 0.6, facilities: 0.5 },
  { id: 'c2', name: 'Stonebrook Paddle Club', level: 3.5, fans: 0.3, facilities: 0.4 },
  { id: 'c3', name: 'A Human Club', level: 6, computer: false },
];

// who may bid; what goes on the block; the demo label
{
  bad(Au.auctionEligible({ retired: false }), 'not-retired');
  assert.ok(Au.auctionEligible({ retired: true }).ok);
  const a = Au.freshAuctions({ week: 40 });
  assert.ok(a.v === 1 && a.demo === true && /Demo/.test(a.label), 'clearly marked as a demo');
  const { auctions, lots } = Au.openAuctions(a, CLUBS, { week: 40 }, rng(3));
  assert.deepEqual(lots.map((l) => l.clubId), ['c1', 'c2'], 'only computer-run clubs');
  assert.deepEqual(auctions, Au.openAuctions(a, CLUBS, { week: 40 }, rng(3)).auctions, 'deterministic');
  assert.deepEqual(JSON.parse(JSON.stringify(auctions)), auctions, 'JSON-safe');
  const lot = auctions.lots[0];
  assert.ok(lot.reserve < lot.value && Object.values(lot.bidders).every((b) => b.kind === 'bot' && /demo bidder/.test(b.name)), 'named, labelled demo bidders');
  console.log(`club values: ${auctions.lots.map((l) => `${l.name} ${l.value} (reserve ${l.reserve}, ${Object.keys(l.bidders).length} bidders)`).join('; ')}`);
  assert.ok(auctions.lots[0].value > auctions.lots[1].value, 'a stronger club is worth more');
}

// bidding rules: the same for everyone
{
  let s = Au.openAuctions(Au.freshAuctions({ week: 40 }), CLUBS.slice(0, 1), {}, rng(5)).auctions;
  const lot = s.lots[0];
  bad(Au.placeBid(s, lot.id, 'me', 50000), 'not-bidder');
  s = Au.joinLot(s, lot.id, { id: 'me', name: 'You' }).auctions;
  bad(Au.placeBid(s, lot.id, 'me', 10), 'too-low');
  bad(Au.placeBid(s, lot.id, 'me', Au.minBid(lot), { money: 5 }), 'money');
  const ok = Au.placeBid(s, lot.id, 'me', Au.minBid(lot), { money: 1e9 });
  assert.ok(ok.ok);
  s = ok.auctions;
  bad(Au.placeBid(s, lot.id, 'me', Au.minBid(s.lots[0]) + 1000), 'leading');
  // bots respond through the same placeBid, within their limits
  const t = Au.botTurn(s, lot.id, rng(1));
  for (const b of t.bids) {
    const bidder = t.auctions.lots[0].bidders[b.bidder];
    assert.ok(b.amount <= bidder.valuation && b.amount <= bidder.budget, 'a bot never bids past its valuation or budget');
  }
}

// whole lots: bots alone, a player with a proxy, a reserve that holds
{
  const runs = [];
  for (let seed = 1; seed <= 200; seed++) {
    const opened = Au.openAuctions(Au.freshAuctions({}), CLUBS.slice(0, 1), {}, rng(seed)).auctions;
    const lot = opened.lots[0];
    const botsOnly = Au.runLot(opened, lot.id, { id: 'me', maxBid: 0 }, rng(seed + 1)).result;
    const top = Math.max(...Object.values(lot.bidders).map((b) => Math.min(b.valuation, b.budget)));
    assert.ok(botsOnly.price <= top, 'never above what the keenest bot would pay');
    if (botsOnly.status === 'sold') assert.ok(botsOnly.price >= lot.reserve);
    const rich = Au.runLot(opened, lot.id, { id: 'me', maxBid: lot.value * 2, money: 1e9 }, rng(seed + 1)).result;
    const shy = Au.runLot(opened, lot.id, { id: 'me', maxBid: Math.round(lot.value * 0.5), money: 1e9 }, rng(seed + 1)).result;
    runs.push({ bots: botsOnly, rich, shy, value: lot.value, top });
    assert.equal(rich.winner?.kind, 'user', 'a player willing to pay more than every bot wins');
    assert.ok(rich.price <= top + Au.minBid({ ...lot, leader: 'x', price: 0 }) + 1, 'and pays about one raise over the last bot (proxy bidding)');
    assert.notEqual(shy.winner?.kind, 'user', 'a low limit loses');
  }
  const sold = runs.filter((r) => r.bots.status === 'sold');
  const meanShare = (list, key) => list.reduce((t, r) => t + r[key].price / r.value, 0) / list.length;
  console.log(`200 auctions: bots alone sold ${sold.length} (mean price ${meanShare(sold, 'bots').toFixed(2)} x value); a player with a high limit won all, paying ${meanShare(runs, 'rich').toFixed(2)} x value on average`);
  // a reserve nobody reaches: unsold
  const opened = Au.openAuctions(Au.freshAuctions({}), CLUBS.slice(0, 1), {}, rng(9)).auctions;
  const noBots = JSON.parse(JSON.stringify(opened));
  noBots.lots[0].bidders = {};
  const lone = Au.runLot(noBots, noBots.lots[0].id, { id: 'me', maxBid: Math.round(noBots.lots[0].reserve * 0.8), money: 1e9 }, rng(1)).result;
  assert.equal(lone.status, 'unsold', 'below the reserve, the club stays unsold');
}

// the off-season week flow and ownership
{
  let s = Au.freshAuctions({ week: 48 });
  const w1 = Au.auctionsWeek(s, { week: 48, clubs: CLUBS }, rng(2));
  s = w1.auctions;
  assert.ok(w1.events.some((e) => e.kind === 'lot-open' && /Demo/.test(e.text)), 'lots open, labelled as a demo');
  const lot = s.lots.find((l) => l.clubId === 'c2');
  s = Au.joinLot(s, lot.id, { id: 'me', name: 'You' }).auctions;
  s = Au.setProxy(s, lot.id, 'me', lot.value * 3, { money: 1e9 }).auctions;
  let won = null;
  for (let w = 49; w <= 60 && !won; w++) {
    const r = Au.auctionsWeek(s, { week: w }, rng(w));
    s = r.auctions;
    won = r.events.find((e) => e.lotId === lot.id && e.kind === 'sold') || null;
  }
  assert.ok(won && /to you/.test(won.text), `the player wins with a proxy limit: ${won?.text}`);
  bad(Au.claimLot(s, s.lots.find((l) => l.clubId === 'c1').id), 'not-won');
  const c = Au.claimLot(s, lot.id);
  assert.ok(c.ok && c.cost > 0 && c.owned.clubId === 'c2' && c.owned.matchMode === 'sim');
  // owning: staff hired with staff.js on the club's own slice, play or simulate, finances
  let o = c.owned;
  let st = S.staffMarket(o.staff, { week: 60, level: 4, nation: 'GBR' }, rng(4)).staff;
  st = S.hire(st, st.market.find((m) => m.role === 'coach').id, { week: 60, money: 1e9 }).staff;
  o = { ...o, staff: st };
  assert.equal(Au.setMatchMode(o, 'play').owned.matchMode, 'play');
  bad(Au.setMatchMode(o, 'watch'), 'mode');
  const good = Au.ownerWeek(o, { results: [{ won: true }, { won: true }], home: true, squadWages: 500 });
  const poor = Au.ownerWeek(o, { results: [{ won: false }], home: false, squadWages: 500 });
  console.log(`an owned club's week: two home wins net ${good.report.net}, an away loss net ${poor.report.net}`);
  assert.ok(good.report.net > poor.report.net && good.owned.fans > poor.owned.fans && good.report.costs > 0, 'results, fans and wages drive the books');
}

console.log('career-life auctions tests passed.');
