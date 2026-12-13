// Profile cards: what another player sees of you once they follow you and
// you accept (character, Level per ladder, rank title, chests and Crew), plus
// friend codes and a plain-words summary of a character's look. Pure, DOM-free.
import { LADDERS, cleanLevel, clamp } from './util.js';
import { fallbackRank } from './progression.js';

const HEX = /^#[0-9a-f]{6}$/i;

// Named palettes (the same swatches the character creator offers), so a look
// can be described in words: "Medium skin, short dark brown hair, red top".
export const SKIN_TONES = ['#f3cfb3', '#e2b08a', '#c98e66', '#a86d4a', '#7f4d31', '#5b3522'];
export const SKIN_NAMES = ['Fair', 'Light', 'Medium', 'Tan', 'Brown', 'Deep'];
const COLOUR_NAMES = [
  ['#0f0c0a', 'black'], ['#2b1d14', 'dark brown'], ['#5a3a22', 'brown'], ['#8a5a2b', 'light brown'], ['#c8a060', 'dark blond'],
  ['#e8d08a', 'blond'], ['#9b9b9b', 'grey'], ['#b8452a', 'red'], ['#e2432a', 'red'], ['#ff8c42', 'orange'], ['#ffd23f', 'yellow'],
  ['#3b8f5a', 'green'], ['#14a39a', 'teal'], ['#1e66f5', 'blue'], ['#6b4bd8', 'purple'], ['#ff6b9a', 'pink'], ['#ffffff', 'white'],
  ['#1c2433', 'navy'], ['#111111', 'black'], ['#7a1e2c', 'maroon'], ['#20262e', 'charcoal'], ['#f4f4f0', 'white'], ['#d9f23a', 'lime'],
];
export const STYLE_NAMES = { allround: 'All-rounder', banger: 'Banger', dinker: 'Dinker', lobber: 'Lobber', counter: 'Counterpuncher' };
export const STYLES = Object.keys(STYLE_NAMES);
const BUILDS = ['slim', 'athletic', 'strong'];
const HEIGHTS = ['short', 'medium', 'tall'];
const HEADWEAR = ['cap', 'visor', 'none'];

// The code a player gives a friend, derived from the id so it never changes.
export const friendCode = (id) => 'P-' + String(id).replace(/^p/, '').slice(0, 6).toUpperCase();

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export function colourName(hex) {
  if (!HEX.test(String(hex || ''))) return '';
  const [r, g, b] = rgb(hex);
  let best = COLOUR_NAMES[0], bestD = Infinity;
  for (const c of COLOUR_NAMES) {
    const [x, y, z] = rgb(c[0]);
    const d = (r - x) ** 2 + (g - y) ** 2 + (b - z) ** 2;
    if (d < bestD) { bestD = d; best = c; }
  }
  return best[1];
}

// A JSON-safe look with only known fields (the 3D character builder reads these).
export function cleanLook(look) {
  if (!look || typeof look !== 'object') return null;
  const hex = (v, d) => (HEX.test(String(v || '')) ? String(v).toLowerCase() : d);
  const pickIn = (v, list, d) => (list.includes(v) ? v : d);
  const skin = Number.isFinite(Number(look.skin)) ? clamp(Math.round(Number(look.skin)), 0, SKIN_TONES.length - 1) : 2;
  return {
    skin,
    hair: /^[a-z]{2,12}$/.test(String(look.hair || '')) ? look.hair : 'short',
    hairColor: hex(look.hairColor, '#2b1d14'),
    top: hex(look.top, '#e2432a'),
    shorts: hex(look.shorts, '#1c2433'),
    shoes: hex(look.shoes, '#f4f4f0'),
    paddle: hex(look.paddle, '#d9f23a'),
    build: pickIn(look.build, BUILDS, 'athletic'),
    height: pickIn(look.height, HEIGHTS, 'medium'),
    hand: look.hand === 'left' ? 'left' : 'right',
    headwear: pickIn(look.headwear, HEADWEAR, look.hair === 'ponytail' ? 'visor' : 'cap'),
  };
}

export function lookSummary(look) {
  const l = cleanLook(look);
  if (!l) return '';
  const hair = l.hair === 'ponytail' ? `${colourName(l.hairColor)} ponytail` : `${l.hair} ${colourName(l.hairColor)} hair`;
  return `${SKIN_NAMES[l.skin]} skin, ${hair}, ${colourName(l.top)} top and ${colourName(l.shorts)} shorts, ${l.build}, ${l.hand}-handed`;
}

export const cleanLevels = (levels, fallback) => Object.fromEntries(LADDERS.map((k) => [k, cleanLevel(levels?.[k], fallback?.[k] ?? 2.5)]));

// The best of a player's three Levels: what directories and join gates use.
export function topLevel(levels) {
  let best = { ladder: 'singles', level: cleanLevel(levels?.singles, 2.5) };
  for (const k of LADDERS) { const v = cleanLevel(levels?.[k], 2.5); if (v > best.level) best = { ladder: k, level: v }; }
  return best;
}

// player: the stored public record; crew/roles: their crew (or null).
// rankName: (level) -> title, from the Progression API (fallback bands otherwise).
export function profileCard(player, { crew = null, roles = [], rankName = (lv) => fallbackRank(lv).name } = {}) {
  const levels = cleanLevels(player.levels);
  const top = topLevel(levels);
  return {
    id: player.id,
    name: player.name,
    code: friendCode(player.id),
    look: cleanLook(player.look),
    lookSummary: lookSummary(player.look),
    style: STYLE_NAMES[player.style] ? player.style : 'allround',
    levels,
    ranks: Object.fromEntries(LADDERS.map((k) => [k, rankName(levels[k])])),
    top: { ...top, rank: rankName(top.level) },
    chests: Math.max(0, Math.floor(Number(player.chests) || 0)),
    crew: crew ? { id: crew.id, name: crew.name, tag: crew.tag, emblem: crew.emblem, primary: crew.primary, secondary: crew.secondary, roles: [...roles] } : null,
  };
}
