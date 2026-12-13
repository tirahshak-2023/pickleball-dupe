// Career food and drink: what the athlete eats and drinks this week (water,
// electrolytes, shakes, snacks, meals, local dishes, and the club canteen at
// higher levels). The game gives hints, never rules: every choice stays open
// and is shown only as up and down arrows. body.js reads the week's
// nutrition and hydration scores (recovery, stamina capacity, injury risk,
// healing) and the staged return reads the tags "diet" and "diet-plan".
//
// Grounding: carbohydrate needs rise with training load and protein supports
// repair (Thomas, Erdman & Burke 2016, ACSM/AND/DC position stand, MSSE
// 48:543-568); losing more than about 2% of body mass in fluid impairs
// performance (Sawka et al. 2007, ACSM position stand, MSSE 39:377-390);
// chronic under-fuelling (low energy availability) raises injury and bone
// stress risk (Mountjoy et al. 2018, IOC consensus on RED-S, BJSM 52:687-697).

export const FOOD = {
  PICKS: 4, // food and drink choices that set the week's eating
  BASE_NUTRITION: 0.5, // "whatever is around" when nothing is chosen
  BASE_HYDRATION: 0.5,
  DRY_HYDRATION: 0.4, // hydration when food is chosen but no drinks at all
  CARB_NEED: [0.35, 0.8], // carbohydrate need from an easy week to a very heavy one
  HEAVY_LOAD: 2500, // weekly load (AU) treated as very heavy for fuel needs
  PROTEIN_NEED: 0.45, // protein need in an ordinary week
  PROTEIN_EXTRA: 0.2, // extra protein need when healing or building strength
  VEG_NEED: 0.4, // fruit and vegetables (micronutrients)
  HYDRATION_NEED: 0.5, // fluids in an ordinary week
  HYDRATION_EXTRA: 0.25, // extra fluids in a heavy, hot or travelling week
  WEIGHTS: { carb: 0.36, protein: 0.36, veg: 0.28 }, // how the nutrition score is made up
  JUNK_FREE: 0.15, // junk food that costs nothing (a treat is fine)
  JUNK_PENALTY: 0.3, // nutrition lost per unit of junk beyond that
  DEFICIT_PENALTY: 0.4, // nutrition lost by skipping meals
  DEFICIT_RISK: 1.15, // injury risk while under-fuelled (low energy availability)
  HEAVY_RISK: 1.03, // sluggish from heavy food before a match
  HEAVY_FROM: 0.5, // heavy food (sum) from which the sluggish effect shows
  GOOD_DIET: 0.7, // nutrition score that counts as eating well ("diet" tag)
  RECOVERY_PER_POINT: 16, // fatigue points recovered per unit of nutrition above 0.5
};

// Generic food and drink. Profile values are rough shares of a week's need
// that one choice covers: carb, protein, veg, hydration, electrolytes, junk,
// heavy (slow to digest), deficit (skipping meals). cost: Career money a week.
export const FOODS = {
  water: { name: 'Water through the day', kind: 'drink', hydration: 0.45, cost: 0 },
  electrolytes: { name: 'Electrolyte drinks', kind: 'drink', hydration: 0.35, electrolytes: 0.5, carb: 0.05, cost: 20 },
  'protein-shake': { name: 'Protein shakes', kind: 'shake', protein: 0.35, cost: 25 },
  'recovery-shake': { name: 'Recovery shakes (carbs and protein)', kind: 'shake', protein: 0.25, carb: 0.25, cost: 30 },
  'fruit-nuts': { name: 'Fruit, nuts and yoghurt', kind: 'snack', carb: 0.15, protein: 0.1, veg: 0.25, cost: 15 },
  'energy-bars': { name: 'Energy bars', kind: 'snack', carb: 0.25, junk: 0.1, cost: 15 },
  sweets: { name: 'Sweets and pastries', kind: 'snack', carb: 0.15, junk: 0.35, cost: 10 },
  'balanced-meals': { name: 'Home-cooked balanced meals', kind: 'meal', carb: 0.35, protein: 0.35, veg: 0.4, cost: 70 },
  'pasta-rice': { name: 'Big pasta and rice dinners', kind: 'meal', carb: 0.5, protein: 0.1, veg: 0.05, cost: 40 },
  'lean-protein': { name: 'Grilled fish, chicken or beans with greens', kind: 'meal', protein: 0.45, veg: 0.35, carb: 0.1, cost: 65 },
  takeaway: { name: 'Takeaway and fried food', kind: 'meal', carb: 0.25, protein: 0.15, junk: 0.5, heavy: 0.4, cost: 45 },
  'skip-meals': { name: 'Skipping meals to save time', kind: 'meal', deficit: 1, cost: 0 },
};

// Local dishes of the Career world's nations (one everyday, one indulgent each).
export const LOCAL_DISHES = {
  USA: [{ id: 'grain-bowl', name: 'Chicken grain bowl', carb: 0.35, protein: 0.35, veg: 0.3, cost: 45 }, { id: 'burger-fries', name: 'Burger and fries', carb: 0.3, protein: 0.25, junk: 0.45, heavy: 0.4, cost: 40 }],
  CAN: [{ id: 'salmon-wild-rice', name: 'Salmon with wild rice', protein: 0.4, carb: 0.3, veg: 0.15, cost: 50 }, { id: 'poutine', name: 'Poutine', carb: 0.3, junk: 0.5, heavy: 0.45, cost: 20 }],
  MEX: [{ id: 'fish-tacos', name: 'Fish tacos', protein: 0.3, carb: 0.3, veg: 0.15, cost: 30 }, { id: 'pozole', name: 'Pozole', protein: 0.25, carb: 0.3, veg: 0.15, hydration: 0.1, cost: 30 }],
  BRA: [{ id: 'rice-beans', name: 'Rice, beans and grilled chicken', carb: 0.4, protein: 0.4, veg: 0.15, cost: 35 }, { id: 'feijoada', name: 'Feijoada', protein: 0.35, carb: 0.3, heavy: 0.45, junk: 0.2, cost: 40 }],
  GBR: [{ id: 'jacket-potato', name: 'Jacket potato with beans', carb: 0.4, protein: 0.2, cost: 15 }, { id: 'fish-chips', name: 'Fish and chips', protein: 0.25, carb: 0.3, junk: 0.45, heavy: 0.4, cost: 30 }],
  ESP: [{ id: 'paella', name: 'Seafood paella', carb: 0.4, protein: 0.3, veg: 0.15, cost: 45 }, { id: 'gazpacho', name: 'Gazpacho', veg: 0.35, hydration: 0.15, cost: 20 }],
  FRA: [{ id: 'nicoise', name: 'Salade niçoise', protein: 0.3, veg: 0.4, carb: 0.1, cost: 40 }, { id: 'croissants', name: 'Croissants and pastries', carb: 0.2, junk: 0.35, cost: 15 }],
  GER: [{ id: 'rye-quark', name: 'Rye bread with quark and vegetables', carb: 0.3, protein: 0.3, veg: 0.2, cost: 25 }, { id: 'schnitzel', name: 'Schnitzel and fries', protein: 0.3, carb: 0.3, junk: 0.4, heavy: 0.4, cost: 40 }],
  ITA: [{ id: 'pasta-pomodoro', name: 'Pasta al pomodoro', carb: 0.5, veg: 0.15, cost: 25 }, { id: 'minestrone', name: 'Minestrone', veg: 0.4, carb: 0.2, hydration: 0.1, cost: 20 }],
  SWE: [{ id: 'salmon-potatoes', name: 'Salmon with potatoes and dill', protein: 0.4, carb: 0.3, veg: 0.15, cost: 50 }, { id: 'cinnamon-buns', name: 'Cinnamon buns', carb: 0.2, junk: 0.35, cost: 10 }],
  NGA: [{ id: 'jollof-fish', name: 'Jollof rice with grilled fish', carb: 0.45, protein: 0.3, veg: 0.1, cost: 35 }, { id: 'moi-moi', name: 'Moi moi (steamed bean pudding)', protein: 0.3, carb: 0.2, cost: 20 }],
  IND: [{ id: 'dal-rice', name: 'Dal, rice and vegetables', carb: 0.4, protein: 0.25, veg: 0.3, cost: 25 }, { id: 'idli-sambar', name: 'Idli and sambar', carb: 0.35, protein: 0.15, veg: 0.2, hydration: 0.05, cost: 20 }],
  JPN: [{ id: 'fish-set', name: 'Grilled fish set meal', protein: 0.4, carb: 0.3, veg: 0.3, cost: 45 }, { id: 'ramen', name: 'Ramen', carb: 0.4, protein: 0.15, junk: 0.25, heavy: 0.3, cost: 30 }],
  SGP: [{ id: 'chicken-rice', name: 'Chicken rice', carb: 0.4, protein: 0.3, cost: 20 }, { id: 'laksa', name: 'Laksa', carb: 0.3, protein: 0.2, heavy: 0.35, junk: 0.2, cost: 25 }],
  AUS: [{ id: 'eggs-toast', name: 'Eggs and avocado on toast', protein: 0.3, carb: 0.25, veg: 0.15, cost: 30 }, { id: 'meat-pie', name: 'Meat pie', protein: 0.2, carb: 0.25, junk: 0.35, heavy: 0.35, cost: 20 }],
  PHI: [{ id: 'sinigang', name: 'Sinigang (sour soup)', protein: 0.3, veg: 0.3, hydration: 0.15, cost: 25 }, { id: 'adobo-rice', name: 'Chicken adobo with rice', protein: 0.35, carb: 0.35, heavy: 0.2, cost: 25 }],
};

// The club canteen at higher levels: sponsored food under the physio's rules
// (balanced plates; a rehab menu while injured). Free to the player.
export const CANTEEN = {
  'canteen-plate': { name: 'Club canteen plate (physio-approved)', kind: 'canteen', carb: 0.4, protein: 0.4, veg: 0.4, hydration: 0.1, cost: 0 },
  'canteen-rehab': { name: 'Canteen rehab menu (protein and greens)', kind: 'canteen', carb: 0.25, protein: 0.5, veg: 0.45, cost: 0, injuredOnly: true },
};

export const FOOD_HINT_WORDS = {
  hydration: 'Hydration', cramp: 'Cramp risk', repair: 'Muscle repair', energy: 'Energy for heavy weeks',
  recovery: 'Recovery', freshness: 'Freshness before matches', injury: 'Injury risk', money: 'Money',
};
const hint = (what, dir, big = false) => ({ what, dir, big, text: FOOD_HINT_WORDS[what] });

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const r3 = (x) => Math.round(x * 1000) / 1000;
const lerp = (a, b, t) => a + (b - a) * t;

// Every item by id, with its country if it is a local dish.
function catalog() {
  const out = {};
  for (const [id, f] of Object.entries(FOODS)) out[id] = { id, ...f, local: null };
  for (const [code, list] of Object.entries(LOCAL_DISHES)) for (const d of list) out[d.id] = { kind: 'local', ...d, local: code };
  for (const [id, f] of Object.entries(CANTEEN)) out[id] = { id, ...f, local: null };
  return out;
}
const ITEMS = catalog();

// Arrows for one item.
export function itemHints(id) {
  const f = ITEMS[id];
  if (!f) return [];
  const out = [];
  if ((f.hydration || 0) >= 0.3) out.push(hint('hydration', 'up'));
  if ((f.electrolytes || 0) >= 0.3) out.push(hint('cramp', 'down'));
  if ((f.protein || 0) >= 0.3) out.push(hint('repair', 'up'));
  if ((f.carb || 0) >= 0.3) out.push(hint('energy', 'up'));
  if ((f.veg || 0) >= 0.25 || ((f.protein || 0) >= 0.3 && (f.carb || 0) >= 0.3)) out.push(hint('recovery', 'up'));
  if ((f.junk || 0) >= 0.3) out.push(hint('recovery', 'down'));
  if ((f.heavy || 0) >= 0.3) out.push(hint('freshness', 'down'));
  if (f.deficit) { out.push(hint('energy', 'down', true)); out.push(hint('injury', 'up')); }
  if ((f.cost || 0) >= 60) out.push(hint('money', 'down'));
  return out;
}

// What can be eaten this week. ctx: { country (where the player is),
// canteen (club canteen available), injured }
export function foodOptions(ctx = {}) {
  const out = [];
  for (const id of Object.keys(FOODS)) out.push(view(id));
  const local = LOCAL_DISHES[String(ctx.country || '').toUpperCase()] || [];
  for (const d of local) out.push(view(d.id));
  if (ctx.canteen) for (const [id, f] of Object.entries(CANTEEN)) if (!f.injuredOnly || ctx.injured) out.push(view(id));
  return out;
}
const view = (id) => ({ id, name: ITEMS[id].name, kind: ITEMS[id].kind, local: ITEMS[id].local, cost: ITEMS[id].cost || 0, hints: itemHints(id) });

// The week's needs, from load and circumstances.
function needs(ctx) {
  const load = clamp((ctx.load || 0) / FOOD.HEAVY_LOAD, 0, 1);
  return {
    carb: lerp(FOOD.CARB_NEED[0], FOOD.CARB_NEED[1], load),
    protein: FOOD.PROTEIN_NEED + (ctx.injured || ctx.strength ? FOOD.PROTEIN_EXTRA : 0),
    veg: FOOD.VEG_NEED,
    hydration: FOOD.HYDRATION_NEED + (load > 0.6 || ctx.hot || ctx.travelling ? FOOD.HYDRATION_EXTRA : 0),
  };
}

// The nutritionist's suggestions for the week (words only, never rules).
// Returns [{ text, items: [id] }]; empty without a nutritionist.
export function nutritionPlan(ctx = {}) {
  if (!ctx.nutritionist) return [];
  const out = [];
  const n = needs(ctx);
  if (n.carb >= 0.6) out.push({ text: 'A heavy week: more carbohydrate at dinner to refuel.', items: ['pasta-rice', 'recovery-shake'] });
  if (ctx.injured) out.push({ text: 'You are healing: protein and greens at every meal.', items: [ctx.canteen ? 'canteen-rehab' : 'lean-protein', 'protein-shake'] });
  else if (ctx.strength) out.push({ text: 'Strength block: a protein shake after the gym helps.', items: ['protein-shake'] });
  if (n.hydration > FOOD.HYDRATION_NEED) out.push({ text: 'Hot, heavy or travelling: drink more, with electrolytes on match days.', items: ['electrolytes', 'water'] });
  if (!out.length) out.push({ text: 'Keep it balanced: proper meals, water, fruit.', items: [ctx.canteen ? 'canteen-plate' : 'balanced-meals', 'water'] });
  return out;
}

// The effect of the week's choices. items: [id] (up to FOOD.PICKS count).
// ctx: { load (week's load so far, AU), injured, strength, hot, travelling,
// canteen, nutrition (staff multiplier, 1 = none), nutritionist (on staff),
// nutritionPlan (a session with the nutritionist this week) }.
// Returns { nutrition, hydration, recovery, nextRisk, deficit, money, tags, hints }.
export function foodEffect(items = [], ctx = {}) {
  const picks = (items || []).filter((id) => ITEMS[id]).slice(0, FOOD.PICKS);
  const n = needs(ctx);
  const sum = { carb: 0, protein: 0, veg: 0, hydration: 0, junk: 0, heavy: 0, deficit: 0, electrolytes: 0, cost: 0 };
  for (const id of picks) for (const k of Object.keys(sum)) sum[k] += ITEMS[id][k] || 0;
  let nutrition = FOOD.BASE_NUTRITION;
  let hydration = FOOD.BASE_HYDRATION;
  if (picks.length) {
    const cov = (k) => Math.min(1, sum[k] / n[k]);
    nutrition = FOOD.WEIGHTS.carb * cov('carb') + FOOD.WEIGHTS.protein * cov('protein') + FOOD.WEIGHTS.veg * cov('veg');
    nutrition -= Math.max(0, sum.junk - FOOD.JUNK_FREE) * FOOD.JUNK_PENALTY + sum.deficit * FOOD.DEFICIT_PENALTY;
    hydration = sum.hydration > 0 ? FOOD.DRY_HYDRATION + (1 - FOOD.DRY_HYDRATION) * cov('hydration') : FOOD.DRY_HYDRATION;
  }
  // a nutritionist gets more out of the same food
  const m = Math.max(1, ctx.nutrition || 1);
  nutrition = 1 - (1 - clamp(nutrition, 0, 1)) / m;
  nutrition = clamp(nutrition, 0, 1);
  hydration = clamp(hydration + (sum.electrolytes > 0 ? 0.05 : 0), 0, 1);
  const tags = [];
  if (nutrition >= FOOD.GOOD_DIET) tags.push('diet');
  const plan = nutritionPlan(ctx);
  const followed = plan.length > 0 && plan.every((s) => s.items.some((id) => picks.includes(id)));
  if (ctx.nutritionPlan || followed || (ctx.canteen && ctx.injured && picks.includes('canteen-rehab'))) tags.push('diet-plan');
  const deficit = sum.deficit > 0;
  const nextRisk = deficit ? FOOD.DEFICIT_RISK : sum.heavy >= FOOD.HEAVY_FROM ? FOOD.HEAVY_RISK : 1;
  const out = {
    nutrition: r3(nutrition), hydration: r3(hydration), recovery: r3((nutrition - 0.5) * FOOD.RECOVERY_PER_POINT),
    nextRisk, deficit, money: -sum.cost, tags, hints: [],
  };
  if (nutrition >= FOOD.GOOD_DIET) out.hints.push(hint('recovery', 'up'));
  else if (nutrition < 0.45) out.hints.push(hint('recovery', 'down'));
  if (hydration >= 0.75) out.hints.push(hint('hydration', 'up'));
  else if (hydration < 0.5) out.hints.push(hint('hydration', 'down'));
  if (deficit) out.hints.push(hint('injury', 'up'));
  return out;
}

export const foodItem = (id) => (ITEMS[id] ? { ...ITEMS[id] } : null);
