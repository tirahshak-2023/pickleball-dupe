// Career evenings (nightlife): the one evening choice of each week, exactly
// as the design table (meta-game design 9.5): what it gives and what it
// costs. The player sees only up and down hint arrows, never numbers. The
// numbers below feed the body (sleep, recovery, morale, next-match injury
// risk), the people in the player's life (as causes; only a trend over
// several weeks changes a relationship, see relationships.js), tactics,
// scouting, story moments, the newsletter and the hidden draw.
//
// Grounding: alcohol impairs recovery (protein synthesis, rehydration, sleep)
// in a dose- and timing-dependent way (Barnes 2014, Sports Med 44:909-919);
// short sleep is linked with more injuries (Milewski et al. 2014, J Pediatr
// Orthop 34:129-133: under 8 hours, 1.7 times the injury rate).
import { seededRandom } from '../constants.js';

export const EVENING = {
  SLEEP_NORMAL: 0.85, // sleep quality of an ordinary night (1 = best)
  WORRY_NIGHTS: 3, // nights out within the window before coach and management worry
  WORRY_WINDOW: 5, // weeks looked back for "too often"
  DRIFT_STREAK: 4, // early nights in a row before friendships start to drift
  PARTY_STORY: 0.35, // chance a party brings a story moment
  PARTY_NEWS: 0.3, // chance a party reaches the newsletter (and the hidden draw)
  DRINKS_NEWS: 0.04, // chance a night of drinks reaches the newsletter
  PARTY_DRAW_GOOD: 0.65, // share of party headlines that help the draw (the rest hurt it)
  DRAW_UP: 1, // hidden draw change from a good headline
  DRAW_DOWN: -2, // hidden draw change from a bad headline
  COST: { drinks: 40, party: 90, date: 50 }, // Career money spent on a night out
  TACTIC_GAIN: 6, // tactic understanding gained from a talk with the coach (0..100 scale)
};

// What each kind of story moment from a party can be, and its weight.
const PARTY_MOMENTS = [['new-contact', 0.5], ['rival', 0.25], ['sponsor-lead', 0.25]];

// Hint words for the UI (up or down arrows; no numbers anywhere).
export const HINT_WORDS = {
  friendship: 'Friendships', morale: 'Morale', recovery: 'Recovery', form: 'Form', money: 'Money',
  chemistry: 'Team chemistry', management: 'Management', coach: 'Coach', story: 'Story moments',
  injury: 'Injury risk', news: 'Newsletter', draw: 'Market interest', stress: 'Stress', social: 'Social life',
  sleep: 'Sleep', tactics: 'Tactics', relationship: 'Relationship', doubles: 'Doubles chemistry',
  scouting: 'Scouting', fatigue: 'Mental fatigue', homesick: 'Homesickness', rest: 'Rest',
};

const hint = (what, dir, extra = {}) => ({ what, dir, big: !!extra.big, when: extra.when || null, text: HINT_WORDS[what] + (extra.note ? ` (${extra.note})` : '') });

// The nine choices of the design table, in its order.
export const EVENING_OPTIONS = {
  'drinks-friends': {
    name: 'Drinks with friends',
    plus: [hint('friendship', 'up'), hint('morale', 'up')],
    minus: [hint('recovery', 'down'), hint('form', 'down', { note: 'next day, slightly' }), hint('money', 'down')],
  },
  'drinks-team': {
    name: 'Drinks with teammates or colleagues',
    plus: [hint('chemistry', 'up', { note: 'better doubles with them' }), hint('management', 'up', { note: 'seen as a team player' })],
    minus: [hint('recovery', 'down'), hint('form', 'down', { note: 'next day, slightly' }), hint('money', 'down'), hint('coach', 'down', { when: 'often', note: 'too often and coach and management worry' })],
  },
  party: {
    name: 'Party',
    plus: [hint('morale', 'up', { big: true }), hint('story', 'up', { note: 'a new contact or a rival' })],
    minus: [hint('recovery', 'down', { big: true }), hint('injury', 'up', { note: 'next match' }), hint('news', 'up', { note: 'may reach the newsletter and your market interest' })],
  },
  'video-games': {
    name: 'Video games',
    plus: [hint('stress', 'down')],
    minus: [hint('rest', 'down', { note: 'no physical recovery or social gain' }), hint('sleep', 'down', { note: 'a little, if late' })],
  },
  'early-sleep': {
    name: 'Early to sleep',
    plus: [hint('recovery', 'up', { big: true }), hint('injury', 'down'), hint('form', 'up')],
    minus: [hint('social', 'down', { note: 'no morale or social gain' }), hint('friendship', 'down', { when: 'every-night', note: 'every night, friendships slowly drift' })],
  },
  'tactics-coach': {
    name: 'Talk tactics with coach',
    plus: [hint('tactics', 'up', { note: 'learn or improve a tactic' }), hint('coach', 'up')],
    minus: [hint('rest', 'down', { note: 'not rest' }), hint('fatigue', 'up', { note: 'small' })],
  },
  date: {
    name: 'Date with partner',
    plus: [hint('relationship', 'up'), hint('morale', 'up'), hint('doubles', 'up', { when: 'partner-plays', note: 'if your partner plays' })],
    minus: [hint('recovery', 'down', { note: 'late night' }), hint('relationship', 'down', { when: 'neglect', note: 'neglect strains it' })],
  },
  'film-analyst': {
    name: 'Film study with analyst',
    plus: [hint('scouting', 'up', { note: 'on your next opponent' })],
    minus: [hint('fatigue', 'up'), hint('rest', 'down', { note: 'no rest' })],
  },
  'quiet-night': {
    name: 'Quiet night or call home',
    plus: [hint('morale', 'up'), hint('homesick', 'down', { when: 'travelling', note: 'when travelling' })],
    minus: [],
  },
};

export const EVENING_IDS = Object.keys(EVENING_OPTIONS);

const toRng = (r) => (typeof r === 'function' ? r : seededRandom(Number.isFinite(r) ? r : 1));

// What the player can choose this evening.
// ctx: { partner, coach, analyst, club, travelling }
export function eveningOptions(ctx = {}) {
  return EVENING_IDS.map((id) => {
    const o = EVENING_OPTIONS[id];
    let reason = null;
    if (id === 'date' && !ctx.partner) reason = 'You are not seeing anyone.';
    if (id === 'tactics-coach' && !ctx.coach) reason = 'You have no coach to talk to.';
    if (id === 'film-analyst' && !ctx.analyst) reason = 'You have no analyst.';
    if (id === 'drinks-team' && !ctx.club) reason = 'You have no teammates or colleagues yet.';
    return { id, name: o.name, plus: o.plus.map((h) => ({ ...h })), minus: o.minus.map((h) => ({ ...h })), available: !reason, reason };
  });
}

// The effect of one evening. ctx: { travelling, partnerPlays }
// Fields (all optional): sleep (0..1 for the week), recovery (fatigue points
// back, negative = a hit), morale, stress, mentalFatigue, form, homesick,
// nextRisk (multiplies next matches' injury risk), money, tags, people
// ([{ target, kind }] causes for relationships.js), tactic, scouting,
// chemistry, team (team-chemistry cause weight).
export function eveningEffect(id, ctx = {}) {
  const C = EVENING.COST;
  switch (id) {
    case 'drinks-friends':
      return { sleep: 0.55, recovery: -10, morale: 6, stress: -6, form: -0.03, nextRisk: 1.08, money: -C.drinks, tags: ['late-night', 'drinks'], people: [{ target: 'friends', kind: 'drinks-together' }] };
    case 'drinks-team':
      return { sleep: 0.55, recovery: -10, morale: 4, stress: -4, form: -0.03, nextRisk: 1.08, money: -C.drinks, tags: ['late-night', 'drinks'], team: 2, people: [{ target: 'teammates', kind: 'drinks-together' }, { target: 'management', kind: 'team-player' }] };
    case 'party':
      return { sleep: 0.3, recovery: -20, morale: 12, stress: -10, form: -0.06, nextRisk: 1.3, money: -C.party, tags: ['late-night', 'party'], people: [] };
    case 'video-games':
      return { sleep: 0.78, recovery: 0, morale: 1, stress: -10, tags: ['screen'], people: [] };
    case 'early-sleep':
      return { sleep: 1, recovery: 18, nextRisk: 0.92, form: 0.04, tags: ['sleep'], people: [] };
    case 'tactics-coach':
      return { sleep: 0.8, recovery: 0, mentalFatigue: 8, tactic: { gain: EVENING.TACTIC_GAIN }, tags: ['tactics'], people: [{ target: 'coach', kind: 'tactics-talk' }] };
    case 'date':
      return { sleep: 0.7, recovery: -6, morale: 8, stress: -6, money: -C.date, chemistry: !!ctx.partnerPlays, tags: ['late-night', 'date'], people: [{ target: 'partner', kind: 'date' }] };
    case 'film-analyst':
      return { sleep: 0.8, recovery: 0, mentalFatigue: 10, scouting: true, tags: ['film'], people: [{ target: 'analyst', kind: 'film-study' }] };
    case 'quiet-night':
      return { sleep: EVENING.SLEEP_NORMAL, recovery: 0, morale: 4, stress: -4, homesick: ctx.travelling ? -18 : -6, tags: ['quiet'], people: [{ target: 'family', kind: 'social' }] };
    default:
      return { sleep: EVENING.SLEEP_NORMAL, tags: [], people: [] };
  }
}

// Story moments and headlines from a night out (random, seeded). Returns
// { moment: null | { kind }, news: bool, draw }.
export function eveningStory(id, ctx = {}, rng = null) {
  const R = toRng(rng);
  if (id === 'party') {
    const moment = R() < EVENING.PARTY_STORY ? { kind: pickWeighted(R, PARTY_MOMENTS) } : null;
    const news = R() < EVENING.PARTY_NEWS;
    const draw = news ? (R() < EVENING.PARTY_DRAW_GOOD ? EVENING.DRAW_UP : EVENING.DRAW_DOWN) : 0;
    return { moment, news, draw };
  }
  if (id === 'drinks-friends' || id === 'drinks-team') {
    const news = R() < EVENING.DRINKS_NEWS;
    return { moment: null, news, draw: news ? EVENING.DRAW_DOWN : 0 };
  }
  return { moment: null, news: false, draw: 0 };
}

// "Too often" and "every night", read from the last evenings (newest last).
export function eveningPattern(recent = []) {
  const lately = recent.slice(-EVENING.WORRY_WINDOW);
  const nightsOut = lately.filter((id) => id === 'drinks-friends' || id === 'drinks-team' || id === 'party').length;
  let earlyStreak = 0;
  for (let i = recent.length - 1; i >= 0 && recent[i] === 'early-sleep'; i--) earlyStreak++;
  return { nightsOut, worry: nightsOut >= EVENING.WORRY_NIGHTS, earlyStreak, drift: earlyStreak >= EVENING.DRIFT_STREAK };
}

function pickWeighted(rng, entries) {
  let total = 0;
  for (const [, w] of entries) total += w;
  let x = rng() * total;
  for (const [v, w] of entries) {
    x -= w;
    if (x < 0) return v;
  }
  return entries[entries.length - 1][0];
}
