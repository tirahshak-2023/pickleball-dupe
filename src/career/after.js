// After the playing career (owner, 2026-12-11): retiring is a story, not a
// screen. The athlete retires and the press writes about it; then there is a
// rest, weeks with nothing to do; then the game asks "What next?" every week,
// always with "Nothing for now", until the player is ready. The paths: start
// an academy, buy into a club (a consortium: club prices are far beyond one
// person's savings), or retire for good. Retiring for good keeps the save so
// the player can reconsider; otherwise the only way on is a new career.
// Pure logic: no DOM, no clock, no Math.random.
import { seededRandom } from '../constants.js';

export const AFTER = {
  REST_WEEKS: 3, // weeks of rest before the game asks what next
  OUTLETS: [
    { id: 'kitchen', name: 'The Kitchen Line', kind: 'Pickleball magazine' },
    { id: 'courtside', name: 'Courtside Daily', kind: 'Sports news' },
    { id: 'local', name: '{city} Herald', kind: 'Local paper' },
  ],
};

const pick = (R, list) => list[Math.floor(R() * list.length) % list.length];
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// The press on the day of the announcement. s: the retirement summary;
// ctx: { city, coach (name), rival (name), friend (name), seed }.
export function retirementNews(s, ctx = {}) {
  const R = seededRandom((ctx.seed >>> 0) || 1);
  const name = s.name;
  const titles = s.titles || 0, pro = (s.proTitles || 0) + (s.tourFinalsTitles || 0), cups = s.cupTitles || 0, leagues = s.leagueTitles || 0;
  const injury = s.reason === 'injury';
  const best = Number(s.bestLevel || 0).toFixed(2);
  const record = `${s.wins || 0} wins and ${s.losses || 0} losses`;
  const big = pro > 0 || cups > 0;
  const out = [];
  // 1. the pickleball magazine: the career in numbers
  {
    const o = AFTER.OUTLETS[0];
    const headline = injury ? `${name} forced to retire by injury` : big ? `${name} calls time on a winning career` : titles ? `${name} retires with ${plural(titles, 'title')}` : `${name} hangs up the paddle`;
    const body = [
      `${name} has announced ${injury ? 'that the body could not go on' : 'retirement from playing'} after ${plural(s.seasons || 1, 'season')} on tour, at ${s.age}.`,
      `The record: ${record}${titles ? `, ${plural(titles, 'title')}` : ''}${s.finals ? `, ${plural(s.finals, 'final')}` : ''}, and a best Career Level of ${best}.`,
      pro ? `${plural(pro, 'Pro title')} put ${name} among the best of a generation.` : cups ? `${name} won the ${ctx.cupName || 'Nations Cup'} with ${s.nation}.` : leagues ? `${plural(leagues, 'league title')} with the club side will be remembered.` : `${name} never stopped working, and the tour noticed.`,
    ];
    out.push({ outlet: o.name, kind: o.kind, headline, body });
  }
  // 2. sports news: what people said
  {
    const o = AFTER.OUTLETS[1];
    const quotes = [];
    if (ctx.coach) quotes.push(`"${pick(R, ['Every session, every day, no excuses.', 'The hardest worker I have coached.', 'I will miss the early mornings with them.'])}" said ${ctx.coach}, ${name}'s coach.`);
    if (ctx.rival) quotes.push(`Long-time rival ${ctx.rival}: "${pick(R, ['I hated playing them, and I will miss it.', 'They made me better. Every match was a fight.', 'Respect. That is all.'])}"`);
    if (ctx.friend) quotes.push(`${ctx.friend}: "${pick(R, ['Best teammate I ever had.', 'Off the court too: a real friend.', 'The locker room will be quieter.'])}"`);
    if (!quotes.length) quotes.push(`Players on the tour sent their messages online within the hour.`);
    out.push({ outlet: o.name, kind: o.kind, headline: injury ? `Tour reacts as ${name} bows out early` : `Tributes pour in for ${name}`, body: quotes });
  }
  // 3. the local paper: home
  {
    const o = AFTER.OUTLETS[2];
    const city = ctx.city || 'Home';
    out.push({
      outlet: o.name.replace('{city}', city), kind: o.kind,
      headline: `${city}'s own ${name} comes home`,
      body: [
        `${name} grew up playing on ${city}'s public courts. ${pick(R, ['The kids there still talk about it.', 'The court lights are still on most nights.', 'A few of those kids are playing now because of it.'])}`,
        `Asked what comes next, ${name} said only: "${pick(R, ['First, a long rest. Then we will see.', 'Sleep. Then I will think about it.', 'I honestly do not know yet, and that feels good.'])}"`,
      ],
    });
  }
  return out;
}

// One quiet week of rest: what it was like (no choices).
const REST_LINES = [
  'No alarm this week. You slept until the light woke you.',
  'You went home for a few days. Family dinners, old friends, no pickleball talk.',
  'You watched an open on TV. It felt strange to be on the sofa.',
  'Your body ached less every morning. You noticed it on the stairs.',
  'You cleared out your kit bag. Old grips, a dozen balls, a note from your first coach.',
  'A walk every day, a book every evening. Nothing else.',
];
export function restWeekLines(seed, n) {
  const R = seededRandom(((seed >>> 0) || 1) + 97 * n);
  const a = pick(R, REST_LINES);
  let b = pick(R, REST_LINES);
  if (b === a) b = REST_LINES[(REST_LINES.indexOf(a) + 1) % REST_LINES.length];
  return [a, b];
}

// The after-career state, made at retirement.
export function freshAfter(week, news) {
  return { v: 1, phase: 'rest', since: week, restUntil: week + AFTER.REST_WEEKS, asked: 0, lastAsked: null, paths: [], forever: false, news, log: [] };
}

// The paths the "What next?" question offers. ctx: { academy (founded),
// owner (owns or is building a consortium) }.
export function nextOptions(after, ctx = {}) {
  return [
    { id: 'academy', name: ctx.academy ? 'Go to your academy' : 'Start an academy', text: ctx.academy ? 'Your students are waiting.' : 'Coach young players of your own. Money buys courts and places, never ready-made players.', taken: !!ctx.academy },
    { id: 'owner', name: ctx.owner ? 'Your club plans' : 'Buy into a club', text: ctx.owner ? 'Your consortium and the auctions.' : 'Clubs cost more than any one player has saved. You would need investors.', taken: !!ctx.owner },
    { id: 'forever', name: 'Retire for good', text: 'Step away from the game. Your save is kept, in case you change your mind.', taken: false },
    { id: 'nothing', name: 'Nothing for now', text: 'Let another week go by.', taken: false },
  ];
}
