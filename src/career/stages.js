// Career stages (design 2026-12-12, docs/superpowers/specs/2026-12-12-career-progression-design.md §6).
// A career made by the game is "staged": it moves Student -> Circuit -> National -> Pro -> Retired, and each
// stage has its own small set of features. A feature opens only through its story moment (story.js), and a
// feature that has not opened does not exist on screen.
//
// Careers made without the story (older saves turned into stages by migrateStage, and the module tests that
// drive the world directly) keep the old free reveal: stageOf() reports 'pro' for them, so every gate is open.
// Pure: no DOM, no clock, no Math.random.

export const STAGES = ['student', 'circuit', 'national', 'pro', 'retired'];
export const STAGE_NAMES = { student: 'Academy student', circuit: 'On the circuit', national: 'National level', pro: 'League pro', retired: 'Retired' };
const rank = (s) => STAGES.indexOf(s);

export const staged = (career) => !!career?.moments?.on;
export const stageOf = (career) => (career?.retired ? 'retired' : staged(career) ? career.stage || 'student' : 'pro');
export const stageAtLeast = (career, s) => rank(stageOf(career)) >= rank(s);

// Stages only go forward (design §6.1). Returns true when the stage changed.
export function setStage(career, s) {
  if (!staged(career) || rank(s) <= rank(career.stage || 'student')) return false;
  career.stage = s;
  career.stageLog = career.stageLog || [];
  career.stageLog.push({ stage: s, week: career.week });
  return true;
}

// Backend thresholds (design: the † values). The player never sees any of these.
export const GATE = {
  READY: 1,                 // the coach's readiness at which they enter you in a tournament ...
  READY_WEEKS: 4,           // ... and not before this many weeks at the academy
  OPENS_LEVEL: 3.5,         // Career Level that qualifies you for the opens' amateur brackets (or a regional title)
  NC_REGIONAL_RANK: 5,      // regional ranking that, with a regional final, brings the National Championship invitation (or a semi-final in a 4.5+ open division)
  NC_LEVEL: 3.4,            // ... and not below this Career Level (a 32-player national field is a step up)
  NATIONAL_LEVEL: 4.25,     // the committee's shortlist starts here
  PRO_LEVEL: 5.0,           // the Pro division of the opens (with Tour Points)
  QUIT_JOB_WEEKS: 8,        // prize money in hand that covers this many weeks of costs lets you quit the job
  OWN_LEVEL: 6.25,          // owning before retirement: this Level or a big title, plus money and spotlight
  OWN_DRAW: 60,             // spotlight (the hidden draw) needed to own before retirement
  OWN_MONEY: 250000,        // money needed to start an academy
};

const got = (career, id) => career.unlocks?.got?.[id] !== undefined;
const stat = (career, k) => career.stats?.[k] || 0;

// The stage each system belongs to (design §6.4), and its trigger in a staged career. Systems not listed keep
// their unlocks.js trigger behind the stage. f: the facts index.js gathers (factsFor).
export const SYSTEM_STAGE = {
  basics: 'student', opens: 'circuit', regional: 'circuit', ranking: 'circuit', doubles: 'circuit', pro: 'circuit', finals: 'circuit',
  nc: 'circuit', national: 'national', agents: 'national', auction: 'national',
  clubs: 'pro', body: 'pro', analyst: 'pro', press: 'pro', sponsors: 'pro', relationships: 'pro', nightlife: 'pro', gifts: 'pro',
  mind: 'pro', staff: 'pro', transfers: 'pro', academy: 'pro', auctions: 'pro',
};

// What a system needs open first in a staged career, where it differs from unlocks.js (the national team and the
// agent follow the National Championship, not the tour ranking).
export const STAGED_REQUIRES = { national: ['nc'], agents: ['nc'] };

const met = (c, id) => c.moments?.seen?.[id] !== undefined;
export const STAGED_WHEN = {
  basics: () => true,
  regional: (c, f) => (f.localFinals || 0) >= 1 || (c.student?.readiness || 0) >= GATE.READY * 1.6,
  opens: (c, f) => (f.regionalTitles || 0) >= 1 || c.me.level >= GATE.OPENS_LEVEL,
  ranking: (c) => got(c, 'opens') && stat(c, 'opensPlayed') >= 1,
  doubles: (c) => got(c, 'opens'),
  pro: (c) => got(c, 'opens') && c.me.level >= GATE.PRO_LEVEL,
  finals: (c, f) => f.finalsQualified,
  nc: (c, f) => c.me.level >= GATE.NC_LEVEL && ((f.regionalRank > 0 && f.regionalRank <= GATE.NC_REGIONAL_RANK && (f.regionalFinals || 0) >= 1) || (got(c, 'opens') && (c.stats?.bestTopStage ?? -1) >= 3)), // a regional finalist near the top of the ranking, or a semi-final in a strong open division
  national: (c, f) => got(c, 'nc') && (f.ncBest || -1) >= 3 && c.me.level >= GATE.NATIONAL_LEVEL && f.nationalStanding >= 0 && f.nationalStanding < 6,
  agents: (c, f) => got(c, 'nc') && ((f.ncBest ?? -1) >= 1 || (c.me.caps || 0) >= 1), // the last 16 of the National Championship (design: a quarter-final †, tuned)
  auction: (c) => got(c, 'agents') && !!c.agent,
  // the Pro world opens a feature at a time (design §6.4, gates 18–32), in this order as a rule
  clubs: (c) => !!c.me.club,
  body: (c, f) => !!c.me.club && met(c, 'meet-clubcoach') && ((f.clubWeeks || 0) >= 2 || (f.hurt && (f.clubWeeks || 0) >= 1)),
  analyst: (c, f) => !!c.me.club && met(c, 'meet-clubcoach') && ((f.clubWeeks || 0) >= 3 || ((f.leagueLosses || 0) >= 1 && (f.clubWeeks || 0) >= 1)),
  press: (c, f) => !!c.me.club && met(c, 'meet-clubcoach') && (f.leagueMatches || 0) >= 1,
  sponsors: (c, f) => !!c.me.club && got(c, 'press') && !!c.agent && (f.draw >= 30 || f.sponsorLead || (f.clubWeeks || 0) >= 14),
  relationships: (c, f) => !!c.me.club && met(c, 'meet-clubcoach') && ((f.clubWeeks || 0) >= 4 || f.partnerMax >= 3),
  nightlife: (c, f) => got(c, 'relationships') && f.friends >= 1 && (f.clubWeeks || 0) >= 6,
  gifts: (c, f) => got(c, 'relationships') && f.friends >= 1 && (f.clubWeeks || 0) >= 8,
  mind: (c, f) => !!c.me.club && (f.clubWeeks || 0) >= 2 && ((f.lossRun || 0) >= 3 || (f.leagueLosses || 0) >= 4),
  staff: (c, f) => !!c.me.club && (f.sponsorMoney > 0 || (f.clubWeeks || 0) >= 8),
  transfers: (c, f) => !!c.me.club && (f.clubWeeks || 0) >= 20 && (f.seasonEndInClub || (f.clubWeeks || 0) >= 40), // a whole season in a club
  academy: (c, f) => canOwn(c, f),
  auctions: (c, f) => canOwn(c, f) && got(c, 'academy'),
};

// "Big title" (design §6.4): the National Championship, a pro-division open, the Tour Finals, a league title or
// the Nations Cup.
export const bigTitles = (c, f = {}) => stat(c, 'proTitles') + stat(c, 'proFinalsTitles') + stat(c, 'leagueTitles') + stat(c, 'cupTitles') + (f.ncTitles || c.nc?.titles || 0);
export function canOwn(career, f = {}) {
  if (career.retired) return true; // after retirement money is the only bar (checked when buying)
  return (career.me.best >= GATE.OWN_LEVEL || bigTitles(career, f) >= 1) && (career.me.draw || 0) >= GATE.OWN_DRAW && career.money >= GATE.OWN_MONEY;
}

// An older save turned into stages from its facts (design §12).
export function migrateStage(career) {
  if (career.retired) return 'retired';
  if (career.me.club) return 'pro';
  if ((career.me.caps || 0) > 0 || got(career, 'national')) return 'national';
  if (stat(career, 'opensPlayed') > 0) return 'circuit';
  return 'student';
}
