// The Student stage (design 2026-12-12 §7, §9.1–9.6, §10): you join an academy, pay its head coach out of family
// savings and a part-time job, buy starter kit on the coach's advice, and train. Pay-weekly extras (yoga class,
// gym, a food plan, extra lessons) are there from the start, at basic quality, from your own pocket. Academy
// matches are real matches (one game to 11). The coach's readiness is a hidden number; the player hears only
// the next step, in the coach's words.
// Pure: no DOM, no clock, no Math.random.
import { rngFor, clamp, round2, between, pick, makePlayer, makePerson, NATIONS, divisionOfLevel } from './world.js';
import { placeName } from './names.js';
import { GATE } from './stages.js';
import { setProtection, PROTECTIVE } from './body.js';
import { enteredIn } from './circuit.js';

export const STUDENT = {
  TERM_WEEKS: 12,
  PLAN_MARKUP: 0.1,          // paying a term in weekly parts costs this much more
  SAVINGS: [[19, 3000], [24, 2500], [30, 2000]], // family savings by age (up to this age)
  LESSON_FEE: 60,            // one extra one-to-one lesson with the head coach
  LIVING: 35,                // living costs each week (rent share, travel, phone)
  MATCH_FROM_WEEK: 1,        // academy matches start in the second week (week index 1)
  VISIT_EVERY: 4,            // every this many weeks the academy match is against a visiting academy
  READY_SESSION: 0.032,      // readiness per coach session (times its quality and the coach's skill)
  READY_LESSON: 0.06,        // per extra lesson
  READY_WIN: 0.15,           // per academy match won (more against a stronger player)
  READY_LOSS: -0.04,         // per academy match lost (less if close)
  READY_LEVEL: 3.0,          // a Career Level at which the coach starts to believe
};

// Three academies per save (design §9.2). No venue names: places come from the name generator.
export const ACADEMY_KINDS = {
  community: { label: 'Community academy', fee: 1200, skill: [0.45, 0.6], facilities: 0.4, style: 'encouraging', growth: 0.85, hazard: 0.9, suffix: 'Community Courts',
    blurb: 'Busy courts, a warm coach, slow and steady progress. The cheapest way in.' },
  club: { label: 'Club academy', fee: 2000, skill: [0.6, 0.76], facilities: 0.65, style: 'technical', growth: 1, hazard: 1, suffix: 'Pickleball Academy',
    blurb: 'A structured programme with a technical coach and decent facilities.' },
  elite: { label: 'Elite academy', fee: 3500, skill: [0.78, 0.92], facilities: 0.9, style: 'tough', growth: 1.18, hazard: 1.15, suffix: 'Performance Academy',
    blurb: 'Expensive and demanding. Fast progress if your body keeps up.' },
};
export const STYLE_WORDS = { encouraging: 'encouraging', technical: 'technical, a stickler for detail', tough: 'tough and demanding' };

// Part-time jobs (design §9.3): pay per day slot, by age.
export const JOBS = {
  cafe: { name: 'café', role: 'barista', pay: 55, place: 'the café' },
  shop: { name: 'sports shop', role: 'shop assistant', pay: 60, place: 'the sports shop' },
  warehouse: { name: 'warehouse', role: 'warehouse picker', pay: 70, place: 'the warehouse', hard: true },
  delivery: { name: 'delivery firm', role: 'delivery rider', pay: 65, place: 'the depot' },
  tutor: { name: 'tutoring centre', role: 'tutor', pay: 75, place: 'the tutoring centre', minAge: 20 },
};
export const JOB_DAYS = { 1: [2], 2: [1, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4] }; // which weekdays a job takes, by days a week

// Pay-weekly extras (design §9.4, §10).
export const EXTRAS = {
  yoga: { name: 'Yoga class', cost: 25, opens: ['yoga'], blurb: 'A weekly class at the community hall. Mobility, breathing, balance.' },
  gym: { name: 'Gym membership', cost: 30, opens: ['strength', 'dance-cardio'], blurb: 'The local gym: weights and the cardio classes.' },
  food: { name: 'Food plan', cost: 20, opens: [], food: true, blurb: 'A simple plan from the academy: better meals around training.' },
};

// Kit (design §9.5): tiers 0 (none) to 3. Shoes lower injury risk (owner rule: protective gear lowers injury
// risk); a better paddle helps a little.
export const KIT = {
  paddle: [{ name: 'Borrowed paddle', price: 0 }, { name: 'Starter paddle', price: 90 }, { name: 'Control paddle', price: 160 }, { name: 'Tour paddle', price: 250 }],
  shoes: [{ name: 'Old trainers', price: 0 }, { name: 'Court shoes', price: 80 }, { name: 'Cushioned court shoes', price: 120 }, { name: 'Pro court shoes', price: 160 }],
  bag: [{ name: 'No bag', price: 0 }, { name: 'Bag and grips', price: 40 }],
};
export const KIT_FX = { paddle: [0.97, 1, 1.015, 1.03] }; // paddle: how much a session's skill work takes
export const SHOE_GEAR = ['old-trainers', null, 'cushioned-shoes', 'pro-shoes']; // shoes: the body's injury risk (body.js PROTECTIVE)
// The shoes you wear go on the body (worn shoes count as one tier lower).
export function wearShoes(career) {
  if (!career.body) return;
  const tier = career.student?.kit.shoes || 0;
  const keep = (career.body.protect || []).filter((id) => !PROTECTIVE[id]?.shoes);
  const g = SHOE_GEAR[tier];
  career.body = setProtection(career.body, g ? [...keep, g] : keep).body;
}

const first = (n) => String(n || '').split(' ')[0];
const usd = (n) => `$${Math.round(n).toLocaleString('en-US')}`;

export const savingsFor = (age) => (STUDENT.SAVINGS.find(([a]) => age <= a) || STUDENT.SAVINGS[STUDENT.SAVINGS.length - 1])[1];

// ---------------------------------------------------------------- set-up
// Made with the career: the three academies and their head coaches, the academy mates (real world players who
// turn up later), family, and the cast table the story reads.
export function studentInit(career) {
  const r = rngFor(career.seed, 'student');
  const nation = career.me.nation;
  const city = pick(r, NATIONS[nation]?.cities || ['the city']);
  const taken = new Set();
  const place = () => { let n; do { n = placeName(r); } while (taken.has(n)); taken.add(n); return n; };
  const academies = Object.entries(ACADEMY_KINDS).map(([kind, K], i) => {
    const coach = makePerson(career.world, r, { nation, role: 'academy-coach' });
    coach.skill = round2(between(r, K.skill[0], K.skill[1]));
    coach.style = K.style;
    coach.age = Math.round(between(r, 34, 62));
    return { id: `ac${i}`, kind, name: `${place()} ${K.suffix}`, label: K.label, city, fee: K.fee, coach: coach.id, facilities: K.facilities, growth: K.growth, hazard: K.hazard, blurb: K.blurb };
  });
  // the mates: three players at the academy, one a show-off
  const mates = [];
  for (let i = 0; i < 3; i++) {
    const gender = r() < 0.5 ? career.me.gender : (career.me.gender === 'f' ? 'm' : 'f');
    const level = i === 0 ? between(r, 3.0, 3.3) : between(r, 2.45, 3.05);
    const p = makePlayer(career.world, r, { nation, gender, level, age: Math.round(clamp(career.me.age + between(r, -3, 3), 16, 30)) });
    p.academyMate = true;
    mates.push(p.id);
  }
  const family = makePerson(career.world, r, { nation, role: 'family', age: Math.round(career.me.age + between(r, 24, 32)) });
  career.student = {
    academies, academy: null, city,
    term: null,                 // { start, weeks, plan: { weekly, left } | null }
    readiness: 0, sessions: 0, matches: 0, wins: 0, streak: 0, lastResult: null,
    job: null,                  // { kind, days, pay, manager, view, misses, since }
    extras: {}, lessons: 0,
    kit: { paddle: 0, shoes: 0, bag: 0, shoesWeek: 0 },
    mates, showoff: mates[0], family: family.id, help: career.me.age <= 19,
    ledgerWeek: -1,
  };
  wearShoes(career);
  career.cast = { ...(career.cast || {}), coach: academies[1].coach, family: family.id, mate1: mates[0], mate2: mates[1], mate3: mates[2], showoff: mates[0] };
}

export const academyOf = (career) => career.student?.academies.find((a) => a.id === career.student.academy) || null;
export const coachOf = (career) => { const a = academyOf(career); return a ? career.world.people[a.coach] : career.world.people[career.cast?.coach]; };

// Registration (the academy's form): your details, then savings by age. Returns { ok } or a refusal.
export function register(career, form = {}) {
  const S = career.student;
  const a = S.academies.find((x) => x.id === form.academy);
  if (!a) return { ok: false, reason: 'academy', message: 'Choose an academy first.' };
  S.academy = a.id;
  career.cast.coach = a.coach;
  return { ok: true, academy: a };
}

// The term fee: in full, or in weekly parts (10% more). Returns { ok } or { ok: false, reason: 'money' }.
export function payTerm(career, how, api) {
  const S = career.student, a = academyOf(career);
  if (!a) return { ok: false, reason: 'academy', message: 'Choose an academy first.' };
  if (how === 'full') {
    const r = api.spend(a.fee, `Term fee: ${a.name}`);
    if (!r.ok) return r;
    S.term = { start: career.week, weeks: STUDENT.TERM_WEEKS, plan: null };
  } else {
    const weekly = Math.round((a.fee * (1 + STUDENT.PLAN_MARKUP)) / STUDENT.TERM_WEEKS);
    S.term = { start: career.week, weeks: STUDENT.TERM_WEEKS, plan: { weekly, left: STUDENT.TERM_WEEKS } };
  }
  return { ok: true };
}

// The job interview: a job and how many days a week (2, 3 or 4).
export function takeJob(career, kind, days) {
  const S = career.student, J = JOBS[kind];
  if (!J || !JOB_DAYS[days]) return { ok: false, reason: 'job', message: 'Pick a job and the days.' };
  if (J.minAge && career.me.age < J.minAge) return { ok: false, reason: 'age', message: `You need to be ${J.minAge} for that job.` };
  const r = rngFor(career.seed, 'job', kind);
  const manager = makePerson(career.world, r, { nation: career.me.nation, role: 'job-manager' });
  const ageBonus = career.me.age >= 22 ? 5 : 0;
  S.job = { kind, days, pay: J.pay + ageBonus, manager: manager.id, view: 0.5, misses: 0, since: career.week, owed: 0 };
  career.cast.manager = manager.id;
  return { ok: true, job: S.job };
}
// The local gear deal (design §9.19, gate 11): free kit, and a signing at the shop one weekday every four weeks.
export const GEAR = { EVERY: 4, DAY: 2 };
export function gearDay(career) {
  const g = career.student?.gear;
  if (!g || g.ended) return -1;
  return (career.week - g.since) % GEAR.EVERY === GEAR.EVERY - 1 ? GEAR.DAY : -1;
}
export function startGearDeal(career, shopId) {
  const S = career.student;
  S.gear = { since: career.week, shop: shopId, days: 0 };
  // the shop's kit: one step up in paddle and shoes, free
  S.kit.paddle = Math.min(KIT.paddle.length - 1, (S.kit.paddle || 0) + 1);
  S.kit.shoes = Math.min(KIT.shoes.length - 1, (S.kit.shoes || 0) + 1);
  S.kit.shoesWeek = career.week;
  wearShoes(career);
  return { ok: true };
}
export const jobDays = (career) => (career.student?.job ? JOB_DAYS[career.student.job.days] : []);
export function quitJob(career, how = 'good') {
  const S = career.student;
  if (!S?.job) return { ok: false, reason: 'no-job', message: 'You have no job.' };
  S.pastJob = { ...S.job, left: career.week, how };
  S.job = null;
  return { ok: true };
}

export function setExtra(career, id, on) {
  if (!EXTRAS[id]) return { ok: false, reason: 'extra', message: 'There is no such class.' };
  career.student.extras[id] = !!on;
  return { ok: true };
}
export const extraOn = (career, id) => !!career.student?.extras?.[id];

// Buying kit: { paddle: tier, shoes: tier, bag: tier }. Pays in full or not at all.
export function buyKit(career, cart, api) {
  const S = career.student;
  let cost = 0;
  for (const [k, t] of Object.entries(cart || {})) {
    if (!KIT[k] || !KIT[k][t] || t <= (S.kit[k] || 0)) continue;
    cost += KIT[k][t].price;
  }
  if (!cost) return { ok: true, cost: 0 };
  const r = api.spend(cost, 'Kit');
  if (!r.ok) return r;
  for (const [k, t] of Object.entries(cart || {})) if (KIT[k]?.[t] && t > (S.kit[k] || 0)) { S.kit[k] = t; if (k === 'shoes') S.kit.shoesWeek = career.week; }
  wearShoes(career);
  return { ok: true, cost };
}
// The coach's picks that fit the money you have (the simulation buys these).
export function affordableKit(career) {
  const want = kitAdvice(career), out = {};
  let left = career.money - 150;
  for (const slot of ['shoes', 'paddle', 'bag']) {
    for (let t = want[slot] || 0; t > (career.student.kit[slot] || 0); t--) if (KIT[slot][t].price <= left) { out[slot] = t; left -= KIT[slot][t].price; break; }
  }
  return out;
}
// The coach's list: what they recommend for your budget.
export function kitAdvice(career) {
  const m = career.money;
  if (m >= 500) return { paddle: 2, shoes: 2, bag: 1 };
  if (m >= 260) return { paddle: 1, shoes: 2, bag: 1 };
  return { paddle: 1, shoes: 1, bag: 0 };
}

// ---------------------------------------------------------------- the week
// The student's day activities (on top of the training catalogue, filtered in index.js): the academy session,
// the extra lesson, and job shifts (fixed days). Effects scale with the coach's skill and the facilities.
export function studentWorldDays(career) {
  const a = academyOf(career), coach = coachOf(career);
  const q = clamp(0.55 + 0.6 * (coach?.skill || 0.5) * (a?.facilities || 0.5) + 0.1 * (a?.growth || 1), 0.6, 1.25);
  const paddle = KIT_FX.paddle[career.student?.kit.paddle || 0];
  return {
    'academy-session': { id: 'academy-session', rpe: 6, minutes: 120, tags: ['drills', 'technical'], stim: { consistency: round2(0.5 * q * paddle), speed: round2(0.12 * q), accel: round2(0.12 * q) },
      shots: { serve: round2(0.25 * q), drive: round2(0.25 * q), drop: round2(0.3 * q), dink: round2(0.3 * q), volley: round2(0.25 * q) }, tacticGain: round2(0.4 * q),
      hazard: Math.round(0.0012 * (a?.hazard || 1) * 1e6) / 1e6, regions: { elbow: 1, shoulder: 1, ankle: 1, calf: 1 }, routine: 0.15, mentalFatigue: 2, people: coach ? [coach.id] : [] },
    'extra-lesson': { id: 'extra-lesson', rpe: 5, minutes: 60, tags: ['drills', 'technical'], stim: { consistency: round2(0.4 * q * paddle) }, shots: { drop: round2(0.3 * q), dink: round2(0.3 * q), serve: round2(0.2 * q) },
      tacticGain: round2(0.5 * q), hazard: 0.0006, regions: { elbow: 1 }, routine: 0.1, mentalFatigue: 1, people: coach ? [coach.id] : [] },
    'shop-day': { id: 'shop-day', rpe: 2, minutes: 240, load: 480, tags: ['work'], mentalFatigue: 2, people: career.student?.gear?.shop ? [career.student.gear.shop] : [] },
    'job-shift': { id: 'job-shift', rpe: JOBS[career.student?.job?.kind]?.hard ? 4 : 3, minutes: 300, load: JOBS[career.student?.job?.kind]?.hard ? 1200 : 900, tags: ['work'], mentalFatigue: 3, people: [] },
  };
}
export function studentDayChoices(career) {
  const S = career.student;
  const list = [
    { id: 'academy-session', name: 'Academy session', blurb: 'Training at the academy with your coach.', group: 'academy', available: !!S?.term, reason: S?.term ? null : 'Pay your term first.', advice: null, tags: ['drills', 'technical'],
      hints: [{ what: 'skill', dir: 'up', big: true, text: 'Skill' }, { what: 'shots', dir: 'up', big: false, text: 'Shots' }, { what: 'freshness', dir: 'down', big: false, text: 'Freshness' }] },
    { id: 'extra-lesson', name: `Extra lesson (${usd(STUDENT.LESSON_FEE)})`, blurb: 'One to one with your head coach.', group: 'academy', available: !!S?.term && true, reason: S?.term ? null : 'Pay your term first.', advice: null, tags: ['drills'],
      hints: [{ what: 'skill', dir: 'up', big: false, text: 'Skill' }, { what: 'money', dir: 'down', big: false, text: 'Money' }] },
  ];
  return list;
}
// Which catalogue activities a student may pick: the free ones, and the ones their extras pay for.
export function studentAllows(career, id) {
  if (['technical', 'footwork', 'recovery', 'rest'].includes(id)) return true;
  for (const [k, X] of Object.entries(EXTRAS)) if (X.opens.includes(id)) return extraOn(career, k);
  return false;
}

// The week's money (called at the week's end): job pay for shifts worked, the term's weekly part, extras,
// lessons. Returns lines for the week report.
export function studentWeekMoney(career, plan, api) {
  const S = career.student;
  if (!S || S.ledgerWeek === career.week) return [];
  S.ledgerWeek = career.week;
  const lines = [];
  const days = plan?.days || [];
  if (S.job) {
    const worked = days.filter((d) => d?.day === 'job-shift').length;
    const pay = worked * S.job.pay;
    if (pay) { api.earn(pay, `Pay: ${JOBS[S.job.kind].name}`); lines.push(`You worked ${worked} ${worked === 1 ? 'shift' : 'shifts'} at ${JOBS[S.job.kind].place}.`); }
    const missed = jobDays(career).length - worked;
    if (missed > 0) { S.job.misses += missed; S.job.view = round2(clamp(S.job.view - 0.08 * missed, 0, 1)); } else S.job.view = round2(clamp(S.job.view + 0.03, 0, 1));
  }
  api.spendUpTo(STUDENT.LIVING, 'Living costs');
  if (S.term?.plan && S.term.plan.left > 0) { api.spendUpTo(S.term.plan.weekly, 'Term fee (weekly part)'); S.term.plan.left--; }
  for (const [k, on] of Object.entries(S.extras)) if (on) api.spendUpTo(EXTRAS[k].cost, EXTRAS[k].name);
  const lessons = days.filter((d) => d?.day === 'extra-lesson').length;
  if (lessons) { api.spendUpTo(lessons * STUDENT.LESSON_FEE, 'Extra lessons'); S.lessons += lessons; }
  return lines;
}
// Weekly costs, for the wallet and the coach's money talk.
export function weeklyCosts(career) {
  const S = career.student;
  if (!S) return 0;
  const extras = Object.entries(S.extras).filter(([, on]) => on).reduce((s, [k]) => s + EXTRAS[k].cost, 0);
  return extras + (S.term?.plan?.left > 0 ? S.term.plan.weekly : 0) + STUDENT.LIVING;
}
// What a week really costs, the term fee spread over its weeks included (the quit-the-job talk uses this).
export function fullWeeklyCosts(career) {
  const a = academyOf(career);
  return weeklyCosts(career) + (career.student?.term?.plan?.left > 0 ? 0 : Math.round((a?.fee || 0) / STUDENT.TERM_WEEKS));
}
// Prize money of the last weeks (quitting the job is about income you can count on, not one lucky week).
export function notePrize(career, amount) {
  if (!amount) return;
  const L = (career.stats.prizeLog = (career.stats.prizeLog || []).filter(([w]) => w > career.week - 26));
  L.push([career.week, amount]);
}
export const recentPrize = (career, weeks = 12) => (career.stats?.prizeLog || []).filter(([w]) => w > career.week - weeks).reduce((s, [, a]) => s + a, 0);
export const termOver = (career) => !!career.student?.term && career.week - career.student.term.start >= career.student.term.weeks;

// Readiness from the week's sessions (quality 0.6..1.4 from the session game, 1 when just done).
export function readinessFromWeek(career, plan) {
  const S = career.student, coach = coachOf(career);
  if (!S?.term) return 0;
  let gain = 0;
  (plan?.days || []).forEach((d, i) => {
    const q = plan.quality?.[i] ?? 1;
    if (d?.day === 'academy-session') { gain += STUDENT.READY_SESSION * q * (0.7 + 0.6 * (coach?.skill || 0.5)); S.sessions++; }
    if (d?.day === 'extra-lesson') gain += STUDENT.READY_LESSON * q;
  });
  if (career.me.level >= STUDENT.READY_LEVEL) gain += 0.03;
  S.readiness = round2((S.readiness || 0) + gain);
  return gain;
}
export function readinessFromMatch(career, { won, pf, pa, oppLevel }) {
  const S = career.student;
  S.matches++;
  if (won) { S.wins++; S.streak = Math.max(1, S.streak + 1); } else S.streak = Math.min(-1, S.streak - 1);
  const close = Math.abs(pf - pa) <= 3;
  const d = won ? STUDENT.READY_WIN + clamp((oppLevel - career.me.level) * 0.12, -0.05, 0.1) : STUDENT.READY_LOSS * (close ? 0.4 : 1);
  S.readiness = round2(Math.max(0, (S.readiness || 0) + d));
  S.lastResult = { won, close, week: career.week };
  return d;
}
export const isReady = (career) => !!career.student && career.student.readiness >= GATE.READY && career.week - (career.student.term?.start ?? career.week) >= GATE.READY_WEEKS;

// This week's academy match: a mate, or every few weeks a player from a visiting academy. Null on other weeks.
export function academyMatch(career) {
  const S = career.student;
  if (!S?.term || career.stage !== 'student' && career.stage !== 'circuit') return null;
  const w = career.week - S.term.start;
  if (w < STUDENT.MATCH_FROM_WEEK) return null;
  if (S.played === career.week) return null;
  if (career.circuit && enteredIn(career)) return null; // a tournament this weekend instead
  // the mates still playing (a mate can retire in a long stay at the academy): with none left, a visitor comes
  const mates = (S.mates || []).filter((id) => career.world.players[id]);
  const visiting = w % STUDENT.VISIT_EVERY === 0 || !mates.length;
  let opp;
  if (visiting) {
    S.visitors = S.visitors || {};
    if (!S.visitors[career.week]) {
      const r = rngFor(career.seed, 'visitor', career.week);
      const p = makePlayer(career.world, r, { nation: career.me.nation, gender: career.me.gender, level: clamp(career.me.level + between(r, -0.25, 0.35), 2.3, 4.2), age: Math.round(between(r, 16, 28)) });
      S.visitors[career.week] = p.id;
    }
    opp = S.visitors[career.week];
  } else opp = mates[w % mates.length];
  return { opponent: opp, visiting, week: career.week };
}

// ---------------------------------------------------------------- the coach's words
// The next step, in the coach's words: never a number (owner, 2026-12-12).
export function nextStep(career) {
  const S = career.student;
  if (!S) return null;
  const a = academyOf(career), coach = coachOf(career);
  const by = coach ? first(coach.name) : 'Your coach';
  if (!a) return { by, text: 'Have a look round the academies and pick the one that fits you.' };
  if (!S.term) return { by, text: 'Sort the term out first. Then we start.' };
  if (career.money < 0 || (S.term.plan && career.money < S.term.plan.weekly)) return { by, text: 'Money is getting tight. Talk to me about it before it stops your training.' };
  if (career.stage === 'circuit') {
    const ci = career.circuit;
    if (!ci) return null;
    if (!ci.titles.local) return { by, text: ci.finals.local ? 'You have been to a final. Now win one. Keep your sessions going between tournaments.' : 'Play every tournament I put you in. Win a match, then another. That is how it starts.' };
    if (!ci.selfEntry) return { by, text: 'You are a champion now. From here on you pick your own tournaments.' };
    if (!ci.titles.regional) return { by, text: 'Enter the regional tournaments. A regional title gets you noticed outside this region.' };
    return { by, text: 'You have won here. Keep your ranking up and get ready for the bigger events.' };
  }
  if (career.stage !== 'student') return null;
  const w = career.week - S.term.start;
  if (w < STUDENT.MATCH_FROM_WEEK) return { by, text: 'Come to every session this week and get to know the others. Next week you play your first academy match.' };
  if (S.streak <= -2) return { by, text: 'Shake those losses off. Work on keeping the ball in play this week, and the wins come back.' };
  const r = S.readiness;
  if (r < GATE.READY * 0.35) return { by, text: 'Keep coming to the sessions and play your academy matches. I want to see you win a few.' };
  if (r < GATE.READY * 0.75) return { by, text: 'You are getting there. Keep winning your academy matches and I will put your name down for a tournament.' };
  return { by, text: 'Nearly there. One more good week and I will put your name down for a tournament.' };
}
