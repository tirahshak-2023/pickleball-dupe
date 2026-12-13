// Career phased reveal: the athlete knows only the start (weeks, training,
// the amateur opens, Career Level, money). Every other system appears when
// the story and the results call for it, never on a timer alone, and the
// player is never told what comes next. This file is the reveal graph: each
// system has the systems it needs first and a trigger read from the career.
// The full order and triggers are written in docs/career.md (the Career
// spec); the in-game manual reveals a chapter only once its system is open.
import { stageRank } from './tour.js';
import { tierRank } from './agents.js';
import { staged, stageAtLeast, SYSTEM_STAGE, STAGED_WHEN, STAGED_REQUIRES } from './stages.js';

export const UNLOCK = {
  BODY_MATCHES: 8,          // matches played after which the body becomes part of the story
  STAFF_LEVEL: 3.25,        // Career Level ...
  STAFF_PRIZE: 600,         // ... and prize money won, or ...
  STAFF_MATCHES: 12,        // ... matches played, before a coach comes calling
  DOUBLES_OPENS: 2,         // opens played before someone asks you to partner them
  AGENT_LEVEL: 3.5,         // Career Level that interests agents (or a quarter-final)
  CLUB_LEVEL: 3.75,         // Career Level for a direct club approach, with a semi-final
  PARTNER_MATCHES: 3,       // doubles matches with one partner that make a real friendship
  SPONSOR_DRAW: 35,         // hidden draw at which brands notice you ...
  SPONSOR_DRAW_AGENT: 25,   // ... or this with a Standard or Elite agent
  NATIONAL_LEVEL: 4.25,     // Career Level and ...
  NATIONAL_SHORTLIST: 6,    // ... a place among the best of your nation, for the committee
  PRO_LEVEL: 5.0,           // Career Level that opens the Pro division
};

// x: facts the caller gathers each check (see factsFor in index.js).
export const SYSTEMS = [
  { id: 'basics', requires: [], when: () => true },
  { id: 'ranking', requires: ['basics'], when: (c) => c.stats.opensPlayed >= 1 },
  { id: 'body', requires: ['basics'], when: (c, x) => x.hurt || c.stats.matches >= UNLOCK.BODY_MATCHES },
  { id: 'doubles', requires: ['ranking'], when: (c) => c.stats.opensPlayed >= UNLOCK.DOUBLES_OPENS || c.stats.bestStage >= stageRank('QF') },
  { id: 'staff', requires: ['basics'], when: (c) => (c.me.level >= UNLOCK.STAFF_LEVEL && c.stats.prize >= UNLOCK.STAFF_PRIZE) || c.stats.matches >= UNLOCK.STAFF_MATCHES },
  { id: 'agents', requires: ['ranking'], when: (c) => c.stats.bestStage >= stageRank('QF') || c.me.level >= UNLOCK.AGENT_LEVEL },
  { id: 'clubs', requires: ['agents'], when: (c, x) => x.clubOffer || x.agentTier >= tierRank('standard') || (c.me.level >= UNLOCK.CLUB_LEVEL && c.stats.bestStage >= stageRank('SF')) },
  { id: 'relationships', requires: ['basics'], when: (c, x) => !!c.me.club || x.partnerMax >= UNLOCK.PARTNER_MATCHES },
  { id: 'nightlife', requires: ['relationships'], when: (c, x) => !!c.me.club || x.friends >= 1 },
  { id: 'analyst', requires: ['ranking'], when: (c, x) => x.hasAnalyst },
  { id: 'sponsors', requires: ['ranking'], when: (c, x) => x.draw >= UNLOCK.SPONSOR_DRAW || (x.agentTier >= tierRank('standard') && x.draw >= UNLOCK.SPONSOR_DRAW_AGENT) || x.sponsorLead },
  { id: 'national', requires: ['ranking'], when: (c, x) => c.me.level >= UNLOCK.NATIONAL_LEVEL && x.nationalStanding >= 0 && x.nationalStanding < UNLOCK.NATIONAL_SHORTLIST },
  { id: 'pro', requires: ['ranking'], when: (c) => c.me.level >= UNLOCK.PRO_LEVEL },
  { id: 'finals', requires: ['ranking'], when: (c, x) => x.finalsQualified },
  { id: 'transfers', requires: ['clubs'], when: (c, x) => x.seasonEndInClub || x.transferOffer },
  { id: 'academy', requires: ['ranking'], when: (c, x) => c.stats.proTitles >= 1 || c.stats.proFinalsTitles >= 1 || c.stats.cupTitles >= 1 || x.retired },
  { id: 'auctions', requires: ['academy'], when: (c, x) => x.auctionWeek || x.retired },
  // Career progression (2026-12-12): systems that exist only in staged careers (stages.js holds their triggers).
  { id: 'regional', requires: ['basics'], when: () => false },
  { id: 'opens', requires: ['basics'], when: () => false },
  { id: 'nc', requires: ['basics'], when: () => false },
  { id: 'auction', requires: ['agents'], when: () => false },
  { id: 'press', requires: ['basics'], when: () => false },
  { id: 'gifts', requires: ['relationships'], when: () => false },
  { id: 'mind', requires: ['basics'], when: () => false },
];
export const SYSTEM_IDS = SYSTEMS.map((s) => s.id);
const BY_ID = Object.fromEntries(SYSTEMS.map((s) => [s.id, s]));

export function freshUnlocks() {
  return { v: 1, got: { basics: 0 }, order: ['basics'], queue: [] };
}

export const isOpen = (career, id) => !!career.unlocks && career.unlocks.got[id] !== undefined;
export const openSystems = (career) => career.unlocks.order.slice();

// Reveals that are story events in themselves (an offer arrives, a place at
// the Finals) open at once; the others are paced, at most this many a week.
const PROMPT = new Set(['clubs', 'sponsors', 'finals', 'transfers', 'auctions', 'academy']);
export const MAX_REVEALS_A_WEEK = 2;

function open(career, id) {
  career.unlocks.got[id] = career.week;
  career.unlocks.order.push(id);
  career.unlocks.queue = career.unlocks.queue.filter((x) => x !== id);
  if (career.unlocks.waiting) career.unlocks.waiting = career.unlocks.waiting.filter((x) => x !== id);
}

// Check every locked system against the facts. A system qualifies when its
// trigger holds and everything it needs is open (or already waiting), and it
// keeps its place once earned. Waiting systems open in graph order, at most
// MAX_REVEALS_A_WEEK ordinary reveals a week. Returns the ids opened now.
//
// In a staged career (stages.js) a system is checked only once its stage is reached, with its staged trigger,
// and it does not open by itself: facts.$moment(id) queues the story moment that reveals it (story.js), and the
// system waits in U.waiting until that moment is played (openNow). Returns the ids opened now.
export function checkUnlocks(career, facts) {
  const U = career.unlocks;
  U.queue = U.queue || [];
  U.waiting = U.waiting || [];
  const st = staged(career);
  for (const s of SYSTEMS) {
    if (isOpen(career, s.id) || U.queue.includes(s.id) || U.waiting.includes(s.id)) continue;
    const req = (st && STAGED_REQUIRES[s.id]) || s.requires;
    if (!req.every((r) => isOpen(career, r) || U.queue.includes(r))) continue;
    if (st && SYSTEM_STAGE[s.id] && !stageAtLeast(career, SYSTEM_STAGE[s.id])) continue;
    if (st && career.retired && s.id !== 'academy' && s.id !== 'auctions') continue; // retired: only the paths after playing
    const when = st ? STAGED_WHEN[s.id] || s.when : s.when;
    if (when(career, facts)) U.queue.push(s.id);
  }
  const opened = [];
  let changed = true;
  while (changed) {
    changed = false;
    const thisWeek = U.order.filter((id) => U.got[id] === career.week && !PROMPT.has(id)).length;
    for (const id of U.queue) {
      if (!((st && STAGED_REQUIRES[id]) || BY_ID[id].requires).every((r) => isOpen(career, r))) continue;
      if (!PROMPT.has(id) && thisWeek >= MAX_REVEALS_A_WEEK) continue;
      // a staged career meets one new feature a week: its moment waits for the next week otherwise
      if (st && facts.$moment && SYSTEM_STAGE[id] === 'pro' && proBusy(career, U)) continue;
      if (st && facts.$moment && facts.$moment(id)) { // its story moment is queued: it opens when that is played
        U.waitWeek = { ...(U.waitWeek || {}), [id]: career.week };
        U.queue = U.queue.filter((x) => x !== id);
        U.waiting.push(id);
        changed = true;
        break;
      }
      open(career, id);
      opened.push(id);
      changed = true;
      break;
    }
  }
  return opened;
}

// a Pro reveal is waiting to be played, or one was queued or played this week
function proBusy(career, U) {
  const pro = (x) => SYSTEM_STAGE[x] === 'pro';
  if (U.waiting.some(pro)) return true;
  if (Object.entries(U.waitWeek || {}).some(([x, w]) => pro(x) && w === career.week)) return true;
  return Object.entries(U.got || {}).some(([x, w]) => pro(x) && w >= career.week - 1);
}

// Force a system open (a story event that is itself the reveal, such as a
// club's offer arriving). Its requirements must already be open.
export function openNow(career, id) {
  const s = BY_ID[id];
  if (!s || isOpen(career, id) || !((staged(career) && STAGED_REQUIRES[id]) || s.requires).every((r) => isOpen(career, r))) return false;
  career.unlocks.queue = career.unlocks.queue || [];
  open(career, id);
  return true;
}

// The story card that marks a reveal. It tells what happened, never what is next.
export const REVEAL_TEXT = {
  ranking: { title: 'Tour Points', text: 'Your first open is done, and your name is on the tour ranking. Results at the opens earn Tour Points; the ranking decides the seeds.' },
  body: { title: 'Listen to your body', text: 'The weeks are adding up in your legs. How you train, eat, sleep and rest now matters, and the physio is there when something hurts.' },
  doubles: { title: 'A partner', text: 'A player you met at the open asks if you would like to team up in the doubles and mixed draws.' },
  staff: { title: 'A coach calls', text: 'A local coach has seen you play and offers to work with you. You can build a team of your own now.' },
  agents: { title: 'An agent\'s card', text: 'After your last open an agent left a card in your bag. Agents handle paperwork, find leads and negotiate; you decide.' },
  clubs: { title: 'The leagues', text: 'Club pickleball wants you. A place in a club means a salary, teammates, staff and league matches.' },
  relationships: { title: 'People', text: 'The people around you are starting to matter: teammates, friends, rivals. The newsletter keeps the stories.' },
  nightlife: { title: 'Evenings out', text: 'You have been invited out. Evenings are a choice: they give something and they cost something.' },
  analyst: { title: 'The data', text: 'You have an analyst now. Every match is recorded, and the analyst reads opponents from that data.' },
  sponsors: { title: 'A brand calls', text: 'A brand has noticed you. Sponsors pay and bring gear, and they expect things in return.' },
  national: { title: 'The committee', text: 'The national selection committee has added you to its list of players to watch.' },
  pro: { title: 'The Pro tour', text: 'Your Level puts you within reach of the Pro division. Entry goes by Tour Points.' },
  finals: { title: 'The Tour Finals', text: 'Your season\'s points have earned you a place at the Tour Finals.' },
  transfers: { title: 'The market', text: 'Other clubs are watching. At the end of a season offers may come; staying is always allowed.' },
  academy: { title: 'Your own academy', text: 'A title like that opens doors. You can start an academy of your own.' },
  auctions: { title: 'The club auctions', text: 'Clubs change hands in the off-season. Each league sells its clubs in its own week after the season. Buying one takes millions, so it takes partners: businesspeople who put money in beside you.' },
};
