// Seeded randomness and calendar keys for the meta-game (Level, chests,
// quests, season, store). Pure: every function takes its inputs (a seed, a
// `now` in milliseconds) and never reads the clock or Math.random(), so the
// same save and the same inputs always give the same outcome.
import { seededRandom } from '../constants.js';
import { SEASON } from './economy.js';

export { seededRandom };

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
// Hour (UTC) when the day, the week and the season roll over: the same moment
// for every player, so daily deals and daily quests are the same for everyone.
const RESET_HOUR_UTC = 0;

// FNV-1a: a stable 32-bit hash of a string (seeds from names and dates).
export function hash(str) {
  let h = 2166136261;
  const s = String(str);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// A generator seeded from any mix of strings and numbers.
export const rngFor = (...parts) => seededRandom(hash(parts.join(':')));
// A fresh 32-bit seed drawn from a generator (stored in saves as a number).
export const nextSeed = (rng) => Math.floor(rng() * 4294967296) >>> 0;
// Whole number lo..hi, both included.
export const randInt = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
export const pickOne = (rng, list) => list[Math.floor(rng() * list.length)];

// entries: [[value, weight], ...]; weights need not add up to anything.
export function pickWeighted(rng, entries) {
  let total = 0;
  for (const [, w] of entries) total += Math.max(0, w);
  let x = rng() * total;
  for (const [v, w] of entries) {
    x -= Math.max(0, w);
    if (x < 0) return v;
  }
  return entries[entries.length - 1][0];
}

// A shuffled copy (Fisher-Yates).
export function shuffle(rng, list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ------------------------------------------------------------ calendar keys
// Days since 1970-01-01 (UTC), counted from the daily reset hour.
export const dayIndex = (now) => Math.floor((Number(now) - RESET_HOUR_UTC * HOUR_MS) / DAY_MS);
const pad = (n, w = 2) => String(n).padStart(w, '0');
const ymd = (day) => {
  const d = new Date(day * DAY_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
};

// 'YYYY-MM-DD' of the game day that `now` falls in. (The last answer is
// remembered: callers ask for the same day many times in a row.)
let lastDay = null, lastDayKey = '';
export function dayKey(now) {
  const i = dayIndex(now);
  if (i === lastDay) return lastDayKey;
  const { y, m, d } = ymd(i);
  lastDay = i;
  lastDayKey = `${y}-${pad(m)}-${pad(d)}`;
  return lastDayKey;
}

// Weeks start on Monday (1970-01-01 was a Thursday, so Monday is day index -3).
export const weekIndex = (now) => Math.floor((dayIndex(now) + 3) / 7);

// ISO week 'YYYY-Www' of the game day that `now` falls in (last answer remembered).
let lastWeek = null, lastWeekKey = '';
export function weekKey(now) {
  const wi = weekIndex(now);
  if (wi === lastWeek) return lastWeekKey;
  const thursday = wi * 7; // the Thursday of this Monday-start week
  const { y } = ymd(thursday);
  const jan1 = Math.floor(Date.UTC(y, 0, 1) / DAY_MS);
  lastWeek = wi;
  lastWeekKey = `${y}-W${pad(Math.floor((thursday - jan1) / 7) + 1)}`;
  return lastWeekKey;
}

// Seasons have a fixed length counted from a fixed first day (SEASON in economy.js).
const seasonStartDay = () => Math.floor(Date.UTC(SEASON.anchor[0], SEASON.anchor[1] - 1, SEASON.anchor[2]) / DAY_MS);
export const seasonIndex = (now) => Math.floor((dayIndex(now) - seasonStartDay()) / SEASON.days) + 1;
export const seasonKey = (now) => `S${seasonIndex(now)}`;

// When a season starts and ends (ms, end exclusive), for countdowns and reports.
export function seasonBounds(index) {
  const start = (seasonStartDay() + (index - 1) * SEASON.days) * DAY_MS + RESET_HOUR_UTC * HOUR_MS;
  return { start, end: start + SEASON.days * DAY_MS };
}

// Milliseconds until the next daily / weekly reset (UI countdowns).
export const msToNextDay = (now) => (dayIndex(now) + 1) * DAY_MS + RESET_HOUR_UTC * HOUR_MS - Number(now);
export const msToNextWeek = (now) => ((weekIndex(now) + 1) * 7 - 3) * DAY_MS + RESET_HOUR_UTC * HOUR_MS - Number(now);

export { DAY_MS, HOUR_MS };
