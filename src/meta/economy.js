// Every tunable number of the Quick Play / Online / Crew economy: Coins per
// result, chests, prices, the free chest, quests, the season and the store.
// Plain data only (no imports), so every meta module, the tests and the
// economy simulation (test/economy-sim.mjs) read the same table.
// docs/economy.md explains each number in plain English, with measured results.

// One currency: Coins. Earned by playing, spent on chests, cosmetics, gear and
// Crew slots. Never bought with real money in this build; never buys Level.
export const START = {
  coins: 250, // Coins every new profile starts with (granted once, with the starter items)
  items: ['pd-driftwood', 'sh-runner', 'kt-polo', 'gr-tacky', 'hw-cap', 'hw-visor'], // the starter Locker
  equip: ['pd-driftwood', 'sh-runner', 'kt-polo', 'gr-tacky', 'hw-cap'], // worn from the first match
};

// Modes as named in the reward context (src/meta/rewards.js).
export const MODES = ['quick', 'online', 'online-friendly', 'crew-battle', 'crew-practice'];
export const RANKED_MODES = ['online', 'crew-battle']; // the only modes that move Level, drop chests and pay the ranked rates
export const PRACTICE_MODES = ['quick', 'online-friendly', 'crew-practice']; // small capped rewards, quests count

// Coins per match, by mode and result.
export const COINS = {
  quick: { win: 8, loss: 4 }, // Quick Play against bots
  'online-friendly': { win: 6, loss: 3 }, // a friendly with a followed player
  'crew-practice': { win: 6, loss: 3 }, // practice inside the Crew
  online: { win: 20, loss: 8 }, // Online ranked (one game to 5)
  'crew-battle': { win: 30, loss: 12 }, // a Crew battle match (team cup and treasury are paid by the Crew service)
  practiceDayCap: 80, // most Coins per day from Quick Play, friendlies and Crew practice together
  rankedDayCap: 200, // most match Coins per day from Online and Crew battles together (chests and quests are separate)
  forfeitStayer: 0.5, // share of the win Coins paid when the opponent leaves the match
  trainingWeek: 1.5, // Crew practice Coins (and their share of the practice cap) while the crew's training week runs
};

// Season points per match (the free season track), by mode and result.
export const SEASON_POINTS = {
  quick: { win: 3, loss: 1 },
  'online-friendly': { win: 2, loss: 1 },
  'crew-practice': { win: 2, loss: 1 },
  online: { win: 10, loss: 4 },
  'crew-battle': { win: 12, loss: 5 },
  practiceDayCap: 30, // most season points per day from practice modes together
  rankedDayCap: 120, // most season points per day from ranked matches together (quests are separate)
  forfeitStayer: 0.5, // share of the win points paid when the opponent leaves
};

// Chests. Rarity tiers in order; the same names as gear rarities.
export const CHEST_TYPES = ['common', 'rare', 'epic', 'legendary'];
export const CHESTS = {
  slots: 4, // chest slots on the hub
  hours: { common: 3, rare: 8, epic: 12, legendary: 24 }, // unlock timer by chest type
  cycle: { common: 28, rare: 8, epic: 3, legendary: 1 }, // each run of 40 dropped chests holds exactly these (order shuffled per player)
  coins: { common: [10, 20], rare: [40, 60], epic: [120, 180], legendary: [400, 500] }, // Coins inside at arena 1 (min, max)
  arenaCoinStep: 0.1, // +10% chest Coins for each arena above the first
  items: { common: 1, rare: 2, epic: 3, legendary: 4 }, // items inside, by chest type
  floor: { common: 'common', rare: 'rare', epic: 'epic', legendary: 'legendary' }, // the first item is at least this rare
  repeatMin: 0.5, // no chest when a repeat opponent's match counts for less than this share
  forfeitMinPoints: 4, // a win by forfeit drops a chest only if at least this many points were played
  speedUpPerHour: 60, // Coins per hour of unlock time skipped (charged by the minute)
  speedUpMin: 10, // the cheapest speed-up
};

// The free chest on the hub: refills on a timer, no slot needed, opens at once.
export const FREE_CHEST = {
  hours: 4, // one free chest every four hours
  max: 2, // at most two waiting (the timer pauses when two are waiting)
  start: 1, // a new profile finds one waiting
  coins: [5, 10], // Coins inside at arena 1 (scaled like chests)
  itemChance: 0.2, // chance of one item inside
};

// Item rarity weights by arena (index 0 = arena 1). Higher arenas find rarer items.
export const ITEM_RARITY_WEIGHTS = [
  { common: 75, rare: 22, epic: 3, legendary: 0 },
  { common: 70, rare: 25, epic: 5, legendary: 0 },
  { common: 64, rare: 28, epic: 7, legendary: 1 },
  { common: 58, rare: 30, epic: 10, legendary: 2 },
  { common: 52, rare: 31, epic: 14, legendary: 3 },
  { common: 46, rare: 32, epic: 18, legendary: 4 },
  { common: 40, rare: 33, epic: 22, legendary: 5 },
  { common: 35, rare: 33, epic: 26, legendary: 6 },
];

// Item prices (full price in Coins) and what a duplicate is worth.
export const ITEM_PRICE = { common: 300, rare: 900, epic: 2400, legendary: 6000 };
export const DUPLICATE_COINS = { common: 10, rare: 30, epic: 80, legendary: 200 }; // an item already owned turns into Coins

// The store. Everything costs Coins. Legendary items are never sold directly.
export const STORE = {
  chestPrice: { rare: 500, epic: 1500, legendary: 4000 }, // chests bought in the store open at once
  deals: [ // the daily deals, the same for everyone on the same day
    { kind: 'chest', type: 'common', free: true }, // the daily gift
    { kind: 'item', rarities: ['common', 'rare'] },
    { kind: 'item', rarities: ['rare'] },
    { kind: 'item', rarities: ['epic'] },
    { kind: 'chest', type: 'rare' },
  ],
  discounts: [0.1, 0.2, 0.3], // a paid deal is this much off (picked by the day's seed)
  priceStep: 5, // deal prices round to this many Coins
};

// Crew slots: a crew holds 20 for free; each slot above that costs more.
export const CREW_SLOTS = {
  freeCap: 20, // slots up to this size cost nothing
  maxCap: 30, // the largest a crew can grow
  firstPrice: 400, // the 21st slot
  step: 100, // each further slot costs this much more than the one before
};

// Quests: three daily and three weekly, rewarding variety rather than volume.
export const QUESTS = {
  daily: 3,
  weekly: 3,
  reward: {
    daily: { coins: 30, season: 15 },
    weekly: { coins: 120, season: 60 },
    allDailies: { coins: 40, season: 20 }, // bonus for finishing all three dailies
  },
  rerollsPerDay: 1, // one quest (daily or weekly) can be swapped each day
  statsOff: [], // summary keys (src/match-record.js) the match does not produce: quests that need them are not offered (none today)
};

// The season: a fixed length counted from a fixed first day.
export const SEASON = {
  anchor: [2026, 11, 30], // first day of Season 1 (Monday 30 November 2026, UTC)
  days: 28, // every season lasts exactly four weeks
  endMinRanked: 3, // ranked matches needed in a season to earn the season-end reward
  items: ['kt-tide', 'kt-blaze', 'kt-grove', 'kt-dusk'], // season kits, one per season in turn (top tier of the track)
};

// The free season track: tier n costs firstTier + step * (n - 1) more points.
export const SEASON_TRACK = {
  firstTier: 40,
  step: 4,
  rewards: [ // one entry per tier, in order (tier 1 first)
    { coins: 25 }, { coins: 25 }, { coins: 40 }, { coins: 40 }, { chest: 'common' },
    { coins: 50 }, { coins: 50 }, { coins: 50 }, { coins: 60 }, { chest: 'rare' },
    { coins: 60 }, { coins: 75 }, { coins: 75 }, { coins: 75 }, { chest: 'rare' },
    { coins: 90 }, { coins: 90 }, { coins: 100 }, { coins: 100 }, { chest: 'epic' },
    { coins: 100 }, { coins: 110 }, { coins: 110 }, { coins: 125 }, { chest: 'rare' },
    { coins: 125 }, { coins: 140 }, { coins: 150 }, { coins: 150 }, { item: 'season', chest: 'epic' },
  ],
};

// Season-end reward by the highest arena reached this season (index 0 = arena 1).
export const SEASON_END = [
  { coins: 100, chest: 'common' },
  { coins: 150, chest: 'common' },
  { coins: 200, chest: 'rare' },
  { coins: 300, chest: 'rare' },
  { coins: 400, chest: 'epic' },
  { coins: 550, chest: 'epic' },
  { coins: 750, chest: 'legendary' },
  { coins: 1000, chest: 'legendary' },
];
