// Career world: the synthetic pickleball world a career is played in, built
// from one seed when the career starts. Several hundred players of both
// genders from sixteen nations (invented names per region), clubs in three
// regional leagues of two divisions, club and national staff, agents,
// sponsors, the eight recognised opens and a few seasons of history.
// Pure data in, pure data out; the shared random and maths helpers of the
// career modules live here too.
import { seededRandom } from '../constants.js';
import { makeName, clubName, openName, sponsorName, agencyName, SPONSOR_CATEGORIES, placeName } from './names.js';

// ---------------------------------------------------------------- constants
export const WORLD = {
  PLAYERS_PER_NATION: 30,   // half men, half women
  LEVEL_MIN: 2.5,           // weakest generated player
  LEVEL_MAX: 7.5,           // strongest generated player
  LEVEL_FLOOR: 2.0,         // Career Level scale
  LEVEL_CEIL: 8.0,
  AGE_MIN: 18,              // youngest touring player
  AGE_MAX: 38,              // oldest generated player
  LEFTY_SHARE: 1 / 3,       // share of left-handers on tour (Owner: about a third)
  CLUBS_PER_DIVISION: 6,    // clubs in each league division
  SQUAD_MEN: 4,             // a squad starts with four men ...
  SQUAD_WOMEN: 4,           // ... and four women
  HISTORY_SEASONS: 4,       // seasons of past champions generated at the start (the season before the career is played out in full)
  LEVEL_NOISE: 0.12,        // spread around the stratified Level of each player
  NATION_STRENGTH: 0.35,    // how much a nation's depth shifts its players' Levels
  ANALYST_FROM_LEVEL: 5.0,  // players above this may employ a personal analyst
  ANALYST_SPREAD: 2.2,      // chance of an analyst rises over this many Levels
  ANALYST_MAX: 0.9,         // most likely an analyst ever is
};

// Inverse CDF of Levels on tour: [share of players at or below, Level].
const LEVEL_QUANTILES = [[0, 2.5], [0.15, 3.25], [0.29, 3.75], [0.43, 4.25], [0.57, 4.75], [0.74, 5.5], [0.89, 6.3], [0.975, 7.0], [1, 7.5]];

// Hidden per-player weaknesses, in the order they are stored (architecture §3.1).
export const TRAIT_KEYS = ['bhErr', 'fhErr', 'lowErr', 'highErr', 'lobDefense', 'pace', 'stamina', 'nerves'];
// For these traits a value below 1 is the weakness; for the rest it is above 1.
export const TRAIT_LOW_IS_WEAK = new Set(['pace', 'stamina']);
const TRAIT_NOISE = 0.05;        // everyday variation around 1
const TRAIT_WEAK = [1.18, 1.5];  // size of a real weakness (error multipliers)
const TRAIT_WEAK_LOW = [0.7, 0.86]; // size of a weakness where low is weak
const TRAIT_STRONG = [0.86, 0.94];  // a real strength (error multipliers)

export const STYLES = ['allround', 'banger', 'dinker', 'lobber', 'counter'];
export const STYLE_NAMES = { allround: 'All-rounder', banger: 'Banger', dinker: 'Dinker', lobber: 'Lobber', counter: 'Counterpuncher' };
// Style mix by Level band: low, middle and high Levels.
const STYLE_WEIGHTS = [
  { allround: 0.22, banger: 0.32, dinker: 0.12, lobber: 0.22, counter: 0.12 },
  { allround: 0.28, banger: 0.24, dinker: 0.2, lobber: 0.12, counter: 0.16 },
  { allround: 0.32, banger: 0.18, dinker: 0.26, lobber: 0.06, counter: 0.18 },
];
// Which weaknesses each style tends to carry (weights per trait).
const STYLE_WEAKNESS = {
  allround: { bhErr: 2, fhErr: 1, lowErr: 1, highErr: 1, lobDefense: 1, pace: 1, stamina: 1, nerves: 1 },
  banger: { bhErr: 1, fhErr: 0.5, lowErr: 3, highErr: 0.5, lobDefense: 1, pace: 0.3, stamina: 1, nerves: 1.5 },
  dinker: { bhErr: 1, fhErr: 1, lowErr: 0.3, highErr: 2, lobDefense: 1.5, pace: 2.5, stamina: 0.8, nerves: 0.8 },
  lobber: { bhErr: 1.5, fhErr: 1, lowErr: 1.5, highErr: 0.6, lobDefense: 0.3, pace: 2, stamina: 1, nerves: 1 },
  counter: { bhErr: 1, fhErr: 1, lowErr: 1.5, highErr: 1, lobDefense: 2.5, pace: 0.3, stamina: 1.5, nerves: 1 },
};

// Injuries (design §9.6): body regions and grades, and how often each occurs.
export const REGIONS = ['ankle', 'knee', 'calf', 'hamstring', 'achilles', 'back', 'shoulder', 'elbow', 'wrist', 'finger'];
export const REGION_WEIGHTS = [10, 9, 11, 9, 3, 9, 8, 9, 6, 4];
export const LEG_REGIONS = new Set(['ankle', 'knee', 'calf', 'hamstring', 'achilles']);
export const ARM_REGIONS = new Set(['shoulder', 'elbow', 'wrist', 'finger']);
export const GRADES = ['niggle', 'minor', 'moderate', 'severe'];
export const GRADE_WEIGHTS = [55, 25, 15, 5];
// Weeks out by grade [min, max]; niggles are played through.
export const INJURY_WEEKS = { niggle: [1, 2], minor: [1, 3], moderate: [3, 7], severe: [8, 20] };
// Grades that keep a computer player out of competition.
export const OUT_GRADES = new Set(['moderate', 'severe']);

export const GENDERS = ['m', 'f'];
export const normGender = (g) => (/^(f|w|female|woman)/i.test(String(g || '')) ? 'f' : 'm');

// Sixteen nations. names: which name regions their players come from.
// strength: depth of the nation's game (shifts Levels a little).
export const NATIONS = {
  USA: { name: 'United States', region: 'americas', strength: 0.3, colors: ['#1e3a8a', '#ffffff'], names: { anglo: 0.62, hispanic: 0.2, westafrican: 0.08, chinese: 0.05, southasian: 0.05 }, cities: ['Austin', 'Denver', 'Seattle', 'Phoenix', 'Tampa', 'Nashville', 'Portland', 'Boston', 'San Diego', 'Columbus'] },
  CAN: { name: 'Canada', region: 'americas', strength: 0.05, colors: ['#c8102e', '#ffffff'], names: { anglo: 0.6, french: 0.25, chinese: 0.08, southasian: 0.07 }, cities: ['Toronto', 'Vancouver', 'Montreal', 'Calgary', 'Ottawa'] },
  MEX: { name: 'Mexico', region: 'americas', strength: 0, colors: ['#006847', '#ffffff'], names: { hispanic: 1 }, cities: ['Monterrey', 'Guadalajara', 'Puebla', 'Cancun', 'Merida'] },
  BRA: { name: 'Brazil', region: 'americas', strength: 0.05, colors: ['#ffd23f', '#1e66f5'], names: { lusophone: 0.9, italian: 0.05, japanese: 0.05 }, cities: ['Recife', 'Curitiba', 'Fortaleza', 'Salvador', 'Florianopolis'] },
  GBR: { name: 'Great Britain', region: 'euroafrica', strength: 0.1, colors: ['#1c2433', '#e2432a'], names: { anglo: 0.8, southasian: 0.12, westafrican: 0.08 }, cities: ['Leeds', 'Bristol', 'Glasgow', 'Cardiff', 'Brighton'] },
  ESP: { name: 'Spain', region: 'euroafrica', strength: 0.2, colors: ['#c60b1e', '#ffc400'], names: { hispanic: 1 }, cities: ['Valencia', 'Bilbao', 'Malaga', 'Zaragoza', 'Seville'] },
  FRA: { name: 'France', region: 'euroafrica', strength: 0.05, colors: ['#1e66f5', '#ffffff'], names: { french: 0.85, westafrican: 0.1, hispanic: 0.05 }, cities: ['Lyon', 'Nantes', 'Bordeaux', 'Lille', 'Nice'] },
  GER: { name: 'Germany', region: 'euroafrica', strength: 0.05, colors: ['#111111', '#ffffff'], names: { german: 0.9, italian: 0.05, nordic: 0.05 }, cities: ['Hamburg', 'Cologne', 'Leipzig', 'Dresden', 'Bremen'] },
  ITA: { name: 'Italy', region: 'euroafrica', strength: 0, colors: ['#0b4ea2', '#ffffff'], names: { italian: 1 }, cities: ['Turin', 'Bologna', 'Verona', 'Bari', 'Genoa'] },
  SWE: { name: 'Sweden', region: 'euroafrica', strength: -0.05, colors: ['#006aa7', '#fecc02'], names: { nordic: 0.9, german: 0.1 }, cities: ['Gothenburg', 'Malmo', 'Uppsala', 'Lund', 'Orebro'] },
  NGA: { name: 'Nigeria', region: 'euroafrica', strength: -0.1, colors: ['#008751', '#ffffff'], names: { westafrican: 1 }, cities: ['Lagos', 'Abuja', 'Ibadan', 'Enugu', 'Kano'] },
  IND: { name: 'India', region: 'asiapacific', strength: 0.1, colors: ['#ff9933', '#1c2433'], names: { southasian: 1 }, cities: ['Pune', 'Chennai', 'Kochi', 'Jaipur', 'Hyderabad'] },
  JPN: { name: 'Japan', region: 'asiapacific', strength: 0.05, colors: ['#ffffff', '#bc002d'], names: { japanese: 1 }, cities: ['Osaka', 'Fukuoka', 'Sapporo', 'Kobe', 'Sendai'] },
  SGP: { name: 'Singapore', region: 'asiapacific', strength: 0, colors: ['#ef3340', '#ffffff'], names: { chinese: 0.6, malay: 0.2, southasian: 0.15, anglo: 0.05 }, cities: ['Tampines', 'Jurong', 'Bishan', 'Bedok', 'Woodlands'] },
  AUS: { name: 'Australia', region: 'asiapacific', strength: 0.15, colors: ['#ffcd00', '#00843d'], names: { anglo: 0.75, italian: 0.08, chinese: 0.08, southasian: 0.04, hispanic: 0.05 }, cities: ['Brisbane', 'Perth', 'Adelaide', 'Hobart', 'Geelong'] },
  PHI: { name: 'Philippines', region: 'asiapacific', strength: -0.05, colors: ['#0038a8', '#fcd116'], names: { filipino: 1 }, cities: ['Cebu', 'Davao', 'Manila', 'Iloilo', 'Baguio'] },
};
export const NATION_CODES = Object.keys(NATIONS);

// Leagues are regional (there is no domestic layer). Clubs per nation in each.
export const LEAGUE_REGIONS = {
  americas: { name: 'Americas Pickleball League', clubs: { USA: 5, CAN: 3, MEX: 2, BRA: 2 } },
  euroafrica: { name: 'Euro-Africa Pickleball League', clubs: { GBR: 2, ESP: 2, FRA: 2, GER: 2, ITA: 2, SWE: 1, NGA: 1 } },
  asiapacific: { name: 'Asia-Pacific Pickleball League', clubs: { IND: 3, JPN: 3, SGP: 2, AUS: 2, PHI: 2 } },
};
export const DIVISION_NAMES = ['Premier', 'Challenger'];

// Skin tone index (0 light .. 5 dark, as src/looks.js SKIN_TONES) by name region.
const SKIN_BY_REGION = {
  anglo: [0.3, 0.35, 0.2, 0.1, 0.03, 0.02], hispanic: [0.1, 0.3, 0.35, 0.2, 0.05, 0], lusophone: [0.1, 0.2, 0.3, 0.2, 0.15, 0.05],
  french: [0.3, 0.35, 0.2, 0.1, 0.03, 0.02], german: [0.45, 0.4, 0.1, 0.05, 0, 0], italian: [0.2, 0.45, 0.3, 0.05, 0, 0],
  nordic: [0.6, 0.35, 0.05, 0, 0, 0], westafrican: [0, 0, 0, 0.1, 0.4, 0.5], southasian: [0, 0.05, 0.3, 0.4, 0.2, 0.05],
  japanese: [0.3, 0.5, 0.2, 0, 0, 0], chinese: [0.3, 0.5, 0.2, 0, 0, 0], malay: [0, 0.1, 0.4, 0.4, 0.1, 0], filipino: [0, 0.15, 0.45, 0.35, 0.05, 0],
};
// Hair colours (as src/looks.js HAIR_COLORS) and their weights by name region.
const HAIR_COLORS = ['#0f0c0a', '#2b1d14', '#5a3a22', '#8a5a2b', '#c8a060', '#e8d08a', '#9b9b9b', '#b8452a'];
const HAIR_BY_REGION = {
  dark: [0.55, 0.35, 0.1, 0, 0, 0, 0, 0],
  mixed: [0.15, 0.3, 0.25, 0.12, 0.08, 0.05, 0, 0.05],
  fair: [0.02, 0.12, 0.22, 0.2, 0.2, 0.2, 0, 0.04],
};
const HAIR_TYPE = { anglo: 'mixed', french: 'mixed', german: 'fair', nordic: 'fair', italian: 'mixed', hispanic: 'dark', lusophone: 'dark' };
const GREY_FROM_AGE = 33;   // players from this age may show grey hair
const GREY_CHANCE = 0.25;   // chance of grey hair at that age
const KIT_COLORS = ['#e2432a', '#ff8c42', '#ffd23f', '#3b8f5a', '#14a39a', '#1e66f5', '#6b4bd8', '#ff6b9a', '#ffffff', '#1c2433', '#111111', '#7a1e2c'];
const PADDLE_COLORS = ['#d9f23a', '#ff5a36', '#2c8ff0', '#ff2d55', '#58e1ff', '#d4af37', '#7c4dff', '#1b1f24'];
const GLASSES_CHANCE = 0.08;

// Club venues: 3D arena looks from src/arenas.js and their light.
const CLUB_VENUES = [
  { look: 'club', light: 'indoor' }, { look: 'club', light: 'indoor' }, { look: 'park', light: 'day' },
  { look: 'harbor', light: 'sunset' }, { look: 'night', light: 'night' }, { look: 'beach', light: 'noon' },
];
// Management styles of club managers (selection and injured players).
export const MANAGER_STYLES = ['cautious', 'balanced', 'win-now'];
const CLUB_ROLES = ['owner', 'manager', 'coach', 'analyst', 'physio', 'referee'];
const NATIONAL_ROLES = ['chair', 'selector', 'selector', 'coach', 'analyst', 'physio'];
const STAFF_AGE = [30, 66];   // age range of club and national staff
const AGENTS_PER_TIER = 3;
export const AGENT_TIER_IDS = ['basic', 'standard', 'elite'];
const AGENT_STYLES = ['steady', 'hustler', 'mentor'];
const SPONSOR_COUNT = 18;
const JOURNALISTS = 3;

// Pay per week by division for club contracts, scaled by Level.
export const CLUB_PAY = {
  base: [520, 180],     // Premier, Challenger: weekly pay at the division's typical Level
  perLevel: [380, 160], // extra per Level above that
  typical: [5.6, 4.2],  // the typical Level in each division
  min: [260, 90],       // floor
};

// The eight recognised opens: invented names, host nations and 3D looks.
const OPEN_LOOKS = [
  { look: 'harbor', light: 'sunset' }, { look: 'beach', light: 'noon' }, { look: 'park', light: 'day' }, { look: 'night', light: 'night' },
  { look: 'club', light: 'indoor' }, { look: 'harbor', light: 'evening' }, { look: 'beach', light: 'day' }, { look: 'stadium', light: 'evening' },
];
const OPEN_HOSTS = ['USA', 'AUS', 'ESP', 'SGP', 'GBR', 'BRA', 'IND', 'USA'];

// ---------------------------------------------------------------- helpers
// FNV-1a over the parts: stable seeds for every random stream.
export function hash32(...parts) {
  let h = 0x811c9dc5;
  const s = parts.join('|');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
// A fresh seeded stream for one purpose (seed + names of the purpose).
export const rngFor = (seed, ...parts) => seededRandom(hash32(seed, ...parts));
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const round2 = (v) => Math.round(v * 100) / 100;
export const round1 = (v) => Math.round(v * 10) / 10;
export const pick = (rng, list) => list[Math.floor(rng() * list.length) % list.length];
export const between = (rng, a, b) => a + (b - a) * rng();
export function gauss(rng) {
  let u = 0;
  while (u === 0) u = rng();
  return clamp(Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng()), -3, 3);
}
// entries: object { key: weight } or array of weights (returns index)
export function pickWeighted(rng, entries) {
  const list = Array.isArray(entries) ? entries.map((w, i) => [i, w]) : Object.entries(entries);
  const total = list.reduce((s, [, w]) => s + Math.max(0, w), 0);
  let r = rng() * total;
  for (const [k, w] of list) {
    r -= Math.max(0, w);
    if (r < 0) return k;
  }
  return list[list.length - 1][0];
}
export function shuffle(rng, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export const sigmoid = (x) => 1 / (1 + Math.exp(-x));
export const sum = (list) => list.reduce((s, v) => s + v, 0);

function levelAt(u) {
  for (let i = 1; i < LEVEL_QUANTILES.length; i++) {
    const [q1, l1] = LEVEL_QUANTILES[i], [q0, l0] = LEVEL_QUANTILES[i - 1];
    if (u <= q1) return l0 + ((u - q0) / (q1 - q0 || 1)) * (l1 - l0);
  }
  return WORLD.LEVEL_MAX;
}

// ---------------------------------------------------------------- traits, styles, looks
export function traitsOf(p) {
  const t = {};
  TRAIT_KEYS.forEach((k, i) => { t[k] = p.traits?.[i] ?? 1; });
  return t;
}

export function makeTraits(rng, style, level) {
  const t = TRAIT_KEYS.map(() => round2(1 + gauss(rng) * TRAIT_NOISE));
  // weaker players carry more real weaknesses
  const count = level < 4 ? 2 + (rng() < 0.4 ? 1 : 0) : level < 5.5 ? 1 + (rng() < 0.5 ? 1 : 0) : 1 + (rng() < 0.25 ? 1 : 0);
  const weights = { ...STYLE_WEAKNESS[style] };
  for (let n = 0; n < count; n++) {
    const k = pickWeighted(rng, weights);
    delete weights[k];
    const i = TRAIT_KEYS.indexOf(k);
    t[i] = round2(TRAIT_LOW_IS_WEAK.has(k) ? between(rng, ...TRAIT_WEAK_LOW) : between(rng, ...TRAIT_WEAK));
  }
  // and many have one clear strength
  if (rng() < 0.6) {
    const k = pickWeighted(rng, weights);
    const i = TRAIT_KEYS.indexOf(k);
    t[i] = round2(TRAIT_LOW_IS_WEAK.has(k) ? 2 - between(rng, ...TRAIT_STRONG) : between(rng, ...TRAIT_STRONG));
  }
  return t;
}

function styleFor(rng, level) {
  const band = level < 3.75 ? 0 : level < 5.5 ? 1 : 2;
  return pickWeighted(rng, STYLE_WEIGHTS[band]);
}

// The look of a world player (fields src/looks.js kitFromLook reads). It is
// rebuilt from the world seed and the player's id, so it is not stored.
export function lookOf(world, p) {
  if (p.look) return p.look;
  const r = rngFor(world.seed, 'look', p.id);
  const origin = p.origin || 'anglo';
  const skin = pickWeighted(r, SKIN_BY_REGION[origin] || SKIN_BY_REGION.anglo);
  let hairColor = HAIR_COLORS[pickWeighted(r, HAIR_BY_REGION[HAIR_TYPE[origin] || 'dark'])];
  if (p.age >= GREY_FROM_AGE && r() < GREY_CHANCE) hairColor = HAIR_COLORS[6];
  const hair = p.gender === 'f' ? pickWeighted(r, { ponytail: 0.6, bun: 0.25, short: 0.15 }) : (r() < 0.05 ? 'ponytail' : 'short');
  const build = p.style === 'banger' ? pickWeighted(r, { strong: 0.5, athletic: 0.4, slim: 0.1 })
    : p.style === 'dinker' ? pickWeighted(r, { slim: 0.35, athletic: 0.55, strong: 0.1 }) : pickWeighted(r, { slim: 0.25, athletic: 0.55, strong: 0.2 });
  const height = pickWeighted(r, p.gender === 'f' ? { short: 0.35, medium: 0.45, tall: 0.2 } : { short: 0.2, medium: 0.45, tall: 0.35 });
  const top = pick(r, KIT_COLORS);
  let shorts = pick(r, KIT_COLORS);
  if (shorts === top) shorts = top === '#1c2433' ? '#ffffff' : '#1c2433';
  return {
    skin, hair, hairColor, headwear: pickWeighted(r, { cap: 0.4, visor: 0.35, none: 0.25 }), glasses: r() < GLASSES_CHANCE,
    top, shorts, shoes: r() < 0.6 ? '#f4f4f0' : pick(r, KIT_COLORS), paddle: pick(r, PADDLE_COLORS),
    build, height, hand: p.hand, lefty: p.hand === 'left',
  };
}

export function divisionOfLevel(level) {
  for (let i = DIVISIONS.length - 1; i >= 0; i--) if (!DIVISIONS[i].byPoints && level >= DIVISIONS[i].min) return DIVISIONS[i];
  return DIVISIONS[0];
}

// Amateur divisions are entered by Career Level; Pro is entered on Tour Points.
export const DIVISIONS = [
  { id: 'd30', name: '3.0', min: 0, tier: 1 },
  { id: 'd35', name: '3.5', min: 3.25, tier: 2 },
  { id: 'd40', name: '4.0', min: 3.75, tier: 3 },
  { id: 'd45', name: '4.5', min: 4.25, tier: 4 },
  { id: 'd50', name: '5.0', min: 4.75, tier: 5 },
  { id: 'pro', name: 'Pro', min: 5.0, tier: 6, byPoints: true },
];
export const DIVISION_BY_ID = Object.fromEntries(DIVISIONS.map((d) => [d.id, d]));

export function weeklyPay(level, division) {
  const d = division || 0;
  return Math.max(CLUB_PAY.min[d], Math.round(CLUB_PAY.base[d] + (level - CLUB_PAY.typical[d]) * CLUB_PAY.perLevel[d]));
}

export const analystChance = (level) => clamp((level - WORLD.ANALYST_FROM_LEVEL) / WORLD.ANALYST_SPREAD, 0, WORLD.ANALYST_MAX);

// ---------------------------------------------------------------- generation
function newPlayer(world, r, { nation, gender, level, age, taken }) {
  const N = NATIONS[nation];
  const origin = pickWeighted(r, N.names);
  const style = styleFor(r, level);
  const id = `p${world.nextId++}`;
  // young players have room to grow; veterans are at or past their best
  const room = age <= 23 ? between(r, 0.3, 1.6) * (24 - age) / 5 : age <= 28 ? between(r, 0, 0.45) : 0;
  return {
    id, name: makeName(r, origin, gender, taken), gender, nation, origin, age,
    level: round2(level), potential: round2(clamp(level + room, level, WORLD.LEVEL_CEIL - 0.3)),
    style, hand: r() < WORLD.LEFTY_SHARE ? 'left' : 'right', traits: makeTraits(r, style, level),
    club: null, contract: null, form: 0, fatigue: 0, injuries: [],
    analyst: r() < analystChance(level),
    titles: 0, finals: 0, wins: 0, losses: 0, prize: 0, caps: 0,
  };
}

function newPerson(world, r, { nation, role, club = null, tier = null, taken, gender: g = null }) {
  const N = NATIONS[nation];
  const origin = pickWeighted(r, N.names);
  const gender = g || (r() < 0.5 ? 'f' : 'm');
  return {
    id: `q${world.nextId++}`, name: makeName(r, origin, gender, taken), gender, nation, role, club, tier,
    age: Math.round(between(r, ...STAFF_AGE)),
    // character, used by selection, relationships and the tone of their story cards
    strict: round2(r()), favour: round2(r()), warmth: round2(r()), skill: round2(0.3 + 0.7 * r()),
  };
}

// Ages that fit a Level: top players are mostly in their prime.
function ageFor(r, level) {
  const prime = level >= 5.5;
  if (prime) return Math.round(clamp(27 + gauss(r) * 4, 20, WORLD.AGE_MAX));
  return Math.round(clamp(WORLD.AGE_MIN + Math.pow(r(), 1.2) * (WORLD.AGE_MAX - WORLD.AGE_MIN), WORLD.AGE_MIN, WORLD.AGE_MAX));
}

export function generateWorld(seed) {
  const r = rngFor(seed, 'world');
  const world = {
    v: 1, seed, nextId: 1,
    players: {}, people: {}, clubs: {}, leagues: {}, nations: {}, opens: [], sponsors: {}, agents: [],
    journalists: [], history: { seasons: [], records: {} },
  };
  const names = new Set();
  const places = new Set();

  // players: stratified Levels per nation and gender so every nation has depth
  for (const code of NATION_CODES) {
    const N = NATIONS[code];
    world.nations[code] = { code, squads: {}, cup: { played: 0, won: 0 } };
    for (const gender of GENDERS) {
      const count = WORLD.PLAYERS_PER_NATION / 2;
      const order = shuffle(r, [...Array(count).keys()]);
      for (let i = 0; i < count; i++) {
        const u = (order[i] + r()) / count;
        const level = clamp(levelAt(u) + N.strength * WORLD.NATION_STRENGTH + gauss(r) * WORLD.LEVEL_NOISE, WORLD.LEVEL_MIN, WORLD.LEVEL_MAX);
        const p = newPlayer(world, r, { nation: code, gender, level, age: ageFor(r, level), taken: names });
        world.players[p.id] = p;
      }
    }
    // the national set-up: committee, coach, analyst, physio
    world.nations[code].staff = {};
    NATIONAL_ROLES.forEach((role, i) => {
      const q = newPerson(world, r, { nation: code, role: role === 'chair' || role === 'selector' ? 'committee' : `national-${role}`, taken: names });
      world.people[q.id] = q;
      world.nations[code].staff[i === 2 ? 'selector2' : role] = q.id;
    });
  }

  // leagues, divisions and clubs
  for (const [region, L] of Object.entries(LEAGUE_REGIONS)) {
    const league = { id: region, name: L.name, region, divisions: [] };
    const hosts = [];
    for (const [code, n] of Object.entries(L.clubs)) for (let i = 0; i < n; i++) hosts.push(code);
    const order = shuffle(r, hosts);
    DIVISION_NAMES.forEach((divName, d) => {
      const div = { id: `${region}-${d}`, name: divName, tier: d, clubs: [] };
      for (let i = 0; i < WORLD.CLUBS_PER_DIVISION; i++) {
        const nation = order[d * WORLD.CLUBS_PER_DIVISION + i];
        const nm = clubName(r, places);
        const id = `c${world.nextId++}`;
        const top = pick(r, KIT_COLORS);
        let shorts = pick(r, KIT_COLORS);
        if (shorts === top) shorts = '#1c2433';
        const club = {
          id, name: nm.name, short: nm.short, nation, city: pick(r, NATIONS[nation].cities), league: region, division: d,
          colors: [top, shorts], venue: pick(r, CLUB_VENUES), staff: {}, squad: [],
          style: pick(r, MANAGER_STYLES), prestige: round2(between(r, 0.3, 1) * (d === 0 ? 1 : 0.6)),
          budget: Math.round((d === 0 ? 60000 : 25000) * between(r, 0.8, 1.3)),
          titles: 0,
        };
        for (const role of CLUB_ROLES) {
          const q = newPerson(world, r, { nation, role, club: id, taken: names });
          world.people[q.id] = q;
          club.staff[role] = q.id;
        }
        world.clubs[id] = club;
        div.clubs.push(id);
      }
      league.divisions.push(div);
    });
    world.leagues[region] = league;
  }

  // squads: each league signs mostly from its own region, best players to Premier
  for (const gender of GENDERS) {
    const need = gender === 'm' ? WORLD.SQUAD_MEN : WORLD.SQUAD_WOMEN;
    const taken = new Set();
    for (const league of Object.values(world.leagues)) {
      const pool = Object.values(world.players)
        .filter((p) => p.gender === gender && NATIONS[p.nation].region === league.region)
        .sort((a, b) => b.level - a.level || (a.id < b.id ? -1 : 1));
      league.divisions.forEach((div, d) => {
        const n = div.clubs.length * need;
        const slice = pool.filter((p) => !taken.has(p.id)).slice(0, n);
        // snake draft with a little noise so clubs differ
        const ranked = slice.map((p) => ({ p, k: p.level + gauss(r) * 0.15 })).sort((a, b) => b.k - a.k);
        ranked.forEach(({ p }, i) => {
          const lap = Math.floor(i / div.clubs.length);
          const pos = i % div.clubs.length;
          const club = world.clubs[div.clubs[lap % 2 ? div.clubs.length - 1 - pos : pos]];
          club.squad.push(p.id);
          p.club = club.id;
          p.contract = { pay: weeklyPay(p.level, d), until: 1 + Math.floor(r() * 3) };
          taken.add(p.id);
        });
      });
    }
  }

  // the eight recognised opens (the same each season, like a real tour)
  OPEN_HOSTS.forEach((nation, i) => {
    world.opens.push({ key: `o${i + 1}`, name: openName(r, places), nation, city: pick(r, NATIONS[nation].cities), ...OPEN_LOOKS[i] });
  });
  world.finals = { key: 'tf', name: `${placeName(r, places)} Tour Finals`, nation: 'SGP', city: 'Bishan', look: 'stadium', light: 'night' };
  world.cupName = 'Nations Cup';

  // agents: three per tier, named, each with a style that colours their advice
  for (const tier of AGENT_TIER_IDS) {
    for (let i = 0; i < AGENTS_PER_TIER; i++) {
      const q = newPerson(world, r, { nation: pick(r, NATION_CODES), role: 'agent', tier, taken: names });
      q.style = AGENT_STYLES[i % AGENT_STYLES.length];
      q.agency = agencyName(r, q.name);
      world.people[q.id] = q;
      world.agents.push(q.id);
    }
  }

  // sponsors: invented brands in each category
  const brands = new Set();
  const cats = Object.keys(SPONSOR_CATEGORIES);
  for (let i = 0; i < SPONSOR_COUNT; i++) {
    const category = cats[i % cats.length];
    const id = `s${world.nextId++}`;
    world.sponsors[id] = {
      id, name: sponsorName(r, category, brands), category, gear: SPONSOR_CATEGORIES[category].gear,
      tier: 1 + Math.floor(r() * 3), strict: round2(r()),
    };
  }

  for (let i = 0; i < JOURNALISTS; i++) {
    const q = newPerson(world, r, { nation: pick(r, NATION_CODES), role: 'media', taken: names });
    world.people[q.id] = q;
    world.journalists.push(q.id);
  }

  makeHistory(world, r);
  return world;
}

// Past champions for the opens, the leagues and the Nations Cup, so the world
// has a story before the career begins. Title counts on players match it.
function makeHistory(world, r) {
  const players = Object.values(world.players);
  const top = (gender) => players.filter((p) => p.gender === gender).sort((a, b) => b.level - a.level).slice(0, 24);
  const champion = (list) => {
    const w = list.map((p) => Math.pow(p.level - 4, 4) * (p.age >= 24 ? 1 : 0.4));
    return list[pickWeighted(r, w)];
  };
  for (let s = -WORLD.HISTORY_SEASONS; s <= -1; s++) {
    const season = { season: s, opens: {}, finals: {}, leagues: {}, cup: null };
    for (const o of world.opens) {
      const ms = champion(top('m')), ws = champion(top('f'));
      ms.titles++; ws.titles++;
      season.opens[o.key] = { ms: ms.id, ws: ws.id };
    }
    const fm = champion(top('m')), fw = champion(top('f'));
    fm.titles++; fw.titles++;
    season.finals = { ms: fm.id, ws: fw.id };
    for (const league of Object.values(world.leagues)) {
      const clubs = league.divisions[0].clubs;
      const c = world.clubs[clubs[pickWeighted(r, clubs.map((id) => world.clubs[id].prestige + 0.2))]];
      c.titles++;
      season.leagues[league.id] = c.id;
    }
    const cup = NATION_CODES[pickWeighted(r, NATION_CODES.map((c) => 1 + NATIONS[c].strength * 6))];
    world.nations[cup].cup.won++;
    season.cup = cup;
    world.history.seasons.push(season);
  }
  updateRecords(world);
}

// Records: most titles among active players, most league titles, most cups.
export function updateRecords(world) {
  const players = Object.values(world.players);
  const best = (list, key) => list.reduce((a, b) => ((b[key] || 0) > (a?.[key] || 0) ? b : a), null);
  const mostTitles = best(players, 'titles');
  const club = best(Object.values(world.clubs), 'titles');
  const nation = Object.entries(world.nations).reduce((a, [code, n]) => (n.cup.won > (a?.won || 0) ? { code, won: n.cup.won } : a), null);
  world.history.records = {
    mostTitles: mostTitles ? { id: mostTitles.id, name: mostTitles.name, n: mostTitles.titles } : null,
    mostLeagueTitles: club ? { id: club.id, name: club.name, n: club.titles } : null,
    mostCups: nation ? { code: nation.code, name: NATIONS[nation.code].name, n: nation.won } : null,
  };
}

// Career progression (2026-12-12): academy mates and local players are real world players, and the people of
// the story (coaches, a job's manager, family) are world people, so they can turn up again later in the career.
export function makePlayer(world, r, { nation, gender, level, age }) {
  const p = newPlayer(world, r, { nation, gender, level, age, taken: null });
  world.players[p.id] = p;
  return p;
}
export function makePerson(world, r, { nation, role, gender = null, age = null }) {
  const q = newPerson(world, r, { nation, role, taken: null, gender });
  if (age) q.age = age;
  world.people[q.id] = q;
  return q;
}

// A replacement youngster for a player who retires (same nation and gender).
export function newYouth(world, r, nation, gender, taken) {
  const level = clamp(2.6 + Math.pow(r(), 1.6) * 2.4, WORLD.LEVEL_MIN, 5.4);
  const age = Math.round(between(r, WORLD.AGE_MIN, 21));
  const p = newPlayer(world, r, { nation, gender, level, age, taken });
  // youngsters arrive with a little more room to grow than the starting tour
  p.potential = round2(clamp(p.potential + between(r, 0, 0.8), p.level, WORLD.LEVEL_CEIL - 0.2));
  world.players[p.id] = p;
  return p;
}

export const activePlayers = (world) => Object.values(world.players);
export const nationName = (code) => NATIONS[code]?.name || code;

// Name of a player or person, also after they retire.
export function nameOf(world, id) {
  return world.players[id]?.name || world.people[id]?.name || world.alumni?.[id]?.name || '';
}

// ---------------------------------------------------------------- the world week and season
export const NPC = {
  FATIGUE_RECOVERY: 0.55,   // share of a computer player's fatigue gone after a week
  FORM_DECAY: 0.8,          // form drifts back toward 0 by this factor each week
  TRAIN_INJURY: 0.0035,     // weekly chance of a knock in training
  YOUTH_WEEKLY: 0.006,      // share of the gap to potential a young player closes each week
  YOUTH_AGE: 24,            // up to this age players improve through the season
  LEVEL_FLOOR: 2.0,         // lowest Level a computer player can fall to
  LEVEL_TOP: 7.8,           // highest Level a computer player can reach
  // season change by age: [age up to, share of the gap to potential closed (min, max), flat change (min, max)]
  AGE_CURVE: [[21, 0.25, 0.45, 0, 0], [25, 0.2, 0.4, 0, 0], [29, 0.1, 0.3, -0.03, 0.05], [32, 0, 0, -0.12, 0], [35, 0, 0, -0.25, -0.08], [99, 0, 0, -0.4, -0.15]],
  RETIRE_BY_AGE: { 33: 0.05, 34: 0.1, 35: 0.18, 36: 0.28, 37: 0.4 }, // chance of retiring at the end of a season
  RETIRE_OLD: 0.6,          // chance from 38 on
  RETIRE_LOW_LEVEL: 0.08,   // extra chance for players under Level 3.5 aged 30 or more
  SEVERE_CAREER_END: 0.25,  // chance a severe injury at 33 or older ends a career
};

function injuryWeeks(r, grade) {
  const [a, b] = INJURY_WEEKS[grade];
  return a + Math.floor(r() * (b - a + 1));
}

// A new injury on a computer player. Not public until a forfeit, a withdrawal
// or the media make it known.
export function addInjury(p, r, region, grade, week) {
  p.injuries.push({ region, grade, weeks: injuryWeeks(r, grade), public: false, how: null, since: week });
}
export const isOut = (p) => (p.injuries || []).some((i) => OUT_GRADES.has(i.grade));

// One week passes for every computer player: rest, healing, knocks, growth.
export function npcWeek(world, r, week) {
  for (const p of Object.values(world.players)) {
    p.fatigue = round2(p.fatigue * (1 - NPC.FATIGUE_RECOVERY));
    p.form = round2(p.form * NPC.FORM_DECAY);
    for (const i of p.injuries) i.weeks--;
    p.injuries = p.injuries.filter((i) => i.weeks > 0);
    const age = Math.max(0, p.age - 30) * 0.1;
    if (r() < NPC.TRAIN_INJURY * (1 + age)) {
      addInjury(p, r, REGIONS[pickWeighted(r, REGION_WEIGHTS)], GRADES[pickWeighted(r, GRADE_WEIGHTS)], week);
    }
    if (p.age <= NPC.YOUTH_AGE && p.level < p.potential) p.level = round2(p.level + (p.potential - p.level) * NPC.YOUTH_WEEKLY);
  }
}

// The end of a season: everyone a year older, Levels move with age, some
// retire and young players take their places. Returns who retired and joined.
export function seasonTurn(world, r, season) {
  const retired = [], joined = [];
  const taken = new Set([...Object.values(world.players).map((p) => p.name), ...Object.values(world.people).map((q) => q.name)]);
  for (const p of Object.values(world.players)) {
    p.age++;
    const row = NPC.AGE_CURVE.find(([upTo]) => p.age <= upTo);
    const [, g0, g1, f0, f1] = row;
    const gap = Math.max(0, p.potential - p.level);
    p.level = round2(clamp(p.level + gap * between(r, g0, g1) + between(r, f0, f1), NPC.LEVEL_FLOOR, NPC.LEVEL_TOP));
    if (p.age <= 25) p.potential = round2(clamp(p.potential + gauss(r) * 0.15, p.level, NPC.LEVEL_TOP));
    else p.potential = round2(Math.max(p.level, p.potential - 0.05));
    let chance = p.age >= 38 ? NPC.RETIRE_OLD : NPC.RETIRE_BY_AGE[p.age] || 0;
    if (p.age >= 30 && p.level < 3.5) chance += NPC.RETIRE_LOW_LEVEL;
    if (p.age >= 33 && p.injuries.some((i) => i.grade === 'severe')) chance += NPC.SEVERE_CAREER_END;
    if (r() < chance) retired.push(p);
  }
  world.alumni = world.alumni || {};
  for (const p of retired) {
    world.alumni[p.id] = { name: p.name, nation: p.nation, gender: p.gender, titles: p.titles, season };
    if (p.club && world.clubs[p.club]) world.clubs[p.club].squad = world.clubs[p.club].squad.filter((id) => id !== p.id);
    delete world.players[p.id];
    joined.push(newYouth(world, r, p.nation, p.gender, taken));
  }
  updateRecords(world);
  return { retired, joined };
}
