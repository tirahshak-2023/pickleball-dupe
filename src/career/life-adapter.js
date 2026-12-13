// Career life adapter: the one place the Career world calls the Career life
// modules (body, staff, food, training, evening, people, relationships,
// newsletter, analyst, academy, auctions; architecture §5). Every call goes
// through here so a signature difference is fixed in one file.
//
// All eleven Career life modules are imported and called with their real
// signatures (checked against each module's own documentation).
import * as Body from './body.js';
import * as Staff from './staff.js';
import * as Training from './training.js';
import * as WeekPlan from './week-plan.js';
import * as Food from './food.js';
import * as Evening from './evening.js';
import * as People from './people.js';
import * as Rel from './relationships.js';
import * as Analyst from './analyst.js';
import * as Newsletter from './newsletter.js';
import * as Academy from './academy.js';
import * as Auctions from './auctions.js';
import { summarize } from '../match-record.js';
import { clamp, round2, rngFor } from './world.js';

export const LIFE = {
  NPC_AGE: 27,              // computer players' modifiers use a peak-age body (their Level already holds ageing)
  NPC_ATTR: 50,             // and neutral attributes (their Level already holds their skill)
  NPC_MORALE: 55,           // neutral morale (no quality bonus or penalty)
  NPC_FATIGUE_BASE: 15,     // body fatigue of a fresh computer player
  NPC_FATIGUE_SPAN: 70,     // body fatigue added at full weekly fatigue
  CERT_FEE: Staff.ASSESSMENT_FEE, // a one-off physio assessment without a physio on staff
  PUBLIC_SOURCES: ['forfeit', 'withdrawal', 'media'], // the only ways an injury becomes public
};

// ---------------------------------------------------------------- creation
// The life slices of a new career: body, staff, people, story (story points
// for the newsletter), academy and auctions (made when they unlock).
export function lifeInit(career, { age, gender }) {
  career.body = Body.freshBody({ age, gender }, rngFor(career.seed, 'body'));
  career.staff = Staff.freshStaff();
  career.people = People.freshPeople();
  career.story = { v: 1, points: [] };
  career.academy = null;
  career.auctions = null;
}

// Story moments (career progression): a nudge to morale, and a new body when the registration changes the age.
export function moodNudge(career, n) {
  if (career.body?.mind) career.body.mind.morale = Math.max(0, Math.min(100, Math.round((career.body.mind.morale + n * 2) * 1000) / 1000));
}
export function rebody(career, { age, gender }) {
  career.body = Body.freshBody({ age, gender }, rngFor(career.seed, 'body'));
}
export const morale = (career) => career.body?.mind?.morale ?? 60;

// ---------------------------------------------------------------- weekly choices
// ctx: { club, sponsor, travelling, country, canteen }
export function dayOptions(career, ctx = {}) {
  const fx = Staff.staffEffects(career.staff);
  const stage = Body.returnStage(career.body);
  return Training.dayActivities({
    staffRoles: fx.roles, stage: stage?.stage || 0, stageInfo: stage, physio: fx.physio > 0, sponsor: !!ctx.sponsor, club: !!ctx.club,
  });
}
export function eveningOptions(career, ctx = {}) {
  const fx = Staff.staffEffects(career.staff);
  const romance = career.people?.romance?.status;
  return Evening.eveningOptions({
    partner: !!romance && romance !== 'single', coach: fx.roles.includes('coach'), analyst: fx.roles.includes('analyst'),
    club: !!ctx.club, travelling: !!ctx.travelling,
  });
}
export function foodOptions(career, ctx = {}) {
  return Food.foodOptions({ country: ctx.country, canteen: !!ctx.canteen, injured: Body.injuries(career.body).length > 0 });
}
export const FOOD_PICKS = Food.FOOD.PICKS;
// What the coach reads before picking a week (never shown as numbers).
export function bodyStatus(career) {
  const b = career.body || {}, st = Body.returnStage(b);
  return { fatigue: b.fatigue || 0, stage: st?.stage || 0, loadRatio: (b.load?.last || 0) / Math.max(b.load?.chronic || 0, 1) };
}
export const DAY_MAX = Training.TRAINING.MAX_PER_WEEK;
export const foodItem = (id) => Food.foodItem(id);
// What an evening costs in money (negative), for checking a plan is affordable.
export const eveningCost = (id) => Evening.eveningEffect(id, {}).money || 0;

// Apply the week's plan to people and body, once per week before the
// week's matches. plan: { day: [id], evening, food: [id], with, together, doubles }.
// ctx: { week, age, gender, travelling, country, name, canteen, worldDay: { id: effect } }.
// Returns { money, cards, points, draw, leads, mind, events, report }.
export function applyWeekPlan(career, plan, ctx, rng) {
  const out = { money: 0, cards: [], points: [], draw: 0, leads: [], mind: {}, events: [], report: null };
  const stage = Body.returnStage(career.body);
  const fx = Staff.staffEffects(career.staff);
  // a day-by-day week (plan.days, week-plan.js) is compiled into the weekly model; otherwise the two picks
  const wk = Array.isArray(plan.days) ? WeekPlan.compileWeek(plan.days, { stage: stage?.stage || 0, worldDay: ctx.worldDay, matchDays: plan.matchDays || [], quality: plan.quality || {}, slips: plan.slips || {}, travelling: ctx.travelling, partnerPlays: true }) : null;
  const day = wk ? wk.day : (plan.day || []).map((id) => ctx.worldDay?.[id] || Training.dayEffect(id, { stage: stage?.stage || 0 }));
  const evening = wk ? wk.evening : plan.evening ? Evening.eveningEffect(plan.evening, { travelling: ctx.travelling, partnerPlays: true }) : null;
  const load = day.reduce((s, e) => s + (e.load || 0), 0);
  const food = Food.foodEffect(plan.food || [], {
    load, injured: Body.injuries(career.body).length > 0, strength: day.some((e) => (e.tags || []).includes('strength')),
    travelling: ctx.travelling, canteen: ctx.canteen, nutrition: fx.nutrition, nutritionist: fx.nutritionist,
    nutritionPlan: day.some((e) => e.nutritionPlan),
  });
  out.money = (food.money || 0) + (evening?.money || 0) + day.reduce((s, e) => s + (e.money || 0), 0);
  // people first: their week gives the morale and heartache the body reads
  const pw = Rel.peopleWeek(career.people, { day: wk ? wk.dayIds : plan.day || [], evening: wk ? null : plan.evening || null, ...(wk ? { evenings: wk.eveningIds } : {}), with: plan.with || null, together: plan.together || [], doubles: plan.doubles || [] },
    { week: ctx.week, age: ctx.age, gender: ctx.gender, travelling: ctx.travelling, partnerPlays: true, country: ctx.country, name: ctx.name }, rng);
  career.people = pw.people;
  Object.assign(out, { cards: pw.cards || [], points: pw.points || [], draw: pw.draw || 0, leads: pw.leads || [], mind: pw.mind || {} });
  career.pendingStaffCauses = [...(career.pendingStaffCauses || []), ...(pw.staffCauses || [])];
  // body.js accepts the worked-out effects: bodyWeek(body, week, rng)
  const res = Body.bodyWeek(career.body, { day, evening, food, staff: fx, mind: out.mind, age: ctx.age, ...(wk ? { sessions: WeekPlan.WEEK.DAYS } : {}) }, rng);
  career.body = res.body;
  out.events = res.events || [];
  out.report = res.report || null;
  return out;
}

// Staff wages and contracts at the end of the week. Returns { wages, paid, events }.
export function staffEndOfWeek(career, { week, money, level, nation }, rng) {
  const wages = Staff.staffView(career.staff).wages;
  const paid = money >= wages;
  const res = Staff.staffWeek(career.staff, { week, paid, causes: career.pendingStaffCauses || [], level, nation }, rng);
  career.staff = res.staff;
  career.pendingStaffCauses = [];
  return { wages: paid ? res.wages : 0, paid, events: res.events || [] };
}

export const staffView = (career) => Staff.staffView(career.staff);
export function staffMarket(career, { week, level, nation, force = false }, rng) {
  career.staff = Staff.staffMarket(career.staff, { week, level, nation, force }, rng).staff;
  return marketView(career);
}
export const marketView = (career) => (career.staff.market || []).map((m) => ({
  id: m.id, name: m.name, role: m.role, roleName: Staff.ROLE_INFO[m.role].name, effect: Staff.ROLE_INFO[m.role].effect,
  tier: m.tierName, wage: m.wage, contracts: m.contracts, specialties: m.specialties,
}));
export function hireStaff(career, candidateId, { week, money, contract }) {
  const res = Staff.hire(career.staff, candidateId, { week, money, contract });
  if (!res.ok) return res;
  career.staff = res.staff;
  return { ok: true, cost: res.cost, member: res.member };
}
export function releaseStaff(career, role, { week }) {
  const res = Staff.release(career.staff, role, { week });
  if (!res.ok) return res;
  career.staff = res.staff;
  return { ok: true, cost: res.cost };
}
export const staffEffects = (career) => Staff.staffEffects(career.staff);
export const hasStaff = (career, role) => !!Staff.staffOn(career.staff, role);
export const STAFF_ROLES = Staff.STAFF_ROLES;

// ---------------------------------------------------------------- clubs and people
// The world's club people (squad players and staff) become the athlete's
// teammates, manager and club staff.
export function joinClubLife(career, club, members, rng) {
  const world = career.world;
  const squad = club.squad.filter((id) => id !== 'me').map((id) => world.players[id]).filter(Boolean).map((p) => People.makePerson(rng, {
    id: p.id, name: p.name, gender: p.gender, age: p.age, nation: p.nation, role: 'teammate', club: club.id, plays: true, level: p.level, style: p.style,
  }));
  const person = (id, role) => {
    const q = world.people[id];
    return q ? People.makePerson(rng, { id: q.id, name: q.name, gender: q.gender, age: q.age, nation: q.nation, role, club: club.id }) : null;
  };
  career.people = People.setClub(career.people, {
    clubId: club.id, squad, manager: person(club.staff.manager, 'manager'), owner: person(club.staff.owner, 'owner'),
    nation: club.nation, level: career.me.level, week: career.week,
  }, rng).people;
  career.staff = Staff.setClubStaff(career.staff, members).staff;
}
export function leaveClubLife(career, rng) {
  career.people = People.setClub(career.people, { clubId: null }, rng).people;
  career.staff = Staff.setClubStaff(career.staff, []).staff;
}

// How a person feels about the athlete, -100..100 (0 when unknown).
export const relationValue = (career, id) => Rel.relOf(career.people, id).value || 0;

// sel: { you: 'picked'|'dropped'|'bench', partnerId, replacedBy, replaced, favourite, playingTime, overruled, forfeit }
export function noteSelection(career, sel) {
  career.people = Rel.noteSelection(career.people, sel, career.week).people;
}

// A match against a tour player: rivalry, head to head, banter and the handshake.
export function noteRivalMatch(career, opp, result, rng) {
  const res = Rel.noteRivalMatch(career.people, opp, result, career.week, rng);
  career.people = res.people;
  return { cards: res.cards || [], points: res.points || [], mind: res.mind || {} };
}

export function noteDoublesTogether(career, partnerId) {
  career.people = Rel.noteTimeTogether(career.people, [partnerId], 'doubles-together', career.week).people;
}

// Doubles chemistry with a partner, 0..1 (and the words the UI shows).
export function chemistryWith(career, partnerId) {
  const c = Rel.chemistry(career.people, partnerId);
  return { value: c.value, words: c.words, coordination: c.coordination };
}

export const friendsOf = (career) => Rel.friends(career.people);

// Story cards waiting for an answer (relationships module).
export const openCards = (career) => (career.people?.cards || []).filter((c) => c.choices?.length);

export function answerCard(career, cardId, choiceId) {
  const res = Rel.answerCard(career.people, cardId, choiceId, { week: career.week, name: career.me.name });
  if (!res.ok) return res;
  career.people = res.people;
  if (res.effects?.mind) applyMind(career, res.effects.mind);
  return { ok: true, effects: res.effects || {} };
}

export function peopleView(career) {
  const p = career.people;
  return {
    friends: Rel.friends(p).map((x) => ({ id: x.id, name: x.name, level: p.rel[x.id]?.level })),
    rivals: Rel.rivals(p),
    romance: p.romance.status === 'single' ? { status: 'single' } : { status: p.romance.status, with: People.nameOf(p, p.romance.partnerId) },
    cards: (p.cards || []).map((c) => ({ id: c.id, kind: c.kind, title: c.title, text: c.text, causes: c.causes, choices: c.choices })),
  };
}

// ---------------------------------------------------------------- body
export const matchModifiers = (career) => Body.matchModifiers(career.body);

// The effort of a played match (null when movement was automatic), its
// minutes and any injury the match recorded. Returns { injuries, concerns }.
export function applyEffort(career, effort, minutes, rng, opts = {}) {
  const res = Body.applyMatchEffort(career.body, effort, minutes, rng, {
    matchInjuries: opts.matchInjuries || [], auto: !!opts.auto, doubles: !!opts.doubles, forfeited: !!opts.forfeited, medical: !!opts.medical,
  });
  career.body = res.body;
  return { injuries: res.injuries || [], concerns: res.concerns || [] };
}

// The physio's certificate: 'fit' | 'restricted' | 'unfit' (notes, restrictions).
export function assess(career, opts = {}) {
  const a = Body.assess(career.body, career.staff, opts);
  return { ...a, physio: Staff.staffEffects(career.staff).physio > 0 };
}
// A booked one-off assessment (the fee is charged by the world).
export function bookAssessment(career) {
  const res = Body.bookedAssessment(career.body, career.staff);
  career.body = res.body;
  return res.assessment;
}
export const returnStage = (career) => Body.returnStage(career.body);
export const injuriesOf = (career) => Body.injuries(career.body);
export const bodyView = (career) => Body.bodyView(career.body);
export const careerOver = (career) => Body.careerOver(career.body);

export function bodyAge(career, age) { career.body = Body.ageBody(career.body, age); }

// Mind effects (morale, form, heartache) from story cards and results.
export function applyMind(career, mind) {
  if (mind && Object.keys(mind).length) career.body = Body.applyMind(career.body, mind);
}
// outcome: { won, title, final, close }
export function resultMood(career, outcome) {
  career.body = Body.applyResultMood(career.body, outcome, career.staff).body;
}

// An injury becomes public only by a forfeit, a withdrawal or the media
// (a niggle never). Returns the injuries made public.
export function publicizeInjuries(career, source) {
  if (!LIFE.PUBLIC_SOURCES.includes(source)) return [];
  const out = [];
  for (const inj of Body.injuries(career.body)) {
    if (inj.public || inj.grade === 'niggle') continue;
    const res = Body.makeInjuryPublic(career.body, inj.id, source);
    career.body = res.body;
    if (res.injury) out.push(res.injury);
  }
  return out;
}
export const publicInjuriesOf = (career) => Body.publicInjuries(career.body);

// Computer players' match modifiers from the same body rules as the
// athlete's: a peak-age body with neutral attributes (their Level already
// holds skill and age), their weekly fatigue and their graded injuries.
export function npcModifiers(p, rng) {
  const b = Body.freshBody({ age: LIFE.NPC_AGE, gender: p.gender, npc: true }, rng);
  for (const k of Body.ATTRS) b.attrs[k] = LIFE.NPC_ATTR;
  for (const k of Body.SHOT_KEYS) b.shots[k] = LIFE.NPC_ATTR;
  b.stamCap = 1;
  b.mind.morale = LIFE.NPC_MORALE;
  b.fatigue = LIFE.NPC_FATIGUE_BASE + LIFE.NPC_FATIGUE_SPAN * clamp(p.fatigue || 0, 0, 1);
  let body = b;
  for (const i of p.injuries || []) {
    const res = Body.addInjury(body, { region: i.region, grade: i.grade, onset: 'world' }, rng);
    if (res.ok) body = res.body;
  }
  const mod = Body.matchModifiers(body);
  delete mod.medical;
  return mod;
}


// ---------------------------------------------------------------- analyst
// A scouting report from recorded match data only: real records from the
// athlete's matches, rebuilt synthetic ones for everyone else. quality: the
// analyst's skill (0..1); physio: a physio sharing data (raises confidence on
// injuries). Real records are summarized with src/match-record.js.
export function scout(records, publicInfo, rng, { quality = 1, physio = 0 } = {}) {
  return Analyst.scout(records, publicInfo, rng, { summarize, quality, physio });
}
export const gamePlanFrom = (report) => Analyst.gamePlanFrom(report);
export const timeoutNotes = (report) => Analyst.timeoutNotes(report);
export const explainPlan = (report) => Analyst.explainPlan(report);

// ---------------------------------------------------------------- newsletter
// One issue from the week's story points, or null on a quiet week.
export function newsletter(career, points, week) {
  const no = (career.story.issues || 0) + 1;
  const issue = Newsletter.buildNewsletter(points, { week, name: career.me.name, no }, rngFor(career.seed, 'news', week));
  if (issue) career.story.issues = no;
  return issue;
}

// ---------------------------------------------------------------- academy
const failAdapter = (reason, message) => ({ ok: false, reason, message });
export function academyOpen(career) {
  career.academy = Academy.freshAcademy({ week: career.week, nation: career.me.nation, name: `${career.me.name} Academy`, founded: false }, rngFor(career.seed, 'academy-open'));
}
export function academyWeek(career, rng, ctx = {}) {
  if (!career.academy || career.academy.founded === false) return { events: [], cost: 0 };
  const res = Academy.academyWeek(career.academy, { week: career.week, ...ctx }, rng);
  career.academy = res.academy;
  return { events: res.events || [], cost: res.cost || 0 };
}
export const academyOptions = (career) => (career.academy ? Academy.academyOptions(career.academy) : null);
// action: { upgrade: facilityId } | { addSlot: true } | { admit: id } | { release: id } | { graduate: id } | { focus: id }
export function academyAction(career, action = {}) {
  if (!career.academy) return failAdapter('no-academy', 'You have no academy yet.');
  if (action.focus) { career.academy = { ...career.academy, focus: action.focus }; return { ok: true, cost: 0 }; }
  let res;
  if (action.upgrade) res = Academy.upgradeFacility(career.academy, action.upgrade, { money: career.money });
  else if (action.addSlot) res = Academy.addSlot(career.academy, { money: career.money });
  else if (action.admit) res = Academy.admit(career.academy, action.admit);
  else if (action.release) res = Academy.releaseStudent(career.academy, action.release);
  else if (action.graduate) res = Academy.graduate(career.academy, action.graduate, { week: career.week });
  else return failAdapter('bad-action', 'Choose something to do at the academy.');
  if (!res.ok) return res;
  if (res.academy) career.academy = res.academy;
  return { ok: true, cost: res.cost || 0, student: res.student || null };
}

// ---------------------------------------------------------------- auctions
// The off-season club auctions. Only real users bid in the final game; here
// the other bidders are computer players and the lots are marked as a demo.
export function auctionsOpen(career) {
  career.auctions = Auctions.freshAuctions({ week: career.week });
}
// clubs: the computer-run clubs on the block ({ id, name, level, fans, facilities }).
export function auctionsWeek(career, clubs, rng) {
  if (!career.auctions) return { events: [] };
  const res = Auctions.auctionsWeek(career.auctions, { week: career.week, clubs, userId: 'me' }, rng);
  career.auctions = res.auctions;
  return { events: res.events || [] };
}
// action: { join: lotId } | { bid: lotId, amount } | { drop: lotId } | { claim: lotId }
export function auctionAction(career, action = {}) {
  if (!career.auctions) return failAdapter('no-auctions', 'There are no auctions for you yet.');
  let res;
  if (action.join) res = Auctions.joinLot(career.auctions, action.join, { id: 'me', name: career.me.name });
  else if (action.bid) res = Auctions.placeBid(career.auctions, action.bid, 'me', action.amount, { money: career.money });
  else if (action.drop) res = Auctions.dropOut(career.auctions, action.drop, 'me');
  else if (action.claim) res = Auctions.claimLot(career.auctions, action.claim, 'me');
  else return failAdapter('bad-action', 'Choose an auction action.');
  if (!res.ok) return res;
  career.auctions = res.auctions;
  return { ok: true, cost: res.cost || 0, demo: true };
}

export { rngFor };

// ---------------------------------------------------------------- the week, day by day
// A session played after the body's week has run (see body.sessionAdjust).
export function sessionAdjust(career, dayId, delta, slip = false) {
  const stage = Body.returnStage(career.body);
  const e = WeekPlan.compileWeek([{ day: dayId, evening: null }], { stage: stage?.stage || 0 }).day[0] || {};
  career.body = Body.sessionAdjust(career.body, e, delta, career.staff, slip);
}
// After a match: cool-down, ice bath, massage, physio or straight home.
export const AFTER_MATCH = Body.AFTER_MATCH;
export function afterMatch(career, kind) {
  const res = Body.afterMatchCare(career.body, kind, career.staff);
  if (res.ok) career.body = res.body;
  return res.ok ? { ok: true } : { ok: false, reason: 'no-staff', message: res.note };
}
// One cause with one person (a manager, a partner, a friend): the people model.
export function personCause(career, id, kind) {
  if (!career.people || !id) return;
  career.people = Rel.addCause(career.people, id, kind, career.week).people;
}
// One cause with whoever holds a staff role (counted at the week's end).
export function staffCauseLater(career, role, kind) {
  career.pendingStaffCauses = [...(career.pendingStaffCauses || []), { role, kind }];
}
export const staffMember = (career, role) => Staff.staffOn(career.staff, role);
export const explainScouting = (report) => Analyst.explainPlan(report);

// ---------------------------------------------------------------- academy, coached by the player
export const ACADEMY = Academy.ACADEMY;
export const academyView = (career, teamLevel = null) => (career.academy ? Academy.academyView(career.academy, teamLevel) : null);
export function academyDo(career, fn) {
  const res = fn(career.academy);
  if (!res.ok) return res;
  if (res.academy) career.academy = res.academy;
  return res;
}
export const Ac = Academy;
