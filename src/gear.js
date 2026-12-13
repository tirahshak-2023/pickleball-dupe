// Gear and the Locker: paddles, shoes, apparel and grips that give small,
// tier-capped edges, plus headwear and eyewear that are looks only. Every item
// has a rarity (how rare the drop is, and its tier 1-4) and a look the 3D
// renderer can show today (src/looks.js kitFromLook: kit shirt and shorts
// colours, shoe colour, paddle colour, cap / visor / none, glasses).
//
// What gear does in a match (the `mod` object of the architecture, section 3.3):
//   paddle  power and control (contact quality) in three shapes that trade one for the other
//   shoes   court grip (acceleration) and stability (less leg strain)
//   kit     recovery between points and a little less stamina drain
//   band    either an overgrip or wristband (less loss of touch when tired, `grip`)
//           or protective support: sleeves, straps and braces (less strain, so fewer tweaks and injuries)
// Protective gear (support shoes and supports) only lowers strain, the load that
// turns into a tweak in any match and into injury risk in Career.
// Gear never adds speed. A full legendary set is a small edge (MOD_CAPS), and
// it is tier-locked: an item works at no more than the tier the player's
// arena allows (src/meta/arenas.js gearTier), so players meet comparable gear.
// Matchmaking compares gearTier(p).
import { ITEM_PRICE } from './meta/economy.js';
import { ARENA_BY_ID } from './meta/arenas.js';

export const RARITY = {
  common: { name: 'Common', color: '#b9c4cf', weight: 60, tier: 1 },
  rare: { name: 'Rare', color: '#4fb3ff', weight: 30, tier: 2 },
  epic: { name: 'Epic', color: '#b36bff', weight: 9, tier: 3 },
  legendary: { name: 'Legendary', color: '#ffb02e', weight: 1, tier: 4 },
};
export const RARITIES = ['common', 'rare', 'epic', 'legendary'];

// Locker slots. The first four are saved in profile.equipped today; head and
// eyes are two more keys in the same object (see the Integrator note in docs/economy.md).
export const SLOTS = {
  paddle: { name: 'Paddle', functional: true, help: 'Three shapes trade power for control.' },
  shoes: { name: 'Shoes', functional: true, help: 'Court grip for quick starts, stability for your legs.' },
  kit: { name: 'Apparel', functional: true, help: 'Breathable kit: recover faster between points.' },
  band: { name: 'Grip & support', functional: true, help: 'An overgrip keeps your touch when you tire; a sleeve or brace spares your joints.' },
  head: { name: 'Headwear', functional: false, help: 'A cap or a visor. Looks only.' },
  eyes: { name: 'Eyewear', functional: false, help: 'Sport glasses. Looks only.' },
};
export const SLOT_ORDER = ['paddle', 'shoes', 'kit', 'band', 'head', 'eyes'];
export const FUNCTIONAL_SLOTS = ['paddle', 'shoes', 'kit', 'band'];

// Share of the full (tier 4) effect each tier gives (index = tier).
const TIER_SCALE = [0, 0.25, 0.5, 0.75, 1];
// Full effects at tier 4, as changes to the match multipliers.
export const PADDLE_SHAPES = {
  power: { name: 'Elongated', blurb: 'More power, a little less control.', fx: { power: 0.03, quality: -0.01 } },
  control: { name: 'Wide body', blurb: 'More control, a little less power.', fx: { quality: 0.03, power: -0.01 } },
  hybrid: { name: 'Hybrid', blurb: 'A little more of both.', fx: { power: 0.015, quality: 0.015 } },
};
export const SHOE_STYLES = {
  court: { name: 'Court', blurb: 'Grip for quick starts and stops.', fx: { accel: 0.02, strain: -0.04 } },
  support: { name: 'Support', blurb: 'Stability that spares your legs.', fx: { accel: 0.005, strain: -0.1 } },
};
const KIT_FX = { recovery: 0.06, drain: -0.03 }; // breathable apparel
const GRIP_FX = { grip: -0.12 }; // overgrip or wristband: 12% less loss of touch when tired
const SUPPORT_FX = { strain: -0.08 }; // sleeve, strap or brace: 8% less strain
// Hard limits on the whole set, whatever items exist: [lowest, highest].
// Strain may fall furthest (15%): protection, not performance.
export const MOD_CAPS = {
  speed: [1, 1], accel: [1, 1.02], power: [0.97, 1.03], quality: [0.97, 1.03], drain: [0.97, 1],
  recovery: [1, 1.06], strain: [0.85, 1], grip: [0.88, 1], startEnergy: [1, 1],
};
// No gear: every multiplier at 1 (architecture section 3.3 shape).
export const NEUTRAL_MOD = Object.freeze({ speed: 1, accel: 1, power: 1, quality: 1, drain: 1, recovery: 1, strain: 1, grip: 1, startEnergy: 1, injuries: Object.freeze([]) });

// Old stat points (src/stamina.js staminaFx): points * factor = change in the
// multiplier. Kept so legacy gearEffects(gearStats(...)) gives the same numbers.
const LEGACY_POINT = { drain: 0.03, recovery: 0.04, strain: 0.05, grip: 0.04 };
export const STAT_NAMES = { endurance: 'Endurance', recovery: 'Recovery', support: 'Support', grip: 'Grip' };
export const STAT_HELP = {
  endurance: 'Tire a little more slowly in long rallies',
  recovery: 'Get your legs back a little faster between points',
  support: 'A little less strain on hard stops',
  grip: 'Keep your touch a little longer when tired',
};
// How each match effect reads in the Locker (sign = better or worse for you).
export const FX_INFO = {
  power: { name: 'Power', better: 1 },
  quality: { name: 'Control', better: 1 },
  accel: { name: 'Court grip', better: 1 },
  strain: { name: 'Strain', better: -1 },
  recovery: { name: 'Recovery', better: 1 },
  drain: { name: 'Stamina drain', better: -1 },
  grip: { name: 'Touch lost when tired', better: -1 },
};

const r4 = (x) => Math.round(x * 10000) / 10000;
const scaleFx = (fx, tier) => Object.fromEntries(Object.entries(fx).map(([k, v]) => [k, r4(v * TIER_SCALE[tier])]));
function legacyStats(fx) {
  const st = {};
  if (fx.drain) st.endurance = r4(-fx.drain / LEGACY_POINT.drain);
  if (fx.recovery) st.recovery = r4(fx.recovery / LEGACY_POINT.recovery);
  if (fx.strain) st.support = r4(-fx.strain / LEGACY_POINT.strain);
  if (fx.grip) st.grip = r4(-fx.grip / LEGACY_POINT.grip);
  return st;
}
function item(base, fxFull) {
  const tier = base.cosmetic ? 0 : RARITY[base.rarity].tier;
  const fx = fxFull ? scaleFx(fxFull, tier) : {};
  return { drop: true, store: false, ...base, tier, fx, stats: legacyStats(fx) };
}
const P = (id, name, rarity, shape, color, blurb) => item({ id, slot: 'paddle', name, rarity, shape, color, blurb }, PADDLE_SHAPES[shape].fx);
const S = (id, name, rarity, style, color, blurb) => item({ id, slot: 'shoes', name, rarity, style, color, blurb }, SHOE_STYLES[style].fx);
const K = (id, name, rarity, colors, blurb, extra = {}) => item({ id, slot: 'kit', name, rarity, color: colors[0], colors, blurb, ...extra }, KIT_FX);
const G = (id, name, rarity, color, blurb) => item({ id, slot: 'band', name, rarity, color, blurb }, GRIP_FX);
const B = (id, name, rarity, color, blurb) => item({ id, slot: 'band', name, rarity, color, blurb, protective: true }, SUPPORT_FX);

// The paddle's first word is printed on its face by the renderer: invented or plain words only.
export const CATALOG = [
  P('pd-driftwood', 'Driftwood Classic', 'common', 'control', '#c9a26b', 'Wood-look face with a soft, forgiving sweet spot.'),
  P('pd-fiberglass', 'Fiberglass Sprint', 'common', 'power', '#ff7a45', 'Lively fiberglass face for easy pace.'),
  P('pd-honeycomb', 'Honeycomb 13', 'common', 'hybrid', '#e8d34a', '13 mm polymer core: a bit of pop, a bit of touch.'),
  P('pd-hornet', 'Graphite Hornet', 'rare', 'power', '#2f3a48', 'Stiff graphite face that rewards a full swing.'),
  P('pd-feather', 'Featherlight Touch', 'rare', 'control', '#9fe0d0', 'Light and wide: easy on the hands at the kitchen.'),
  P('pd-grit', 'Grit Face', 'rare', 'hybrid', '#7c4dff', 'Textured face and a contoured handle.'),
  P('pd-viper', 'Carbon Viper', 'epic', 'power', '#1b1f24', 'Thermoformed carbon with a long reach.'),
  P('pd-monarch', 'Aramid Monarch', 'epic', 'control', '#d4af37', 'Aramid weave that soaks up hard hands.'),
  P('pd-ember', 'Ember Hybrid', 'epic', 'hybrid', '#ff5a36', 'Balanced head weight for every shot.'),
  P('pd-apex', 'Summit Tour', 'legendary', 'power', '#ff2d55', 'Tour-grade carbon with a custom-built handle.'),
  P('pd-aurora', 'Aurora Prism', 'legendary', 'control', '#58e1ff', 'Dampened core: your hands stay soft late in the match.'),
  P('pd-solstice', 'Solstice Hybrid', 'legendary', 'hybrid', '#d9f23a', 'All-court balance built to the tour spec.'),
  S('sh-runner', 'Court Runner', 'common', 'court', '#f4f4f0', 'Reliable rubber with good grip on hard courts.'),
  S('sh-canvas', 'Canvas Mid', 'common', 'support', '#3a6ea5', 'A mid-cut upper that keeps your ankles steady.'),
  S('sh-glide', 'Glide Pro', 'rare', 'court', '#ff8c42', 'Low-profile sole for sharp first steps.'),
  S('sh-anchor', 'Anchor Mid', 'rare', 'support', '#1e66f5', 'A firm heel and a wide base for hard stops.'),
  S('sh-dart', 'Dart Elite', 'epic', 'court', '#e2432a', 'Herringbone tread that bites on every split step.'),
  S('sh-lateral', 'Lateral X', 'epic', 'support', '#00c2a8', 'Reinforced sides for wide stretches and hard stops.'),
  S('sh-feather', 'Featherstep Elite', 'legendary', 'court', '#ffd23f', 'Carbon plate and a grippy sole: quick feet all match.'),
  S('sh-bastion', 'Bastion Pro', 'legendary', 'support', '#111827', 'Tour-level support for the longest matches.'),
  K('kt-polo', 'Club Polo', 'common', ['#ffffff', '#1c2433'], 'Classic whites for the club ladder.'),
  K('kt-park', 'Park Tee', 'common', ['#3b8f5a', '#20262e'], 'Comfortable and quick-drying.'),
  K('kt-brick', 'Brick Tee', 'common', ['#e2432a', '#1c2433'], 'A bold red you can see from the far baseline.'),
  K('kt-lagoon', 'Lagoon Tee', 'common', ['#14a39a', '#ffffff'], 'Cool teal for hot afternoons.'),
  K('kt-tour', 'Tour Tech Tee', 'rare', ['#1e66f5', '#f2f2f2'], 'Engineered mesh that keeps you cool.'),
  K('kt-sunset', 'Sunset Session', 'rare', ['#ff6b35', '#2b2d42'], 'Breathable panels for warm evenings.'),
  K('kt-violet', 'Violet Volley', 'rare', ['#6b4bd8', '#111111'], 'Light knit that dries between points.'),
  K('kt-night', 'Night Series', 'epic', ['#111827', '#d9f23a'], 'A cooling base layer for long matches.'),
  K('kt-ember', 'Ember Crest', 'epic', ['#7a1e2c', '#ffd23f'], 'Vented back panel and a soft collar.'),
  K('kt-glacier', 'Glacier Whites', 'epic', ['#ffffff', '#14a39a'], 'Ice-white tech fabric with teal shorts.'),
  K('kt-gold', 'Champion\u2019s Gold', 'legendary', ['#d4af37', '#111111'], 'Gold and black, cut for the big stage.'),
  K('kt-aurora', 'Aurora Set', 'legendary', ['#58e1ff', '#1c2433'], 'Feather-light fabric that never feels heavy.'),
  K('kt-tide', 'Tide Season Kit', 'epic', ['#0e5a66', '#ffd23f'], 'Season track reward.', { drop: false, season: true }),
  K('kt-blaze', 'Blaze Season Kit', 'epic', ['#ff5a36', '#111111'], 'Season track reward.', { drop: false, season: true }),
  K('kt-grove', 'Grove Season Kit', 'epic', ['#2f6a48', '#f4f4f0'], 'Season track reward.', { drop: false, season: true }),
  K('kt-dusk', 'Dusk Season Kit', 'epic', ['#3b2a4a', '#ff8a3d'], 'Season track reward.', { drop: false, season: true }),
  G('bd-wrist', 'Terry Wristbands', 'common', '#f4f4f0', 'Keeps sweat off your paddle hand.'),
  G('gr-tacky', 'Tacky Overgrip', 'common', '#1d1f24', 'A fresh, tacky wrap for a sure hold.'),
  G('gr-dry', 'Dry-Feel Overgrip', 'rare', '#1d1f24', 'Stays dry when the rallies get long.'),
  G('gr-cushion', 'Cushion Wrap', 'epic', '#1d1f24', 'A soft wrap that steadies tired hands.'),
  G('gr-tour', 'Tour Wrap', 'legendary', '#1d1f24', 'The wrap the best players change every match.'),
  B('bd-knee', 'Knee Sleeve', 'common', '#20262e', 'Warm, supported knees on every split step.'),
  B('bd-elbow', 'Elbow Strap', 'rare', '#3a6ea5', 'Takes the load off a tender elbow.'),
  B('bd-calf', 'Compression Calf Sleeves', 'rare', '#d9f23a', 'Fewer cramps, safer lunges.'),
  B('bd-brace', 'Lace-up Ankle Brace', 'epic', '#111827', 'Firm support for hard cuts and wide stretches.'),
  B('bd-physio', 'Tour Strapping Kit', 'legendary', '#ff2d55', 'Strapping and sleeves the way touring players wear them.'),
  item({ id: 'hw-cap', slot: 'head', name: 'Court Cap', rarity: 'common', cosmetic: true, headwear: 'cap', color: '#1c2433', blurb: 'A classic cap in the colour of your shorts.', drop: false }),
  item({ id: 'hw-visor', slot: 'head', name: 'Sun Visor', rarity: 'common', cosmetic: true, headwear: 'visor', color: '#ffffff', blurb: 'A white visor that keeps the sun out of your eyes.', drop: false }),
  item({ id: 'ey-glasses', slot: 'eyes', name: 'Court Glasses', rarity: 'rare', cosmetic: true, glasses: true, color: '#16181c', blurb: 'Wraparound sport glasses. Eye protection is a good idea at the kitchen.', store: true, price: 400 }),
];

export const BY_ID = Object.fromEntries(CATALOG.map((g) => [g.id, g]));
// Full price by rarity (store and Crew treasury). Legacy name kept for callers.
export const PRICE = ITEM_PRICE;
export const priceOf = (g) => (g?.price ?? ITEM_PRICE[g?.rarity] ?? 0);
// Legacy: the old one-item "mystery box" in the pro shop (src/main.js), at its old price. New code sells chests (src/meta/store.js).
export const BOX_PRICE = 700;

// ------------------------------------------------------------ legacy helpers
// Kept for the old UI (src/ui.js, src/main.js) until the Integrator replaces
// it. New code uses src/meta/rng.js (dayKey(now), seeded generators).
export function seeded(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return ((s >>> 0) % 1_000_000) / 1_000_000;
  };
}
// Legacy local-time day key (the old daily shop and streak). New code: meta/rng.js dayKey(now).
export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const hash = (str) => { let h = 2166136261; for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

// Items that chests, gifts and deals can hand out.
export const DROPPABLE = CATALOG.filter((g) => g.drop);

// Pick a rarity, with a floor (e.g. a rare chest always gives rare or better).
export function rollRarity(rand, floor = 'common', luck = 0) {
  const start = RARITIES.indexOf(floor);
  const pool = RARITIES.slice(start);
  const w = pool.map((r, i) => RARITY[r].weight * (1 + luck * i));
  let x = rand() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) { x -= w[i]; if (x <= 0) return pool[i]; }
  return pool[pool.length - 1];
}

// One droppable item of a rolled rarity, preferring one not owned yet.
export function rollItem(rand, floor = 'common', luck = 0, owned = []) {
  const rarity = rollRarity(rand, floor, luck);
  const pool = DROPPABLE.filter((g) => g.rarity === rarity);
  const fresh = pool.filter((g) => !owned.includes(g.id));
  const from = fresh.length ? fresh : pool;
  return from[Math.floor(rand() * from.length)];
}

// Legacy: the old pro shop's four items of the day.
export function shopStock(day) {
  const r = seeded(hash('shop:' + day));
  const out = [];
  for (const f of ['common', 'common', 'rare', 'rare']) {
    let g;
    for (let tries = 0; tries < 12; tries++) {
      g = rollItem(r, f, 0.4);
      if (!out.includes(g)) break;
    }
    out.push(g);
  }
  return out;
}

// Legacy stat points of what is equipped ({ endurance, recovery, support, grip }).
// gearEffects(gearStats(ids)) gives the same stamina multipliers as gearMod.
export function gearStats(equipped, maxTier = 4) {
  const m = modFromItems(Object.values(equipped || {}).map((id) => BY_ID[id]), maxTier);
  return {
    endurance: r4((1 - m.drain) / LEGACY_POINT.drain),
    recovery: r4((m.recovery - 1) / LEGACY_POINT.recovery),
    support: r4((1 - m.strain) / LEGACY_POINT.strain),
    grip: r4((1 - m.grip) / LEGACY_POINT.grip),
  };
}

export { staminaFx as gearEffects } from './stamina.js';

// ------------------------------------------------------------ match effects
const capTo = (k, v) => r4(Math.max(MOD_CAPS[k][0], Math.min(MOD_CAPS[k][1], v)));

// The match modifier from a list of items (one per slot is expected), with
// each item working at no more than maxTier, then capped as a whole.
export function modFromItems(items, maxTier = 4) {
  const sum = {};
  for (const g of items) {
    if (!g || g.cosmetic || !g.tier) continue;
    const t = Math.max(0, Math.min(g.tier, maxTier));
    const k = TIER_SCALE[t] / TIER_SCALE[g.tier];
    for (const [f, v] of Object.entries(g.fx)) sum[f] = (sum[f] || 0) + v * k;
  }
  const out = { ...NEUTRAL_MOD, injuries: [] };
  for (const f of Object.keys(MOD_CAPS)) out[f] = capTo(f, 1 + (sum[f] || 0));
  return out;
}

// Effect lines for the Locker: [{ key, name, pct, good }] e.g. Power +3%.
export function effectLines(gOrFx) {
  const fx = gOrFx?.fx || gOrFx || {};
  return Object.entries(fx).filter(([, v]) => v).map(([k, v]) => ({
    key: k, name: FX_INFO[k]?.name || k, pct: Math.round(v * 1000) / 10, good: Math.sign(v) === (FX_INFO[k]?.better || 1),
  }));
}
export const effectText = (gOrFx) => effectLines(gOrFx).map((l) => `${l.name} ${l.pct > 0 ? '+' : '\u2212'}${Math.abs(l.pct)}%`).join(', ');

// ------------------------------------------------------------ the Locker
export const owns = (p, id) => !!p?.inventory?.some((i) => i.id === id);
// Crew loans the Crew client cached on the profile, while that cache is fresh.
export const loanedIds = (p, now) => (p?.crew && Number(now) < (p.crew.loanUntil || 0) ? (p.crew.loans || []).filter((id) => BY_ID[id]) : []);
// Try everything (Settings, for testing): every item can be worn without owning it.
export const usable = (p, id, now) => !!p?.tryAll || owns(p, id) || loanedIds(p, now).includes(id);

// Add an item to the Locker. A new functional item goes on if its slot is empty.
// Returns { ok, uid, equipped } or { ok: false, reason: 'unknown' | 'owned', message }.
export function grantItem(p, id, now = 0) {
  const g = BY_ID[id];
  if (!g) return { ok: false, reason: 'unknown', message: 'That item does not exist.' };
  if (owns(p, id)) return { ok: false, reason: 'owned', message: `You already have ${g.name}.` };
  p.inventory ||= [];
  p.equipped ||= {};
  p.nextUid = Number(p.nextUid) || 1;
  const uid = p.nextUid++;
  p.inventory.push({ uid, id, got: Number(now) || 0 });
  const wear = SLOTS[g.slot].functional && !p.equipped[g.slot];
  if (wear) p.equipped[g.slot] = id;
  return { ok: true, uid, equipped: wear };
}

// Wear an owned (or loaned) item in its slot.
export function equip(p, id, now = 0) {
  const g = BY_ID[id];
  if (!g) return { ok: false, reason: 'unknown', message: 'That item does not exist.' };
  if (!usable(p, id, now)) return { ok: false, reason: 'not-owned', message: `You don't have ${g.name}.` };
  p.equipped ||= {};
  p.equipped[g.slot] = id;
  return { ok: true, slot: g.slot };
}
export function unequip(p, slot) {
  if (!SLOTS[slot]) return { ok: false, reason: 'bad-slot', message: 'There is no such slot.' };
  p.equipped ||= {};
  p.equipped[slot] = null;
  return { ok: true, slot };
}

// Equipped items the player may use right now, by slot.
export function equippedItems(p, now = 0) {
  const out = {};
  for (const slot of SLOT_ORDER) {
    const id = p?.equipped?.[slot];
    if (id && BY_ID[id] && BY_ID[id].slot === slot && usable(p, id, now)) out[slot] = BY_ID[id];
  }
  return out;
}
// Ids of what is worn, for src/looks.js kitFromLook(look, { equipped }).
export const equippedIds = (p, now = 0) => Object.fromEntries(Object.entries(equippedItems(p, now)).map(([s, g]) => [s, g.id]));

// The look the renderer should draw: the base look (the creator's choices)
// with headwear and eyewear taken from the Locker when something is worn there.
export function wornLook(p, now = 0) {
  const it = equippedItems(p, now);
  return { ...(p?.look || {}), ...(it.head ? { headwear: it.head.headwear } : {}), glasses: it.eyes ? true : !!p?.look?.glasses };
}

// The highest gear tier that counts at the player's arena.
export const tierCap = (p) => ARENA_BY_ID[p?.ladder?.arena]?.gearTier ?? 1;

// The match modifier for this player's equipped gear (architecture section 3.3).
// opts: { now, maxTier } (maxTier defaults to the arena's tier lock).
export function gearMod(p, opts = {}) {
  const items = Object.values(equippedItems(p, opts.now ?? 0));
  return modFromItems(items, opts.maxTier ?? tierCap(p));
}

// Matchmaking: the sum of effective tiers of the four functional slots (0-16).
export function gearTier(p, opts = {}) {
  const cap = opts.maxTier ?? tierCap(p);
  const it = equippedItems(p, opts.now ?? 0);
  return FUNCTIONAL_SLOTS.reduce((s, slot) => s + Math.min(it[slot]?.tier || 0, cap), 0);
}
