// Career life, evenings, daytime activities and food: the nine evening
// choices of the design table with their plus and minus, the direction of
// every effect, the patterns ("too often", "every night"), story moments,
// daytime activities with physio advice, and food and drink (hints, never
// rules; no numbers shown anywhere). Measured numbers only.
import assert from 'node:assert/strict';
import * as E from '../src/career/evening.js';
import * as T from '../src/career/training.js';
import * as F from '../src/career/food.js';
import * as B from '../src/career/body.js';
import { seededRandom } from '../src/constants.js';

const rng = (s) => seededRandom(s);
const noNumbers = (hints) => hints.every((h) => Object.values(h).every((v) => typeof v !== 'number') && !/\d/.test(h.text || ''));
const has = (list, what, dir) => list.some((h) => h.what === what && h.dir === dir);

// the design table, row by row
{
  assert.deepEqual(E.EVENING_IDS, ['drinks-friends', 'drinks-team', 'party', 'video-games', 'early-sleep', 'tactics-coach', 'date', 'film-analyst', 'quiet-night']);
  const o = Object.fromEntries(E.eveningOptions({ partner: true, coach: true, analyst: true, club: true }).map((x) => [x.id, x]));
  assert.equal(o['quiet-night'].name, 'Quiet night or call home');
  const rows = {
    'drinks-friends': [['friendship', 'up'], ['morale', 'up']], 'drinks-team': [['chemistry', 'up'], ['management', 'up']],
    party: [['morale', 'up'], ['story', 'up']], 'video-games': [['stress', 'down']], 'early-sleep': [['recovery', 'up'], ['injury', 'down'], ['form', 'up']],
    'tactics-coach': [['tactics', 'up'], ['coach', 'up']], date: [['relationship', 'up'], ['morale', 'up'], ['doubles', 'up']],
    'film-analyst': [['scouting', 'up']], 'quiet-night': [['morale', 'up'], ['homesick', 'down']],
  };
  const minus = {
    'drinks-friends': [['recovery', 'down'], ['form', 'down'], ['money', 'down']], 'drinks-team': [['recovery', 'down'], ['coach', 'down']],
    party: [['recovery', 'down'], ['injury', 'up'], ['news', 'up']], 'video-games': [['rest', 'down'], ['sleep', 'down']],
    'early-sleep': [['social', 'down'], ['friendship', 'down']], 'tactics-coach': [['rest', 'down'], ['fatigue', 'up']],
    date: [['recovery', 'down'], ['relationship', 'down']], 'film-analyst': [['fatigue', 'up'], ['rest', 'down']], 'quiet-night': [],
  };
  for (const id of E.EVENING_IDS) {
    for (const [w, d] of rows[id]) assert.ok(has(o[id].plus, w, d), `${id}: plus ${w} ${d}`);
    for (const [w, d] of minus[id]) assert.ok(has(o[id].minus, w, d), `${id}: minus ${w} ${d}`);
    assert.ok(noNumbers(o[id].plus) && noNumbers(o[id].minus), `${id}: arrows only`);
  }
  assert.equal(o.party.plus.find((h) => h.what === 'morale').big, true, 'party: the biggest morale gain');
  assert.equal(o.party.minus.find((h) => h.what === 'recovery').big, true, 'party: the biggest recovery hit');
  // availability
  const none = Object.fromEntries(E.eveningOptions({}).map((x) => [x.id, x]));
  for (const id of ['date', 'tactics-coach', 'film-analyst', 'drinks-team']) assert.ok(!none[id].available && none[id].reason, `${id} needs someone`);
  for (const id of ['drinks-friends', 'party', 'video-games', 'early-sleep', 'quiet-night']) assert.ok(none[id].available, `${id} always open`);
}

// effects point the way the table says
{
  const e = Object.fromEntries(E.EVENING_IDS.map((id) => [id, E.eveningEffect(id, { travelling: true, partnerPlays: true })]));
  const rec = (id) => e[id].recovery || 0;
  const best = E.EVENING_IDS.reduce((a, b) => (rec(b) > rec(a) ? b : a));
  const worst = E.EVENING_IDS.reduce((a, b) => (rec(b) < rec(a) ? b : a));
  const morale = E.EVENING_IDS.reduce((a, b) => ((e[b].morale || 0) > (e[a].morale || 0) ? b : a));
  console.log(`evenings: best recovery ${best}, biggest recovery hit ${worst}, biggest morale gain ${morale}; sleep ${E.EVENING_IDS.map((id) => `${id} ${e[id].sleep}`).join(', ')}`);
  assert.equal(best, 'early-sleep');
  assert.equal(worst, 'party');
  assert.equal(morale, 'party');
  assert.ok(e['early-sleep'].nextRisk < 1 && e.party.nextRisk > e['drinks-friends'].nextRisk && e['drinks-friends'].nextRisk > 1, 'injury risk next match: early night down, drinks up, party most');
  assert.ok(e['early-sleep'].form > 0 && e['drinks-friends'].form < 0 && e.party.form < e['drinks-friends'].form, 'next-day form');
  assert.ok(e['drinks-friends'].money < 0 && e.party.money < e['drinks-friends'].money, 'nights out cost money');
  assert.equal(e['video-games'].recovery, 0, 'video games: no physical recovery');
  assert.ok(e['video-games'].stress < 0 && e['video-games'].sleep < E.EVENING.SLEEP_NORMAL, 'stress down, a little sleep lost');
  assert.ok(!e['early-sleep'].morale && e['early-sleep'].people.length === 0, 'early night: no morale or social gain');
  assert.ok(e['tactics-coach'].tactic.gain > 0 && e['tactics-coach'].mentalFatigue > 0, 'tactics: learned, at a small mental cost');
  assert.ok(e['film-analyst'].scouting && e['film-analyst'].mentalFatigue > 0 && !e['film-analyst'].recovery, 'film study: scouting, no rest');
  assert.ok(e.date.chemistry && e.date.recovery < 0, 'date: doubles chemistry if the partner plays, a late night');
  assert.ok(e['quiet-night'].homesick < E.eveningEffect('quiet-night', { travelling: false }).homesick, 'homesickness eases more when travelling');
  assert.ok(e['drinks-team'].people.some((p) => p.target === 'management' && p.kind === 'team-player'), 'management sees a team player');
  // the body feels it over a week: early nights against parties
  const R = rng(3);
  const b = B.freshBody({ age: 25 }, R);
  const tired = B.applyMatchEffort(b, { sprints: 90, longSprints: 8, reversals: 25, lunges: 20, dives: 0, hardStops: 45 }, 80, R).body;
  const early = B.bodyWeek(tired, { day: ['technical'], evening: 'early-sleep' }, null, rng(1)).body;
  const party = B.bodyWeek(tired, { day: ['technical'], evening: 'party' }, null, rng(1)).body;
  console.log(`after a long match week: fatigue ${early.fatigue.toFixed(1)} with an early night, ${party.fatigue.toFixed(1)} after a party; next-match risk factor ${B.hiddenRisk(early).global} vs ${B.hiddenRisk(party).global}`);
  assert.ok(early.fatigue < party.fatigue && B.hiddenRisk(early).global < B.hiddenRisk(party).global);
}

// story moments and patterns
{
  let moments = 0;
  let news = 0;
  let drinksNews = 0;
  const N = 4000;
  for (let i = 0; i < N; i++) {
    const s = E.eveningStory('party', {}, rng(i + 1));
    if (s.moment) moments++;
    if (s.news) news++;
    if (E.eveningStory('drinks-team', {}, rng(i + 7)).news) drinksNews++;
    assert.equal(E.eveningStory('early-sleep', {}, rng(i + 1)).moment, null);
  }
  console.log(`story moments: a party brings one ${(100 * moments / N).toFixed(1)}% of the time and reaches the newsletter ${(100 * news / N).toFixed(1)}%; drinks with teammates reach it ${(100 * drinksNews / N).toFixed(1)}%`);
  assert.ok(moments > news * 0.5 && news > drinksNews * 3);
  assert.deepEqual(E.eveningStory('party', {}, rng(5)), E.eveningStory('party', {}, rng(5)), 'seeded');
  assert.equal(E.eveningPattern(['party', 'quiet-night', 'drinks-team', 'drinks-friends']).worry, true, 'three nights out in five weeks: worry');
  assert.equal(E.eveningPattern(['party', 'quiet-night', 'quiet-night', 'drinks-friends']).worry, false);
  assert.equal(E.eveningPattern(['early-sleep', 'early-sleep', 'early-sleep', 'early-sleep']).drift, true, 'early to sleep every night: friendships drift');
  assert.equal(E.eveningPattern(['early-sleep', 'early-sleep', 'party', 'early-sleep']).drift, false);
}

// daytime activities: the spec's list, hints, availability, physio advice
{
  const ids = new Set(T.DAY_IDS);
  for (const id of ['train-hard', 'technical', 'footwork', 'strength', 'yoga', 'dance-cardio', 'recovery', 'rest', 'sponsor-event', 'social', 'practice-games', 'ball-machine']) assert.ok(ids.has(id), id);
  for (const role of ['coach', 'technical', 'strength', 'analyst', 'physio', 'massage', 'nutritionist', 'psychologist']) assert.ok(ids.has(`staff-${role}`), `work with staff: ${role}`);
  const list = T.dayActivities({ staffRoles: ['physio'], sponsor: false });
  for (const a of list) assert.ok(noNumbers(a.hints) && a.hints.length > 0, `${a.id}: arrows only`);
  const by = Object.fromEntries(list.map((a) => [a.id, a]));
  assert.ok(by['staff-physio'].available && !by['staff-coach'].available && !by['sponsor-event'].available, 'staff sessions need the staff; sponsor events a sponsor');
  assert.ok(has(by['train-hard'].hints, 'injury', 'up') && has(by['train-hard'].hints, 'freshness', 'down'), 'train hard: gains at a cost');
  assert.ok(has(by.rest.hints, 'freshness', 'up') && has(by.recovery.hints, 'injury', 'down'), 'rest and recovery');
  const stage = B.RETURN_STAGES[0];
  const advised = Object.fromEntries(T.dayActivities({ staffRoles: ['physio'], physio: true, stage: 1, stageInfo: stage }).map((a) => [a.id, a.advice]));
  assert.ok(/set you back/.test(advised['train-hard']) && /helps/.test(advised.rest), 'a physio says what helps or hurts at this stage');
  assert.equal(T.dayActivities({ stage: 1, stageInfo: stage }).find((a) => a.id === 'rest').advice, null, 'no physio, no advice');
  // staff adapt to the stage: no heavy lifting in the first weeks
  assert.ok(!T.dayEffect('staff-strength', { stage: 1 }).tags.includes('weights') && T.dayEffect('staff-strength', { stage: 3 }).tags.includes('strength'));
  assert.ok(T.dayEffect('staff-physio', { stage: 6 }).tags.includes('physio-clearance'));
  assert.equal(T.dayEffect('train-hard').load, 800, 'load is RPE x minutes');
}

// food and drink: hints, never rules
{
  const opts = F.foodOptions({ country: 'IND', canteen: true, injured: true });
  assert.ok(opts.some((o) => o.local === 'IND') && opts.some((o) => o.id === 'canteen-rehab'), 'local dishes; the canteen rehab menu while injured');
  assert.ok(!F.foodOptions({ canteen: true }).some((o) => o.id === 'canteen-rehab'), 'the rehab menu only while injured');
  for (const o of opts) assert.ok(noNumbers(o.hints), `${o.id}: arrows only`);
  for (const code of ['USA', 'BRA', 'ESP', 'JPN', 'NGA', 'GER', 'ITA', 'SWE', 'GBR', 'FRA', 'MEX', 'CAN', 'SGP', 'AUS', 'PHI', 'IND']) assert.ok(F.LOCAL_DISHES[code].length >= 2, `${code} dishes`);
  const good = F.foodEffect(['balanced-meals', 'water', 'recovery-shake'], { load: 1500 });
  const junk = F.foodEffect(['takeaway', 'sweets'], { load: 1500 });
  const skip = F.foodEffect(['skip-meals', 'sweets'], { load: 1500 });
  const plain = F.foodEffect([], { load: 1500 });
  console.log(`week nutrition scores: balanced ${good.nutrition}, takeaway and sweets ${junk.nutrition}, skipping meals ${skip.nutrition}, nothing chosen ${plain.nutrition}; hydration ${good.hydration} vs ${junk.hydration}`);
  assert.ok(good.nutrition > plain.nutrition && plain.nutrition > junk.nutrition && junk.nutrition > skip.nutrition);
  assert.ok(good.tags.includes('diet') && !junk.tags.includes('diet'), 'eating well counts as "diet" for the staged return');
  assert.ok(skip.nextRisk > 1 && skip.deficit, 'under-fuelling raises injury risk');
  const nut = F.foodEffect(['takeaway', 'sweets'], { load: 1500, nutrition: 1.4, nutritionist: true });
  assert.ok(nut.nutrition > junk.nutrition, 'a nutritionist gets more out of the same food');
  const plan = F.nutritionPlan({ nutritionist: true, injured: true, load: 2600 });
  assert.ok(plan.length >= 2 && plan.every((p) => typeof p.text === 'string' && !/\d/.test(p.text)), 'the nutritionist\'s hints are words');
  assert.deepEqual(F.nutritionPlan({}), [], 'no nutritionist, no plan');
  const followed = F.foodEffect(plan.map((p) => p.items[0]), { nutritionist: true, injured: true, load: 2600 });
  assert.ok(followed.tags.includes('diet-plan'), 'following the plan counts as "diet plan"');
  assert.ok(F.foodEffect(['skip-meals', 'sweets', 'takeaway', 'sweets'], {}).nutrition >= 0, 'any choice is allowed: hints, never rules');
}

console.log('career-life evening, day and food tests passed.');
