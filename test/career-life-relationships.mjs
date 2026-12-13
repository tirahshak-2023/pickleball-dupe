// Career life, people and relationships: the cast, causes and the trend rule
// (never a single event, never random), story cards with a readable record of
// causes, selection, friends, rivals, romance (adults, own club, offered and
// never forced), break-ups and recovery, doubles chemistry, and the weekly
// newsletter. Measured numbers only.
import assert from 'node:assert/strict';
import * as P from '../src/career/people.js';
import * as Rel from '../src/career/relationships.js';
import * as N from '../src/career/newsletter.js';
import * as B from '../src/career/body.js';
import * as S from '../src/career/staff.js';
import { seededRandom } from '../src/constants.js';

const rng = (s) => seededRandom(s);
const club = (seed = 11) => P.setClub(P.freshPeople(), { clubId: 'c1', nation: 'GBR', level: 4, week: 0 }, rng(seed)).people;
const ctx = (week) => ({ week, age: 26, gender: 'm' });

// the cast
{
  const p = club();
  assert.equal(p.v, 1);
  const mates = P.teammates(p);
  assert.equal(mates.filter((m) => m.gender === 'm').length, 4);
  assert.equal(mates.filter((m) => m.gender === 'f').length, 4);
  assert.ok(mates.every((m) => m.id.startsWith('lf') && /\S+ \S+/.test(m.name) && m.age >= 18), 'invented, adult, ids that never clash with world ids');
  const world = P.setClub(P.freshPeople(), { clubId: 'c9', squad: [P.makePerson(rng(1), { id: 'p77', name: 'World Player', gender: 'f', role: 'teammate' })], manager: { id: 'q5', name: 'World Manager', gender: 'm' } }, rng(2)).people;
  assert.ok(P.person(world, 'p77') && P.person(world, 'q5').role === 'manager', 'world people keep their ids');
  const moved = P.setClub(world, { clubId: 'c10', nation: 'ESP' }, rng(3)).people;
  assert.equal(P.person(moved, 'p77').role, 'former', 'old teammates are remembered as former teammates');
  assert.deepEqual(JSON.parse(JSON.stringify(moved)), moved);
}

// the trend rule: one big event never changes a relationship; a steady trend does
{
  const p0 = club();
  const id = P.teammates(p0)[0].id;
  let one = p0;
  for (let i = 0; i < 5; i++) one = Rel.addCause(one, id, 'date', 1).people;
  for (let w = 1; w <= 8; w++) one = Rel.peopleWeek(one, {}, ctx(w), rng(w)).people;
  let steady = p0;
  for (let w = 1; w <= 5; w++) { steady = Rel.addCause(steady, id, 'trained-together', w).people; steady = Rel.peopleWeek(steady, {}, ctx(w), rng(w)).people; }
  let mixed = p0;
  for (let w = 1; w <= 8; w++) { mixed = Rel.addCause(mixed, id, w % 2 ? 'social' : 'neglect', w).people; mixed = Rel.peopleWeek(mixed, {}, ctx(w), rng(w)).people; }
  console.log(`relationship after a single week of +20 causes: ${Rel.relOf(one, id).value}; after five weeks of +2: ${Rel.relOf(steady, id).value}; after alternating weeks: ${Rel.relOf(mixed, id).value}`);
  assert.equal(Rel.relOf(one, id).value, 0, 'a single event, however big, changes nothing');
  assert.ok(Rel.relOf(steady, id).value > 0, 'a clear trend does');
  assert.equal(Rel.relOf(mixed, id).value, 0, 'no clear trend, no change');
  // the same weeks replay exactly (never random)
  let again = p0;
  for (let w = 1; w <= 5; w++) { again = Rel.addCause(again, id, 'trained-together', w).people; again = Rel.peopleWeek(again, {}, ctx(w), rng(w + 100)).people; }
  assert.equal(Rel.relOf(again, id).value, Rel.relOf(steady, id).value, 'values do not depend on the random draws');
}

// story cards carry a readable record of causes; selection and management
{
  let p = club();
  const id = P.teammates(p)[1].id;
  const cards = [];
  for (let w = 1; w <= 8; w++) {
    const r = Rel.peopleWeek(p, { day: ['practice-games'], together: [id], with: id }, ctx(w), rng(w));
    p = r.people;
    cards.push(...r.cards);
  }
  const card = cards.find((c) => c.kind === 'relationship' && c.personId === id);
  assert.ok(card && /getting on well|closest/.test(card.text), 'a card when a relationship changes level');
  assert.ok(card.causes.some((c) => /hit together/.test(c)), `with its causes: ${card.causes.join('; ')}`);
  let m = P.setClub(P.freshPeople(), { clubId: 'c1', nation: 'GBR', manager: { id: 'q1', name: 'Boss Example', gender: 'f' } }, rng(4)).people;
  for (let w = 1; w <= 6; w++) { m = Rel.noteSelection(m, { you: 'bench', playingTime: 'low', overruled: 'benched-fit' }, w).people; m = Rel.peopleWeek(m, {}, ctx(w), rng(w)).people; }
  console.log(`manager after six weeks on the bench despite a fit certificate: ${Rel.relOf(m, 'q1').value} (${Rel.relOf(m, 'q1').level}); record: ${Rel.relOf(m, 'q1').record.join('; ')}`);
  assert.ok(Rel.relOf(m, 'q1').value < 0 && Rel.relOf(m, 'q1').record.some((c) => /fit certificate/.test(c)), 'selection and being overruled strain it');
}

// friends: hitting partners, team dinners, mentoring, cheering; evenings with friends
{
  let p = club();
  const mates = P.teammates(p);
  const young = mates.slice().sort((x, y) => x.age - y.age || (x.id < y.id ? -1 : 1));
  const seen = [];
  for (let w = 1; w <= 10; w++) {
    const r = Rel.peopleWeek(p, { day: ['practice-games'], together: young.slice(0, 3).map((m) => m.id) }, { week: w, age: 30, gender: 'm' }, rng(w));
    p = r.people;
    seen.push(...r.cards.map((c) => c.kind));
  }
  const f = Rel.friends(p);
  assert.ok(f.length >= 3, `friends from time together: ${f.map((x) => x.name).join(', ')}`);
  const dinner = p.cards.find((c) => c.kind === 'team-dinner');
  assert.ok(dinner, 'a team dinner invitation comes round');
  const went = Rel.answerCard(p, dinner.id, 'go', { week: 10 });
  assert.ok(went.ok && went.effects.mind.morale > 0 && went.people.rel[mates[5].id].causes.some((c) => c.kind === 'team-dinner'), 'everyone notes you came');
  console.log(`youngest teammate ${young[0].age}; cards over ten weeks: ${seen.join(', ')}`);
  assert.ok(young[0].age > 22 || seen.includes('mentoring'), 'a mentoring moment when a young teammate looks up to you');
  for (let w = 11; w <= 15; w++) p = Rel.peopleWeek(p, { evening: 'drinks-friends' }, { week: w, age: 30, gender: 'm' }, rng(w)).people;
  const pat = p.recent.slice(-5).filter((x) => x === 'drinks-friends').length;
  assert.ok(pat >= 3, 'evenings are remembered for the "too often" pattern');
  assert.ok(Rel.cheering(p).cheering >= 0);
}

// rivals: head to head, a rivalry, a series, revenge, the handshake
{
  let p = club();
  const opp = { id: 'p500', name: 'Tour Rival', gender: 'm', nation: 'ESP', level: 5.2 };
  const points = [];
  const cards = [];
  [[false, true], [true, true], [false, true], [true, true]].forEach(([won, close], i) => {
    const r = Rel.noteRivalMatch(p, opp, { won, close, final: i === 3 }, 5 + i * 4, rng(i));
    p = r.people;
    points.push(...r.points);
    cards.push(...r.cards);
  });
  const rv = Rel.rivals(p)[0];
  console.log(`rival head to head ${rv.w}-${rv.l} over ${rv.met} meetings; points: ${points.map((x) => x.text).join(' | ')}`);
  assert.equal(rv.w, 2);
  assert.ok(cards.some((c) => c.kind === 'rivalry') && points.some((x) => /rivalry is born/.test(x.text)), 'a rivalry is born after close meetings');
  assert.ok(points.some((x) => /series/.test(x.text)), 'three meetings in half a season: a series');
  assert.ok(points.some((x) => /Revenge/.test(x.text)), 'a revenge win');
  const hs = p.cards.find((c) => c.kind === 'handshake');
  const skip = Rel.answerCard(p, hs.id, 'skip', { week: 20 });
  assert.ok(skip.effects.draw < 0 && skip.effects.points[0].public, 'walking off without the handshake is news, and costs market interest');
}

// romance: adults, own club, computer-run; offered and never forced
{
  const p0 = club();
  assert.deepEqual(Rel.romanceCandidates(p0, { age: 17, gender: 'm' }), [], 'never with a player under 18');
  assert.deepEqual(Rel.romanceCandidates(p0, { age: 26, gender: 'm', romance: false }), [], 'the player can switch romance stories off');
  const cands = Rel.romanceCandidates(p0, { age: 26, gender: 'm' });
  assert.ok(cands.length > 0 && cands.every((id) => P.person(p0, id).club === 'c1' && P.person(p0, id).age >= 18), 'own club, adults');
  const who = cands[0];
  let p = p0;
  let spark = null;
  for (let w = 1; w <= 14 && !spark; w++) { p = Rel.peopleWeek(p, { day: ['practice-games', 'social'], with: who, together: [who] }, ctx(w), rng(w)).people; spark = p.cards.find((c) => c.kind === 'spark') || null; }
  assert.ok(spark && spark.choices.some((c) => c.id === 'ignore'), 'a spark grows from time together, as a choice');
  assert.equal(p.romance.status, 'single', 'nothing happens unless the player chooses');
  let ignored = p;
  for (let w = 15; w <= 20; w++) ignored = Rel.peopleWeek(ignored, {}, ctx(w), rng(w)).people;
  assert.equal(ignored.romance.status, 'single', 'ignoring the moment is always fine');
  p = Rel.answerCard(p, spark.id, 'ask', { week: 14 }).people;
  assert.equal(p.romance.status, 'seeing');
  let couple = null;
  for (let w = 15; w <= 30 && !couple; w++) { p = Rel.peopleWeek(p, { evening: 'date', day: ['social'], with: who }, ctx(w), rng(w)).people; couple = p.cards.find((c) => c.kind === 'couple') || null; }
  const off = Rel.answerCard(p, couple.id, 'official', { week: 30, name: 'Sam' });
  p = off.people;
  assert.equal(p.romance.status, 'couple');
  assert.ok(off.effects.points[0].public && /together/.test(off.effects.points[0].text), 'going public reaches the newsletter');
  const chemCouple = Rel.chemistry(p, who).value;
  // neglect: the partner says so, then leaves if nothing changes
  let endWeek = null;
  let mind = null;
  for (let w = 31; w <= 80 && !endWeek; w++) { const r = Rel.peopleWeek(p, { evening: 'video-games' }, ctx(w), rng(w)); p = r.people; if (r.mind.heartbreak) { endWeek = w; mind = r.mind; } }
  console.log(`a neglected partner leaves in week ${endWeek} (last date in week 30); heartache ${mind?.heartbreak}, hints: ${mind?.hints?.join(' / ')}`);
  assert.ok(endWeek && p.romance.status === 'single' && mind.heartbreak > 0 && mind.form < 0, 'neglect ends it, and it hurts');
  assert.ok(Rel.chemistry(p, who).value < chemCouple, 'an ex is a worse doubles partner for a while');
  // the player can end it too
  const ex = Rel.breakUp(off.people, { week: 31 });
  assert.ok(ex.ok && ex.effects.mind.heartbreak > 0);
  assert.equal(Rel.breakUp(ex.people, {}).ok, false);
}

// heartache recovery in the body: time off, talking, a psychologist, refocus training
{
  const hurt = B.applyMind(B.freshBody({ age: 26 }, rng(1)), { heartbreak: 70, form: -0.15 });
  const psych = S.setClubStaff(S.freshStaff(), [{ id: 'ps', name: 'Dr Example', role: 'psychologist', skill: 0.9 }]).staff;
  const weeksTo = (plan, staff) => { let b = hurt; let w = 0; while (b.mind.heartbreak > 10 && w < 52) { b = B.bodyWeek(b, plan, staff, rng(w + 1)).body; w++; } return w; };
  const alone = weeksTo({ day: ['train-hard', 'strength'], evening: 'video-games' }, null);
  const helped = weeksTo({ day: ['rest', 'social'], evening: 'quiet-night' }, null);
  const withPsych = weeksTo({ day: ['staff-psychologist', 'technical'], evening: 'quiet-night' }, psych);
  console.log(`weeks for heartache to fade: grinding on alone ${alone}, time off and talking ${helped}, with a sports psychologist and refocus training ${withPsych}`);
  assert.ok(alone > helped && helped > withPsych, 'the hints help; there is no fixed penalty');
}

// doubles chemistry grows with matches together
{
  let p = club();
  const id = P.teammates(p)[2].id;
  const c0 = Rel.chemistry(p, id).value;
  for (let w = 1; w <= 12; w++) { p = Rel.noteTimeTogether(p, [id], 'doubles-together', w).people; p = Rel.peopleWeek(p, {}, ctx(w), rng(w)).people; }
  const c1 = Rel.chemistry(p, id);
  console.log(`doubles chemistry: strangers ${c0}, after twelve matches together ${c1.value} (${c1.words}), coordination ${c1.coordination}`);
  assert.ok(c1.value > c0 + 0.2 && c1.coordination > 1);
}

// the newsletter: public story points only, by section
{
  const pts = [
    N.resultPoint({ name: 'Sam Example', opp: 'Tour Rival', won: true, title: true, event: 'Willowmere Open', score: '11-7 11-9' }, 12),
    N.injuryPoint({ name: 'Tour Rival', region: 'ankle', grade: 'moderate', source: 'forfeit' }, 12),
    { kind: 'romance', week: 12, weight: 5, public: false, text: 'A secret.' },
    { kind: 'party', week: 12, weight: 2, public: true, text: 'Spotted at a late party this week.' },
    N.transferPoint({ name: 'Ava Example', from: 'Oakvale PC', to: 'Riverside PC' }, 12),
  ];
  const issue = N.buildNewsletter(pts, { week: 12 }, rng(1));
  console.log(`newsletter: "${issue.headline}" - ${issue.items.map((i) => i.section).join(', ')}`);
  assert.ok(/Willowmere Open/.test(issue.headline), 'the biggest story leads');
  assert.ok(!issue.items.some((i) => /secret/.test(i.text)), 'private story points are not printed');
  assert.deepEqual(issue.items.map((i) => i.section), ['Results', 'Injuries', 'Transfers', 'Around the tour']);
  assert.equal(N.buildNewsletter([{ kind: 'romance', text: 'Hidden.', public: false }], { week: 3 }), null, 'a quiet week has no issue');
  let story = N.addPoints(N.freshStory(), pts);
  const pub = N.publishWeek(story, 12, {}, rng(2));
  assert.equal(pub.issue.no, 1);
  assert.equal(pub.story.points.length, 1, 'the private point waits');
  story = N.makePublic(pub.story, { kind: 'romance' });
  assert.ok(N.publishWeek(story, 13, {}, rng(3)).issue.items.some((i) => /secret/.test(i.text)), 'and is printed once it goes public');
  assert.deepEqual(N.buildNewsletter(pts, { week: 12 }, rng(9)).items, issue.items, 'deterministic order');
}

console.log('career-life relationships tests passed.');
