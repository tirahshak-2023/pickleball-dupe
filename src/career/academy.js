// Career academy: after winning an open, a championship or nationals, or
// after retiring, the player can start an academy. Its students are
// computer-run, develop week by week (age, hidden potential, coaching,
// facilities, the weekly focus, morale, fatigue and youth injuries) and can
// join the player's team when ready. Money buys facilities and slots, never
// an instantly ready player: every student arrives raw.
//
// Grounding: young athletes who train more hours a week than their age in
// years, or specialise intensely, get more overuse injuries (Jayanthi et al.
// 2015, AJSM 43:794-801); overuse and burnout in youth sport (DiFiori et al.
// 2014, AMSSM position statement, BJSM 48:287-288). Development is fastest in
// the teens and slows near a player's ceiling.
import { seededRandom } from '../constants.js';
import { makePerson } from './people.js';

export const ACADEMY = {
  TITLE_EVENTS: ['open', 'championship', 'nationals'], // a win in one of these opens the door
  START_SLOTS: 4, // students at the start
  MAX_SLOTS: 24, // most students an academy can hold
  SLOT_COST: 3000, // Career money for the first extra slot ...
  SLOT_GROWTH: 1.25, // ... each further one costs this much more
  FACILITIES: {
    courts: { name: 'Courts', costs: [6000, 14000, 30000], growth: 0.08 }, // growth per level
    gym: { name: 'Gym', costs: [8000, 18000, 36000], growth: 0.04, injury: 0.15 }, // injury risk removed per level
    recovery: { name: 'Recovery room', costs: [6000, 14000, 28000], injury: 0.2, fatigue: 0.12 }, // fatigue cleared per level
    video: { name: 'Video room', costs: [4000, 10000, 22000], growth: 0.05 },
    residence: { name: 'Residence', costs: [12000, 26000, 50000], morale: 3, intake: 0.15 }, // morale per week, better applicants
  },
  UPKEEP_PER_LEVEL: 120, // weekly running cost per facility level
  UPKEEP_PER_STUDENT: 60, // weekly cost per student
  BASE_GROWTH: 0.0075, // Level per week for an average prospect (about 0.4 of a Level a year)
  GAP_SCALE: 2, // Level gap to the ceiling for full growth
  AGE_GROWTH: [[15, 1.25], [19, 1.15], [23, 0.9], [99, 0.6]], // growth by age (up to that age)
  COACH_BONUS: 0.15, // growth added when the player coaches in person that week
  MORALE_BASE: 60, // morale at which growth is normal
  NOISE: 0.2, // week-to-week spread of growth
  INJURY_BASE: 0.004, // weekly overuse injury chance of a rested student
  INJURY_WEEKS: [1, 6], // weeks out with a youth injury
  INTENSE_STREAK: 6, // weeks in a row of intense focus before burnout shows
  BURNOUT_MORALE: 4, // morale lost per week of intense focus beyond that
  READY_AGE: 16, // youngest age to join the player's team
  READY_GAP: 0.25, // ready within this many Levels of the team
  READY_LEVEL: 4, // ready Level when no team Level is given
  INTAKE_EVERY: 13, // weeks between intakes of applicants
  INTAKE: [2, 4], // applicants per intake
  APPLICANT_AGE: [12, 17],
  APPLICANT_LEVEL: [2, 3], // every student arrives raw
  POTENTIAL: [4, 7.5], // hidden ceilings of applicants
  REPUTATION_POTENTIAL: 0.01, // ceiling added per point of reputation (0..100)
  REPUTATION_PER_GRADUATE: 6, // reputation from a graduate
  APPLICANTS_KEPT: 6, // applicants waiting at most
  FOUND_COST: 6000, // lease, paperwork and nets to open the doors
  COACH_DAY: 0.06, // growth added per day the player coaches in person that week ...
  COACH_DAYS_MAX: 3, // ... counted up to this many days
  ONE_ON_ONE: 0.3, // a student's growth added by a one-on-one session at full quality
  ADVICE: {
    weakness: { name: 'Work on the weak spot', text: 'Four weeks on the one shot or habit that lets them down.', weeks: 4 },
    confidence: { name: 'A talk to lift them', text: 'Belief, after a hard week.', weeks: 1, morale: 8 },
    rest: { name: 'Rest them this week', text: 'Nothing but recovery.', weeks: 1 },
    push: { name: 'Push them harder', text: 'More reps this week: faster progress, more fatigue and risk.', weeks: 1 },
  },
  JUNIOR_EVERY: 6, // weeks between junior events
  JUNIOR_FIELD: [2.4, 4.6], // Levels of the other juniors in a draw of 16
  PLACE_FEE: [1500, 6000], // a club's fee for a graduate (by Level 4 to 6)
};

// The weekly focus choices and what they do (growth, fatigue, injury, morale).
export const FOCUS = {
  balanced: { name: 'Balanced week', growth: 1, fatigue: 8, injury: 1, morale: 0, intense: false },
  technique: { name: 'Technique', growth: 1.05, fatigue: 6, injury: 0.8, morale: 0, intense: false, skill: true },
  fitness: { name: 'Fitness', growth: 0.95, fatigue: 14, injury: 1.4, morale: -1, intense: true },
  'match-play': { name: 'Match play', growth: 1.15, fatigue: 12, injury: 1.3, morale: 1, intense: true },
  mental: { name: 'Mental skills', growth: 0.9, fatigue: 3, injury: 0.6, morale: 3, intense: false },
  rest: { name: 'Rest week', growth: 0.2, fatigue: -25, injury: 0.3, morale: 2, intense: false },
};

const STYLES = ['allround', 'banger', 'dinker', 'lobber', 'counter'];
const TRAITS = ['bhErr', 'fhErr', 'lowErr', 'highErr', 'lobDefense', 'pace', 'stamina', 'nerves'];

const toRng = (r) => (typeof r === 'function' ? r : seededRandom(Number.isFinite(r) ? r : 1));
const clone = (o) => JSON.parse(JSON.stringify(o));
const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const fail = (reason, message) => ({ ok: false, reason, message });

// Can the player open an academy? ctx: { wins: { open, championship,
// nationals } (titles won), retired }.
// where an owned academy opens (design §9.26): cheaper out of town, a name in the city centre
export const SITES = {
  edge: { name: 'An old warehouse on the edge of town', cost: 0.75, rep: 0, text: 'Cheap and big. Nobody drives past it.' },
  park: { name: 'Courts beside the city park', cost: 1, rep: 6, text: 'Families walk past every weekend.' },
  centre: { name: 'A new building in the city centre', cost: 1.45, rep: 14, text: 'Glass, lights, a café. Everyone will hear about it.' },
};

export function academyEligible(ctx = {}) {
  const wins = ctx.wins || {};
  if (ctx.retired) return { ok: true, why: 'retired' };
  const won = ACADEMY.TITLE_EVENTS.find((k) => (wins[k] || 0) > 0);
  if (won) return { ok: true, why: won };
  return fail('not-yet', 'An academy needs a big title (an open, a championship or nationals) or a finished playing career.');
}

function newStudent(R, a, week, nation) {
  const who = makePerson(R, { role: 'student', nation: nation || a.nation, age: Math.round(lerp(ACADEMY.APPLICANT_AGE[0], ACADEMY.APPLICANT_AGE[1], R())) });
  const intake = (a.facilities.residence || 0) * ACADEMY.FACILITIES.residence.intake;
  const potential = clamp(lerp(ACADEMY.POTENTIAL[0], ACADEMY.POTENTIAL[1], Math.pow(R(), 1.3 - intake)) + a.reputation * ACADEMY.REPUTATION_POTENTIAL, 3, 7.9);
  const traits = {};
  for (const t of TRAITS) traits[t] = r2(1 + (R() - 0.5) * 0.2);
  // one real weakness each (coaching can work on it)
  const weak = TRAITS[Math.floor(R() * TRAITS.length) % TRAITS.length];
  traits[weak] = r2(weak === 'pace' || weak === 'stamina' ? lerp(0.72, 0.86, R()) : lerp(1.2, 1.45, R()));
  return {
    id: `ac${a.nextId++}`, name: who.name, gender: who.gender, age: who.age, nation: who.nation,
    level: r2(lerp(ACADEMY.APPLICANT_LEVEL[0], ACADEMY.APPLICANT_LEVEL[1], R())), potential: r2(potential),
    style: STYLES[Math.floor(R() * STYLES.length) % STYLES.length], traits, morale: 60, fatigue: 10, weeks: 0,
    injuryWeeks: 0, intense: 0, joined: week, ready: false, weak, advice: null, read: null, entered: false,
  };
}

// A new academy. opts: { week, nation, name }.
export function freshAcademy(opts = {}, rng = null) {
  const R = toRng(rng);
  const week = Number.isFinite(opts.week) ? opts.week : 0;
  const a = {
    v: 1, name: opts.name || 'The Academy', founded: week, week, nation: opts.nation || 'USA', slots: ACADEMY.START_SLOTS,
    facilities: { courts: 0, gym: 0, recovery: 0, video: 0, residence: 0 }, students: [], applicants: [], graduates: [],
    reputation: 0, focus: 'balanced', nextId: 1, lastIntake: week, founded: opts.founded !== false, juniorWeek: week, results: [],
  };
  for (let i = 0; i < ACADEMY.INTAKE[0]; i++) a.applicants.push(newStudent(R, a, week));
  return a;
}

const slotCost = (a) => Math.round(ACADEMY.SLOT_COST * Math.pow(ACADEMY.SLOT_GROWTH, a.slots - ACADEMY.START_SLOTS));
export const upkeepOf = (a) => Object.values(a.facilities).reduce((t, l) => t + l, 0) * ACADEMY.UPKEEP_PER_LEVEL + a.students.length * ACADEMY.UPKEEP_PER_STUDENT;

// What the player can do this week: focus choices, upgrades and a slot.
export function academyOptions(a) {
  return {
    focus: Object.entries(FOCUS).map(([id, f]) => ({ id, name: f.name, hints: focusHints(f) })),
    upgrades: Object.entries(ACADEMY.FACILITIES).map(([id, f]) => ({ id, name: f.name, level: a.facilities[id], cost: f.costs[a.facilities[id]] ?? null })),
    slot: a.slots < ACADEMY.MAX_SLOTS ? { cost: slotCost(a) } : null,
    applicants: a.applicants.map((s) => ({ id: s.id, name: s.name, age: s.age, level: s.level, style: s.style })),
    upkeep: upkeepOf(a),
  };
}

function focusHints(f) {
  const out = [];
  if (f.growth > 1) out.push({ what: 'growth', dir: 'up', text: 'Development' });
  if (f.growth < 0.5) out.push({ what: 'growth', dir: 'down', text: 'Development' });
  if (f.fatigue >= 12) out.push({ what: 'fatigue', dir: 'up', text: 'Fatigue' });
  if (f.fatigue < 0) out.push({ what: 'fatigue', dir: 'down', text: 'Fatigue' });
  if (f.injury > 1.1) out.push({ what: 'injury', dir: 'up', text: 'Injury risk' });
  if (f.morale > 1) out.push({ what: 'morale', dir: 'up', text: 'Morale' });
  return out;
}

// Spend money on a facility (Career money is the caller's: ctx.money).
// Returns { ok, academy, cost }.
export function upgradeFacility(academy, id, ctx = {}) {
  const a = clone(academy);
  const f = ACADEMY.FACILITIES[id];
  if (!f) return fail('unknown', 'Unknown facility.');
  const cost = f.costs[a.facilities[id]];
  if (cost === undefined) return fail('max', `${f.name} cannot be upgraded further.`);
  if (Number.isFinite(ctx.money) && ctx.money < cost) return fail('money', `${f.name} costs ${cost}; you have ${ctx.money}.`);
  a.facilities[id]++;
  return { ok: true, academy: a, cost };
}

export function addSlot(academy, ctx = {}) {
  const a = clone(academy);
  if (a.slots >= ACADEMY.MAX_SLOTS) return fail('max', 'The academy is as big as it can be.');
  const cost = slotCost(a);
  if (Number.isFinite(ctx.money) && ctx.money < cost) return fail('money', `A new place costs ${cost}; you have ${ctx.money}.`);
  a.slots++;
  return { ok: true, academy: a, cost };
}

export function admit(academy, applicantId) {
  const a = clone(academy);
  const s = a.applicants.find((x) => x.id === applicantId);
  if (!s) return fail('unknown', 'That applicant has gone elsewhere.');
  if (a.students.length >= a.slots) return fail('full', 'Every place is taken. Add a place first.');
  a.applicants = a.applicants.filter((x) => x.id !== applicantId);
  s.joined = a.week;
  a.students.push(s);
  return { ok: true, academy: a };
}

export function releaseStudent(academy, id) {
  const a = clone(academy);
  if (!a.students.some((s) => s.id === id)) return fail('unknown', 'No such student.');
  a.students = a.students.filter((s) => s.id !== id);
  return { ok: true, academy: a };
}

const ageGrowth = (age) => ACADEMY.AGE_GROWTH.find(([upTo]) => age <= upTo)[1];
const isReady = (s, teamLevel) => s.age >= ACADEMY.READY_AGE && s.injuryWeeks === 0 && s.level >= (Number.isFinite(teamLevel) ? teamLevel - ACADEMY.READY_GAP : ACADEMY.READY_LEVEL);

// One academy week. ctx: { week, focus (FOCUS id), coach (the player coaches
// in person), teamLevel }. Returns { academy, events, cost, report }.
export function academyWeek(academy, ctx = {}, rng = null) {
  const a = clone(academy);
  const R = toRng(rng);
  const week = Number.isFinite(ctx.week) ? ctx.week : a.week + 1;
  const focusId = FOCUS[ctx.focus] ? ctx.focus : FOCUS[a.focus] ? a.focus : 'balanced';
  const f = FOCUS[focusId];
  a.focus = focusId;
  const F = ACADEMY.FACILITIES;
  const fac = a.facilities;
  const growthFac = 1 + fac.courts * F.courts.growth + fac.gym * F.gym.growth + fac.video * F.video.growth;
  const injuryFac = Math.max(0.2, 1 - fac.gym * F.gym.injury - fac.recovery * F.recovery.injury);
  const events = [];
  const report = { growth: [], injuries: [], ready: [] };
  for (const s of a.students) {
    s.weeks++;
    s.age = r3(s.age + 1 / 52);
    s.intense = f.intense ? s.intense + 1 : 0;
    const adv = s.advice && s.advice.until >= week ? s.advice.topic : null;
    const myFatigue = adv === 'rest' ? FOCUS.rest.fatigue : f.fatigue + (adv === 'push' ? 8 : 0);
    s.fatigue = clamp(Math.round((s.fatigue + myFatigue) * (1 - fac.recovery * F.recovery.fatigue) * 0.85), 0, 100);
    s.morale = clamp(Math.round(s.morale + f.morale + (adv === 'confidence' ? ACADEMY.ADVICE.confidence.morale : 0) + fac.residence * F.residence.morale * 0.2 + (ACADEMY.MORALE_BASE - s.morale) * 0.1
      - (s.intense > ACADEMY.INTENSE_STREAK ? ACADEMY.BURNOUT_MORALE : 0)), 0, 100);
    if (adv === 'weakness' && s.weak) s.traits[s.weak] = r2(s.traits[s.weak] + (1 - s.traits[s.weak]) * 0.08);
    const wasReady = s.ready;
    if (s.injuryWeeks > 0) {
      s.injuryWeeks--;
      if (s.injuryWeeks === 0) events.push({ kind: 'student-fit', id: s.id, text: `${s.name} is back in training.` });
    } else {
      // overuse injuries: more with fatigue and intense weeks (hours beyond age)
      const p = ACADEMY.INJURY_BASE * (adv === 'rest' ? FOCUS.rest.injury : f.injury * (adv === 'push' ? 1.3 : 1)) * (1 + s.fatigue / 50) * (s.intense > ACADEMY.INTENSE_STREAK ? 1.5 : 1) * injuryFac;
      if (R() < p) {
        s.injuryWeeks = Math.round(lerp(ACADEMY.INJURY_WEEKS[0], ACADEMY.INJURY_WEEKS[1], R()));
        report.injuries.push(s.id);
        events.push({ kind: 'student-injured', id: s.id, text: `${s.name} is out for a few weeks with an overuse injury.` });
      } else {
        const gap = clamp((s.potential - s.level) / ACADEMY.GAP_SCALE, 0, 1.2);
        const noise = 1 + (R() - 0.5) * 2 * ACADEMY.NOISE;
        const g = ACADEMY.BASE_GROWTH * gap * ageGrowth(s.age) * growthFac * f.growth * (s.morale / ACADEMY.MORALE_BASE)
          * coachFactor(ctx) * (1 - s.fatigue / 250) * noise
          * (adv === 'rest' ? FOCUS.rest.growth : adv === 'push' ? 1.15 : 1) * (1 + ACADEMY.ONE_ON_ONE * clamp(Number(ctx.oneOnOne?.[s.id]) || 0, 0, 1));
        s.level = r3(Math.min(s.potential, s.level + Math.max(0, g)));
        if (f.skill) for (const t of TRAITS) s.traits[t] = r2(s.traits[t] + (1 - s.traits[t]) * 0.01);
        report.growth.push({ id: s.id, words: g > ACADEMY.BASE_GROWTH * 1.2 ? 'flying' : g > ACADEMY.BASE_GROWTH * 0.6 ? 'improving' : 'slow' });
      }
    }
    s.ready = isReady(s, ctx.teamLevel);
    if (s.ready && !wasReady) { report.ready.push(s.id); events.push({ kind: 'student-ready', id: s.id, text: `${s.name} is ready to join your team.` }); }
  }
  // a new intake of (raw) applicants
  if (week - a.lastIntake >= ACADEMY.INTAKE_EVERY) {
    a.lastIntake = week;
    const n = Math.round(lerp(ACADEMY.INTAKE[0], ACADEMY.INTAKE[1], R()));
    for (let i = 0; i < n; i++) a.applicants.push(newStudent(R, a, week));
    while (a.applicants.length > ACADEMY.APPLICANTS_KEPT) a.applicants.shift();
    events.push({ kind: 'intake', count: n, text: `${n} young players have applied to the academy.` });
  }
  a.week = week;
  return { academy: a, events, cost: upkeepOf(a), report };
}

export const readyStudents = (academy, teamLevel = null) => academy.students.filter((s) => isReady(s, teamLevel)).map((s) => ({ id: s.id, name: s.name, age: Math.floor(s.age), level: s.level, style: s.style }));

// A ready student joins the player's team. Returns { ok, academy, player }
// (a player record for the Career world: name, gender, age, nation, level,
// potential, style, traits, fromAcademy).
export function graduate(academy, id, ctx = {}) {
  const a = clone(academy);
  const s = a.students.find((x) => x.id === id);
  if (!s) return fail('unknown', 'No such student.');
  if (!isReady(s, ctx.teamLevel)) return fail('not-ready', `${s.name} is not ready yet.`);
  a.students = a.students.filter((x) => x.id !== id);
  a.graduates.push({ id: s.id, name: s.name, week: a.week, level: s.level });
  a.reputation = clamp(a.reputation + ACADEMY.REPUTATION_PER_GRADUATE, 0, 100);
  const player = { name: s.name, gender: s.gender, age: Math.floor(s.age), nation: s.nation, level: r2(s.level), potential: s.potential, style: s.style, traits: { ...s.traits }, fromAcademy: true };
  return { ok: true, academy: a, player };
}


// The player coaching in person: a day of coaching adds growth (up to three
// days); the old flag (coach: true) still means one ordinary week of coaching.
function coachFactor(ctx) {
  if (Number.isFinite(ctx.coachDays)) return 1 + ACADEMY.COACH_DAY * clamp(ctx.coachDays, 0, ACADEMY.COACH_DAYS_MAX);
  return ctx.coach ? 1 + ACADEMY.COACH_BONUS : 1;
}

// What you see when a young player trials: your read of their ceiling (a
// great former player reads talent better; eye 0..1). Words, never numbers.
export function trialRead(academy, id, eye = 0.5, rng = null) {
  const a = clone(academy);
  const s = a.applicants.find((x) => x.id === id);
  if (!s) return fail('unknown', 'That applicant has gone elsewhere.');
  if (!s.read) {
    const R = toRng(rng);
    const guess = s.potential + (R() - 0.5) * 2 * (1 - clamp(eye, 0, 1)) * 1.4;
    const words = guess >= 6.5 ? 'a rare talent' : guess >= 5.5 ? 'a real prospect' : guess >= 4.6 ? 'a good club player one day' : 'limited, but keen';
    const weakWords = { bhErr: 'the backhand breaks down', fhErr: 'the forehand breaks down', lowErr: 'low balls cause errors', highErr: 'high balls cause errors', lobDefense: 'struggles against lobs', pace: 'slow around the court', stamina: 'tires late in games', nerves: 'nervous on big points' };
    s.read = { potential: words, weak: weakWords[s.weak] || null, style: s.style };
  }
  return { ok: true, academy: a, read: s.read };
}

// Advice to one student for the weeks ahead (one piece of advice at a time).
export function advise(academy, id, topic, week) {
  const a = clone(academy);
  const s = a.students.find((x) => x.id === id);
  const t = ACADEMY.ADVICE[topic];
  if (!s) return fail('unknown', 'No such student.');
  if (!t) return fail('topic', 'Choose a piece of advice.');
  if (s.advice && s.advice.until >= week && s.advice.given === week) return fail('once', `You have already talked to ${s.name} this week.`);
  s.advice = { topic, given: week, until: week + t.weeks };
  return { ok: true, academy: a };
}
export function enterJunior(academy, id, on = true) {
  const a = clone(academy);
  const s = a.students.find((x) => x.id === id);
  if (!s) return fail('unknown', 'No such student.');
  s.entered = !!on;
  return { ok: true, academy: a };
}
export const nextJunior = (a) => (a.juniorWeek ?? a.founded ?? 0) + ACADEMY.JUNIOR_EVERY;

// A junior event: entered students play a draw of 16 (simulated). Returns lines.
export function juniorEvent(academy, week, rng = null) {
  const a = clone(academy);
  const R = toRng(rng);
  const lines = [];
  const STAGES = ['first round', 'second round', 'quarter-final', 'semi-final', 'final', 'title'];
  for (const s of a.students.filter((x) => x.entered && x.injuryWeeks === 0)) {
    let round = 0;
    for (; round < 4; round++) {
      const opp = lerp(ACADEMY.JUNIOR_FIELD[0], ACADEMY.JUNIOR_FIELD[1], Math.pow(R(), 1 - round * 0.15));
      const p = 1 / (1 + Math.exp(-3 * (s.level + (s.morale - 60) / 200 - s.fatigue / 300 - opp)));
      if (R() >= p) break;
    }
    const stage = STAGES[round + (round === 4 ? 1 : 0)];
    const won = round === 4;
    s.morale = clamp(s.morale + (won ? 8 : round >= 2 ? 3 : -3), 0, 100);
    s.fatigue = clamp(s.fatigue + 10, 0, 100);
    a.reputation = clamp(a.reputation + (won ? 4 : round >= 3 ? 2 : round >= 2 ? 1 : 0), 0, 100);
    s.entered = false;
    lines.push({ id: s.id, name: s.name, stage, won, text: won ? `${s.name} won the junior event.` : `${s.name} went out in the ${stage}.` });
  }
  a.juniorWeek = week;
  a.results = [...(a.results || []), ...lines.map((l) => ({ ...l, week }))].slice(-20);
  return { academy: a, lines };
}

// A graduate placed with a club: the club pays a fee to the academy.
export function placeFee(level) {
  return Math.round(lerp(ACADEMY.PLACE_FEE[0], ACADEMY.PLACE_FEE[1], clamp((level - 4) / 2, 0, 1)) / 100) * 100;
}

// The academy as the player sees it: words for each student.
export function academyView(academy, teamLevel = null) {
  const a = academy;
  const word = (x, cuts, words) => words[cuts.findIndex((c) => x < c) === -1 ? words.length - 1 : cuts.findIndex((c) => x < c)];
  return {
    name: a.name, founded: !!a.founded, slots: a.slots, reputation: word(a.reputation, [10, 30, 60], ['unknown', 'getting noticed', 'respected', 'famous']),
    focus: a.focus, upkeep: upkeepOf(a), nextJunior: nextJunior(a), results: (a.results || []).slice(-6).reverse(), graduates: a.graduates.slice(-6).reverse(),
    facilities: Object.entries(ACADEMY.FACILITIES).map(([id, f]) => ({ id, name: f.name, level: a.facilities[id], max: f.costs.length, cost: f.costs[a.facilities[id]] ?? null })),
    students: a.students.map((s) => ({
      id: s.id, name: s.name, age: Math.floor(s.age), gender: s.gender, style: s.style, level: s.level,
      morale: word(s.morale, [35, 55, 75], ['low', 'flat', 'good', 'high']), fatigue: word(s.fatigue, [25, 50, 75], ['fresh', 'fine', 'tired', 'worn out']),
      injured: s.injuryWeeks > 0 ? s.injuryWeeks : 0, ready: isReady(s, teamLevel), read: s.read, entered: !!s.entered,
      advice: s.advice && s.advice.until >= a.week ? { topic: s.advice.topic, name: ACADEMY.ADVICE[s.advice.topic].name, given: s.advice.given } : null,
      weeks: s.weeks,
    })),
    applicants: a.applicants.map((s) => ({ id: s.id, name: s.name, age: Math.floor(s.age), gender: s.gender, style: s.style, level: s.level, read: s.read })),
    slot: a.slots < ACADEMY.MAX_SLOTS ? { cost: slotCost(a) } : null,
    advice: Object.entries(ACADEMY.ADVICE).map(([id, t]) => ({ id, name: t.name, text: t.text })),
    focusOptions: Object.entries(FOCUS).map(([id, f]) => ({ id, name: f.name, hints: focusHints(f) })),
  };
}
