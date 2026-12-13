// Quests: three daily and three weekly, the same for everyone on the same
// day and week. They reward variety (shot types, ways of playing, formats)
// rather than volume: each set draws from different groups, and targets are
// small. Progress comes from the match summary (architecture section 3.2) and
// the match context; Quick Play, friendlies and Crew practice all count.
// A quest whose stat the match does not produce yet is never offered
// (QUESTS.statsOff in economy.js). One quest can be swapped per day.
//
// profile.quests = {
//   v, seed, day, week,
//   daily: [quest x3], weekly: [quest x3],   quest = { id, tpl, kind, title, target, progress, done, reward }
//   bonus: false,          the all-dailies bonus was paid today
//   rerollDay, rerolls,    the day of the last swap; swaps made that day
//   done: { daily, weekly } lifetime completions
// }
import { QUESTS } from './economy.js';
import { dayKey, weekKey, rngFor, pickWeighted, hash } from './rng.js';

const plural = (n, one, many) => (n === 1 ? one : many);

// stat: a dotted path in the summary, or 'ctx:*' for the match context.
// agg: 'sum' adds the value, 'max' keeps the best single match, 'match' counts matches that pass `test`.
export const QUEST_TEMPLATES = [
  { id: 'tsd', group: 'shots', stat: 'thirdShotDrops.good', agg: 'sum', daily: 3, weekly: 12, title: (n) => `Land ${n} good third-shot ${plural(n, 'drop', 'drops')}` },
  { id: 'dinks', group: 'shots', stat: 'byKind.dink.n', agg: 'sum', daily: 25, weekly: 100, title: (n) => `Hit ${n} dinks` },
  { id: 'resets', group: 'shots', stat: 'byKind.reset.n', agg: 'sum', daily: 5, weekly: 20, title: (n) => `Hit ${n} ${plural(n, 'reset', 'resets')}` },
  { id: 'volley-won', group: 'shots', stat: 'byKind.volley.won', agg: 'sum', daily: 3, weekly: 12, title: (n) => `Win ${n} ${plural(n, 'point', 'points')} with a volley` },
  { id: 'drive-won', group: 'shots', stat: 'byKind.drive.won', agg: 'sum', daily: 3, weekly: 12, title: (n) => `Win ${n} ${plural(n, 'point', 'points')} with a drive` },
  { id: 'drop-won', group: 'shots', stat: 'byKind.drop.won', agg: 'sum', daily: 1, weekly: 5, title: (n) => `Win ${n} ${plural(n, 'point', 'points')} with a drop` },
  { id: 'lob-won', group: 'shots', stat: 'byKind.lob.won', agg: 'sum', daily: 1, weekly: 4, title: (n) => `Win ${n} ${plural(n, 'point', 'points')} with a lob` },
  { id: 'smash-won', group: 'shots', stat: 'byKind.smash.won', agg: 'sum', daily: 2, weekly: 8, title: (n) => `Win ${n} ${plural(n, 'point', 'points')} with a smash` },
  { id: 'dink-won', group: 'shots', stat: 'byKind.dink.won', agg: 'sum', daily: 2, weekly: 8, title: (n) => `Win ${n} ${plural(n, 'point', 'points')} with a dink` },
  { id: 'backhands', group: 'shots', stat: 'byHand.bh.n', agg: 'sum', daily: 15, weekly: 60, title: (n) => `Hit ${n} backhands` },
  // Aces are rare (none in 284 serves to the game's bots, measured 2026-12-09), so only a weekly special.
  { id: 'aces', group: 'special', stat: 'aces', agg: 'sum', daily: null, weekly: 1, title: () => 'Serve an ace' },
  { id: 'rally', group: 'play', stat: 'longestRally', agg: 'max', daily: 12, weekly: 20, title: (n) => `Play a rally of ${n} shots or more` },
  { id: 'leave', group: 'play', stat: 'ballsLeft', agg: 'sum', daily: 3, weekly: 10, title: (n) => `Leave the ball ${n} ${plural(n, 'time', 'times')} when it is going out` },
  { id: 'clean-serve', group: 'play', stat: 'serveFaults', agg: 'match', test: (s) => (s.byKind?.serve?.n || 0) >= 3 && (s.serveFaults || 0) === 0, daily: 1, weekly: 4, title: (n) => `Play ${n} ${plural(n, 'match', 'matches')} without a service fault` },
  { id: 'winners', group: 'play', stat: 'winners', agg: 'sum', daily: 6, weekly: 25, title: (n) => `Hit ${n} winners` },
  { id: 'points', group: 'play', stat: 'pointsWon', agg: 'sum', daily: 15, weekly: 70, title: (n) => `Win ${n} points` },
  { id: 'kitchen', group: 'play', stat: 'kitchenSecs', agg: 'sum', daily: 90, weekly: 400, title: (n) => `Spend ${n} seconds at the kitchen line` },
  { id: 'erne', group: 'special', stat: 'specials.erne', agg: 'sum', daily: null, weekly: 1, title: () => 'Hit an Erne' },
  { id: 'atp', group: 'special', stat: 'specials.atp', agg: 'sum', daily: null, weekly: 1, title: () => 'Hit a shot around the post' },
  { id: 'dive', group: 'special', stat: 'specials.dive', agg: 'sum', daily: null, weekly: 2, title: (n) => `Dive for the ball ${n} times` },
  { id: 'wins', group: 'match', stat: 'ctx:won', agg: 'sum', daily: 2, weekly: 8, title: (n) => `Win ${n} ${plural(n, 'match', 'matches')}` },
  { id: 'doubles', group: 'match', stat: 'ctx:doubles', agg: 'sum', daily: 1, weekly: 4, title: (n) => `Play ${n} doubles ${plural(n, 'match', 'matches')}` },
  { id: 'online', group: 'match', stat: 'ctx:online', agg: 'sum', daily: 2, weekly: 6, title: (n) => `Play ${n} Online ranked ${plural(n, 'match', 'matches')}` },
];
export const TEMPLATE_BY_ID = Object.fromEntries(QUEST_TEMPLATES.map((t) => [t.id, t]));
// Each set takes one quest from each group in turn, so a day mixes shots, play and format.
const SET_GROUPS = { daily: [['shots'], ['play'], ['match']], weekly: [['shots'], ['play'], ['special', 'match']] };

const offered = (t, kind) => t[kind] != null && !QUESTS.statsOff.some((k) => t.stat === k || t.stat.startsWith(`${k}.`));

function makeQuest(t, kind) {
  const target = t[kind];
  return { id: `${kind}:${t.id}`, tpl: t.id, kind, title: t.title(target), target, progress: 0, done: false, reward: { ...QUESTS.reward[kind] } };
}

// The set for a day or week (the same for everyone): one template per group
// slot, never one of the `avoid` templates when another is available.
export function questSet(kind, key, avoid = []) {
  const rng = rngFor('quests', kind, key);
  const chosen = [];
  for (const groups of SET_GROUPS[kind].slice(0, QUESTS[kind])) {
    const all = QUEST_TEMPLATES.filter((t) => groups.includes(t.group) && offered(t, kind) && !chosen.includes(t));
    const fresh = all.filter((t) => !avoid.includes(t.id));
    const pool = fresh.length ? fresh : all;
    if (pool.length) chosen.push(pickWeighted(rng, pool.map((t) => [t, 1])));
  }
  return chosen.map((t) => makeQuest(t, kind));
}
// A day's dailies avoid that week's weeklies, so one match never ticks the same quest twice.
export const dailySet = (now) => questSet('daily', dayKey(now), questSet('weekly', weekKey(now)).map((x) => x.tpl));

export function ensureQuests(p, now) {
  const d = dayKey(now), w = weekKey(now);
  if (!p.quests || typeof p.quests !== 'object') {
    p.quests = { v: 1, seed: hash(`quests:${p.createdAt || 0}`), day: '', week: '', daily: [], weekly: [], bonus: false, rerollDay: '', rerolls: 0, done: { daily: 0, weekly: 0 } };
  }
  const q = p.quests;
  if (q.week !== w) { q.week = w; q.weekly = questSet('weekly', w); }
  if (q.day !== d) { q.day = d; q.daily = dailySet(now); q.bonus = false; }
  return q;
}

export const rerollsLeft = (p, now) => {
  const q = ensureQuests(p, now);
  return Math.max(0, QUESTS.rerollsPerDay - (q.rerollDay === q.day ? q.rerolls : 0));
};

// Swap one unfinished quest for another of the same kind (one swap a day).
export function rerollQuest(p, kind, index, now) {
  const q = ensureQuests(p, now);
  const list = kind === 'weekly' ? q.weekly : q.daily;
  const cur = list[index];
  if (!cur) return { ok: false, reason: 'no-quest', message: 'There is no quest there.' };
  if (cur.done) return { ok: false, reason: 'done', message: 'That quest is already complete.' };
  if (rerollsLeft(p, now) < 1) return { ok: false, reason: 'no-rerolls', message: 'You have already swapped a quest today. Come back tomorrow.' };
  const mine = new Set(list.map((x) => x.tpl)), all = new Set([...q.daily, ...q.weekly].map((x) => x.tpl));
  const wide = QUEST_TEMPLATES.filter((t) => offered(t, kind) && !all.has(t.id));
  const pool = wide.length ? wide : QUEST_TEMPLATES.filter((t) => offered(t, kind) && !mine.has(t.id));
  if (!pool.length) return { ok: false, reason: 'none', message: 'There is no other quest to swap in.' };
  if (q.rerollDay !== q.day) { q.rerollDay = q.day; q.rerolls = 0; }
  const rng = rngFor('reroll', q.seed, q.day, q.rerolls, kind, index);
  const t = pickWeighted(rng, pool.map((x) => [x, 1]));
  list[index] = makeQuest(t, kind);
  q.rerolls++;
  return { ok: true, quest: list[index] };
}

const PATHS = Object.fromEntries(QUEST_TEMPLATES.map((t) => [t.id, t.stat.split('.')]));
const statAt = (s, keys) => keys.reduce((o, k) => (o == null ? undefined : o[k]), s);

// How much one match adds to a template's progress.
function amount(t, m) {
  if (t.stat.startsWith('ctx:')) {
    const k = t.stat.slice(4);
    if (k === 'won') return m.won ? 1 : 0;
    if (k === 'doubles') return m.doubles ? 1 : 0;
    if (k === 'online') return m.mode === 'online' ? 1 : 0;
    return 0;
  }
  const s = m.summary;
  if (!s) return t.stat === 'pointsWon' ? Math.max(0, Number(m.pointsWon) || 0) : 0;
  if (t.agg === 'match') return t.test(s, m) ? 1 : 0;
  const v = Number(statAt(s, PATHS[t.id]));
  return Number.isFinite(v) && v > 0 ? v : 0;
}

// Add one match to every open quest.
// m: { mode, won, doubles, summary (this player's, section 3.2) | null, pointsWon }
// Returns { completed: [quest], rewards: { coins, season }, bonus: { coins, season } | null, progressed: [quest] }.
export function questProgress(p, m, now) {
  const q = ensureQuests(p, now);
  const completed = [], progressed = [];
  const rewards = { coins: 0, season: 0 };
  for (const quest of [...q.daily, ...q.weekly]) {
    if (quest.done) continue;
    const t = TEMPLATE_BY_ID[quest.tpl];
    if (!t) continue;
    const a = amount(t, m);
    if (!a) continue;
    quest.progress = Math.min(quest.target, t.agg === 'max' ? Math.max(quest.progress, a) : quest.progress + a);
    progressed.push(quest);
    if (quest.progress >= quest.target) {
      quest.done = true;
      q.done[quest.kind] = (q.done[quest.kind] || 0) + 1;
      rewards.coins += quest.reward.coins;
      rewards.season += quest.reward.season;
      completed.push(quest);
    }
  }
  let bonus = null;
  if (!q.bonus && q.daily.length && q.daily.every((x) => x.done)) {
    q.bonus = true;
    bonus = { ...QUESTS.reward.allDailies };
    rewards.coins += bonus.coins;
    rewards.season += bonus.season;
  }
  return { completed, progressed, rewards, bonus };
}
