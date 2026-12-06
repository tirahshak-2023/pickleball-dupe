// Career life: the world around the seven-event tour. Pure functions on the
// player's profile (profile.life), so they run headless and can later run on a
// server. Nothing here makes a player better at the game: energy, food and
// rest decide WHEN you can play, coaches give advice you may ignore, and
// clubs, leagues and the national team give you places to play.
//
//  Energy   100 points, refills 10 an hour of real time (a pure function of the
//           timestamps). Career matches cost energy; below the cost you rest
//           or eat. Food gives a little, capped per day with diminishing
//           returns, so snacking is no way round resting. Playing on low
//           energy starts the match tired (src/stamina.js already models that).
//  Purse    the career currency. Earned (prizes, club pay, league and national
//           fees), spent (entry fees, coach salary, club dues, training).
//           There is no function that buys Purse with coins or real money, and
//           none that turns it into coins. It buys no skill.
//  Coach    hired for a week for a salary in Purse. Gives scouting notes and
//           suggestions, faster energy refill and training sessions. Suggests,
//           never forces: nothing in the game reads a note.
//  Club     one at a time; dues in Purse; pay per match. Leaving is free.
//  League   eight clubs, seven rounds. You play your club's match for real;
//           the other fixtures are simulated from the aces' ratings.
//  National nation chosen by you, squad chosen by a committee from your record.
//           You may decline a call-up; nothing is held against you.
import { RIVALS, EVENTS, STYLES } from './career.js';

const HOUR = 3_600_000, DAY = 86_400_000;

export const ENERGY = {
  max: 100, perHour: 10,
  cost: { career: 20, league: 20, national: 25, training: 10 },
  // from this much energy up the match starts fresh; below it you start tired
  freshAt: 80,
  foodDayCap: 24, // most energy food can ever give in one day
  food: { banana: 6, drink: 4, shake: 10 },
  foodDecay: 0.7, // each extra item the same day gives this much of the one before
  trainingPerDay: 2,
};

export const FOOD_NAMES = { banana: 'Banana', drink: 'Electrolyte drink', shake: 'Recovery shake' };

// ---------------------------------------------------------------- state
export function freshLife(now = Date.now()) {
  return {
    energy: ENERGY.max, at: now,
    purse: 300, earned: 300, spent: 0, ledger: [],
    eaten: { day: '', n: 0, gained: 0 }, trained: { day: '', n: 0 },
    coach: null, club: null, season: null, leagueTitles: 0, seasonsPlayed: 0,
    nation: null, caps: 0, nationalWins: 0, national: { tour: null, declined: {}, done: {} },
    dismissed: {}, log: [], byStyle: {}, byLevel: {}, byMode: {},
  };
}
export function life(profile, now = Date.now()) {
  if (!profile.life) profile.life = freshLife(now);
  return profile.life;
}
const dayOf = (now) => { const d = new Date(now); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const fail = (reason, message, extra = {}) => ({ ok: false, reason, message, ...extra });

// ---------------------------------------------------------------- energy
export function regenPerHour(profile, now = Date.now()) {
  const c = activeCoach(profile, now);
  return ENERGY.perHour * (c ? COACHES[c.id].regen : 1);
}
export function energyOf(profile, now = Date.now()) {
  const L = life(profile, now);
  const hours = Math.max(0, now - L.at) / HOUR;
  return Math.min(ENERGY.max, L.energy + hours * regenPerHour(profile, now));
}
function setEnergy(profile, value, now) {
  const L = life(profile, now);
  L.energy = Math.max(0, Math.min(ENERGY.max, value));
  L.at = now;
}
export function msUntilEnergy(profile, need, now = Date.now()) {
  const e = energyOf(profile, now);
  return e >= need ? 0 : Math.ceil(((need - e) / regenPerHour(profile, now)) * HOUR);
}
export function fmtWait(ms) {
  const m = Math.ceil(ms / 60_000);
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`;
}

// Can a gated match start now? kind: career | league | national | training
export function canPlay(profile, kind, now = Date.now()) {
  const cost = ENERGY.cost[kind];
  const e = energyOf(profile, now);
  if (e >= cost) return { ok: true, energy: e, cost };
  const wait = msUntilEnergy(profile, cost, now);
  return fail('tired', `You are too tired to play. Rest for ${fmtWait(wait)}, or eat something.`, { energy: e, cost, wait });
}
// How fresh the match starts, 0.6 (nearly out) to 1 (fresh), from the energy you start with.
export const startEnergy = (energy) => (energy >= ENERGY.freshAt ? 1 : 0.6 + 0.4 * Math.max(0, energy) / ENERGY.freshAt);

// Pay the energy and return how fresh the match starts.
export function spendEnergy(profile, kind, now = Date.now()) {
  const g = canPlay(profile, kind, now);
  if (!g.ok) return g;
  setEnergy(profile, g.energy - g.cost, now);
  return { ok: true, start: startEnergy(g.energy), cost: g.cost, energy: g.energy - g.cost };
}

// Eat something from the bag. A little energy, capped each day, with
// diminishing returns: the second banana gives less than the first.
export function eat(profile, id, now = Date.now()) {
  const gain = ENERGY.food[id];
  if (!gain) return fail('not-food', 'That is not something you eat.');
  if (!(profile.bag[id] > 0)) return fail('none', `You have no ${FOOD_NAMES[id].toLowerCase()}. Buy one in the Pro Shop.`);
  const L = life(profile, now);
  const day = dayOf(now);
  if (L.eaten.day !== day) L.eaten = { day, n: 0, gained: 0 };
  const left = ENERGY.foodDayCap - L.eaten.gained;
  if (left <= 0.5) return fail('full', 'You have eaten enough for today. Rest is what you need now.');
  const e = energyOf(profile, now);
  if (e >= ENERGY.max - 0.5) return fail('fresh', 'You are fully rested already.');
  const g = Math.min(left, ENERGY.max - e, gain * ENERGY.foodDecay ** L.eaten.n);
  profile.bag[id]--;
  L.eaten.n++;
  L.eaten.gained += g;
  setEnergy(profile, e + g, now);
  return { ok: true, gained: Math.round(g * 10) / 10, energy: e + g, left: Math.max(0, ENERGY.foodDayCap - L.eaten.gained) };
}

// ---------------------------------------------------------------- Purse
// The only ways in are earn() calls made by prizes, pay and fees. Nothing
// converts coins (or anything bought) into Purse, or Purse into coins.
export function earn(profile, n, why, now = Date.now()) {
  const L = life(profile, now);
  const v = Math.max(0, Math.round(n));
  if (!v) return 0;
  L.purse += v; L.earned += v;
  L.ledger.unshift({ t: now, n: v, why });
  L.ledger.length = Math.min(L.ledger.length, 30);
  return v;
}
export function spend(profile, n, why, now = Date.now()) {
  const L = life(profile, now);
  const v = Math.round(n);
  if (v < 0) return fail('bad', 'Invalid amount.');
  if (L.purse < v) return fail('purse', `That costs ${v} Purse; you have ${L.purse}. Purse is earned in career matches.`, { short: v - L.purse });
  L.purse -= v; L.spent += v;
  if (v) { L.ledger.unshift({ t: now, n: -v, why }); L.ledger.length = Math.min(L.ledger.length, 30); }
  return { ok: true };
}
export const purseOf = (profile) => life(profile).purse;

// Entry fee for a tour event: free at tier 1, then it grows. Refused if you
// cannot pay, which cannot lock you out: every win pays Purse.
export const entryFee = (ev) => (ev.tier - 1) * 30;

// ---------------------------------------------------------------- coaches
export const COACHES = {
  rae: { id: 'rae', name: 'Coach Rae', blurb: 'The all-rounder from the Academy. Steady, honest, no tricks.', salary: 120, minLevel: 1, regen: 1.1, focus: null, trainXp: 90 },
  idris: { id: 'idris', name: 'Coach Idris', blurb: 'Kitchen specialist. Patience, soft hands, the third-shot drop.', salary: 200, minLevel: 5, regen: 1.15, focus: 'dinker', trainXp: 110 },
  vera: { id: 'vera', name: 'Coach Vera', blurb: 'Baseline power coach. Drives, resets and holding the middle.', salary: 200, minLevel: 5, regen: 1.15, focus: 'banger', trainXp: 110 },
  tomas: { id: 'tomas', name: 'Coach Tomas', blurb: 'Former touring physio. Recovery, sleep and a calm head.', salary: 320, minLevel: 10, regen: 1.3, focus: 'counter', trainXp: 120 },
};
export const COACH_WEEK = 7 * DAY;

export function activeCoach(profile, now = Date.now()) {
  const c = profile.life?.coach;
  return c && c.until > now ? c : null;
}
export function hireCoach(profile, id, now = Date.now()) {
  const co = COACHES[id];
  if (!co) return fail('unknown', 'Unknown coach.');
  if (profile.level < co.minLevel) return fail('level', `${co.name} works with players of level ${co.minLevel} and up.`);
  const L = life(profile, now);
  if (activeCoach(profile, now)) return fail('has-coach', 'You already have a coach this week.');
  const paid = spend(profile, co.salary, `${co.name} salary`, now);
  if (!paid.ok) return paid;
  L.coach = { id, since: now, until: now + COACH_WEEK };
  return { ok: true };
}
export function dismissCoach(profile, now = Date.now()) {
  const L = life(profile, now);
  L.coach = null;
  return { ok: true };
}

// What each play style is weak to, in the words a coach would use.
const SCOUT = {
  allround: 'No obvious weakness. Win by being the cleaner player: keep the ball low and wait for a mistake.',
  banger: 'Hates soft balls. Dink low into the kitchen and wait for a ball you can attack; do not trade drives.',
  dinker: 'Lives at the kitchen. Lift the ball deep with a lob now and then, and make them move backwards.',
  lobber: 'Pushes you back with deep lobs. Get back fast, then work up to the kitchen line.',
  counter: 'Turns your pace against you. Mix speeds, and take the ball early so they cannot counter.',
};
// Suggestions, never orders: nothing in the match reads these. Each one can
// be dismissed. ctx: { rivalId?, kind? }
export function coachNotes(profile, ctx = {}, now = Date.now()) {
  const L = life(profile, now);
  const c = activeCoach(profile, now);
  const out = [];
  const e = energyOf(profile, now);
  if (c) {
    const co = COACHES[c.id];
    if (ctx.rivalId && RIVALS[ctx.rivalId]) {
      const r = RIVALS[ctx.rivalId];
      out.push({ id: `scout:${ctx.rivalId}`, tone: 'plan', title: `Scouting ${r.name}`, text: `${STYLES[r.style].name}. ${SCOUT[r.style]}${co.focus === r.style ? ' This is my speciality: ask me for a drill.' : ''}` });
    }
    if (e < 50) out.push({ id: `rest:${Math.floor(e / 10)}`, tone: 'rest', title: 'Rest first', text: `You are at ${Math.round(e)} energy. I would rest ${fmtWait(msUntilEnergy(profile, ENERGY.freshAt, now))} before a big match. You can play on if you want to; you will start tired.` });
    const left = Math.max(0, Math.ceil((c.until - now) / DAY));
    if (left <= 1) out.push({ id: `contract:${c.until}`, tone: 'info', title: 'Contract ending', text: 'My week is nearly up. Re-sign if you want me for another.' });
  } else {
    out.push({ id: 'no-coach', tone: 'info', title: 'No coach this week', text: 'A coach gives scouting notes, faster rest and training sessions. Nothing they say is binding: you decide every shot.' });
  }
  return out.filter((n) => !L.dismissed[n.id]);
}
export function dismissNote(profile, id, now = Date.now()) { life(profile, now).dismissed[id] = now; }

// A training session with your coach: costs Purse and energy, gives XP.
// Two a day at most, and the second is worth less. Returns the XP to award.
export function train(profile, now = Date.now()) {
  const c = activeCoach(profile, now);
  if (!c) return fail('no-coach', 'Hire a coach for a training session.');
  const L = life(profile, now);
  const day = dayOf(now);
  if (L.trained.day !== day) L.trained = { day, n: 0 };
  if (L.trained.n >= ENERGY.trainingPerDay) return fail('limit', 'Two sessions a day is the limit. Rest is part of training.');
  const g = canPlay(profile, 'training', now);
  if (!g.ok) return g;
  const paid = spend(profile, 30, 'Training session', now);
  if (!paid.ok) return paid;
  setEnergy(profile, g.energy - g.cost, now);
  L.trained.n++;
  return { ok: true, xp: Math.round(COACHES[c.id].trainXp * (L.trained.n === 1 ? 1 : 0.6)) };
}

// ---------------------------------------------------------------- clubs and leagues
const ACES = Object.keys(RIVALS); // 16 rivals; each is the ace of one club
const CLUB_DATA = [
  ['Oak Hollow Park Club', 'Denver'], ['Kochi Backwater Club', 'Kochi'], ['Lagos Harbour PC', 'Lagos'], ['Hamburg Alster Club', 'Hamburg'],
  ['Seville Sol PC', 'Seville'], ['Osaka Castle Club', 'Osaka'], ['Austin Live Oak PC', 'Austin'], ['Amman Citadel Club', 'Amman'],
  ['Brisbane River PC', 'Brisbane'], ['Rio Copa Club', 'Rio'], ['Accra Gold Coast PC', 'Accra'], ['Milan Navigli Club', 'Milan'],
  ['Naples Gulf PC', 'Naples'], ['Stockholm Archipelago Club', 'Stockholm'], ['Mumbai Marine PC', 'Mumbai'], ['Chicago Lakefront Club', 'Chicago'],
];
export const CLUBS = Object.fromEntries(CLUB_DATA.map(([name, city], i) => {
  const id = `club-${ACES[i]}`;
  const tier = i < 8 ? 1 : 2;
  return [id, { id, name, city, ace: ACES[i], league: tier === 1 ? 'oak' : 'metro', tier, minRating: tier === 1 ? 0 : 1150, dues: tier === 1 ? 100 : 250, pay: tier === 1 ? { win: 25, loss: 10 } : { win: 50, loss: 20 } }];
}));
export const LEAGUES = {
  oak: { id: 'oak', name: 'Oak Hollow League', tier: 1, prizes: [500, 300, 200, 120, 80, 80, 80, 80], blurb: 'Eight clubs from the club-level game. Seven rounds, one match each.' },
  metro: { id: 'metro', name: 'Metro Premier League', tier: 2, prizes: [1200, 700, 450, 250, 150, 150, 150, 150], blurb: 'The strong clubs. Hard and Pro aces.' },
};
export const LEAGUE_ROUNDS = 7;
const LEVEL_RATING = { easy: 850, medium: 1100, hard: 1350, pro: 1600 };
export const clubsOfLeague = (leagueId) => Object.values(CLUBS).filter((c) => c.league === leagueId);

const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1_000_000) / 1_000_000; }; }

export function clubOffers(profile) {
  const L = life(profile);
  return Object.values(CLUBS).filter((c) => c.id !== L.club?.id && profile.rating >= c.minRating)
    .sort((a, b) => b.tier - a.tier || a.dues - b.dues);
}
export function joinClub(profile, id, now = Date.now()) {
  const c = CLUBS[id];
  if (!c) return fail('unknown', 'Unknown club.');
  const L = life(profile, now);
  if (L.club?.id === id) return fail('same', 'You are already a member.');
  if (profile.rating < c.minRating) return fail('rating', `${c.name} takes players rated ${c.minRating} and up.`);
  const paid = spend(profile, c.dues, `${c.name} dues`, now);
  if (!paid.ok) return paid;
  L.club = { id, since: now };
  L.season = null; // a new club means a new season
  return { ok: true };
}
export function leaveClub(profile, now = Date.now()) {
  const L = life(profile, now);
  L.club = null; L.season = null;
  return { ok: true };
}

// circle method: 8 clubs, 7 rounds, every club meets every other once
function schedule(ids) {
  const a = [...ids], rounds = [];
  for (let r = 0; r < a.length - 1; r++) {
    const pairs = [];
    for (let i = 0; i < a.length / 2; i++) pairs.push([a[i], a[a.length - 1 - i]]);
    rounds.push(pairs);
    a.splice(1, 0, a.pop());
  }
  return rounds;
}
export function startSeason(profile, now = Date.now()) {
  const L = life(profile, now);
  const club = CLUBS[L.club?.id];
  if (!club) return fail('no-club', 'Join a club first.');
  if (L.season && L.season.round < LEAGUE_ROUNDS) return fail('running', 'A season is already under way.');
  const paid = L.season ? spend(profile, club.dues, `${club.name} dues`, now) : { ok: true }; // the first season is covered by joining
  if (!paid.ok) return paid;
  const ids = clubsOfLeague(club.league).map((c) => c.id);
  const no = L.seasonsPlayed + 1;
  const order = ids.slice().sort((x, y) => hash(`${no}:${x}`) - hash(`${no}:${y}`));
  L.season = {
    no, league: club.league, club: club.id, round: 0, schedule: schedule(order), table: Object.fromEntries(ids.map((i) => [i, { p: 0, w: 0, l: 0 }])),
    results: [], seed: hash(`${no}:${club.id}:${profile.createdAt || 0}`), done: null,
  };
  return { ok: true, season: L.season };
}
// who the club plays this round
export function nextFixture(profile) {
  const s = life(profile).season;
  if (!s || s.round >= LEAGUE_ROUNDS) return null;
  const pair = s.schedule[s.round].find((p) => p.includes(s.club));
  const opp = pair.find((c) => c !== s.club);
  const club = CLUBS[opp];
  return { round: s.round, oppClub: club, rivalId: club.ace, rival: RIVALS[club.ace], home: pair[0] === s.club };
}
export const standings = (season) => Object.entries(season.table)
  .map(([id, t]) => ({ id, club: CLUBS[id], ...t }))
  .sort((a, b) => b.p - a.p || b.w - a.w || hash(`${season.no}:${a.id}`) - hash(`${season.no}:${b.id}`));

// The player's match decides their club's fixture; the rest are simulated
// from the aces' ratings (the world does not wait for you).
function applyLeagueMatch(profile, won, now) {
  const L = life(profile, now);
  const s = L.season, fx = nextFixture(profile);
  const r = rng(s.seed + s.round * 7919);
  for (const [a, b] of s.schedule[s.round]) {
    let winner;
    if (a === s.club || b === s.club) winner = won ? s.club : (a === s.club ? b : a);
    else {
      const ra = LEVEL_RATING[RIVALS[CLUBS[a].ace].level], rb = LEVEL_RATING[RIVALS[CLUBS[b].ace].level];
      winner = r() < 1 / (1 + 10 ** ((rb - ra) / 400)) ? a : b;
    }
    const loser = winner === a ? b : a;
    s.table[winner].p += 2; s.table[winner].w++; s.table[loser].l++;
  }
  s.results.push({ round: s.round, opp: fx.oppClub.id, won });
  s.round++;
  const club = CLUBS[s.club];
  const pay = earn(profile, won ? club.pay.win : club.pay.loss, `${club.name} match pay`, now);
  const out = { pay, round: s.round, finished: false };
  if (s.round >= LEAGUE_ROUNDS) {
    const table = standings(s);
    const pos = table.findIndex((t) => t.id === s.club) + 1;
    const prize = LEAGUES[s.league].prizes[pos - 1] || 0;
    earn(profile, prize, `${LEAGUES[s.league].name} finish: ${pos}`, now);
    s.done = { position: pos, prize, champion: pos === 1 };
    L.seasonsPlayed++;
    if (pos === 1) L.leagueTitles++;
    Object.assign(out, { finished: true, position: pos, prize, champion: pos === 1 });
  }
  return out;
}

// ---------------------------------------------------------------- national team
export const NATIONS = [...new Set(Object.values(RIVALS).map((r) => r.from.split(', ').pop()))].sort();
export const NATIONAL = { threshold: 1300, windowDays: 7, ties: 3, fee: 60, winBonus: 100 };
const windowOf = (now) => Math.floor(now / (NATIONAL.windowDays * DAY));

export function chooseNation(profile, nation) {
  if (!NATIONS.includes(nation)) return fail('unknown', 'Choose a country from the list.');
  life(profile).nation = nation;
  return { ok: true };
}
// The committee picks from your record. The score and the bar are shown to the player; the squad is the committee's call.
export function committeeScore(profile) {
  const L = life(profile);
  return Math.round(profile.rating + 60 * profile.stats.titles + 80 * L.leagueTitles + 5 * L.caps);
}
export function nationalStatus(profile, now = Date.now()) {
  const L = life(profile, now);
  if (!L.nation) return { state: 'no-nation', text: 'Choose the country you play for.' };
  const w = windowOf(now);
  const score = committeeScore(profile);
  const base = { nation: L.nation, score, bar: NATIONAL.threshold, window: w };
  if (L.national.tour && L.national.tour.window === w) return { ...base, state: 'touring', tour: L.national.tour };
  if (L.national.done[w]) return { ...base, state: 'done', text: 'You have played this window\'s tour.' };
  if (L.national.declined[w]) return { ...base, state: 'declined', text: 'You told the committee you are unavailable this window. Nothing is held against you.' };
  if (score < NATIONAL.threshold) return { ...base, state: 'not-selected', text: `The committee looks at your rating, titles and league record. Your score is ${score}; the squad usually starts at ${NATIONAL.threshold}.` };
  return { ...base, state: 'called-up', text: `The committee has picked you for ${L.nation}.` };
}
export function declineCallUp(profile, now = Date.now()) {
  const st = nationalStatus(profile, now);
  if (st.state !== 'called-up') return fail('not-called', 'There is no call-up to decline.');
  life(profile, now).national.declined[st.window] = true;
  return { ok: true };
}
export function acceptCallUp(profile, now = Date.now()) {
  const st = nationalStatus(profile, now);
  if (st.state !== 'called-up') return fail('not-called', 'There is no call-up to accept.');
  const L = life(profile, now);
  const order = { easy: 0, medium: 1, hard: 2, pro: 3 };
  const seen = new Set([L.nation]);
  const opp = [];
  for (const [id, r] of Object.entries(RIVALS).sort((a, b) => order[b[1].level] - order[a[1].level] || a[0].localeCompare(b[0]))) {
    const country = r.from.split(', ').pop();
    if (seen.has(country)) continue;
    seen.add(country); opp.push({ id, country });
    if (opp.length === NATIONAL.ties) break;
  }
  L.national.tour = { window: st.window, tie: 0, ties: opp, results: [] };
  return { ok: true, tour: L.national.tour };
}
export function nextTie(profile) {
  const t = life(profile).national.tour;
  if (!t || t.tie >= t.ties.length) return null;
  const o = t.ties[t.tie];
  return { tie: t.tie, rivalId: o.id, rival: RIVALS[o.id], country: o.country, nation: life(profile).nation };
}
function applyNationalMatch(profile, won, now) {
  const L = life(profile, now);
  const t = L.national.tour;
  t.results.push({ rival: t.ties[t.tie].id, won });
  t.tie++;
  L.caps++;
  let purse = earn(profile, NATIONAL.fee + (won ? NATIONAL.winBonus : 0), `${L.nation} national team`, now);
  const out = { caps: L.caps, finished: false, purse };
  if (won) L.nationalWins++;
  if (t.tie >= t.ties.length) {
    L.national.done[t.window] = true;
    const wins = t.results.filter((r) => r.won).length;
    Object.assign(out, { finished: true, wins, medal: wins >= 2 });
    L.national.tour = null;
  }
  return out;
}

// ---------------------------------------------------------------- stats
function record(profile, result, now) {
  const L = life(profile, now);
  const rival = result.rivalId && RIVALS[result.rivalId];
  L.log.unshift({ t: now, mode: result.mode, won: !!result.won, rival: result.rivalId || null, pf: result.score.for, pa: result.score.against });
  L.log.length = Math.min(L.log.length, 40);
  const bump = (m, k) => { const r = m[k] || (m[k] = { w: 0, l: 0 }); result.won ? r.w++ : r.l++; };
  bump(L.byMode, result.mode);
  if (rival) { bump(L.byStyle, rival.style); bump(L.byLevel, rival.level); }
}
export function statsSummary(profile) {
  const L = life(profile);
  const rows = (m, names) => Object.entries(m).map(([k, v]) => ({ key: k, name: names?.[k]?.name || names?.[k] || k, w: v.w, l: v.l, pct: Math.round((100 * v.w) / Math.max(1, v.w + v.l)) }));
  const form = L.log.slice(0, 10);
  return {
    byStyle: rows(L.byStyle, STYLES), byLevel: rows(L.byLevel), byMode: rows(L.byMode), form,
    formWins: form.filter((f) => f.won).length, purseEarned: L.earned, purseSpent: L.spent, caps: L.caps, leagueTitles: L.leagueTitles, seasons: L.seasonsPlayed,
  };
}

// ---------------------------------------------------------------- after a match
// Called by applyResult for every offline match. result: { mode, won, rivalId, score, ... }
export function applyLifeResult(profile, result, extra = {}, now = Date.now()) {
  const L = life(profile, now);
  const out = { purse: 0, notes: [] };
  if (result.mode === 'online') return out;
  record(profile, result, now);
  if (result.mode === 'career' && extra.eventId) {
    const ev = EVENTS.find((e) => e.id === extra.eventId);
    if (ev) {
      // round money: winning pays, losing a round still pays a little, so Purse never runs dry
      out.purse += earn(profile, result.won ? 15 * ev.tier : 6 * ev.tier, `${ev.name} round`, now);
      if (extra.champion) out.purse += earn(profile, Math.round(ev.reward.coins * (extra.first ? 0.5 : 0.15)), `${ev.name} prize`, now);
    }
  }
  if (result.mode === 'league' && L.season && nextFixture(profile)) {
    const r = applyLeagueMatch(profile, result.won, now);
    out.purse += r.pay;
    out.league = r;
    out.notes.push(`${CLUBS[L.club.id].name} pay: +${r.pay} Purse`);
    if (r.finished) { out.purse += r.prize; out.notes.push(`League finish ${r.position}: +${r.prize} Purse${r.champion ? ' (champions)' : ''}`); }
  }
  if (result.mode === 'national' && L.national.tour) {
    const r = applyNationalMatch(profile, result.won, now);
    out.purse += r.purse;
    out.national = r;
    out.notes.push(`${L.nation} fee: +${r.purse} Purse`);
  }
  if (out.purse && !out.notes.length) out.notes.push(`Purse +${out.purse}`);
  return out;
}
