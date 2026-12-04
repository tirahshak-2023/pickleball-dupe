// Career: a world tour of seven events, each a three-round knockout against
// named rivals. Winning an event unlocks the next one (and its own arena, if
// the player hasn't bought it yet).

export const ARENAS = {
  park: { name: 'Oak Hollow Park', short: 'OAK HOLLOW', blurb: 'Neighborhood courts under the oaks. Where every career starts.', time: 'Morning' },
  club: { name: 'Riverside Racquet Club', short: 'RIVERSIDE', blurb: 'Indoor hardcourt, perfect light, no wind. Pure pickleball.', time: 'Indoor' },
  harbor: { name: 'Harbor Courts', short: 'HARBOR', blurb: 'Waterfront courts as the sun goes down.', time: 'Sunset' },
  beach: { name: 'Palm Cove', short: 'PALM COVE', blurb: 'Sand, sea breeze and a court that glows in the sun.', time: 'Midday' },
  night: { name: 'Metro Night Courts', short: 'METRO', blurb: 'Rooftop courts under the floodlights.', time: 'Night' },
  stadium: { name: 'Center Court Stadium', short: 'CENTER COURT', blurb: 'The grandstand. The biggest stage in the sport.', time: 'Evening' },
};
export const ARENA_ORDER = ['park', 'club', 'harbor', 'beach', 'night', 'stadium'];
// Open to every player from the start; the rest are bought with coins in the
// Pro Shop or unlocked by winning the career event held there.
export const FREE_ARENAS = ['park', 'club', 'harbor', 'beach'];
export const ARENA_PRICE = { night: 3000, stadium: 6000 };

// Play styles bias how a rival chooses shots (see ai.js STYLE_BIAS).
export const STYLES = {
  allround: { name: 'All-rounder', blurb: 'No obvious weakness.' },
  banger: { name: 'Banger', blurb: 'Drives everything hard and low.' },
  dinker: { name: 'Dinker', blurb: 'Lives at the kitchen. Patient and soft.' },
  lobber: { name: 'Lobber', blurb: 'Pushes you back with deep lobs.' },
  counter: { name: 'Counterpuncher', blurb: 'Fast hands. Turns your pace against you.' },
};

const L = (skin, hair, hairColor, top, shorts, paddle) => ({ skin, hair, hairColor, top, shorts, shoes: '#f4f4f0', paddle, build: 1 });

export const RIVALS = {
  'max-keller': { name: 'Max Keller', from: 'Denver, USA', style: 'allround', level: 'easy', look: L(1, 'short', '#6b4a2e', '#3b8f5a', '#20262e', '#c9a26b') },
  'priya-nair': { name: 'Priya Nair', from: 'Kochi, India', style: 'dinker', level: 'easy', look: L(3, 'ponytail', '#1a1210', '#f2c14e', '#1c2433', '#ff7a45') },
  'tom-oduya': { name: 'Tom Oduya', from: 'Lagos, Nigeria', style: 'banger', level: 'easy', look: L(5, 'buzz', '#120c08', '#1e66f5', '#f2f2f2', '#2f3a48') },
  'lena-voss': { name: 'Lena Voss', from: 'Hamburg, Germany', style: 'lobber', level: 'medium', look: L(0, 'ponytail', '#d9b46a', '#ffffff', '#2b2d42', '#9fe0d0') },
  'diego-ramos': { name: 'Diego Ramos', from: 'Seville, Spain', style: 'counter', level: 'medium', look: L(2, 'curly', '#22160f', '#c0392b', '#111111', '#e8d34a') },
  'aiko-tanaka': { name: 'Aiko Tanaka', from: 'Osaka, Japan', style: 'dinker', level: 'medium', look: L(1, 'bob', '#0d0b0a', '#ff6b9a', '#f2f2f2', '#7c4dff') },
  'sam-carter': { name: 'Sam Carter', from: 'Austin, USA', style: 'banger', level: 'medium', look: L(1, 'short', '#8a5a2b', '#ff6b35', '#2b2d42', '#ff2d55') },
  'noor-haddad': { name: 'Noor Haddad', from: 'Amman, Jordan', style: 'allround', level: 'medium', look: L(3, 'bun', '#1a1210', '#00a6a6', '#1c2433', '#58e1ff') },
  'ben-whitlock': { name: 'Ben Whitlock', from: 'Brisbane, Australia', style: 'lobber', level: 'hard', look: L(0, 'short', '#c8a060', '#ffd23f', '#1c2433', '#1b1f24') },
  'mia-santos': { name: 'Mia Santos', from: 'Rio, Brazil', style: 'counter', level: 'hard', look: L(3, 'ponytail', '#2a1a10', '#00b050', '#ffd23f', '#d4af37') },
  'kwame-mensah': { name: 'Kwame Mensah', from: 'Accra, Ghana', style: 'banger', level: 'hard', look: L(5, 'buzz', '#120c08', '#111827', '#d9f23a', '#ff2d55') },
  'sofia-rossi': { name: 'Sofia Rossi', from: 'Milan, Italy', style: 'dinker', level: 'hard', look: L(1, 'bun', '#3a2416', '#1e3a8a', '#f2f2f2', '#d4af37') },
  'jake-hollis': { name: 'Jake Hollis', from: 'Naples, USA', style: 'allround', level: 'pro', look: L(1, 'short', '#5a3a22', '#e2432a', '#111111', '#58e1ff') },
  'anna-lindqvist': { name: 'Anna Lindqvist', from: 'Stockholm, Sweden', style: 'counter', level: 'pro', look: L(0, 'ponytail', '#e8d08a', '#f2f2f2', '#1e66f5', '#ff2d55') },
  'raj-mehta': { name: 'Raj Mehta', from: 'Mumbai, India', style: 'banger', level: 'pro', look: L(3, 'short', '#0d0b0a', '#ff9933', '#1c2433', '#1b1f24') },
  'the-wall': { name: 'Marcus "The Wall" Bell', from: 'Chicago, USA', style: 'dinker', level: 'pro', look: L(4, 'buzz', '#120c08', '#111111', '#d4af37', '#d4af37') },
};
// About a third of the tour plays left-handed; bodies vary (look only).
Object.values(RIVALS).forEach((r, i) => Object.assign(r.look, {
  lefty: i % 3 === 1,
  height: ['medium', 'tall', 'short', 'medium', 'tall'][i % 5],
  build: ['athletic', 'strong', 'slim', 'athletic'][i % 4],
}));


// rounds: [quarter-final, semi-final, final]; every career match is one game to 11
export const EVENTS = [
  { id: 'park-league', name: 'Oak Hollow Park League', tier: 1, arena: 'park', rounds: ['max-keller', 'tom-oduya', 'priya-nair'], bestOf: [1, 1, 1], reward: { coins: 250, xp: 300, floor: 'rare' } },
  { id: 'club-champs', name: 'Riverside Club Championship', tier: 2, arena: 'club', rounds: ['tom-oduya', 'lena-voss', 'aiko-tanaka'], bestOf: [1, 1, 1], reward: { coins: 400, xp: 450, floor: 'rare' } },
  { id: 'harbor-open', name: 'Harbor City Open', tier: 3, arena: 'harbor', rounds: ['sam-carter', 'diego-ramos', 'noor-haddad'], bestOf: [1, 1, 1], reward: { coins: 600, xp: 700, floor: 'rare' } },
  { id: 'palm-cove', name: 'Palm Cove Classic', tier: 4, arena: 'beach', rounds: ['noor-haddad', 'ben-whitlock', 'mia-santos'], bestOf: [1, 1, 1], reward: { coins: 850, xp: 1000, floor: 'epic' } },
  { id: 'metro-night', name: 'Metro Night Series', tier: 5, arena: 'night', rounds: ['kwame-mensah', 'sofia-rossi', 'mia-santos'], bestOf: [1, 1, 1], reward: { coins: 1150, xp: 1400, floor: 'epic' } },
  { id: 'nationals', name: 'National Championships', tier: 6, arena: 'stadium', rounds: ['ben-whitlock', 'raj-mehta', 'anna-lindqvist'], bestOf: [1, 1, 1], reward: { coins: 1500, xp: 1800, floor: 'epic' } },
  { id: 'world-finals', name: 'World Tour Finals', tier: 7, arena: 'stadium', night: true, rounds: ['anna-lindqvist', 'jake-hollis', 'the-wall'], bestOf: [1, 1, 1], reward: { coins: 2500, xp: 2500, floor: 'legendary' } },
];
export const EVENT_BY_ID = Object.fromEntries(EVENTS.map((e) => [e.id, e]));
export const ROUND_NAMES = ['Quarterfinal', 'Semifinal', 'Final'];

export function eventUnlocked(profile, ev) {
  if (ev.tier === 1) return true;
  const prev = EVENTS.find((e) => e.tier === ev.tier - 1);
  return !!profile.career.events[prev.id]?.won;
}

export function startEvent(profile, id) {
  profile.career.current = { id, round: 0, results: [] };
}

export function currentMatch(profile) {
  const c = profile.career.current;
  if (!c) return null;
  const ev = EVENT_BY_ID[c.id];
  if (!ev || c.round >= ev.rounds.length) return null;
  const rivalId = ev.rounds[c.round];
  return { ev, round: c.round, roundName: ROUND_NAMES[c.round], rivalId, rival: RIVALS[rivalId], bestOf: ev.bestOf[c.round] };
}
