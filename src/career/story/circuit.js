// Story moments of the circuit (design 2026-12-12 §9.5 kit, §9.7 local tournaments, §9.8 regional tournaments and
// ranking, §9.9 quitting the job, §9.10 the eight opens, §9.19 the local gear deal). Plain language. Every moment is
// a scene; every choice changes something the player meets later.
import { register } from '../story.js';
import * as St from '../student.js';
import * as Ci from '../circuit.js';
import { setStage } from '../stages.js';
import { rngFor, makePerson } from '../world.js';

const usd = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
const C = (c) => c.circuit;
const seenM = (c, id) => c.moments?.seen?.[id] !== undefined;
const flag = (c, f) => !!c.moments?.flags?.[f];
// a person a scene needs (the reporter, the shop owner): made once, kept in the cast
function castOf(c, role, personRole, gender = null) {
  if (c.cast?.[role] && (c.world.people[c.cast[role]] || c.world.players[c.cast[role]])) return c.cast[role];
  const q = makePerson(c.world, rngFor(c.seed, 'cast', role), { nation: c.me.nation, role: personRole, gender });
  c.cast = { ...(c.cast || {}), [role]: q.id };
  return q.id;
}
const thisWeekEvent = (c) => (C(c) ? Ci.enteredIn(c) : null);
const firstEvent = (c) => !!C(c) && (C(c).played.local + C(c).played.regional) === 0;
const regionalPaper = (c, headline, extra = {}) => {
  const list = Ci.ranking(c), me = list.find((x) => x.id === 'me');
  const nm = (id) => (id === 'me' ? c.me.name : c.world.players[id]?.name || '');
  const rows = list.filter((x) => x.rank <= 5 || (me && Math.abs(x.rank - me.rank) <= 2)).map((x) => ({ a: `${x.rank}.`, b: nm(x.id), c: `${x.points} pts`, me: x.id === 'me' }));
  return { panel: { kind: 'paper', masthead: `${Ci.regionName(c)} Weekly`, headline, standfirst: extra.standfirst || '', rows, caption: extra.caption || 'Regional ranking' } };
};

register([
  // ---------------------------------------------------------------- 9.7 local tournaments
  {
    id: 'name-down', stage: 'student', until: 'circuit', hook: 'week', order: 10, scene: 'meeting', set: 'office', cast: ['coach', 'me'], kicker: 'In the coach’s office',
    when: (c) => St.isReady(c),
    lines: [
      ['coach', ['Sit down. I have done something without asking you first.', 'Close the door. I have news.']],
      ['coach', 'I’ve put your name down for the local tournament next week.'],
      ['coach', 'Eight players. One game to 11 each round. Win, and you play again the same weekend.'],
    ],
    extra: (c) => ({ panel: { kind: 'letter', from: 'Entry form', title: 'Local tournament', body: ['Player: ' + c.me.name, 'Draw: 8 players, one game to 11', `Entry fee: ${usd(Ci.CIRCUIT.local.fee)}`, `Prize for the winner: ${usd(Ci.CIRCUIT.local.prize.W)}`] } }),
    choices: [
      { id: 'sign', label: 'Sign the entry', then: [['coach', 'Good. Rest your legs on Friday. And eat properly.']], fx: { rel: { who: 'coach', cause: 'warm-words' } }, run: (c, x, d, api) => joinNow(c, api) },
      { id: 'doubt', label: 'Am I really ready?', then: [['coach', 'I would not do it if you were not. Sign it.']], fx: { mood: 1 }, run: (c, x, d, api) => joinNow(c, api) },
    ],
  },
  {
    id: 'night-before', stage: 'circuit', hook: 'day', order: 20, scene: 'montage', set: 'home', cast: ['me'], title: 'The night before', kicker: 'At home',
    when: (c, f) => firstEvent(c) && !!thisWeekEvent(c) && f.lastDay === 4, // Friday night: the tournament is at the weekend
    lines: [['me', ['Tomorrow is your first tournament. The bag is packed. Then packed again.', 'Your first tournament is this weekend. Shoes by the door, paddle in the bag, a head full of noise.']]],
    choices: [
      { id: 'sleep', label: 'Early night', fx: { mood: 1 }, run: (c, x, d, api) => { api.rest(0.04); return { ok: true }; } },
      { id: 'walk', label: 'A walk to calm the nerves', fx: { mood: 3 } },
      { id: 'call', label: 'Call home', then: [['family', 'Whatever happens, we are proud of you. Now sleep.']], fx: { mood: 2, rel: { who: 'family', cause: 'warm-words' } } },
    ],
  },
  {
    id: 'first-day', stage: 'circuit', hook: 'day', order: 21, scene: 'ceremony', set: 'checkin', cast: ['coach', 'me'], title: 'Tournament day', kicker: (t) => thisWeekEvent(t.career)?.name || 'Check-in',
    when: (c, f) => firstEvent(c) && !!thisWeekEvent(c)?.draw && f.lastDay === 4,
    lines: [['coach', 'There is your name on the board. Find your first opponent, then warm up properly.']],
    extra: (c) => { const ev = thisWeekEvent(c); return ev ? { panel: { kind: 'board', ...(Ci.drawBoard(c, ev) || { name: ev.name, rounds: [] }), note: 'The draw goes up on the morning of the tournament.' } } : null; },
    choices: [{ id: 'go', label: 'Find my court', fx: { mood: 1 } }],
  },
  {
    id: 'first-win', stage: 'circuit', hook: 'match', scene: 'talk', set: 'courts', cast: ['coach', 'me'], kicker: 'After the match',
    when: (c, f) => (f.type === 'local' || f.type === 'regional') && f.won,
    lines: [['coach', ['Your first win at a tournament. Remember how that felt.', 'That is your first tournament win. Nobody can take it away.']]],
    choices: [
      { id: 'more', label: 'I want the next one', fx: { mood: 3, readiness: 0.02 } },
      { id: 'luck', label: 'I got lucky', then: [['coach', 'Luck is part of it. So is the work you did to be there.']], fx: { mood: 1, rel: { who: 'coach', cause: 'warm-words' } } },
    ],
  },
  {
    id: 'round1-loss', stage: 'circuit', hook: 'match', repeat: 6, scene: 'talk', set: 'car', cast: ['coach', 'me'], kicker: 'The drive home',
    when: (c, f) => (f.type === 'local' || f.type === 'regional') && f.eliminated && f.round === 0,
    lines: [['coach', ['Nobody remembers first-round losses, except you. So what did you learn?', 'Quiet drive. Talk to me. What went wrong out there?']]],
    choices: [
      { id: 'serve', label: 'My serve let me down', then: [['coach', 'Then we serve. Every session, fifty first.']], fx: { flag: 'focus-serve', readiness: 0.02, rel: { who: 'coach', cause: 'took-criticism' } } },
      { id: 'nerves', label: 'I froze', then: [['coach', 'Everybody does. You get used to it by doing it again.']], fx: { flag: 'focus-nerves', mood: 1 } },
      { id: 'legs', label: 'I ran out of legs', then: [['coach', 'Then the gym is not optional any more.']], fx: { flag: 'focus-fitness' } },
    ],
  },
  {
    id: 'first-final', stage: 'circuit', hook: 'match', scene: 'ceremony', set: 'courts', cast: ['coach', 'me'], kicker: 'After the final',
    when: (c, f) => (f.type === 'local' || f.type === 'regional') && f.final && !f.won,
    lines: [['coach', ['Runner-up in your first final. You will be back in another.', 'You lost the final, but you got there. People notice who gets to finals.']]],
    extra: (c, x) => ({ panel: { kind: 'trophy', event: x.event || 'The final', stage: 'Runner-up' } }),
    ctx: (c, f) => ({ event: f.event }),
    choices: [{ id: 'ok', label: 'Next time I win it', fx: { mood: 2 } }],
  },
  {
    id: 'first-title', stage: 'circuit', hook: 'match', scene: 'ceremony', set: 'courts', cast: ['coach', 'me'], title: 'Champion', kicker: (t) => t.ctx.event || 'The final',
    when: (c, f) => (f.type === 'local' || f.type === 'regional') && f.title,
    ctx: (c, f) => ({ event: f.event }),
    lines: [
      ['coach', 'They are calling your name. Go and get it.'],
      ['me', 'A small trophy, a handshake from the organiser, and a photographer from the local paper.'],
    ],
    extra: (c, x) => ({ panel: { kind: 'trophy', event: x.event || 'Local tournament', stage: 'Champion' } }),
    choices: [
      { id: 'coach', label: 'Thank my coach', fx: { rel: { who: 'coach', cause: 'proud' }, mood: 3 } },
      { id: 'family', label: 'Thank my family', fx: { rel: { who: 'family', cause: 'proud' }, mood: 3 } },
      { id: 'mates', label: 'Thank my mates at the academy', fx: { rel: { who: 'mate2', cause: 'warm-words' }, mood: 3 } },
    ],
    next: ['local-paper'],
  },
  {
    id: 'local-paper', stage: 'circuit', scene: 'paper', set: 'home', cast: ['me'], title: 'In the paper', kicker: 'The local paper',
    lines: [['me', 'Your picture is on page eleven.']],
    extra: (c) => ({ panel: { kind: 'paper', masthead: `${Ci.regionName(c)} Weekly`, headline: `${c.me.name} takes the title`, standfirst: `The academy student won the ${C(c)?.results.slice(-1)[0]?.name || 'local tournament'} at the weekend, a first title.`, caption: 'Page 11' } }),
    choices: [{ id: 'keep', label: 'Cut it out and keep it', fx: { draw: 1, mood: 1 } }, { id: 'send', label: 'Send it to the family', fx: { draw: 1, rel: { who: 'family', cause: 'warm-words' } } }],
  },
  {
    id: 'self-entry', stage: 'circuit', hook: 'week', scene: 'talk', set: 'office', cast: ['coach', 'me'], kicker: 'In the coach’s office',
    when: (c) => !!C(c) && C(c).titles.local >= 1 && !C(c).selfEntry,
    lines: [['coach', 'From now on you enter yourself. Choose your tournaments. Do not play every single one, your body will thank you.']],
    choices: [
      { id: 'ok', label: 'I will choose carefully', fx: { rel: { who: 'coach', cause: 'warm-words' } }, run: (c) => { C(c).selfEntry = true; return { ok: true }; } },
      { id: 'all', label: 'I want to play them all', then: [['coach', 'Then you will be tired by the end of the season. Your call now.']], run: (c) => { C(c).selfEntry = true; return { ok: true }; } },
    ],
  },
  {
    id: 'travel-cost', stage: 'circuit', scene: 'phone', set: 'home', cast: ['mate1'], block: false, kicker: 'A message',
    prep: (c) => castOf(c, 'mate1', 'player'),
    lines: [['mate1', 'Going to the regional? I can drive us if you split the fuel. Or there is the early bus.']],
    choices: [
      { id: 'car', label: 'Split the fuel', fx: { money: -25, label: 'Fuel, shared', rel: { who: 'mate1', cause: 'social' } } },
      { id: 'bus', label: 'Take the early bus', fx: { money: -12, label: 'Bus ticket' }, run: (c, x, d, api) => { api.tired(0.04); return { ok: true }; } },
    ],
  },

  // ---------------------------------------------------------------- 9.8 regional tournaments and ranking
  {
    id: 'open-regional', scene: 'letter', set: 'home', cast: ['me'], title: 'A letter', kicker: 'The post', opens: 'regional',
    lines: [['me', 'An envelope with the regional committee’s stamp on it.']],
    extra: (c) => ({ panel: { kind: 'letter', from: `${Ci.regionName(c)} regional committee`, title: 'Regional tournaments', body: [`Dear ${c.me.name},`, 'Your results at local tournaments have been noted. You are invited to enter the regional tournaments of the season.', `Sixteen players, best of three games. Entry ${usd(Ci.CIRCUIT.regional.fee)}. Results count towards the regional ranking.`, 'We look forward to seeing you.'] } }),
    choices: [{ id: 'accept', label: 'Accept the invitation', fx: { mood: 2 } }],
  },
  {
    id: 'first-ranking', stage: 'circuit', hook: 'week', scene: 'paper', set: 'home', cast: ['me'], title: 'The regional ranking', kicker: 'The paper',
    when: (c) => !!C(c) && C(c).played.regional >= 1 && Ci.myRank(c) > 0,
    lines: [['me', 'The regional list is printed every week. Your name is on it now.']],
    extra: (c) => regionalPaper(c, 'This week’s regional ranking', { standfirst: `${c.me.name} enters the list at number ${Ci.myRank(c)}.` }),
    choices: [{ id: 'ok', label: 'Up from here', fx: { mood: 2 } }],
  },
  {
    id: 'climb-20', stage: 'circuit', hook: 'week', scene: 'paper', set: 'home', cast: ['me'], title: 'Climbing', kicker: 'The paper',
    when: (c) => !!C(c) && Ci.myRank(c) > 0 && Ci.myRank(c) <= 20 && C(c).played.regional >= 2,
    lines: [['me', 'Top twenty in the region.']],
    extra: (c) => regionalPaper(c, `${c.me.name} climbs into the top twenty`),
    choices: [{ id: 'ok', label: 'Keep going', fx: { draw: 1, mood: 1 } }],
  },
  {
    id: 'climb-10', stage: 'circuit', hook: 'week', scene: 'paper', set: 'home', cast: ['me'], title: 'Top ten', kicker: 'The paper',
    when: (c) => !!C(c) && Ci.myRank(c) > 0 && Ci.myRank(c) <= 10 && seenM(c, 'climb-20'),
    lines: [['me', 'Top ten. People at the courts are starting to say your name.']],
    extra: (c) => regionalPaper(c, `${c.me.name} breaks into the top ten`),
    choices: [{ id: 'ok', label: 'Keep going', fx: { draw: 2, mood: 2 } }],
  },
  {
    id: 'known-name', stage: 'circuit', hook: 'match', scene: 'press', set: 'press', cast: ['reporter', 'me'], kicker: 'A local reporter',
    prep: (c) => castOf(c, 'reporter', 'reporter'),
    when: (c, f) => f.type === 'regional' && f.won && f.oppRank <= 5,
    lines: [['reporter', ['You just beat one of the best in the region. Did you expect that?', 'Big win. Where did that come from?']]],
    choices: [
      { id: 'humble', label: 'My coach had a plan, I followed it', fx: { draw: 2, rel: [{ who: 'coach', cause: 'proud' }] } },
      { id: 'sure', label: 'Yes. I knew I could beat them.', fx: { draw: 4 } },
      { id: 'cheeky', label: 'Write my name down. You will need it again.', fx: { draw: 5, flag: 'brash' } },
    ],
  },
  {
    id: 'regional-champion', stage: 'circuit', hook: 'match', scene: 'ceremony', set: 'courts', cast: ['coach', 'me'], title: 'Regional champion', kicker: (t) => t.ctx.event || 'The regional',
    when: (c, f) => f.type === 'regional' && f.title,
    ctx: (c, f) => ({ event: f.event }),
    lines: [['coach', 'Regional champion. Say it out loud. It sounds good, does it not?']],
    extra: (c, x) => ({ panel: { kind: 'trophy', event: x.event || 'Regional', stage: 'Champion' } }),
    choices: [
      { id: 'coach', label: 'Thank my coach', fx: { rel: { who: 'coach', cause: 'proud' }, draw: 3, mood: 3 } },
      { id: 'family', label: 'Thank my family', fx: { rel: { who: 'family', cause: 'proud' }, draw: 3, mood: 3 } },
    ],
    next: ['regional-paper'],
  },
  {
    id: 'regional-paper', stage: 'circuit', scene: 'paper', set: 'home', cast: ['me'], title: 'Front page', kicker: 'The paper',
    lines: [['me', 'Not page eleven this time. Page three.']],
    extra: (c) => regionalPaper(c, `${c.me.name} is regional champion`, { standfirst: 'From academy student to the best in the region this weekend.' }),
    choices: [{ id: 'ok', label: 'Frame it', fx: { draw: 2 } }],
  },
  {
    id: 'slump', stage: 'circuit', hook: 'week', repeat: 8, scene: 'talk', set: 'office', cast: ['coach', 'me'], kicker: 'In the coach’s office',
    when: (c) => !!C(c) && C(c).earlyExits >= 3,
    lines: [['coach', 'Three early exits in a row. Something is off. What do you want to do?']],
    choices: [
      { id: 'plan', label: 'A new plan', then: [['coach', 'Fewer tournaments, more sessions. Two weeks.']], fx: { readiness: 0.03, rel: { who: 'coach', cause: 'took-criticism' } }, run: (c) => { C(c).earlyExits = 0; return { ok: true }; } },
      { id: 'rest', label: 'A week of rest', fx: { mood: 4 }, run: (c, x, d, api) => { api.rest(0.15); C(c).earlyExits = 0; return { ok: true }; } },
      { id: 'push', label: 'Push on, it will turn', then: [['coach', 'Maybe. I hope you are right.']], fx: { rel: { who: 'coach', cause: 'pushed-back' } } },
    ],
  },
  {
    id: 'mate-break', stage: 'circuit', hook: 'week', repeat: 10, scene: 'phone', set: 'home', cast: ['mate2'], block: false, kicker: 'A message',
    when: (c) => {
      const won = Object.values(C(c)?.events || {}).find((e) => e.status === 'done' && e.week === c.week - 1 && e.draw && e.draw.entrants[e.draw.champion]?.id && (c.student?.mates || []).includes(e.draw.entrants[e.draw.champion].id));
      if (won) { c.cast.mate2 = won.draw.entrants[won.draw.champion].id; return true; }
      return false;
    },
    lines: [['mate2', ['I won it! I actually won a tournament!', 'Did you see? I won at the weekend!']]],
    choices: [
      { id: 'congrats', label: 'Brilliant. You earned it.', fx: { rel: { who: 'mate2', cause: 'warm-words' } } },
      { id: 'quiet', label: 'Say nothing', fx: { rel: { who: 'mate2', cause: 'cold-words' } } },
      { id: 'honest', label: 'Well done. I am a bit jealous, to be honest.', then: [['mate2', 'Ha. Your turn next week.']], fx: { rel: { who: 'mate2', cause: 'warm-words' }, flag: 'rival-seed-mate' } },
    ],
  },

  // ---------------------------------------------------------------- 9.5 kit: the first prize money
  {
    id: 'real-paddle', stage: 'circuit', hook: 'week', scene: 'talk', set: 'courts', cast: ['coach', 'me'], kicker: 'After training',
    when: (c) => (c.stats.circuitPrize || 0) > 0 && (c.student?.kit.paddle || 0) < 3,
    lines: [['coach', 'You won some prize money. Time for a real paddle. That one is holding you back.']],
    choices: [
      { id: 'shop', label: 'Go to the shop', next: ['kit-shop'] },
      { id: 'later', label: 'I am saving the money', then: [['coach', 'Sensible. But do not wait too long.']], fx: { flag: 'saving' } },
    ],
  },

  // ---------------------------------------------------------------- 9.9 quitting the job
  {
    // broke, with no job and no club: the way back (without it a career could sit at $0 for ever)
    id: 'money-gone', stage: 'student', hook: 'week', order: 6, repeat: 8, scene: 'talk', set: 'home', cast: ['family', 'me'], title: 'No money left', kicker: 'At home',
    when: (c) => !c.me.club && !c.retired && !!c.student && !c.student.job && c.money < Math.max(60, St.fullWeeklyCosts(c) * 2),
    lines: [
      ['family', (t) => `You have ${usd(t.career.money)} left. You cannot train if you cannot eat.`],
      ['family', 'Take some shifts again until the prize money comes. There is no shame in it.'],
    ],
    choices: [
      { id: 'job', label: 'Ask for shifts at the café, three days a week', fx: { mood: -1 }, run: (c) => St.takeJob(c, 'cafe', 3) },
      { id: 'loan', label: 'Borrow from the family, once', when: (c) => !flag(c, 'family-loan'), fx: { mood: -2, flag: 'family-loan', money: 400, label: 'From the family' } },
      { id: 'two', label: 'Two days a week, and train the rest', fx: {}, run: (c) => St.takeJob(c, 'shop', 2) },
    ],
  },
  {
    id: 'quit-job', stage: 'circuit', hook: 'week', repeat: 8, scene: 'meeting', set: 'office', cast: ['coach', 'me'], title: 'Can you afford it?', kicker: 'In the coach’s office',
    when: (c) => !!c.student?.job && (St.recentPrize(c, 12) >= St.fullWeeklyCosts(c) * 10 || c.money >= St.fullWeeklyCosts(c) * 24),
    lines: [
      ['coach', 'Look at these numbers with me. Your prize money is starting to add up.'],
      ['coach', 'If you stopped working, you would have more time for training and more energy for tournaments.'],
    ],
    extra: (c) => { const w = St.fullWeeklyCosts(c); return { wallet: [{ label: 'Money now', value: usd(c.money) }, { label: 'Your costs each week', value: usd(w) }, { label: 'Weeks that covers', value: String(Math.floor(c.money / Math.max(1, w))) }, { label: 'Prize money, last 12 weeks', value: usd(St.recentPrize(c, 12)) }] }; },
    choices: [
      { id: 'quit', label: 'Quit the job', then: [['coach', 'Good. Now the hard part: earning it on court.']], run: (c) => { St.quitJob(c, 'good'); return { ok: true, next: ['notice', 'full-time'] }; } },
      { id: 'one', label: 'Keep one day a week', then: [['coach', 'A safety net. Fair enough.']], when: (c) => (c.student?.job?.days || 0) > 1, run: (c) => { c.student.job.days = 1; return { ok: true, next: ['notice-part'] }; } },
      { id: 'keep', label: 'Keep working for now', fx: { flag: 'kept-job' } },
    ],
  },
  {
    id: 'notice', stage: 'circuit', scene: 'talk', set: 'job', cast: ['manager', 'me'], kicker: 'At work',
    lines: [['manager', ['So this is it. I always knew you would not be here long.', 'Handing in your notice? I thought this day would come.']]],
    choices: [
      { id: 'thanks', label: 'Thank you for being flexible', fx: { rel: { who: 'manager', cause: 'warm-words' } } },
      { id: 'short', label: 'Just a job. Bye.', fx: { rel: { who: 'manager', cause: 'cold-words' } } },
    ],
  },
  {
    id: 'notice-part', stage: 'circuit', scene: 'talk', set: 'job', cast: ['manager', 'me'], kicker: 'At work',
    lines: [['manager', 'One day a week? I can work with that. Wednesdays.']],
    choices: [{ id: 'ok', label: 'Wednesdays it is', fx: { rel: { who: 'manager', cause: 'reliable' } } }],
  },
  {
    id: 'full-time', stage: 'circuit', scene: 'montage', set: 'home', cast: ['me'], title: 'Full time', kicker: 'A new week',
    lines: [['me', 'The first week with no shifts. Six days of training. And the evenings are yours now.']],
    choices: [{ id: 'ok', label: 'Use them well', fx: { mood: 3 } }],
  },

  // ---------------------------------------------------------------- 9.19 the local gear deal (gate 11)
  {
    id: 'gear-deal', stage: 'circuit', until: 'pro', hook: 'week', scene: 'talk', set: 'shop', cast: ['shopowner', 'me'], kicker: 'The sports shop',
    prep: (c) => castOf(c, 'shopowner', 'shop-owner'),
    when: (c) => !!C(c) && C(c).titles.regional >= 1 && !c.student?.gear,
    lines: [
      ['shopowner', 'Regional champion! I saw it in the paper.'],
      ['shopowner', 'Here is my offer. Wear our shirt at your tournaments and your kit is free: a better paddle and new shoes, today.'],
      ['shopowner', 'All I ask is one day in the shop every four weeks, signing things for the kids.'],
    ],
    choices: [
      { id: 'yes', label: 'Deal', then: [['shopowner', 'Brilliant. First signing in a few weeks. Here is your new kit.']], fx: { rel: { who: 'shopowner', cause: 'warm-words' }, draw: 1 }, run: (c) => St.startGearDeal(c, c.cast.shopowner) },
      { id: 'no', label: 'Thank you, but no', then: [['shopowner', 'The offer stands if you change your mind.']], fx: { flag: 'no-gear' } },
    ],
  },

  // ---------------------------------------------------------------- 9.10 the eight opens
  {
    id: 'open-opens', scene: 'letter', set: 'home', cast: ['me'], title: 'An invitation', kicker: 'The post', opens: 'opens',
    lines: [['me', 'A thick envelope from the tour office.']],
    extra: (c) => ({ panel: { kind: 'letter', from: 'The tour office', title: 'The eight opens', body: [`Dear ${c.me.name},`, 'You are invited to play the amateur brackets of the season’s eight opens.', 'Results at the opens earn Tour Points as well as prize money. Entries close the week before each open.'] } }),
    choices: [{ id: 'accept', label: 'Accept', fx: { mood: 3 }, next: ['opens-talk'] }],
  },
  {
    id: 'opens-talk', scene: 'talk', set: 'office', cast: ['coach', 'me'], kicker: 'In the coach’s office',
    lines: [['coach', 'The opens. Bigger draws, better players, travel. How do you want to start?']],
    choices: [
      { id: 'singles', label: 'Singles first', then: [['coach', 'Good. Learn the travel, the hotels, the waiting around. Then add more.']], fx: { flag: 'opens-singles' } },
      { id: 'all', label: 'Everything I can enter', then: [['coach', 'Then you will need a partner for the doubles. Start asking around.']], fx: { flag: 'opens-all' } },
    ],
  },
  {
    id: 'open-doubles', scene: 'talk', set: 'courts', cast: ['mate2', 'me'], kicker: 'After training', opens: 'doubles',
    lines: [['mate2', 'The opens have doubles and mixed draws. Want to pair up? We know each other’s game.']],
    choices: [
      { id: 'yes', label: 'Yes, let us do it', fx: { rel: { who: 'mate2', cause: 'warm-words' }, flag: 'paired' }, run: (c) => { c.partnerPref = c.cast.mate2; return { ok: true }; } },
      { id: 'later', label: 'Not yet. Singles first.', fx: { flag: 'no-pair-yet' } },
      { id: 'other', label: 'I want to ask someone else', fx: { rel: { who: 'mate2', cause: 'cold-words' } } },
    ],
  },
  {
    id: 'travel-hotel', stage: 'circuit', hook: 'week', scene: 'montage', set: 'hotel', cast: ['me'], title: 'Away from home', kicker: (t) => t.ctx.event || 'The open',
    ctx: (c, f) => ({ event: f.openName }),
    when: (c, f) => !!f.openAway,
    lines: [['me', 'The first away open. A hotel, a strange bed, a train at six.']],
    choices: [
      { id: 'share', label: 'Share a room with a mate', fx: { money: -60, label: 'Hotel, shared', rel: { who: 'mate1', cause: 'social' } }, run: (c, x, d, api) => { api.tired(0.02); return { ok: true }; } },
      { id: 'single', label: 'A room on my own', fx: { money: -140, label: 'Hotel' }, run: (c, x, d, api) => { api.rest(0.03); return { ok: true }; } },
    ],
  },
  {
    id: 'big-venue', stage: 'circuit', hook: 'week', scene: 'ceremony', set: 'tunnel', cast: ['me'], title: 'The big venue', kicker: (t) => t.ctx.event || 'The open',
    ctx: (c, f) => ({ event: f.openName }),
    when: (c, f) => !!f.openThisWeek && (c.stats.opensPlayed || 0) === 0,
    lines: [['me', 'More courts than you have ever seen in one place. Stands. A speaker calling names. Your name is on a draw sheet the size of a wall.']],
    choices: [{ id: 'ok', label: 'Walk in', fx: { mood: 2 } }],
  },
  {
    id: 'upset-win', stage: 'circuit', hook: 'match', scene: 'press', set: 'press', cast: ['reporter', 'me'], kicker: 'A reporter',
    prep: (c) => castOf(c, 'reporter', 'reporter'),
    when: (c, f) => f.type === 'open' && f.won && !!f.oppSeed,
    lines: [['reporter', ['You beat a seed. Is this the week people learn your name?', 'An upset. How did you do it?']]],
    choices: [
      { id: 'humble', label: 'I just played my game', fx: { draw: 3 } },
      { id: 'bold', label: 'It is not an upset to me', fx: { draw: 5, flag: 'brash' } },
    ],
  },
  {
    id: 'deep-run', stage: 'circuit', hook: 'match', scene: 'paper', set: 'home', cast: ['me'], title: 'A deep run', kicker: 'The paper',
    when: (c, f) => f.type === 'open' && f.won && (f.stage === 'QF' || f.stage === 'SF'),
    ctx: (c, f) => ({ event: f.event }),
    lines: [['me', 'Your name in the tour round-up.']],
    extra: (c, x) => ({ panel: { kind: 'paper', masthead: 'Tour round-up', headline: `${c.me.name} into the last four at the ${x.event || 'open'}`, standfirst: 'An amateur run that has people asking where this player came from.' } }),
    choices: [{ id: 'ok', label: 'Keep it going', fx: { draw: 3, mood: 2 } }],
  },
  {
    id: 'partner-error', stage: 'circuit', hook: 'match', repeat: 6, scene: 'talk', set: 'changing', cast: ['partner', 'me'], kicker: 'After the doubles',
    ctx: (c, f) => { if (f.partner) c.cast.partner = f.partner; return {}; },
    when: (c, f) => f.type === 'open' && !f.won && !!f.partner,
    lines: [['partner', ['That last point was on me. Sorry.', 'I lost us that match. I know it.']]],
    choices: [
      { id: 'support', label: 'We win and lose together', fx: { rel: { who: 'partner', cause: 'warm-words' } } },
      { id: 'blame', label: 'Yes. It was.', fx: { rel: { who: 'partner', cause: 'cold-words', weight: 2 } } },
      { id: 'quiet', label: 'Say nothing', fx: { rel: { who: 'partner', cause: 'cold-words' } } },
    ],
  },
  {
    id: 'open-pro', scene: 'letter', set: 'home', cast: ['me'], title: 'The main draw', kicker: 'The post', opens: 'pro',
    lines: [['me', 'Another letter from the tour office. This one is different.']],
    extra: (c) => ({ panel: { kind: 'letter', from: 'The tour office', title: 'You’re in the main draw', body: [`Dear ${c.me.name},`, 'Your Level now qualifies you for the Pro division of the opens. Entry is by Tour Points.', 'The best players in the world play here. Good luck.'] } }),
    choices: [{ id: 'accept', label: 'Accept', fx: { mood: 4, draw: 2 } }],
  },
  {
    id: 'first-open-title', stage: 'circuit', hook: 'match', scene: 'ceremony', set: 'stadium', cast: ['me'], title: 'Open champion', kicker: (t) => t.ctx.event || 'The open',
    when: (c, f) => f.type === 'open' && f.title && f.div !== 'pro',
    ctx: (c, f) => ({ event: f.event }),
    lines: [['me', 'A real trophy this time, a cheque on a board, and your family on the phone before you are off court.']],
    extra: (c, x) => ({ panel: { kind: 'trophy', event: x.event || 'Open', stage: 'Champion' } }),
    choices: [
      { id: 'coach', label: 'Thank my coach', fx: { rel: { who: 'coach', cause: 'proud' }, draw: 4 } },
      { id: 'family', label: 'Thank my family', fx: { rel: { who: 'family', cause: 'proud' }, draw: 4 } },
    ],
  },
  {
    id: 'first-pro-title', hook: 'match', scene: 'press', set: 'press', cast: ['reporter', 'me'], title: 'Press conference', kicker: (t) => t.ctx.event || 'The open',
    prep: (c) => castOf(c, 'reporter', 'reporter'),
    when: (c, f) => f.type === 'open' && f.title && f.div === 'pro',
    ctx: (c, f) => ({ event: f.event }),
    lines: [['reporter', ['Your first Pro title. What does it mean?', 'Champion in the Pro division. Who do you want to thank?']]],
    choices: [
      { id: 'all', label: 'Everyone who paid for my lessons when I could not', fx: { draw: 6, rel: { who: 'family', cause: 'proud' } } },
      { id: 'coach', label: 'My first coach. This started at that academy.', fx: { draw: 6, rel: { who: 'coach', cause: 'proud' } } },
      { id: 'me', label: 'Me. I did the work.', fx: { draw: 8, flag: 'brash' } },
    ],
  },
  {
    id: 'open-ranking', scene: 'paper', set: 'home', cast: ['me'], title: 'Tour Points', kicker: 'The tour ranking', opens: 'ranking',
    lines: [['me', 'Your first open is done, and your name is on the tour ranking.']],
    extra: (c) => ({ panel: { kind: 'paper', masthead: 'Tour ranking', headline: `${c.me.name} enters the tour ranking`, standfirst: 'Results at the opens earn Tour Points. The ranking decides the seeds.' } }),
    choices: [{ id: 'ok', label: 'Climb it', fx: { mood: 1 } }],
  },
  {
    id: 'open-finals', scene: 'letter', set: 'home', cast: ['me'], title: 'The Tour Finals', kicker: 'The post', opens: 'finals',
    lines: [['me', 'A gold-edged card.']],
    extra: (c) => ({ panel: { kind: 'letter', from: 'The tour office', title: 'The Tour Finals', body: [`Dear ${c.me.name},`, 'Your season’s points have earned you a place at the Tour Finals.'] } }),
    choices: [{ id: 'accept', label: 'Accept', fx: { mood: 4, draw: 3 } }],
  },
]);

// The coach puts your name down: you are on the circuit (stage 2), entered in the next local tournament.
function joinNow(c, api) {
  Ci.joinCircuit(c);
  setStage(c, 'circuit');
  // entries for this week closed when it started; the coach enters you in the next one
  const next = Ci.upcoming(c).find((e) => e.kind === 'local' && !(e.week === c.week && c.wk?.locked));
  if (next) Ci.enter(c, next, api, { coach: true });
  return { ok: true };
}
export const circuitFlag = flag;
