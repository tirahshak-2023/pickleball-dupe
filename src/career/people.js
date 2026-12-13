// Career people: the cast of an athlete's life — teammates, management,
// coaches and staff, friends, rivals and partners. A person is a plain,
// JSON-safe record with a few traits fixed for life; relationships.js keeps
// how each one feels about the player and why. The world's own people (club
// squads, managers, tour players) keep their world ids; people made here get
// ids starting with "lf" so they never clash with world ids. Names come from
// the Career world's invented-name generator (src/career/names.js).
import { seededRandom } from '../constants.js';
import { makeName as worldName, REGIONS as NAME_REGIONS } from './names.js';

export const PEOPLE = {
  ADULT_AGE: 18, // nightlife and romance only ever involve adults
  SQUAD_MEN: 4, // a club squad starts with four men ...
  SQUAD_WOMEN: 4, // ... and four women
  MAX_PEOPLE: 400, // remembered people; the oldest passing contacts are forgotten first
  PLAYER_AGE: [19, 36], // age range of generated adult players
  STAFF_AGE: [27, 64], // age range of generated coaches and staff
  CONTACT_AGE: [21, 55], // age range of generated friends and contacts
  ID_PREFIX: 'lf', // ids of people created by Career life modules
};

// Share of computer-run adults drawn to either gender, and to their own.
const PEOPLE_INTEREST = { any: 0.1, same: 0.08 };

// Every role a person can hold in the player's life.
export const ROLES = ['teammate', 'manager', 'owner', 'coach', 'staff', 'friend', 'rival', 'contact', 'family', 'former', 'student', 'investor', 'journalist'];

// Nation code -> name origins (weights), matching the Career world's nations.
// Unknown nations fall back to the first origin the name generator knows.
const NATION_ORIGINS = {
  USA: { anglo: 0.62, hispanic: 0.2, westafrican: 0.08, chinese: 0.05, southasian: 0.05 },
  CAN: { anglo: 0.6, french: 0.25, chinese: 0.08, southasian: 0.07 },
  MEX: { hispanic: 1 }, BRA: { lusophone: 0.9, italian: 0.05, japanese: 0.05 },
  GBR: { anglo: 0.8, southasian: 0.12, westafrican: 0.08 }, ESP: { hispanic: 1 },
  FRA: { french: 0.85, westafrican: 0.1, hispanic: 0.05 }, GER: { german: 0.9, italian: 0.05, nordic: 0.05 },
  ITA: { italian: 1 }, SWE: { nordic: 0.9, german: 0.1 }, NGA: { westafrican: 1 }, IND: { southasian: 1 },
  JPN: { japanese: 1 }, SGP: { chinese: 0.6, malay: 0.2, southasian: 0.15, anglo: 0.05 },
  AUS: { anglo: 0.75, italian: 0.08, chinese: 0.08, southasian: 0.04, hispanic: 0.05 }, PHI: { filipino: 1 },
};

// Personality traits (0..1 each). They colour story cards and how fast a
// person warms up or cools down; they never decide anything at random.
export const TRAITS = ['warmth', 'temper', 'loyalty', 'ambition', 'humour'];

const toRng = (r) => (typeof r === 'function' ? r : seededRandom(Number.isFinite(r) ? r : 1));
const clone = (o) => JSON.parse(JSON.stringify(o));
const r2 = (x) => Math.round(x * 100) / 100;
const between = (rng, a, b) => a + (b - a) * rng();

function pickWeighted(rng, weights) {
  const entries = Object.entries(weights);
  let total = 0;
  for (const [, w] of entries) total += Math.max(0, w);
  let x = rng() * total;
  for (const [k, w] of entries) {
    x -= Math.max(0, w);
    if (x < 0) return k;
  }
  return entries[entries.length - 1][0];
}

// The name origin for a nation (a key of the world's name regions).
export function originOf(nation, rng) {
  const weights = NATION_ORIGINS[String(nation || '').toUpperCase()] || null;
  const keys = Object.keys(NAME_REGIONS);
  if (!weights) return keys.includes('anglo') ? 'anglo' : keys[0];
  const origin = rng ? pickWeighted(rng, weights) : Object.keys(weights)[0];
  return keys.includes(origin) ? origin : keys[0];
}

// An invented full name for a nation and gender ('f' or 'm').
export function makeName(rng, { gender = 'f', nation = 'USA', taken = null } = {}) {
  const R = toRng(rng);
  return worldName(R, originOf(nation, R), gender === 'm' ? 'm' : 'f', taken);
}

// A person record (not yet added to a people slice).
// opts: { id, name, gender, age, nation, role, club, plays, level, style, computer }
export function makePerson(rng, opts = {}) {
  const R = toRng(rng);
  const gender = opts.gender === 'm' || opts.gender === 'f' ? opts.gender : (R() < 0.5 ? 'f' : 'm');
  const nation = opts.nation || 'USA';
  const role = ROLES.includes(opts.role) ? opts.role : 'contact';
  const range = role === 'coach' || role === 'staff' || role === 'manager' || role === 'owner' ? PEOPLE.STAFF_AGE
    : role === 'teammate' || role === 'rival' ? PEOPLE.PLAYER_AGE : PEOPLE.CONTACT_AGE;
  const age = Number.isFinite(opts.age) ? opts.age : Math.round(between(R, range[0], range[1]));
  const traits = {};
  for (const t of TRAITS) traits[t] = r2(R());
  // who they could be drawn to (never shown as a stat): most one gender, some either
  const u = R();
  const other = gender === 'f' ? 'm' : 'f';
  const interestedIn = u < PEOPLE_INTEREST.any ? 'any' : u < PEOPLE_INTEREST.any + PEOPLE_INTEREST.same ? gender : other;
  return {
    id: opts.id || null,
    name: opts.name || makeName(R, { gender, nation }),
    gender, age, nation, role,
    club: opts.club ?? null,
    plays: opts.plays ?? (role === 'teammate' || role === 'rival'),
    level: Number.isFinite(opts.level) ? opts.level : null,
    style: opts.style || null,
    computer: opts.computer !== false, // every person is computer-run in this build
    single: opts.single ?? true,
    interestedIn,
    traits,
    since: Number.isFinite(opts.since) ? opts.since : 0,
  };
}

// A new, empty people slice. relationships.js fills rel, romance, rivals,
// team, cards and recent; people.js owns list and nextId.
export function freshPeople() {
  return {
    v: 1,
    nextId: 1,
    week: 0,
    clubId: null,
    list: [],
    rel: {},
    romance: { status: 'single', partnerId: null, since: null, dates: 0, lastTogether: null, history: [], nextCard: 0, nextSign: 0 },
    rivals: {},
    team: { value: 0, trend: 0, hist: [], pending: 0, causes: [] },
    cards: [],
    nextCard: 1,
    nextMentor: 0,
    recent: [],
  };
}

// Adds a person (or updates the one with the same id). Returns { people, id }.
export function addPerson(people, person) {
  const p = clone(people);
  const id = upsert(p, person);
  return { people: p, id };
}

function upsert(p, person) {
  const id = person.id || `${PEOPLE.ID_PREFIX}${p.nextId++}`;
  const at = p.list.findIndex((x) => x.id === id);
  if (at >= 0) {
    const keep = p.list[at];
    p.list[at] = { ...keep, ...stripNulls(person), id, traits: keep.traits || person.traits };
  } else {
    p.list.push({ ...person, id });
  }
  prune(p);
  return id;
}

function stripNulls(o) {
  const out = {};
  for (const [k, v] of Object.entries(o)) if (v !== null && v !== undefined) out[k] = v;
  return out;
}

// Forget the oldest passing contacts when the cast grows too big: never a
// teammate, a partner, a rival with history or anyone with real feelings.
function prune(p) {
  if (p.list.length <= PEOPLE.MAX_PEOPLE) return;
  const keep = new Set([p.romance?.partnerId].filter(Boolean));
  const forgettable = p.list
    .filter((x) => (x.role === 'contact' || x.role === 'former') && !keep.has(x.id) && Math.abs(p.rel[x.id]?.value || 0) < 5 && !p.rivals[x.id])
    .sort((a, b) => (a.since || 0) - (b.since || 0));
  while (p.list.length > PEOPLE.MAX_PEOPLE && forgettable.length) {
    const gone = forgettable.shift();
    p.list = p.list.filter((x) => x.id !== gone.id);
    delete p.rel[gone.id];
  }
}

// A generated squad: four men and four women by default.
// opts: { clubId, nation, level, men, women, week }
export function makeSquad(rng, opts = {}) {
  const R = toRng(rng);
  const out = [];
  const taken = new Set();
  const add = (gender) => {
    const lv = Number.isFinite(opts.level) ? Math.max(2, Math.min(8, opts.level + (R() - 0.5) * 0.8)) : null;
    out.push(makePerson(R, {
      role: 'teammate', gender, nation: opts.nation, club: opts.clubId ?? null, plays: true,
      level: lv === null ? null : r2(lv), name: makeName(R, { gender, nation: opts.nation, taken }), since: opts.week || 0,
    }));
  };
  for (let i = 0; i < (opts.men ?? PEOPLE.SQUAD_MEN); i++) add('m');
  for (let i = 0; i < (opts.women ?? PEOPLE.SQUAD_WOMEN); i++) add('f');
  return out;
}

// The player joins a club: its squad become teammates, old teammates become
// former teammates (feelings are kept), and management are added.
// club: { clubId, squad: [person], manager: person, owner: person, nation, level, week }
// A missing squad is generated. Returns { people }.
export function setClub(people, club = {}, rng = null) {
  const p = clone(people);
  const R = toRng(rng);
  const clubId = club.clubId ?? club.id ?? null;
  for (const x of p.list) {
    if ((x.role === 'teammate' || x.role === 'manager' || x.role === 'owner') && x.club !== clubId) {
      x.formerClub = x.club;
      x.role = 'former';
    }
  }
  p.clubId = clubId;
  if (clubId === null) return { people: p };
  const squad = Array.isArray(club.squad) && club.squad.length ? club.squad
    : makeSquad(R, { clubId, nation: club.nation, level: club.level, week: club.week });
  for (const s of squad) {
    const base = s.traits ? s : makePerson(R, { ...s, role: 'teammate', club: clubId });
    upsert(p, { ...base, role: 'teammate', club: clubId, plays: true });
  }
  for (const role of ['manager', 'owner']) {
    const m = club[role];
    if (!m) continue;
    const base = m.traits ? m : makePerson(R, { ...m, role, club: clubId });
    upsert(p, { ...base, role, club: clubId, plays: false });
  }
  return { people: p };
}

// ---------------------------------------------------------------- lookups
export const person = (people, id) => people.list.find((x) => x.id === id) || null;
export const byRole = (people, role) => people.list.filter((x) => x.role === role);
export const teammates = (people) => people.list.filter((x) => x.role === 'teammate' && x.club === people.clubId);
export const management = (people) => people.list.filter((x) => (x.role === 'manager' || x.role === 'owner') && x.club === people.clubId);
export const nameOf = (people, id) => person(people, id)?.name || 'someone';
