// Small helpers shared by the Social modules (crews, follow, invites):
// seeded random from text, Level rounding and text cleaning. Pure, DOM-free.
import { seededRandom } from '../constants.js';

export const LADDERS = ['singles', 'doubles', 'mixed'];
export const LEVEL_MIN = 2;
export const LEVEL_MAX = 8;

// FNV-1a: a stable 32-bit number from any text, used to seed random streams.
export function hash32(text) {
  const s = String(text);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// A seeded random stream named by its parts, e.g. rngFor('sim', eventId, 2).
export const rngFor = (...parts) => seededRandom(hash32(parts.join(':')) || 1);

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const round2 = (x) => Math.round(x * 100) / 100;
export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// Levels are 2.00 to 8.00 with two decimals; anything else becomes the fallback.
export function cleanLevel(v, fallback) {
  const n = Number(v);
  return v !== null && v !== '' && Number.isFinite(n) ? round2(clamp(n, LEVEL_MIN, LEVEL_MAX)) : fallback;
}

export const cleanName = (s, n = 18) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9 .'&-]/g, '').replace(/\s+/g, ' ').trim().slice(0, n).trim();
export const cleanTag = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

// pick one item of a list with a random stream
export const pickOne = (list, rng) => list[Math.floor(rng() * list.length) % list.length];
