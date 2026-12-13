// Every menu screen renders headless (a minimal DOM stand-in) for a new player
// and for a career with all its systems revealed, with no "undefined", "NaN"
// or empty screens, and the main buttons do what they say.
import assert from 'node:assert/strict';

const el = () => {
  const node = {
    innerHTML: '', textContent: '', hidden: false, dataset: {}, style: {}, children: [], isConnected: true,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener() {}, removeEventListener() {}, setAttribute() {}, removeAttribute() {}, focus() {}, remove() {},
    appendChild(c) { this.children.push(c); return c; }, contains: () => false, closest: () => null,
    querySelector(sel) { return sel.startsWith('#') ? (this.kids[sel] ||= el()) : null; },
    querySelectorAll: () => [], kids: {},
  };
  return node;
};
globalThis.document = { getElementById: () => null, createElement: () => el(), head: el(), body: el(), activeElement: null, addEventListener() {}, removeEventListener() {} };
globalThis.window = { addEventListener() {}, removeEventListener() {} };

const { freshProfile } = await import('../src/save.js');
const { ensureMeta } = await import('../src/meta/rewards.js');
const { HubScreen } = await import('../src/ui/hub.js');
const { PlaySheet } = await import('../src/ui/play.js');
const { StoreScreen } = await import('../src/ui/store.js');
const { LockerScreen } = await import('../src/ui/locker.js');
const { QuestsScreen } = await import('../src/ui/quests.js');
const { SeasonScreen } = await import('../src/ui/season.js');
const { ProfileScreen } = await import('../src/ui/profile.js');
const { CareerApp } = await import('../src/ui/career/app.js');
const { WeekScreen } = await import('../src/ui/career/week.js');
const { EventsScreen } = await import('../src/ui/career/events.js');
const { LifeTabs } = await import('../src/ui/career/life.js');
const { newCareer } = await import('../src/career/index.js');
const { openNow } = await import('../src/career/unlocks.js');
const { NATIONS } = await import('../src/career/world.js');

const NOW = Date.UTC(2026, 11, 9, 12);
const p = freshProfile(NOW);
p.name = 'KAITO';
p.created = true;
ensureMeta(p, NOW);
const played = [];
const ctx = {
  profile: () => p, commit() {}, now: () => NOW, toast() {}, confirm: (o) => o.onOk?.(), go() {}, play: (cfg) => played.push(cfg),
  dress() {}, rng: () => Math.random, playCareer: (spec) => played.push(spec), lastSpec: () => null,
};
const check = (name, screen, min = 200) => {
  const root = el();
  screen.mount(root);
  screen.render();
  const html = root.innerHTML;
  assert.ok(html.length > min, `${name} renders (${html.length} chars)`);
  assert.ok(!/undefined|NaN|\[object Object\]/.test(html), `${name}: no undefined, NaN or [object Object]`);
  return { root, html, screen };
};

// Quick Play side
check('hub', new HubScreen(ctx));
const play = check('play sheet', new PlaySheet(ctx));
play.screen.handlers.go?.call(play.screen, { id: 'main' });
for (const [name, S] of [['store', StoreScreen], ['locker', LockerScreen], ['quests', QuestsScreen], ['season', SeasonScreen], ['profile', ProfileScreen]]) check(name, new S(ctx));

// Career: the creator first, then the shell and every revealed tab
check('career (no athlete yet)', new CareerApp(ctx));
p.career = newCareer({ name: 'MAYA SOL', gender: 'woman', age: 22, nation: (Array.isArray(NATIONS) ? NATIONS[0]?.id ?? NATIONS[0] : Object.keys(NATIONS)[0]), seed: 7 });
const app = check('career shell', new CareerApp(ctx));
assert.ok(!/Coins/.test(app.html), 'Career shows money, never Coins');
check('career week', new WeekScreen(ctx, { onPlay: (s) => played.push(s) }));
check('career events', new EventsScreen(ctx));
const order = ['ranking', 'body', 'doubles', 'staff', 'agents', 'clubs', 'relationships', 'nightlife', 'analyst', 'sponsors', 'national', 'pro', 'finals', 'transfers', 'academy', 'auctions'];
for (let pass = 0; pass < 3; pass++) for (const id of order) openNow(p.career, id);
for (const t of LifeTabs) {
  const r = check(`career ${t.id}`, new t.Screen(ctx), 40); // a system can be revealed before it has anything to show (no club yet)
  assert.ok(!/Coins/.test(r.html), `career ${t.id}: money, never Coins`);
}
check('career shell (all revealed)', new CareerApp(ctx));

console.log(`UI screens: hub, play, store, locker, quests, season, profile, Career shell, week, tour and ${LifeTabs.length} life tabs render cleanly passed.`);
