// Quests (src/meta/quests.js): three daily and three weekly, the same for
// everyone on the same day and week, drawn for variety, progressed from the
// match summary keys (architecture section 3.2), the all-dailies bonus and
// one swap a day.
import assert from 'node:assert/strict';
import { freshProfile } from '../src/save.js';
import { summarize } from '../src/match-record.js';
import { ensureQuests, questProgress, questSet, dailySet, rerollQuest, rerollsLeft, QUEST_TEMPLATES, TEMPLATE_BY_ID } from '../src/meta/quests.js';
import { QUESTS } from '../src/meta/economy.js';
import { dayKey, weekKey } from '../src/meta/rng.js';

const DAY = 86_400_000;
const T = Date.UTC(2026, 11, 7, 12); // a Monday
const fresh = (created = 1) => freshProfile(created);
// a real (empty) summary from the Match owner's summarize, as the shape quests read
const base = summarize({ shots: [], rallies: [], effort: { near: [], far: [] } }, 'near');
const statAt = (s, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), s);
const summary = (fill = {}) => {
  const s = JSON.parse(JSON.stringify(base));
  for (const [path, v] of Object.entries(fill)) {
    const keys = path.split('.');
    let o = s;
    for (const k of keys.slice(0, -1)) o = o[k];
    o[keys[keys.length - 1]] = v;
  }
  return s;
};

// --- every quest reads a real summary key (or the match context)
for (const t of QUEST_TEMPLATES) {
  assert.ok(t.daily != null || t.weekly != null, `${t.id} is offered somewhere`);
  if (t.stat.startsWith('ctx:')) assert.ok(['won', 'doubles', 'online'].includes(t.stat.slice(4)), t.id);
  else assert.equal(typeof statAt(base, t.stat), 'number', `${t.id} reads summary.${t.stat}`);
  if (t.daily != null && t.weekly != null) assert.ok(t.weekly >= t.daily, `${t.id}: the weekly target is not smaller`);
  assert.equal(typeof t.title(t.daily ?? t.weekly), 'string');
}
assert.equal(QUEST_TEMPLATES.length, Object.keys(TEMPLATE_BY_ID).length, 'template ids are unique');

// --- the sets: 3 + 3, the same for everyone, varied, no template twice
const p = fresh(1), q = fresh(999);
const Q = ensureQuests(p, T);
ensureQuests(q, T);
assert.equal(Q.daily.length, QUESTS.daily);
assert.equal(Q.weekly.length, QUESTS.weekly);
assert.deepEqual(Q.daily.map((x) => x.tpl), q.quests.daily.map((x) => x.tpl), 'the same dailies for everyone on the same day');
assert.deepEqual(Q.weekly.map((x) => x.tpl), q.quests.weekly.map((x) => x.tpl), 'the same weeklies for everyone in the same week');
const groupOf = (x) => TEMPLATE_BY_ID[x.tpl].group;
const days = [];
for (let d = 0; d < 56; d++) {
  const now = T + d * DAY;
  const daily = dailySet(now), weekly = questSet('weekly', weekKey(now));
  assert.equal(new Set([...daily, ...weekly].map((x) => x.tpl)).size, 6, `day ${d}: no quest both daily and weekly`);
  assert.equal(groupOf(daily[0]), 'shots');
  assert.equal(groupOf(daily[1]), 'play');
  assert.ok(['match', 'shots'].includes(groupOf(daily[2])));
  assert.equal(groupOf(weekly[0]), 'shots');
  assert.equal(groupOf(weekly[1]), 'play');
  assert.ok(['special', 'match'].includes(groupOf(weekly[2])));
  for (const x of daily) assert.deepEqual(x.reward, QUESTS.reward.daily);
  days.push(daily.map((x) => x.tpl).join(','));
}
assert.ok(new Set(days).size > 30, `dailies vary from day to day (${new Set(days).size} different sets in 56 days)`);
ensureQuests(p, T + DAY);
assert.equal(p.quests.day, dayKey(T + DAY));
assert.deepEqual(p.quests.weekly.map((x) => x.tpl), Q.weekly.map((x) => x.tpl), 'weeklies stay all week');
ensureQuests(p, T + 7 * DAY);
assert.equal(p.quests.week, weekKey(T + 7 * DAY), 'a new week brings new weeklies');
assert.deepEqual(JSON.parse(JSON.stringify(p.quests)), p.quests, 'JSON-safe');

// --- statsOff: a quest whose stat the match does not produce is never offered
QUESTS.statsOff.push('byKind');
for (let d = 0; d < 28; d++) for (const x of [...dailySet(T + d * DAY), ...questSet('weekly', weekKey(T + d * DAY))]) assert.ok(!TEMPLATE_BY_ID[x.tpl].stat.startsWith('byKind'));
QUESTS.statsOff.length = 0;

// --- progress from summary keys, completion pays, the all-dailies bonus once a day
{
  const r = fresh(5);
  const Qr = ensureQuests(r, T);
  // force a known set: one sum, one max, one match test
  Qr.daily = [questSet('daily', 'x')[0], questSet('daily', 'x')[1], questSet('daily', 'x')[2]];
  const set = (i, tpl) => { const t = TEMPLATE_BY_ID[tpl]; Qr.daily[i] = { id: `daily:${tpl}`, tpl, kind: 'daily', title: t.title(t.daily), target: t.daily, progress: 0, done: false, reward: { ...QUESTS.reward.daily } }; };
  set(0, 'tsd'); set(1, 'rally'); set(2, 'wins');
  Qr.weekly.forEach((x) => { x.done = true; });
  let m = questProgress(r, { mode: 'quick', won: false, doubles: false, summary: summary({ 'thirdShotDrops.good': 2, longestRally: 9 }) }, T);
  assert.equal(Qr.daily[0].progress, 2, 'sums add up');
  assert.equal(Qr.daily[1].progress, 9, 'max keeps the best match');
  assert.equal(Qr.daily[2].progress, 0, 'a loss is not a win');
  assert.deepEqual(m.completed, []);
  m = questProgress(r, { mode: 'quick', won: true, doubles: false, summary: summary({ 'thirdShotDrops.good': 1, longestRally: 5 }) }, T);
  assert.equal(Qr.daily[1].progress, 9, 'a shorter rally does not lower the best');
  assert.deepEqual(m.completed.map((x) => x.tpl), ['tsd']);
  assert.deepEqual(m.rewards, { coins: QUESTS.reward.daily.coins, season: QUESTS.reward.daily.season });
  assert.equal(m.bonus, null);
  m = questProgress(r, { mode: 'online', won: true, doubles: false, summary: summary({ longestRally: 14 }) }, T);
  assert.deepEqual(m.completed.map((x) => x.tpl).sort(), ['rally', 'wins']);
  assert.deepEqual(m.bonus, QUESTS.reward.allDailies, 'finishing all three dailies pays the bonus');
  assert.equal(m.rewards.coins, 2 * QUESTS.reward.daily.coins + QUESTS.reward.allDailies.coins);
  m = questProgress(r, { mode: 'online', won: true, doubles: false, summary: summary({ longestRally: 30 }) }, T);
  assert.equal(m.bonus, null, 'the bonus is paid once');
  assert.equal(m.rewards.coins, 0, 'finished quests pay once');
  assert.equal(r.quests.done.daily, 3);
}
{
  // the match-test quest, the context quests and matches without a summary
  const r = fresh(6);
  const Qr = ensureQuests(r, T);
  const t = TEMPLATE_BY_ID['clean-serve'];
  Qr.daily = [{ id: 'daily:clean-serve', tpl: 'clean-serve', kind: 'daily', title: t.title(1), target: 1, progress: 0, done: false, reward: { ...QUESTS.reward.daily } }];
  Qr.weekly = ['doubles', 'online', 'points'].map((tpl) => ({ id: `weekly:${tpl}`, tpl, kind: 'weekly', title: '', target: 99, progress: 0, done: false, reward: { ...QUESTS.reward.weekly } }));
  questProgress(r, { mode: 'quick', won: true, doubles: true, summary: summary({ 'byKind.serve.n': 2 }) }, T);
  assert.equal(Qr.daily[0].progress, 0, 'two serves are too few to count as a clean serving match');
  questProgress(r, { mode: 'online', won: true, doubles: false, summary: summary({ 'byKind.serve.n': 4, serveFaults: 1 }) }, T);
  assert.equal(Qr.daily[0].progress, 0, 'a service fault spoils it');
  questProgress(r, { mode: 'crew-battle', won: false, doubles: false, summary: summary({ 'byKind.serve.n': 4 }) }, T);
  assert.equal(Qr.daily[0].done, true);
  assert.equal(Qr.weekly[0].progress, 1, 'one doubles match');
  assert.equal(Qr.weekly[1].progress, 1, 'only Online ranked counts for the Online quest');
  questProgress(r, { mode: 'quick', won: true, doubles: false, summary: null, pointsWon: 7 }, T);
  assert.equal(Qr.weekly[2].progress, 7, 'without a summary, points won still count');
}

// --- one swap a day
{
  const r = fresh(7);
  const Qr = ensureQuests(r, T);
  assert.equal(rerollsLeft(r, T), QUESTS.rerollsPerDay);
  const before = Qr.daily.map((x) => x.tpl).concat(Qr.weekly.map((x) => x.tpl));
  const sw = rerollQuest(r, 'daily', 1, T);
  assert.ok(sw.ok);
  assert.ok(!before.includes(sw.quest.tpl), 'the swap brings a quest not already on the board');
  assert.equal(Qr.daily[1].tpl, sw.quest.tpl);
  assert.equal(rerollsLeft(r, T), 0);
  assert.equal(rerollQuest(r, 'weekly', 0, T).reason, 'no-rerolls');
  assert.equal(rerollQuest(r, 'daily', 9, T).reason, 'no-quest');
  ensureQuests(r, T + DAY);
  assert.equal(rerollsLeft(r, T + DAY), 1, 'a new day, a new swap');
  r.quests.weekly[0].done = true;
  assert.equal(rerollQuest(r, 'weekly', 0, T + DAY).reason, 'done', 'a finished quest cannot be swapped');
  const a = fresh(7), b = fresh(7);
  ensureQuests(a, T); ensureQuests(b, T);
  assert.deepEqual(rerollQuest(a, 'daily', 0, T).quest, rerollQuest(b, 'daily', 0, T).quest, 'the same save swaps the same way');
}

console.log('meta-quests passed.');
