// Career relationships: how the people in an athlete's life feel about them,
// and why. Every change has causes (selection, playing time, favouritism,
// time together, choices, neglect, results), recorded in plain words for the
// story cards. A value moves only on a clear trend of causes over several
// weeks: never on a single event, never at random. Friends (hitting
// partners, mentoring, cheering, team dinners), rivals (head-to-head, banter,
// series, revenge, the handshake), romance (adults only, computer-run people
// in your own club, grows from time together and moments the player can
// start, answer or ignore; never forced) and doubles chemistry.
import { seededRandom } from '../constants.js';
import { PEOPLE, person, teammates, management, makePerson, nameOf } from './people.js';
import { eveningEffect, eveningStory, eveningPattern, EVENING } from './evening.js';
import { mainEvening, NIGHTS_OUT } from './week-plan.js';

export const REL = {
  ALPHA: 0.4, // weight of the newest week in a relationship's trend
  WINDOW: 5, // weeks of history kept for the trend test
  TREND_WEEKS: 3, // weeks (within the window) with causes of the trend's sign needed
  TREND_MIN: 1.2, // smallest trend that moves a relationship
  STEP: 3, // value moved per unit of trend in a week
  MAX_STEP: 6, // most a relationship moves in one week
  CAUSES_KEPT: 24, // causes remembered per person (for the readable record)
  RECORD_WEEKS: 8, // weeks of causes a story card shows
  CARD_TTL: 3, // weeks a story card waits for an answer before it counts as ignored
  RECENT_KEPT: 8, // evenings remembered for "too often" and "every night"
  PRACTICE_PARTNERS: 3, // teammates a practice day is spent with
  SOCIAL_FRIENDS: 2, // friends a social day is spent with when nobody is named
  // romance
  SPARK: 10, // hidden interest from time together before a moment can be offered
  SIGN_MIN: 5, // interest before a rare "sign of attraction" choice can appear
  MOMENT_COOLDOWN: 6, // weeks between romance moments
  SIGN_COOLDOWN: 10, // weeks between signs of attraction (rare, never like tracking)
  COUPLE_DATES: 3, // dates before "make it official?" can come up
  NEGLECT_WEEKS: 3, // weeks without time together before neglect counts
  BREAK_AT: -15, // a partner relationship at or below this, falling, may end
  LAST_CHANCE: 4, // weeks to turn things round after "let's talk"
  HEARTBREAK_BASE: 35, // heartache from a break-up ...
  HEARTBREAK_PER_WEEK: 1.2, // ... plus this per week together ...
  HEARTBREAK_MAX: 85, // ... up to this
  INTEREST_FADE: 1, // interest lost per week without any time together
  // friends and team
  MENTOR_COOLDOWN: 12, // weeks between mentoring moments
  MENTOR_SENIOR: 28, // age from which the player can mentor ...
  MENTOR_JUNIOR: 22, // ... a teammate this young (and the reverse)
  TEAM_DINNER_EVERY: 8, // weeks between team dinner invitations
  // rivals
  RIVAL_MEETINGS: 3, // meetings before a regular opponent becomes a rival
  RIVAL_INTENSITY: 4, // intensity (close matches, finals) needed as well
  SERIES_WINDOW: 26, // weeks within which three meetings make a rivalry series
  BANTER_CHANCE: 0.35, // chance a rival meeting brings a banter moment
  // doubles chemistry
  CHEM_BASE: 0.35, // chemistry of two strangers
  CHEM_FAMILIAR: 0.3, // gained from matches played together ...
  CHEM_FAMILIAR_N: 8, // ... (most of it within this many matches)
  CHEM_REL: 0.25, // gained from how well they get on
  CHEM_COUPLE: 0.15, // a healthy couple plays better together
  CHEM_EX: -0.2, // an ex-partner, for a while
  CHEM_TEAM: 0.1, // team spirit
};

// Relationship levels by value (-100..100).
export const LEVELS = [['hostile', -101], ['strained', -50], ['neutral', -15], ['warm', 15], ['close', 50]];

// Causes: w = how the person's feelings move (summed per week), together =
// counts as time together, romance = hidden interest added (romance only).
export const CAUSES = {
  // story moments (career progression, 2026-12-12)
  'warm-words': { w: 2, text: 'kind words' },
  'cold-words': { w: -2, text: 'cold words' },
  gracious: { w: 2, text: 'gracious after the match' },
  gloated: { w: -3, text: 'gloated after beating them' },
  'stood-up-to': { w: -1, text: 'stood up to them' },
  proud: { w: 2, text: 'made them proud' },
  'let-down': { w: -2, text: 'let them down' },
  'took-criticism': { w: 2, text: 'took the criticism well' },
  'pushed-back': { w: -1, text: 'pushed back' },
  reliable: { w: 2, text: 'reliable' },
  unreliable: { w: -2, text: 'missed shifts' },
  'picked-together': { w: 3, together: true, text: 'picked to play together' },
  'doubles-together': { w: 2, together: true, romance: 2, text: 'played doubles together' },
  'trained-together': { w: 2, together: true, romance: 1, text: 'trained together' },
  'travelled-together': { w: 1, together: true, romance: 1, text: 'travelled together' },
  'hitting-partner': { w: 2, together: true, romance: 1, text: 'hit together' },
  'team-dinner': { w: 2, together: true, text: 'a team dinner' },
  'skipped-dinner': { w: -1, text: 'skipped the team dinner' },
  'drinks-together': { w: 2, together: true, romance: 1, text: 'drinks together' },
  social: { w: 2, together: true, romance: 1, text: 'time together' },
  mentoring: { w: 3, together: true, text: 'mentoring' },
  cheered: { w: 2, text: 'cheered at a match' },
  'watched-match': { w: 2, romance: 3, text: 'watched their match' },
  clapped: { w: 1, romance: 2, text: 'clapped their winner' },
  'skipped-team': { w: -1, text: 'missed the team\'s match to watch someone else' },
  date: { w: 4, together: true, romance: 3, text: 'a date' },
  gift: { w: 2, romance: 1, text: 'a gift' },
  pendant: { w: 4, romance: 2, text: 'a pendant' },
  'fist-bump': { w: 1, together: true, text: 'a fist bump' },
  hug: { w: 2, romance: 1, text: 'a hug' },
  'hug-coach': { w: 3, text: 'a hug after the match' },
  neglect: { w: -3, text: 'no time together' },
  drift: { w: -1, text: 'always home early, never out together' },
  'dropped-for': { w: -3, text: 'lost a place in the team to them' },
  'took-place': { w: -2, text: 'took their place in the team' },
  'playing-time-low': { w: -2, text: 'little playing time' },
  'playing-time-good': { w: 2, text: 'regular playing time' },
  favouritism: { w: -3, text: 'favoured someone else' },
  favoured: { w: -1, text: 'treated as the favourite' },
  'played-unfit': { w: -4, text: 'played you against the physio\'s advice' },
  'benched-fit': { w: -3, text: 'left you out despite a fit certificate' },
  'backed-physio': { w: 2, text: 'backed the physio\'s call' },
  forfeit: { w: -2, text: 'a forfeit' },
  'team-player': { w: 2, text: 'out with the team' },
  'worry-nights': { w: -2, text: 'too many nights out' },
  'banter-warm': { w: 1, text: 'friendly banter' },
  'banter-fire': { w: -2, text: 'sharp words' },
  'handshake-warm': { w: 2, text: 'a warm handshake' },
  'handshake-brief': { w: 0, text: 'a brief handshake' },
  'handshake-skip': { w: -5, text: 'skipped the handshake' },
  beat: { w: 0, text: 'you beat them' },
  'lost-to': { w: 0, text: 'they beat you' },
  'won-together': { w: 1, together: true, text: 'won together' },
  'tactics-talk': { w: 3, text: 'talked tactics' },
  'film-study': { w: 2, text: 'studied film together' },
  session: { w: 1, text: 'worked together' },
  'followed-advice': { w: 1, text: 'followed their advice' },
  'ignored-advice': { w: -2, text: 'ignored their advice' },
  unpaid: { w: -6, text: 'wages not paid' },
  'break-up': { w: -4, text: 'the break-up' },
  awkward: { w: -1, text: 'awkward since the break-up' },
};

// Ways back after a break-up (hints, never a fixed penalty).
export const HEARTBREAK_HINTS = ['Time off: rest days help', 'Talking: a social day or a call home', 'A sports psychologist', 'Refocus training: technical work or ball-machine drills'];

const toRng = (r) => (typeof r === 'function' ? r : seededRandom(Number.isFinite(r) ? r : 1));
const clone = (o) => JSON.parse(JSON.stringify(o));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const r4 = (x) => Math.round(x * 1e4) / 1e4;

export function levelOf(value) {
  let id = LEVELS[0][0];
  for (const [k, min] of LEVELS) if (value >= min) id = k;
  return id;
}

export const freshRel = () => ({ value: 0, level: 'neutral', trend: 0, hist: [], pending: 0, causes: [], together: 0, lastTogether: null, interest: 0, doubles: 0 });

// One week of a relationship: the week's causes join the trend; the value
// moves only if the trend is clear (enough weeks, same sign, big enough).
// Shared with staff.js. Returns { rel, moved, levelChanged }.
export function trendStep(rel) {
  const r = { ...freshRel(), ...rel, hist: [...(rel.hist || [])], causes: [...(rel.causes || [])] };
  const weekly = r.pending || 0;
  r.pending = 0;
  r.hist.push(weekly);
  while (r.hist.length > REL.WINDOW) r.hist.shift();
  r.trend = r4(r.trend * (1 - REL.ALPHA) + weekly * REL.ALPHA);
  const sign = Math.sign(r.trend);
  const same = r.hist.filter((x) => x !== 0 && Math.sign(x) === sign).length;
  const against = r.hist.filter((x) => x !== 0 && Math.sign(x) === -sign).length;
  let moved = 0;
  if (sign !== 0 && Math.abs(r.trend) >= REL.TREND_MIN && same >= REL.TREND_WEEKS && same > against * 2) {
    moved = clamp(r.trend * REL.STEP, -REL.MAX_STEP, REL.MAX_STEP);
    r.value = clamp(r4(r.value + moved), -100, 100);
  }
  const before = r.level;
  r.level = levelOf(r.value);
  return { rel: r, moved: r4(moved), levelChanged: before !== r.level ? { from: before, to: r.level } : null };
}

// The readable record of causes behind a relationship (newest weeks).
export function recordOf(rel, week = null) {
  const since = week === null ? -Infinity : week - REL.RECORD_WEEKS;
  const counts = new Map();
  for (const c of rel?.causes || []) {
    if (c.week < since) continue;
    counts.set(c.text, (counts.get(c.text) || 0) + 1);
  }
  return [...counts.entries()].map(([text, n]) => (n > 1 ? `${text} (${n} times)` : text));
}

// ---------------------------------------------------------------- causes
function ensureRel(p, id) {
  if (!p.rel[id]) p.rel[id] = freshRel();
  return p.rel[id];
}

function pushCause(p, id, kind, week, note = null) {
  const c = CAUSES[kind];
  if (!c || !id) return;
  const r = ensureRel(p, id);
  r.pending = r4(r.pending + c.w);
  if (c.together) { r.together++; r.lastTogether = week; }
  if (c.romance) r.interest = clamp(r.interest + c.romance, 0, 100);
  r.causes.push({ week, kind, w: c.w, text: note || c.text });
  while (r.causes.length > REL.CAUSES_KEPT) r.causes.shift();
}

// Record one cause for one person. Returns { people }.
export function addCause(people, id, kind, week, note = null) {
  const p = clone(people);
  pushCause(p, id, kind, week, note);
  return { people: p };
}

// The same cause for several people (e.g. trained with three teammates).
export function noteTimeTogether(people, ids, kind, week) {
  const p = clone(people);
  for (const id of ids || []) pushCause(p, id, kind, week);
  if (kind === 'doubles-together') for (const id of ids || []) ensureRel(p, id).doubles++;
  return { people: p };
}

export const relOf = (people, id) => {
  const r = people.rel[id];
  if (!r) return { value: 0, level: 'neutral', record: [] };
  return { value: r.value, level: r.level, record: recordOf(r, people.week) };
};

// People the player counts as friends (warm or close, not management).
export function friends(people) {
  return people.list
    .filter((x) => x.role !== 'manager' && x.role !== 'owner' && x.id !== people.romance.partnerId)
    .filter((x) => ['warm', 'close'].includes(people.rel[x.id]?.level))
    .sort((a, b) => (people.rel[b.id].value - people.rel[a.id].value) || (a.id < b.id ? -1 : 1));
}

// ---------------------------------------------------------------- cards
function newCard(p, c) {
  const card = {
    id: `card${p.nextCard++}`, week: c.week, kind: c.kind, personId: c.personId || null,
    title: c.title, text: c.text, causes: c.causes || [], choices: c.choices || [],
    expires: c.week + REL.CARD_TTL, public: !!c.public,
  };
  p.cards.push(card);
  return card;
}

const LEVEL_WORDS = {
  close: (n) => `${n} has become one of the people closest to you.`,
  warm: (n) => `You and ${n} are getting on well.`,
  neutral: (n) => `Things are neither warm nor cold with ${n} now.`,
  strained: (n) => `Things are strained between you and ${n}.`,
  hostile: (n) => `${n} and you are barely speaking.`,
};

function levelCard(p, id, change, week) {
  const who = person(p, id);
  const n = who?.name || 'Someone';
  const role = who?.role === 'manager' ? `Your manager, ${n}` : who?.role === 'owner' ? `The club owner, ${n}` : n;
  return newCard(p, {
    week, kind: 'relationship', personId: id, title: n,
    text: LEVEL_WORDS[change.to](role), causes: recordOf(p.rel[id], week),
  });
}

// ---------------------------------------------------------------- romance
// Computer-run, single, adult teammates in the player's own club who could
// be drawn to the player. ctx: { age, gender, romance (false = off) }
export function romanceCandidates(people, ctx = {}) {
  if (ctx.romance === false) return [];
  if (!(Number(ctx.age) >= PEOPLE.ADULT_AGE)) return [];
  const g = ctx.gender === 'm' ? 'm' : 'f';
  return teammates(people)
    .filter((x) => x.computer !== false && x.single !== false && x.age >= PEOPLE.ADULT_AGE)
    .filter((x) => x.interestedIn === 'any' || x.interestedIn === g)
    .map((x) => x.id);
}

function heartbreakFor(p, week) {
  const weeks = Math.max(0, week - (p.romance.since ?? week));
  return Math.round(clamp(REL.HEARTBREAK_BASE + weeks * REL.HEARTBREAK_PER_WEEK, REL.HEARTBREAK_BASE, REL.HEARTBREAK_MAX));
}

function endRomance(p, week, how) {
  const id = p.romance.partnerId;
  const heart = heartbreakFor(p, week);
  p.romance.history.push({ personId: id, from: p.romance.since, to: week, how });
  const ex = person(p, id);
  if (ex) ex.single = true;
  if (id) pushCause(p, id, 'break-up', week);
  p.romance = { ...p.romance, status: 'single', partnerId: null, since: null, dates: 0, lastTogether: null, lastChance: null, exId: id, exSince: week, nextCard: week + REL.MOMENT_COOLDOWN * 2 };
  return { heartbreak: heart, morale: -10, form: -0.15, hints: HEARTBREAK_HINTS.slice() };
}

// The player ends it. Returns { people, effects: { mind } }.
export function breakUp(people, ctx = {}) {
  const p = clone(people);
  if (p.romance.status === 'single') return { ok: false, reason: 'single', message: 'You are not seeing anyone.', people: p, effects: { mind: {} } };
  const week = ctx.week ?? p.week;
  const mind = endRomance(p, week, 'you ended it');
  return { ok: true, people: p, effects: { mind } };
}

// ---------------------------------------------------------------- the week
// One week of relationships. plan: { day: [id], evening: id, with: personId
// (social day or hitting partner), together: [personId] (trained with),
// doubles: [personId] (doubles partners this week) }.
// ctx: { week, age, gender, travelling, partnerPlays, romance }.
// Returns { people, cards, points, staffCauses, leads, draw, mind }.
export function peopleWeek(people, plan = {}, ctx = {}, rng = null) {
  const p = clone(people);
  const R = toRng(rng);
  const week = Number.isFinite(ctx.week) ? ctx.week : p.week + 1;
  const firstCard = p.nextCard;
  const points = [];
  const staffCauses = [];
  const leads = [];
  const mind = { morale: 0 };
  let draw = 0;
  const mates = teammates(p).map((x) => x.id);
  const bosses = management(p).map((x) => x.id);
  const route = (target, kind) => {
    if (target === 'friends') friends(p).slice(0, 4).forEach((f) => pushCause(p, f.id, kind, week));
    else if (target === 'teammates') mates.forEach((id) => pushCause(p, id, kind, week));
    else if (target === 'management') bosses.forEach((id) => pushCause(p, id, kind, week));
    else if (target === 'partner') { if (p.romance.partnerId) pushCause(p, p.romance.partnerId, kind, week); }
    else if (target === 'with') { if (plan.with) pushCause(p, plan.with, kind, week); }
    else if (target === 'family') { /* family is not a tracked relationship in this build */ }
    else staffCauses.push({ role: target, kind });
  };

  // the evenings: one a week (plan.evening), or one per night of a day-by-day week (plan.evenings)
  const nights = Array.isArray(plan.evenings) ? plan.evenings.filter(Boolean) : plan.evening ? [plan.evening] : [];
  let news = false;
  for (const ev of nights) {
    const eff = eveningEffect(ev, ctx);
    for (const c of eff.people || []) route(c.target, c.kind);
    if (eff.team) p.team.pending = r4((p.team.pending || 0) + eff.team);
    if (ev === 'date' && p.romance.partnerId) { p.romance.dates++; p.romance.lastTogether = week; }
    const st = eveningStory(ev, ctx, R);
    if (st.moment) storyMoment(p, st.moment.kind, week, R, leads, ctx.country);
    if (st.news && !news) { news = true; points.push({ kind: 'party', week, weight: 2, public: true, text: ev === 'party' ? 'Spotted at a late party this week.' : 'Seen out late with friends.' }); }
    draw += st.draw;
  }
  // the patterns read one evening per week: the week's most frequent night
  const weekNight = plan.evening || mainEvening(nights);
  if (weekNight) {
    p.recent.push(weekNight);
    while (p.recent.length > REL.RECENT_KEPT) p.recent.shift();
  }

  // the days (a day-by-day week can repeat an activity: the people it involves count once)
  const dayIds = Array.isArray(plan.evenings) ? [...new Set(plan.day || [])] : (plan.day || []).slice(0, 2);
  for (const id of dayIds) {
    if (id === 'social') {
      if (plan.with) pushCause(p, plan.with, 'social', week);
      else friends(p).slice(0, REL.SOCIAL_FRIENDS).forEach((f) => pushCause(p, f.id, 'social', week));
    } else if (id === 'practice-games') {
      const with3 = (plan.together && plan.together.length ? plan.together : mates.slice()
        .sort((a, b) => ((p.rel[b]?.value || 0) - (p.rel[a]?.value || 0)) || (a < b ? -1 : 1))).slice(0, REL.PRACTICE_PARTNERS);
      with3.forEach((m) => pushCause(p, m, plan.with === m ? 'hitting-partner' : 'trained-together', week));
    } else if (id.startsWith('staff-')) {
      staffCauses.push({ role: id.slice(6), kind: 'session' });
    } else if (plan.together && plan.together.length && ['train-hard', 'technical', 'footwork', 'strength', 'ball-machine', 'dance-cardio', 'yoga'].includes(id)) {
      plan.together.forEach((m) => pushCause(p, m, 'trained-together', week));
    }
  }
  for (const id of plan.doubles || []) { pushCause(p, id, 'doubles-together', week); ensureRel(p, id).doubles++; }

  // patterns: too many nights out, early every night
  const pat = eveningPattern(p.recent);
  const outThisWeek = nights.filter((id) => NIGHTS_OUT.includes(id)).length;
  if ((pat.worry && weekNight && NIGHTS_OUT.includes(weekNight)) || outThisWeek >= EVENING.WORRY_NIGHTS) {
    bosses.forEach((id) => pushCause(p, id, 'worry-nights', week));
    staffCauses.push({ role: 'coach', kind: 'worry-nights' });
  }
  if (pat.drift) friends(p).slice(0, 4).forEach((f) => pushCause(p, f.id, 'drift', week));

  // romance: neglect, then interest fades without time together
  const partner = p.romance.partnerId;
  if (partner) {
    const last = p.rel[partner]?.lastTogether ?? p.romance.since ?? week;
    if (week - last >= REL.NEGLECT_WEEKS) pushCause(p, partner, 'neglect', week);
  }
  for (const id of Object.keys(p.rel)) {
    const r = p.rel[id];
    if (r.interest > 0 && r.lastTogether !== week && id !== partner) r.interest = Math.max(0, r.interest - REL.INTEREST_FADE);
  }
  if (p.romance.exId && week - (p.romance.exSince ?? week) <= REL.MOMENT_COOLDOWN && mates.includes(p.romance.exId)) pushCause(p, p.romance.exId, 'awkward', week);

  // the week's trend for every relationship that has anything going on
  for (const id of Object.keys(p.rel)) {
    const r = p.rel[id];
    if (!r.pending && !r.hist.some((x) => x !== 0)) continue;
    const res = trendStep(r);
    p.rel[id] = res.rel;
    if (res.levelChanged && person(p, id)) levelCard(p, id, res.levelChanged, week);
  }
  const team = trendStep(p.team);
  p.team = { ...team.rel };

  romanceWeek(p, ctx, week, mind, points);
  friendsWeek(p, ctx, week);

  // unanswered cards expire as "ignored": nothing is forced
  p.cards = p.cards.filter((c) => c.expires >= week);
  p.week = week;
  const cards = p.cards.filter((c) => Number(c.id.slice(4)) >= firstCard);
  return { people: p, cards, points, staffCauses, leads, draw, mind };
}

function storyMoment(p, kind, week, R, leads, country) {
  if (kind === 'sponsor-lead') { leads.push({ kind: 'sponsor', week }); return; }
  const role = kind === 'rival' ? 'rival' : 'contact';
  const who = makePerson(R, { role, nation: country || 'USA', since: week });
  who.id = `${PEOPLE.ID_PREFIX}${p.nextId++}`;
  p.list.push(who);
  pushCause(p, who.id, kind === 'rival' ? 'banter-fire' : 'social', week, kind === 'rival' ? 'a clash at a party' : 'met at a party');
  newCard(p, kind === 'rival'
    ? { week, kind: 'contact', personId: who.id, title: who.name, text: `${who.name} took a dislike to you at the party. You will meet on court.`, causes: ['a clash at a party'] }
    : { week, kind: 'contact', personId: who.id, title: who.name, text: `You met ${who.name} at the party. Keep in touch?`, causes: ['met at a party'], choices: [{ id: 'keep', text: 'Keep in touch' }, { id: 'ignore', text: 'Let it go' }] });
}

function romanceWeek(p, ctx, week, mind, points) {
  const R = p.romance;
  const cands = romanceCandidates(p, ctx);
  const open = (kind) => p.cards.some((c) => c.kind === kind);
  // a partner relationship that keeps falling may end
  if (R.partnerId && R.status !== 'single') {
    const rel = p.rel[R.partnerId];
    const failing = rel && rel.value <= REL.BREAK_AT && rel.trend < 0;
    // things turned round in time: the clock stops
    if (R.lastChance && !failing) R.lastChance = null;
    if (failing) {
      if (R.lastChance && week >= R.lastChance) {
        const n = nameOf(p, R.partnerId);
        Object.assign(mind, endRomance(p, week, 'they ended it'));
        newCard(p, { week, kind: 'break-up', personId: null, title: n, text: `${n} has ended things. It will hurt for a while.`, causes: recordOf(rel, week) });
        return;
      }
      if (!R.lastChance) {
        // the partner says so; there are a few weeks to turn it round with time together
        R.lastChance = week + REL.LAST_CHANCE;
        newCard(p, {
          week, kind: 'break-up', personId: R.partnerId, title: nameOf(p, R.partnerId),
          text: `${nameOf(p, R.partnerId)} wants to talk. Things have not been good.`, causes: recordOf(rel, week),
          choices: [{ id: 'talk', text: 'Talk it through' }, { id: 'accept', text: 'Let it end' }],
        });
      }
    }
    // make it official?
    if (R.status === 'seeing' && R.dates >= REL.COUPLE_DATES && (rel?.trend || 0) > 0 && week >= R.nextCard && !open('couple')) {
      newCard(p, {
        week, kind: 'couple', personId: R.partnerId, title: nameOf(p, R.partnerId),
        text: `Things with ${nameOf(p, R.partnerId)} are going well. Make it official?`, causes: recordOf(rel, week),
        choices: [{ id: 'official', text: 'Make it official' }, { id: 'private', text: 'Together, but keep it private' }, { id: 'slow', text: 'Take it slowly' }],
      });
      R.nextCard = week + REL.MOMENT_COOLDOWN;
    }
  }
  // a spark: offered, never forced
  if (R.status === 'single' && week >= R.nextCard && !open('spark')) {
    const best = cands.map((id) => ({ id, r: p.rel[id] })).filter((x) => x.r && x.r.interest >= REL.SPARK && ['warm', 'close'].includes(x.r.level))
      .sort((a, b) => b.r.interest - a.r.interest || (a.id < b.id ? -1 : 1))[0];
    if (best) {
      const n = nameOf(p, best.id);
      newCard(p, {
        week, kind: 'spark', personId: best.id, title: n, text: `You have been spending a lot of time with ${n}. Something is there.`,
        causes: recordOf(best.r, week), choices: [{ id: 'ask', text: 'Ask them out for a coffee' }, { id: 'friends', text: 'Keep it friendly' }, { id: 'ignore', text: 'Leave it' }],
      });
      R.nextCard = week + REL.MOMENT_COOLDOWN;
    }
  }
  // a rare sign of attraction (a choice, not a tracker)
  if (R.status !== 'couple' && week >= R.nextSign && !open('sign')) {
    const best = cands.map((id) => ({ id, r: p.rel[id] })).filter((x) => x.r && x.r.interest >= REL.SIGN_MIN)
      .sort((a, b) => b.r.interest - a.r.interest || (a.id < b.id ? -1 : 1))[0];
    if (best) {
      const n = nameOf(p, best.id);
      newCard(p, {
        week, kind: 'sign', personId: best.id, title: n, text: `${n} is playing on the next court while your team plays. Where do you look?`,
        causes: [], choices: [{ id: 'watch', text: `Watch ${n}'s match` }, { id: 'clap', text: `Clap ${n}'s winner from your bench` }, { id: 'stay', text: 'Stay with your team' }],
      });
      R.nextSign = week + REL.SIGN_COOLDOWN;
    }
  }
}

function friendsWeek(p, ctx, week) {
  const age = Number(ctx.age) || 25;
  const mates = teammates(p);
  const open = (kind) => p.cards.some((c) => c.kind === kind);
  if (mates.length && week % REL.TEAM_DINNER_EVERY === 0 && !open('team-dinner')) {
    newCard(p, { week, kind: 'team-dinner', title: 'Team dinner', text: 'The squad is going out for dinner this week. Coming?', choices: [{ id: 'go', text: 'Go' }, { id: 'skip', text: 'Skip it' }] });
  }
  if ((p.nextMentor || 0) <= week && !open('mentoring')) {
    const warm = (x) => ['warm', 'close'].includes(p.rel[x.id]?.level);
    const junior = age >= REL.MENTOR_SENIOR ? mates.find((x) => x.age <= REL.MENTOR_JUNIOR && warm(x)) : null;
    const senior = age <= REL.MENTOR_JUNIOR ? mates.find((x) => x.age >= REL.MENTOR_SENIOR + 2 && warm(x)) : null;
    const who = junior || senior;
    if (who) {
      newCard(p, {
        week, kind: 'mentoring', personId: who.id, title: who.name,
        text: junior ? `${who.name} keeps asking for your advice. Take them under your wing?` : `${who.name} has offered to mentor you.`,
        causes: recordOf(p.rel[who.id], week), choices: [{ id: 'accept', text: junior ? 'Mentor them' : 'Accept' }, { id: 'decline', text: 'Not now' }],
      });
      p.nextMentor = week + REL.MENTOR_COOLDOWN;
    }
  }
}

// ---------------------------------------------------------------- answers
// The player answers a story card. Returns { ok, people, effects } where
// effects = { mind, points, draw, tactics }. Ignoring a card is always fine.
export function answerCard(people, cardId, choiceId, ctx = {}) {
  const p = clone(people);
  const card = p.cards.find((c) => c.id === cardId);
  if (!card) return { ok: false, reason: 'no-card', message: 'That story has passed.', people: p, effects: {} };
  if (card.choices.length && !card.choices.some((c) => c.id === choiceId)) return { ok: false, reason: 'bad-choice', message: 'That is not one of the choices.', people: p, effects: {} };
  const week = ctx.week ?? p.week;
  const fx = { mind: {}, points: [], draw: 0, tactics: 0 };
  const id = card.personId;
  const R = p.romance;
  switch (card.kind) {
    case 'spark':
      if (choiceId === 'ask' && R.status === 'single' && person(p, id)) {
        Object.assign(R, { status: 'seeing', partnerId: id, since: week, dates: 0, lastTogether: week, lastChance: null });
        person(p, id).single = false;
        pushCause(p, id, 'social', week, 'a first coffee');
        fx.mind.morale = 4;
      } else if (choiceId === 'friends' && p.rel[id]) {
        p.rel[id].interest = Math.max(0, p.rel[id].interest - REL.SPARK);
      }
      break;
    case 'sign':
      if (choiceId === 'watch') { pushCause(p, id, 'watched-match', week); teammates(p).filter((x) => x.id !== id).slice(0, 3).forEach((x) => pushCause(p, x.id, 'skipped-team', week)); }
      if (choiceId === 'clap') pushCause(p, id, 'clapped', week);
      break;
    case 'couple':
      if (choiceId === 'official' || choiceId === 'private') {
        R.status = 'couple';
        R.public = choiceId === 'official';
        if (R.public) fx.points.push({ kind: 'romance', week, weight: 3, public: true, people: [id], text: `${ctx.name || 'Our athlete'} and ${nameOf(p, id)} are together.` });
        fx.mind.morale = 5;
      }
      break;
    case 'break-up':
      if (choiceId === 'talk' && R.partnerId) pushCause(p, R.partnerId, 'social', week, 'talked it through');
      if (choiceId === 'accept' && R.partnerId) {
        const pub = R.public;
        const n = nameOf(p, R.partnerId);
        fx.mind = endRomance(p, week, 'agreed to end it');
        if (pub) fx.points.push({ kind: 'romance', week, weight: 2, public: true, text: `${ctx.name || 'Our athlete'} and ${n} have gone their separate ways.` });
      }
      break;
    case 'team-dinner':
      if (choiceId === 'go') { teammates(p).forEach((x) => pushCause(p, x.id, 'team-dinner', week)); p.team.pending = r4((p.team.pending || 0) + 2); fx.mind.morale = 3; }
      if (choiceId === 'skip') teammates(p).forEach((x) => pushCause(p, x.id, 'skipped-dinner', week));
      break;
    case 'mentoring':
      if (choiceId === 'accept') { pushCause(p, id, 'mentoring', week); fx.tactics = 3; fx.mind.morale = 3; }
      break;
    case 'contact':
      if (choiceId === 'keep') pushCause(p, id, 'social', week, 'kept in touch');
      break;
    case 'banter':
      if (choiceId === 'laugh') pushCause(p, id, 'banter-warm', week);
      if (choiceId === 'fire') {
        pushCause(p, id, 'banter-fire', week);
        if (p.rivals[id]) p.rivals[id].intensity++;
        fx.points.push({ kind: 'rival', week, weight: 2, public: true, people: [id], text: `Words exchanged with ${nameOf(p, id)}. The next meeting will be spicy.` });
      }
      break;
    case 'handshake':
      if (choiceId === 'warm') pushCause(p, id, 'handshake-warm', week);
      if (choiceId === 'brief') pushCause(p, id, 'handshake-brief', week);
      if (choiceId === 'skip') {
        pushCause(p, id, 'handshake-skip', week);
        fx.draw = -2;
        fx.points.push({ kind: 'rival', week, weight: 3, public: true, people: [id], text: `No handshake at the net with ${nameOf(p, id)}.` });
      }
      break;
    default:
      break;
  }
  p.cards = p.cards.filter((c) => c.id !== cardId);
  return { ok: true, people: p, effects: fx };
}

// ---------------------------------------------------------------- club life
// Selection and management decisions as causes. sel: { you: 'picked'|
// 'dropped'|'bench', partnerId, replacedBy, replaced, favourite, playingTime:
// 'low'|'good', overruled: 'played-unfit'|'benched-fit'|'backed-physio',
// forfeit: bool }. Returns { people }.
export function noteSelection(people, sel = {}, week = null) {
  const p = clone(people);
  const w = week ?? p.week;
  const bosses = management(p).map((x) => x.id);
  if (sel.you === 'picked' && sel.partnerId) pushCause(p, sel.partnerId, 'picked-together', w);
  if (sel.you !== 'picked' && sel.replacedBy) pushCause(p, sel.replacedBy, 'dropped-for', w);
  if (sel.replaced) pushCause(p, sel.replaced, 'took-place', w);
  if (sel.favourite && sel.favourite !== 'you') { bosses.forEach((id) => pushCause(p, id, 'favouritism', w)); pushCause(p, sel.favourite, 'favoured', w); }
  if (sel.favourite === 'you') teammates(p).forEach((x) => pushCause(p, x.id, 'favoured', w));
  if (sel.playingTime === 'low') bosses.forEach((id) => pushCause(p, id, 'playing-time-low', w));
  if (sel.playingTime === 'good') bosses.forEach((id) => pushCause(p, id, 'playing-time-good', w));
  if (sel.overruled && CAUSES[sel.overruled]) bosses.forEach((id) => pushCause(p, id, sel.overruled, w));
  if (sel.forfeit) [...bosses, ...teammates(p).map((x) => x.id)].forEach((id) => pushCause(p, id, 'forfeit', w));
  return { people: p };
}

// ---------------------------------------------------------------- rivals
// A match against a tour player. opp: { id, name, gender, nation, level,
// style }; result: { won, close, final, event }. Returns { people, cards,
// points, mind }.
export function noteRivalMatch(people, opp, result = {}, week = null, rng = null) {
  const p = clone(people);
  const R = toRng(rng);
  const w = week ?? p.week;
  const firstCard = p.nextCard;
  const points = [];
  const mind = {};
  if (!person(p, opp.id)) {
    const base = makePerson(R, { ...opp, role: 'rival', since: w });
    base.id = opp.id || `${PEOPLE.ID_PREFIX}${p.nextId++}`;
    p.list.push(base);
  }
  const id = opp.id || p.list[p.list.length - 1].id;
  const n = nameOf(p, id);
  const rv = p.rivals[id] || (p.rivals[id] = { met: 0, w: 0, l: 0, weeks: [], intensity: 0, rival: false, series: false, revengeNext: false, last: null });
  rv.met++;
  if (result.won) rv.w++; else rv.l++;
  rv.weeks.push(w);
  while (rv.weeks.length > 6) rv.weeks.shift();
  rv.intensity += (result.close ? 2 : 1) + (result.final ? 2 : 0);
  pushCause(p, id, result.won ? 'beat' : 'lost-to', w);
  if (result.won && rv.revengeNext) {
    points.push({ kind: 'rival', week: w, weight: 3, public: true, people: [id], text: `Revenge on ${n}: the last meeting went the other way.` });
    mind.morale = 6;
  }
  rv.revengeNext = !result.won;
  rv.last = { week: w, won: !!result.won };
  if (!rv.rival && rv.met >= REL.RIVAL_MEETINGS && rv.intensity >= REL.RIVAL_INTENSITY) {
    rv.rival = true;
    newCard(p, { week: w, kind: 'rivalry', personId: id, title: n, text: `${n} has become a real rival. Head to head: ${rv.w}-${rv.l}.`, causes: recordOf(p.rel[id], w) });
    points.push({ kind: 'rival', week: w, weight: 2, public: true, people: [id], text: `A rivalry is born: ${n}, head to head ${rv.w}-${rv.l}.` });
  }
  const recent = rv.weeks.filter((x) => w - x <= REL.SERIES_WINDOW).length;
  if (!rv.series && recent >= 3) {
    rv.series = true;
    points.push({ kind: 'rival', week: w, weight: 2, public: true, people: [id], text: `Three meetings in half a season with ${n}: a proper series.` });
  }
  if (rv.rival) {
    newCard(p, {
      week: w, kind: 'handshake', personId: id, title: n, text: `The match with ${n} is over. The net is waiting.`,
      choices: [{ id: 'warm', text: 'A warm handshake' }, { id: 'brief', text: 'A brief handshake' }, { id: 'skip', text: 'Walk off' }],
    });
    if (R() < REL.BANTER_CHANCE) {
      newCard(p, {
        week: w, kind: 'banter', personId: id, title: n, text: `${n} has something to say about the match.`,
        choices: [{ id: 'laugh', text: 'Laugh it off' }, { id: 'fire', text: 'Fire back' }, { id: 'ignore', text: 'Say nothing' }],
      });
    }
  }
  const cards = p.cards.filter((c) => Number(c.id.slice(4)) >= firstCard);
  return { people: p, cards, points, mind };
}

export function rivals(people) {
  return Object.entries(people.rivals).filter(([, r]) => r.rival)
    .map(([id, r]) => ({ id, name: nameOf(people, id), w: r.w, l: r.l, met: r.met, series: r.series, revengeNext: r.revengeNext }));
}

// ---------------------------------------------------------------- chemistry
// Doubles chemistry with a partner, 0..1, used by the match and the tour:
// familiarity from matches together, how well they get on, a healthy couple
// bonus, an ex-partner penalty for a while, and team spirit.
export function chemistry(people, partnerId) {
  const r = people.rel[partnerId] || freshRel();
  const fam = 1 - Math.exp(-(r.doubles || 0) / REL.CHEM_FAMILIAR_N);
  const R = people.romance;
  let bonus = 0;
  if (R.partnerId === partnerId && R.status !== 'single' && r.value >= 0) bonus += REL.CHEM_COUPLE;
  if (R.exId === partnerId && (people.week - (R.exSince ?? 0)) < REL.SERIES_WINDOW) bonus += REL.CHEM_EX;
  const value = clamp(REL.CHEM_BASE + REL.CHEM_FAMILIAR * fam + REL.CHEM_REL * (r.value / 100) + bonus + REL.CHEM_TEAM * clamp(people.team.value / 50, -1, 1), 0, 1);
  const words = value >= 0.8 ? 'great' : value >= 0.6 ? 'good' : value >= 0.45 ? 'building' : 'new';
  return { value: r4(value), words, coordination: r4(0.96 + 0.1 * value) };
}

// Friends and a partner in the stands: how many cheer, and a small morale lift.
export function cheering(people) {
  const n = friends(people).filter((f) => people.rel[f.id].level === 'close').length + (people.romance.status === 'couple' ? 1 : 0);
  return { cheering: n, morale: Math.min(6, n * 2) };
}
