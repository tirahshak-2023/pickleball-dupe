// Crews in the browser's local-first mode: the client, the computer-run crews and the screens' markup.
import assert from 'node:assert/strict';
import { MemoryAdapter, freshProfile } from '../src/save.js';
import { CrewClient } from '../src/crew-client.js';
import { equippedIds, loanedIds, applyResult } from '../src/progress.js';
import { grantItem } from '../src/progress.js';

const profile = freshProfile();
profile.name = 'TESTER'; profile.level = 6; profile.coins = 5000;
const adapter = new MemoryAdapter();
const client = new CrewClient({ getProfile: () => profile, save: () => {}, adapter, fetchImpl: null });
assert.equal(await client.connect(), 'local', 'without a server the crews run locally');
assert.ok(profile.crew.id.startsWith('p') && profile.crew.key.length >= 16, 'an anonymous identity is made once');
const id1 = profile.crew.id;

// computer-run crews are there to join
let dir = await client.call('directory');
assert.ok(dir.ok && dir.crews.length >= 4);
const open = dir.crews.find((c) => c.policy === 'open');
const invite = dir.crews.find((c) => c.policy === 'invite');
assert.equal((await client.call('join', { crewId: invite.id })).reason, 'invite-only');
const j = await client.call('join', { crewId: open.id });
assert.ok(j.ok && j.joined);
let mine = await client.refresh();
assert.equal(mine.crew.id, open.id);
assert.equal(profile.crew.kit.tag, open.tag, 'the crew kit is cached on the profile');
assert.deepEqual(mine.me.roles, ['member']);
assert.equal(mine.me.can.editBanner, false);
assert.equal((await client.call('setBanner', { crewId: open.id, primary: '#123456' })).reason, 'no-permission');

// gear loans are cached on the profile and count as usable gear while they last
const founder = new CrewClient({ getProfile: () => { const p = freshProfile(); p.crew = founderCrew; return p; }, save: () => {}, adapter: new MemoryAdapter(), fetchImpl: null });
const founderCrew = { id: '', key: '', wearKit: false, kit: null, loans: [] };
await founder.connect();
await founder.call('hello', { card: { name: 'Boss', level: 4 } });
const mk = await founder.call('create', { name: 'Test Crew', tag: 'tc', policy: 'open' });
assert.ok(mk.ok);
await founder.call('deposit', { crewId: mk.crew.id, amount: 2000 });
assert.ok((await founder.call('buyGear', { crewId: mk.crew.id, itemId: 'pd-hornet' })).ok);
assert.ok((await founder.call('loanGear', { crewId: mk.crew.id, itemId: 'pd-hornet', to: founderCrew.id, days: 3 })).ok);
await founder.refresh();
assert.deepEqual(founderCrew.loans, ['pd-hornet']);
const fp = { ...freshProfile(), crew: founderCrew, equipped: { paddle: 'pd-hornet', shoes: null, kit: null, band: null } };
assert.ok(loanedIds(fp).includes('pd-hornet'));
assert.deepEqual(equippedIds(fp), { paddle: 'pd-hornet' });
fp.crew = { ...founderCrew, loanUntil: Date.now() - 1 };
assert.deepEqual(equippedIds(fp), {}, 'a loan that has lapsed stops counting');

// local state survives a reload of the page
const again = new CrewClient({ getProfile: () => profile, save: () => {}, adapter, fetchImpl: null });
assert.equal((await again.refresh()).crew.id, open.id);
assert.equal(profile.crew.id, id1);

// the leaver keeps their own coins and gets no refund of deposits
profile.coins = 5000;
await client.call('deposit', { crewId: open.id, amount: 100 });
assert.ok((await client.call('leave')).left);
assert.equal(profile.coins, 5000, 'leaving never touches the player\'s own coins');

// training week pays a share of XP and the practice court adds a daily bonus
const base = (extra = {}) => ({ won: true, mode: 'quick', difficulty: 'medium', doubles: false, score: { for: 11, against: 5 }, games: [{ near: 11, far: 5 }], maxDeficit: 0, stats: { aces: 0, winners: 0, fastestMph: 30, longest: 4 }, ...extra });
const a = applyResult(freshProfile(), base());
const b = applyResult(freshProfile(), base({ xpBonus: 0.2 }));
assert.ok(b.xp > a.xp && b.xp <= Math.round(a.xp * 1.2) + 1, 'a training week adds about 20% XP');
const c = applyResult(freshProfile(), base({ practiceXp: 120, mode: 'crew-practice' }));
assert.ok(c.xp >= a.xp + 120);
assert.equal(applyResult(freshProfile(), { ...base({ xpBonus: 0.2 }), mode: 'online' }).notes.some((n) => n.includes('training')), false, 'no crew bonus online');

// screen markup renders for each tab without throwing (stub DOM)
const root = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
globalThis.document = { getElementById: () => root, querySelectorAll: () => [] };
const { CrewScreen, FriendsScreen, crest, fmtWindow } = await import('../src/ui-crew.js');
const ctx = { client: founder, profile: () => ({ ...freshProfile(), crew: founderCrew }), commit() {}, toast() {}, confirm() {}, coins: () => true };
const screen = new CrewScreen(ctx);
await screen.open();
for (const tab of ['roster', 'treasury', 'schedule', 'gear']) {
  screen.tab = tab; screen.draw();
  assert.ok(root.innerHTML.includes('TEST CREW'), `${tab} tab shows the crew`);
}
assert.ok(root.innerHTML.length > 100);
const noCrew = new CrewScreen({ ...ctx, client: new CrewClient({ getProfile: () => freshProfile(), save() {}, adapter: new MemoryAdapter(), fetchImpl: null }) });
await noCrew.open();
assert.ok(root.innerHTML.includes('Find a crew') && root.innerHTML.includes('FOUND THE CREW'));
const fr = new FriendsScreen(ctx); await fr.open();
assert.ok(root.innerHTML.includes('FRIEND CODE'));
assert.ok(crest({ emblem: 'oak', primary: '#000000', secondary: '#ffffff' }).startsWith('<svg'));
assert.match(fmtWindow({ start: Date.now(), end: Date.now() + 3 * 3_600_000 }), /to/);
console.log('Crews client: local-first mode, computer-run crews, loans, XP perks and screen markup passed.');
