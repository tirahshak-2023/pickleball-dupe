// The week, lived one day at a time (owner, 2026-12-11). The plan is made for
// seven days (week-plan.js); once the week starts the player walks through it
// day by day: each day says what happened, a training session can be played
// (the mini-games), staff sessions are real steps (the physio's report, the
// coach's session), and match days hold the matches. Pure logic: the words
// for each day and which day a match falls on. No DOM, no clock, no
// Math.random (a seeded stream picks between ways of telling the same day).
import { WEEK } from './week-plan.js';
import { seededRandom } from '../constants.js';
import { STYLE_NAMES } from './world.js';

const pickOf = (R, list) => list[Math.floor(R() * list.length) % list.length];

// What each session is like, in a sentence or two (who: the staff member's name, when there is one).
export const SESSION_STORY = {
  'train-hard': [
    'A long, hard morning: court sprints, then drills until your shirt was soaked, then the gym.',
    'Two hours flat out. Your legs were burning by the last drill.',
  ],
  technical: [
    'Grooving strokes: hundreds of dinks, then drops from the baseline until they landed soft.',
    'Serve, return, third-shot drop, over and over, until each one felt the same.',
  ],
  footwork: [
    'Ladder drills, split steps and side shuffles, then recovery steps back to the kitchen line.',
    'Cones, quick feet and balance work on one leg. Short, sharp and tiring.',
  ],
  strength: [
    'Squats, split squats and a core circuit in the gym.',
    'Legs, trunk and shoulders: heavy enough to count, careful enough to stay healthy.',
  ],
  yoga: [
    'An hour of slow stretching, breathing and balance. Your hips thanked you.',
    'Mobility on the mat: long holds, steady breathing, nothing rushed.',
  ],
  'dance-cardio': [
    'A dance cardio class: an hour of moving to music, low on impact and high on sweat.',
    'Cardio to music. You laughed at yourself more than once and kept going.',
  ],
  recovery: [
    'Pool, foam roller and an easy walk. The body got a chance to catch up.',
    'A slow recovery session: stretching, a swim and a long walk.',
  ],
  rest: [
    'A day off. No court, no gym, no alarm.',
    'You rested. Sleep, food, a film. Nothing else.',
  ],
  'sponsor-event': [
    'A day for the sponsor: photos, a meet-and-greet and a short clinic for fans.',
    'Smiling for the cameras, signing paddles and hitting with fans for the sponsor.',
  ],
  social: [
    'Lunch and a long walk with people you like. No pickleball talk, mostly.',
    'A social day: good food, good company, an early-evening coffee.',
  ],
  'practice-games': [
    'Practice games with hitting partners: real points, real pressure, no ranking points.',
    'A few practice sets. You tried things you would not try in a match.',
  ],
  'ball-machine': [
    'The ball machine fired the same shot hundreds of times. You answered hundreds of times.',
    'Repetition on the ball machine: one shot, one target, again and again.',
  ],
  clinic: [
    'You coached a group of club players for a fee. Good money, tired voice.',
    'A paid clinic: teaching the basics to a keen group of club players.',
  ],
  'academy-coach': [
    'You spent the day coaching at your academy, court by court, student by student.',
    'A day at the academy: feeding balls, fixing grips, watching the students play.',
  ],
  'staff-coach': [
    '{who} ran a full session: drills, then match situations, then a talk about the next opponent.',
    'A session with {who}. Hard on court, clear in the talk afterwards.',
  ],
  'staff-technical': [
    '{who} worked on your shots one by one, filming every few minutes to show you the change.',
    'Shot work with {who}: small changes to grip and contact, repeated until they stuck.',
  ],
  'staff-strength': [
    '{who} took you through a strength and conditioning session built for your body this week.',
    'Strength work with {who}: every lift checked, every rest timed.',
  ],
  'staff-analyst': [
    '{who} sat you down with match data: where your points are won, where they are lost.',
    'A data session with {who}: your own matches, frame by frame.',
  ],
  'staff-physio': [
    '{who} checked you over from ankles to shoulders and wrote up a report.',
    'A physio session with {who}: tests, treatment and a written report.',
  ],
  'staff-massage': [
    'A long sports massage with {who}. You nearly fell asleep.',
    '{who} worked the knots out of your legs and back.',
  ],
  'staff-nutritionist': [
    '{who} went through what you eat and built a plan for the week ahead.',
    'Food planning with {who}: when to eat, what to eat, and what to stop eating.',
  ],
  'staff-psychologist': [
    'An hour with {who}: talking, breathing, and a routine for the pressure points.',
    '{who} helped you put the last few weeks into words. It helped.',
  ],
};

export const EVENING_STORY = {
  'early-sleep': ['Early to bed. Lights off before ten.', 'An early night and a long sleep.'],
  'quiet-night': ['A quiet night in, and a call home.', 'A quiet evening: dinner, a book, a call with family.'],
  'video-games': ['A few hours of video games. You went to bed later than planned.', 'Games night on the sofa.'],
  'drinks-friends': ['Drinks with friends. Good stories, a late taxi home.', 'Out with friends: a few drinks and a lot of laughing.'],
  'drinks-team': ['Drinks with the team. You heard every story twice.', 'Out with teammates after training.'],
  party: ['A party. You got home after two in the morning.', 'A big night out. The morning will remember it.'],
  date: ['A date night. Dinner, a walk, no talk about pickleball.', 'An evening with your partner.'],
  'tactics-coach': ['Tactics over dinner with your coach: patterns, plans, the next opponent.', 'Your coach drew plays on a napkin all evening.'],
  'film-analyst': ['Film study with your analyst until late.', 'Clips, numbers and notes with your analyst.'],
};

// Which day a match is played on: opens run Friday to Sunday (early rounds
// first), the league on Saturday, national ties at the weekend (the final on
// Sunday), a club trial on Wednesday. kind: 'open' | 'tour' | 'finals' |
// 'league' | 'national' | 'trial'; round: 0-based; rounds: rounds in the draw.
export function dayOfMatch(kind, round = 0, rounds = 1, final = false) {
  const days = WEEK.MATCH_DAYS[kind] || WEEK.MATCH_DAYS.open;
  if (kind === 'national') return final ? days[days.length - 1] : days[0];
  if (days.length === 1) return days[0];
  const n = Math.max(1, rounds);
  const k = Math.min(days.length - 1, Math.floor((Math.max(0, round) * days.length) / n));
  return days[k];
}

// The words for one day. ctx: { index, day (activity id or null), evening,
// matchLabel, staffName (who runs a staff session), seed }. Returns [lines].
export function dayStory(ctx = {}) {
  const R = seededRandom(((ctx.seed >>> 0) || 1) + 31 * (ctx.index || 0));
  const lines = [];
  if (ctx.matchLabel) lines.push(`Match day: ${ctx.matchLabel}.`);
  else {
    const id = ctx.day || 'rest';
    const list = SESSION_STORY[id] || [`${id}.`];
    lines.push(pickOf(R, list).replace('{who}', ctx.staffName || 'Your coach'));
  }
  if (ctx.evening && EVENING_STORY[ctx.evening]) lines.push(pickOf(R, EVENING_STORY[ctx.evening]));
  return lines;
}

// Which mini-game a session plays (null: nothing to play, the day just happens).
export const SESSION_GAME = {
  'train-hard': 'intervals', technical: 'targets', footwork: 'ladder', strength: 'lift', yoga: 'breath', 'dance-cardio': 'rhythm',
  recovery: 'roller', 'practice-games': 'targets', 'ball-machine': 'targets', 'staff-coach': 'targets', 'staff-technical': 'targets',
  'staff-strength': 'lift', 'staff-analyst': 'film', 'staff-psychologist': 'focus', 'academy-coach': 'feed',
  'academy-session': 'targets', 'extra-lesson': 'feed',
};

// The coach's pre-match words by the opponent's style (plain advice, no numbers).
export const STYLE_PLAN = {
  allround: ['They do everything reasonably well, so win the basics: serve deep, return deep, get to the kitchen line first.', 'Be patient in the dink rallies and attack only balls that sit up.'],
  banger: ['They hit hard and early. Keep the ball low and soft so they have to hit up.', 'Block their drives back to their feet, then reset to the kitchen.'],
  dinker: ['They love the soft game. Stay patient at the kitchen and speed up only a ball above the net.', 'Mix in the odd drive from the baseline to pull them out of their comfort zone.'],
  lobber: ['They lob a lot. Do not crowd the kitchen line when they have time; stay ready to turn and chase.', 'Take the overhead early when it comes, and aim it at their feet.'],
  counter: ['They want your pace to use against you. Do not feed them hard balls.', 'Use drops and slow dinks, and change the speed often.'],
};

export function coachLines(opponents = [], extra = []) {
  const lines = [];
  const styles = [...new Set(opponents.map((o) => o.style).filter(Boolean))];
  for (const s of styles) for (const l of STYLE_PLAN[s] || []) lines.push(l);
  for (const o of opponents) {
    if (o.hand === 'left') lines.push(`${o.name} is left-handed: their forehand is on the side you expect the backhand.`);
    for (const i of o.injuries || []) lines.push(`${o.name} has a known ${i.region} problem. Make them move.`);
  }
  for (const l of extra || []) if (l && !lines.includes(l)) lines.push(l);
  return lines.filter(Boolean).slice(0, 6);
}
export const styleName = (s) => STYLE_NAMES[s] || s;
