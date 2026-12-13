// The eight arenas of the climb. Players see them as pictures only: no venue
// name appears anywhere in the game. `id` is a code, `label` is for logs and
// tests only. An arena opens when the player's best Level ever reached (any
// ladder) passes its minLevel, and it never locks again.
//
// look / light pick the closest existing 3D scene in src/arenas.js (LOOKS and
// LIGHTS); `picture` is the art direction for the Phase 2 artist; `theme`
// colours the hub; `gearTier` is the highest gear tier whose effect counts
// while this is the player's arena (gear is tier-locked, see src/gear.js).

export const ARENAS = [
  {
    id: 'a1', order: 1, label: 'backyard-dusk', minLevel: 2.0, look: 'park', light: 'sunset', gearTier: 1,
    picture: 'One backyard court at dusk: a wooden fence, string lights coming on, a garden hose and a cooler, long warm shadows, two neighbours watching from lawn chairs.',
    theme: { primary: '#ff8a3d', secondary: '#3b2a4a', accent: '#ffd23f' },
  },
  {
    id: 'a2', order: 2, label: 'park-courts', minLevel: 3.0, look: 'park', light: 'day', gearTier: 2,
    picture: 'Public park courts on a bright morning: a row of courts behind chain-link fences, big shade trees, benches, paddles leaning on the fence, players waiting their turn.',
    theme: { primary: '#3b8f5a', secondary: '#123526', accent: '#d6ee3a' },
  },
  {
    id: 'a3', order: 3, label: 'community-hall', minLevel: 3.75, look: 'club', light: 'indoor', gearTier: 2,
    picture: 'An indoor community sports hall: a wooden floor with taped court lines, folding chairs along the wall, roof trusses and strip lights, a scoreboard on a trolley.',
    theme: { primary: '#2d6e4e', secondary: '#1f3b5a', accent: '#ffd23f' },
  },
  {
    id: 'a4', order: 4, label: 'members-club', minLevel: 4.5, look: 'beach', light: 'noon', gearTier: 3,
    picture: 'A seaside members\u2019 club at midday: immaculate courts by the water, palms, white umbrellas, a clubhouse terrace with members in whites.',
    theme: { primary: '#17797d', secondary: '#0e5a66', accent: '#ffd23f' },
  },
  {
    id: 'a5', order: 5, label: 'city-square', minLevel: 5.5, look: 'night', light: 'evening', gearTier: 3,
    picture: 'A pop-up show court in a city square at nightfall: towers all around, temporary stands, banners without words, floodlights and a crowd on the steps.',
    theme: { primary: '#4a50a8', secondary: '#14151c', accent: '#d9f23a' },
  },
  {
    id: 'a6', order: 6, label: 'regional-arena', minLevel: 6.25, look: 'harbor', light: 'sunset', gearTier: 4,
    picture: 'A regional arena on the waterfront at sunset: stands along the harbour, the skyline glowing orange, boats on the water behind the court.',
    theme: { primary: '#ff9a3c', secondary: '#1f2c4a', accent: '#ffcf9e' },
  },
  {
    id: 'a7', order: 7, label: 'national-stadium', minLevel: 6.75, look: 'stadium', light: 'evening', gearTier: 4,
    picture: 'The national stadium in the evening: one show court, full grandstands on all four sides, floodlight towers, flags along the roofline.',
    theme: { primary: '#1d4f91', secondary: '#1f2a44', accent: '#d9f23a' },
  },
  {
    id: 'a8', order: 8, label: 'championship-court', minLevel: 7.15, look: 'stadium', light: 'night', gearTier: 4,
    picture: 'The championship court at night: a dark bowl of seats, a brilliantly lit court with gold trim, a trophy on a plinth beside the umpire\u2019s chair.',
    theme: { primary: '#d4af37', secondary: '#0a101c', accent: '#ffffff' },
  },
];

export const ARENA_BY_ID = Object.fromEntries(ARENAS.map((a) => [a.id, a]));
export const FIRST_ARENA = ARENAS[0];

// The arena a Level opens (the highest one whose minLevel it reaches).
// Levels compare at two decimals, the way they are shown.
export function arenaForLevel(level) {
  const l = Math.round((Number(level) || 0) * 100) / 100;
  let a = ARENAS[0];
  for (const x of ARENAS) if (l >= x.minLevel) a = x;
  return a;
}
export const arenaByOrder = (order) => ARENAS[Math.max(1, Math.min(ARENAS.length, Math.round(order) || 1)) - 1];
export const arenaById = (id) => ARENA_BY_ID[id] || ARENAS[0];
export const nextArena = (arena) => ARENAS[(arena?.order || 1)] || null;
// Arenas from `from` (exclusive) to `to` (inclusive): what a climb just opened.
export const arenasBetween = (from, to) => ARENAS.filter((a) => a.order > (from?.order || 0) && a.order <= (to?.order || 0));
