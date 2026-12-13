// Career staff: the personal team the athlete hires with Career money and the
// club staff who come with the club. Each role has one clear effect (design
// table 9.3). A hiring market of named computer characters, quality tiers,
// wages, contracts, renewals, and staff who quit when the relationship has
// clearly gone bad (a trend of causes, never at random). Club owner and
// manager are club roles: they decide selection and have the final say.
import { seededRandom } from '../constants.js';
import { makePerson } from './people.js';
import { CAUSES, freshRel, trendStep, recordOf } from './relationships.js';

export const STAFF_ROLES = ['coach', 'technical', 'strength', 'analyst', 'physio', 'massage', 'nutritionist', 'psychologist'];
export const CLUB_ROLES = ['owner', 'manager'];

// One clear effect per role, as the player reads it.
export const ROLE_INFO = {
  coach: { name: 'Head coach', effect: 'Bigger training gains; builds the pre-match plan.' },
  technical: { name: 'Technical trainer', effect: 'Improves specific shots.' },
  strength: { name: 'Strength and conditioning trainer', effect: 'Raises stamina and power over the season.' },
  analyst: { name: 'Analyst', effect: 'Scouting report and game plan built from recorded match data.' },
  physio: { name: 'Physio', effect: 'Faster injury recovery; issues the fitness certificate.' },
  massage: { name: 'Massage therapist', effect: 'Faster fatigue recovery between matches.' },
  nutritionist: { name: 'Nutritionist', effect: 'Food-plan hints; better results from food.' },
  psychologist: { name: 'Sports psychologist', effect: 'Recovers form after losses and break-ups.' },
  owner: { name: 'Club owner', effect: 'Contracts and the final say.', club: true },
  manager: { name: 'Manager', effect: 'Selection and the final say on an injured player.', club: true },
};

// Quality tiers: skill range, base weekly wage (Career money) and the Career
// Level from which such staff will work with the player.
export const STAFF_TIERS = [
  { tier: 1, name: 'Local', skill: [0.2, 0.38], wage: 60, minLevel: 2.0 },
  { tier: 2, name: 'Club', skill: [0.4, 0.58], wage: 150, minLevel: 3.0 },
  { tier: 3, name: 'Tour', skill: [0.6, 0.8], wage: 360, minLevel: 4.25 },
  { tier: 4, name: 'Elite', skill: [0.82, 0.97], wage: 800, minLevel: 5.5 },
];

// Wage multiplier by role.
export const ROLE_WAGE = { coach: 1.3, technical: 1, strength: 1, analyst: 1, physio: 1.15, massage: 0.7, nutritionist: 0.8, psychologist: 1.1 };

export const STAFF = {
  MARKET_PER_ROLE: 2, // candidates per role at tiers the player's Level attracts
  STRETCH: 1, // extra candidates per role one tier above that (dearer)
  MARKET_REFRESH: 4, // weeks before the hiring market changes
  CONTRACTS: [12, 26, 52], // contract lengths offered (weeks)
  DEFAULT_CONTRACT: 26, // when none is chosen
  SIGN_WEEKS: 1, // weeks of wages paid up front on signing
  SEVERANCE_SHARE: 0.5, // share of the remaining wages paid when releasing early ...
  SEVERANCE_WEEKS: 4, // ... capped at this many weeks of wages
  NOTICE_WEEKS: 2, // a contract ending is announced this many weeks ahead
  QUIT_AT: -40, // a member quits when the relationship is at or below this ...
  QUIT_TREND: -0.5, // ... and the trend is still falling at least this fast
  RENEW_AT: -10, // below this a member will not renew
  RAISE: 0.08, // wage rise a happy member asks for on renewal
  HAPPY_AT: 30, // relationship counted as happy
  ASSESSMENT_FEE: 150, // a one-off physio assessment when there is no physio on staff
  VISITING_SKILL: 0.5, // skill of the physio who does a booked assessment
  LOCAL_SHARE: 0.6, // share of candidates from the player's own nation
  NATIONS: ['USA', 'CAN', 'MEX', 'BRA', 'GBR', 'ESP', 'FRA', 'GER', 'ITA', 'SWE', 'NGA', 'IND', 'JPN', 'SGP', 'AUS', 'PHI'], // where candidates come from
  SHOTS: ['serve', 'drive', 'drop', 'dink', 'lob', 'volley', 'smash'], // a technical trainer's possible specialties
  SPECIALTIES: 3, // shots a technical trainer specialises in
  // effect sizes per unit of skill (0..1)
  EFFECT: { coach: 0.4, technical: 0.6, strength: 0.45, massage: 0.4, nutrition: 0.45, psych: 1, physioStage: 0.25, massageStage: 0.15, strengthStage: 0.2, allStages: 0.08 },
};
export const ASSESSMENT_FEE = STAFF.ASSESSMENT_FEE;

const toRng = (r) => (typeof r === 'function' ? r : seededRandom(Number.isFinite(r) ? r : 1));
const clone = (o) => JSON.parse(JSON.stringify(o));
const r2 = (x) => Math.round(x * 100) / 100;
const round10 = (x) => Math.round(x / 10) * 10;
const fail = (reason, message) => ({ ok: false, reason, message });

export function freshStaff() {
  return { v: 1, nextId: 1, week: 0, personal: {}, club: {}, market: [], marketWeek: null, history: [] };
}

// The tier a skill belongs to.
export const tierOf = (skill) => STAFF_TIERS.reduce((t, x) => (skill >= x.skill[0] - 0.02 ? x.tier : t), 1);

// The best member doing a role (personal or club staff), or null.
export function staffOn(staff, role) {
  const a = staff?.personal?.[role] || null;
  const b = staff?.club?.[role] || null;
  if (!a) return b;
  if (!b) return a;
  return a.skill >= b.skill ? a : b;
}

// What the staff do for the athlete, as multipliers and skills.
export function staffEffects(staff) {
  const s = (role) => staffOn(staff, role)?.skill || 0;
  const E = STAFF.EFFECT;
  const nut = s('nutritionist');
  return {
    roles: STAFF_ROLES.filter((r) => staffOn(staff, r)),
    trainGain: r2(1 + E.coach * s('coach')),
    plan: s('coach'),
    shotGain: r2(1 + E.technical * s('technical')),
    shotFocus: staffOn(staff, 'technical')?.specialties || [],
    conditioning: r2(1 + E.strength * s('strength')),
    analyst: s('analyst'),
    physio: s('physio'),
    massage: s('massage'),
    fatigueRecovery: r2(1 + E.massage * s('massage')),
    nutrition: r2(1 + E.nutrition * nut),
    nutritionist: nut > 0,
    psych: r2(1 + E.psych * s('psychologist')),
    stageSpeed: {
      1: r2(E.physioStage * s('physio') + E.allStages * nut),
      2: r2(E.physioStage * s('physio') + E.massageStage * s('massage') + E.allStages * nut),
      3: r2(E.strengthStage * s('strength') + E.allStages * nut),
      4: r2(E.allStages * nut),
      5: r2(E.allStages * nut),
      6: 0,
    },
  };
}

function newMember(R, staff, role, tierInfo, ctx) {
  const local = R() < STAFF.LOCAL_SHARE;
  const nation = local && ctx.nation ? ctx.nation : STAFF.NATIONS[Math.floor(R() * STAFF.NATIONS.length) % STAFF.NATIONS.length];
  const who = makePerson(R, { role: 'staff', nation });
  const [lo, hi] = tierInfo.skill;
  const skill = r2(lo + (hi - lo) * R());
  const m = {
    id: `st${staff.nextId++}`, name: who.name, gender: who.gender, nation, age: who.age, role,
    tier: tierInfo.tier, tierName: tierInfo.name, skill,
    wage: round10(tierInfo.wage * ROLE_WAGE[role] * (0.85 + 0.3 * (skill - lo) / Math.max(0.01, hi - lo))),
    contracts: STAFF.CONTRACTS.slice(), traits: { patience: r2(R()), demanding: r2(R()) },
    specialties: null, from: 'market',
  };
  if (role === 'technical') {
    const pool = STAFF.SHOTS.slice();
    const pick = [];
    while (pick.length < STAFF.SPECIALTIES) pick.push(pool.splice(Math.floor(R() * pool.length) % pool.length, 1)[0]);
    m.specialties = pick;
  }
  return m;
}

// Refreshes the hiring market when it is due (or ctx.force). Candidates are
// named computer characters at tiers the player's Career Level attracts, plus
// one dearer candidate a tier above. ctx: { week, level, nation, force }.
// Returns { staff }.
export function staffMarket(staff, ctx = {}, rng = null) {
  const s = clone(staff);
  const R = toRng(rng);
  const week = Number.isFinite(ctx.week) ? ctx.week : s.week;
  if (!ctx.force && s.marketWeek !== null && week - s.marketWeek < STAFF.MARKET_REFRESH && s.market.length) return { staff: s };
  const level = Number.isFinite(ctx.level) ? ctx.level : 2.5;
  const open = STAFF_TIERS.filter((t) => t.minLevel <= level);
  const top = open[open.length - 1] || STAFF_TIERS[0];
  const stretch = STAFF_TIERS.find((t) => t.tier === top.tier + 1) || null;
  s.market = [];
  for (const role of STAFF_ROLES) {
    for (let i = 0; i < STAFF.MARKET_PER_ROLE; i++) {
      // mostly the best tier on offer, sometimes one below
      const t = open.length > 1 && R() < 0.35 ? open[open.length - 2] : top;
      s.market.push(newMember(R, s, role, t, ctx));
    }
    if (stretch) for (let i = 0; i < STAFF.STRETCH; i++) s.market.push(newMember(R, s, role, stretch, ctx));
  }
  s.marketWeek = week;
  return { staff: s };
}

// Hire a candidate from the market. ctx: { week, money, contract (weeks) }.
// Returns { ok, staff, cost, member } or an error.
export function hire(staff, candidateId, ctx = {}) {
  const s = clone(staff);
  const c = s.market.find((m) => m.id === candidateId);
  if (!c) return fail('unknown', 'That person is no longer available.');
  if (s.personal[c.role]) return fail('role-filled', `You already have a ${ROLE_INFO[c.role].name.toLowerCase()}. Release them first.`);
  const cost = c.wage * STAFF.SIGN_WEEKS;
  if (Number.isFinite(ctx.money) && ctx.money < cost) return fail('money', `Signing ${c.name} costs ${cost} up front; you have ${ctx.money}.`);
  const weeks = STAFF.CONTRACTS.includes(ctx.contract) ? ctx.contract : STAFF.DEFAULT_CONTRACT;
  const week = Number.isFinite(ctx.week) ? ctx.week : s.week;
  const member = { ...c, contract: { weeks, left: weeks }, signedWeek: week, rel: freshRel(), from: 'personal' };
  delete member.contracts;
  s.personal[c.role] = member;
  s.market = s.market.filter((m) => m.id !== candidateId);
  return { ok: true, staff: s, cost, member: clone(member) };
}

// Release a personal staff member early (severance is part of the remaining
// wages). Returns { ok, staff, cost }.
export function release(staff, role, ctx = {}) {
  const s = clone(staff);
  const m = s.personal[role];
  if (!m) return fail('none', 'Nobody holds that role on your personal team.');
  const cost = Math.round(m.wage * Math.min(m.contract.left * STAFF.SEVERANCE_SHARE, STAFF.SEVERANCE_WEEKS));
  s.history.push({ id: m.id, name: m.name, role, from: m.signedWeek, to: Number.isFinite(ctx.week) ? ctx.week : s.week, how: 'released' });
  delete s.personal[role];
  return { ok: true, staff: s, cost };
}

// Renew a contract. A member who is unhappy refuses; a happy one asks for a rise.
export function renew(staff, role, weeks = STAFF.DEFAULT_CONTRACT) {
  const s = clone(staff);
  const m = s.personal[role];
  if (!m) return fail('none', 'Nobody holds that role on your personal team.');
  if (m.rel.value < STAFF.RENEW_AT) return { ...fail('refused', `${m.name} does not want to stay.`), causes: recordOf(m.rel) };
  const raise = m.rel.value >= STAFF.HAPPY_AT ? STAFF.RAISE : STAFF.RAISE / 2;
  m.wage = Math.max(m.wage + 10, round10(m.wage * (1 + raise)));
  m.contract = { weeks, left: weeks };
  return { ok: true, staff: s, wage: m.wage };
}

// Club staff arrive with a club. members: the club's people (Career world
// shape: { id, name, role, skill, gender, nation, age }) with roles coach,
// analyst, physio, manager, owner (others are ignored). Returns { staff }.
export function setClubStaff(staff, members = []) {
  const s = clone(staff);
  s.club = {};
  for (const p of members || []) {
    const role = p.role;
    if (!STAFF_ROLES.includes(role) && !CLUB_ROLES.includes(role)) continue;
    const skill = r2(Number.isFinite(p.skill) ? p.skill : 0.45);
    s.club[role] = {
      id: p.id, name: p.name, gender: p.gender || null, nation: p.nation || null, age: p.age || null, role,
      tier: tierOf(skill), tierName: STAFF_TIERS[tierOf(skill) - 1].name, skill, wage: 0,
      contract: null, specialties: role === 'technical' ? STAFF.SHOTS.slice(0, STAFF.SPECIALTIES) : null,
      rel: freshRel(), from: 'club',
    };
  }
  return { staff: s };
}

// Typical club staff for a club without its own list (coach and physio
// always; an analyst at higher levels). club: { id, level, nation }.
export function clubStaffFor(club = {}, rng = null) {
  const R = toRng(rng);
  const level = Number.isFinite(club.level) ? club.level : 4;
  const tierInfo = STAFF_TIERS.filter((t) => t.minLevel <= level - 0.5).pop() || STAFF_TIERS[0];
  const tmp = { nextId: 1 };
  const roles = ['coach', 'physio', ...(level >= 4.5 ? ['analyst'] : [])];
  return roles.map((role) => {
    const m = newMember(R, tmp, role, tierInfo, { nation: club.nation });
    return { id: `${club.id || 'club'}-${role}`, name: m.name, gender: m.gender, nation: m.nation, age: m.age, role, skill: m.skill };
  });
}

function pushStaffCause(m, kind, week) {
  const c = CAUSES[kind];
  if (!c) return;
  m.rel.pending = (m.rel.pending || 0) + c.w;
  m.rel.causes.push({ week, kind, w: c.w, text: c.text });
  while (m.rel.causes.length > 24) m.rel.causes.shift();
}

// Add a cause to whoever holds a role (personal first). Returns { staff }.
export function staffCause(staff, role, kind, week = null) {
  const s = clone(staff);
  const m = s.personal[role] || s.club[role];
  if (m) pushStaffCause(m, kind, week ?? s.week);
  return { staff: s };
}

// One week: wages, causes (from relationships.peopleWeek staffCauses and the
// world, e.g. ignored advice), contracts, and quitting on a clear bad trend.
// ctx: { week, paid (false if wages could not be paid), causes: [{ role, kind }],
// level, nation }. Returns { staff, wages, events }.
export function staffWeek(staff, ctx = {}, rng = null) {
  let s = clone(staff);
  const week = Number.isFinite(ctx.week) ? ctx.week : s.week + 1;
  const events = [];
  let wages = 0;
  for (const c of ctx.causes || []) {
    const m = s.personal[c.role] || s.club[c.role];
    if (m) pushStaffCause(m, c.kind, week);
  }
  for (const role of Object.keys(s.personal)) {
    const m = s.personal[role];
    wages += m.wage;
    if (ctx.paid === false) pushStaffCause(m, 'unpaid', week);
  }
  for (const layer of ['personal', 'club']) {
    for (const role of Object.keys(s[layer])) {
      const m = s[layer][role];
      const res = trendStep(m.rel);
      m.rel = res.rel;
      if (layer !== 'personal') continue;
      if (m.rel.value <= STAFF.QUIT_AT && m.rel.trend <= STAFF.QUIT_TREND) {
        events.push({ kind: 'quit', role, id: m.id, name: m.name, text: `${m.name} has quit.`, causes: recordOf(m.rel) });
        s.history.push({ id: m.id, name: m.name, role, from: m.signedWeek, to: week, how: 'quit' });
        delete s.personal[role];
        continue;
      }
      m.contract.left--;
      if (m.contract.left === STAFF.NOTICE_WEEKS) events.push({ kind: 'contract-ending', role, id: m.id, name: m.name, willRenew: m.rel.value >= STAFF.RENEW_AT, text: `${m.name}'s contract ends in ${STAFF.NOTICE_WEEKS} weeks.` });
      if (m.contract.left <= 0) {
        events.push({ kind: 'left', role, id: m.id, name: m.name, text: `${m.name}'s contract has ended.` });
        s.history.push({ id: m.id, name: m.name, role, from: m.signedWeek, to: week, how: 'contract ended' });
        delete s.personal[role];
      }
    }
  }
  s.week = week;
  if (rng) s = staffMarket(s, { week, level: ctx.level, nation: ctx.nation }, rng).staff;
  return { staff: s, wages, events };
}

// What the player can see about the team (names, roles, tiers, contract weeks).
export function staffView(staff) {
  const one = (m) => (m ? { id: m.id, name: m.name, role: m.role, roleName: ROLE_INFO[m.role].name, tier: m.tierName, wage: m.wage, weeksLeft: m.contract?.left ?? null, from: m.from, mood: m.rel.level, effect: ROLE_INFO[m.role].effect } : null);
  return {
    personal: STAFF_ROLES.map((r) => one(staff.personal[r])).filter(Boolean),
    club: [...STAFF_ROLES, ...CLUB_ROLES].map((r) => one(staff.club[r])).filter(Boolean),
    wages: Object.values(staff.personal).reduce((t, m) => t + m.wage, 0),
  };
}
