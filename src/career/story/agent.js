// Story moments of the agent and the player auction (design 2026-12-12 §9.13 the agent, §9.15 the player auction).
// The agent is a service you pay for each season; they put your name in a league's pool, and clubs bid for you in
// the auction hall. Plain language. Every moment is a scene; every choice changes something.
import { register } from '../story.js';
import * as PA from '../auction.js';
import { agentList, currentAgent, AGENTS, TIER_ORDER } from '../agents.js';
import { seasonOf, weekOfSeason } from '../calendar.js';

const usd = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
const flag = (c, f) => !!c.moments?.flags?.[f];
const setFlag = (c, f) => { c.moments.flags[f] = c.week; };
const season = (c) => seasonOf(c.week);
const clubName = (c, id) => c.world.clubs[id]?.name || 'a club';
// the agent stands in the scenes as 'agent'; the buying club's owner as 'owner'
function agentCast(c) { if (c.agent) c.cast = { ...(c.cast || {}), agent: c.agent.id }; }
function ownerCast(c) { const cl = c.world.clubs[c.me.club]; if (cl) c.cast = { ...(c.cast || {}), owner: cl.staff.owner, clubmanager: cl.staff.manager }; agentCast(c); }
// the best agent of each tier who would take you on (the meeting's table)
function offers(c) {
  const list = agentList(c, season(c)).filter((a) => a.willing);
  return TIER_ORDER.map((t) => list.filter((a) => a.tier === t).sort((a, b) => a.fee - b.fee)[0]).filter(Boolean);
}
const tierWords = { basic: 'Registration and paperwork, your home league only', standard: 'Contract work and two leagues', elite: 'The best contracts, every league, advertising' };
const myAuction = (c) => PA.myEntry(c);
const lastResult = (c) => { const e = myAuction(c); if (!e) return null; const done = Object.values(e.results); return done[done.length - 1] || null; };

register([
  // ---------------------------------------------------------------- 9.13 the agent
  {
    stage: 'national', id: 'open-agents', scene: 'letter', set: 'home', cast: ['me'], title: 'An agency writes', kicker: 'The post', opens: 'agents',
    lines: [['me', 'A letter on thick paper from a sports agency.']],
    extra: (c) => ({ panel: { kind: 'letter', from: 'A sports agency', title: 'Representation', body: [`Dear ${c.me.name},`, 'We follow the National Championship closely, and we liked what we saw.', 'An agent can put your name in front of the leagues: clubs buy their players at auction, and only agents can enter players.', 'We would like to meet you.'] } }),
    choices: [
      { id: 'meet', label: 'Agree to meet', fx: { mood: 3 }, next: ['agent-meeting'] },
      { id: 'later', label: 'Not yet', fx: { mood: 0 } },
    ],
  },
  {
    stage: 'national', id: 'agent-meeting', repeat: 'any', scene: 'meeting', set: 'boardroom', cast: ['me'], title: 'Agents', kicker: 'At the agency',
    lines: [
      ['me', 'Agents who would take you on. Each one takes a fee for the season and a cut of your contracts.'],
    ],
    extra: (c) => ({ list: offers(c).map((a) => ({ title: `${a.tierName}: ${a.name}`, text: `${a.agency}. ${usd(a.fee)} for the season, ${Math.round(a.commission * 100)}% of contracts. ${tierWords[a.tier]}.`, sub: a.pitch })) }),
    choices: [
      ...['basic', 'standard', 'elite'].map((t) => ({
        id: t, label: (x) => { const a = offers(x.career).find((o) => o.tier === t); return a ? `Sign ${a.name} (${AGENTS.TIERS[t].name}, ${usd(a.fee)})` : t; },
        when: (c) => { const a = offers(c).find((o) => o.tier === t); return !!a && c.money >= a.fee && !currentAgent(c, season(c)); },
        fx: { mood: 3 },
        run: (c, x, d, api) => { const a = offers(c).find((o) => o.tier === t); const r = api.signAgent(a.id); if (r.ok) agentCast(c); return r.ok ? { ok: true, next: ['paperwork'] } : r; },
      })),
      { id: 'wait', label: 'I will think about it', fx: { mood: 0 } },
    ],
  },
  {
    stage: 'national', id: 'paperwork', repeat: 'any', scene: 'letter', set: 'home', cast: ['me'], title: 'Paperwork', kicker: 'The post',
    lines: [['me', 'The agency’s paperwork, signed and filed.']],
    extra: (c) => ({ panel: { kind: 'letter', from: c.agent ? `${c.world.people[c.agent.id]?.agency || 'Your agency'}` : 'Your agency', title: 'Done', body: c.me.club ? [`Your contract with ${clubName(c, c.me.club)} is registered with the league.`, `${usd(c.me.contract?.salary || (c.me.contract?.pay || 0) * 36)} a season, until the end of season ${c.me.contract?.until}.`] : [`You are represented this season (${AGENTS.TIERS[c.agent?.tier || 'basic'].name}).`, `Leagues we work with: ${PA.leaguesFor(c).map(PA.leagueName).join(', ')}.`] } }),
    choices: [{ id: 'ok', label: 'File it', fx: {} }],
  },
  {
    id: 'agent-call', stage: 'national', hook: 'week', order: 30, repeat: 5, scene: 'phone', set: 'home', cast: ['agent'], title: 'Your agent', kicker: 'Calling', prep: (c) => agentCast(c),
    when: (c) => !!currentAgent(c, season(c)) && !c.me.club && c.week - (c.agent?.signed || 0) >= 3 && !(weekOfSeason(c.week) >= 33),
    lines: [
      ['agent', (t) => (t.career.week % 2 ? 'A promoter wants players for a paid exhibition next weekend. Six hundred dollars, one evening, a long drive.' : 'A club runs a coaching day for juniors. They pay three hundred to have you there.')],
    ],
    choices: [
      { id: 'go', label: 'Yes, do it', fx: { mood: 1 }, run: (c, x, d, api) => { api.earn(c.week % 2 ? 600 : 300, c.week % 2 ? 'Exhibition fee' : 'Coaching day'); api.tired(c.week % 2 ? 0.08 : 0.03); c.agentRefusals = 0; return { ok: true }; } },
      { id: 'no', label: 'Not this time', fx: {}, run: (c) => { c.agentRefusals = (c.agentRefusals || 0) + 1; return { ok: true, next: c.agentRefusals >= 3 ? ['agent-pushes'] : [] }; } },
    ],
  },
  {
    stage: 'national', id: 'agent-pushes', repeat: 'any', scene: 'phone', set: 'home', cast: ['agent'], title: 'Your agent', kicker: 'Calling', prep: (c) => agentCast(c),
    lines: [
      ['agent', 'Three leads, three noes. I am not complaining, you pay me either way. But clubs ask me who you are, and I want to have something to tell them.'],
    ],
    choices: [
      { id: 'fair', label: 'Fair. Send me the next one.', fx: { mood: 0 }, run: (c) => { c.agentRefusals = 0; return { ok: true }; } },
      { id: 'focus', label: 'I am training. That is my answer.', fx: { mood: 1 }, run: (c) => { c.agentRefusals = 0; return { ok: true }; } },
    ],
  },
  {
    id: 'bad-lead', stage: 'national', hook: 'week', order: 31, repeat: 18, scene: 'phone', set: 'home', cast: ['agent'], title: 'Your agent', kicker: 'Calling', prep: (c) => agentCast(c),
    when: (c) => !!currentAgent(c, season(c)) && !c.me.club && c.week % 7 === 3 && c.week - (c.agent?.signed || 0) >= 6,
    lines: [['agent', 'Big money: two thousand for a weekend of exhibitions abroad. The catch: you fly back the night before your next tournament.']],
    choices: [
      { id: 'take', label: 'Take the money', fx: { mood: -1 }, run: (c, x, d, api) => { api.earn(2000, 'Exhibition weekend'); api.tired(0.2); api.risk(0.05); return { ok: true }; } },
      { id: 'refuse', label: 'No. My body comes first.', fx: { mood: 1 } },
    ],
  },
  {
    id: 'agent-renew', stage: 'national', hook: 'week', order: 9, repeat: 'any', scene: 'meeting', set: 'boardroom', cast: ['agent', 'me'], title: 'A new season', kicker: 'At the agency', prep: (c) => agentCast(c),
    when: (c) => !!c.agent && !currentAgent(c, season(c)) && !flag(c, 'renew-' + season(c)),
    lines: [
      ['agent', 'New season, new fee. Do we carry on as we are?'],
    ],
    extra: (c) => ({ list: offers(c).map((a) => ({ title: `${a.tierName}: ${a.name}`, text: `${usd(a.fee)} for the season. ${tierWords[a.tier]}.` })) }),
    choices: [
      { id: 'same', label: 'Carry on', when: (c) => { const a = agentList(c, season(c)).find((x) => x.id === c.agent.id); return !!a?.willing && c.money >= a.fee; }, fx: {}, run: (c, x, d, api) => { setFlag(c, 'renew-' + season(c)); return api.signAgent(c.agent.id); } },
      { id: 'up', label: 'I want a bigger agency', when: (c) => offers(c).some((o) => TIER_ORDER.indexOf(o.tier) > TIER_ORDER.indexOf(c.agent.tier) && c.money >= o.fee), fx: { mood: 1 }, run: (c, x, d, api) => { setFlag(c, 'renew-' + season(c)); const o = offers(c).filter((o2) => TIER_ORDER.indexOf(o2.tier) > TIER_ORDER.indexOf(c.agent.tier) && c.money >= o2.fee).pop(); const r = api.signAgent(o.id); if (r.ok) agentCast(c); return r; } },
      { id: 'leave', label: 'I will stop here', fx: { mood: -1 }, run: (c) => { setFlag(c, 'renew-' + season(c)); return { ok: true, next: ['agent-leave'] }; } },
    ],
  },
  {
    stage: 'national', id: 'agent-leave', repeat: 'any', scene: 'letter', set: 'home', cast: ['me'], title: 'The agency', kicker: 'The post',
    lines: [['me', 'The agency confirms it no longer represents you.']],
    extra: (c) => ({ panel: { kind: 'letter', from: c.world.people[c.agent?.id]?.agency || 'The agency', title: 'End of representation', body: [`Dear ${c.me.name},`, 'As you asked, we no longer represent you. Your name will not be in any auction pool unless an agent puts it there.', 'Good luck.'] } }),
    choices: [{ id: 'ok', label: 'Close the letter', fx: {}, run: (c) => { c.agent = null; return { ok: true }; } }],
  },

  // ---------------------------------------------------------------- 9.15 the player auction
  {
    stage: 'national', id: 'open-auction', scene: 'letter', set: 'home', cast: ['me'], title: 'The leagues', kicker: 'From your agent', opens: 'auction',
    lines: [['me', 'Your agent sends the leagues’ auction calendar.']],
    extra: (c) => ({ panel: { kind: 'letter', from: 'Your agent', title: 'The player auctions', body: ['Every league buys its players at an auction once a season, one league a week at the end of the season.', `I work with: ${PA.leaguesFor(c).map((l) => `${PA.leagueName(l)} (week ${PA.PA.WEEK[l]})`).join(', ')}.`, 'Clubs bid for you in rounds. The winning bid is your salary for each season; the club decides for how many seasons, one to three.', 'Before each auction we sit down and set your base price.'] } }),
    choices: [{ id: 'ok', label: 'Got it', fx: { mood: 2 } }],
  },
  {
    id: 'pool-meeting', stage: 'national', hook: 'week', order: 11, repeat: 'any', scene: 'meeting', set: 'boardroom', cast: ['agent', 'me'], title: 'Your base price', kicker: 'With your agent', prep: (c) => agentCast(c),
    when: (c) => c.unlocks?.got?.auction !== undefined && !!currentAgent(c, season(c)) && !c.me.club && !myAuction(c) && !flag(c, 'pool-' + season(c)) && weekOfSeason(c.week) >= 28 && weekOfSeason(c.week) <= 35 && PA.leaguesFor(c).some((l) => PA.auctionWeek(season(c), l) > c.week),
    lines: [
      ['agent', (t) => `Auction time. A club of your level would pay about ${usd(PA.myValue(t.career))} a season for you.`],
      ['agent', 'The base price is where the bidding starts. Set it high and you may go unsold. Low, and a club gets a bargain, but someone will bid.'],
    ],
    extra: (c) => ({ wallet: [{ label: 'What you are worth to a club', value: usd(PA.myValue(c)) }, ...Object.entries(PA.PA.BASES).map(([k, v]) => ({ label: `${k[0].toUpperCase() + k.slice(1)} base`, value: usd(Math.round(PA.myValue(c) * v / 50) * 50) })), { label: 'Leagues', value: PA.leaguesFor(c).map(PA.leagueName).join(', ') }] }),
    choices: [
      ...['low', 'fair', 'high'].map((b) => ({ id: b, label: (t) => `${b === 'low' ? 'Low' : b === 'fair' ? 'Fair' : 'High'}: ${usd(Math.round(PA.myValue(t.career) * PA.PA.BASES[b] / 50) * 50)}`, fx: { mood: b === 'high' ? 1 : 0 }, run: (c) => { setFlag(c, 'pool-' + season(c)); return PA.enterPool(c, b); } })),
      { id: 'skip', label: 'Not this season', fx: {}, run: (c) => { setFlag(c, 'pool-' + season(c)); return { ok: true }; } },
    ],
  },
  {
    id: 'auction-wait', stage: 'national', hook: 'week', order: 12, repeat: 'any', scene: 'phone', set: 'home', cast: ['agent'], title: 'Rumours', kicker: 'Calling', prep: (c) => agentCast(c),
    when: (c) => { const n = PA.myNextAuction(c); return !!n && PA.auctionWeek(season(c), n) === c.week + 1 && !flag(c, 'wait-' + c.week); },
    lines: [
      ['agent', (t) => { const n = PA.myNextAuction(t.career); const i = n ? PA.interestNow(t.career, n) : []; return i.length ? `The ${PA.leagueName(n)} auction is next week. ${i.slice(0, 2).map((id) => clubName(t.career, id)).join(' and ')} ${i.length > 1 ? 'have' : 'has'} asked about you.` : `The ${PA.leagueName(n)} auction is next week. It is quiet. That can change on the day.`; }],
    ],
    choices: [
      { id: 'ok', label: 'Thanks for telling me', fx: { flag: (c) => 'wait-' + c.week } },
      { id: 'nerves', label: 'I will not sleep', fx: { mood: -1, flag: (c) => 'wait-' + c.week } },
    ],
  },
  {
    id: 'auction-day', stage: 'national', hook: 'week', order: 13, repeat: 'any', scene: 'auction', set: 'auction', cast: ['agent', 'me'], title: 'Auction day', kicker: (t) => PA.leagueName(PA.myAuctionNow(t.career) || ''), prep: (c) => agentCast(c),
    when: (c) => !!PA.myAuctionNow(c),
    lines: [
      ['agent', (t) => `${PA.leagueName(PA.myAuctionNow(t.career))} auction. Your name comes up after a few players of your level.`],
      ['agent', (t) => { const i = PA.interestNow(t.career, PA.myAuctionNow(t.career)); return i.length ? `${i.length} club${i.length > 1 ? 's have' : ' has'} a paddle ready for you. Is there one you do not want? I can tell them now.` : 'I do not see paddles up for you. We wait and see.'; }],
    ],
    extra: (c) => { const l = PA.myAuctionNow(c); const e = myAuction(c); const i = l ? PA.interestNow(c, l) : []; return { panel: { kind: 'auction', league: PA.leagueName(l), lot: c.me.name, base: e?.price || 0, clubs: i.map((id) => clubName(c, id)), bids: null } }; },
    choices: [
      { id: 'run', label: 'Let it run', fx: {}, run: (c, x, d, api) => runMine(c, null, api) },
      ...[0, 1].map((k) => ({
        id: `stop${k}`, label: (t) => { const l = PA.myAuctionNow(t.career); const id = l ? PA.interestNow(t.career, l)[k] : null; return id ? `Stop ${clubName(t.career, id)}` : 'Stop a club'; },
        when: (c) => { const l = PA.myAuctionNow(c); return !!l && PA.interestNow(c, l).length > k + 1; },
        fx: {}, run: (c, x, d, api) => { const l = PA.myAuctionNow(c); return runMine(c, PA.interestNow(c, l)[k], api); },
      })),
    ],
  },
  {
    stage: 'national', id: 'bidding-war', repeat: 'any', scene: 'auction', set: 'auction', cast: ['agent', 'me'], title: 'A bidding war', kicker: 'The auction hall', prep: (c) => agentCast(c),
    lines: [
      ['agent', (t) => { const r = lastResult(t.career); const top = r ? [...new Set(r.bids.slice(-4).map((b) => b.club))] : []; const names = top.map((id) => clubName(t.career, id)); return `${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]} will not let go. Look at the screen.`; }],
    ],
    extra: (c) => auctionPanel(c, false),
    choices: [{ id: 'watch', label: 'Keep watching', fx: { draw: 4, mood: 2 } }],
  },
  {
    stage: 'national', id: 'auction-sold', repeat: 'any', scene: 'auction', set: 'auction', cast: ['agent', 'me'], title: 'Sold', kicker: 'The auction hall', prep: (c) => ownerCast(c),
    lines: [
      ['agent', (t) => { const r = lastResult(t.career); return r ? `Sold. ${clubName(t.career, r.club)}, ${usd(r.price)} a season, for ${r.seasons} season${r.seasons > 1 ? 's' : ''}.` : 'Sold.'; }],
    ],
    extra: (c) => auctionPanel(c, true),
    choices: [{ id: 'yes', label: 'Breathe', fx: { mood: 8, draw: 6 }, next: ['owner-call'] }],
  },
  {
    stage: 'national', id: 'owner-call', repeat: 'any', scene: 'phone', set: 'home', cast: ['owner'], title: (t) => clubName(t.career, t.career.me.club), kicker: 'Calling', prep: (c) => ownerCast(c),
    lines: [
      ['owner', (t) => `${t.career.me.name}, welcome to ${clubName(t.career, t.career.me.club)}. We wanted you, and we paid for you. Now come and show everyone why.`],
      ['family', 'We saw it on the news. We are so proud of you.'],
    ],
    choices: [
      { id: 'thanks', label: 'Thank you. I will not let you down.', fx: { mood: 4, rel: { who: 'family', cause: 'proud' } }, next: ['paperwork'] },
      { id: 'ready', label: 'When do I start?', fx: { mood: 3, rel: { who: 'family', cause: 'proud' } }, next: ['paperwork'] },
    ],
  },
  {
    stage: 'national', id: 'bought-back', repeat: 'any', scene: 'auction', set: 'auction', cast: ['agent', 'me'], title: 'Back home', kicker: 'The auction hall', prep: (c) => agentCast(c),
    lines: [['agent', (t) => `${clubName(t.career, t.career.me.club)} let your contract run out, then bought you back. Cheaper for them, the same club for you.`]],
    choices: [
      { id: 'glad', label: 'I am glad to stay', fx: { mood: 3 } },
      { id: 'hurt', label: 'They could have kept me', fx: { mood: -1 } },
    ],
  },
  {
    stage: 'national', id: 'auction-unsold', repeat: 'any', scene: 'talk', set: 'boardroom', cast: ['agent', 'me'], title: 'Unsold', kicker: 'After the auction', prep: (c) => agentCast(c),
    lines: [
      ['agent', 'Nobody put a paddle up. It happens. It happened to people you have watched on television.'],
      ['agent', 'You go back to the circuit and the opens, and we try again next season. What do you want to change?'],
    ],
    extra: (c) => ({ panel: { kind: 'paper', masthead: 'Auction round-up', headline: 'Bargains, big buys and the unsold', standfirst: `${c.me.name} was among the players nobody bid for this year.` } }),
    choices: [
      { id: 'lower', label: 'Next time, a lower base price', fx: { mood: -1, flag: 'base-lower' } },
      { id: 'solo', label: 'Back to the opens. I will make them notice.', fx: { readiness: 0.05, mood: 0 } },
      { id: 'agent', label: 'I want a different agent', fx: { mood: -1 }, run: () => ({ ok: true, next: ['agent-leave'] }) },
    ],
  },
  {
    stage: 'national', id: 'unsold-veteran', repeat: 'any', scene: 'talk', set: 'boardroom', cast: ['agent', 'me'], title: 'Another year', kicker: 'After the auction', prep: (c) => agentCast(c),
    lines: [['agent', 'Unsold again. Clubs look at your age first now. You can keep playing the circuit; plenty do. Or you can start thinking about what comes after.']],
    choices: [
      { id: 'play', label: 'I keep playing', fx: { mood: 0 } },
      { id: 'think', label: 'I will think about it', fx: { mood: -2, flag: 'thinking-retire' } },
    ],
  },
]);

// Your lot at the auction: the agent tells one club you will not sign (block), the league's auction runs.
function runMine(c, block, api) {
  const league = PA.myAuctionNow(c);
  const e = PA.myEntry(c);
  if (!league || !e) return { ok: true };
  e.block = block || null;
  return settleMine(c, league, api);
}
// After a league's auction has run (here, or at the end of the week if the scene was not played): join the club,
// and the follow-up scenes.
export function settleMine(c, league, api) {
  const e = PA.myEntry(c);
  PA.runAuction(c, league);
  const mine = e?.results[league];
  if (!mine) return { ok: true };
  if (mine.sold) {
    const back = c.me.lastClub === mine.club || c.me.club === mine.club;
    const r = api.joinClub(mine.club, mine.price, mine.seasons);
    if (!r.ok) return r;
    return { ok: true, next: [...(mine.war ? ['bidding-war'] : []), 'auction-sold', ...(back ? ['bought-back'] : [])] };
  }
  return { ok: true, next: e.done ? (c.me.age >= 31 ? ['unsold-veteran'] : ['auction-unsold']) : [] };
}
// The screen of the hall: your lot, the bids as they came, the price (and the hammer when sold).
function auctionPanel(c, sold) {
  const r = lastResult(c);
  const e = myAuction(c);
  if (!r) return null;
  return { panel: { kind: 'auction', league: PA.leagueName(r.league), lot: c.me.name, base: e?.price || 0, bids: r.bids.slice(-12).map((b) => ({ club: clubName(c, b.club), price: b.price })), sold: sold ? { club: clubName(c, r.club), price: r.price, seasons: r.seasons } : null } };
}
export const agentMoments = true;
