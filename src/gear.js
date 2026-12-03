// Gear: paddles, shoes, apparel and supports won in matches or bought in the
// pro shop. Gear manages fatigue and strain (see stamina.js); it never adds
// power or accuracy. It only applies offline; online matches are level.

export const RARITY = {
  common: { name: 'Common', color: '#b9c4cf', weight: 60, mult: 1 },
  rare: { name: 'Rare', color: '#4fb3ff', weight: 30, mult: 1.6 },
  epic: { name: 'Epic', color: '#b36bff', weight: 9, mult: 2.3 },
  legendary: { name: 'Legendary', color: '#ffb02e', weight: 1, mult: 3.2 },
};
export const RARITIES = ['common', 'rare', 'epic', 'legendary'];

export const SLOTS = {
  paddle: { name: 'Paddle', stats: ['grip'] },
  shoes: { name: 'Shoes', stats: ['endurance', 'support'] },
  kit: { name: 'Apparel', stats: ['recovery', 'endurance'] },
  band: { name: 'Support', stats: ['support', 'grip'] },
};

export const STAT_NAMES = { endurance: 'Endurance', recovery: 'Recovery', support: 'Support', grip: 'Grip' };
export const STAT_HELP = {
  endurance: 'Tire more slowly in long rallies',
  recovery: 'Get your legs back faster between points',
  support: 'Less strain on hard stops, fewer tweaks',
  grip: 'Keep your touch when you\'re tired',
};

// Gear never makes a fresh player better. It slows how fast you fade and
// how quickly you bounce back. Stats are points; 10 is the most per stat.
const P = (id, name, rarity, stats, color, blurb) => ({ id, slot: 'paddle', name, rarity, stats, color, blurb });
const S = (id, name, rarity, stats, color, blurb) => ({ id, slot: 'shoes', name, rarity, stats, color, blurb });
const K = (id, name, rarity, stats, colors, blurb) => ({ id, slot: 'kit', name, rarity, stats, color: colors[0], colors, blurb });
const B = (id, name, rarity, stats, color, blurb) => ({ id, slot: 'band', name, rarity, stats, color, blurb });

export const CATALOG = [
  P('pd-driftwood', 'Driftwood Classic', 'common', { grip: 1 }, '#c9a26b', 'Wood core with a cushioned cotton wrap.'),
  P('pd-fiberglass', 'Fiberglass Sprint', 'common', { grip: 1 }, '#ff7a45', 'Fiberglass face, tacky stock grip.'),
  P('pd-honeycomb', 'Honeycomb 13', 'common', { grip: 1.5 }, '#e8d34a', '13 mm polymer core, perforated grip.'),
  P('pd-hornet', 'Graphite Hornet', 'rare', { grip: 2.5 }, '#2f3a48', 'Raw graphite with a sweat-wicking overgrip.'),
  P('pd-feather', 'Featherlight Touch', 'rare', { grip: 3 }, '#9fe0d0', 'Light build that stays easy on a tired wrist.'),
  P('pd-grit', 'Grit Face Spin', 'rare', { grip: 2.5 }, '#7c4dff', 'Textured face, contoured handle.'),
  P('pd-viper', 'Carbon Viper', 'epic', { grip: 4 }, '#1b1f24', 'Thermoformed carbon, tour overgrip.'),
  P('pd-monarch', 'Kevlar Monarch', 'epic', { grip: 4.5 }, '#d4af37', 'Kevlar weave that soaks up vibration.'),
  P('pd-apex', 'Apex T700', 'legendary', { grip: 6 }, '#ff2d55', 'Tour-grade T700 carbon, custom-built handle.'),
  P('pd-aurora', 'Aurora Prism', 'legendary', { grip: 6 }, '#58e1ff', 'Dampened core: your hands stay soft in game three.'),
  S('sh-runner', 'Court Runner', 'common', { endurance: 1, support: 0.5 }, '#f4f4f0', 'Reliable rubber, good grip on hard courts.'),
  S('sh-canvas', 'Canvas Lo', 'common', { endurance: 1 }, '#3a6ea5', 'Retro style with a light step.'),
  S('sh-glide', 'Glide Pro', 'rare', { endurance: 2, support: 1 }, '#ff8c42', 'Low-profile, energy-return midsole.'),
  S('sh-lateral', 'Lateral X', 'epic', { endurance: 2, support: 3 }, '#00c2a8', 'Reinforced sides for wide stretches and hard stops.'),
  S('sh-feather', 'Featherstep Elite', 'legendary', { endurance: 4, support: 3 }, '#ffd23f', 'Carbon plate, cushioned heel. Fresh legs late.'),
  K('kt-polo', 'Club Polo', 'common', { recovery: 1 }, ['#ffffff', '#1c2433'], 'Classic whites for the club ladder.'),
  K('kt-park', 'Park Tee', 'common', { recovery: 0.5, endurance: 0.5 }, ['#3b8f5a', '#20262e'], 'Comfortable and quick-drying.'),
  K('kt-tour', 'Tour Tech Tee', 'rare', { recovery: 2, endurance: 1 }, ['#1e66f5', '#f2f2f2'], 'Engineered mesh that keeps you cool.'),
  K('kt-sunset', 'Sunset Session', 'rare', { recovery: 1.5, endurance: 1 }, ['#ff6b35', '#2b2d42'], 'Breathable panels for hot evenings.'),
  K('kt-night', 'Night Series', 'epic', { recovery: 3, endurance: 1.5 }, ['#111827', '#d9f23a'], 'Compression base layer under the floodlights.'),
  K('kt-gold', "Champion's Gold", 'legendary', { recovery: 4, endurance: 3 }, ['#d4af37', '#111111'], 'Only for those who have lifted a trophy.'),
  B('bd-wrist', 'Terry Wristbands', 'common', { grip: 1 }, '#f4f4f0', 'Keeps sweat off your paddle hand.'),
  B('bd-knee', 'Knee Sleeve', 'common', { support: 1.5 }, '#20262e', 'Warm, supported knees on every split step.'),
  B('bd-elbow', 'Elbow Strap', 'rare', { support: 2, grip: 1 }, '#3a6ea5', 'Takes the load off a tender elbow.'),
  B('bd-calf', 'Compression Calf Sleeves', 'rare', { support: 2.5 }, '#d9f23a', 'Fewer cramps, safer lunges.'),
  B('bd-brace', 'Pro Ankle Brace', 'epic', { support: 4 }, '#111827', 'Lace-up support for hard cuts.'),
  B('bd-physio', 'Tour Physio Kit', 'legendary', { support: 5, grip: 2 }, '#ff2d55', 'Strapping and sleeves, the way the tour pros do it.'),
];

export const BY_ID = Object.fromEntries(CATALOG.map((g) => [g.id, g]));
export const PRICE = { common: 300, rare: 900, epic: 2400, legendary: 6000 };
export const BOX_PRICE = 700;

// Seeded random so the shop and drops are reproducible for a given seed.
export function seeded(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return ((s >>> 0) % 1_000_000) / 1_000_000;
  };
}

export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const hash = (str) => { let h = 2166136261; for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

// Pick a rarity, with a floor (e.g. a title always gives rare or better).
export function rollRarity(rand = Math.random, floor = 'common', luck = 0) {
  const start = RARITIES.indexOf(floor);
  const pool = RARITIES.slice(start);
  const w = pool.map((r, i) => RARITY[r].weight * (1 + luck * i));
  let x = rand() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) { x -= w[i]; if (x <= 0) return pool[i]; }
  return pool[pool.length - 1];
}

export function rollItem(rand = Math.random, floor = 'common', luck = 0, owned = []) {
  const rarity = rollRarity(rand, floor, luck);
  const pool = CATALOG.filter((g) => g.rarity === rarity);
  // prefer something new
  const fresh = pool.filter((g) => !owned.includes(g.id));
  const from = fresh.length ? fresh : pool;
  return from[Math.floor(rand() * from.length)];
}

// Today's shop: four items, the same for everyone on the same day.
export function shopStock(day = dayKey()) {
  const r = seeded(hash('shop:' + day));
  const out = [];
  const floors = ['common', 'common', 'rare', 'rare'];
  for (const f of floors) {
    let g;
    for (let tries = 0; tries < 12; tries++) {
      g = rollItem(r, f, 0.4);
      if (!out.includes(g)) break;
    }
    out.push(g);
  }
  return out;
}

// Total stats from what's equipped, capped at 10 points each.
export function gearStats(equipped) {
  const t = { endurance: 0, recovery: 0, support: 0, grip: 0 };
  for (const id of Object.values(equipped || {})) {
    const g = BY_ID[id];
    if (!g) continue;
    for (const [k, v] of Object.entries(g.stats)) if (k in t) t[k] = Math.min(10, t[k] + v);
  }
  return t;
}

export { staminaFx as gearEffects } from './stamina.js';
