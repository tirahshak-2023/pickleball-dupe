// Coach Rae and Try everything (2026-12-11):
//  - the menus' Rae (ui2/core/guide.js): the welcome walks into Quick Play, the hub tour covers chests, the daily
//    bonus, Level, quests and playing friends, and every main screen has a first-visit tour; Settings replays them;
//  - Rae on court (src/coach.js): time slows and stops on the perfect moment for the first balls and waits for the
//    press; the serve, scoring, energy and timeout lessons each show once; leaving gives the match its hooks back;
//  - Try everything: every Career system opens at once (with what each needs), club ownership works while still
//    playing, every gear item can be worn; on by default for a new player;
//  - the Gallery store fails softly where there is no IndexedDB (clips then download instead).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as Career from '../src/career/index.js';
import { SYSTEMS } from '../src/career/unlocks.js';
import * as Gear from '../src/gear.js';
import * as Gallery from '../src/gallery.js';

const rd = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// ---- a tiny DOM, enough for coach.js and guide.js ----------------------------------------------------------
const el = () => {
  const e = { children: [], style: {}, dataset: {}, innerHTML: '', textContent: '', hidden: false, className: '', id: '',
    classList: { s: new Set(), add(...c) { c.forEach((x) => this.s.add(x)); }, remove(...c) { c.forEach((x) => this.s.delete(x)); }, toggle(c, on) { if (on ?? !this.s.has(c)) this.s.add(c); else this.s.delete(c); }, contains(c) { return this.s.has(c); } },
    appendChild(c) { this.children.push(c); return c; }, remove() { e.removed = true; }, addEventListener() {}, querySelector() { return e.q ||= el(); },
    querySelectorAll() { return []; }, getBoundingClientRect() { return { left: 0, top: 0, width: 0, height: 0 }; }, getClientRects() { return []; } };
  return e;
};
globalThis.document = { getElementById: () => null, createElement: el, head: el(), body: el(), addEventListener() {}, documentElement: el() };
globalThis.addEventListener = () => {};

// ---- Try everything: Career --------------------------------------------------------------------------------
{
  const c = Career.newCareer({ name: 'TEST', gender: 'f', age: 19, nation: 'USA', hand: 'right', seed: 7 });
  const msgs = c.inbox?.length ?? 0;
  assert.ok(SYSTEMS.some((s) => !c.unlocks.got[s.id]), 'a new career starts with systems locked');
  const r = Career.openEverything(c);
  assert.equal(r.ok, true);
  for (const s of SYSTEMS) assert.ok(c.unlocks.got[s.id] !== undefined, `Try everything opens ${s.id}`);
  assert.ok(c.tryAll, 'the career remembers it');
  assert.ok((c.inbox?.length ?? 0) - msgs <= 2, 'one message, not a flood of reveals');
  assert.ok(c.academy, 'the academy is set up');
  assert.ok(c.auctions, 'the auctions are set up');
  assert.ok(Career.ownerView(c), 'club ownership shows for a player still playing');
  assert.ok(!c.offers.some((o) => ['sponsor', 'club', 'trial'].includes(o.kind)), 'no offer is invented: a sponsor or a club has to come to you');
  const again = Career.openEverything(c);
  assert.equal(again.opened, 0, 'a second time opens nothing new');
  const d = Career.newCareer({ name: 'TEST', gender: 'f', age: 19, nation: 'USA', hand: 'right', seed: 7 });
  Career.openEverything(d);
  assert.deepEqual(Object.keys(d.unlocks.got).sort(), Object.keys(c.unlocks.got).sort(), 'the same systems open every time');
  const normal = Career.newCareer({ name: 'TEST', gender: 'f', age: 19, nation: 'USA', hand: 'right', seed: 7 });
  assert.equal(Career.owner(normal, { pitch: 'x' }).ok, false, 'without it, ownership waits for retirement');
}

// ---- Try everything: gear ------------------------------------------------------------------------------------
{
  const p = { inventory: [], equipped: {} };
  const id = Object.values(Gear.BY_ID).find((g) => g.slot === 'paddle' && !Gear.usable(p, g.id, 0))?.id;
  assert.ok(id, 'there is gear a new player does not own');
  assert.equal(Gear.equip(p, id, 0).ok, false, 'gear you do not own is locked');
  p.tryAll = true;
  assert.equal(Gear.usable(p, id, 0), true, 'Try everything: any gear can be worn');
  assert.equal(Gear.equip(p, id, 0).ok, true);
}

// ---- the Gallery fails softly without IndexedDB --------------------------------------------------------------
{
  assert.equal(Gallery.available(), false);
  const r = await Gallery.add({ name: 'x.webm', blob: null });
  assert.equal(r.ok, false); assert.ok(r.message, 'a plain message to show');
  assert.deepEqual(await Gallery.list(), []);
}

// ---- Rae in the menus ----------------------------------------------------------------------------------------
{
  const src = rd('ui2/core/guide.js');
  const profile = { name: 'ALEX', created: true, seen: {} };
  const PB = { S: {}, acts: {}, $: () => null, cur: 'hub', live: true, mounts: [], touch: false, W: 1920, H: 1080, toast() {}, go(id) { PB.cur = id; }, sfx() {} };
  const G = { profile: () => profile, commit() {}, career: Career };
  new Function('PB', 'G', 'K', 'ROUTE', 'esc', 'ic', 'PB3D', src)(PB, G, { btn: (l) => `<button>${l}</button>` }, 'b', (s) => String(s), () => '', null);
  const T = PB.tours;
  const text = (st) => `${typeof st.title === 'function' ? st.title() : st.title} ${typeof st.text === 'function' ? st.text() : st.text}`;
  assert.match(text(T.welcome.steps[0]), /Rae/);
  assert.match(text(T.welcome.steps[0]), /till the end of this/);
  assert.match(text(T.welcome.steps[0]), /ALEX/, 'Rae uses your name');
  // owner, 2026-12-12: the first thing is the match itself; the tours after it run before the player is made
  assert.equal(T.welcome.when(), false, 'the old welcome never starts on its own');
  assert.match(text(T.results.steps[0]), /till the end of this/, 'Rae introduces herself after your first match');
  assert.ok(T.results.pre && T.create.pre, 'results and create tours run before the player exists');
  assert.ok(T.create.steps.some((s) => String(s.target).includes('created') && s.click), 'the create tour waits for you to finish');
  assert.match(text(T.hub2.steps[0]), /NEW/, 'the hub tour explains the NEW tags');
  const hub = T.hub2.steps.map(text).join(' ');
  for (const w of ['Level', 'chest', 'free chest', 'quests', 'Online', 'Friend']) assert.ok(hub.includes(w), `the hub tour covers ${w}`);
  for (const s of ['shop', 'locker', 'crew', 'season', 'quests', 'profile', 'friends', 'ohow', 'settings', 'howto', 'careerNew', 'careerWeek', 'careerDay', 'careerMatch', 'careerAfter', 'careerRetired']) assert.ok(T[s]?.steps.length, `a first-visit tour for ${s}`);
  for (const [id, t] of Object.entries(T)) for (const st of t.steps) {
    const s = text(st);
    assert.ok(!/demo|prototype|lorem/i.test(s), `${id}: no placeholder wording`);
    assert.ok(s.length < 330, `${id}: a short line (${s.length})`);
  }
  // Try everything is on for a new player; Career keeps its own story (owner, 2026-12-12)
  profile.career = Career.newCareer({ name: 'ALEX', gender: 'm', age: 20, nation: 'USA', hand: 'right', seed: 3 });
  PB.tryAllCheck();
  assert.equal(profile.tryAll, true, 'Try everything starts on');
  assert.ok(!profile.career.tryAll && profile.career.unlocks.got.academy === undefined, 'but never opens the career');
  // a career opened by the old switch goes back to its own story: no week-1 sponsor, no academy
  Career.openEverything(profile.career);
  profile.career.offers.push({ id: 'x', kind: 'sponsor', title: 'A brand would like to sponsor you' });
  PB.tryAllCheck();
  assert.ok(!profile.career.tryAll, 'the career is back on its own story');
  assert.equal(profile.career.unlocks.got.academy, undefined, 'the academy closes again');
  assert.equal(profile.career.unlocks.got.sponsors, undefined, 'sponsors close again');
  assert.ok(!profile.career.offers.some((o) => o.kind === 'sponsor'), 'and no sponsor offer waits in week 1');
  assert.ok(!profile.career.inbox.some((m) => m.title === 'Everything is open'), 'the "everything is open" note is taken back');
  assert.ok(profile.career.unlocks.got.basics !== undefined, 'the start stays open');
  // Settings, Coach: replay and switch off
  profile.seen.guide = { welcome: true, shop: true, off: false };
  PB.acts.raeReplay({ v: 'all' });
  assert.deepEqual(Object.keys(profile.seen.guide).filter((k) => k !== 'off'), [], 'Replay all clears every tour');
  PB.acts.raeOff();
  assert.equal(profile.seen.guide.off, true, 'Rae can be turned off');
  assert.match(PB.coachTab ? 'ok' : '', /ok/);
}

// ---- Rae on court ----------------------------------------------------------------------------------------------
{
  const { MatchCoach } = await import('../src/coach.js');
  const g = { state: 'preServe', time: 0, timeScale: 1, match: { score: { near: 0, far: 0 } }, near: { energy: 1 }, charges: { near: { pressT: -1 } }, ref: { lastHitT: 0 },
    ring: null, timingRing() { return this.ring; }, humanServing() { return this.state === 'preServe'; }, servesFor: (s) => s === 'near' };
  let exited = null;
  const c = new MatchCoach({ game: g, name: 'ALEX', onExit: (h) => { exited = h; } });
  assert.equal(typeof g.onShot, 'function'); assert.equal(typeof g.onRallyEnd, 'function');
  c.update(1 / 60);
  assert.ok(c.seen.has('serve') && c.waiting === 'serve', 'your first serve: the serve lesson waits for it');
  g.onShot({ serve: true, family: 'drive' });
  assert.equal(c.waiting, null, 'served');
  // the first ball: slow, then stop on the perfect moment
  g.state = 'rally'; g.time = 1; g.ref.lastHitT = 1;
  g.ring = { dt: 0.3, w: 0.1 }; c.update(1 / 60);
  assert.equal(c.balls, 1); assert.equal(g.timeScale, 0.35, 'slows as the ball comes');
  g.ring = { dt: 0.0, w: 0.1 }; c.update(1 / 60);
  assert.equal(g.timeScale, 0, 'stops on the perfect moment and waits');
  g.charges.near.pressT = 1.2; g.time = 1.2; c.update(1 / 60);
  assert.ok(g.timeScale > 0, 'your press starts time again');
  g.onShot({ serve: false, family: 'drive', grade: 'PERFECT', label: 'Drive' });
  assert.equal(g.timeScale, 1); assert.equal(c.hits, 1);
  // after the rally: scoring; later energy and timeouts, each once
  g.ring = null; g.onRallyEnd({ winner: 'near', loser: 'far', reason: 'WINNER', shots: 3 });
  assert.ok(c.seen.has('score'), 'scoring after the first rally');
  for (let k = 0; k < 6; k++) g.onRallyEnd({ winner: 'far', loser: 'near', reason: 'NET', shots: 2 });
  assert.ok(c.seen.has('energy') && c.seen.has('timeout'), 'energy and timeouts come up');
  g.onRallyEnd({ winner: 'far', loser: 'near', reason: 'KITCHEN', shots: 2 });
  assert.ok(c.seen.has('kitchen'), 'a kitchen fault teaches the kitchen');
  c.exit('skipped');
  assert.equal(exited, 'skipped'); assert.equal(g.onShot, null); assert.equal(g.onRallyEnd, null); assert.equal(g.timeScale, 1, 'leaving gives the match back');
}

// ---- wiring: the first Quick Play brings Rae on court; clips go to the Gallery ---------------------------------
{
  const main = rd('src/main.js');
  assert.match(main, /new MatchCoach\(/);
  assert.match(main, /cfg\.kind === 'quick'/);
  assert.match(rd('src/clips.js'), /Gallery\.add\(/);
  const build = rd('scripts/build-ui2.mjs');
  assert.ok(build.includes("core/guide.js") && build.includes("core/gallery.js"), 'Rae and the Gallery are in both menu bundles');
}
console.log('rae-tryall: OK');
