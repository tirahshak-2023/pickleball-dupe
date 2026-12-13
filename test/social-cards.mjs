// Profile cards: name, friend code, the look in words, Level and rank per
// ladder, chests and Crew; cleaning of what a client sends; the client's own
// card from a v5 save through the Progression API (and its stand-ins).
import assert from 'node:assert/strict';
import { CrewService } from '../src/crew-service.js';
import { dispatch } from '../src/crew-ops.js';
import { profileCard, lookSummary, colourName, cleanLook, topLevel, friendCode } from '../src/social/cards.js';
import { fallbackRank, createProgression, FALLBACK } from '../src/social/progression.js';
import { CrewClient } from '../src/crew-client.js';
import { MemoryAdapter, freshProfile, DEFAULT_LOOK } from '../src/save.js';

// rank bands (architecture section 3) at every edge
const edges = [[2, 'Beginner'], [2.99, 'Beginner'], [3, 'Amateur'], [3.74, 'Amateur'], [3.75, 'Intermediate'], [4.49, 'Intermediate'], [4.5, 'Advanced'], [5.49, 'Advanced'],
  [5.5, 'Pro'], [6.24, 'Pro'], [6.25, 'Epic'], [6.74, 'Epic'], [6.75, 'Legend'], [7.14, 'Legend'], [7.15, 'Grandmaster'], [8, 'Grandmaster']];
for (const [lv, name] of edges) assert.equal(fallbackRank(lv).name, name, `Level ${lv}`);

// the look in plain words
assert.equal(colourName('#e2432a'), 'red');
assert.equal(colourName('#1d2534'), 'navy', 'the nearest named colour');
assert.equal(colourName('nope'), '');
assert.equal(lookSummary(DEFAULT_LOOK), 'Medium skin, short dark brown hair, red top and navy shorts, athletic, right-handed');
assert.equal(lookSummary({ ...DEFAULT_LOOK, skin: 5, hair: 'ponytail', hairColor: '#e8d08a', hand: 'left', build: 'slim' }), 'Deep skin, blond ponytail, red top and navy shorts, slim, left-handed');
assert.deepEqual(cleanLook({ skin: 99, hair: '<b>', top: 'red', hand: 'left' }), { skin: 5, hair: 'short', hairColor: '#2b1d14', top: '#e2432a', shorts: '#1c2433', shoes: '#f4f4f0', paddle: '#d9f23a', build: 'athletic', height: 'medium', hand: 'left', headwear: 'cap' });
assert.deepEqual(topLevel({ singles: 3.2, doubles: 3.9, mixed: 3.5 }), { ladder: 'doubles', level: 3.9 });

// a card from the service: cleaned input, Levels per ladder, ranks, chests, crew and roles
let t = Date.UTC(2026, 11, 9, 12, 0, 0), n = 0;
const svc = new CrewService(null, { now: () => t, ids: (p) => `${p}${(++n).toString(36).padStart(5, '0')}` });
const A = 'paaaaaaaa1', B = 'pbbbbbbbb2';
assert.ok(dispatch(svc, A, 'hello', { card: { name: 'ava <script>', levels: { singles: 4.567, doubles: 9, mixed: 'x' }, chests: 3, look: { ...DEFAULT_LOOK, top: '#1e66f5' }, style: 'dinker' } }).ok);
assert.ok(dispatch(svc, B, 'hello', { card: { name: 'Ben', levels: { singles: 3 } } }).ok);
assert.equal(dispatch(svc, A, 'hello', { card: { name: 'ava <script>', cpu: true } }).ok && svc.isCpu(A), false, 'a client can never mark itself computer-run');
const crew = svc.create(A, { name: 'Card Crew', tag: 'CRD', policy: 'open' }).crew;
assert.ok(svc.join(B, crew.id).joined);
assert.ok(svc.setRole(A, crew.id, B, 'treasurer', true).ok);
const ca = svc.card(A);
assert.equal(ca.name, 'AVA SCRIPT');
assert.equal(ca.code, friendCode(A));
assert.deepEqual(ca.levels, { singles: 4.57, doubles: 8, mixed: 2.5 }, 'two decimals, 2.00 to 8.00, unknown is the start Level');
assert.deepEqual(ca.ranks, { singles: 'Advanced', doubles: 'Grandmaster', mixed: 'Beginner' });
assert.deepEqual(ca.top, { ladder: 'doubles', level: 8, rank: 'Grandmaster' });
assert.equal(ca.chests, 3);
assert.equal(ca.style, 'dinker');
assert.equal(ca.lookSummary, 'Medium skin, short dark brown hair, blue top and navy shorts, athletic, right-handed');
assert.deepEqual(ca.crew, { id: crew.id, name: 'CARD CREW', tag: 'CRD', emblem: 'bolt', primary: '#e2432a', secondary: '#1c2433', roles: ['captain', 'coach'] });
const cb = svc.card(B);
assert.deepEqual(cb.crew.roles, ['treasurer']);
assert.equal(cb.cpu, false);
// what another player sees: only after they follow and the owner accepts
assert.equal(dispatch(svc, B, 'viewProfile', { playerId: A }).reason, 'not-followed');
assert.ok(dispatch(svc, B, 'follow', { playerId: A }).ok && dispatch(svc, A, 'respondFollow', { playerId: B, accept: true }).ok);
const seen = dispatch(svc, B, 'viewProfile', { playerId: A }).profile;
assert.deepEqual([seen.name, seen.levels, seen.chests, seen.crew.tag], [ca.name, ca.levels, 3, 'CRD']);
assert.deepEqual(Object.keys(profileCard(svc.player(A))).sort(), ['chests', 'code', 'crew', 'id', 'levels', 'look', 'lookSummary', 'name', 'ranks', 'style', 'top'].sort());

// the client's own card from a v5 save
const p = freshProfile(t);
p.name = 'Tester';
p.look = { ...DEFAULT_LOOK, skin: 4 };
const real = { levelOf: (_, l) => ({ singles: 5.123, doubles: 4.4, mixed: 4 })[l], rankOf: (lv) => ({ name: lv >= 5 ? 'Top' : 'Mid' }), chestCount: () => 2 };
const client = new CrewClient({ getProfile: () => p, save() {}, adapter: new MemoryAdapter(), fetchImpl: null, progression: real, now: () => t });
const mine = client.card();
assert.deepEqual(mine.levels, { singles: 5.12, doubles: 4.4, mixed: 4 });
assert.equal(mine.chests, 2);
assert.equal(mine.name, 'Tester');
assert.equal(mine.look.skin, 4);
assert.equal(client.rankName(5.2), 'Top', 'rank titles come from the Progression API when it is there');
const standIn = new CrewClient({ getProfile: () => p, save() {}, adapter: new MemoryAdapter(), fetchImpl: null, progression: {}, now: () => t });
assert.deepEqual(standIn.card().levels, { singles: FALLBACK.START_LEVEL, doubles: FALLBACK.START_LEVEL, mixed: FALLBACK.START_LEVEL });
assert.equal(standIn.card().chests, 0);
assert.equal(standIn.rankName(3.8), 'Intermediate');
assert.equal(createProgression({ ensureChests: () => ({ slots: [{}, null, {}, null] }) }).chestCount(p), 2, 'chests counted from the chest slice when only ensureChests is given');
assert.equal(createProgression({ rankOf: () => 'Pro' }).rankName(6), 'Pro');
await client.connect();
await client.refresh();
const own = (await client.call('card')).card;
assert.deepEqual([own.levels.singles, own.chests, own.ranks.singles], [5.12, 2, 'Advanced']);
console.log(`Social cards: ${edges.length} rank-band edges, the look in words, cleaned names/looks/Levels, Level and rank per ladder, chests, crew and roles, visible only after an accepted follow, and the client's card from a v5 save (real and stand-in Progression) passed.`);
