// The Crew pages' actions in Route B and C (ui2/core/crew-events.js) on the real crew service: challenge a
// computer-run crew and play the line it agrees to, answer a challenge that comes in, call a practice and
// see who signed up, ask the treasury for a spend. Every button the pages draw has an action behind it, and
// every request they send is one the service accepts. (Before this, Route B and C could not start or answer
// any battle, and the treasury listed things nobody could ask for.)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createCrewServer } from '../server/crews.js';
import { dispatch, OPS } from '../src/crew-ops.js';
import { LIMITS, SPEND_KINDS, EVENT_KINDS, EMBLEMS } from '../src/crew-service.js';
import { LINE_SETS, LINE_SET_NAMES, LENGTH_NAMES } from '../src/social/battle.js';

const root = new URL('../', import.meta.url);
const src = readFileSync(new URL('ui2/core/crew-events.js', root), 'utf8');

let T = Date.parse('2026-12-14T10:00:00Z');
const { service } = createCrewServer({ now: () => T, world: true });
const ME = 'ptester001';
const call = (op, args = {}) => dispatch(service, ME, op, args);
assert.ok(call('hello', { card: { name: 'Sam', levels: { singles: 2.6, doubles: 2.6, mixed: 2.6 } } }).ok);
assert.ok(call('create', { name: 'Night Shift', tag: 'NSX' }).ok, 'a crew of my own');

// the bits of the menus the module leans on, as small fakes; D.CREW is drawn from the service's own view
const toasts = [], sheets = {}, acts = {};
const sent = [];
const D = { CREW: null, GEAR: [{ id: 'g1', name: 'Test paddle', rar: 'rare', slot: 'paddle' }], GBY: {}, RARITY: { rare: { n: 'Rare' }, common: { n: 'Common' } } };
D.GBY.g1 = D.GEAR[0];
const sync = () => {
  const m = call('mine');
  const cr = m.crew;
  D.CREW = {
    id: cr.id, name: cr.name, tag: cr.tag, a: cr.primary, b: cr.secondary, capacity: cr.capacity, slotPrice: cr.slotPrice, treasury: cr.treasury,
    can: m.me.can, raw: cr,
    all: cr.members.map((x) => ({ rid: x.id, name: x.name, me: !!x.me, cpu: !!x.cpu, roles: x.roles, level: x.top?.level ?? 2.5 })),
    battles: (m.events || []).map((e) => ({ id: e.id, vs: '', ev: e, playable: !!e.myLine })),
  };
};
sync();
const K = {
  btn: (label, o = {}) => `<button ${o.act ? `data-act="${o.act}"` : ''} ${o.v !== undefined ? `data-v="${o.v}"` : ''} ${o.off ? 'disabled' : ''}>${label}</button>`,
  panel: (t, b) => `<section>${t}${b}</section>`, empty: (t, b) => `<p>${t} ${b}</p>`,
};
const PB = {
  S: { tab: {} }, acts,
  sheet: (id, def) => { sheets[id] = def; return def; },
  openSheet: (id) => { PB.overlay = id; sheets[id].render({}); },
  refreshSheet: () => { if (PB.overlay) sheets[PB.overlay].render({}); },
  closeOverlay: () => { PB.overlay = null; },
  confirm: (t, b, yes, act, ds) => { PB.confirmed = { act, ds }; },
  toast: (m, tone) => toasts.push([m, tone]),
  refresh: () => {}, toVersus: (cfg) => { PB.versus = cfg; },
  crewOp: async (op, args) => { sent.push(op); const r = call(op, args); if (!r?.ok) toasts.push([r?.message, 'bad']); sync(); return r; },
};
const G = {
  crewRules: { LIMITS, SPEND_KINDS, EVENT_KINDS, EMBLEMS, LINE_SETS, LINE_SET_NAMES, LENGTH_NAMES },
  crew: { call: async (op, args) => call(op, args), matchSpec: async (id, opts) => call('matchSpec', { eventId: id, ...opts }) },
};
// the module reads the same clock as the service
class TestDate extends Date { constructor(...a) { super(...(a.length ? a : [T])); } static now() { return T; } }
const ctx = vm.createContext({ PB, G, D, K, ROUTE: 'b', esc: (s) => String(s), fmt: (n) => String(Math.round(n)), ic: () => '', Date: TestDate, Math, JSON, Promise, console });
vm.runInContext(src, ctx);
const CE = PB.cev, S = PB.S;
const flush = () => new Promise((r) => setTimeout(r, 0));
const later = async (ms) => { T += ms; call('mine'); sync(); await flush(); };

// every button drawn has an action (the crew page's own actions live in core/social.js and the route)
const ELSEWHERE = new Set(['crewPlay', 'tab']);
const checkActs = (html, where) => {
  for (const [, a] of html.matchAll(/data-act="([a-zA-Z]+)"/g)) assert.ok(acts[a] || ELSEWHERE.has(a), `${where}: "${a}" has an action`);
};

// time windows: plain choices, each at least an hour, "now" first
const ws = CE.windows(T);
assert.ok(ws.length >= 2 && ws[0].id === 'now', 'a window that starts now is offered');
for (const w of ws) assert.ok(w.end - Math.max(w.start, T) >= 3600e3, `${w.label}: at least an hour`);

// 1. a challenge that comes in (computer-run rivals challenge a person's crew a minute after it starts):
// it waits for my answer, the Battles card counts it, and Accept answers it
await later(61_000);
const incoming = D.CREW.battles.map((b) => b.ev).find((e) => e.kind === 'battle' && e.host !== D.CREW.id && CE.needsMe(e));
assert.ok(incoming, 'a rival crew challenged us');
assert.ok(CE.waiting() >= 1, 'the Battles card counts it');
checkActs(CE.page(), 'battles page with a challenge');
assert.match(CE.card(incoming), /Accept/);
acts.cevAnswer({ id: incoming.id, ok: 'true' });
await flush();
assert.equal(D.CREW.battles.map((b) => b.ev).find((e) => e.id === incoming.id).answers[D.CREW.id]?.status, 'accepted', 'my answer is recorded');
assert.equal(CE.waiting(), 0, 'nothing left to answer');

// 2. challenge a computer-run crew near my Level
checkActs(CE.page(), 'battles page');
acts.cevNew({ v: 'battle' });
await flush(); await flush();
assert.ok(S.cev.rivals?.length > 0, 'rival crews are offered');
const html = sheets['cev-new'].render({});
checkActs(html, 'challenge sheet');
assert.match(html, /disabled[^>]*>Send the challenge/, 'nothing to send until a rival is picked');
const rival = S.cev.rivals.slice().sort((a, b) => Math.abs(a.level - 2.6) - Math.abs(b.level - 2.6))[0];
acts.cevForm({ k: 'rival', v: rival.id });
acts.cevForm({ k: 'length', v: 'short' });
// scouting them first (the Captain scouts while nobody is the Analyst)
assert.match(sheets['cev-new'].render({}), /Scout them/);
await acts.cevScout({ v: rival.id });
assert.match(sheets['cev-new'].render({}), /battles played/, `the scouting report shows (${toasts.at(-1)?.[0]})`);
checkActs(sheets['cev-new'].render({}), 'challenge sheet, scouted');
await acts.cevSend();
let ev = D.CREW.battles.map((b) => b.ev).find((e) => e.kind === 'battle' && e.host === D.CREW.id);
assert.ok(ev && ev.status === 'proposed', `the challenge is sent (${toasts.at(-1)?.[0]})`);
assert.equal(ev.length, 'short');
// before they answer, the Coach picks the lines; a player picked again moves line
assert.match(CE.card(ev), /Pick the lines/, 'the Coach can pick the lines');
acts.cevLineup({ id: ev.id });
acts.cevLine({ i: '0', v: ME });
acts.cevLine({ i: '1', v: ME });
checkActs(sheets['cev-lineup'].render({}), 'lineup sheet');
assert.equal(S.cev.lineup.lines[0].length, 0, 'a player plays one line'); assert.equal(S.cev.lineup.lines[1][0], ME);
await acts.cevLineSave();
const saved = call('mine').events.find((e) => e.id === ev.id);
assert.ok(saved.lineup?.[1]?.some((p) => p.id === ME), `the lines are saved (${toasts.at(-1)?.[0]})`);
// other times: the sheet offers plain windows to send as new times
acts.cevTimes({ id: ev.id, mode: 'repropose' });
checkActs(sheets['cev-times'].render({}), 'times sheet');
assert.match(sheets['cev-times'].render({}), /Send these times/);
PB.closeOverlay();
// they answer within seconds, the window is now: it goes live and my line is there to play
await later(11_000);
await later(60_000);
ev = D.CREW.battles.map((b) => b.ev).find((e) => e.id === ev.id);
assert.equal(ev.status, 'live', 'the computer-run crew accepted and the window opened');
assert.ok(ev.myLine, 'I have a line to play');
checkActs(CE.card(ev), 'live battle card');
assert.match(CE.card(ev), /Play your line/);
const spec = call('matchSpec', { eventId: ev.id, fixtureId: ev.myLine.fixtureId, line: ev.myLine.line });
assert.ok(spec.ok && spec.spec, 'the line starts a real match');

// 3. call a practice: computer-run crew-mates sign up, and I pick who to play
// (free agents ask to join a person's crew within a minute; the Captain lets them in)
await later(60_000);
for (const r of D.CREW.raw.requests || []) call('decideRequest', { crewId: D.CREW.id, playerId: r.id, accept: true });
sync();
assert.ok(D.CREW.all.length >= 2, `crew-mates joined (${D.CREW.all.length})`);
const before = D.CREW.battles.length;
acts.cevNew({ v: 'practice' });
checkActs(sheets['cev-new'].render({}), 'practice sheet');
await acts.cevSend();
assert.equal(D.CREW.battles.length, before + 1, `the practice is called (${toasts.at(-1)?.[0]})`);
await later(11_000);
const pr = D.CREW.battles.map((b) => b.ev).find((e) => e.kind === 'practice');
assert.equal(pr.status, 'live');
const card = CE.card(pr);
checkActs(card, 'practice card');
const opp = (pr.players || []).find((p) => p.id !== ME && pr.answers?.[p.id]?.status === 'accepted');
if (opp) {
  assert.match(card, /pick who to play/);
  await acts.cevPractice({ id: pr.id, opp: opp.id });
  assert.ok(PB.versus?.spec, 'a practice match against a crew-mate who signed up');
}

// 4. the treasury: pay in, then ask for new colours; it waits for the second signature
assert.ok(call('deposit', { crewId: D.CREW.id, amount: 1000 }).ok);
sync();
acts.cevSpend();
checkActs(sheets['cev-spend'].render({}), 'spend sheet');
acts.cevSpendKind({ v: 'banner' });
acts.cevSpendSet({ k: 'primary', v: '#1fb8a4' });
checkActs(sheets['cev-spend'].render({}), 'banner sheet');
await acts.cevSpendSend();
const sp = D.CREW.raw.spends.find((s) => s.kind === 'banner');
assert.ok(sp, `the spend is raised (${toasts.at(-1)?.[0]})`);
assert.equal(sp.payload.primary, '#1fb8a4');
assert.ok(sp.signed.captain, 'asking signs it as Captain');
checkActs(CE.locker(), 'locker');

// 5. every request the pages send is an operation the server knows
for (const op of new Set(sent)) assert.ok(Object.hasOwn(OPS, op), `"${op}" is a crew operation`);
for (const op of ['createEvent', 'respondEvent', 'raiseSpend', 'setLineup']) assert.ok(sent.includes(op), `the pages use ${op}`);

console.log('ui2 crew actions: challenge, answer, practice and treasury on the real service OK');
