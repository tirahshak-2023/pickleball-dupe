// Career newsletter: the weekly tour newsletter, put together from the
// week's story points (romance, friends and teammates, rivals, results,
// injuries that became public, transfers, nights out that reached the press,
// the academy, club sales). Only public points are printed; a private point
// waits in the story slice in case it becomes public. Pure: points in, an
// issue out. The newsletter's name is invented.
import { seededRandom } from '../constants.js';

export const NEWS = {
  TITLE: 'The Kitchen Line', // the newsletter's (invented) name
  MAX_ITEMS: 6, // stories per issue
  KEEP_PRIVATE: 12, // weeks a private story point is kept in case it goes public
  KEEP_ISSUES: 52, // past issues kept in the story slice
};

// Sections by story kind, in the order they are printed.
export const SECTIONS = [
  ['result', 'Results'], ['rival', 'Rivals'], ['injury', 'Injuries'], ['transfer', 'Transfers'],
  ['romance', 'Romance'], ['friend', 'Friends and teammates'], ['team', 'Friends and teammates'],
  ['party', 'Around the tour'], ['sponsor', 'Sponsors'], ['academy', 'Academy'], ['auction', 'Club sales'],
];
const SECTION_OF = Object.fromEntries(SECTIONS);
const ORDER = Object.fromEntries(SECTIONS.map(([k], i) => [k, i]));

const toRng = (r) => (typeof r === 'function' ? r : seededRandom(Number.isFinite(r) ? r : 1));
const clone = (o) => JSON.parse(JSON.stringify(o));
// The first sentence of a story, without its full stop.
function first(text) {
  const t = String(text || '');
  const i = t.search(/[.!?]\s/);
  return (i >= 0 ? t.slice(0, i) : t).replace(/\.$/, '');
}

// Headline wordings by kind (the item text is the story itself).
const HEADLINES = {
  result: ['{text}', 'On court: {text}'],
  rival: ['Rivalry watch: {text}', '{text}'],
  injury: ['Injury news: {text}', '{text}'],
  transfer: ['On the move: {text}', '{text}'],
  romance: ['Courtside whispers: {text}', '{text}'],
  friend: ['{text}'], team: ['{text}'],
  party: ['After dark: {text}', '{text}'],
  sponsor: ['{text}'], academy: ['Academy news: {text}'], auction: ['Club for sale: {text}'],
};

// One issue from story points. points: [{ kind, text, week, weight, public,
// people, headline }]. ctx: { week, name, no }. Returns null on a quiet week,
// else { week, no, title, headline, items: [{ section, kind, text }] }.
export function buildNewsletter(points = [], ctx = {}, rng = null) {
  const R = toRng(rng);
  const seen = new Set();
  const pub = (points || [])
    .filter((p) => p && p.text && p.public !== false)
    .filter((p) => { const k = `${p.kind}:${p.text}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => (b.weight || 1) - (a.weight || 1) || (b.week || 0) - (a.week || 0) || (a.text < b.text ? -1 : 1))
    .slice(0, NEWS.MAX_ITEMS);
  if (!pub.length) return null;
  const top = pub[0];
  const forms = HEADLINES[top.kind] || ['{text}'];
  const headline = top.headline || forms[Math.floor(R() * forms.length) % forms.length].replace('{text}', first(top.text));
  const items = pub.slice()
    .sort((a, b) => (ORDER[a.kind] ?? 99) - (ORDER[b.kind] ?? 99) || (b.weight || 1) - (a.weight || 1))
    .map((p) => ({ section: SECTION_OF[p.kind] || 'Around the tour', kind: p.kind, text: p.text }));
  const week = Number.isFinite(ctx.week) ? ctx.week : top.week ?? null;
  return { week, no: ctx.no ?? null, title: `${NEWS.TITLE}, week ${week ?? '-'}`, headline, items };
}

// ---------------------------------------------------------------- story slice
export function freshStory() {
  return { v: 1, points: [], issues: [], nextNo: 1 };
}

// Adds story points (from relationships, body, the world). Returns the story.
export function addPoints(story, points = []) {
  const s = clone(story || freshStory());
  s.points = s.points || [];
  for (const p of points || []) if (p && p.text) s.points.push({ kind: p.kind || 'friend', text: p.text, week: p.week ?? null, weight: p.weight || 1, public: p.public !== false, people: p.people || [], headline: p.headline || null });
  return s;
}

// Publish the week's issue from the story slice: public points of the week
// (and older private points that have since gone public). Printed points
// leave the slice; private ones wait (up to KEEP_PRIVATE weeks).
// Returns { story, issue } (issue null on a quiet week).
export function publishWeek(story, week, ctx = {}, rng = null) {
  const s = clone(story || freshStory());
  s.points = s.points || [];
  s.issues = s.issues || [];
  const due = s.points.filter((p) => p.public && (p.week === null || p.week <= week));
  const issue = buildNewsletter(due, { ...ctx, week, no: s.nextNo || 1 }, rng);
  if (issue) {
    s.nextNo = (s.nextNo || 1) + 1;
    s.issues.push(issue);
    while (s.issues.length > NEWS.KEEP_ISSUES) s.issues.shift();
  }
  s.points = s.points.filter((p) => !p.public && (p.week === null || week - p.week <= NEWS.KEEP_PRIVATE));
  return { story: s, issue };
}

// A private point becomes public (e.g. a couple goes public).
export function makePublic(story, match = {}) {
  const s = clone(story);
  for (const p of s.points) if ((!match.kind || p.kind === match.kind) && (!match.person || (p.people || []).includes(match.person))) p.public = true;
  return s;
}

// ---------------------------------------------------------------- point makers
// Consistent wording for the world's own stories.
export function resultPoint(r, week) {
  const who = r.name || 'Our athlete';
  if (r.title) return { kind: 'result', week, weight: 5, text: `${who} won the ${r.event || 'title'}${r.opp ? `, beating ${r.opp} in the final` : ''}${r.score ? ` (${r.score})` : ''}.` };
  if (r.upset) return { kind: 'result', week, weight: 4, text: `Upset: ${who} beat ${r.opp}${r.score ? ` ${r.score}` : ''}${r.event ? ` at the ${r.event}` : ''}.` };
  if (r.final && !r.won) return { kind: 'result', week, weight: 3, text: `${who} reached the final${r.event ? ` of the ${r.event}` : ''}, losing to ${r.opp || 'a strong opponent'}.` };
  return { kind: 'result', week, weight: r.won ? 2 : 1, text: `${who} ${r.won ? 'beat' : 'lost to'} ${r.opp || 'an opponent'}${r.score ? ` ${r.score}` : ''}${r.event ? ` at the ${r.event}` : ''}.` };
}

const SOURCE_WORDS = { forfeit: 'after retiring hurt', withdrawal: 'after withdrawing', media: 'according to reports', club: 'the club confirmed' };
export function injuryPoint(i, week) {
  return { kind: 'injury', week, weight: i.grade === 'severe' ? 4 : 3, text: `${i.name || 'Our athlete'} has a ${i.grade} ${i.region} injury, ${SOURCE_WORDS[i.source] || 'it emerged'}.` };
}

export function transferPoint(t, week) {
  const text = t.kind === 'staff' ? `${t.name} has joined ${t.to}'s team as ${t.role}.`
    : t.kind === 'retire' ? `${t.name} has announced their retirement.`
      : `${t.name} moves from ${t.from || 'free agency'} to ${t.to}.`;
  return { kind: 'transfer', week, weight: t.kind === 'retire' ? 4 : 3, text };
}

export const academyPoint = (text, week) => ({ kind: 'academy', week, weight: 2, text });
export const auctionPoint = (text, week) => ({ kind: 'auction', week, weight: 2, text });
