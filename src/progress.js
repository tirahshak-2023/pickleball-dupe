// What a match earns: XP and levels, coins, rating, gear drops, achievements
// and career progress. Pure functions on the profile so they can be tested
// headless and later run on a server.
import { BY_ID, PRICE, rollItem, dayKey, seeded, gearStats } from './gear.js';
import { applyLifeResult, train } from './career-life.js';
import { EVENTS, EVENT_BY_ID, RIVALS, ARENAS, ARENA_ORDER, FREE_ARENAS, ARENA_PRICE, currentMatch } from './career.js';

export const LEVEL_CAP = 50;
export const xpToNext = (level) => 450 + 160 * level;
const DIFF_RATING = { easy: 850, medium: 1100, hard: 1350, pro: 1600 };
const DIFF_MULT = { easy: 0.6, medium: 1, hard: 1.4, pro: 1.8 };
const ONLINE_MULT = 1.2;
// every five levels: a pack of food and first aid
const LEVEL_PACK = { banana: 2, drink: 1, shake: 1 };

export const TITLES = [
  [1, 'Rookie'], [5, 'Club Player'], [10, 'Contender'], [16, 'Tour Regular'], [24, 'Seeded Pro'], [34, 'Elite'], [45, 'Legend'],
];
export const titleFor = (level) => TITLES.filter(([l]) => level >= l).pop()[1];

export const ACHIEVEMENTS = [
  { id: 'first-win', name: 'First Win', desc: 'Win your first match.', coins: 100 },
  { id: 'ace', name: 'Untouchable', desc: 'Serve an ace.', coins: 50 },
  { id: 'rally-15', name: 'Marathon', desc: 'Play a 15-shot rally.', coins: 75 },
  { id: 'rally-30', name: 'Iron Lungs', desc: 'Play a 30-shot rally.', coins: 200 },
  { id: 'speed-50', name: 'Heater', desc: 'Hit a shot at 50 mph or faster.', coins: 75 },
  { id: 'shutout', name: 'Bagel', desc: 'Win a game 11-0.', coins: 250 },
  { id: 'comeback', name: 'Never Out', desc: 'Win a game after trailing by 5 or more.', coins: 200 },
  { id: 'beat-pro', name: 'Giant Killer', desc: 'Beat a Pro-level rival.', coins: 300 },
  { id: 'streak-5', name: 'On Fire', desc: 'Win 5 matches in a row.', coins: 250 },
  { id: 'title-1', name: 'Silverware', desc: 'Win your first career title.', coins: 200 },
  { id: 'title-all', name: 'World Champion', desc: 'Win the World Tour Finals.', coins: 1500 },
  { id: 'collector', name: 'Collector', desc: 'Own 15 different items.', coins: 150 },
  { id: 'legendary', name: 'Legendary', desc: 'Own a legendary item.', coins: 300 },
  { id: 'level-10', name: 'Contender', desc: 'Reach level 10.', coins: 300 },
  { id: 'daily-3', name: 'Regular', desc: 'Complete 3 daily challenges.', coins: 200 },
  { id: 'all-arenas', name: 'Globetrotter', desc: 'Unlock every arena.', coins: 400 },
  { id: 'league-champ', name: 'League Champions', desc: 'Finish a league season in first place.', coins: 400 },
  { id: 'first-cap', name: 'Capped', desc: 'Play a match for your national team.', coins: 300 },
];
export const ACH_BY_ID = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));

export function grantItem(profile, id) {
  const uid = profile.nextUid++;
  profile.inventory.push({ uid, id, got: Date.now() });
  const slot = BY_ID[id]?.slot;
  // equip it straight away if the slot is empty
  if (slot && !profile.equipped[slot]) profile.equipped[slot] = id;
  return uid;
}

export const owns = (profile, id) => profile.inventory.some((i) => i.id === id);

// Equipped item ids by slot (resolved, so a missing item doesn't crash anything).
// Gear on loan from the player's crew counts as theirs while the loan lasts (src/crew-service.js).
export const loanedIds = (profile) => (profile.crew && Date.now() < (profile.crew.loanUntil || 0) ? profile.crew.loans || [] : []);
export const usable = (profile, id) => owns(profile, id) || loanedIds(profile).includes(id);
export const equippedIds = (profile) => Object.fromEntries(Object.entries(profile.equipped).filter(([, id]) => id && BY_ID[id] && usable(profile, id)));
export const profileGear = (profile) => gearStats(equippedIds(profile));

function addXp(profile, xp) {
  const ups = [];
  profile.xp += xp;
  while (profile.level < LEVEL_CAP && profile.xp >= xpToNext(profile.level)) {
    profile.xp -= xpToNext(profile.level);
    profile.level++;
    ups.push(profile.level);
  }
  if (profile.level >= LEVEL_CAP) profile.xp = Math.min(profile.xp, xpToNext(LEVEL_CAP));
  return ups;
}

function unlock(profile, id, out) {
  if (profile.achievements[id] || !ACH_BY_ID[id]) return;
  profile.achievements[id] = Date.now();
  profile.coins += ACH_BY_ID[id].coins;
  out.push(ACH_BY_ID[id]);
}

// Daily challenge: same for everyone on a given day.
const MODIFIERS = [
  { id: 'none', name: 'Standard Rules', desc: 'No twist. Just win.' },
  { id: 'aces', name: 'Ace Bounty', desc: '+60 coins per ace.' },
  { id: 'short', name: 'Upset Alert', desc: 'Your opponent plays one level above their usual rating.' },
  { id: 'gearless', name: 'Stock Paddle', desc: 'Gear and fuel off. Pure skill.' },
];
export function dailyChallenge(day = dayKey()) {
  const r = seeded([...day].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261));
  const ids = Object.keys(RIVALS);
  const rivalId = ids[Math.floor(r() * ids.length)];
  // only the free arenas, so nobody is sent to a venue they don't own
  const arena = FREE_ARENAS[Math.floor(r() * FREE_ARENAS.length)];
  const modifier = MODIFIERS[Math.floor(r() * MODIFIERS.length)];
  return { day, rivalId, rival: RIVALS[rivalId], arena, modifier, coins: 200, xp: 250, fuel: 'banana' };
}

// result: { won, mode: 'quick'|'career'|'daily', difficulty, doubles, score: {for, against} (points over the match),
//   games: [{near, far}], stats: { aces, winners, fastestMph, longest }, maxDeficit }
export function applyResult(profile, result) {
  const out = { xp: 0, coins: 0, items: [], levelUps: [], achievements: [], rating: 0, career: null, notes: [] };
  const st = profile.stats;
  const mult = result.mode === 'online' ? ONLINE_MULT : DIFF_MULT[result.difficulty] || 1;
  st.matches++;
  st.points += result.score.for;
  st.pointsLost += result.score.against;
  st.aces += result.stats.aces;
  st.winners += result.stats.winners;
  st.longestRally = Math.max(st.longestRally, result.stats.longest);
  st.fastest = Math.max(st.fastest, Math.round(result.stats.fastestMph));
  if (result.won) {
    st.wins++;
    st.streak++;
    st.bestStreak = Math.max(st.bestStreak, st.streak);
  } else st.streak = 0;

  // paid per game, so best-of-3 and short online games pay at the same rate
  const target = result.target || 11;
  const games = result.games?.length ? result.games : [{ near: result.score.for, far: result.score.against }];
  let gameCoins = 0, gameXp = 0;
  for (const g of games) {
    const won = g.near > g.far;
    gameCoins += target * (won ? 4.5 : 1.5);
    gameXp += target * (won ? 11 : 4);
  }
  let coins = Math.round(mult * (3 * result.score.for + gameCoins + (result.won && games.length > 1 ? 20 : 0)));
  let xp = Math.round(mult * (8 * result.score.for + gameXp)) + result.stats.winners * 4 + result.stats.aces * 8;
  if (result.practiceXp > 0) { xp += result.practiceXp; out.notes.push(`Crew practice court: +${result.practiceXp} XP`); }
  // a crew training week adds a share of XP (never power or accuracy); result.xpBonus is 0.2 while it runs
  if (result.xpBonus > 0 && result.mode !== 'online') { const extra = Math.round(xp * Math.min(0.5, result.xpBonus)); xp += extra; out.notes.push(`Crew training week: +${extra} XP`); }

  // rating (Elo against the rival's level)
  if (!result.doubles) {
    const opp = DIFF_RATING[result.difficulty] || 1100;
    const exp = 1 / (1 + Math.pow(10, (opp - profile.rating) / 400));
    out.rating = Math.round(32 * ((result.won ? 1 : 0) - exp));
    profile.rating = Math.max(100, profile.rating + out.rating);
  }

  if (result.mode === 'daily') {
    const dc = dailyChallenge();
    if (result.won && profile.daily.day === dc.day && !profile.daily.done) {
      profile.daily.done = true;
      profile.daily.count = (profile.daily.count || 0) + 1;
      xp += dc.xp;
      coins += dc.coins;
      profile.bag[dc.fuel] = (profile.bag[dc.fuel] || 0) + 1;
      if (dc.modifier.id === 'aces') coins += result.stats.aces * 60;
      out.notes.push('Daily challenge complete');
      if (profile.daily.count >= 3) unlock(profile, 'daily-3', out.achievements);
    }
  }

  // gear: a win in any mode can drop something; career rounds drop more often
  const owned = profile.inventory.map((i) => i.id);
  const dropChance = result.mode === 'online' ? 0 : result.won ? (result.mode === 'career' ? 0.4 : 0.25) : 0.05;
  if (Math.random() < dropChance) {
    const luck = { easy: 0, medium: 0.25, hard: 0.6, pro: 1 }[result.difficulty] || 0;
    const item = rollItem(Math.random, 'common', luck, owned);
    coins += award(profile, item.id, out);
  }

  // career progress
  if (result.mode === 'career') {
    const cm = currentMatch(profile);
    if (cm) {
      const c = profile.career.current;
      c.results.push({ rival: cm.rivalId, won: result.won, games: result.games });
      const rec = profile.career.events[cm.ev.id] || (profile.career.events[cm.ev.id] = { best: -1, won: false, plays: 0 });
      if (result.won && cm.round === cm.ev.rounds.length - 1) {
        // champion
        rec.best = 3;
        const first = !rec.won;
        rec.won = true;
        rec.plays++;
        profile.career.current = null;
        st.titles++;
        if (!profile.career.trophies.includes(cm.ev.id)) profile.career.trophies.push(cm.ev.id);
        const rw = cm.ev.reward;
        xp += first ? rw.xp : Math.round(rw.xp * 0.25);
        coins += first ? rw.coins : Math.round(rw.coins * 0.25);
        // the guaranteed prize is for the first title only (no farming the Park League)
        if (first) coins += award(profile, rollItem(Math.random, rw.floor, 0.5, owned.concat(out.items)).id, out);
        const nextEv = EVENTS.find((e) => e.tier === cm.ev.tier + 1);
        // winning at a venue you haven't bought unlocks it for free
        const arena = !profile.arenas.includes(cm.ev.arena) ? cm.ev.arena : null;
        if (arena) profile.arenas.push(arena);
        out.career = { kind: 'champion', ev: cm.ev, first, next: first ? nextEv : null, arena };
        unlock(profile, 'title-1', out.achievements);
        if (cm.ev.id === 'world-finals') {
          unlock(profile, 'title-all', out.achievements);
          if (!owns(profile, 'kt-gold')) award(profile, 'kt-gold', out);
        }
      } else if (result.won) {
        c.round++;
        rec.best = Math.max(rec.best, c.round);
        const nm = currentMatch(profile);
        out.career = { kind: 'advance', ev: cm.ev, next: nm };
      } else {
        rec.plays++;
        rec.best = Math.max(rec.best, cm.round);
        profile.career.current = null;
        out.career = { kind: 'out', ev: cm.ev, round: cm.roundName };
      }
    }
  }

  // career life: Purse, club pay, league table and the national team (src/career-life.js)
  const lf = applyLifeResult(profile, result, { eventId: out.career?.ev?.id, champion: out.career?.kind === 'champion', first: out.career?.first }, +new Date(result.now || Date.now()));
  out.purse = lf.purse;
  out.life = lf;
  out.notes.push(...lf.notes);
  if (lf.league?.champion) unlock(profile, 'league-champ', out.achievements);
  if (lf.national) unlock(profile, 'first-cap', out.achievements);

  // achievements from this match
  if (result.won) unlock(profile, 'first-win', out.achievements);
  if (result.stats.aces > 0) unlock(profile, 'ace', out.achievements);
  if (result.stats.longest >= 15) unlock(profile, 'rally-15', out.achievements);
  if (result.stats.longest >= 30) unlock(profile, 'rally-30', out.achievements);
  if (result.stats.fastestMph >= 50) unlock(profile, 'speed-50', out.achievements);
  if (result.games.some((g) => g.near >= 11 && g.far === 0)) unlock(profile, 'shutout', out.achievements);
  if (result.won && result.maxDeficit >= 5) unlock(profile, 'comeback', out.achievements);
  if (result.won && result.difficulty === 'pro') unlock(profile, 'beat-pro', out.achievements);
  if (st.streak >= 5) unlock(profile, 'streak-5', out.achievements);

  // play streak: a match on consecutive days, with a small bonus for each day it runs
  const today = dayKey(result.now || new Date());
  const ps = profile.playStreak ||= { last: '', days: 0, best: 0 };
  if (ps.last !== today) {
    const y = new Date(result.now || Date.now()); y.setDate(y.getDate() - 1);
    ps.days = ps.last === dayKey(y) ? ps.days + 1 : 1;
    ps.last = today;
    ps.best = Math.max(ps.best, ps.days);
    if (ps.days > 1) {
      const bonus = Math.min(150, 25 * ps.days);
      coins += bonus;
      out.notes.push(`${ps.days}-day streak: +${bonus} coins`);
    }
  }
  out.streak = ps.days;

  profile.coins += coins;
  out.xp = xp;
  out.coins = coins;
  out.levelUps = addXp(profile, xp);
  // a level-up is worth a little something too
  for (const lv of out.levelUps) {
    profile.coins += 75;
    out.coins += 75;
    if (lv % 5 === 0) {
      for (const [id, n] of Object.entries(LEVEL_PACK)) profile.bag[id] = (profile.bag[id] || 0) + n;
      out.notes.push('Level pack: 2 bananas, an electrolyte drink and a recovery shake');
    }
  }
  checkCollection(profile, out.achievements);
  if (profile.level >= 10) unlock(profile, 'level-10', out.achievements);
  return out;
}

// A coached training session: Purse and energy in, XP out (career-life.js sets the rules).
export function trainWithCoach(profile, now = Date.now()) {
  const r = train(profile, now);
  if (!r.ok) return r;
  return { ok: true, xp: r.xp, levelUps: addXp(profile, r.xp) };
}

// ---------------------------------------------------------------- arenas
export const ownsArena = (profile, id) => profile.arenas.includes(id);
export const arenaPrice = (id) => ARENA_PRICE[id] || 0;

// Buy a locked arena with coins. Returns { ok, reason?, achievements }.
export function buyArena(profile, id) {
  if (!ARENAS[id]) return { ok: false, reason: 'unknown' };
  if (ownsArena(profile, id)) return { ok: false, reason: 'owned' };
  const price = arenaPrice(id);
  if (!price) return { ok: false, reason: 'not-for-sale' };
  if (profile.coins < price) return { ok: false, reason: 'coins', short: price - profile.coins };
  profile.coins -= price;
  profile.arenas.push(id);
  return { ok: true, achievements: checkCollection(profile) };
}

// A new item goes in the locker; a duplicate is sold back for a quarter of its price.
function award(profile, id, out) {
  if (owns(profile, id)) {
    const refund = Math.round(PRICE[BY_ID[id].rarity] * 0.25);
    out.notes.push(`Duplicate ${BY_ID[id].name} sold for ${refund} coins`);
    return refund;
  }
  grantItem(profile, id);
  out.items.push(id);
  return 0;
}

export function checkCollection(profile, list = []) {
  if (new Set(profile.inventory.map((i) => i.id)).size >= 15) unlock(profile, 'collector', list);
  if (profile.inventory.some((i) => BY_ID[i.id]?.rarity === 'legendary')) unlock(profile, 'legendary', list);
  if (ARENA_ORDER.every((a) => profile.arenas.includes(a))) unlock(profile, 'all-arenas', list);
  return list;
}

export { EVENT_BY_ID };
