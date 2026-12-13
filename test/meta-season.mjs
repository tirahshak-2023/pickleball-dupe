// The season (src/meta/season.js, calendar in src/meta/rng.js): fixed-length
// seasons from a fixed first day, the free track, season-end rewards by the
// highest arena reached this season, and the roll-over.
import assert from 'node:assert/strict';
import { freshProfile } from '../src/save.js';
import { ensureLadder } from '../src/meta/ladder.js';
import { ensureSeason, addSeasonPoints, noteSeasonMatch, claimSeasonEnd, seasonReport, seasonArena, seasonView, TRACK, tierFor, seasonItemFor } from '../src/meta/season.js';
import { SEASON, SEASON_TRACK, SEASON_END, DUPLICATE_COINS } from '../src/meta/economy.js';
import { seasonIndex, seasonKey, seasonBounds, dayKey, weekKey, msToNextDay, msToNextWeek } from '../src/meta/rng.js';
import { owns, BY_ID } from '../src/gear.js';

const DAY = 86_400_000;
const S1 = Date.UTC(...[SEASON.anchor[0], SEASON.anchor[1] - 1, SEASON.anchor[2]]);
const profile = (now) => { const p = freshProfile(now); ensureLadder(p, now); ensureSeason(p, now); return p; };

// --- the calendar
assert.equal(SEASON.days, 28);
assert.equal(new Date(S1).getUTCDay(), 1, 'Season 1 starts on a Monday');
assert.equal(seasonKey(S1), 'S1');
assert.equal(seasonIndex(S1 + 27 * DAY + DAY - 1), 1, 'the last millisecond of day 28 is still Season 1');
assert.equal(seasonIndex(S1 + 28 * DAY), 2);
assert.equal(seasonIndex(S1 + 280 * DAY), 11);
assert.deepEqual(seasonBounds(2), { start: S1 + 28 * DAY, end: S1 + 56 * DAY });
assert.equal(dayKey(Date.UTC(2026, 11, 9, 23, 59)), '2026-12-09');
assert.equal(dayKey(Date.UTC(2026, 11, 10, 0, 0)), '2026-12-10', 'the day turns at midnight UTC');
assert.equal(weekKey(Date.UTC(2026, 11, 7)), '2026-W50', 'ISO week (Monday start)');
assert.equal(weekKey(Date.UTC(2026, 11, 13, 23)), '2026-W50');
assert.equal(weekKey(Date.UTC(2026, 11, 14)), '2026-W51');
assert.equal(weekKey(Date.UTC(2027, 0, 1)), '2026-W53', '1 Jan 2027 (a Friday) is in the last week of 2026');
assert.equal(msToNextDay(Date.UTC(2026, 11, 9, 18)), 6 * 3_600_000);
assert.equal(msToNextWeek(Date.UTC(2026, 11, 13, 12)), 12 * 3_600_000, 'Sunday noon: 12 hours to Monday');

// --- the track
assert.equal(TRACK.length, SEASON_TRACK.rewards.length);
assert.equal(TRACK.length, 30);
TRACK.forEach((t, i) => {
  assert.equal(t.cost, SEASON_TRACK.firstTier + SEASON_TRACK.step * i);
  assert.equal(t.need, TRACK.slice(0, i + 1).reduce((s, x) => s + x.cost, 0));
});
assert.equal(TRACK[29].need, 2940, 'the whole track takes 2,940 season points');
assert.equal(tierFor(0), 0);
assert.equal(tierFor(TRACK[0].need - 1), 0);
assert.equal(tierFor(TRACK[0].need), 1);
assert.equal(tierFor(1e9), 30);
assert.ok(SEASON_TRACK.rewards[29].item === 'season', 'the last tier gives the season kit');
for (let i = 1; i <= 8; i++) assert.ok(BY_ID[seasonItemFor(i)]?.season, `season ${i} has a season kit`);
assert.equal(seasonItemFor(1), SEASON.items[0]);
assert.equal(seasonItemFor(SEASON.items.length + 1), SEASON.items[0], 'season kits come round in turn');

// --- points pay each tier once, at once
{
  const now = S1 + 3 * DAY;
  const p = profile(now);
  assert.equal(p.season.id, 'S1');
  assert.equal(p.season.index, 1);
  const c0 = p.coins;
  const r1 = addSeasonPoints(p, TRACK[1].need, now);
  assert.equal(r1.tierBefore, 0);
  assert.equal(r1.tierAfter, 2);
  assert.equal(r1.rewards.length, 2);
  assert.equal(p.coins, c0 + SEASON_TRACK.rewards[0].coins + SEASON_TRACK.rewards[1].coins);
  const r2 = addSeasonPoints(p, 0, now);
  assert.equal(r2.rewards.length, 0, 'no tier is paid twice');
  const r3 = addSeasonPoints(p, TRACK[4].need - TRACK[1].need, now);
  assert.deepEqual(r3.rewards.map((x) => x.tier), [3, 4, 5]);
  assert.equal(r3.rewards[2].contents.type, 'common', 'tier 5 opens a common chest at once');
  const r4 = addSeasonPoints(p, 10_000, now);
  assert.equal(r4.tierAfter, 30);
  const kit = seasonItemFor(1);
  assert.ok(owns(p, kit), 'tier 30 gives this season\u2019s kit');
  assert.equal(r4.rewards[r4.rewards.length - 1].item.id, kit);
  assert.equal(addSeasonPoints(p, -50, now).added, 0, 'points never go down');
  // a kit already owned pays duplicate Coins instead
  const q = profile(now);
  q.inventory.push({ uid: 999, id: kit, got: 0 });
  const before = q.coins;
  const rq = addSeasonPoints(q, TRACK[29].need, now);
  const last = rq.rewards[29];
  assert.equal(last.item.dup, true);
  assert.equal(last.coins, DUPLICATE_COINS.epic);
  assert.ok(q.coins > before);
}

// --- the season end: a report waits for the screen; the reward follows the arena
{
  const now = S1 + 10 * DAY;
  const p = profile(now);
  p.ladder.arena = 'a5';
  for (let i = 0; i < SEASON.endMinRanked; i++) noteSeasonMatch(p, { won: i > 0, ranked: true, level: 5.6, quests: 1 }, now);
  noteSeasonMatch(p, { won: true, ranked: false }, now);
  assert.equal(p.season.matches, SEASON.endMinRanked + 1);
  assert.equal(p.season.ranked, SEASON.endMinRanked);
  assert.equal(p.season.best, 5.6);
  assert.equal(seasonArena(p).id, 'a5');
  assert.equal(seasonView(p, now).arena.id, 'a5');
  assert.equal(seasonView(p, now).daysLeft, 18);
  const next = S1 + 28 * DAY + 5;
  const s2 = ensureSeason(p, next);
  assert.equal(s2.id, 'S2');
  assert.equal(s2.points, 0, 'season points start again');
  const rep = s2.pending;
  assert.equal(rep.id, 'S1');
  assert.equal(rep.arena, 'a5');
  assert.deepEqual(rep.reward, SEASON_END[4]);
  const c0 = p.coins;
  const claim = claimSeasonEnd(p, next);
  assert.ok(claim.ok);
  assert.equal(claim.contents.type, SEASON_END[4].chest);
  assert.equal(p.coins, c0 + SEASON_END[4].coins + claim.contents.coins);
  assert.equal(claimSeasonEnd(p, next).reason, 'none', 'paid once');
  assert.deepEqual(p.season.history.map((h) => h.id), ['S1']);
  assert.deepEqual(JSON.parse(JSON.stringify(p.season)), p.season, 'JSON-safe');
}
{
  // too few ranked matches: a report, but no reward
  const now = S1 + 2 * DAY;
  const p = profile(now);
  noteSeasonMatch(p, { won: true, ranked: true, level: 4 }, now);
  const s2 = ensureSeason(p, S1 + 30 * DAY);
  assert.equal(s2.pending.reward, null);
  assert.match(s2.pending.message, /at least 3 ranked matches/);
  // a season with no matches leaves no report
  const q = profile(now);
  assert.equal(ensureSeason(q, S1 + 30 * DAY).pending, null);
}
{
  // the season pays no arena above the arenas opened (a placement swing does not count)
  const now = S1 + 2 * DAY;
  const p = profile(now);
  for (let i = 0; i < 3; i++) noteSeasonMatch(p, { won: true, ranked: true, level: 6.9 }, now);
  assert.equal(p.ladder.arena, 'a1');
  assert.equal(seasonArena(p).id, 'a1');
  assert.deepEqual(seasonReport(p).reward, SEASON_END[0]);
  p.ladder.arena = 'a8';
  assert.equal(seasonArena(p).id, 'a7', 'a best Level of 6.90 pays arena 7, even with arena 8 opened');
}
{
  // an unclaimed report is paid before the next one replaces it; seasons only move forward
  const p = profile(S1 + DAY);
  for (let i = 0; i < 3; i++) noteSeasonMatch(p, { won: true, ranked: true, level: 3.1 }, S1 + DAY);
  ensureSeason(p, S1 + 29 * DAY);
  for (let i = 0; i < 3; i++) noteSeasonMatch(p, { won: true, ranked: true, level: 3.2 }, S1 + 29 * DAY);
  const c0 = p.coins;
  ensureSeason(p, S1 + 60 * DAY);
  assert.ok(p.coins > c0, 'the older unclaimed reward was paid');
  assert.deepEqual(p.season.history.map((h) => h.id), ['S1']);
  assert.equal(p.season.pending.id, 'S2');
  assert.equal(ensureSeason(p, S1 + DAY).id, 'S3', 'a clock that goes back never rewinds the season');
}

console.log('meta-season passed.');
