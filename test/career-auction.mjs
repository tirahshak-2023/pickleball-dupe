// The agent and the player auction (career progression Slice 4, design 2026-12-12 §9.13, §9.15): the agency's letter
// (gate 16), signing an agent, the leagues they work with, the base price, retention, the auction rounds, the
// salary per season and its length, sold and unsold, stopping a club, and the Pro stage. Pure logic, plus headless
// careers on the autopilot.
import assert from 'node:assert/strict';
import * as C from '../src/career/index.js';
import * as PA from '../src/career/auction.js';
import * as AP from '../src/career/autopilot.js';
import * as Story from '../src/career/story.js';
import { isOpen } from '../src/career/unlocks.js';
import { seasonOf, weekOfSeason } from '../src/career/calendar.js';

const make = (seed = 41, gender = 'f') => { const c = C.newCareer({ name: 'Ada Kim', gender, age: 20, nation: 'USA', seed, story: true }); C.storyAuto(c); return c; };
const squadsConsistent = (c) => {
  const seen = new Map();
  for (const club of Object.values(c.world.clubs)) for (const id of club.squad) {
    assert.ok(!seen.has(id), `${id} is in one squad only (${seen.get(id)} and ${club.id})`);
    seen.set(id, club.id);
    if (id !== 'me') assert.equal(c.world.players[id].club, club.id, `${id} knows its club`);
  }
  for (const p of Object.values(c.world.players)) if (p.club) assert.equal(seen.get(p.id), p.club, `${p.id}'s club has them`);
};

// ---------------------------------------------------------------- the auction on its own
{
  const c = make(5);
  c.me.level = 4.6;
  assert.deepEqual(PA.leaguesFor(c), [], 'no agent, no leagues');
  assert.equal(PA.enterPool(c, 'fair').ok, false, 'only an agent can enter you');
  c.agent = { id: c.world.agents[0], tier: 'basic', season: seasonOf(c.week), signed: c.week };
  assert.deepEqual(PA.leaguesFor(c), ['americas'], 'a basic agent: the home league');
  c.agent.tier = 'standard'; assert.equal(PA.leaguesFor(c).length, 2, 'standard: two leagues');
  c.agent.tier = 'elite'; assert.deepEqual(PA.leaguesFor(c), ['americas', 'euroafrica', 'asiapacific'], 'elite: all three, home first');
  c.agent.tier = 'basic';
  // base prices
  const v = PA.myValue(c);
  assert.ok(v > 5000 && v < 40000, `you are worth a believable salary (${v})`);
  const lo = Math.round(v * PA.PA.BASES.low / 50) * 50, hi = Math.round(v * PA.PA.BASES.high / 50) * 50;
  assert.ok(lo < hi);
  // a lot: prices rise, the leader changes each bid, the winner is the last bidder
  const lot = PA.runLot(c, 'americas', 'me', lo);
  assert.ok(lot.sold, 'a low base sells');
  for (let i = 1; i < lot.bids.length; i++) {
    assert.ok(lot.bids[i].price > lot.bids[i - 1].price, 'each bid is higher');
    assert.notEqual(lot.bids[i].club, lot.bids[i - 1].club, 'nobody bids against themselves');
  }
  assert.equal(lot.club, lot.bids[lot.bids.length - 1].club);
  assert.equal(lot.price, lot.bids[lot.bids.length - 1].price);
  assert.ok(lot.seasons >= 1 && lot.seasons <= 3, 'the club sets 1 to 3 seasons');
  assert.deepEqual(PA.runLot(c, 'americas', 'me', lo), lot, 'the same lot runs the same way (seeded)');
  // stopping the winner: someone else buys, or nobody
  const blocked = PA.runLot(c, 'americas', 'me', lo, { block: lot.club });
  assert.ok(!blocked.bids.some((b) => b.club === lot.club), 'a stopped club never bids');
  // a base far above any club's view: unsold
  const none = PA.runLot(c, 'americas', 'me', v * 20);
  assert.equal(none.sold, false, 'too high a base goes unsold');
  assert.equal(none.bids.length, 0);
  // retention: clubs keep the best of their ending contracts, the rest go into the pool
  const season = seasonOf(c.week);
  let ending = 0;
  for (const club of Object.values(c.world.clubs).filter((x) => x.nation && ['USA', 'CAN', 'MEX', 'BRA'].includes(x.nation))) ending += club.squad.filter((id) => id !== 'me' && c.world.players[id].contract.until <= season).length;
  const rel = PA.releases(c, 'americas', season);
  assert.ok(rel.length < ending || ending === 0, `some ending contracts are retained (${rel.length} of ${ending} released)`);
}

// ---------------------------------------------------------------- a league's auction moves the computer players
{
  const c = make(9);
  // contracts end this season for a few players: they go into the pool
  const season = seasonOf(c.week);
  let n = 0;
  for (const p of Object.values(c.world.players)) if (p.club && c.world.clubs[p.club] && ['USA', 'CAN'].includes(c.world.clubs[p.club].nation) && n < 12) { p.contract.until = season; n++; }
  const before = Object.values(c.world.players).filter((p) => p.club).length;
  const sum = PA.runAuction(c, 'americas');
  assert.ok(sum.lots >= 4, `the pool has players (${sum.lots})`);
  assert.ok(sum.sold >= 1, 'some are sold');
  squadsConsistent(c);
  for (const p of Object.values(c.world.players)) if (p.club && p.contract) assert.ok(p.contract.until >= season, 'every contract runs at least to this season');
  assert.equal(PA.runAuction(c, 'americas'), sum, 'a league sells once a season');
  assert.ok(Object.values(c.world.players).filter((p) => p.club).length <= before, 'nobody appears from nowhere');
}

// ---------------------------------------------------------------- a career: the agent, the pool, sold, Pro
{
  const c = make(11);
  const r = AP.until(c, 'national', { maxWeeks: 300 });
  assert.equal(C.careerHome(c).agent, null, 'before the agency writes, no agent anywhere on the home');
  let weeks = 0;
  while (!isOpen(c, 'agents') && weeks < 600) { AP.week(c); weeks++; }
  assert.ok(isOpen(c, 'agents'), 'the agency writes after a good National Championship');
  assert.ok((c.nc?.best ?? -1) >= 1 || (c.me.caps || 0) >= 1, 'the agents gate: the last 16 or a cap');
  while (c.stage !== 'pro' && weeks < 900) { AP.week(c); weeks++; }
  assert.equal(c.stage, 'pro', 'bought at an auction: the Pro stage');
  assert.ok(c.agent, 'with an agent');
  const e = Object.values(c.pauction.seasons).find((x) => Object.values(x.results).some((y) => y.sold));
  const sale = Object.values(e.results).find((y) => y.sold);
  assert.equal(c.me.club, sale.club, 'you play for the club that bought you');
  assert.equal(c.me.contract.salary, sale.price, 'the winning bid is the salary per season');
  assert.equal(c.me.contract.pay, Math.round(sale.price / PA.PA.SEASON_PAY_WEEKS), 'paid weekly over the season');
  assert.equal(c.me.contract.until, seasonOf(c.week) + sale.seasons, 'for the seasons the club set');
  assert.ok(c.world.clubs[c.me.club].squad.includes('me'), 'in the squad');
  squadsConsistent(c);
  const seen = c.moments.seen || {};
  for (const id of ['open-agents', 'agent-meeting', 'pool-meeting', 'auction-day', 'auction-sold', 'owner-call']) assert.ok(seen[id] || c.moments.log?.some?.((x) => x.id === id), `${id} played`);
  AP.week(c);
  assert.ok(isOpen(c, 'clubs'), 'the club opens the week after');
}

// ---------------------------------------------------------------- unsold: back to the circuit, the pool again next season
{
  const c = make(12);
  AP.until(c, 'national', { maxWeeks: 300 });
  let weeks = 0;
  while (!isOpen(c, 'auction') && weeks < 700) { AP.week(c); weeks++; }
  assert.ok(isOpen(c, 'auction'), 'the auction opens once an agent is signed');
  // go to the week before the first auction, then set a base no club will pay
  while (!PA.myEntry(c) && weeks < 800) { AP.week(c); weeks++; }
  const e = PA.myEntry(c);
  assert.ok(e, 'your name is in the pool');
  e.price = 10_000_000;
  const s = seasonOf(c.week);
  while (seasonOf(c.week) === s && weeks < 900) { AP.week(c); weeks++; }
  assert.equal(e.done, true, 'the auctions ran');
  assert.ok(Object.values(e.results).every((x) => !x.sold), 'unsold');
  assert.equal(c.me.club, null, 'no club');
  assert.notEqual(c.stage, 'pro', 'still on the circuit');
  assert.ok(c.moments.seen?.['auction-unsold'] || c.moments.seen?.['unsold-veteran'], 'the agent talks it through');
  // next season: the pool again
  while (!PA.myEntry(c) && weeks < 1000) { AP.week(c); weeks++; }
  assert.ok(PA.myEntry(c), 'the pool again next season');
}

// ---------------------------------------------------------------- staged careers join leagues only at the auction
{
  const c = make(13);
  AP.until(c, 'national', { maxWeeks: 300 });
  let weeks = 0, offers = 0;
  while (c.stage !== 'pro' && weeks < 260) { AP.week(c); weeks++; offers += c.offers.filter((o) => o.kind === 'club' || o.kind === 'trial').length; }
  assert.equal(offers, 0, 'no direct club offers or trials before the auction');
}

// ---------------------------------------------------------------- scenes render
{
  const c = make(14);
  AP.until(c, 'national', { maxWeeks: 300 });
  c.agent = { id: c.world.agents[0], tier: 'basic', season: seasonOf(c.week), signed: c.week, commission: 0.04, style: 'steady' };
  for (const id of ['open-agents', 'agent-meeting', 'paperwork', 'open-auction', 'pool-meeting', 'auction-unsold', 'unsold-veteran', 'agent-pushes', 'agent-leave']) {
    const v = Story.view(c, id);
    assert.ok(v && v.lines.length && v.choices.length, `${id} renders`);
    for (const l of v.lines) assert.ok(!/undefined|NaN|\[object/.test(l.text), `${id}: clean line "${l.text}"`);
  }
  const mv = Story.view(c, 'agent-meeting');
  assert.ok(mv.extra.list.length >= 1, 'the agencies are on the table');
}
console.log('career-auction: ok');
