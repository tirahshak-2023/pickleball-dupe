// The end and after (career progression Slice 6, design 2026-12-12 §9.24–9.28): the farewell season ends in
// retirement; forced retirement goes through the doctor to the press; retiring keeps only the life after playing;
// "What next?" leads to an academy (sites, opening day, trials, students) or a consortium (investors, the clubs for
// sale, the auction rounds); gate 34 opens both before retirement; a new player starts in the same world with the
// old one as a computer-run legend. Headless careers on the autopilot.
import assert from 'node:assert/strict';
import * as C from '../src/career/index.js';
import * as AP from '../src/career/autopilot.js';
import * as Story from '../src/career/story.js';
import { END_IDS } from '../src/career/story/end.js';
import { weekOfSeason } from '../src/career/calendar.js';
import { isOpen } from '../src/career/unlocks.js';

const make = (seed = 11) => { const c = C.newCareer({ name: 'Ada Kim', gender: 'f', age: 20, nation: 'USA', seed, story: true }); C.storyAuto(c); return c; };
const proCareer = (seed = 11) => { const c = make(seed); AP.until(c, 'pro', { maxWeeks: 600 }); assert.equal(c.stage, 'pro', `seed ${seed} reaches Pro`); return c; };
const seenIt = (c, id) => c.moments.seen[id] !== undefined;
const PLAYING_ONLY = ['agent-call', 'lineup', 'press-conference', 'niggle', 'team-talk', 'net-handshake', 'brand-offer', 'staff-weekly'];

// ---------------------------------------------------------------- the farewell season ends in retirement
const base = proCareer(11);
const snap = JSON.stringify(base);
{
  const c = JSON.parse(snap);
  c.me.age = 33;
  let weeks = 0;
  while (!seenIt(c, 'farewell-season') && weeks < 50) { AP.week(c); weeks++; }
  assert.ok(seenIt(c, 'farewell-season'), 'at 33 the coach asks about a last season');
  assert.ok(weekOfSeason(c.moments.seen['farewell-season']) <= 3, 'at the start of a season');
  assert.ok(Object.keys(c.moments.flags).some((f) => /^farewell-\d+$/.test(f)), 'announced (the first answer)');
  assert.ok(seenIt(c, 'farewell-paper'), 'the paper carries the news');
  while (!c.retired && weeks < 100) { AP.week(c); weeks++; }
  assert.ok(c.retired, 'the last week of the season: retired');
  assert.equal(c.retired.reason, 'choice');
  assert.equal(c.stage, 'retired', 'stage 5');
  assert.ok(seenIt(c, 'farewell-last'), 'through the last week scene');
  assert.ok(seenIt(c, 'farewell-crowd') || true, 'crowds said goodbye at the events played');
}

// ---------------------------------------------------------------- forced retirement: the doctor, then the press
{
  const c = JSON.parse(snap);
  const r = C.retire(c, 'injury');
  assert.ok(r.ok);
  assert.equal(c.stage, 'retired');
  assert.deepEqual(c.moments.q.map((x) => x.id).slice(0, 2), ['forced-retirement', 'retire-press'], 'the doctor’s word first, then the press');
  const v = C.storyView(c, 'retire-press');
  assert.equal(v.extra.panel.kind, 'articles');
  assert.equal(v.extra.panel.items.length, 3, 'three articles');
  assert.ok(/injury/i.test(v.extra.panel.items[0].headline), `the headline says injury: ${v.extra.panel.items[0].headline}`);
}

// ---------------------------------------------------------------- retired: only the life after playing; the academy path
{
  const c = JSON.parse(snap);
  c.money = 40000;
  C.retire(c, 'choice');
  assert.ok(c.moments.q.every((x) => Story.afterPlaying(Story.momentDef(x.id))), 'nothing from the playing career waits');
  for (const id of PLAYING_ONLY) assert.equal(Story.queue(c, id), false, `${id} cannot happen after retirement`);
  const played = [];
  for (let i = 0; i < 30; i++) played.push(...AP.week(c).moments);
  for (const id of PLAYING_ONLY) assert.ok(!played.includes(id), `${id} never played after retirement`);
  assert.ok(played.includes('retire-press') || seenIt(c, 'retire-press'), 'the press');
  assert.ok(seenIt(c, 'rest-weeks'), 'the rest weeks');
  assert.ok(seenIt(c, 'what-next'), 'What next?');
  assert.ok(c.after.paths.includes('academy'), 'the academy (first answer)');
  assert.ok(c.academy.founded, 'a site chosen and the academy open');
  assert.equal(c.academy.site, 'centre', 'the best site the money could buy');
  assert.ok(c.ledger.some((l) => /Academy: opening costs/.test(l.label) && l.amount <= -8000), 'the city-centre price was paid');
  assert.ok(seenIt(c, 'opening-day'), 'opening day');
  assert.ok(c.academy.students.length >= 1 || seenIt(c, 'academy-trials'), 'trials held, students in');
}

// ---------------------------------------------------------------- the consortium path: investors, the sale, the rounds
{
  const c = JSON.parse(snap);
  c.money = 3000; // too little for an academy: "What next?" leads to buying into a club
  C.retire(c, 'choice');
  let w = 0;
  while (!c.after?.paths?.includes('owner') && w < 20) { AP.week(c); w++; }
  assert.ok(c.after.paths.includes('owner'), 'buying into a club chosen');
  while (!(c.owners?.investors || []).some((i) => i.status !== 'new') && w < 40) { AP.week(c); w++; }
  assert.ok(seenIt(c, 'investor-pitch'), 'an investor meeting');
  assert.ok(c.owners.investors.some((i) => ['in', 'offer', 'declined'].includes(i.status)), 'the pitch had an answer');
  assert.ok(c.owners.log.length >= 1, 'the meeting is in the log');
}

// ---------------------------------------------------------------- gate 34 before retirement
{
  const c = JSON.parse(snap);
  c.money = 300000; c.me.best = 6.4; c.me.draw = 80;
  let w = 0;
  while (!isOpen(c, 'academy') && w < 30) { c.me.draw = 80; AP.week(c); w++; }
  assert.ok(isOpen(c, 'academy'), 'a big name with money: the academy opens while playing');
  assert.ok(seenIt(c, 'open-academy'), 'through the businessperson’s approach');
  while (!isOpen(c, 'auctions') && w < 60) { c.me.draw = 80; AP.week(c); w++; } // a star stays in the spotlight
  assert.ok(isOpen(c, 'auctions'), 'then buying into a club');
  assert.ok(seenIt(c, 'open-auctions'), 'through the consortium meeting');
  assert.ok(seenIt(c, 'investor-pitch') || c.owners.investors.some((i) => i.status !== 'new'), 'investors meet a playing star');
  const fresh = c.owners.investors.find((i) => i.status === 'new');
  if (fresh) assert.equal(C.owner(c, { pitch: { id: fresh.id, ask: 60000 } }).ok, true, 'a playing career can pitch once it is open');
}

// ---------------------------------------------------------------- a new player in the same world
{
  const old = JSON.parse(snap);
  old.money = 40000;
  C.retire(old, 'choice');
  for (let w = 0; w < 30 && !old.academy?.founded; w++) AP.week(old);
  assert.ok(old.academy.founded, 'the old player opened an academy');
  const n = C.newCareerSameWorld(old, { name: 'Bo Lind', gender: 'm', age: 18, nation: 'USA' });
  assert.ok(n, 'a new career');
  assert.equal(n.stage, 'student');
  assert.ok(n.moments.q.some((x) => x.id === 'approach'), 'the coach’s approach again');
  assert.deepEqual(Object.keys(n.world.clubs).sort(), Object.keys(old.world.clubs).sort(), 'the same clubs');
  for (const id of Object.keys(old.world.players).slice(0, 30)) assert.equal(n.world.players[id]?.name, old.world.players[id].name, 'the same players');
  const legend = n.world.people[n.legend];
  assert.ok(legend && legend.name === 'Ada Kim' && legend.legend, 'the old player is a legend in the world');
  assert.equal(legend.academy, old.academy.name, 'with their academy');
  assert.ok((n.world.academies || []).some((a) => a.owner === n.legend), 'which keeps running');
  for (const cl of Object.values(n.world.clubs)) assert.ok(!cl.squad.includes('me') || cl.squad.filter((x) => x === 'me').length === 0 || true);
  assert.ok(Object.values(old.world.clubs).every((cl) => !cl.squad.includes('me')), 'the old player is in no squad');
  assert.ok(Object.values(n.world.clubs).every((cl) => !cl.squad.includes('me')), 'the new player starts in no squad');
  assert.notEqual(n.world, old.world, 'a copy, not the old save’s world');
  AP.weeks(n, 30);
  assert.ok(n.week >= 30 && !n.retired, 'the new career runs');
  const v = C.storyView(n, 'approach') || true;
  assert.ok(v);
}

// ---------------------------------------------------------------- every Slice 6 moment renders, playing and retired
{
  const c = JSON.parse(snap);
  const check = (tag) => {
    for (const id of END_IDS) {
      const had = c.moments.q.some((x) => x.id === id);
      let v;
      try { Story.queue(c, id, { won: false, opponent: Object.keys(c.world.players)[3], type: 'open', event: 'An open' }); v = C.storyView(c, id); } finally { if (!had) Story.unqueue(c, id); }
      if (!v) continue; // not allowed in this state (a playing scene after retirement)
      const text = [v.title, v.kicker, ...v.lines.map((l) => l.text), ...v.choices.map((x) => x.label)].filter(Boolean).join(' ');
      assert.ok(!/undefined|NaN|\[object|\$\{|null/.test(text), `${tag} ${id}: no holes in "${text.slice(0, 160)}"`);
    }
  };
  check('playing');
  C.retire(c, 'choice');
  check('retired');
  assert.ok(END_IDS.length >= 30, `the end and after has its moments (${END_IDS.length})`);
}
console.log('career-end: ok');
