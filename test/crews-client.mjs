// Crews in the browser's local-first mode: the client on a v5 save, the
// computer-run world around the player's Level, cached kit and loans, and the
// screens' markup and buttons (stub DOM, every button has a handler).
import assert from 'node:assert/strict';
import { MemoryAdapter, SaveStore, freshProfile } from '../src/save.js';
import { CrewClient, LOCAL_KEY } from '../src/crew-client.js';
import { DEBUG } from '../src/crew-ops.js';
import { CPU } from '../src/social/world.js';

DEBUG.onError = (e) => { throw e; };
let now = Date.UTC(2026, 11, 9, 10, 0, 0);
const lv = { singles: 3.8, doubles: 3.7, mixed: 3.6 };
const progression = { levelOf: (p, l) => lv[l], rankOf: (x) => (x >= 3.75 ? 'Intermediate' : 'Amateur'), chestCount: () => 1, applyMatch: () => ({ ok: true, coins: 10 }) };
const make = (profile, adapter, id) => {
  let n = 0;
  Object.assign(profile.crew, { id, key: `key-for-${id}-0123456789` });
  return new CrewClient({ getProfile: () => profile, save() {}, adapter, fetchImpl: null, progression, now: () => now, ids: (p) => `${p}${id.slice(-3)}${(++n).toString(36).padStart(4, '0')}` });
};
const tick = (ms = 1000) => { now += ms; };

const profile = freshProfile(now);
profile.name = 'TESTER'; profile.coins = 5000;
const adapter = new MemoryAdapter();
const client = make(profile, adapter, 'ptester00001');
assert.equal(await client.connect(), 'local', 'without a server the crews run locally');
assert.ok(adapter.read(LOCAL_KEY), `saved under ${LOCAL_KEY}`);
assert.equal(LOCAL_KEY, 'pbheroes.crews.local', 'not the old key that save.js wipes');
new SaveStore(adapter); // first load of the save deletes the old keys only
assert.ok(adapter.read(LOCAL_KEY), 'the crews survive the save loading');
assert.deepEqual(client.card().levels, lv);
assert.equal(client.card().chests, 1);

// computer-run crews around my Level, to join
const dir = await client.call('directory', { near: 3.8 });
assert.ok(dir.ok && dir.crews.length >= 8);
const avg = dir.crews.map((c) => c.level);
assert.ok(Math.min(...avg) < 3.8 && Math.max(...avg) > 3.8 && Math.max(...avg.map((x) => Math.abs(x - 3.8))) < 1.1, `rivals sit around my Level (${Math.min(...avg)} to ${Math.max(...avg)})`);
const invite = dir.crews.find((c) => c.policy === 'invite');
const open = dir.crews.find((c) => c.policy === 'open' && c.minLevel <= 3.8);
assert.equal((await client.call('join', { crewId: invite.id })).reason, 'invite-only');
assert.ok((await client.call('join', { crewId: open.id })).joined);
tick();
let mine = await client.refresh();
assert.equal(mine.crew.id, open.id);
assert.deepEqual(profile.crew.kit, { primary: mine.crew.primary, secondary: mine.crew.secondary, tag: open.tag, name: open.name, emblem: mine.crew.emblem }, 'the crew kit is cached on the profile');
assert.deepEqual(mine.me.roles, ['member']);
assert.equal(mine.me.can.raiseSpend, false);
assert.ok(mine.crew.members.some((m) => m.roles.includes('treasurer')) && mine.crew.members.some((m) => m.roles.includes('coach')), 'a computer-run crew has its officers');
// the page reloads: the same crew, the same identity
const again = make(profile, adapter, 'ptester00001');
assert.equal((await again.refresh()).crew.id, open.id);
// leaving never touches the player's own Coins
await client.call('deposit', { crewId: open.id, amount: 100 });
assert.ok((await client.call('leave')).left);
assert.equal(profile.coins, 5000);

// a crew of my own: recruits arrive, a computer-run Captain signs my spend, and I lend myself gear
const p2 = freshProfile(now);
p2.name = 'BOSS'; p2.coins = 3000;
const boss = make(p2, new MemoryAdapter(), 'pbosss00002');
await boss.connect();
const mk = await boss.call('create', { name: 'Test Crew', tag: 'tc', policy: 'open', size: 15 });
assert.ok(mk.ok);
assert.equal((await boss.refresh()).crew.capacity, 15);
tick(CPU.FIRST_RECRUIT_MS + 1000);
mine = await boss.refresh();
assert.equal(mine.crew.members.length, 2, 'a player looking for a crew joins an open crew');
const mate = mine.crew.members.find((m) => !m.me);
assert.ok((await boss.call('deposit', { crewId: mk.crew.id, amount: 2000 })).ok);
assert.ok((await boss.call('setRole', { crewId: mk.crew.id, playerId: p2.crew.id, role: 'treasurer', on: true })).ok);
assert.ok((await boss.call('setRole', { crewId: mk.crew.id, playerId: mate.id, role: 'captain', on: true })).ok);
assert.equal((await boss.call('setRole', { crewId: mk.crew.id, playerId: mate.id, role: 'vice', on: true })).reason, 'no-permission', 'only the new Captain hands out roles');
mine = await boss.refresh();
assert.deepEqual(mine.me.roles, ['treasurer', 'coach']);
const gear = await boss.call('raiseSpend', { crewId: mk.crew.id, kind: 'gear', itemId: 'pd-hornet' });
assert.ok(gear.ok && gear.signedAs === 'treasurer');
tick(CPU.REPLY_MS + 1000);
mine = await boss.refresh();
assert.ok(mine.crew.locker.some((g) => g.id === 'pd-hornet'), 'the computer-run Captain signed and the gear is bought');
assert.equal(mine.crew.spendLog[0].status, 'approved');
assert.ok((await boss.call('loanGear', { crewId: mk.crew.id, itemId: 'pd-hornet', to: p2.crew.id, days: 3 })).ok);
await boss.refresh();
assert.deepEqual(p2.crew.loans, ['pd-hornet'], 'loans are cached on the profile');
assert.equal(p2.crew.loanUntil, now + 3 * 86_400_000);

// ---------------------------------------------------------------- screens on a stub DOM
const fields = {};
const root = { innerHTML: '', addEventListener() {}, removeEventListener() {}, querySelector: (s) => fields[s] || null, querySelectorAll: () => [], contains: () => true, isConnected: true, closest: () => null };
globalThis.document = { getElementById: () => root, activeElement: null, head: { appendChild() {} }, createElement: () => ({}) };
const { CrewScreen, FriendsScreen, crest, fmtWindow, profileCardHtml } = await import('../src/ui-crew.js');
const toasts = [], played = [], reports = [];
const ctx = {
  client: boss, profile: () => p2, commit() {}, toast: (h) => toasts.push(h), confirm: (o) => o.onOk?.(), autoRefresh: false,
  coins: (d) => { if (d < 0 && p2.coins < -d) return false; p2.coins += d; return true; },
  play: async (spec) => { played.push(spec); return { winner: 'near', games: [{ near: 11, far: 4 }], forfeit: null }; },
  showReport: (r) => reports.push(r),
};
const acts = (html) => [...new Set([...html.matchAll(/data-act="([^"]+)"/g)].map((m) => m[1]))];
const press = (s, act, data = {}) => s.handlers[act].call(s, data);
const checkScreen = (s, label) => {
  for (const a of acts(root.innerHTML)) assert.ok(s.handlers[a], `${label}: the ${a} button has a handler`);
  assert.ok(!/\bdemo\b|computer-run|\bbots?\b/i.test(root.innerHTML), `${label}: nothing is labelled as computer-run`);
};
const screen = new CrewScreen(ctx);
await screen.open();
for (const tab of ['home', 'members', 'battles', 'tournaments', 'treasury', 'settings']) {
  await press(screen, 'tab', { id: tab });
  assert.ok(root.innerHTML.includes('TEST CREW'), `${tab} shows the crew`);
  checkScreen(screen, tab);
}
// the treasury tab: deposit from my Coins, raise a spend, see it as a card waiting for the Captain
await press(screen, 'tab', { id: 'treasury' });
const coins0 = p2.coins, tre0 = screen.data.crew.treasury;
await press(screen, 'deposit');
assert.equal(p2.coins, coins0 - 100);
assert.equal(screen.data.crew.treasury, tre0 + 100);
await press(screen, 'raise', { kind: 'court' });
assert.ok(root.innerHTML.includes('Practice courts') && root.innerHTML.includes('Treasurer: ✓ BOSS') && root.innerHTML.includes('Captain: to sign'), 'the pending card shows both signatures');
tick(CPU.REPLY_MS + 1000);
await screen.reload();
assert.equal(screen.data.crew.court, 1, 'the computer-run Captain signed it');
// battles: challenge a rival with a window, the rival answers, I play my line
await press(screen, 'tab', { id: 'battles' });
const rival = screen.ui.rivals[0];
await press(screen, 'seg', { form: 'battle', name: 'rival', value: rival.id });
await press(screen, 'seg', { form: 'battle', name: 'size', value: 'small' });
await press(screen, 'add-window', { form: 'battle' });
assert.equal(screen.draft.battle.windows.length, 1, 'a window from the steppers');
screen.draft.battle.windows = [{ start: now, end: now + 3 * 3_600_000 }];
await press(screen, 'send-battle');
assert.equal(screen.data.events.filter((e) => e.kind === 'battle' && e.host === mk.crew.id).length, 1);
tick(CPU.REPLY_MS + 1000);
await screen.reload();
const live = screen.data.events.find((e) => e.kind === 'battle' && e.host === mk.crew.id);
assert.equal(live.status, 'live');
assert.ok(root.innerHTML.includes('PLAY MY LINE'));
checkScreen(screen, 'battles live');
await press(screen, 'play-line', { id: live.id, fx: live.myLine.fixtureId, line: String(live.myLine.line) });
assert.equal(played.length, 1);
assert.equal(played[0].mode, 'crew-battle');
assert.equal(reports.length, 1);
assert.ok(reports[0].counted && reports[0].crew.ok && reports[0].won);
// members: roles (promote) through the role editor
await press(screen, 'tab', { id: 'members' });
assert.ok(!root.innerHTML.includes('data-act="roles"'), 'only the Captain edits roles');
// lineups: a battle in a later window stays 'agreed' so the Coach can edit the lineup
await press(screen, 'tab', { id: 'battles' });
await press(screen, 'seg', { form: 'battle', name: 'rival', value: screen.ui.rivals[1].id });
await press(screen, 'seg', { form: 'battle', name: 'size', value: 'small' });
screen.draft.battle.windows = [{ start: now + 26 * 3_600_000, end: now + 29 * 3_600_000 }];
await press(screen, 'send-battle');
tick(CPU.REPLY_MS + 1000);
await screen.reload();
const later = screen.data.events.find((e) => e.kind === 'battle' && e.status === 'agreed');
assert.ok(later && root.innerHTML.includes('SAVE LINEUP'), 'the Coach sees the lineup editor');
await press(screen, 'slot', { id: later.id, line: '0', slot: '0' });
await press(screen, 'slot-set', { id: later.id, player: p2.crew.id });
await press(screen, 'lineup-save', { id: later.id });
assert.deepEqual(screen.data.events.find((e) => e.id === later.id).lineup[0].map((x) => x.id), [p2.crew.id], 'line 1 is mine');
await press(screen, 'availability', { id: later.id, on: '0' });
assert.equal(screen.data.events.find((e) => e.id === later.id).sitOut, true);
// tournaments: invite two crews with an entry; our entry waits in the Treasury for signatures
await press(screen, 'tab', { id: 'tournaments' });
await press(screen, 'tour-pick', { id: screen.ui.rivals[2].id });
await press(screen, 'tour-pick', { id: screen.ui.rivals[3].id });
await press(screen, 'seg', { form: 'tour', name: 'entry', value: '100' });
screen.draft.tour.windows = [{ start: now + 30 * 3_600_000, end: now + 33 * 3_600_000 }];
await press(screen, 'send-tour');
assert.equal(screen.data.events.filter((e) => e.kind === 'tournament' && e.host === mk.crew.id).length, 1);
assert.ok(screen.data.crew.spends.some((s) => s.kind === 'entry' && s.canSign), 'the entry spend is a card I can sign as Treasurer');
// settings: joining rules, size, a slot bought with my own Coins
await press(screen, 'tab', { id: 'settings' });
checkScreen(screen, 'settings (Coach and Treasurer)');
const purse = p2.coins, cap = screen.data.crew.capacity;
await press(screen, 'buy-slot');
assert.equal(screen.data.crew.capacity, cap, 'only the Captain adds slots');
assert.equal(p2.coins, purse, 'and the Coins taken for it came back');
await press(screen, 'wear-kit');
assert.equal(p2.crew.wearKit, true);
// the no-crew screen and the friends screen
const p3 = freshProfile(now);
const loner = make(p3, new MemoryAdapter(), 'ploner00003');
const lonely = new CrewScreen({ ...ctx, client: loner, profile: () => p3 });
await lonely.open();
assert.ok(root.innerHTML.includes('Find a crew') && root.innerHTML.includes('FOUND THE CREW'));
checkScreen(lonely, 'no crew');
fields['#cf-name'] = { value: 'Lone Wolves' }; fields['#cf-tag'] = { value: 'LW' };
await press(lonely, 'seg', { form: 'create', name: 'policy', value: 'open' });
await press(lonely, 'create');
assert.equal(lonely.data.crew.name, 'LONE WOLVES');
tick(CPU.FIRST_RECRUIT_MS + 1000);
await lonely.reload();
await press(lonely, 'tab', { id: 'members' });
const recruit = lonely.data.crew.members.find((m) => !m.me);
assert.ok(recruit, 'a player looking for a crew joined');
await press(lonely, 'roles', { id: recruit.id });
assert.ok(root.innerHTML.includes('MAKE CAPTAIN') && root.innerHTML.includes('data-act="set-role"'));
checkScreen(lonely, 'members (Captain)');
await press(lonely, 'set-role', { id: recruit.id, role: 'treasurer', on: '1' });
assert.ok(lonely.data.crew.members.find((m) => m.id === recruit.id).roles.includes('treasurer'), 'promoted to Treasurer');
delete fields['#cf-name']; delete fields['#cf-tag'];
p3.coins = 1000;
const cap3 = lonely.data.crew.capacity, price3 = lonely.data.crew.slotPrice;
await press(lonely, 'buy-slot');
assert.deepEqual([lonely.data.crew.capacity, p3.coins, price3], [cap3 + 1, 1000 - price3, 400], 'the Captain buys the 21st slot with their own Coins');
const fr = new FriendsScreen({ ...ctx, client: loner, profile: () => p3 });
await fr.open();
assert.ok(root.innerHTML.includes('Your friend code') && root.innerHTML.includes(fr.data.code));
checkScreen(fr, 'friends');
assert.ok(crest({ emblem: 'oak', primary: '#000000', secondary: '#ffffff' }).startsWith('<svg'));
assert.match(fmtWindow({ start: now, end: now + 3 * 3_600_000 }), / to /);
assert.ok(profileCardHtml(fr.data.card).includes('Singles'));
console.log(`Crews client: local-first on a v5 save (${LOCAL_KEY}), ${dir.crews.length} rival crews around Level 3.80, kit and loans cached, a computer-run Captain's signature, and every button on 6 crew tabs, the no-crew page and Friends; a battle line played through ctx.play, a lineup edited and saved, a tournament with its entry spend, a recruit promoted, a slot bought with own Coins (refused and refunded for a non-Captain) passed.`);
