// Career story moments (owner, 2026-12-12): every moment is a scene with choices that do something; follow-ups exist;
// no moment names a feature the player cannot have yet; the text has no holes; the same seed tells the same story.
import assert from 'node:assert/strict';
import * as C from '../src/career/index.js';
import * as Story from '../src/career/story.js';
import { STAGES } from '../src/career/stages.js';

const SCENES = ['talk', 'meeting', 'ceremony', 'auction', 'phone', 'press', 'paper', 'session', 'form', 'montage', 'visit', 'shop', 'letter'];
const QUIET = ['ceremony', 'montage', 'paper', 'letter'];
const HOOKS = ['week', 'match', 'day'];
const make = (seed = 8, extra = {}) => C.newCareer({ name: 'Sam Reyes', gender: 'm', age: 18, nation: 'USA', seed, story: true, ...extra });

// ---------------------------------------------------------------- the catalogue
const cat = Story.catalogue();
assert.ok(cat.length >= 30, `the student catalogue has its moments (${cat.length})`);
const ids = new Set(cat.map((m) => m.id));
for (const m of cat) {
  assert.ok(SCENES.includes(m.scene), `${m.id}: a known scene type (${m.scene})`);
  assert.ok(m.choices?.length, `${m.id}: has choices`);
  assert.ok(m.lines?.length, `${m.id}: has lines`);
  if (!QUIET.includes(m.scene)) assert.ok(m.choices.some((c) => c.fx || c.run || c.next), `${m.id}: at least one choice does something`);
  if (m.hook) assert.ok(HOOKS.includes(m.hook), `${m.id}: a known hook`);
  if (m.hook) assert.equal(typeof m.when, 'function', `${m.id}: a hooked moment has a trigger`);
  if (m.stage) assert.ok(STAGES.includes(m.stage), `${m.id}: a known stage`);
  for (const n of [...(m.next || []), ...m.choices.flatMap((c) => c.next || [])]) assert.ok(ids.has(n), `${m.id}: follow-up ${n} exists`);
  for (const c of m.choices) for (const r of [].concat(c.fx?.rel || [])) assert.ok(r.who && r.cause, `${m.id}/${c.id}: a relationship effect names who and why`);
}
// every follow-up named inside a run() exists too
for (const m of cat) for (const c of m.choices) if (c.run) for (const n of String(c.run).match(/'[a-z-]+'/g) || []) {
  const id = n.slice(1, -1);
  if (/next: \[[^\]]*'/.test(String(c.run)) && String(c.run).includes(`next: [${n}`) ) assert.ok(ids.has(id), `${m.id}/${c.id}: follow-up ${id} exists`);
}

// ---------------------------------------------------------------- views: no holes, no unopened features
const BANNED = /\b(sponsor|agent|auction|analyst|physio|psycholog|nightclub|transfer|gift)/i;
const HOLES = /undefined|NaN|\[object|null\b|\$\{/;
function viewAll(c, label, only = null) {
  for (const m of cat) {
    if (m.stage && m.stage !== 'student') continue;
    if (only && !only.includes(m.id)) continue;
    let v;
    const had = c.moments.q.some((x) => x.id === m.id);
    try { Story.queue(c, m.id, { won: true }); v = C.storyView(c, m.id); } finally { if (!had) Story.unqueue(c, m.id); }
    assert.ok(v, `${label}: ${m.id} has a view`);
    const text = [v.title, v.kicker, ...v.lines.map((l) => l.text), ...v.choices.flatMap((ch) => [ch.label, ch.hint, ...ch.then.map((t) => t.text)])].filter(Boolean).join(' ');
    assert.ok(!HOLES.test(text), `${label}: ${m.id} text has no holes: ${text.match(HOLES)?.[0]} in "${text.slice(0, 160)}"`);
    assert.ok(!BANNED.test(text), `${label}: ${m.id} names no unopened feature: ${text.match(BANNED)?.[0]}`);
    for (const p of v.cast) assert.ok(p.name && p.look, `${label}: ${m.id} cast ${p.role} has a name and a look`);
  }
}
{
  const c = make();
  viewAll(c, 'before the academy', ['approach', 'call-coach', 'home-talk', 'boss-talk', 'academy-visits']);
  C.storyAuto(c);
  assert.ok(c.student.academy && c.student.term, 'the first evening ends with an academy and a term');
  viewAll(c, 'at the academy');
}

// ---------------------------------------------------------------- the first evening, in order
{
  const c = make(12);
  assert.equal(C.storyNext(c), 'approach', 'the coach walks up first');
  const v = C.storyView(c);
  assert.equal(v.scene, 'talk');
  assert.ok(v.lines.some((l) => /professional career/.test(l.text)), 'the coach asks the question');
  assert.deepEqual(v.choices.map((x) => x.id), ['more', 'later']);
  let r = C.storyPlay(c, 'approach', 'more');
  assert.ok(r.ok);
  assert.equal(C.storyNext(c), 'home-talk', 'an 18-year-old talks to family');
  r = C.storyPlay(c, 'home-talk', 'help');
  assert.equal(c.money, 3600, 'family help');
  assert.equal(C.storyNext(c), 'academy-visits');
  const visits = C.storyView(c).extra.stops;
  assert.equal(visits.length, 3, 'three academies');
  assert.ok(visits.every((s) => s.coach && s.feeText && s.blurb), 'each with a coach, a fee and a blurb');
  assert.equal(C.storyPlay(c, 'academy-visits', 'choose', {}).ok, false, 'choose needs an academy');
  r = C.storyPlay(c, 'academy-visits', 'choose', { academy: visits[2].id });
  assert.ok(r.ok);
  assert.equal(C.storyNext(c), 'registration');
  assert.equal(C.storyPlay(c, 'registration', 'sign', { name: '  ' }).ok, false, 'a name is needed');
  r = C.storyPlay(c, 'registration', 'sign', { name: 'Sam Reyes', age: 22, hand: 'left' });
  assert.ok(r.ok);
  assert.equal(c.me.age, 22, 'the form sets the age');
  assert.equal(c.me.hand, 'left', 'and the hand');
  assert.equal(c.money, 3100, 'savings follow the age (22: $2,500 + family help)');
  assert.equal(C.storyNext(c), 'money-talk');
  const mv = C.storyView(c);
  assert.ok(!mv.choices.some((x) => x.id === 'full'), 'an elite term in full is not offered with $3,100');
  assert.ok(mv.choices.some((x) => x.id === 'cheaper'), 'a cheaper academy is');
  r = C.storyPlay(c, 'money-talk', 'plan');
  assert.ok(r.ok && c.student.term.plan.weekly === Math.round(3500 * 1.1 / 12), 'the weekly plan costs 10% more');
  assert.equal(C.storyNext(c), 'job-interview');
  assert.equal(C.storyPlay(c, 'job-interview', 'take', { kind: 'nope', days: 3 }).ok, false, 'a job must be real');
  r = C.storyPlay(c, 'job-interview', 'take', { kind: 'warehouse', days: 4, answers: [0.1, -0.05, 0.05] });
  assert.ok(r.ok && c.student.job.days === 4 && c.student.job.pay === 75, 'a 22-year-old warehouse picker');
  assert.equal(C.storyNext(c), 'kit-list');
  C.storyPlay(c, 'kit-list', 'shop');
  assert.equal(C.storyNext(c), 'kit-shop');
  assert.equal(C.storyPlay(c, 'kit-shop', 'buy', { cart: { paddle: 3, shoes: 3, bag: 1 } }).ok, true, 'buy the best');
  assert.equal(c.money, 3100 - 450, 'paid for the kit');
  assert.equal(C.storyPlay(c, 'kit-shop', 'buy', {}).ok, false, 'the shop is gone once left');
  assert.equal(C.storyNext(c), 'first-night');
  C.storyPlay(c, 'first-night', 'sleep');
  assert.equal(C.storyNext(c), null, 'the first evening is over');
  const home = C.careerHome(c);
  assert.equal(home.stage, 'student');
  assert.ok(home.coach.next.text && !/\d/.test(home.coach.next.text), 'the next step has no number');
  assert.ok(home.wallet.job && home.wallet.term.plan, 'the wallet shows the job and the plan');
}

// ---------------------------------------------------------------- not now
{
  const c = make(13);
  C.storyPlay(c, 'approach', 'later');
  assert.equal(C.storyNext(c), null, 'not now: nothing waits');
  assert.ok(C.storyAsk(c, 'call-coach').ok, 'you can call the coach back');
  assert.equal(C.storyNext(c), 'call-coach');
  C.storyPlay(c, 'call-coach', 'ready');
  assert.equal(C.storyNext(c), 'home-talk');
}

// ---------------------------------------------------------------- refusals do not change anything
{
  const c = make(14);
  const before = JSON.stringify(c);
  assert.equal(C.storyPlay(c, 'kit-shop', 'buy', {}).ok, false, 'a moment that is not waiting');
  assert.equal(C.storyPlay(c, 'approach', 'nope').ok, false, 'an answer that is not offered');
  assert.equal(JSON.stringify(c), before, 'nothing changed');
}

// ---------------------------------------------------------------- the same seed tells the same story
{
  const a = make(30), b = make(30);
  C.storyAuto(a); C.storyAuto(b);
  assert.equal(Story.storyHash(a), Story.storyHash(b));
  assert.equal(C.storyView(a, 'approach')?.lines[0]?.text, C.storyView(b, 'approach')?.lines[0]?.text);
}

console.log(`Career story tests passed (${cat.length} moments).`);
