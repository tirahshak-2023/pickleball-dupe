// Career: the only API the UI uses (architecture §5). A career is one
// JSON-safe object stored at profile.career, with its own version, seed and
// random state. Every random draw comes from streams seeded by the career's
// seed and the week (or the match), so the same seed and the same choices
// replay the same career. The world (players, clubs, leagues, nations, the
// tour) is simulated around the athlete; the athlete's matches are played.
import { generateWorld, newYouth, weeklyPay, NATIONS, nationName, normGender, hash32, rngFor, clamp, round2, lookOf, traitsOf, divisionOfLevel, DIVISION_BY_ID, makePerson, isOut, addInjury, npcWeek, seasonTurn, nameOf, STYLE_NAMES } from './world.js';
import { CALENDAR, weekInfo, weekTitle, weekOfSeason, dateLabel, absWeek, nationalId } from './calendar.js';
import {
  TOUR, CATS, DISCS, freshTour, bootstrapLastSeason, ensureSeasonEvents, eventsOfWeek, makeEventDraws, completeEvent, humanMatchIn,
  applyHumanTourMatch, rankOf, rankingList, rateHuman, keepRecord, recordsForPlayer, personOf, entryOptions, enterEvent, withdrawEntry, roundName,
  roundStage, isFinalRound, drawHasHuman, mediaWeek, pruneOldPoints, humanFinalsDraws, stageRank, stageName,
} from './tour.js';
import {
  CLUB, CAT_NAMES, freshLeague, startLeagueWeek, humanRubber, simRubbers, applyHumanRubber, finishLeagueWeek, seasonEndLeagues,
  joinClub, leaveClub, refreshFavourites, clubView, clubOf, humanClub, tieScore,
} from './clubs.js';
import {
  freshNational, selectSquads, declineTour, startNationalWeek, humanNationalRubber, simNationalRubbers, applyHumanNationalRubber,
  finishNationalTies, makeCupFinal, nationalView, humanStanding, NATIONAL,
} from './national.js';
import { agentList, signAgent, agentPerks, agentAdvice, agentLeads, agentView, currentAgent, tierRank } from './agents.js';
import { freshSponsorship, sponsorOffer, acceptSponsor, sponsorWeek, noteAppearance, noteResult, gearModifiers, sponsorKit, sponsorView, activeDeals } from './sponsors.js';
import { updateDraw, directOffer, trialOffer, trialOpponent, trialVerdict, seasonEndOffers, npcTransfers } from './transfers.js';
import { freshUnlocks, isOpen, checkUnlocks, openNow, REVEAL_TEXT, SYSTEMS } from './unlocks.js';
import * as Life from './life-adapter.js';
import * as People from './people.js';
import * as WeekPlan from './week-plan.js';
import * as Days from './days.js';
import * as After from './after.js';
import * as Owners from './owners.js';
import * as Story from './story.js';
import * as St from './student.js';
import * as Ci from './circuit.js';
import { staged, stageOf, stageAtLeast, setStage, STAGES, STAGE_NAMES, GATE } from './stages.js';
import * as StudentStory from './story/student.js'; // registers the Student stage's moments
import * as CircuitStory from './story/circuit.js'; // the circuit's moments
import * as NationalStory from './story/nationals.js'; // the national stage's moments
import * as Nat from './nationals.js';
import * as AgentStory from './story/agent.js'; // the agent and the player auction
import * as PAuc from './auction.js';
import * as Pro from './pro.js'; // the Pro world (Slice 5)
import * as ProStory from './story/pro.js';
import * as EndStory from './story/end.js';
export { WEEK } from './week-plan.js';
import { rankOf as rankBand } from '../meta/rating.js';

const NC_TIER = 4; // the open divisions the federation counts (4.5 and up)
export const CAREER_VERSION = 1;

export const CAREER = {
  START_MONEY: 1500,        // savings at the start of a career (a staged career: family savings by age, student.js)
  STAGED_AGES: [16, 30],    // Career start ages (owner, 2026-12-12)
  START_LEVEL: 2.5,         // provisional Career Level at the start
  NAME_MAX: 16,             // longest athlete name
  AGE_RANGE: [16, 45],      // ages the creator allows
  CLINIC_BASE: 100,         // pay for a coaching clinic ...
  CLINIC_PER_LEVEL: 20,     // ... plus this per Career Level
  INBOX_KEEP: 40,           // messages kept
  LEDGER_KEEP: 40,          // money lines kept
  STORY_KEEP: 60,           // story points kept for the newsletter
  RESULTS_KEEP: 60,         // the athlete's event results kept
  FORM_WIN: 0.18,           // form after a win (form runs -1..1)
  FORM_LOSS: 0.14,          // and after a defeat
  SHOW_COURT_DRAW: 60,      // draw from which the athlete is put on the show court
  MEDIA_DRAW: 50,           // the media follow injuries of athletes with this draw ...
  MEDIA_CHANCE: 0.35,       // ... and report a time-loss injury this often each week
  NPC_MATCH_FATIGUE: 0.06,  // fatigue a computer player carries out of a real match ...
  NPC_FATIGUE_MINUTES: 1200, // ... plus a full point per this many minutes
  TRIAL_FORMAT: { target: 11, bestOf: 1, winBy: 2 }, // a trial is one practice game
  NPC_ANALYST_QUALITY: 0.7, // skill of a computer player's personal analyst
  SECS_BETWEEN: 20,         // seconds between points, for match minutes from a record
  CLOSE_POINTS: 4,          // a match within this many points is close
  DEFAULT_PLAN: { day: ['rest', 'recovery'], evening: 'early-sleep', food: [] }, // the week when nothing is chosen
  START_EVENINGS: ['early-sleep', 'quiet-night', 'video-games'], // evenings open from the start
  NIGHTLIFE: ['drinks-friends', 'drinks-team', 'party', 'date'],  // revealed with nightlife
};

const fail = (reason, message) => ({ ok: false, reason, message });
const seasonNow = (career) => weekInfo(career.week).season;
const CLINIC = { id: 'clinic', name: 'Paid clinic', blurb: 'Coach a group of club players for a fee.', group: 'work', available: true, reason: null, advice: null, tags: ['work'] };

// ---------------------------------------------------------------- money, messages, offers
function ledger(career, amount, label) {
  career.ledger.push({ week: career.week, amount, label });
  if (career.ledger.length > CAREER.LEDGER_KEEP) career.ledger.splice(0, career.ledger.length - CAREER.LEDGER_KEEP);
}
function earn(career, amount, label) {
  const a = Math.max(0, Math.round(amount || 0));
  if (a) { career.money += a; ledger(career, a, label); }
  return a;
}
// Pays in full or not at all: money never goes below zero.
function spend(career, amount, label) {
  const a = Math.max(0, Math.round(amount || 0));
  if (a > career.money) return fail('money', `That costs ${a}; you have ${career.money}.`);
  if (a) { career.money -= a; ledger(career, -a, label); }
  return { ok: true, paid: a };
}
// Pays what it can (costs that cannot be refused, such as a commission).
function spendUpTo(career, amount, label) {
  const a = Math.min(career.money, Math.max(0, Math.round(amount || 0)));
  if (a) { career.money -= a; ledger(career, -a, label); }
  return a;
}

function message(career, { from = null, kind = 'note', title, text }) {
  const m = { id: `m${career.nextMsg++}`, week: career.week, from, kind, title, text };
  career.inbox.push(m);
  if (career.inbox.length > CAREER.INBOX_KEEP) career.inbox.splice(0, career.inbox.length - CAREER.INBOX_KEEP);
  return m;
}
function story(career, point) {
  career.story.points.push({ week: career.week, weight: 1, public: true, ...point });
  if (career.story.points.length > CAREER.STORY_KEEP) career.story.points.splice(0, career.story.points.length - CAREER.STORY_KEEP);
}
// An offer card the player answers in planWeek (decide).
function addOffer(career, card) {
  const o = {
    id: `o${career.nextMsg++}`, week: career.week, expires: career.week + (card.weeks || 2), kind: card.kind, title: card.title, text: card.text,
    data: card.data || {}, auto: card.auto || null,
    choices: card.choices || [{ id: 'accept', label: card.kind === 'trial' ? 'Take the trial' : 'Accept' }, { id: 'decline', label: 'Decline' }],
  };
  o.advice = agentAdvice(career, seasonNow(career), o);
  career.offers.push(o);
  return o;
}

// ---------------------------------------------------------------- creation
// opts: { name, gender, age, skin, face, nation, seed, hand, look }
export function newCareer(opts = {}) {
  const gender = normGender(opts.gender);
  const name = String(opts.name || 'PLAYER').trim().slice(0, CAREER.NAME_MAX) || 'PLAYER';
  const nation = NATIONS[opts.nation] ? opts.nation : 'USA';
  const ages = opts.story ? CAREER.STAGED_AGES : CAREER.AGE_RANGE;
  const age = clamp(Math.round(Number(opts.age) || (opts.story ? 19 : 21)), ages[0], ages[1]);
  const seed = Number.isFinite(opts.seed) ? opts.seed >>> 0 : hash32('career', name, nation, gender, age);
  const hand = opts.hand === 'left' ? 'left' : 'right';
  const skin = Number.isFinite(opts.skin) ? clamp(Math.round(opts.skin), 0, 5) : 2;
  const face = Number.isFinite(opts.face) ? Math.max(0, Math.round(opts.face)) : 0;
  const base = opts.look && typeof opts.look === 'object' ? { ...opts.look } : {};
  const look = {
    hair: gender === 'f' ? 'ponytail' : 'short', hairColor: '#2b1d14', top: '#e2432a', shorts: '#1c2433', shoes: '#f4f4f0', paddle: '#d9f23a',
    build: 'athletic', height: 'medium', ...base, skin, face, hand, lefty: hand === 'left',
  };
  const career = {
    v: CAREER_VERSION, seed, rng: hash32(seed, 'main'), week: 0,
    me: {
      id: 'me', name, gender, age, nation, skin, face, hand, look,
      level: CAREER.START_LEVEL, rel: 0, best: CAREER.START_LEVEL, form: 0, draw: 0, drawMood: 0, caps: 0,
      club: null, contract: null, seasonTitles: 0, lastInjuryWeek: null,
    },
    money: CAREER.START_MONEY, ledger: [], world: opts.world || generateWorld(seed), tour: freshTour(), league: null, national: null,
    refs: [], records: [], wildcards: { singles: 0, doubles: 0, mixed: 0 }, partnerHistory: {},
    agent: null, sponsorship: freshSponsorship(), unlocks: freshUnlocks(), inbox: [], offers: [], nextMsg: 1,
    wk: null, trial: null, newsletters: [], pendingStaffCauses: [], retired: null,
    stats: {
      matches: 0, wins: 0, losses: 0, walkovers: 0, opensPlayed: 0, bestStage: -1, titles: 0, finals: 0, proTitles: 0,
      proFinalsTitles: 0, cupTitles: 0, prize: 0, h2h: {}, clubs: [], leagueTitles: 0,
    },
  };
  bootstrapLastSeason(career);
  ensureSeasonEvents(career, 1);
  career.league = freshLeague(career, 1);
  career.national = freshNational(career, 1);
  Life.lifeInit(career, { age, gender, nation });
  refreshFavourites(career, rngFor(seed, 'favourites', 1));
  if (opts.story) {
    // a staged career (design 2026-12-12): you start as nobody, the coach's approach is the first moment
    career.moments = Story.freshStory();
    career.stage = 'student';
    career.stageLog = [{ stage: 'student', week: 0 }];
    career.money = St.savingsFor(age);
    St.studentInit(career);
    Story.queue(career, opts.later ? 'call-coach' : 'approach');
    if (opts.later) career.moments.flags['not-now'] = 0;
  } else {
    message(career, { kind: 'welcome', title: 'Welcome to the tour', text: `${name}, your career starts here. Plan your week, train, and enter the opens: the first one is only a few weeks away.` });
  }
  beginWeek(career);
  return career;
}

// A new player in the same world (design §9.28): the world is copied forward from the old save (its people, clubs,
// leagues and their histories); the old player becomes a computer-run retired figure (a legend), and the academy
// or club they owned keeps running without them. The calendar starts again; the old career is archived by the caller.
export function newCareerSameWorld(old, opts = {}) {
  if (!old?.world) return null;
  const world = JSON.parse(JSON.stringify(old.world));
  const r = rngFor(old.seed, 'legend', old.week);
  const legend = makePerson(world, r, { nation: old.me.nation, role: 'legend', gender: old.me.gender });
  const s = old.retired?.summary || {};
  Object.assign(legend, {
    name: old.me.name, gender: old.me.gender, look: old.me.look, legend: true, retiredWeek: old.retired?.week ?? old.week,
    titles: s.titles ?? old.stats?.titles ?? 0, bigTitles: (s.proTitles || 0) + (s.leagueTitles || 0) + (s.cupTitles || 0) + (s.tourFinalsTitles || 0),
    best: Math.round((old.me.best || 0) * 100) / 100, seasons: s.seasons || 0, caps: old.me.caps || 0,
    academy: old.academy?.founded ? old.academy.name : null, club: old.owners?.club ? old.owners.club.name : null,
  });
  // the old player is gone from every list (a squad, a ranking, a rivalry): the legend stands in where a name is kept
  const scrub = (o) => {
    if (Array.isArray(o)) { for (let i = o.length - 1; i >= 0; i--) { if (o[i] === 'me') o.splice(i, 1); else scrub(o[i]); } return; }
    if (o && typeof o === 'object') for (const k of Object.keys(o)) { if (o[k] === 'me') o[k] = legend.id; else scrub(o[k]); }
  };
  scrub(world.clubs); scrub(world.nations);
  if (old.owners?.club) { const c = world.clubs[old.owners.club.clubId]; if (c) c.owner = legend.id; }
  world.legends = [...(world.legends || []), legend.id];
  if (old.academy?.founded) world.academies = [...(world.academies || []), { name: old.academy.name, owner: legend.id, since: old.academy.week ?? 0, graduates: (old.academy.graduates || []).length }];
  const seed = Number.isFinite(opts.seed) ? opts.seed : hash32(old.seed, 'next', old.week, String(opts.name || ''));
  const career = newCareer({ ...opts, story: true, seed, world });
  career.legend = legend.id;
  career.moments.flags['second-career'] = 0;
  return career;
}

// profile.career is created only by the creator (newCareer); this returns it or null.
export function ensureCareer(profile) {
  if (profile.career && profile.career.v !== CAREER_VERSION) profile.career = null;
  return profile.career || null;
}

// ---------------------------------------------------------------- the phased reveal
function factsFor(career, extra = {}) {
  const perks = agentPerks(career, seasonNow(career));
  return {
    hurt: Life.injuriesOf(career).length > 0 || career.me.lastInjuryWeek !== null,
    agentTier: perks.tier ? tierRank(perks.tier) : -1,
    partnerMax: Math.max(0, ...Object.values(career.partnerHistory)),
    friends: Life.friendsOf(career).length,
    hasAnalyst: Life.hasStaff(career, 'analyst'),
    draw: career.me.draw || 0,
    nationalStanding: humanStanding(career),
    retired: !!career.retired,
    clubOffer: false, sponsorLead: false, finalsQualified: false, seasonEndInClub: false, transferOffer: false, auctionWeek: false,
    localFinals: career.circuit?.finals.local || 0, localTitles: career.circuit?.titles.local || 0, regionalTitles: career.circuit?.titles.regional || 0, regionalFinals: career.circuit?.finals.regional || 0, regionalRank: career.circuit ? Ci.myRank(career) : 0,
    ncBest: career.nc?.best ?? -1, ncTitles: career.nc?.titles || 0, clubWeeks: career.me.club ? career.week - (career.me.clubSince ?? career.week) : 0,
    leagueMatches: career.stats.leagueMatches || 0, leagueLosses: career.stats.leagueLosses || 0, lossRun: career.stats.lossRun || 0,
    finalsPlayed: career.stats.finals || 0, sponsorMoney: career.stats.sponsorMoney || 0,
    // a staged career's systems open through their story moment (story/*.js: 'open-<id>')
    $moment: (id) => Story.queue(career, `open-${id}`),
    ...extra,
  };
}

// Open whatever the story now calls for; each reveal is a story card that
// says what happened, never what comes next. Returns the ids opened.
function reveal(career, extra = {}) {
  const opened = checkUnlocks(career, factsFor(career, extra));
  for (const id of opened) afterReveal(career, id);
  return opened;
}
function afterReveal(career, id, viaStory = false) {
  const t = REVEAL_TEXT[id];
  const text = id === 'academy' && career.retired ? 'Your playing days are over, but your name still opens doors. You can start an academy of your own.' : t?.text;
  if (t && !staged(career)) message(career, { kind: 'reveal', title: t.title, text });
  const season = seasonNow(career);
  if (id === 'staff') Life.staffMarket(career, { week: career.week, level: career.me.level, nation: career.me.nation, force: true }, rngFor(career.seed, 'market', career.week));
  if (id === 'academy') Life.academyOpen(career);
  if (id === 'auctions') Life.auctionsOpen(career);
  if (id === 'clubs' && !staged(career) && !career.me.club && !career.offers.some((o) => o.kind === 'club' || o.kind === 'trial')) {
    const card = directOffer(career, season) || trialOffer(career);
    if (card) addOffer(career, card);
  }
  if (id === 'sponsors' && !career.offers.some((o) => o.kind === 'sponsor')) {
    const card = sponsorOffer(career, { agentTier: agentPerks(career, season).tier, lead: true, advertising: agentPerks(career, season).advertising });
    if (card) addOffer(career, card);
  }
}

// ---------------------------------------------------------------- the week
function humanEvent(career) {
  return eventsOfWeek(career, career.week).find((ev) => ev.draws.some((id) => career.tour.draws[id] && drawHasHuman(career.tour.draws[id]))) || null;
}

// A new week: open draws are made (entries closed last week), the national
// committee names squads a week ahead, trials fall due.
function beginWeek(career) {
  const info = weekInfo(career.week);
  career.wk = { week: career.week, plan: null, locked: false, drawDelta: 0, sponsorLead: false, bodyReport: null, lines: [], started: false, cursor: 0, log: [], brief: {}, care: {} };
  const extra = {};
  for (const ev of eventsOfWeek(career, career.week)) {
    const res = makeEventDraws(career, ev);
    for (const r of res.refunds) {
      earn(career, r.amount, `Refund: ${ev.name} (${r.disc})`);
      message(career, { kind: 'entry', title: `${ev.name}: entry refunded`, text: `${r.why}. Your ${r.disc} entry fee has been refunded.` });
    }
    if (ev.kind === 'finals' && humanFinalsDraws(career, ev).length) {
      extra.finalsQualified = true;
      message(career, { kind: 'finals', title: ev.name, text: 'You have qualified. The draw is made.' });
    }
  }
  const callup = CALENDAR.NATIONAL_WEEKS.indexOf(info.wk + CALENDAR.CALLUP_AHEAD);
  if (callup >= 0) {
    const sel = selectSquads(career, callup, isOpen(career, 'national') && Nat.availableForCountry(career));
    if (sel.selected) message(career, { kind: 'national', from: career.world.nations[career.me.nation].staff.chair, title: 'National squad', text: `The committee has named you in the ${nationName(career.me.nation)} squad for next week's ${career.world.cupName} tour. You may tell them you are not available.` });
  }
  if (career.trial && career.trial.week === career.week && !career.trial.opponent) career.trial.opponent = trialOpponent(career, career.trial.club);
  if (isOpen(career, 'auctions')) {
    for (const league of Owners.windowLeagues(career.week)) {
      const lots = Owners.openWindow(career, league);
      if (lots.length) message(career, { kind: 'auction', title: `${career.world.leagues[league].name}: clubs for sale`, text: `${lots.map((l) => l.name).join(' and ')} ${lots.length > 1 ? 'are' : 'is'} up for auction this week.` });
    }
  }
  if (career.circuit && !career.retired) { Ci.ensureCalendar(career); if (isOpen(career, 'nc')) Nat.ensureNC(career); Ci.coachEntries(career, storyApi(career)); }
  if (isOpen(career, 'staff') && career.week % 4 === 0) Life.staffMarket(career, { week: career.week, level: career.me.level, nation: career.me.nation }, rngFor(career.seed, 'market', career.week));
  reveal(career, extra);
  if (staged(career) && stageOf(career) === 'pro' && career.me.club && !career.retired) proWeekStart(career);
  if (staged(career)) Story.check(career, 'week', storyFacts(career));
}
// The Pro week: sponsor days booked into the week, and the club coach's plan when you have not made your own.
function proWeekStart(career) {
  Pro.ensurePro(career);
  const obs = isOpen(career, 'sponsors') ? Pro.scheduleObligations(career, matchDaysOf(career)) : [];
  if (!career.wk.plan) {
    const pick = coachPick(career);
    if (pick.ok) {
      const days = pick.days.map((d) => ({ ...d }));
      for (const o of obs) if (days[o.day]) days[o.day].day = 'sponsor-event';
      planDays(career, { days, food: [] });
    }
  } else if (career.wk.plan.days) for (const o of obs) if (career.wk.plan.days[o.day] && !matchDaysOf(career)[o.day]) career.wk.plan.days[o.day].day = 'sponsor-event';
}

// What the story moments read (never shown to the player).
function storyFacts(career, extra = {}) {
  const st = Life.bodyStatus(career);
  const ev = humanEvent(career);
  return { ...factsFor(career), tourRankSingles: isOpen(career, 'ranking') ? rankOf(career, 'me', 'singles').rank || null : null, loadRatio: st.loadRatio, fatigue: st.fatigue, moodLow: Life.morale(career) < 45, openThisWeek: !!ev && ev.kind === 'open', openAway: !!ev && ev.kind === 'open' && ev.nation !== career.me.nation, openName: ev?.name || null, ...extra };
}

function plannedOrDefault(career) {
  if (!career.wk.plan && isStudentNow(career)) { const r = planDays(career, { days: studentDefaultDays(career), food: [] }); if (r.ok) return career.wk.plan; }
  return career.wk.plan || { ...CAREER.DEFAULT_PLAN, day: CAREER.DEFAULT_PLAN.day.slice(), food: [] };
}

// A student's week before they touch it (design §11): the academy on the free weekdays, the job on its days,
// the weekend off, the match day kept for the match. The coach said "come to every session".
// a circuit round in words (a 32-player draw's second round is the last 16)
const circRound = (c) => ({ R32: 'First round', R16: c.rounds === 5 ? 'Last 16' : 'First round', QF: 'Quarter-final', SF: 'Semi-final', F: 'Final' }[c.stage] || '');
function isStudentNow(career) { return staged(career) && !!career.student && ['student', 'circuit', 'national'].includes(stageOf(career)); }
// day slots of the student week: five at the academy, six on the circuit, seven at national level (design §11)
const studentSlots = (career) => ({ student: 5, circuit: 6 }[stageOf(career)] || 7);
function studentDefaultDays(career) {
  const jd = St.jobDays(career), md = matchDaysOf(career), open = !!St.academyOf(career), slots = studentSlots(career);
  const gd = St.gearDay(career);
  return Array.from({ length: 7 }, (_, i) => ({ day: md[i] ? null : i >= slots ? null : jd.includes(i) ? 'job-shift' : i === gd ? 'shop-day' : open ? 'academy-session' : null, evening: 'early-sleep' }));
}

// A week's name in the student's world: no tour calendar until the circuit opens.
function weekName(career, week) {
  if (isStudentNow(career)) { const ce = career.circuit ? Ci.enteredIn(career, week) : null; if (ce) return ce.name; if (weekInfo(week).national !== null && career.national?.squads?.[`w${weekInfo(week).national}`]?.[career.me.nation]?.[career.me.gender]?.includes('me')) return `${career.world.cupName} tour`; const md = matchDaysOfWeek(career, week); return md ? 'Academy match' : 'Training week'; }
  return weekTitle(weekInfo(week), career.world);
}
function matchDaysOfWeek(career, week) { const T = career.student?.term; return !!T && week - T.start >= St.STUDENT.MATCH_FROM_WEEK; }

// The week starts: the plan is applied to body and people, and the week's
// league and national ties are made (management picks with the latest
// certificate). Happens once, at the first match or at the week's end.
function lock(career) {
  if (career.wk.locked) return;
  career.wk.locked = true;
  career.wk.started = true;
  const info = weekInfo(career.week);
  if (!career.retired) lockLife(career);
  if (career.circuit) Ci.startWeek(career);
  if ((info.league !== null || info.playoff) && career.league) {
    const club = humanClub(career);
    const tie = startLeagueWeek(career);
    if (tie && tie.selection) {
      const s = tie.selection;
      message(career, { kind: 'selection', from: club ? club.staff.manager : null, title: 'Team news', text: s.picked ? `You are picked for the ${CAT_NAMES[s.rubber].toLowerCase()} against ${clubOf(career, tie.home === career.me.club ? tie.away : tie.home).name}.${s.overruled === 'played-unfit' ? ' The manager has overruled the physio.' : ''}` : `You are not in the team this week.${s.overruled ? ` (${s.overruled === 'backed-physio' ? 'The manager follows the physio.' : 'The manager is resting you despite the certificate.'})` : ''}` });
    }
  }
  if (info.national !== null && career.national) startNationalWeek(career);
}

// The athlete's own week: the plan applied to body and people.
function lockLife(career) {
  const plan = plannedOrDefault(career);
  career.wk.plan = plan;
  const ev = humanEvent(career);
  const travelling = !!ev && ev.nation !== career.me.nation;
  const club = humanClub(career);
  const clinicPay = CAREER.CLINIC_BASE + Math.round(CAREER.CLINIC_PER_LEVEL * career.me.level);
  const md = Object.keys(matchDaysOf(career)).map(Number);
  const res = Life.applyWeekPlan(career, plan.days
    ? { days: plan.days, matchDays: md, quality: plan.quality || {}, slips: plan.slips || {}, food: plan.food, with: plan.with || null, together: plan.together || [] }
    : { day: plan.day, evening: plan.evening, food: plan.food, with: plan.with || null, together: plan.together || [] }, {
    week: career.week, age: career.me.age, gender: career.me.gender, travelling, country: ev ? ev.nation : career.me.nation, name: career.me.name,
    canteen: !!club && club.division === 0, worldDay: { clinic: { id: 'clinic', rpe: 3, minutes: 120, load: 360, tags: ['work'], mentalFatigue: 3, people: [] }, 'academy-coach': { id: 'academy-coach', rpe: 3, minutes: 180, load: 540, tags: ['work'], mentalFatigue: 3, people: [] }, ...(career.student ? St.studentWorldDays(career) : {}) },
  }, rngFor(career.seed, 'life', career.week));
  if (res.money < 0) spendUpTo(career, -res.money, 'Food and evenings');
  for (const id of plan.days ? plan.days.filter((d, i) => !md.includes(i)).map((d) => d.day).filter(Boolean) : plan.day) {
    if (id === 'clinic') earn(career, clinicPay, 'Coaching clinic');
    if (id === 'sponsor-event') noteAppearance(career);
  }
  for (const p of res.points) story(career, p);
  career.wk.drawDelta += res.draw || 0;
  if (res.leads.some((l) => l.kind === 'sponsor')) career.wk.sponsorLead = true;
  career.wk.bodyReport = res.report;
  if (res.report?.injuries?.length) career.me.lastInjuryWeek = career.week;
  for (const e of res.events) if (e.text) message(career, { kind: `body-${e.kind || 'event'}`, title: 'Your body', text: e.text });
}

// ---------------------------------------------------------------- the athlete's matches
const DISC_ORDER = { singles: 0, doubles: 1, mixed: 2 };

// In the Nations Cup finals window the final joins the week once both semi-finals are over.
function ensureCupFinal(career) {
  const info = weekInfo(career.week);
  const N = career.national;
  if (info.national !== 2 || !N || N.finals.final) return;
  const semis = Object.values(N.ties).filter((t) => t.stage === 'semi');
  if (semis.length < 2) return;
  const humanLeft = semis.some((t) => t.rubbers.some((r) => !r.w && (r.home?.includes('me') || r.away?.includes('me'))));
  if (humanLeft) return;
  finishNationalTies(career, { onlyRound: 0 });
  makeCupFinal(career);
}

// The athlete's next match this week: a trial, the league rubber, national
// rubbers, then the opens' draws round by round. Plays any computer matches
// needed to know the opponent.
function pendingMatch(career) {
  if (career.circuit) { const cm = Ci.humanMatch(career); if (cm) return { type: cm.ev.kind, id: `circ:${cm.match.id}`, circ: cm }; }
  if (staged(career)) { const am = St.academyMatch(career); if (am) return { type: 'academy', id: `acad:${career.week}`, academy: am }; }
  const t = career.trial;
  if (t && t.week === career.week && !t.done && t.opponent) return { type: 'trial', id: `trial:${t.club}:${career.week}`, trial: t };
  const hr = humanRubber(career);
  if (hr) return { type: 'league', id: `club:${hr.rubber.id}`, ...hr };
  ensureCupFinal(career);
  const nr = humanNationalRubber(career);
  if (nr) return { type: 'national', id: `nat:${nr.rubber.id}`, ...nr };
  const list = [];
  for (const ev of eventsOfWeek(career, career.week)) {
    for (const did of ev.draws) {
      const d = career.tour.draws[did];
      if (!d || !drawHasHuman(d)) continue;
      const m = humanMatchIn(career, d);
      if (m) list.push({ ev, ...m });
    }
  }
  list.sort((a, b) => a.round - b.round || DISC_ORDER[a.draw.disc] - DISC_ORDER[b.draw.disc]);
  const m = list[0];
  return m ? { type: m.ev.kind, id: `tour:${m.match.id}`, ...m } : null;
}

// Who is on each side: { mine: [ids], theirs: [ids] } (the athlete first).
function sidesOf(career, pend) {
  if (pend.type === 'trial') return { mine: ['me'], theirs: [pend.trial.opponent] };
  if (pend.type === 'academy') return { mine: ['me'], theirs: [pend.academy.opponent] };
  if (pend.circ) return { mine: ['me'], theirs: [pend.circ.opponent], seeds: { near: pend.circ.mySeed || null, far: pend.circ.oppSeed || null } };
  if (pend.type === 'league' || pend.type === 'national') {
    const mine = pend.rubber[pend.side];
    return { mine: ['me', ...mine.filter((id) => id !== 'me')], theirs: pend.rubber[pend.side === 'home' ? 'away' : 'home'].slice() };
  }
  const ea = pend.draw.entrants[pend.match.a], eb = pend.draw.entrants[pend.match.b];
  const mine = pend.side === 'a' ? ea : eb, theirs = pend.side === 'a' ? eb : ea;
  return { mine: ['me', ...mine.ids.filter((id) => id !== 'me')], theirs: theirs.ids.slice(), seeds: { near: mine.seed || null, far: theirs.seed || null } };
}

function publicInfo(career, id) {
  if (id === 'me') return { id, name: career.me.name, level: career.me.level, hand: career.me.hand, injuries: Life.publicInjuriesOf(career) };
  const p = personOf(career, id);
  return {
    id, name: p.name, nation: p.nation, nationName: nationName(p.nation), level: p.level, style: p.style, styleName: STYLE_NAMES[p.style],
    hand: p.hand, age: p.age, club: p.club ? clubOf(career, p.club)?.name : null, rank: rankOf(career, id, 'singles').rank,
    injuries: p.injuries.filter((i) => i.public).map((i) => ({ region: i.region, grade: i.grade, how: i.how })),
  };
}

// The athlete's analyst for this match (personal; the club's in league ties;
// the national team's in national ties), or null.
function myAnalyst(career, pend) {
  if (Life.hasStaff(career, 'analyst') && career.staff.personal.analyst) return 'personal';
  if (pend.type === 'league' && career.staff.club.analyst) return 'club';
  if (pend.type === 'national') return 'national';
  return null;
}
// The opponents' analyst's skill (0 = no analyst): the club's, the national
// team's, or a player's own.
function theirAnalyst(career, pend, theirs) {
  if (pend.type === 'trial' || pend.type === 'academy' || pend.circ) return 0;
  if (pend.type === 'league') { const q = career.world.people[clubOf(career, career.me.club === pend.tie.home ? pend.tie.away : pend.tie.home)?.staff.analyst]; return q ? q.skill : 0; }
  if (pend.type === 'national') return NATIONAL.ANALYST_QUALITY;
  return theirs.some((id) => personOf(career, id)?.analyst) ? CAREER.NPC_ANALYST_QUALITY : 0;
}

function arenaFor(career, pend) {
  if (pend.type === 'trial') return { ...clubOf(career, pend.trial.club).venue };
  if (pend.type === 'academy') return { look: 'park', light: 'day' };
  if (pend.circ && pend.type === 'nc') return { look: 'stadium', light: pend.circ.final ? 'evening' : 'day' };
  if (pend.circ) return pend.circ.final && pend.type === 'regional' ? { look: 'stadium', light: 'evening' } : { look: 'park', light: pend.type === 'regional' ? 'evening' : 'day' };
  if (pend.type === 'national') return { look: 'stadium', light: 'evening' };
  if (pend.type === 'league') return pend.tie.stage === 'final' ? { look: 'stadium', light: 'evening' } : { ...clubOf(career, pend.tie.home).venue };
  if (pend.type === 'finals') return { look: pend.ev.look, light: pend.ev.light };
  const show = stageRank(roundStage(pend.draw, pend.round)) >= stageRank(TOUR.SHOW_COURT_FROM) || (career.me.draw || 0) >= CAREER.SHOW_COURT_DRAW
    || (rankOf(career, 'me', pend.draw.disc).rank || 999) <= TOUR.SHOW_COURT_RANK;
  return show ? { look: 'stadium', light: 'evening' } : { look: pend.ev.look, light: pend.ev.light };
}

function teamColours(career, pend, side) {
  if (pend.type === 'league') { const c = clubOf(career, side === 'mine' ? career.me.club : (pend.tie.home === career.me.club ? pend.tie.away : pend.tie.home)); return { top: c.colors[0], shorts: c.colors[1] }; }
  if (pend.type === 'national') { const code = side === 'mine' ? career.me.nation : (pend.tie.home === career.me.nation ? pend.tie.away : pend.tie.home); return { top: NATIONS[code].colors[0], shorts: NATIONS[code].colors[1] }; }
  return side === 'mine' ? sponsorKit(career) : null;
}

function humanMod(career) {
  const mod = Life.matchModifiers(career);
  const g = gearModifiers(career);
  for (const k of Object.keys(g)) if (Number.isFinite(mod[k])) mod[k] = round2(mod[k] * g[k]);
  return mod;
}

const avgLevel = (career, ids) => ids.reduce((s, id) => s + (personOf(career, id)?.level || 0), 0) / Math.max(1, ids.length);
const nameFor = (career, id) => (id === 'me' ? career.me.name : personOf(career, id)?.name || nameOf(career.world, id));

function contextFor(career, pend, { mine, theirs, seeds, partner, chem, scouting, isFinal }) {
  const ctx = {
    type: pend.type, isFinal, opponents: theirs.map((id) => publicInfo(career, id)), scouting,
    partner: partner ? { ...publicInfo(career, partner), chemistry: chem.value, chemistryWords: chem.words } : null,
    seeds: seeds || { near: null, far: null }, controlsNote: pend.type === 'league' || pend.type === 'trial' || pend.type === 'academy' || pend.circ ? 'Automatic movement is allowed.' : 'Pro controls: you move yourself.',
  };
  if (isOpen(career, 'body')) ctx.certificate = Life.assess(career).certificate;
  if (pend.type === 'open' || pend.type === 'finals') {
    const d = pend.draw;
    Object.assign(ctx, {
      title: pend.ev.name, eventId: pend.ev.id, drawId: d.id, division: DIVISION_BY_ID[d.div].name, discipline: d.disc, category: CATS[d.cat].name,
      round: pend.round, roundName: roundName(d, pend.round), subtitle: `${DIVISION_BY_ID[d.div].name} ${CATS[d.cat].name}, ${roundName(d, pend.round)}`,
    });
  } else if (pend.type === 'league' || pend.type === 'national') {
    const tie = pend.tie;
    const sc = tieScore(tie);
    const mineIsHome = pend.side === 'home';
    const nm = (x) => (pend.type === 'league' ? clubOf(career, x).name : nationName(x));
    Object.assign(ctx, {
      title: pend.type === 'league' ? `${career.world.leagues[clubOf(career, career.me.club).league].name}` : career.world.cupName,
      subtitle: `${CAT_NAMES[pend.rubber.cat]}: ${nm(tie.home)} v ${nm(tie.away)}`, category: CAT_NAMES[pend.rubber.cat], stage: tie.stage,
      tie: { home: nm(tie.home), away: nm(tie.away), mine: mineIsHome ? sc.home : sc.away, theirs: mineIsHome ? sc.away : sc.home },
      roundName: tie.stage === 'final' ? 'Final' : tie.stage === 'semi' ? 'Semi-final' : null,
    });
  } else if (pend.circ) {
    const c = pend.circ, rn = circRound(c);
    Object.assign(ctx, { title: c.ev.name, eventId: c.ev.id, roundName: rn, round: c.round, subtitle: `${rn}, ${pend.type === 'local' ? 'one game to 11' : c.final ? 'best of 3, the final' : 'best of 3'}`, circuit: pend.type });
  } else if (pend.type === 'academy') {
    const a = St.academyOf(career);
    Object.assign(ctx, { title: pend.academy.visiting ? 'Academy match: visitors' : 'Academy match', subtitle: `${a?.name || 'Your academy'}, one game to 11`, academy: a?.name || null });
  } else {
    Object.assign(ctx, { title: `Trial: ${clubOf(career, pend.trial.club).name}`, subtitle: 'Practice game, one game to 11', club: clubOf(career, pend.trial.club).name });
  }
  return ctx;
}

function buildSpec(career, pend) {
  const me = career.me;
  const { mine, theirs, seeds } = sidesOf(career, pend);
  const partner = mine[1] || null;
  const casual = pend.type === 'trial' || pend.type === 'academy';
  const isFinal = casual ? false : pend.circ ? pend.circ.final : pend.type === 'league' || pend.type === 'national' ? pend.tie.stage === 'final' : isFinalRound(pend.draw, pend.round);
  const format = pend.circ ? { ...Ci.CIRCUIT[pend.type].format } : casual ? CAREER.TRIAL_FORMAT : isFinal ? TOUR.FINAL_FORMAT : TOUR.FORMAT;
  const controls = pend.type === 'league' || casual || pend.circ ? 'any' : 'pro';
  const rng = rngFor(career.seed, 'spec', pend.id);
  // the athlete's analyst reads the opponents; the opponents' analyst reads the athlete
  let scouting = null, myPlan = null;
  const analyst = myAnalyst(career, pend);
  if (analyst) {
    const fx = Life.staffEffects(career);
    const quality = analyst === 'personal' ? career.staff.personal.analyst.skill : analyst === 'club' ? career.staff.club.analyst.skill : NATIONAL.ANALYST_QUALITY;
    const reports = theirs.map((id) => Life.scout(recordsForPlayer(career, id, 4), publicInfo(career, id), rng, { quality, physio: analyst === 'personal' ? fx.physio : 0 }));
    const report = reports.slice().sort((a, b) => (b.lines?.length || 0) - (a.lines?.length || 0))[0];
    myPlan = Life.gamePlanFrom(report);
    if (isOpen(career, 'analyst')) scouting = { by: analyst, reports, plan: myPlan, notes: Life.timeoutNotes(report) };
  }
  const oppQuality = theirAnalyst(career, pend, theirs);
  const oppPlan = oppQuality ? Life.gamePlanFrom(Life.scout(career.records.slice(-4), publicInfo(career, 'me'), rng, { quality: oppQuality })) : null;
  const chem = partner ? Life.chemistryWith(career, partner) : null;
  const bot = (id, plan, extra = {}) => { const p = personOf(career, id); return { id, name: p.name, level: p.level, style: p.style, traits: traitsOf(p), gamePlan: plan, ...extra }; };
  const mrng = rngFor(career.seed, 'npc-mod', pend.id);
  const myColours = teamColours(career, pend, 'mine'), theirColours = teamColours(career, pend, 'theirs');
  const dress = (look, colours) => (colours ? { ...look, top: colours.top, shorts: colours.shorts } : { ...look });
  const lookFor = (id) => (id === 'me' ? me.look : lookOf(career.world, personOf(career, id)));
  const spec = {
    id: pend.id, kind: 'career', type: pend.type, seed: hash32(career.seed, 'real', pend.id), format, controls, doubles: mine.length > 1,
    toss: { human: 'near', callerSide: 'near', botPrefs: { far: { prefer: avgLevel(career, theirs) >= 5 ? 'receive' : 'serve' } } },
    endsChange: true,
    timeouts: { perTeamPerGame: 1, defaultAt: 6, betweenGames: true, medicalPerPlayer: 1 },
    bots: { far: theirs.map((id) => bot(id, oppPlan)) },
    career: {
      trackEffort: controls === 'pro',
      modifiers: { near: [humanMod(career), ...(partner ? [Life.npcModifiers(personOf(career, partner), mrng)] : [])], far: theirs.map((id) => Life.npcModifiers(personOf(career, id), mrng)) },
      injuryRng: hash32(career.seed, 'injury', pend.id), allowForfeit: true,
    },
    recordMeta: { mode: 'career', sides: { near: mine.map((id) => ({ id, name: nameFor(career, id) })), far: theirs.map((id) => ({ id, name: nameFor(career, id) })) } },
    arena: arenaFor(career, pend),
    names: { near: mine.map((id) => nameFor(career, id)), far: theirs.map((id) => nameFor(career, id)) },
    looks: { near: mine.map((id) => dress(lookFor(id), myColours)), far: theirs.map((id) => dress(lookFor(id), theirColours)) },
    context: contextFor(career, pend, { mine, theirs, seeds, partner, chem, scouting, isFinal }),
  };
  if (partner) spec.bots.near1 = bot(partner, myPlan, { chemistry: chem.value });
  spec.day = matchDayOfPend(pend);
  return spec;
}

// The day of the week a pending match is played on (days.js).
function matchDayOfPend(pend) {
  if (pend.type === 'trial') return Days.dayOfMatch('trial');
  if (pend.type === 'academy') return Days.dayOfMatch('academy');
  if (pend.circ) return Days.dayOfMatch(pend.type, pend.circ.round, pend.circ.rounds, pend.circ.final);
  if (pend.type === 'league') return Days.dayOfMatch('league');
  if (pend.type === 'national') return Days.dayOfMatch('national', 0, 1, pend.tie.stage === 'final');
  const rounds = Math.max(1, Math.ceil(Math.log2(Math.max(2, pend.draw.entrants.length))));
  return Days.dayOfMatch(pend.type in WeekPlan.WEEK.MATCH_DAYS ? pend.type : 'open', pend.round, rounds);
}

// The next match the athlete has to play this week, as a full match spec
// (architecture §3.3), or null when the week has no more matches.
export function nextMatch(career) {
  if (!career || career.retired) return null;
  lock(career);
  const pend = pendingMatch(career);
  if (!pend) return null;
  if (pend.type === 'league') simRubbers(career, pend.tie, pend.index);
  if (pend.type === 'national') simNationalRubbers(career, pend.tie, pend.index);
  return buildSpec(career, pend);
}

// ---------------------------------------------------------------- results
function parseResult(result) {
  if (!result || typeof result !== 'object') return null;
  const games = (Array.isArray(result.games) ? result.games : []).map((g) => [Math.max(0, Number(g?.near) || 0), Math.max(0, Number(g?.far) || 0)]);
  const forfeit = result.forfeit === 'near' || result.forfeit === 'far' ? result.forfeit : null;
  let winner = result.winner === 'near' || result.winner === 'far' ? result.winner : null;
  if (forfeit) winner = forfeit === 'near' ? 'far' : 'near';
  if (!winner) return null;
  const pf = games.reduce((s, g) => s + g[0], 0), pa = games.reduce((s, g) => s + g[1], 0);
  return { won: winner === 'near', games, forfeit, pf, pa, record: result.record && typeof result.record === 'object' ? result.record : null, walkover: false };
}
function minutesOf(rec, pf, pa) {
  if (rec?.rallies?.length) return Math.round((rec.rallies.reduce((s, r) => s + (r.secs || 0), 0) + rec.rallies.length * CAREER.SECS_BETWEEN) / 60);
  return Math.round((pf + pa) * 1.2);
}

// The competition side of a result: draws, ties, prize and pay, titles.
function settleCompetition(career, pend, out, report) {
  const other = (s) => (s === 'a' ? 'b' : s === 'b' ? 'a' : s === 'home' ? 'away' : 'home');
  const retired = out.forfeit ? (out.forfeit === 'near' ? pend.side : other(pend.side)) : null;
  if (pend.type === 'open' || pend.type === 'finals') {
    const r = applyHumanTourMatch(career, { drawId: pend.draw.id, round: pend.round, matchId: pend.match.id, side: pend.side }, { won: out.won, games: out.games, retired, walkover: out.walkover });
    if (!r.ok) return r;
    if (pend.type === 'open' && !out.walkover && career.wk.playedEvent !== pend.ev.id) { career.wk.playedEvent = pend.ev.id; career.stats.opensPlayed++; }
    Object.assign(report, { eliminated: r.eliminated, champion: r.champion, stage: r.champion ? 'W' : r.stage, roundName: roundName(pend.draw, pend.round) });
    if (r.award) {
      report.prize = earn(career, r.award.prize, `${pend.ev.name}: ${stageName(r.award.stage)}`);
      St.notePrize(career, report.prize);
      report.points = r.award.points;
      career.stats.prize += report.prize;
      const stage = r.award.stage;
      career.stats.bestStage = Math.max(career.stats.bestStage, stageRank(stage));
      // the best result in a strong open division (4.5 and up): what the federation looks at, not a beginners' bracket
      if (pend.type === 'open' && (DIVISION_BY_ID[pend.draw.div]?.tier || 0) >= NC_TIER) career.stats.bestTopStage = Math.max(career.stats.bestTopStage ?? -1, stageRank(stage));
      if (pend.type === 'open') noteResult(career, stage);
      career.tour.results.push({ event: pend.ev.id, name: pend.ev.name, week: career.week, div: pend.draw.div, disc: pend.draw.disc, stage, points: r.award.points, prize: report.prize });
      if (career.tour.results.length > CAREER.RESULTS_KEEP) career.tour.results.shift();
      if (stage === 'W' || stage === 'F') career.stats.finals++;
      if (stage === 'W') {
        career.stats.titles++;
        career.me.seasonTitles++;
        if (pend.draw.div === 'pro') { if (pend.type === 'finals') career.stats.proFinalsTitles++; else career.stats.proTitles++; }
        story(career, { kind: 'title', weight: pend.draw.div === 'pro' ? 4 : 2, text: `${career.me.name} wins the ${DIVISION_BY_ID[pend.draw.div].name} ${CATS[pend.draw.cat].name.toLowerCase()} at the ${pend.ev.name}.` });
      }
    }
    return { ok: true };
  }
  if (pend.type === 'league' || pend.type === 'national') {
    const apply = pend.type === 'league' ? applyHumanRubber : applyHumanNationalRubber;
    const r = apply(career, { tieId: pend.tie.id, rubberId: pend.rubber.id }, { won: out.won, games: out.games, retired, walkover: out.walkover });
    if (!r.ok) return r;
    if (r.pay) report.pay = earn(career, r.pay, pend.type === 'league' ? 'Club match fee' : 'National team fee');
    report.tie = r.score;
    return { ok: true };
  }
  if (pend.circ) {
    const c = pend.circ;
    const r = Ci.applyHuman(career, { evId: c.ev.id, round: c.round, matchId: c.match.id, side: c.side }, { won: out.won, games: out.games });
    if (!r.ok) return r;
    const rn = { R32: 'First round', R16: c.rounds === 5 ? 'Last 16' : 'First round', QF: 'Quarter-final', SF: 'Semi-final', F: 'Final' };
    Object.assign(report, { eliminated: r.eliminated, champion: r.champion, stage: r.champion ? 'W' : r.stage, roundName: rn[c.stage] || '', circuit: pend.type, event: c.ev.name, final: c.final });
    if (r.award) {
      if (r.award.prize) { report.prize = earn(career, r.award.prize, `${c.ev.name}: ${r.award.stage === 'W' ? 'champion' : r.award.stage === 'F' ? 'runner-up' : rn[r.award.stage] || ''}`); career.stats.prize += report.prize; career.stats.circuitPrize = (career.stats.circuitPrize || 0) + report.prize; St.notePrize(career, report.prize); }
      report.points = r.award.points;
    }
    if (career.student && !out.walkover) St.readinessFromMatch(career, { won: out.won, pf: out.pf, pa: out.pa, oppLevel: avgLevel(career, [c.opponent]) });
    if (r.champion) story(career, { kind: 'title', weight: pend.type === 'nc' ? 4 : pend.type === 'regional' ? 2 : 1, text: `${career.me.name} wins the ${c.ev.name}.` });
    return { ok: true };
  }
  if (pend.type === 'academy') {
    career.student.played = career.week;
    if (!out.walkover) report.readiness = St.readinessFromMatch(career, { won: out.won, pf: out.pf, pa: out.pa, oppLevel: avgLevel(career, sidesOf(career, pend).theirs) }) > 0;
    return { ok: true };
  }
  career.trial.done = true;
  if (!out.walkover) {
    const card = trialVerdict(career, career.trial, { won: out.won, pointsFor: out.pf }, seasonNow(career));
    if (card) { addOffer(career, card); report.offer = true; }
    report.trial = card ? 'offer' : 'no-offer';
  }
  return { ok: true };
}

// The athlete's side of a played match: Level, record, body, the opponents,
// people, mood and form.
function settlePlayed(career, pend, out, spec, report) {
  const { mine, theirs } = sidesOf(career, pend);
  const partner = mine[1] || null;
  const isFinal = !!spec?.context?.isFinal;
  if (pend.type !== 'trial') {
    report.level = rateHuman(career, {
      oppLevel: avgLevel(career, theirs), partnerLevel: partner ? personOf(career, partner).level : null, pointsFor: out.pf, pointsAgainst: out.pa,
      weight: (partner ? TOUR.DOUBLES_WEIGHT : 1) * (out.forfeit ? TOUR.FORFEIT_WEIGHT : 1) * (pend.type === 'academy' ? 0.5 : pend.type === 'local' ? 0.6 : pend.type === 'regional' ? 0.8 : 1),
    });
  }
  const rec = out.record;
  if (rec) keepRecord(career, rec, { matchId: pend.id, week: career.week, type: pend.type });
  const minutes = minutesOf(rec, out.pf, out.pa);
  const near = (rec?.injuries || []).filter((i) => i.side === 'near' && (i.player || 0) === 0).map((i) => ({ region: i.region, grade: i.grade }));
  const eff = Life.applyEffort(career, rec?.effort?.near?.[0] || null, minutes, rngFor(career.seed, 'effort', pend.id), {
    matchInjuries: near, auto: !(spec?.career?.trackEffort) || !rec?.effort, doubles: !!partner, forfeited: out.forfeit === 'near',
    medical: (rec?.timeouts || []).some((t) => t.kind === 'medical' && t.side === 'near'),
  });
  report.injuries = eff.injuries;
  report.concerns = eff.concerns;
  if (eff.injuries.length) career.me.lastInjuryWeek = career.week;
  if (out.forfeit === 'near') report.publicInjuries = Life.publicizeInjuries(career, 'forfeit');
  // the computer players in the match: fatigue, their injuries (public if they retired)
  const irng = rngFor(career.seed, 'npc-injury', pend.id);
  const tired = round2(CAREER.NPC_MATCH_FATIGUE + minutes / CAREER.NPC_FATIGUE_MINUTES);
  for (const id of [...theirs, ...(partner ? [partner] : [])]) { const p = personOf(career, id); p.fatigue = round2(clamp(p.fatigue + tired, 0, 1)); }
  for (const i of rec?.injuries || []) {
    const id = i.side === 'far' ? theirs[i.player || 0] : i.player ? partner : null;
    const p = id && personOf(career, id);
    if (!p) continue;
    addInjury(p, irng, i.region, i.grade, career.week);
    if (out.forfeit === 'far' && i.side === 'far' && i.grade !== 'niggle') { const last = p.injuries[p.injuries.length - 1]; last.public = true; last.how = 'forfeit'; }
  }
  for (const id of theirs) {
    const p = personOf(career, id);
    if (out.won) p.losses++; else p.wins++;
    const h = career.stats.h2h[id] || (career.stats.h2h[id] = [0, 0]);
    const metBefore = h[0] + h[1];
    h[out.won ? 0 : 1]++;
    // a rivalry starts from the second meeting (or a final), not every first opponent
    if (pend.type !== 'trial' && pend.type !== 'academy' && (metBefore >= 1 || isFinal)) {
      const res = Life.noteRivalMatch(career, { id, name: p.name, gender: p.gender, nation: p.nation, level: p.level, style: p.style }, { won: out.won, close: Math.abs(out.pf - out.pa) <= CAREER.CLOSE_POINTS, final: isFinal, event: spec?.context?.title }, irng);
      for (const pt of res.points) story(career, pt);
      Life.applyMind(career, res.mind);
    }
  }
  if (partner) {
    career.partnerHistory[partner] = (career.partnerHistory[partner] || 0) + 1;
    Life.noteDoublesTogether(career, partner);
  }
  Life.resultMood(career, { won: out.won, title: !!report.champion, final: isFinal, close: Math.abs(out.pf - out.pa) <= CAREER.CLOSE_POINTS });
  career.me.form = round2(clamp(career.me.form + (out.won ? CAREER.FORM_WIN : -CAREER.FORM_LOSS), -1, 1));
  career.stats.matches++;
  if (out.won) career.stats.wins++; else career.stats.losses++;
}

// A played match. result: game.result() = { winner, games, forfeit, record, summary }.
// Returns the report: score, Level change, prize, points, injuries, reveals.
export function applyMatch(career, spec, result) {
  if (!career || career.retired) return fail('retired', 'This career is over.');
  lock(career);
  const pend = pendingMatch(career);
  if (!pend || !spec || pend.id !== spec.id) return fail('stale', 'That match is not the one waiting to be played.');
  const out = parseResult(result);
  if (!out) return fail('bad-result', 'The match result has no winner.');
  const report = { ok: true, matchId: pend.id, type: pend.type, won: out.won, forfeit: out.forfeit, walkover: false, score: out.games, money: 0, injuries: [], publicInjuries: [], unlocked: [] };
  const moneyBefore = career.money;
  const c = settleCompetition(career, pend, out, report);
  if (!c.ok) return c;
  settlePlayed(career, pend, out, spec, report);
  const sides = sidesOf(career, pend);
  if (career.pro) (career.wk.played ||= []).push({ title: pend.type === 'league' ? 'League tie' : (spec?.context?.title || spec?.title || 'Match'), vs: sides.theirs.map((id) => nameFor(career, id)).join(' & '), won: out.won, score: (out.games || []).map((g) => (Array.isArray(g) ? g.join('–') : g)).join(', '), day: career.wk.cursor ?? null, week: career.week });
  career.wk.lastMatch = { id: pend.id, won: out.won, final: !!spec?.context?.isFinal, title: !!report.champion, partner: sides.mine[1] || null, opponents: sides.theirs.slice(), type: pend.type, done: [] };
  report.unlocked = reveal(career, { clubOffer: !!report.offer });
  // the counts the Pro gates read (league matches, losses, the run of defeats)
  if (pend.type === 'league') { career.stats.leagueMatches = (career.stats.leagueMatches || 0) + 1; if (!out.won) career.stats.leagueLosses = (career.stats.leagueLosses || 0) + 1; }
  career.stats.lossRun = out.won ? 0 : (career.stats.lossRun || 0) + 1;
  if (career.pro) { // what the Pro moments remember: the last rival who beat you, how long the slump ran
    if (!out.won) { career.pro.slump = Math.max(career.pro.slump || 0, career.stats.lossRun); if ((career.pro.rivals || []).includes(sides.theirs[0])) career.pro.lastRivalLoss = sides.theirs[0]; }
  }
  if (staged(career)) Story.check(career, 'match', storyFacts(career, { type: pend.type, won: out.won, opponent: sides.theirs[0], oppLevel: avgLevel(career, sides.theirs), title: !!report.champion, stage: report.stage || null, round: pend.circ ? pend.circ.round : pend.round ?? null, final: !!spec?.context?.isFinal, eliminated: !!report.eliminated, oppSeed: sides.seeds?.far || null, oppRank: pend.circ ? (Ci.ranking(career).find((x) => x.id === sides.theirs[0])?.rank || 99) : 99, div: pend.draw?.div || null, disc: pend.draw?.disc || null, partner: sides.mine[1] || null, event: spec?.context?.title || null }));
  report.money = career.money - moneyBefore;
  report.next = !!pendingMatch(career);
  return report;
}

// A match not played: a withdrawal ('withdraw', or 'injury', which makes the
// injury public and rules the athlete out of the rest of the open) or a
// walkover ('walkover'). It counts as a defeat; Career Level does not move.
export function skipMatch(career, spec, reason = 'withdraw') {
  if (!career || career.retired) return fail('retired', 'This career is over.');
  if (!['withdraw', 'injury', 'walkover'].includes(reason)) return fail('bad-reason', 'Choose withdraw, injury or walkover.');
  lock(career);
  const pend = pendingMatch(career);
  if (!pend || !spec || pend.id !== spec.id) return fail('stale', 'That match is not the one waiting to be played.');
  const report = { ok: true, matchId: pend.id, type: pend.type, won: false, walkover: true, reason, score: [], money: 0, publicInjuries: [], unlocked: [] };
  const moneyBefore = career.money;
  const out = { won: false, games: [], forfeit: null, pf: 0, pa: 0, record: null, walkover: true };
  const cert = Life.assess(career).certificate;
  let c = settleCompetition(career, pend, out, report);
  if (!c.ok) return c;
  career.stats.walkovers++;
  if (reason === 'injury') {
    report.publicInjuries = Life.publicizeInjuries(career, 'withdrawal');
    // ruled out of the rest of the open: every other draw is a walkover too
    if (pend.type === 'open' || pend.type === 'finals') {
      for (let next = pendingMatch(career); next && next.type === pend.type && next.ev.id === pend.ev.id; next = pendingMatch(career)) {
        c = settleCompetition(career, next, out, {});
        if (!c.ok) break;
      }
    }
  }
  if (pend.type === 'league' && cert !== 'unfit') Life.noteSelection(career, { you: 'picked', forfeit: true });
  report.unlocked = reveal(career);
  report.money = career.money - moneyBefore;
  report.next = !!pendingMatch(career);
  return report;
}

// ---------------------------------------------------------------- the end of the week
function finishCompetitions(career, report) {
  const info = weekInfo(career.week);
  for (const ev of eventsOfWeek(career, career.week)) {
    if (ev.status === 'done') continue;
    const res = completeEvent(career, ev);
    for (const a of res.human) { const p = earn(career, a.prize, `${ev.name}: ${stageName(a.stage)}`); career.stats.prize += p; }
    for (const l of res.lines) {
      if (l.div !== 'pro') continue;
      const who = l.champion.map((id) => nameFor(career, id)).join(' and ');
      story(career, { kind: 'tour', weight: 1, text: `${who} won the ${CATS[l.cat].name.toLowerCase()} at the ${ev.name}.` });
      report.results.push({ kind: 'champion', event: ev.name, category: CATS[l.cat].name, division: 'Pro', winners: who });
    }
  }
  if (career.league && Object.values(career.league.ties).some((t) => !t.done)) {
    const lines = finishLeagueWeek(career);
    career.wk.leagueLines = lines;
    for (const l of lines) {
      if (!l.human) continue;
      const mine = career.me.club === l.home ? 'home' : 'away';
      const won = l.winner === career.me.club;
      report.results.push({ kind: 'tie', stage: l.stage, won, score: `${l.score[mine]}-${l.score[mine === 'home' ? 'away' : 'home']}` });
    }
  }
  if (info.national !== null && career.national && Object.keys(career.national.ties).length) {
    finishNationalTies(career);
    if (info.national === 2 && makeCupFinal(career)) finishNationalTies(career);
    const champ = career.national.finals.champion;
    const played = Object.values(career.national.ties).some((t) => t.rubbers.some((r) => (r.home?.includes('me') || r.away?.includes('me')) && !r.wo));
    if (info.national === 2 && champ === career.me.nation && played) {
      career.stats.cupTitles++;
      earn(career, NATIONAL.CUP_BONUS, `${career.world.cupName} winners`);
      story(career, { kind: 'national', weight: 4, text: `${nationName(career.me.nation)} win the ${career.world.cupName}, with ${career.me.name} in the team.` });
    }
  }
}

function weeklyEconomy(career, report) {
  const season = seasonNow(career);
  const perks = agentPerks(career, season);
  let commissionable = 0;
  if (career.me.contract) commissionable += earn(career, career.me.contract.pay, 'Club salary');
  const sw = sponsorWeek(career);
  if (sw.money) { commissionable += earn(career, sw.money, 'Sponsors'); career.stats.sponsorMoney = (career.stats.sponsorMoney || 0) + sw.money; }
  career.wk.drawDelta += sw.draw;
  for (const e of sw.events) message(career, { kind: e.kind, title: 'Sponsors', text: e.text });
  if (perks.commission && commissionable) spendUpTo(career, commissionable * perks.commission, 'Agent commission');
  const st = Life.staffEndOfWeek(career, { week: career.week, money: career.money, level: career.me.level, nation: career.me.nation }, rngFor(career.seed, 'staff', career.week));
  if (st.wages) spendUpTo(career, st.wages, 'Staff wages');
  if (!st.paid) message(career, { kind: 'staff', title: 'Wages', text: 'There was not enough money to pay your staff this week.' });
  for (const e of st.events) if (e.text) message(career, { kind: `staff-${e.kind}`, title: 'Your team', text: e.text });
  const A = career.academy;
  if (A?.founded) {
    const plan = career.wk.plan || {};
    const md = matchDaysOf(career);
    const coachDays = career.retired ? (A.coachDays || 0) : (plan.days || []).filter((d, i) => d.day === 'academy-coach' && !md[i]).length;
    const ac = Life.academyWeek(career, rngFor(career.seed, 'academy', career.week), { coachDays, oneOnOne: A.oneOnOne || {}, teamLevel: academyTeamLevel(career) });
    if (ac.cost) spendUpTo(career, ac.cost, 'Academy');
    for (const e of ac.events) if (e.text) message(career, { kind: `academy-${e.kind}`, title: 'Your academy', text: e.text });
    career.academy.oneOnOne = {};
    if (career.week >= Life.Ac.nextJunior(career.academy) && career.academy.students.some((x) => x.entered)) {
      const j = Life.Ac.juniorEvent(career.academy, career.week, rngFor(career.seed, 'junior', career.week));
      career.academy = j.academy;
      if (j.lines.length) { message(career, { kind: 'academy-junior', title: 'Junior event', text: j.lines.map((l) => l.text).join(' ') }); report.junior = j.lines; for (const l of j.lines.filter((x) => x.won)) story(career, { kind: 'academy', weight: 2, text: `${l.name}, from the ${career.academy.name}, wins a junior event.` }); }
    } else if (career.week >= Life.Ac.nextJunior(career.academy)) career.academy.juniorWeek = career.week;
  }
  report.staffPaid = st.paid;
}

// Offers: expiring ones (an unanswered renewal means staying), the agent's
// leads, direct club offers to a free agent, sponsors. Returns reveal facts.
function offersWeek(career) {
  const season = seasonNow(career);
  const extra = {};
  for (const o of career.offers.filter((x) => x.expires <= career.week + 1)) {
    if (o.auto === 'accept') decideOffer(career, o, 'accept');
    career.offers = career.offers.filter((x) => x.id !== o.id);
  }
  if (!isOpen(career, 'agents') || career.retired) return extra;
  const leads = agentLeads(career, season);
  const busy = () => career.trial || career.offers.some((o) => o.kind === 'trial' || o.kind === 'club');
  const viaAuction = staged(career) && !isOpen(career, 'transfers'); // staged: leagues are joined at the auction (design §9.15)
  if (leads.trial && !busy() && !viaAuction) { const card = trialOffer(career); if (card) { addOffer(career, card); extra.clubOffer = true; } }
  if (!career.me.club && !busy() && !viaAuction) { const card = directOffer(career, season); if (card) { addOffer(career, card); extra.clubOffer = true; } }
  const lead = career.wk.sponsorLead || leads.sponsor;
  if (lead) extra.sponsorLead = true;
  if (isOpen(career, 'sponsors') && !career.offers.some((o) => o.kind === 'sponsor')) {
    const card = sponsorOffer(career, { agentTier: agentPerks(career, season).tier, lead, advertising: agentPerks(career, season).advertising });
    if (card) addOffer(career, card);
  }
  return extra;
}

const seasonEndAbs = (season) => absWeek(season, CALENDAR.SEASON_WEEKS);

function signAgentNow(career, agentId) {
  const season = seasonNow(career);
  const a = agentList(career, season).find((x) => x.id === agentId);
  if (!a) return fail('unknown', 'That agent is not on the market.');
  if (career.money < a.fee) return fail('money', `${a.name}'s fee is ${a.fee}. You do not have enough money.`);
  const r = signAgent(career, agentId, season, career.money);
  if (!r.ok) return r;
  spend(career, r.cost, `Agent: ${a.name} (season ${season})`);
  career.wildcards = { singles: agentPerks(career, season).wildcards, doubles: 0, mixed: 0 };
  return { ok: true, cost: r.cost };
}

// An answer to an offer card. Accepting a club offer means leaving the
// current club: always the player's own choice.
function decideOffer(career, o, choice) {
  if (!o.choices.some((c) => c.id === choice)) return fail('bad-choice', 'That is not one of the choices.');
  career.offers = career.offers.filter((x) => x.id !== o.id);
  if (choice !== 'accept') return { ok: true, declined: true };
  const d = o.data;
  if (o.kind === 'renewal') { career.me.contract = { ...career.me.contract, pay: d.pay, until: d.until, face: !!d.face }; return { ok: true }; }
  if (o.kind === 'club') {
    const r = joinClub(career, d.club, { pay: d.pay, until: d.until, face: d.face }, rngFor(career.seed, 'join', career.week));
    if (r.ok) { career.stats.clubs.push(d.club); message(career, { kind: 'club', title: `Welcome to ${r.club}`, text: `You have signed for ${r.club}: ${d.pay} a week until the end of season ${d.until}.` }); }
    return r;
  }
  if (o.kind === 'trial') { career.trial = { club: d.club, week: career.week + 1, opponent: null, done: false }; return { ok: true }; }
  if (o.kind === 'sponsor') return acceptSponsor(career, d, seasonEndAbs(seasonNow(career)));
  if (o.kind === 'agent-renew') return signAgentNow(career, d.agent);
  return { ok: true };
}

function newSeason(career, season) {
  const next = season + 1;
  const turn = seasonTurn(career.world, rngFor(career.seed, 'season-turn', season), season);
  for (const p of turn.retired.filter((x) => x.titles >= 3)) story(career, { kind: 'retirement', weight: 2, text: `${p.name} has retired after ${p.titles} titles.` });
  npcTransfers(career, season);
  career.me.age++;
  Life.bodyAge(career, career.me.age);
  if (career.me.contract && career.me.contract.until < next) {
    const name = humanClub(career)?.name;
    career.me.lastClub = career.me.club; leaveClub(career, rngFor(career.seed, 'leave', career.week));
    message(career, { kind: 'club', title: 'Contract over', text: `Your contract with ${name} has ended. You are a free agent.` });
  }
  ensureSeasonEvents(career, next);
  career.league = freshLeague(career, next);
  career.national = freshNational(career, next);
  refreshFavourites(career, rngFor(career.seed, 'favourites', next));
  career.me.seasonTitles = 0;
  career.me.seasonStartLevel = career.me.level;
  career.wildcards = { singles: 0, doubles: 0, mixed: 0 };
  pruneOldPoints(career);
  if (career.agent && career.agent.season === season) {
    const name = nameOf(career.world, career.agent.id);
    addOffer(career, { kind: 'agent-renew', title: `Renew with ${name}?`, text: `Your season with ${name} is over. Renew the subscription for season ${next}?`, data: { agent: career.agent.id }, weeks: 6 });
  }
}

function seasonal(career, report, extra) {
  const info = weekInfo(career.week);
  if (info.seasonEnd) {
    const s = seasonEndLeagues(career);
    const os = Owners.ownerSeasonEnd(career, s);
    if (os) { report.owner = { ...(report.owner || {}), season: os }; message(career, { kind: 'owner', title: 'The board: season review', text: os.text }); }
    report.seasonEnd = seasonEndStory(career, s, info.season);
    if (s.human.position) {
      if (s.human.bonus) earn(career, s.human.bonus, s.human.title ? 'League title bonus' : 'Play-off bonus');
      if (s.human.title) { career.stats.leagueTitles++; story(career, { kind: 'club', weight: 3, text: `${humanClub(career).name} are champions, with ${career.me.name} in the squad.` }); }
      report.season = { position: s.human.position, title: s.human.title, relegated: s.human.relegated, promoted: s.human.promoted };
    }
    if (career.me.club) extra.seasonEndInClub = true;
    if (isOpen(career, 'clubs') || career.me.club) {
      const rel = career.me.club ? Life.relationValue(career, humanClub(career).staff.manager) : 0;
      for (const card of (staged(career) && !isOpen(career, 'transfers') ? [] : seasonEndOffers(career, info.season, rel))) {
        if (card.kind === 'released') { message(career, { kind: 'club', title: 'Your contract', text: `${card.club} will not offer you a new contract. You leave at the end of the season.` }); report.seasonEnd.released = card.club; continue; }
        addOffer(career, card); if (card.kind === 'club') extra.transferOffer = true;
      }
    }
    report.seasonEnd.offers = career.offers.filter((o) => o.week === career.week && (o.kind === 'club' || o.kind === 'renewal')).map((o) => ({ id: o.id, kind: o.kind, title: o.title, text: o.text }));
  }
  if (info.auction) {
    extra.auctionWeek = true;
  }
  if (info.lastWeek) newSeason(career, info.season);
}

function humanMedia(career) {
  const famous = (career.me.draw || 0) >= CAREER.MEDIA_DRAW || (rankOf(career, 'me', 'singles').rank || 9999) <= TOUR.MEDIA_TOP_RANK;
  if (!famous || !Life.injuriesOf(career).some((i) => !i.public && i.grade !== 'niggle')) return;
  if (rngFor(career.seed, 'media-me', career.week)() >= CAREER.MEDIA_CHANCE) return;
  const made = Life.publicizeInjuries(career, 'media');
  for (const i of made) story(career, { kind: 'media', weight: 2, text: `${career.me.name} is carrying a ${i.grade} ${i.region} injury, the media report.` });
}

// The week ends: the world plays on, money moves, the body and the people
// have their week, offers and reveals arrive, and the next week begins.
function proWeek(career) {
  const wk = career.wk, plan = wk.plan?.days || [], md = matchDaysOf(career) || {};
  const acts = Object.fromEntries(Life.dayOptions(career, lifeCtx(career)).map((a) => [a.id, a.name]));
  const played = (wk.played || []).filter((x) => x.week === career.week);
  // the matches in the order played, one round to each match day (any extra on the last one)
  const mdays = Object.keys(md).map(Number).sort((x, y) => x - y), byDay = {};
  played.forEach((m, k) => { const d = mdays[Math.min(k, mdays.length - 1)]; if (d != null) (byDay[d] ||= []).push(m); });
  const frames = WeekPlan.WEEK.DAY_NAMES.map((n, i) => {
    const logged = wk.log.find((l) => l.i === i);
    const ob = (career.pro.obligations || []).find((o) => o.week === career.week && o.day === i);
    if (md[i]) { const ms = byDay[i] || []; return { day: n, kind: 'match', title: md[i], text: ms.length ? ms.map((m) => `${m.won ? 'Won' : 'Lost'} ${m.score || ''} v ${m.vs}`.trim()).join(' · ') : 'Out of the event by then', won: ms.length ? ms[ms.length - 1].won : null }; }
    if (ob) return { day: n, kind: 'sponsor', title: ob.status === 'missed' ? 'Missed: sponsor day' : 'Sponsor day', text: ob.brand };
    const id = logged?.day || plan[i]?.day;
    return id ? { day: n, kind: 'train', title: logged?.dayName || acts[id] || String(id).replace(/-/g, ' '), text: logged?.eveningName || (acts[plan[i]?.evening] || '') } : { day: n, kind: 'rest', title: 'Rest', text: '' };
  });
  const h = Pro.lastHeadline(career);
  const club = clubView(career);
  return { frames, headline: h && h.week >= career.week - 1 ? h.text : null, club: club ? { name: club.name, position: club.position, of: club.table?.length || 0 } : null, spotlight: Pro.spotlightWords(career.me.draw || 0), focus: (career.pro.focus || []).map((f) => Pro.FOCUS[f]?.label || f) };
}

export function advanceWeek(career) {
  if (!career) return fail('no-career', 'There is no career.');
  lock(career);
  if (!career.retired && pendingMatch(career)) return fail('match-pending', 'You still have a match to play this week. Play it, or withdraw.');
  const before = career.unlocks.order.length;
  const report = { ok: true, week: career.week, date: dateLabel(career.week), title: weekName(career, career.week), results: [], body: career.wk.bodyReport, money: null, messages: [], unlocked: [], newsletter: null, retired: null };
  const startMoney = career.money;
  // the Pro week told as a montage (a frame a day) and the paper (design §6.6): captured before the week is cleared
  if (staged(career) && career.pro && career.me.club && !career.retired) report.pro = proWeek(career);
  finishCompetitions(career, report);
  if (report.pro && !report.pro.headline) { // a title this week leads the paper
    const won = career.ledger.filter((l) => l.week === career.week && /: champion$/i.test(l.label || '')).map((l) => l.label.replace(/: champion$/i, ''));
    if (won.length) report.pro.headline = `${career.me.name.split(' ').slice(-1)[0]} wins the ${won[0]}`;
  }
  if (staged(career) && !career.retired) {
    const lg = PAuc.weekOfAuction(career);
    if (lg) {
      const mineNow = PAuc.myAuctionNow(career) === lg;
      if (mineNow) { const r = AgentStory.settleMine(career, lg, storyApi(career)); for (const n of r.next || []) Story.queue(career, n); }
      else PAuc.runAuction(career, lg);
    }
  }
  if (career.circuit) { const cw = Ci.finishWeek(career); report.circuit = cw.lines.map((l) => ({ ...l, champion: nameFor(career, l.champion), mine: l.champion === 'me' })); }
  weeklyEconomy(career, report);
  if (Nat.weeklyPay(career)) earn(career, Nat.weeklyPay(career), 'National contract');
  const natRv = Nat.review(career);
  if (natRv) career.natReview = { ...natRv, week: career.week + 1 };
  if (staged(career) && career.pro && career.me.club && !career.retired) {
    const days = career.wk.plan?.days || [];
    const trained = days.filter((d) => d?.day && !['sponsor-event', 'job-shift', 'clinic', 'recovery', 'yoga', 'rest'].includes(d.day)).length;
    const moved = Pro.focusWeek(career, trained);
    if (moved.length) report.lines = [...(report.lines || []), `Work on ${moved.map((m) => Pro.FOCUS[m.id].short).join(' and ')}: ${trained} training days this week.`];
    for (const o of Pro.settleObligations(career, days)) Story.queue(career, 'missed-obligation', { brand: o.brand, kind: o.kind, deal: o.deal });
  }
  if (staged(career) && career.student && !career.retired) {
    St.readinessFromWeek(career, career.wk.plan);
    report.lines = [...(report.lines || []), ...St.studentWeekMoney(career, career.wk.plan, storyApi(career))];
  }
  npcWeek(career.world, rngFor(career.seed, 'npc-week', career.week), career.week);
  for (const s of mediaWeek(career, rngFor(career.seed, 'media', career.week))) story(career, { kind: 'media', weight: 1, text: `${s.name} is nursing a ${s.grade} ${s.region} injury.` });
  humanMedia(career);
  if (career.owners?.club) { const ow = Owners.ownerWeek(career, career.wk.leagueLines || []); if (ow) report.owner = { ...(report.owner || {}), week: ow, board: !!career.owners.club.board.agenda }; }
  if (career.auctions) for (const e of Owners.closeWeekLots(career)) { message(career, { kind: 'auction', title: 'Club auctions', text: e.text }); (report.auctions = report.auctions || []).push(e); }
  const extra = offersWeek(career);
  seasonal(career, report, extra);
  updateDraw(career, career.wk.drawDelta);
  pruneOldPoints(career);
  for (const disc of DISCS) { const r = rankOf(career, 'me', disc).rank; if (r) career.me.bestRank = { ...career.me.bestRank, [disc]: Math.min(r, career.me.bestRank?.[disc] || r) }; }
  reveal(career, extra);
  if (isOpen(career, 'relationships')) {
    const n = Life.newsletter(career, career.story.points.filter((p) => p.week === career.week), career.week);
    if (n) { career.newsletters.push(n); if (career.newsletters.length > 4) career.newsletters.shift(); report.newsletter = n; }
  }
  if (!career.retired && Life.careerOver(career)) report.retired = retire(career, 'injury').summary;
  else if (career.retired && career.after) report.after = afterWeek(career);
  report.money = { start: startMoney, end: career.money, lines: career.ledger.filter((l) => l.week === career.week) };
  report.messages = career.inbox.filter((m) => m.week === career.week);
  career.week++;
  beginWeek(career);
  report.unlocked = career.unlocks.order.slice(before);
  report.next = { week: career.week, date: dateLabel(career.week), title: weekName(career, career.week) };
  return report;
}

// The athlete retires (by choice, or when the body cannot go on).
export function retire(career, reason = 'choice') {
  if (!career) return fail('no-career', 'There is no career.');
  if (career.retired) return { ok: true, summary: career.retired.summary, already: true };
  const s = career.stats;
  const summary = {
    name: career.me.name, nation: nationName(career.me.nation), seasons: weekInfo(career.week).season, age: career.me.age, reason,
    matches: s.matches, wins: s.wins, losses: s.losses, walkovers: s.walkovers, titles: s.titles, finals: s.finals, proTitles: s.proTitles,
    tourFinalsTitles: s.proFinalsTitles, cupTitles: s.cupTitles, leagueTitles: s.leagueTitles, prizeMoney: s.prize, caps: career.me.caps,
    bestLevel: career.me.best, bestRank: { ...(career.me.bestRank || {}) }, clubs: s.clubs.map((id) => clubOf(career, id)?.name).filter(Boolean),
  };
  if (career.me.club) leaveClub(career, rngFor(career.seed, 'retire', career.week));
  career.retired = { week: career.week, reason, summary };
  career.offers = [];
  for (const ev of Object.values(career.tour.events)) for (const disc of DISCS) if (ev.status === 'upcoming' && career.tour.entries[ev.id]?.[disc]) { const r = withdrawEntry(career, ev, disc); if (r.ok) earn(career, r.refund, `Refund: ${ev.name}`); }
  retireStory(career, summary);
  if (staged(career)) {
    Story.dropPlayingMoments(career);
    setStage(career, 'retired');
    // the doctor's word first when the body ended it (design §9.24), then the press (§9.25)
    if (reason === 'injury') Story.queue(career, 'forced-retirement');
    Story.queue(career, 'retire-press');
  }
  reveal(career);
  return { ok: true, summary, news: career.after.news };
}

// The season's end, told in order: the tour's best, the leagues, your season,
// your club (the club's decision on your contract is only known now).
function seasonEndStory(career, ends, season) {
  const leaders = [];
  for (const disc of DISCS) {
    if (disc !== 'singles' && !isOpen(career, 'doubles')) continue;
    const list = rankingList(career, disc);
    for (const g of disc === 'mixed' ? ['x'] : ['f', 'm']) {
      const top = list.find((r) => g === 'x' || personOf(career, r.id)?.gender === g);
      if (top) leaders.push({ cat: disc === 'mixed' ? 'Mixed doubles' : `${g === 'f' ? "Women's" : "Men's"} ${disc}`, name: nameFor(career, top.id), pts: top.pts, you: top.id === 'me' });
    }
  }
  const leagues = Object.values(career.world.leagues).map((L) => ({ league: L.name, champion: clubOf(career, ends.champions[L.divisions[0].id])?.name || null, challenger: clubOf(career, ends.champions[L.divisions[1].id])?.name || null }));
  const moves = ends.moves.map((m) => ({ league: career.world.leagues[m.league].name, up: clubOf(career, m.up)?.name, down: clubOf(career, m.down)?.name }));
  const res = career.tour.results.filter((r) => weekInfo(r.week).season === season);
  const club = humanClub(career);
  return {
    season, leaders, leagues, moves,
    you: { titles: career.me.seasonTitles || 0, events: res.length, best: res.length ? stageName(res.slice().sort((a, b) => stageRank(b.stage) - stageRank(a.stage))[0].stage) : null,
      levelFrom: round2(career.me.seasonStartLevel ?? CAREER.START_LEVEL), levelTo: round2(career.me.level), rank: isOpen(career, 'ranking') ? rankOf(career, 'me', 'singles').rank : null },
    club: club ? { name: club.name, position: ends.human.position, title: ends.human.title, promoted: ends.human.promoted, relegated: ends.human.relegated, until: career.me.contract?.until ?? null } : null,
    released: null, offers: [],
  };
}

// ---------------------------------------------------------------- after the playing career
// The athlete retires (by choice, or when the body cannot go on). The press
// writes about it; staff contracts and sponsor deals end; a rest begins.
function retireStory(career, summary) {
  const rivals = career.people ? Life.peopleView(career).rivals || [] : [];
  const friends = career.people ? Life.friendsOf(career) : [];
  const coach = Life.staffMember(career, 'coach');
  const cities = NATIONS[career.me.nation]?.cities || [];
  const news = After.retirementNews(summary, {
    seed: hash32(career.seed, 'retire-news', career.week), city: cities[hash32(career.seed, 'home-city') % Math.max(1, cities.length)] || null,
    coach: coach?.name || null, rival: rivals[0]?.name || null, friend: friends[0]?.name || null, cupName: career.world.cupName,
  });
  for (const role of Object.keys(career.staff?.personal || {})) Life.releaseStaff(career, role, { week: career.week });
  for (const d of career.sponsorship?.deals || []) if (d.status === 'active') d.status = 'ended';
  career.after = After.freshAfter(career.week, news);
  // the paths after playing are open to every retired player (the academy, then the clubs)
  for (const id of ['ranking', 'academy', 'auctions']) if (!isOpen(career, id) && openNow(career, id) && id !== 'ranking') afterReveal(career, id);
  story(career, { kind: 'retirement', weight: 5, text: news[0].headline });
}
export function afterWeek(career) {
  const A = career.after;
  if (!A) return null;
  if (A.phase === 'rest') {
    const lines = After.restWeekLines(hash32(career.seed, 'rest'), career.week - A.since);
    A.log.push({ week: career.week, lines });
    if (career.week + 1 >= A.restUntil) { A.phase = 'ask'; return { phase: 'rest', lines, next: 'ask' }; }
    return { phase: 'rest', lines };
  }
  return { phase: A.phase };
}
export function afterView(career) {
  const A = career?.after;
  if (!career?.retired || !A) return null;
  const academy = !!career.academy?.founded;
  const owner = !!career.owners?.club || (career.owners?.investors || []).some((i) => i.status === 'in');
  return {
    phase: A.phase, news: A.news, restLeft: Math.max(0, A.restUntil - career.week), log: A.log.slice(-6), paths: A.paths.slice(), forever: A.forever,
    askedThisWeek: A.lastAsked === career.week, options: After.nextOptions(A, { academy, owner }), summary: career.retired.summary,
  };
}
// "What next?": academy, owner, forever, or nothing (the week passes; you are asked again).
export function afterChoose(career, id) {
  const A = career?.after;
  if (!career?.retired || !A) return fail('not-retired', 'You are still playing.');
  if (A.phase === 'rest') return fail('resting', 'You are resting. Give it a little time.');
  if (A.phase === 'forever') return fail('forever', 'You have stepped away from the game.');
  A.lastAsked = career.week;
  if (id === 'nothing') { A.asked++; return { ok: true }; }
  if (id === 'forever') { A.phase = 'forever'; A.forever = true; A.log.push({ week: career.week, lines: ['You have stepped away from pickleball.'] }); return { ok: true }; }
  if (id === 'academy') { if (!isOpen(career, 'academy')) return fail('locked', 'An academy is not open to you.'); if (!A.paths.includes('academy')) A.paths.push('academy'); return { ok: true }; }
  if (id === 'owner') { if (!A.paths.includes('owner')) A.paths.push('owner'); Owners.ensureOwners(career); return { ok: true }; }
  return fail('choice', 'That is not one of the choices.');
}
export function afterReconsider(career) {
  const A = career?.after;
  if (!A || A.phase !== 'forever') return fail('not-forever', 'There is nothing to reconsider.');
  A.phase = 'ask'; A.forever = false; A.log.push({ week: career.week, lines: ['You changed your mind. The game is not done with you yet.'] });
  return { ok: true };
}

// ---------------------------------------------------------------- moments (owner: small, real gestures)
// After a match: a fist bump with your partner, a hug for your coach after a
// final, a hug with your partner or the person you are with. In the week: gifts.
// Each is remembered by the person and can make the newsletter.
export const GIFTS = {
  flowers: { name: 'Flowers', cost: 60, cause: 'gift', text: 'You sent {name} flowers.' },
  'signed-paddle': { name: 'Your signed paddle', cost: 0, cause: 'gift', text: 'You gave {name} a paddle you played a final with, signed.' },
  pendant: { name: 'A pendant', cost: 350, cause: 'pendant', romance: true, text: 'You gave {name} a pendant. They have not taken it off since.' },
  'team-dinner': { name: 'Dinner for the team', cost: 400, cause: 'team-dinner', team: true, text: 'You paid for dinner for the whole team. Loud, long and worth it.' },
};
const GIFT_COOLDOWN = 4;
export function momentsAfterMatch(career) {
  const m = career?.wk.lastMatch;
  if (!m) return [];
  const out = [];
  const romance = career.people?.romance;
  const love = romance && romance.status !== 'single' ? romance.partnerId : null;
  const coach = Life.staffMember(career, 'coach');
  const name = (id) => nameFor(career, id) || People.nameOf?.(career.people, id) || 'them';
  if (m.partner) out.push({ id: 'fist-bump', who: m.partner, name: name(m.partner), label: `Fist bump with ${name(m.partner)}`, text: `Paddles down, fists together. ${m.won ? 'Job done.' : 'Next time.'}` });
  if (m.partner && (m.final || m.title)) out.push({ id: 'hug-partner', who: m.partner, name: name(m.partner), label: `Hug ${name(m.partner)}`, text: m.won ? 'You found each other at the net and held on.' : 'A long hug. Nothing needed saying.' });
  if (coach && (m.final || m.title)) out.push({ id: 'hug-coach', who: 'coach', name: coach.name, label: `Hug ${coach.name}, your coach`, text: m.won ? `You ran straight to ${coach.name}. All those early mornings.` : `${coach.name} was waiting at the side of the court.` });
  if (love && (m.final || m.title)) out.push({ id: 'hug-love', who: love, name: People.nameOf(career.people, love), label: `Find ${People.nameOf(career.people, love)} in the stands`, text: 'You climbed into the stands. The cameras found you.' });
  return out.map((x) => ({ ...x, done: m.done.includes(x.id) }));
}
export function moment(career, id) {
  const m = career?.wk.lastMatch;
  const x = momentsAfterMatch(career).find((o) => o.id === id);
  if (!m || !x) return fail('no-moment', 'That moment has passed.');
  if (x.done) return fail('done', 'Already done.');
  m.done.push(id);
  if (id === 'hug-coach') { Life.staffCauseLater(career, 'coach', 'hug-coach'); Life.applyMind(career, { morale: 3 }); }
  else Life.personCause(career, x.who, id === 'fist-bump' ? 'fist-bump' : 'hug');
  if (m.final || m.title) story(career, { kind: id === 'hug-love' ? 'romance' : 'friends', weight: 2, people: x.who === 'coach' ? [] : [x.who], text: id === 'hug-coach' ? `${career.me.name} ran to coach ${x.name} after the final.` : id === 'hug-love' ? `${career.me.name} went up into the stands after the final.` : `${career.me.name} and ${x.name}: a long hug after the final.` });
  return { ok: true, text: x.text };
}
export function giftOptions(career) {
  if (!career || !isOpen(career, 'relationships')) return null;
  const pv = Life.peopleView(career);
  const love = pv.romance?.status && pv.romance.status !== 'single' ? { id: career.people.romance.partnerId, name: pv.romance.with, kind: 'partner' } : null;
  const people = [...(love ? [love] : []), ...pv.friends.slice(0, 6).map((f) => ({ id: f.id, name: f.name, kind: 'friend' }))];
  const last = career.giftsGiven || {};
  return {
    people: people.map((p) => ({ ...p, wait: last[p.id] != null && career.week - last[p.id] < GIFT_COOLDOWN ? GIFT_COOLDOWN - (career.week - last[p.id]) : 0 })),
    gifts: Object.entries(GIFTS).map(([id, g]) => ({ id, name: g.name, cost: g.cost, romance: !!g.romance, team: !!g.team, available: (!g.team || !!humanClub(career)) && career.money >= g.cost })),
    team: humanClub(career) ? humanClub(career).name : null, teamWait: last.team != null && career.week - last.team < GIFT_COOLDOWN,
  };
}
export function giveGift(career, giftId, personId = null) {
  const g = GIFTS[giftId];
  if (!g) return fail('gift', 'Choose a gift.');
  if (!isOpen(career, 'relationships')) return fail('locked', 'Not yet.');
  career.giftsGiven = career.giftsGiven || {};
  const key = g.team ? 'team' : personId;
  if (career.giftsGiven[key] != null && career.week - career.giftsGiven[key] < GIFT_COOLDOWN) return fail('soon', 'You gave a gift not long ago. Give it a few weeks.');
  if (g.team) {
    const club = humanClub(career);
    if (!club) return fail('no-team', 'You are not in a club.');
    const p = spend(career, g.cost, g.name); if (!p.ok) return p;
    for (const id of club.squad.filter((x) => x !== 'me')) Life.personCause(career, id, 'team-dinner');
    career.giftsGiven.team = career.week;
    story(career, { kind: 'friends', weight: 1, text: `${career.me.name} took the ${club.name} squad out to dinner.` });
    return { ok: true, text: g.text };
  }
  const opts = giftOptions(career);
  const who = opts.people.find((p) => p.id === personId);
  if (!who) return fail('who', 'Choose someone.');
  if (g.romance && who.kind !== 'partner') return fail('romance', 'That is a gift for a partner.');
  const p = spend(career, g.cost, `${g.name} for ${who.name}`); if (!p.ok) return p;
  Life.personCause(career, who.id, g.cause);
  career.giftsGiven[who.id] = career.week;
  if (g.romance) story(career, { kind: 'romance', weight: 2, people: [who.id], text: `${career.me.name} has been seen with ${who.name}, who wears a new pendant.` });
  return { ok: true, text: g.text.replace('{name}', who.name) };
}

// ---------------------------------------------------------------- the academy, as its own story
// The Level a graduate must reach: your owned club's weakest player, else a solid club Level.
function academyTeamLevel(career) {
  const own = career.owners?.club;
  if (!own) return null;
  const c = clubOf(career, own.clubId);
  const lv = c.squad.map((id) => career.world.players[id]?.level).filter(Number.isFinite);
  return lv.length ? round2(Math.min(...lv)) : null;
}
// How well you read young talent: the Level you reached as a player.
const talentEye = (career) => clamp((career.me.best - 3) / 4, 0.15, 0.95);
// action: { found: { name } } | { trial: id } | { admit: id } | { release: id } | { upgrade: facility } | { addSlot: true }
// | { focus: id } | { advise: { id, topic } } | { enter: { id, on } } | { oneOnOne: { id, score } } | { coachDays: n }
// | { graduate: { id, to: 'place' | 'sign' } }
export function academy(career, action = {}) {
  if (!career) return fail('no-career', 'There is no career.');
  if (!isOpen(career, 'academy') || !career.academy) return fail('locked', 'An academy is not open to you yet.');
  const A = career.academy;
  if (action.found) {
    if (A.founded) return fail('founded', 'Your academy is already open.');
    const site = Life.Ac.SITES[action.found.site] || null;
    const p = spend(career, Math.round(Life.ACADEMY.FOUND_COST * (site?.cost ?? 1)), 'Academy: opening costs');
    if (!p.ok) return p;
    if (site) { A.site = action.found.site; A.reputation = (A.reputation || 0) + site.rep; }
    A.founded = true; A.name = String(action.found.name || A.name).trim().slice(0, 28) || A.name; A.week = career.week; A.juniorWeek = career.week; A.lastIntake = career.week;
    story(career, { kind: 'academy', weight: 3, text: `${career.me.name} opens the ${A.name}.` });
    return { ok: true };
  }
  if (!A.founded) return fail('not-founded', 'Open the academy first.');
  if (action.trial) return Life.academyDo(career, (a) => Life.Ac.trialRead(a, action.trial, talentEye(career), rngFor(career.seed, 'trial', action.trial)));
  if (action.advise) return Life.academyDo(career, (a) => Life.Ac.advise(a, action.advise.id, action.advise.topic, career.week));
  if (action.enter) return Life.academyDo(career, (a) => Life.Ac.enterJunior(a, action.enter.id, action.enter.on !== false));
  if (action.oneOnOne) {
    const s = A.students.find((x) => x.id === action.oneOnOne.id);
    if (!s) return fail('unknown', 'No such student.');
    const days = career.retired ? (A.coachDays || 0) : (career.wk.plan?.days || []).filter((d) => d.day === 'academy-coach').length;
    if (!days) return fail('no-days', career.retired ? 'Set at least one coaching day this week first.' : 'Plan a day coaching at your academy this week first.');
    A.oneOnOne = A.oneOnOne || {};
    if (Object.keys(A.oneOnOne).length >= days * 2 && A.oneOnOne[s.id] == null) return fail('time', 'No more time for one-on-ones this week.');
    A.oneOnOne[s.id] = clamp(Number(action.oneOnOne.score) || 0, 0, 1);
    return { ok: true };
  }
  if (action.coachDays !== undefined) {
    if (!career.retired) return fail('playing', 'Plan coaching days in your week.');
    A.coachDays = clamp(Math.round(Number(action.coachDays) || 0), 0, 5);
    return { ok: true };
  }
  if (action.graduate) {
    const g = Life.academyDo(career, (a) => Life.Ac.graduate(a, action.graduate.id, { teamLevel: academyTeamLevel(career) }));
    if (!g.ok) return g;
    const pl = g.player;
    if (action.graduate.to === 'sign' && career.owners?.club) {
      const c = clubOf(career, career.owners.club.clubId);
      const p = newYouth(career.world, rngFor(career.seed, 'grad', career.week, pl.name), pl.nation, pl.gender, null);
      Object.assign(p, { name: pl.name, age: pl.age, level: pl.level, potential: pl.potential, style: pl.style, traits: { ...pl.traits }, fromAcademy: true });
      const out = c.squad.map((id) => career.world.players[id]).filter((x) => x && x.gender === pl.gender).sort((a, b) => a.level - b.level)[0];
      if (out) { c.squad = c.squad.filter((id) => id !== out.id); out.club = null; out.contract = null; }
      c.squad.push(p.id); p.club = c.id; p.contract = { pay: weeklyPay(p.level, c.division), until: weekInfo(career.week).season + 2 };
      story(career, { kind: 'academy', weight: 3, text: `${pl.name}, from the ${A.name}, signs for ${c.name}.` });
      return { ok: true, signed: c.name, replaced: out?.name || null };
    }
    const fee = Life.Ac.placeFee(pl.level);
    earn(career, fee, `Academy: ${pl.name} placed with a club`);
    story(career, { kind: 'academy', weight: 2, text: `${pl.name}, from the ${A.name}, joins the pro ranks.` });
    return { ok: true, placed: true, fee };
  }
  const r = Life.academyAction(career, action);
  return r.ok && r.cost ? paidAction(career, r, 'Academy') : r;
}

// ---------------------------------------------------------------- Try everything (Settings, for testing)
// Opens every Career system now, with what each needs (a staff market, the
// academy, the auctions), and lets an active player use club ownership too.
export function openEverything(career) {
  if (!career) return fail('no-career', 'There is no career.');
  career.tryAll = true;
  career.tryAllWeek = career.week;
  let n = 0;
  for (let pass = 0; pass < 3; pass++) for (const s of SYSTEMS) if (!isOpen(career, s.id) && openNow(career, s.id)) {
    n++;
    if (s.id === 'staff') Life.staffMarket(career, { week: career.week, level: career.me.level, nation: career.me.nation, force: true }, rngFor(career.seed, 'market', career.week));
    if (s.id === 'academy') Life.academyOpen(career);
    if (s.id === 'auctions') Life.auctionsOpen(career);
    // no story is invented: a sponsor or a club still has to come to you (owner, 2026-12-12: "why will a sponsor
    // sponsor me when I'm just about to start a career?")
  }
  if (n) message(career, { kind: 'reveal', title: 'Everything is open', text: 'Try everything is on (Settings): every part of your career is open now, including the academy and club ownership.' });
  return { ok: true, opened: n };
}

// Career follows its own story again (owner, 2026-12-12: features unlock as the career goes). Undoes Try
// everything in a career: the parts it opened whose own trigger has not happened close again, the offers that
// came with them go, and the "Everything is open" note is taken back. Parts earned for real stay open.
export function closeEverything(career) {
  if (!career?.tryAll) return { ok: true, closed: 0 };
  const since = career.tryAllWeek ?? 0, facts = factsFor(career), U = career.unlocks;
  const closed = [];
  for (const s of [...SYSTEMS].reverse()) {
    if (s.id === 'basics' || U.got[s.id] === undefined || U.got[s.id] < since) continue;
    const needs = s.requires.every((r) => U.got[r] !== undefined);
    if (needs && s.when(career, facts)) continue;
    delete U.got[s.id]; U.order = U.order.filter((x) => x !== s.id); closed.push(s.id);
  }
  const gone = new Set(closed);
  const kindOf = { sponsor: 'sponsors', club: 'clubs', trial: 'clubs', transfer: 'transfers' };
  career.offers = (career.offers || []).filter((o) => !gone.has(kindOf[o.kind]));
  career.inbox = (career.inbox || []).filter((m) => !(m.kind === 'reveal' && m.title === 'Everything is open'));
  delete career.tryAll; delete career.tryAllWeek;
  return { ok: true, closed: closed.length, ids: closed };
}

// ---------------------------------------------------------------- club ownership (owners.js)
// action: { pitch: { id, ask } } | { acceptOffer: id } | { release: id } | { own: amount } | { join: lotId }
// | { bid: { lot, amount } } | { pass: lotId } | { drop: lotId } | { setup: { step, choice } } | { board: { item, choice } } | { sell: true }
export function owner(career, action = {}) {
  if (!career) return fail('no-career', 'There is no career.');
  if (!Owners.canBuy(career)) return fail('not-retired', 'Clubs can be bought once your playing career is over.');
  Owners.ensureOwners(career);
  if (action.pitch) return Owners.pitch(career, action.pitch.id, action.pitch.ask);
  if (action.acceptOffer) return Owners.acceptOffer(career, action.acceptOffer);
  if (action.release) return Owners.releaseInvestor(career, action.release);
  if (action.own !== undefined) return Owners.setOwn(career, action.own);
  if (action.join) return Owners.joinBidding(career, action.join);
  if (action.bid) return Owners.bidRound(career, action.bid.lot, action.bid.amount);
  if (action.pass) return Owners.bidRound(career, action.pass, null);
  if (action.drop) return Owners.dropOut(career, action.drop);
  if (action.setup) return Owners.setupStep(career, action.setup.step, action.setup.choice);
  if (action.board) return Owners.boardAnswer(career, action.board.item, action.board.choice);
  if (action.sell) return Owners.sellStake(career);
  return fail('action', 'Choose something to do.');
}
export function ownerView(career) {
  if (!career?.retired && !career?.owners && !career?.tryAll && !Owners.canBuy(career)) return null;
  if (Owners.canBuy(career)) Owners.ensureOwners(career);
  return Owners.ownerView(career);
}
export const clubDossier = (career, clubId) => Owners.dossier(career, clubId);

// ---------------------------------------------------------------- the week's choices
function allowedEvening(career, id) {
  if (CAREER.START_EVENINGS.includes(id)) return true;
  if (CAREER.NIGHTLIFE.includes(id)) return isOpen(career, 'nightlife');
  if (id === 'tactics-coach') return isOpen(career, 'staff');
  if (id === 'film-analyst') return isOpen(career, 'analyst');
  return false;
}
function lifeCtx(career) {
  const club = humanClub(career);
  const ev = humanEvent(career);
  return { club: !!club, sponsor: activeDeals(career).length > 0, travelling: !!ev && ev.nation !== career.me.nation, country: ev ? ev.nation : career.me.nation, canteen: !!club && club.division === 0 };
}
function dayChoices(career) {
  if (staged(career) && career.student && !career.me.club && !career.retired) {
    // before a club: the academy's sessions, the free activities, and what your paid classes allow (design §11)
    const base = Life.dayOptions(career, lifeCtx(career)).filter((a) => a.group !== 'staff' && St.studentAllows(career, a.id));
    const list = [...St.studentDayChoices(career), ...base];
    if (St.gearDay(career) >= 0) list.push({ id: 'shop-day', name: 'Signing at the shop', blurb: 'Your gear deal: a day at the shop that kits you out.', group: 'work', available: true, reason: null, advice: null, tags: ['work'], fixed: true, hints: [{ what: 'people', dir: 'up', big: false, text: 'The shop' }] });
    if (career.student.job) list.push({ id: 'job-shift', name: `Shift at ${St.JOBS[career.student.job.kind].place}`, blurb: 'Your part-time job.', group: 'work', available: true, reason: null, advice: null, tags: ['work'], fixed: true,
      hints: [{ what: 'money', dir: 'up', big: false, text: 'Money' }, { what: 'freshness', dir: 'down', big: false, text: 'Freshness' }] });
    return list;
  }
  const list = Life.dayOptions(career, lifeCtx(career)).filter((a) => (a.group !== 'staff' || isOpen(career, 'staff')) && (a.id !== 'sponsor-event' || isOpen(career, 'sponsors')));
  list.push({ ...CLINIC, hints: [{ what: 'money', dir: 'up', big: false, text: 'Money' }, { what: 'freshness', dir: 'down', big: false, text: 'Freshness' }] });
  if (career.academy?.founded) list.push({ id: 'academy-coach', name: 'Coach at your academy', blurb: 'A day on court with your students.', group: 'work', available: true, reason: null, advice: null, tags: ['work'], hints: [{ what: 'people', dir: 'up', big: false, text: 'Students' }, { what: 'freshness', dir: 'down', big: false, text: 'Freshness' }] });
  return list;
}
// Evenings by stage (design §11): a student (or anyone still working the job) rests; on the circuit with no job the
// evening opens: an early night, a quiet night, games, out with mates.
const fixedEvenings = (career) => staged(career) && (stageOf(career) === 'student' || (stageOf(career) === 'circuit' && !!career.student?.job));
const eveningChoices = (career) => Life.eveningOptions(career, lifeCtx(career)).filter((o) => (fixedEvenings(career) ? o.id === 'early-sleep'
  : (allowedEvening(career, o.id) || (staged(career) && stageOf(career) === 'circuit' && o.id === 'drinks-friends'))));
const foodChoices = (career) => (isOpen(career, 'body') || (staged(career) && St.extraOn(career, 'food')) ? Life.foodOptions(career, lifeCtx(career)) : []);

function fixtures(career) {
  const out = [];
  const info = weekInfo(career.week);
  const season = info.season;
  const allowed = { singles: true, doubles: isOpen(career, 'doubles'), mixed: isOpen(career, 'doubles') };
  const discount = agentPerks(career, season).paperwork;
  for (const ev of eventsOfWeek(career, career.week)) {
    for (const did of ev.draws) {
      const d = career.tour.draws[did];
      if (!d || !drawHasHuman(d)) continue;
      const e = d.entrants.find((x) => x.ids.includes('me'));
      out.push({ id: d.id, kind: ev.kind, event: ev.id, name: ev.name, division: DIVISION_BY_ID[d.div].name, category: CATS[d.cat].name, seed: e?.seed || null, status: d.done ? 'done' : 'drawn', week: career.week });
    }
  }
  for (const ev of Object.values(career.tour.events)) {
    if (ev.kind !== 'open' || ev.status !== 'upcoming' || ev.week <= career.week || ev.week - career.week > CALENDAR.ENTRY_AHEAD) continue;
    if (staged(career) && !isOpen(career, 'opens')) continue; // a student does not see the opens (design §6)
    const opts = entryOptions(career, ev, allowed);
    for (const o of opts.options) {
      o.divisions = o.divisions.filter((d) => d.id !== 'pro' || isOpen(career, 'pro')).map((d) => ({ ...d, fee: Math.round(d.fee * (1 - discount)) }));
    }
    out.push({ id: ev.id, kind: 'open', status: 'entries', name: ev.name, week: ev.week, date: dateLabel(ev.week), nation: nationName(ev.nation), city: ev.city, travel: Math.round(opts.travel * (1 - discount)), options: opts.options });
  }
  const club = humanClub(career);
  if (club && (info.league !== null || info.playoff)) {
    const tie = Object.values(career.league.ties).find((t) => t.home === club.id || t.away === club.id);
    const sched = info.league !== null ? career.league.divs[`${club.league}-${club.division}`]?.schedule[info.league]?.find((p) => p.includes(club.id)) : null;
    const pair = tie ? [tie.home, tie.away] : sched;
    if (pair) out.push({ id: tie?.id || `league:${career.week}`, kind: 'league', name: info.playoff ? (info.playoff === 'semi' ? 'League semi-final' : 'League final') : `League round ${info.league + 1}`, home: clubOf(career, pair[0]).name, away: clubOf(career, pair[1]).name, status: tie ? (tie.selection?.picked ? 'selected' : 'not selected') : 'team news when the week starts' });
  }
  if (isOpen(career, 'national')) {
    for (const ahead of [0, CALENDAR.CALLUP_AHEAD]) {
      const window = CALENDAR.NATIONAL_WEEKS.indexOf(info.wk + ahead);
      if (window < 0) continue;
      const key = `w${window}`;
      const sel = !!career.national.squads[key]?.[career.me.nation]?.[career.me.gender]?.includes('me');
      const declined = !!career.national.declined[key];
      if (sel || declined) out.push({ id: nationalId(season, window), kind: 'national', name: `${career.world.cupName}: ${nationName(career.me.nation)}`, week: career.week + ahead, selected: sel, declined, declinable: sel && !career.national.played[key] });
    }
  }
  if (career.trial && !career.trial.done && career.trial.week >= career.week) out.push({ id: `trial:${career.trial.club}`, kind: 'trial', name: `Trial: ${clubOf(career, career.trial.club).name}`, week: career.trial.week });
  return out;
}

function decisionsOf(career) {
  const offers = career.offers.map((o) => ({ id: o.id, kind: o.kind, title: o.title, text: o.text, choices: o.choices, advice: o.advice || null, expires: o.expires }));
  const cards = isOpen(career, 'relationships') ? Life.openCards(career).map((c) => ({ id: c.id, kind: 'story', title: c.title, text: c.text, causes: c.causes || [], choices: c.choices.map((x) => ({ id: x.id, label: x.text })) })) : [];
  return [...offers, ...cards];
}

// What the player can choose this week (only what their career has revealed).
// The days this week's matches take (week-plan.js WEEK.MATCH_DAYS): { dayIndex: 'what' }.
function matchDaysOf(career) {
  const info = weekInfo(career.week), out = {};
  const add = (kind, label) => { for (const d of WeekPlan.WEEK.MATCH_DAYS[kind] || []) out[d] = out[d] ? `${out[d]} · ${label}` : label; };
  const ev = humanEvent(career);
  if (ev) add(ev.kind in WeekPlan.WEEK.MATCH_DAYS ? ev.kind : 'open', ev.name);
  if (career.trial && career.trial.week === career.week && !career.trial.done) add('trial', 'Club trial');
  if (career.circuit) { const ce = Ci.enteredIn(career); if (ce) add(ce.kind, ce.name); }
  if (staged(career) && St.academyMatch(career)) add('academy', St.academyMatch(career).visiting ? 'Academy match (visitors)' : 'Academy match');
  if (humanClub(career) && (info.league !== null || info.playoff)) add('league', info.playoff ? 'League play-off' : 'League match');
  if (isOpen(career, 'national')) {
    const window = CALENDAR.NATIONAL_WEEKS.indexOf(info.wk);
    if (window >= 0 && career.national.squads[`w${window}`]?.[career.me.nation]?.[career.me.gender]?.includes('me') && !career.national.declined[`w${window}`]) add('national', career.world.cupName);
  }
  return out;
}

// The coach's whole-week plan, from the athlete's body, staff and match days.
export function coachPick(career) {
  if (!career) return fail('no-career', 'There is no career.');
  const st = Life.bodyStatus(career);
  return { ok: true, ...WeekPlan.coachPick({
    available: new Set(dayChoices(career).filter((a) => a.available !== false).map((a) => a.id)),
    evenings: new Set(eveningChoices(career).filter((o) => o.available !== false).map((o) => o.id)),
    matchDays: Object.keys(matchDaysOf(career)).map(Number), fatigue: st.fatigue, stage: st.stage, loadRatio: st.loadRatio, club: !!humanClub(career),
  }) };
}

// A training session the player chose to play (the optional mini-game). day: 0..6; score: 0..1 (how well it
// went); slip: true when a strength set was done with poor form. Changes that session's gains by up to a tenth.
export function sessionResult(career, day, { score = 0.5, slip = false } = {}) {
  if (!career) return fail('no-career', 'There is no career.');
  const plan = career.wk.plan;
  if (!plan?.days) return fail('no-plan', 'Plan your days first.');
  const i = Number(day);
  if (!(i >= 0 && i < WeekPlan.WEEK.DAYS) || !plan.days[i]?.day) return fail('no-session', 'There is no session that day.');
  if (career.wk.started && i < career.wk.cursor) return fail('past', 'That day is over.');
  if (career.wk.started && i > career.wk.cursor) return fail('future', 'That day has not come yet.');
  if (career.wk.locked && plan.quality?.[i] != null) return fail('played', 'You have already done that session.');
  const q = WeekPlan.sessionQuality(score);
  // after the week's body update (the first match locks the week), the session changes the body directly
  if (career.wk.locked) Life.sessionAdjust(career, plan.days[i].day, q - 1, !!slip); // the compiled session already carries the day's share
  plan.quality = { ...(plan.quality || {}), [i]: q };
  plan.slips = { ...(plan.slips || {}) };
  if (slip) plan.slips[i] = true; else delete plan.slips[i];
  return { ok: true, quality: plan.quality[i], slip: !!slip };
}

// ---------------------------------------------------------------- the week, day by day
const activityName = (career, id) => (id ? (dayChoices(career).find((a) => a.id === id)?.name || id) : 'Rest day');
const eveningName = (career, id) => (id ? (eveningChoices(career).find((a) => a.id === id)?.name || id) : null);
const STAFF_ROLE_OF = { 'staff-coach': 'coach', 'staff-technical': 'technical', 'staff-strength': 'strength', 'staff-analyst': 'analyst', 'staff-physio': 'physio', 'staff-massage': 'massage', 'staff-nutritionist': 'nutritionist', 'staff-psychologist': 'psychologist' };

// Start the planned week: the plan is fixed and the days are lived one by one
// (dayView, endDay). An unplanned week is a week of rest days.
export function startWeek(career) {
  if (!career) return fail('no-career', 'There is no career.');
  if (career.retired) return fail('retired', 'This playing career is over.');
  if (career.wk.started) return fail('started', 'This week has already started.');
  if (!career.wk.plan?.days && !career.wk.locked) { // (a week locked under the old one-step flow keeps its plan)
    const r = planDays(career, { days: [], food: career.wk.plan?.food || [] });
    if (!r.ok) return r;
  }
  career.wk.started = true;
  career.wk.cursor = 0;
  return { ok: true, day: dayView(career) };
}

// Today: what is planned, what it is like, who runs it, whether there is a
// session to play, whether it is a match day. Also the days already lived.
export function dayView(career) {
  if (!career) return null;
  const wk = career.wk, plan = wk.plan || {};
  const days = WeekPlan.normalizeDays(plan.days);
  const md = career.retired ? {} : matchDaysOf(career);
  const i = Math.min(wk.cursor, WeekPlan.WEEK.DAYS - 1);
  const d = days[i];
  const role = STAFF_ROLE_OF[d.day] || null;
  const member = role ? Life.staffMember(career, role) : null;
  const out = {
    started: !!wk.started, done: wk.cursor >= WeekPlan.WEEK.DAYS, index: i, name: WeekPlan.WEEK.DAY_LONG[i], short: WeekPlan.WEEK.DAY_NAMES[i],
    matchDay: md[i] || null, day: md[i] ? null : d.day, dayName: md[i] ? md[i] : activityName(career, d.day), evening: d.evening, eveningName: eveningName(career, d.evening),
    staff: member ? { role, name: member.name, roleName: member.roleName || role } : null,
    game: md[i] || !d.day ? null : Days.SESSION_GAME[d.day] || null, played: plan.quality?.[i] != null, quality: plan.quality?.[i] ?? null,
    lines: Days.dayStory({ index: i, day: md[i] ? null : d.day, evening: d.evening, matchLabel: md[i] || null, staffName: member?.name, seed: hash32(career.seed, 'day', career.week, i) }),
    log: wk.log.slice(), locked: !!wk.locked,
    report: null,
  };
  // a match day after your matches are over: you watch, or you are already out
  if (md[i] && wk.locked) {
    const pend = pendingMatch(career);
    if (!pend || matchDayOfPend(pend) > i) out.lines[0] = pend ? `No match for you today. Your next match is on ${WeekPlan.WEEK.DAY_LONG[matchDayOfPend(pend)]}.` : `Your part in ${md[i]} is over. You watched from the stands.`;
    out.matchToday = !!pend && matchDayOfPend(pend) <= i;
  } else out.matchToday = !!md[i];
  // the physio's day ends with a written report
  if (d.day === 'staff-physio' && !md[i]) out.report = { kind: 'physio', ...Life.assess(career) };
  if (d.day === 'staff-analyst' && !md[i]) out.report = { kind: 'analyst', lines: analystDayLines(career) };
  return out;
}

// What the analyst shows you about yourself on a data day (your recorded matches).
function analystDayLines(career) {
  const recs = career.records.slice(-4);
  if (!recs.length) return ['No recorded matches yet. Play some matches and there will be something to study.'];
  const rep = Life.scout(recs, publicInfo(career, 'me'), rngFor(career.seed, 'self-scout', career.week), { quality: Life.staffMember(career, 'analyst')?.skill ?? 0.5 });
  return Life.explainScouting(rep).map((l) => l.replace(/^Play to the /, 'Opponents can play to your ').replace(/^Keep the ball low/, 'Low balls cause you errors').replace(/^Hit at the body/, 'Balls at your body trouble you'));
}

// The day is done: on a match day every match of that day must be played (or
// withdrawn from) first. Returns { ok, done (the week's days are over) }.
export function endDay(career) {
  if (!career) return fail('no-career', 'There is no career.');
  const wk = career.wk;
  if (!wk.started) return fail('not-started', 'Start the week first.');
  if (wk.cursor >= WeekPlan.WEEK.DAYS) return fail('done', 'The week is over. Finish the week.');
  const i = wk.cursor;
  const md = career.retired ? {} : matchDaysOf(career);
  if (md[i]) {
    lock(career);
    const pend = pendingMatch(career);
    if (pend && matchDayOfPend(pend) <= i) return fail('match-pending', 'You still have a match to play today. Play it, or withdraw.');
  }
  const v = dayView(career);
  wk.log.push({ i, name: v.name, day: v.day, dayName: v.dayName, evening: v.evening, eveningName: v.eveningName, lines: v.lines, quality: v.quality, matchDay: v.matchDay });
  wk.cursor++;
  if (staged(career)) Story.check(career, 'day', storyFacts(career, { lastDay: v.day, lastQuality: v.quality }));
  return { ok: true, done: wk.cursor >= WeekPlan.WEEK.DAYS, cursor: wk.cursor };
}

// ---------------------------------------------------------------- match day
// Before the match: the physio's check, the coach's plan (your own coach, the
// club's manager in league ties, the national coach in national ties) and the
// analyst's report when there is one. Read from the match spec.
export function matchBrief(career, spec) {
  if (!career || !spec) return null;
  const ctx = spec.context || {};
  const opp = ctx.opponents || [];
  let coach = null;
  if (spec.type === 'league') {
    const club = humanClub(career), m = club && career.world.people[club.staff.manager];
    if (m) coach = { kind: 'manager', id: m.id, name: m.name, role: 'Manager' };
  } else if (spec.type === 'national') {
    const st = career.world.nations[career.me.nation]?.staff || {}, m = career.world.people[st.coach];
    if (m) coach = { kind: 'national', id: m.id, name: m.name, role: 'National coach' };
  }
  const pc = Life.staffMember(career, 'coach');
  if (!coach && pc) coach = { kind: 'staff', id: pc.id, name: pc.name, role: 'Head coach' };
  if (!coach && staged(career) && St.academyOf(career)) { const ac = St.coachOf(career); if (ac) coach = { kind: 'academy', id: ac.id, name: ac.name, role: 'Your coach' }; }
  const analystLines = [...new Set((ctx.scouting?.reports || []).flatMap((r) => Life.explainScouting(r)))].filter((l) => !/play your own game/i.test(l));
  const a = isOpen(career, 'body') ? Life.assess(career) : null;
  return {
    coach, lines: coach ? Days.coachLines(opp, analystLines) : [],
    analyst: ctx.scouting ? { by: ctx.scouting.by, lines: analystLines } : null,
    physio: a ? { by: a.by, certificate: a.certificate, notes: a.notes } : null,
    feel: Life.bodyView(career).freshness,
    opponents: opp.map((o) => ({ name: o.name, style: o.styleName || Days.styleName(o.style), hand: o.hand, level: rankBand(o.level).name, nation: o.nationName || null, club: o.club || null, rank: o.rank || null })),
    partner: ctx.partner ? { name: ctx.partner.name, chemistry: ctx.partner.chemistryWords || null } : null,
    answered: career.wk.brief[spec.id] ?? null,
  };
}

// Your answer to the plan: following it or not is remembered by whoever gave it.
export function briefAnswer(career, spec, follow) {
  if (!career || !spec) return fail('no-match', 'There is no match.');
  if (career.wk.brief[spec.id] != null) return fail('answered', 'You have already answered.');
  const b = matchBrief(career, spec);
  if (!b?.coach) return fail('no-coach', 'Nobody is giving you a plan.');
  career.wk.brief[spec.id] = !!follow;
  const kind = follow ? 'followed-advice' : 'ignored-advice';
  if (b.coach.kind === 'staff') Life.staffCauseLater(career, 'coach', kind);
  else Life.personCause(career, b.coach.id, kind);
  return { ok: true };
}

// After the match: what you do with your body before you leave the venue.
export function afterMatchOptions(career) {
  return Object.entries(Life.AFTER_MATCH).map(([id, c]) => ({ id, name: c.name, available: !c.role || !!Life.staffMember(career, c.role), reason: c.role && !Life.staffMember(career, c.role) ? 'Nobody on your staff does this.' : null }));
}
export function afterMatch(career, matchId, kind) {
  if (!career) return fail('no-career', 'There is no career.');
  if (career.wk.care[matchId]) return fail('done', 'You have already done that.');
  const r = Life.afterMatch(career, kind);
  if (!r.ok) return r;
  career.wk.care[matchId] = kind;
  if (kind === 'massage' || kind === 'physio') Life.staffCauseLater(career, kind, 'session');
  return { ok: true };
}

// A day-by-day plan: { days: [7 x { day, evening }], food, with, together, coach }.
function planDays(career, plan) {
  const prev = career.wk.plan || {};
  const days = WeekPlan.normalizeDays(plan.days);
  const md = matchDaysOf(career);
  const dch = dayChoices(career), eves = eveningChoices(career), foods = foodChoices(career);
  if (isStudentNow(career)) {
    // the student week (design §11): five day slots (six on the circuit), job days are the job's, the weekend rests
    // unless a match, evenings rest while there is a job
    const jd = St.jobDays(career), slots = studentSlots(career), fixed = fixedEvenings(career);
    for (let i = 0; i < days.length; i++) {
      if (jd.includes(i) && !md[i]) days[i].day = 'job-shift';
      else if (i === St.gearDay(career) && !md[i]) days[i].day = 'shop-day';
      else if (days[i].day === 'job-shift' || days[i].day === 'shop-day') days[i].day = null;
      if (i >= slots && !md[i]) days[i].day = 'rest';
      if (fixed || !days[i].evening) days[i].evening = 'early-sleep';
    }
  }
  for (let i = 0; i < days.length; i++) {
    const d = days[i];
    if (d.day === 'rest' || md[i]) d.day = null; // an empty day is a rest day; match days are kept for the match
    const name = WeekPlan.WEEK.DAY_LONG[i];
    if (d.day) { const a = dch.find((x) => x.id === d.day); if (!a || a.available === false) return fail('day', `${name}: ${a?.reason || 'That activity is not open to you.'}`); }
    if (d.evening) { const o = eves.find((x) => x.id === d.evening); if (!o || o.available === false) return fail('evening', `${name} evening: ${o?.reason || 'That evening is not open to you.'}`); }
  }
  const food = Array.isArray(plan.food) ? plan.food.slice() : (prev.food || []).slice();
  if (food.length > Life.FOOD_PICKS || food.some((id) => !foods.some((f) => f.id === id))) return fail('food', `Choose up to ${Life.FOOD_PICKS} items from the menu.`);
  const cost = food.reduce((s, id) => s + (Life.foodItem(id)?.cost || 0), 0) + days.reduce((s, d) => s + (d.evening ? Math.max(0, -(Life.eveningCost(d.evening) || 0)) : 0), 0);
  if (cost > career.money) return fail('money', `That week costs ${cost}; you have ${career.money}.`);
  // a played session keeps its result while its day keeps the same activity
  const quality = {}, slips = {};
  days.forEach((d, i) => { if (d.day && prev.days?.[i]?.day === d.day) { if (prev.quality?.[i] != null) quality[i] = prev.quality[i]; if (prev.slips?.[i]) slips[i] = true; } });
  const evenings = days.map((d) => d.evening).filter(Boolean);
  career.wk.plan = {
    days, day: days.map((d) => d.day).filter(Boolean), evening: WeekPlan.mainEvening(evenings), food,
    with: plan.with !== undefined ? plan.with || null : prev.with || null, together: Array.isArray(plan.together) ? plan.together.slice(0, 3) : prev.together || [],
    quality, slips, coach: !!plan.coach,
  };
  return { ok: true };
}

export function weekOptions(career) {
  if (!career) return fail('no-career', 'There is no career.');
  const info = weekInfo(career.week);
  const out = {
    ok: true, week: career.week, date: dateLabel(career.week), title: weekName(career, career.week), locked: !!career.wk.locked, retired: !!career.retired,
    dayMax: Life.DAY_MAX, foodPicks: Life.FOOD_PICKS, plan: career.wk.plan,
    day: dayChoices(career), evening: eveningChoices(career), food: foodChoices(career),
    fixtures: career.retired ? [] : fixtures(career), decisions: decisionsOf(career),
    staff: null, agents: null, assessment: null,
    week7: { names: WeekPlan.WEEK.DAY_NAMES, long: WeekPlan.WEEK.DAY_LONG, matchDays: career.retired ? {} : matchDaysOf(career), days: career.wk.plan?.days || (isStudentNow(career) && !career.wk.locked ? studentDefaultDays(career) : null),
      quality: career.wk.plan?.quality || {}, slips: career.wk.plan?.slips || {}, coach: !!career.wk.plan?.coach },
  };
  if (isOpen(career, 'staff')) out.staff = { team: Life.staffView(career), market: Life.marketView(career) };
  if (isOpen(career, 'agents')) out.agents = agentList(career, info.season);
  if (isOpen(career, 'body') && !Life.staffEffects(career).physio) out.assessment = { fee: Life.LIFE.CERT_FEE };
  return out;
}

// enter: 'eventId' | 'eventId:disc' | 'eventId:disc:div' | { event, disc, div, partner }
function entryOf(career, e, partners = {}) {
  const o = typeof e === 'string' ? (() => { const [event, disc = 'singles', div = null] = e.split(':'); return { event, disc, div }; })() : { ...e };
  o.disc = o.disc || 'singles';
  o.partner = o.partner || partners[`${o.event}:${o.disc}`] || null;
  o.div = o.div || divisionOfLevel(career.me.level).id;
  return o;
}
function enterOne(career, e) {
  const ev = career.tour.events[e.event];
  if (staged(career) && !isOpen(career, 'opens')) return fail('locked', 'Your coach enters you in tournaments.');
  if (e.disc !== 'singles' && !isOpen(career, 'doubles')) return fail('locked', 'You can only enter singles for now.');
  if (e.div === 'pro' && !isOpen(career, 'pro')) return fail('division', 'Your Career Level does not allow that division.');
  const r = enterEvent(career, ev, e, career.money, agentPerks(career, seasonNow(career)).paperwork);
  if (!r.ok) return r;
  spend(career, r.cost, `Entry: ${ev.name} (${e.disc}${r.travel ? ', travel' : ''})`);
  return { ok: true, cost: r.cost };
}
function withdrawOne(career, id) {
  const [eventId, disc] = String(id).split(':');
  const ev = career.tour.events[eventId];
  if (ev) {
    if (ev.status !== 'upcoming') return fail('drawn', 'The draw is made. Withdraw from a match with skipMatch.');
    const discs = disc ? [disc] : DISCS.filter((d) => career.tour.entries[ev.id]?.[d]);
    let refund = 0;
    for (const d of discs) { const r = withdrawEntry(career, ev, d); if (!r.ok) return r; refund += r.refund; }
    earn(career, refund, `Refund: ${ev.name}`);
    return { ok: true, refund };
  }
  const m = /^s(\d+)-n(\d)$/.exec(String(id));
  if (m && isOpen(career, 'national') && Number(m[1]) === seasonNow(career)) {
    const window = Number(m[2]) - 1;
    const key = `w${window}`;
    const named = career.national.squads[key]?.[career.me.nation]?.[career.me.gender]?.includes('me');
    if (!named) return fail('not-selected', 'You are not in the squad for that tour.');
    return declineTour(career, window);
  }
  return fail('unknown', 'There is nothing with that id to withdraw from.');
}
function decideOne(career, id, choice) {
  const o = career.offers.find((x) => x.id === id);
  if (o) return decideOffer(career, o, choice);
  if (isOpen(career, 'relationships') && Life.openCards(career).some((c) => c.id === id)) return Life.answerCard(career, id, choice);
  return fail('unknown', 'That decision is no longer open.');
}
function staffAction(career, kind, id, contract) {
  if (!isOpen(career, 'staff')) return fail('locked', 'You have no team to manage yet.');
  if (kind === 'hire') {
    const r = Life.hireStaff(career, id, { week: career.week, money: career.money, contract });
    if (r.ok) spend(career, r.cost, `Staff: ${r.member.name}`);
    return r.ok ? { ok: true, cost: r.cost } : r;
  }
  const cost = career.staff.personal[id] ? Math.round(career.staff.personal[id].wage * 2) : 0;
  if (cost > career.money) return fail('money', 'You cannot afford to release them now.');
  const r = Life.releaseStaff(career, id, { week: career.week });
  if (r.ok) spendUpTo(career, r.cost, 'Staff release');
  return r;
}

// A life-module action with a price (academy, auctions): the module checked
// the money; the world takes it.
function paidAction(career, res, label) {
  if (!res.ok) return res;
  if (res.cost) spend(career, res.cost, label);
  return res;
}

// The week's plan. plan: { days: [7 x { day, evening }] (day by day; empty = rest) | day: [id, id], evening: id (two picks), food: [id], with, together,
// enter: [...], partners: { 'eventId:disc': id }, withdraw: [id], decide: { id: choice } | [[id, choice]],
// hire: [candidateId], contract, release: [role], agent: agentId, assessment: true,
// academy: { upgrade | addSlot | admit | release | graduate | focus }, auction: { join | bid, amount | drop | claim } }.
export function planWeek(career, plan = {}) {
  if (!career) return fail('no-career', 'There is no career.');
  // after retiring, only the academy and the auctions are still run
  if (career.retired && Object.keys(plan).some((k) => k !== 'academy' && k !== 'auction')) return fail('retired', 'This playing career is over.');
  if (plan.days !== undefined) {
    if (career.wk.locked || career.wk.started) return fail('locked', 'This week has started; daytime and evening choices are set.');
    const r = planDays(career, plan);
    if (!r.ok) return r;
  } else if (plan.day !== undefined || plan.evening !== undefined || plan.food !== undefined) {
    if (career.wk.locked || career.wk.started) return fail('locked', 'This week has started; daytime and evening choices are set.');
    const prev = plannedOrDefault(career);
    const day = Array.isArray(plan.day) ? plan.day.slice(0, Life.DAY_MAX + 1) : prev.day;
    const evening = plan.evening !== undefined ? plan.evening : prev.evening;
    const food = Array.isArray(plan.food) ? plan.food.slice() : prev.food;
    const days = dayChoices(career), eves = eveningChoices(career), foods = foodChoices(career);
    if (day.length > Life.DAY_MAX) return fail('too-many', `Choose up to ${Life.DAY_MAX} daytime activities.`);
    for (const id of day) { const a = days.find((x) => x.id === id); if (!a || !a.available) return fail('day', a?.reason || 'That activity is not open to you.'); }
    if (evening !== null) { const o = eves.find((x) => x.id === evening); if (!o || !o.available) return fail('evening', o?.reason || 'That evening is not open to you.'); }
    if (food.length > Life.FOOD_PICKS || food.some((id) => !foods.some((f) => f.id === id))) return fail('food', `Choose up to ${Life.FOOD_PICKS} items from the menu.`);
    const cost = food.reduce((s, id) => s + (Life.foodItem(id)?.cost || 0), 0) + (evening ? Math.max(0, -(Life.eveningCost(evening) || 0)) : 0);
    if (cost > career.money) return fail('money', `That week costs ${cost}; you have ${career.money}.`);
    career.wk.plan = { day, evening, food, with: plan.with || null, together: Array.isArray(plan.together) ? plan.together.slice(0, 3) : [] };
  }
  const results = [];
  for (const e of plan.enter || []) { const x = entryOf(career, e, plan.partners || {}); results.push({ kind: 'enter', id: `${x.event}:${x.disc}`, ...enterOne(career, x) }); }
  for (const id of plan.withdraw || []) results.push({ kind: 'withdraw', id, ...withdrawOne(career, id) });
  const decide = Array.isArray(plan.decide) ? plan.decide : Object.entries(plan.decide || {});
  for (const [id, choice] of decide) results.push({ kind: 'decide', id, ...decideOne(career, id, choice) });
  for (const id of plan.hire || []) results.push({ kind: 'hire', id, ...staffAction(career, 'hire', id, plan.contract) });
  for (const role of plan.release || []) results.push({ kind: 'release', id: role, ...staffAction(career, 'release', role) });
  if (plan.agent) results.push({ kind: 'agent', id: plan.agent, ...(isOpen(career, 'agents') ? signAgentNow(career, plan.agent) : fail('locked', 'No agent is interested yet.')) });
  if (plan.assessment) {
    if (!isOpen(career, 'body') || Life.staffEffects(career).physio) results.push({ kind: 'assessment', ...fail('no-need', 'There is no assessment to book.') });
    else { const p = spend(career, Life.LIFE.CERT_FEE, 'Physio assessment'); results.push({ kind: 'assessment', ...(p.ok ? { ok: true, assessment: Life.bookAssessment(career) } : p) }); }
  }
  if (plan.academy) results.push({ kind: 'academy', ...paidAction(career, isOpen(career, 'academy') ? Life.academyAction(career, plan.academy) : fail('locked', 'You have no academy yet.'), 'Academy') });
  if (plan.auction) results.push({ kind: 'auction', ...paidAction(career, isOpen(career, 'auctions') ? Life.auctionAction(career, plan.auction) : fail('locked', 'There are no auctions for you yet.'), 'Club auction') });
  const bad = results.find((r) => !r.ok);
  if (results.length) reveal(career, { clubOffer: false });
  return { ok: !bad, reason: bad?.reason, message: bad?.message, plan: career.wk.plan, results, money: career.money };
}

// ---------------------------------------------------------------- story moments (design 2026-12-12 §8)
// The world's hands for a story moment: money, people, the body, opening a system.
// What the Pro home shows: the club card, the lineup, the staff in words, and a card per opened feature.
function proHome(career) {
  const cv = clubView(career);
  const cl = humanClub(career);
  const members = cl ? ['coach', 'analyst', 'physio', 'manager'].map((role) => { const q = career.world.people[cl.staff[role]]; return q ? { id: q.id, name: q.name, role, skill: q.skill } : null; }).filter(Boolean) : [];
  const shown = members.filter((m) => m.role === 'manager' || m.role === 'coach' || (m.role === 'physio' && isOpen(career, 'body')) || (m.role === 'analyst' && isOpen(career, 'analyst')));
  const bv = isOpen(career, 'body') ? Life.bodyView(career) : null;
  const deals = isOpen(career, 'sponsors') ? activeDeals(career).map((d) => ({ name: d.name, category: d.category, weekly: Math.round(d.weekly), apps: d.obligations.appearances, end: d.end })) : null;
  const pv = isOpen(career, 'relationships') ? Life.peopleView(career) : null;
  return {
    club: cv ? { name: cv.name, league: cv.league, division: cv.division, position: cv.position, of: cv.table.length, manager: cv.manager, table: cv.table.slice(0, 6), salary: career.me.contract?.salary || null, pay: cv.pay, until: cv.until } : null,
    lineup: Pro.lineupView(career),
    staff: Pro.staffWeekly(career, shown),
    body: bv ? { freshness: bv.freshness, fitness: bv.fitness, morale: bv.morale, injuries: (bv.injuries || []).filter((i) => i.stage < 4).map((i) => ({ region: i.region, grade: i.grade, stageName: i.stageName })) } : null,
    focus: isOpen(career, 'analyst') ? (career.pro?.focus || []).map((f) => ({ id: f, label: Pro.FOCUS[f].label, weeks: career.pro.worked[f] || 0 })) : null,
    sponsors: deals,
    obligations: isOpen(career, 'sponsors') ? Pro.obligationsThisWeek(career).map((o) => ({ day: o.day, brand: o.brand, kind: o.kind, status: o.status })) : null,
    press: isOpen(career, 'press') ? { spotlight: Pro.spotlightWords(career.me.draw || 0), headline: Pro.lastHeadline(career) } : null,
    people: pv ? { friends: pv.friends.slice(0, 4).map((f) => ({ name: f.name })), rivals: (pv.rivals || []).filter((r) => r.series).slice(0, 2).map((r) => ({ name: r.name, w: r.w, l: r.l })), romance: pv.romance?.status && pv.romance.status !== 'single' ? { with: pv.romance.with, status: pv.romance.status } : null } : null,
    mind: isOpen(career, 'mind') ? { morale: Life.morale(career) } : null,
  };
}
function storyApi(career) {
  return {
    earn: (n, label) => earn(career, n, label),
    spend: (n, label) => spend(career, n, label),
    spendUpTo: (n, label) => spendUpTo(career, n, label),
    openNow: (id) => { if (openNow(career, id)) afterReveal(career, id, true); },
    rel: (who, cause, weight = 1) => { const id = career.cast?.[who] || who; for (let i = 0; i < weight; i++) Life.personCause(career, id, cause); },
    mood: (n) => { if (Life.moodNudge) Life.moodNudge(career, n); },
    tired: (n) => { if (career.body) career.body.fatigue = round2(clamp((career.body.fatigue || 0) + n, 0, 1)); },
    rest: (n) => { if (career.body) career.body.fatigue = round2(clamp((career.body.fatigue || 0) - n, 0, 1)); },
    risk: (n) => { career.moments.risk = round2((career.moments.risk || 0) + n); },
    registerForm: (form) => registerForm(career, form),
    signAgent: (id) => signAgentNow(career, id),
    // the Pro world (Slice 5): real actions behind the scenes' choices
    hire: (candidateId, contract) => staffAction(career, 'hire', candidateId, contract),
    release: (role) => staffAction(career, 'release', role),
    sponsor: (data) => { const r = acceptSponsor(career, data, seasonEndAbs(seasonNow(career))); return r; },
    sponsorOffer: (lead = true) => sponsorOffer(career, { agentTier: agentPerks(career, seasonNow(career)).tier, lead, advertising: agentPerks(career, seasonNow(career)).advertising }),
    gift: (giftId, personId) => giveGift(career, giftId, personId),
    card: (cardId, choiceId) => Life.answerCard(career, cardId, choiceId),
    extend: (salary, seasons) => { if (!career.me.contract) return fail('no-contract', 'You have no contract.'); const season = seasonNow(career); career.me.contract = { ...career.me.contract, salary, pay: Math.round(salary / CALENDAR.SEASON_WEEKS), until: season + seasons }; message(career, { kind: 'club', title: 'New contract', text: `${humanClub(career)?.name}: $${salary.toLocaleString('en-US')} a season until the end of season ${season + seasons}.` }); return { ok: true }; },
    morale: (n) => Life.applyMind(career, { morale: n }),
    stress: (n) => Life.applyMind(career, { stress: n }),
    // the end and after (Slice 6)
    retire: (reason = 'choice') => retire(career, reason),
    afterChoose: (id) => afterChoose(career, id),
    academy: (action) => academy(career, action),
    owner: (action) => owner(career, action),
    // a club buys you at the auction (Slice 4): the contract is the salary per season, paid weekly
    joinClub: (clubId, salary, seasons) => {
      const season = seasonNow(career);
      const prev = career.me.club;
      const r = joinClub(career, clubId, { pay: Math.round(salary / CALENDAR.SEASON_WEEKS), until: season + seasons, salary }, rngFor(career.seed, 'join', career.week));
      if (r.ok) { career.stats.clubs.push(clubId); career.me.clubSince = career.week; career.me.lastClub = prev || career.me.lastClub || null; setStage(career, 'pro'); message(career, { kind: 'club', title: `Welcome to ${r.club}`, text: `You have signed for ${r.club}: $${salary.toLocaleString('en-US')} a season for ${seasons} season${seasons > 1 ? 's' : ''}.` }); }
      return r;
    },
  };
}
// The academy's registration form: your details (before week 1 only).
function registerForm(career, form = {}) {
  if (career.week > 0 || career.wk.started) return { ok: false, reason: 'late', message: 'You are already registered.' };
  const name = String(form.name ?? career.me.name).trim().slice(0, CAREER.NAME_MAX);
  if (!name) return { ok: false, reason: 'name', message: 'Write your name.' };
  const age = clamp(Math.round(Number(form.age ?? career.me.age)), CAREER.STAGED_AGES[0], CAREER.STAGED_AGES[1]);
  const nation = NATIONS[form.nation] ? form.nation : career.me.nation;
  const hand = form.hand === 'left' ? 'left' : form.hand === 'right' ? 'right' : career.me.hand;
  const gender = form.gender === 'f' || form.gender === 'm' ? form.gender : career.me.gender;
  const ageChanged = age !== career.me.age || gender !== career.me.gender;
  career.me.startAge = career.me.startAge ?? career.me.age;
  career.me.look = { ...career.me.look, hand, lefty: hand === 'left' };
  if (ageChanged) {
    // savings follow the age (family savings by age); family help already given stays
    career.money = Math.max(0, career.money - St.savingsFor(career.me.startAge ?? age) + St.savingsFor(age));
    Life.rebody(career, { age, gender });
    St.wearShoes(career);
    career.me.startAge = age;
  }
  Object.assign(career.me, { name, age, nation, hand, gender });
  return { ok: true };
}
export function storyNext(career) { return career && staged(career) ? Story.nextMoment(career) : null; }
export function storyPhone(career) { return career && staged(career) ? Story.phoneWaiting(career) : []; }
export function storyView(career, id) {
  if (!career || !staged(career)) return null;
  const v = Story.view(career, id || Story.nextMoment(career), (p) => (career.world.players[p.id] ? lookOf(career.world, p) : personLook(career, p)));
  // the academies' head coaches stand in the visit scene: their looks go with the stops
  for (const s of v?.extra?.stops || []) { const q = career.world.people[s.coachId]; if (q) s.coachLook = personLook(career, q); }
  return v;
}
export function storyPlay(career, id, choice, data = {}) {
  if (!career || !staged(career)) return fail('no-story', 'There is no story here.');
  const r = Story.play(career, id, choice, data, storyApi(career));
  if (r.ok) reveal(career);
  return r;
}
// The headless simulation answers moments with a policy (design §14.2).
export function storyAuto(career, policy = null) { return career && staged(career) ? Story.autoPlay(career, storyApi(career), policy) : []; }
// Queue a moment the player asked for (calling the coach back, the classes form, the shop).
export function storyAsk(career, id) {
  if (!career || !staged(career)) return fail('no-story', 'There is no story here.');
  const before = () => !career.student?.academy && !career.moments.q.length;
  const allowed = { 'call-coach': before, 'coach-text': before, 'friend-nudge': before, classes: () => !!career.student?.term, 'kit-shop': () => !!career.student?.academy, 'walk-away': () => isOpen(career, 'national') && !career.natWalked, 'agent-meeting': () => isOpen(career, 'agents') && !career.agent, 'retire-letter': () => !career.retired && stageAtLeast(career, 'circuit'), 'analyst-meeting': () => isOpen(career, 'analyst'), shortlist: () => isOpen(career, 'staff') };
  if (!allowed[id] || !allowed[id]()) return fail('not-now', 'Not now.');
  return Story.queue(career, id) ? { ok: true } : fail('not-now', 'Not now.');
}
// A story person's look (people are not players: a look made from their id, kept for the save).
const ROLE_TOPS = { 'academy-coach': ['#13a39a', '#1c2433'], 'job-manager': ['#20262e', '#3a3f47'], family: null, reporter: ['#3b4a6b', '#20262e'], 'shop-owner': ['#1e66f5', '#20262e'] };
function personLook(career, p) {
  if (p.look) return p.look;
  const base = lookOf(career.world, { id: p.id, gender: p.gender, age: p.age, origin: p.origin || 'anglo', hand: 'right', style: 'allround' });
  // people are not players: no cap or visor off court, and their role's clothes
  const tops = ROLE_TOPS[p.role];
  return { ...base, headwear: p.role === 'academy-coach' ? base.headwear === 'visor' ? 'visor' : 'none' : 'none', ...(tops ? { top: tops[0], shorts: tops[1] } : {}) };
}

// Enter or leave a circuit tournament (Events card). The coach enters you in local tournaments until your first title.
export function circuitEnter(career, id) {
  if (!career?.circuit) return fail('locked', 'Tournaments are not open to you yet.');
  const r = Ci.enter(career, id, storyApi(career), { regionalOpen: isOpen(career, 'regional') });
  if (r.ok && career.circuit.events[id]?.kind === 'regional' && !Story.seen(career, 'travel-cost')) Story.queue(career, 'travel-cost', { ev: id });
  return r.ok ? { ok: true } : r;
}
export function circuitWithdraw(career, id) {
  if (!career?.circuit) return fail('locked', 'Tournaments are not open to you yet.');
  return Ci.withdraw(career, id, storyApi(career));
}
export function circuitDraw(career, id) { const ev = career?.circuit?.events[id]; return ev ? Ci.drawBoard(career, ev) : null; }

// The Career home for a staged career (design §11): only what the stage and the opened features allow.
export function careerHome(career) {
  if (!career || !staged(career)) return null;
  const S = career.student, a = St.academyOf(career), coach = St.coachOf(career);
  const stage = stageOf(career);
  const home = {
    stage, stageName: STAGE_NAMES[stage], week: career.week, date: dateLabel(career.week),
    moment: Story.nextMoment(career), phone: Story.phoneWaiting(career).length,
    coach: coach ? { id: coach.id, name: coach.name, look: personLook(career, coach), next: St.nextStep(career) } : null,
    academy: a ? { name: a.name, label: a.label, fee: a.fee } : null,
    registered: !!a && !!S?.term,
    wallet: S ? { money: career.money, weekly: St.weeklyCosts(career), job: S.job ? { name: St.JOBS[S.job.kind].name, place: St.JOBS[S.job.kind].place, days: S.job.days, pay: S.job.pay } : null,
      term: S.term ? { plan: S.term.plan ? { weekly: S.term.plan.weekly, left: S.term.plan.left } : null, weeksLeft: Math.max(0, S.term.weeks - (career.week - S.term.start)) } : null,
      extras: Object.entries(S.extras).filter(([, on]) => on).map(([k]) => ({ id: k, name: St.EXTRAS[k].name, cost: St.EXTRAS[k].cost })) } : null,
    nextMatch: (() => { const ce = career.circuit && Ci.enteredIn(career); if (ce) { const cm = Ci.humanMatch(career); const wp = cm ? career.world.players[cm.opponent] : null; return { kind: ce.kind, title: ce.name, day: WeekPlan.WEEK.DAY_LONG[Days.dayOfMatch(ce.kind, cm?.round || 0, cm?.rounds || 3)], opponent: wp?.name || (ce.draw ? '' : 'The draw is made when the week starts'), look: wp ? lookOf(career.world, wp) : null, round: cm ? { R32: 'First round', R16: cm.rounds === 5 ? 'Last 16' : 'First round', QF: 'Quarter-final', SF: 'Semi-final', F: 'Final' }[cm.stage] : null, format: ce.kind === 'local' ? 'one game to 11' : 'best of 3' }; }
      const am = St.academyMatch(career); if (!am) return null; const p = personOf(career, am.opponent); const wp = career.world.players[am.opponent]; return { kind: 'academy', title: am.visiting ? 'Academy match: visitors' : 'Academy match', day: WeekPlan.WEEK.DAY_LONG[Days.dayOfMatch('academy')], opponent: p?.name || '', look: wp ? lookOf(career.world, wp) : null, visiting: am.visiting }; })(),
    planner: { slots: stage === 'student' ? 5 : stage === 'circuit' ? 6 : 7, evenings: stage !== 'student' && !S?.job, jobDays: St.jobDays(career), food: St.extraOn(career, 'food') || isOpen(career, 'body') },
    kit: S ? Object.fromEntries(Object.entries(S.kit).filter(([k]) => St.KIT[k]).map(([k, t]) => [k, St.KIT[k][t].name])) : null,
    record: S ? { matches: S.matches, wins: S.wins } : null,
    circuit: career.circuit ? Ci.view(career, { regionalOpen: isOpen(career, 'regional') }) : null,
    national: staged(career) && isOpen(career, 'nc') ? { ...Nat.view(career), team: isOpen(career, 'national') } : null,
    pro: staged(career) && stageOf(career) === 'pro' && career.me.club ? proHome(career) : null,
    staffOpen: isOpen(career, 'staff'),
    agent: staged(career) && isOpen(career, 'agents') ? { ...(career.agent ? { name: career.world.people[career.agent.id]?.name, tier: career.agent.tier, current: !!currentAgent(career, seasonNow(career)) } : { name: null }), auction: isOpen(career, 'auction') ? PAuc.view(career) : null } : null,
    canRetire: stageAtLeast(career, 'circuit'),
  };
  return home;
}

// ---------------------------------------------------------------- views
// What the athlete knows about their career right now. Hidden numbers (the
// draw, traits, the world's private state) are never in here, and systems not
// yet revealed are null.
export function careerView(career) {
  if (!career) return null;
  const me = career.me;
  const info = weekInfo(career.week);
  const band = rankBand(me.level);
  const rank = (disc) => rankOf(career, 'me', disc);
  const upcoming = [];
  for (let w = career.week; w < career.week + 6; w++) {
    const x = weekInfo(w);
    if (x.league !== null || x.playoff) { if (!me.club) continue; }
    else if (x.national !== null) { if (!isOpen(career, 'national')) continue; }
    else if (x.finals) { if (!isOpen(career, 'finals')) continue; }
    else if (x.open === null) continue;
    upcoming.push({ week: w, date: dateLabel(w), title: weekTitle(x, career.world) });
  }
  return {
    v: career.v, name: me.name, gender: me.gender, age: me.age, nation: me.nation, nationName: nationName(me.nation), look: { ...me.look },
    staged: staged(career), stage: stageOf(career),
    week: career.week, season: info.season, weekOfSeason: info.wk, date: dateLabel(career.week), title: weekTitle(info, career.world),
    level: me.level, levelText: me.level.toFixed(2), provisional: me.rel < 0.5, rank: band.name, bestLevel: me.best,
    division: { id: divisionOfLevel(me.level).id, name: divisionOfLevel(me.level).name },
    tourRank: isOpen(career, 'ranking') ? { singles: rank('singles'), ...(isOpen(career, 'doubles') ? { doubles: rank('doubles'), mixed: rank('mixed') } : {}) } : null,
    money: career.money, ledger: career.ledger.slice(-10),
    unlocked: career.unlocks.order.slice(),
    inbox: career.inbox.slice(-20).reverse(),
    decisionsWaiting: decisionsOf(career).length,
    body: isOpen(career, 'body') ? Life.bodyView(career) : { freshness: Life.bodyView(career).freshness },
    club: isOpen(career, 'clubs') ? clubView(career) : null,
    agent: isOpen(career, 'agents') ? agentView(career, info.season) : null,
    sponsors: isOpen(career, 'sponsors') ? sponsorView(career) : null,
    staff: isOpen(career, 'staff') ? Life.staffView(career) : null,
    national: isOpen(career, 'national') ? nationalView(career) : null,
    people: isOpen(career, 'relationships') ? Life.peopleView(career) : null,
    newsletter: isOpen(career, 'relationships') ? career.newsletters[career.newsletters.length - 1] || null : null,
    academy: isOpen(career, 'academy') ? Life.academyView(career, academyTeamLevel(career)) : null,
    auctions: isOpen(career, 'auctions') ? career.auctions : null,
    results: career.tour.results.slice(-10).reverse(),
    upcoming,
    stats: {
      matches: career.stats.matches, wins: career.stats.wins, losses: career.stats.losses, titles: career.stats.titles, finals: career.stats.finals,
      prize: career.stats.prize, ...(isOpen(career, 'national') ? { caps: me.caps } : {}),
    },
    retired: career.retired ? { week: career.retired.week, reason: career.retired.reason, summary: career.retired.summary } : null,
  };
}

