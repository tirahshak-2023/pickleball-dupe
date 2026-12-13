// Story moments of the national stage (design 2026-12-12 §9.11 the National Championship, §9.12 the national team and
// the national contract). Plain language. Every moment is a scene; every choice changes something the player meets.
import { register } from '../story.js';
import * as Ci from '../circuit.js';
import * as Nat from '../nationals.js';
import { setStage } from '../stages.js';
import { humanStanding, nationPool } from '../national.js';
import { NATIONS } from '../world.js';
import { weekInfo, CALENDAR } from '../calendar.js';

const usd = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
const nation = (c) => NATIONS[c.me.nation]?.name || c.me.nation;
const seenM = (c, id) => c.moments?.seen?.[id] !== undefined;
// the national set-up's people stand in the scenes under these roles
function natCast(c) {
  const st = c.world.nations[c.me.nation]?.staff || {};
  c.cast = { ...(c.cast || {}), natcoach: st.coach, chair: st.chair, natphysio: st.physio };
}
const ncThisWeek = (c) => Nat.inNcWeek(c);
const isTop10 = (c, id) => nationPool(c, c.me.nation, c.me.gender, { withHuman: false }).slice(0, 10).some((x) => x.id === id);
const myNatSquad = (c, window) => !!c.national?.squads?.[`w${window}`]?.[c.me.nation]?.[c.me.gender]?.includes('me');
const nextWindow = (c) => CALENDAR.NATIONAL_WEEKS.indexOf(weekInfo(c.week).wk + CALENDAR.CALLUP_AHEAD);
const thisWindow = (c) => weekInfo(c.week).national;
const ncPaper = (c, headline, standfirst) => {
  const ev = Object.values(c.circuit?.events || {}).filter((e) => e.kind === 'nc' && e.draw).sort((a, b) => b.week - a.week)[0];
  const rows = ev ? (() => {
    const last = ev.draw.rounds[ev.draw.rounds.length - 1][0], semis = ev.draw.rounds[ev.draw.rounds.length - 2] || [];
    const nm = (i) => (i >= 0 && ev.draw.entrants[i] ? (ev.draw.entrants[i].id === 'me' ? c.me.name : c.world.players[ev.draw.entrants[i].id]?.name || '') : '');
    const out = [];
    if (last.a !== null && last.b !== null) out.push({ a: 'Final', b: `${nm(last.a)} v ${nm(last.b)}`, c: last.games ? last.games.map((g) => g.join('–')).join(', ') : '', me: [last.a, last.b].some((i) => ev.draw.entrants[i]?.id === 'me') });
    for (const m of semis) if (m.a !== null && m.b !== null) out.push({ a: 'Semi-final', b: `${nm(m.a)} v ${nm(m.b)}`, c: m.games ? m.games.map((g) => g.join('–')).join(', ') : '', me: [m.a, m.b].some((i) => ev.draw.entrants[i]?.id === 'me') });
    return out;
  })() : [];
  return { panel: { kind: 'paper', masthead: `The ${nation(c)} Times`, headline, standfirst, rows, caption: 'Sport · National Championship' } };
};

register([
  // ---------------------------------------------------------------- 9.11 the National Championship
  {
    id: 'open-nc', scene: 'letter', set: 'home', cast: ['me'], title: 'The federation', kicker: 'The post', opens: 'nc',
    lines: [['me', 'The envelope has the federation’s crest on it. Heavy paper.']],
    extra: (c) => ({ panel: { kind: 'letter', from: `${nation(c)} Pickleball Federation`, title: 'The National Championship', body: [`Dear ${c.me.name},`, `Your results this season have earned you a place on the list for the ${Nat.ncName(c)}.`, 'Thirty-two players, the best in the country, one week a season. Best of three games every round.', `Entry ${usd(Ci.CIRCUIT.nc.fee)}. The champion receives ${usd(Ci.CIRCUIT.nc.prize.W)}.`, 'Your invitation follows a few weeks before the championship.'] } }),
    choices: [
      { id: 'yes', label: 'Tell everyone', fx: { mood: 5, draw: 3, rel: { who: 'family', cause: 'proud' } }, run: (c) => { setStage(c, 'national'); return { ok: true }; } },
      { id: 'quiet', label: 'Keep it quiet and train', fx: { mood: 3, readiness: 0.05 }, run: (c) => { setStage(c, 'national'); return { ok: true }; } },
    ],
  },
  {
    id: 'nc-invite', stage: 'national', hook: 'week', order: 12, repeat: 'any', scene: 'letter', set: 'home', cast: ['me'], title: 'Your invitation', kicker: 'The post',
    when: (c) => !!Nat.pendingInvite(c),
    lines: [['me', 'The federation’s invitation, with your name printed on it.']],
    extra: (c) => { const p = Nat.pendingInvite(c); return { panel: { kind: 'letter', from: `${nation(c)} Pickleball Federation`, title: Nat.ncName(c), body: [`Dear ${c.me.name},`, `You are invited to play the ${Nat.ncName(c)} in ${p ? p.week - c.week : 0} weeks, because ${p?.why?.[0] || 'of your results'}.`, `Entry ${usd(Ci.CIRCUIT.nc.fee)}, travel about ${usd(Ci.CIRCUIT.nc.travel)}. A tournament you entered that week will be withdrawn and your fee returned.`] } }; },
    choices: [
      { id: 'accept', label: (t) => `Accept and pay ${usd(Ci.CIRCUIT.nc.fee)}`, when: (c) => c.money >= Ci.CIRCUIT.nc.fee, fx: { mood: 3 }, run: (c, x, d, api) => { const p = Nat.pendingInvite(c); return p ? Nat.acceptInvite(c, p.season, api) : { ok: true }; } },
      { id: 'decline', label: 'Not this year', fx: { mood: -2 }, run: (c) => { const p = Nat.pendingInvite(c); return p ? Nat.declineInvite(c, p.season) : { ok: true }; } },
    ],
  },
  {
    id: 'nc-arrival', stage: 'national', hook: 'day', order: 20, scene: 'ceremony', set: 'federation', cast: ['coach', 'me'], title: 'Arrival', kicker: (t) => Nat.ncName(t.career),
    when: (c, f) => !!ncThisWeek(c)?.draw && f.lastDay === 2 && (c.nc?.played || 0) === 0,
    lines: [
      ['coach', 'Look at the names on that board. You have watched some of them on a screen.'],
      ['coach', 'They have two legs and a paddle, same as you. Find your court.'],
    ],
    extra: (c) => { const ev = ncThisWeek(c); return ev ? { panel: { kind: 'board', ...(Ci.drawBoard(c, ev) || { name: ev.name, rounds: [] }) } } : null; },
    choices: [
      { id: 'calm', label: 'Breathe and walk in', fx: { mood: 2 } },
      { id: 'look', label: 'Find the favourites on the board', fx: { mood: 1, readiness: 0.03 } },
    ],
  },
  {
    id: 'nc-best', stage: 'national', hook: 'day', order: 21, scene: 'talk', set: 'changing', cast: ['coach', 'me'], title: 'Facing the best', kicker: 'Before the match',
    when: (c, f) => { const ev = ncThisWeek(c); if (!ev?.draw) return false; const m = Ci.humanMatch(c); return !!m && isTop10(c, m.opponent) && f.lastDay >= 2 && !c.moments?.flags?.['nc-best-' + ev.season]; },
    prep: (c) => { const ev = ncThisWeek(c); if (ev) c.moments.flags['nc-best-' + ev.season] = true; },
    lines: [
      ['coach', (t) => { const m = Ci.humanMatch(t.career); const p = m ? t.career.world.players[m.opponent] : null; return `${p?.name || 'Your opponent'} is one of the ten best in the country. You know that. They know that.`; }],
      ['coach', 'So what is the plan?'],
    ],
    choices: [
      { id: 'long', label: 'Keep it long, make them play one more ball', then: [['coach', 'Patience. Good. Make every point cost them.']], fx: { mood: 1, flag: 'plan-patient' } },
      { id: 'attack', label: 'Go after them from the first ball', then: [['coach', 'Brave. Then do not go halfway with it.']], fx: { mood: 2, flag: 'plan-attack' } },
      { id: 'enjoy', label: 'Enjoy it. Nobody expects me to win.', then: [['coach', 'That is not a plan, but it is not a bad way to play.']], fx: { mood: 3 } },
    ],
  },
  {
    id: 'nc-run', stage: 'national', hook: 'week', order: 30, scene: 'paper', set: 'home', cast: ['me'], title: 'In the national paper', kicker: 'The national paper',
    when: (c) => !!c.nc?.last && c.nc.last.week === c.week - 1 && ['QF', 'SF', 'F'].includes(c.nc.last.stage),
    lines: [['me', (t) => `Your name, in the national paper. ${t.career.nc.last.stage === 'F' ? 'Runner-up.' : t.career.nc.last.stage === 'SF' ? 'Semi-finalist.' : 'Quarter-finalist.'}`]],
    extra: (c) => ncPaper(c, `${c.me.name}: the name to watch`, `The ${c.nc.last.stage === 'F' ? 'runner-up' : c.nc.last.stage === 'SF' ? 'semi-finalist' : 'quarter-finalist'} came through the regional circuit and nobody saw it coming.`),
    choices: [
      { id: 'keep', label: 'Keep the page', fx: { draw: 4, mood: 2 } },
      { id: 'more', label: 'Next year, the final', fx: { readiness: 0.05, mood: 1 } },
    ],
  },
  {
    id: 'nc-champion', stage: 'national', hook: 'match', order: 5, scene: 'ceremony', set: 'stadium', cast: ['coach', 'me'], title: 'National champion', kicker: 'The anthem',
    when: (c, f) => f.type === 'nc' && f.won && f.final,
    lines: [
      ['me', 'They play the anthem. You are standing on the top step.'],
      ['coach', 'National champion. Say it out loud once. Then we go back to work.'],
    ],
    extra: (c) => ({ panel: { kind: 'trophy', event: Nat.ncName(c), stage: 'National champion' } }),
    choices: [
      { id: 'coach', label: 'Thank my coach', fx: { draw: 10, rel: { who: 'coach', cause: 'proud' } }, next: ['nc-paper'] },
      { id: 'family', label: 'Thank my family', fx: { draw: 10, rel: { who: 'family', cause: 'proud' } }, next: ['nc-paper'] },
      { id: 'country', label: 'This is for the whole country', fx: { draw: 14 }, next: ['nc-paper'] },
    ],
  },
  {
    id: 'nc-paper', scene: 'paper', set: 'home', cast: ['me'], title: 'The front page', kicker: 'The national paper',
    lines: [['me', 'The front page of the sports section.']],
    extra: (c) => ncPaper(c, `${c.me.name} is national champion`, 'From the academy courts to the national title. The selection committee was watching.'),
    choices: [{ id: 'ok', label: 'Frame it', fx: { draw: 4 } }],
  },
  {
    id: 'nc-missed', stage: 'national', hook: 'week', order: 13, repeat: 'any', scene: 'talk', set: 'office', cast: ['coach', 'me'], title: 'No invitation', kicker: 'In the coach’s office',
    when: (c) => { const n = Nat.nextNcWeek(c); const r = c.nc?.seasons[n.season]; return !!r && !r.invited && !r.told && (c.nc?.played || 0) > 0; },
    prep: (c) => { const n = Nat.nextNcWeek(c); const r = c.nc?.seasons[n.season]; if (r) r.told = true; },
    lines: [
      ['coach', 'The federation’s list came out. Your name is not on it this year.'],
      ['coach', 'Your ranking slipped. You know what gets you back: results.'],
    ],
    choices: [
      { id: 'work', label: 'Then I will win my way back', fx: { readiness: 0.05, mood: -1 } },
      { id: 'hurt', label: 'That hurts', then: [['coach', 'Good. It should. Use it.']], fx: { mood: -3, rel: { who: 'coach', cause: 'warm-words' } } },
    ],
  },

  // ---------------------------------------------------------------- 9.12 the national team and the national contract
  {
    id: 'open-national', scene: 'phone', set: 'home', cast: ['natcoach'], title: 'The national coach', kicker: 'Calling', opens: 'national', prep: (c) => natCast(c),
    lines: [
      ['natcoach', (t) => `${t.career.me.name}? This is the national coach. I watched your Championship.`],
      ['natcoach', (t) => `The committee wants you in the ${nation(t.career)} squad. The federation will offer you a contract as well.`],
    ],
    choices: [
      { id: 'yes', label: 'Yes. Of course yes.', fx: { mood: 8, draw: 6, rel: { who: 'family', cause: 'proud' } }, next: ['nat-contract'] },
      { id: 'think', label: 'Can I hear about the contract first?', then: [['natcoach', 'Sensible. The federation will sit down with you this week.']], fx: { mood: 4 }, next: ['nat-contract'] },
    ],
  },
  {
    id: 'nat-contract', repeat: 'any', scene: 'meeting', set: 'federation', cast: ['chair', 'me'], title: 'The national contract', kicker: 'At the federation', prep: (c) => natCast(c),
    lines: [
      ['chair', (t) => { const o = Nat.contractOffer(t.career); return `The committee sees you as ${o.words}. That is a tier ${o.tier} contract: ${usd(o.weekly)} every week.`; }],
      ['chair', 'In return: every camp and tour you are picked for, two federation days a season, our kit at national events. We review it every season.'],
    ],
    extra: (c) => { const o = Nat.contractOffer(c); return { wallet: [{ label: 'Paid every week', value: usd(o.weekly) }, { label: 'Tier', value: o.tier }, ...o.duties.map((d) => ({ label: 'You give', value: d })), { label: 'Review', value: o.review }] }; },
    choices: [
      { id: 'sign', label: 'Sign it', fx: { mood: 4 }, run: (c) => Nat.signContract(c), then: [['chair', 'Welcome. Kit day is at your first camp.']] },
      { id: 'clause', label: 'Ask for a review clause', fx: { mood: 2 }, run: (c) => Nat.signContract(c, { clause: true }), then: [['chair', 'We can do that, for a little less each week. A bad season costs you at most one tier.']] },
    ],
  },
  {
    id: 'kit-day', stage: 'national', hook: 'week', order: 14, scene: 'ceremony', set: 'camp', cast: ['natcoach', 'me'], title: 'Kit day', kicker: 'The national camp', prep: (c) => natCast(c),
    when: (c) => { const w = thisWindow(c); return w !== null && myNatSquad(c, w); },
    lines: [
      ['natcoach', 'Your shirt. Your name on the back. Do not get it dirty before the anthem.'],
    ],
    extra: (c) => ({ panel: { kind: 'shirt', name: c.me.name.split(' ').slice(-1)[0], number: 7 + ((c.seed >>> 3) % 20), nation: nation(c) } }),
    choices: [
      { id: 'hold', label: 'Hold it up', fx: { mood: 6, draw: 2 } },
      { id: 'photo', label: 'A photo for home', fx: { mood: 4, rel: { who: 'family', cause: 'proud' } } },
    ],
  },
  {
    id: 'camp', stage: 'national', hook: 'week', order: 15, repeat: 'any', scene: 'talk', set: 'camp', cast: ['natcoach', 'me'], title: 'National camp', kicker: 'Before the tour', prep: (c) => natCast(c),
    when: (c) => { const w = thisWindow(c); return w !== null && myNatSquad(c, w) && seenM(c, 'kit-day') && !c.moments?.flags?.['camp-' + c.week]; },
    lines: [
      ['natcoach', ['Two days with the national staff before the ties. The analyst has clips of every opponent.', 'Camp. The physio checks everyone first, then we train.']],
    ],
    choices: [
      { id: 'train', label: 'Train with the squad', fx: { readiness: 0.03, mood: 1, flag: (c) => 'camp-' + c.week } },
      { id: 'clips', label: 'Sit with the analyst', fx: { mood: 1 }, then: [['natcoach', 'Good. Know their serve before you see it.']] },
      { id: 'physio', label: 'See the physio about a niggle', fx: { mood: 1 }, run: (c, x, d, api) => { api.rest(0.06); return { ok: true }; } },
    ],
  },
  {
    id: 'first-cap', stage: 'national', hook: 'match', order: 6, scene: 'ceremony', set: 'stadium', cast: ['natcoach', 'me'], title: 'First cap', kicker: 'The anthem', prep: (c) => natCast(c),
    when: (c, f) => f.type === 'national' && (c.me.caps || 0) >= 1 && !seenM(c, 'first-cap'),
    lines: [
      ['me', 'The anthem, the line-up, your name read out. Your first match for your country.'],
      ['natcoach', 'One cap. Nobody can take that off you now.'],
    ],
    choices: [
      { id: 'keep', label: 'Keep the shirt from today', fx: { mood: 6, draw: 4 } },
      { id: 'more', label: 'One is not enough', fx: { mood: 4, readiness: 0.03 } },
    ],
  },
  {
    id: 'not-picked', stage: 'national', hook: 'week', order: 16, repeat: 'any', scene: 'phone', set: 'home', cast: ['natcoach'], title: 'The squad', kicker: 'Calling', prep: (c) => natCast(c),
    when: (c) => { const w = nextWindow(c); return w >= 0 && !!c.national?.squads?.[`w${w}`] && !myNatSquad(c, w) && (c.me.caps || 0) > 0 && !c.natWalked && !c.moments?.flags?.['np-' + c.week]; },
    lines: [
      ['natcoach', 'I wanted you to hear it from me before the list comes out. You are not in the squad this time.'],
      ['natcoach', (t) => `${humanStanding(t.career) > 6 ? 'Your results have dropped. Win matches and I cannot leave you out.' : 'It was close. The others are in better form right now.'}`],
    ],
    choices: [
      { id: 'accept', label: 'I understand', fx: { mood: -2, flag: (c) => 'np-' + c.week } },
      { id: 'argue', label: 'I think that is wrong', then: [['natcoach', 'Then show me. That is the only argument that works.']], fx: { mood: -1, flag: (c) => 'np-' + c.week } },
    ],
  },
  {
    id: 'nat-dropped', stage: 'national', hook: 'week', order: 17, repeat: 3, scene: 'talk', set: 'federation', cast: ['natcoach', 'me'], title: 'Under review', kicker: 'At the federation', prep: (c) => natCast(c),
    when: (c) => !!c.natContract && humanStanding(c) >= 7 && !c.moments?.flags?.['drop-' + Math.floor(c.week / 36)],
    lines: [
      ['natcoach', 'I have to be straight with you. Your place is under review.'],
      ['natcoach', 'The contract is looked at after the season. Right now you would not keep it.'],
    ],
    choices: [
      { id: 'what', label: 'What does it take?', then: [['natcoach', 'Results at the opens. A good Championship. Be fit for every camp.']], fx: { readiness: 0.04, flag: (c) => 'drop-' + Math.floor(c.week / 36) } },
      { id: 'accept', label: 'I know. I have not been good enough.', fx: { mood: -3, flag: (c) => 'drop-' + Math.floor(c.week / 36) } },
    ],
  },
  {
    id: 'nat-review', stage: 'national', hook: 'week', order: 18, repeat: 'any', scene: 'letter', set: 'home', cast: ['me'], title: 'Contract review', kicker: 'The post',
    when: (c) => !!c.natReview && c.natReview.week === c.week,
    lines: [['me', 'The federation’s review letter.']],
    extra: (c) => { const r = c.natReview || {}; return { panel: { kind: 'letter', from: `${nation(c)} Pickleball Federation`, title: r.lost ? 'Your national contract' : 'Contract review', body: r.lost ? [`Dear ${c.me.name},`, 'After this season’s review the committee will not renew your national contract.', 'You may still be picked for the national team on your results.'] : [`Dear ${c.me.name},`, r.from === r.to ? `Your contract continues at tier ${r.to}.` : `Your contract moves from tier ${r.from} to tier ${r.to}.`, r.saved ? 'Your review clause kept you on a contract this season.' : `You will be paid ${usd(c.natContract?.weekly || 0)} every week.`] } }; },
    choices: [
      { id: 'ok', label: (t) => (t.career.natReview?.lost ? 'Read it again' : 'Good'), fx: { mood: 0 } },
    ],
  },
  {
    id: 'walk-away', order: 1, scene: 'letter', set: 'home', cast: ['me'], title: 'Your statement', kicker: 'To the federation', repeat: 'any',
    lines: [['me', 'You are writing to the federation. Once it is sent, the committee will stop picking you.']],
    extra: (c) => ({ panel: { kind: 'letter', from: c.me.name, title: 'To the selection committee', body: ['I have decided to stop playing for the national team.', c.natContract ? `My national contract (${usd(c.natContract.weekly)} a week) ends with this letter.` : 'I have no contract to give back.', 'Thank you for every chance you gave me.'] } }),
    choices: [
      { id: 'send', label: 'Send it', fx: { mood: -1 }, run: (c) => Nat.walkAway(c), next: ['walk-away-press'] },
      { id: 'keep', label: 'Tear it up', fx: { mood: 1 } },
    ],
  },
  {
    id: 'walk-away-press', scene: 'press', set: 'press', cast: ['me'], title: 'The statement', kicker: 'Reporters',
    lines: [['me', 'The news is out. Reporters want a word.']],
    choices: [
      { id: 'clubs', label: '“I want to put everything into my club career.”', fx: { draw: 2 } },
      { id: 'body', label: '“My body needs the rest weeks.”', fx: { draw: 1 } },
      { id: 'none', label: '“No comment.”', fx: { draw: -1 } },
    ],
  },
  {
    id: 'come-back', stage: 'national', hook: 'week', order: 19, repeat: 2, scene: 'phone', set: 'home', cast: ['natcoach'], title: 'A way back', kicker: 'Calling', prep: (c) => natCast(c),
    when: (c) => (!!c.natWalked || !!c.natLost) && humanStanding(c) >= 0 && humanStanding(c) < 4 && !c.moments?.flags?.['cb-' + Math.floor(c.week / 36)],
    lines: [
      ['natcoach', 'I have seen your results this season. The door is open, if you want it.'],
    ],
    choices: [
      { id: 'yes', label: 'I want to come back', fx: { mood: 5, flag: (c) => 'cb-' + Math.floor(c.week / 36) }, run: (c) => Nat.comeBack(c), next: ['nat-contract'] },
      { id: 'no', label: 'Thank you, but no', fx: { mood: 1, flag: (c) => 'cb-' + Math.floor(c.week / 36) } },
    ],
  },
  {
    id: 'captain', stage: 'national', hook: 'week', order: 20, scene: 'ceremony', set: 'camp', cast: ['natcoach', 'me'], title: 'Captain', kicker: 'The national camp', prep: (c) => natCast(c),
    when: (c) => (c.me.caps || 0) >= 10 && humanStanding(c) === 0 && !c.natWalked,
    lines: [['natcoach', 'The squad voted. The armband is yours, captain.']],
    choices: [
      { id: 'speech', label: 'Say a few words to the squad', fx: { mood: 6, draw: 5 } },
      { id: 'nod', label: 'Just nod', fx: { mood: 4, draw: 3 } },
    ],
  },
  {
    id: 'cup-final', stage: 'national', hook: 'week', order: 21, scene: 'ceremony', set: 'stadium', cast: ['natcoach', 'me'], title: (t) => `The ${t.career.world.cupName} final`, kicker: 'The anthem', prep: (c) => natCast(c),
    when: (c) => { const f = c.national?.finals?.final; return !!f && f.rubbers?.some((r) => r.home?.includes('me') || r.away?.includes('me')) && !f.done; },
    lines: [
      ['natcoach', 'A final for your country. Play it like any other match. It is not any other match.'],
    ],
    choices: [
      { id: 'ready', label: 'Ready', fx: { mood: 4 } },
      { id: 'nerves', label: 'My legs are shaking', then: [['natcoach', 'Good. That means you care. Use it.']], fx: { mood: 2 } },
    ],
  },
]);
export const nationalMoments = true;
