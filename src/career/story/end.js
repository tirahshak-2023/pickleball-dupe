// The end and after (career progression Slice 6, design 2026-12-12 §9.24–9.28): ageing and the end in sight, the
// farewell season, forced retirement, retirement as the owner decided it (a statement, the press, rest weeks,
// "What next?"), owning an academy and buying into a club as scenes on the existing systems, and a new player in
// the same world. Pure: every effect goes through the career's own functions (api.*).
import * as Story from '../story.js';
import * as Owners from '../owners.js';
import { readyStudents, ACADEMY, SITES as SITES_VIEW } from '../academy.js';
import { usd, flag, setFlag, seen, season, wos, clubCast, castOf, nameOfId, first, list } from './pro-util.js';

const age = (c) => c.me.age || 0;
const playing = (c) => !c.retired && ['circuit', 'national', 'pro'].includes(c.stage);
const lastName = (c) => String(c.me.name).split(' ').slice(-1)[0];
// a person the scene needs whose name comes from elsewhere (an investor, a student): made once, then named
function named(c, role, name, personRole) {
  const id = castOf(c, role, personRole);
  const p = c.world.people[id];
  if (p && name) p.name = name;
  return id;
}
const coachRole = (c) => (c.me.club ? 'clubcoach' : 'coach');
const academyOf = (c) => (c.academy?.founded ? c.academy : null);
const after = (c) => c.after || null;
const ownersOf = (c) => c.owners || null;
const legendOf = (c) => (c.legend ? c.world.people[c.legend] : null);

// ---------------------------------------------------------------- §9.24 ageing and the end in sight
const AGEING = [
  {
    id: 'younger-beats-you', stage: 'circuit', hook: 'match', order: 30, repeat: 30, scene: 'talk', set: 'courts', cast: ['young', 'me'], title: 'The next one', kicker: 'At the net',
    prep: (c, x) => { if (x.opponent) c.cast = { ...(c.cast || {}), young: x.opponent }; },
    when: (c, f, x) => playing(c) && x && x.won === false && age(c) >= 31 && (c.world.players[x.opponent]?.age || 99) <= 23,
    lines: [
      ['young', (t) => `Thank you. I watched you play when I was ${Math.max(10, (t.career.world.players[t.ctx.opponent]?.age || 20) - 8)}.`],
      ['me', 'They are fast. Faster than you were.'],
    ],
    choices: [
      { id: 'respect', label: '“You earned it. Go and win the thing.”', fx: { mood: 1, rel: { who: 'young', cause: 'warm-words' } } },
      { id: 'bitter', label: 'Shake hands and walk off', fx: { mood: -2, rel: { who: 'young', cause: 'cold-words' } } },
    ],
  },
  {
    id: 'age-talk', stage: 'pro', hook: 'week', order: 34, scene: 'talk', set: 'physio', cast: ['physio', 'me'], title: 'The talk about age', kicker: 'In the physio room',
    prep: (c) => clubCast(c),
    when: (c) => playing(c) && !!c.me.club && age(c) >= 30 && seen(c, 'open-body'),
    lines: [
      ['physio', 'Your body recovers slower now. That is not a weakness, it is a fact. Every player meets it.'],
      ['physio', 'Fewer hard days, more sleep, the ice bath after every match. You will play longer.'],
    ],
    choices: [
      { id: 'adapt', label: 'Change the week with you', fx: { mood: 1, flag: 'adapting' }, run: (c) => { (c.pro ||= {}).adapt = c.week; return { ok: true }; } },
      { id: 'push', label: '“I feel fine. Same as always.”', fx: { flag: 'pushing-on' } },
    ],
  },
  {
    id: 'dropped-age', stage: 'national', hook: 'week', order: 36, scene: 'talk', set: 'federation', cast: ['chair', 'me'], title: 'The squad without you', kicker: 'The federation',
    prep: (c) => { const ch = c.world.nations[c.me.nation]?.staff?.chair; if (ch) c.cast = { ...(c.cast || {}), chair: ch }; },
    when: (c) => playing(c) && age(c) >= 32 && (c.me.caps || 0) >= 1 && wos(c) === 20,
    lines: [
      ['chair', 'We are naming a younger squad this year. It was not an easy choice.'],
      ['chair', (t) => `You gave this country ${t.career.me.caps} cap${t.career.me.caps > 1 ? 's' : ''}. Nobody forgets that.`],
    ],
    choices: [
      { id: 'accept', label: '“It is their time. I understand.”', fx: { mood: -1, flag: 'national-done' } },
      { id: 'fight', label: '“Watch my results. I will make you call me.”', fx: { mood: 1, draw: 1 } },
    ],
  },
  {
    id: 'farewell-season', stage: 'pro', hook: 'week', order: 12, repeat: 30, scene: 'talk', set: 'changing', cast: ['coachX', 'me'], title: 'One last season?', kicker: 'In the coach’s office',
    prep: (c) => { clubCast(c); const id = c.cast?.[coachRole(c)] || c.cast?.coach; if (id) c.cast.coachX = id; },
    when: (c) => playing(c) && wos(c) <= 3 && !flag(c, `farewell-${season(c)}`) && !flag(c, `farewell-quiet-${season(c)}`) && (age(c) >= 33 || seen(c, 'body-failing')),
    lines: [
      ['coachX', (t) => `${first(t.career.me.name)}, you are ${t.career.me.age}. Some players know when it is the last one. Do you?`],
      ['coachX', 'You could tell the world now, and every crowd would say goodbye. Or you could keep it to yourself.'],
    ],
    choices: [
      { id: 'announce', label: 'Announce it: this is my last season', fx: { mood: 2, draw: 5 }, run: (c) => { setFlag(c, `farewell-${season(c)}`); return { ok: true, next: ['farewell-paper'] }; } },
      { id: 'quiet', label: 'Play it, and keep it quiet', fx: { mood: 1 }, run: (c) => { setFlag(c, `farewell-quiet-${season(c)}`); return { ok: true }; } },
      { id: 'not-yet', label: '“Not yet. I have more in me.”', fx: { mood: 1 } },
    ],
  },
  {
    id: 'farewell-paper', stage: 'pro', scene: 'paper', set: 'home', cast: ['me'], title: 'The news is out', kicker: 'The paper', repeat: 30,
    lines: [['me', 'Your phone does not stop all day.']],
    extra: (c) => ({ panel: { kind: 'paper', masthead: 'The Sports Pages', headline: `${c.me.name} announces final season`, standfirst: `After ${season(c)} seasons, one more year of goodbyes. Every crowd will want to see it.` } }),
    choices: [{ id: 'read', label: 'Read it', fx: { mood: 1 } }],
  },
  {
    id: 'farewell-crowd', stage: 'pro', hook: 'match', order: 31, repeat: 4, scene: 'ceremony', set: 'stadium', cast: ['me'], title: 'The crowd says goodbye', kicker: (t) => t.ctx.event || 'Centre court',
    when: (c, f, x) => playing(c) && flag(c, `farewell-${season(c)}`) && x && x.type !== 'league',
    lines: [
      ['me', 'They stand before the first point. Somebody has made a banner with your name on it.'],
      ['me', 'You wave to all four sides of the court.'],
    ],
    choices: [{ id: 'wave', label: 'Wave back', fx: { mood: 2 } }],
  },
  {
    id: 'farewell-last', stage: 'pro', hook: 'week', order: 10, repeat: 30, scene: 'talk', set: 'home', cast: ['me'], title: 'The last week', kicker: 'At home',
    when: (c) => playing(c) && (flag(c, `farewell-${season(c)}`) || flag(c, `farewell-quiet-${season(c)}`)) && wos(c) >= 34,
    lines: [
      ['me', 'The season is over. You said it would be the last one.'],
      ['me', 'Your paddle bag is by the door, the way it has been for years.'],
    ],
    choices: [
      { id: 'retire', label: 'Retire now', fx: { mood: 2 }, run: (c, x, d, api) => { const r = api.retire('choice'); return r.ok ? { ok: true } : r; } },
      { id: 'one-more', label: '“One more season.”', fx: { mood: 1, draw: -2 }, run: (c) => { delete c.moments.flags[`farewell-${season(c)}`]; delete c.moments.flags[`farewell-quiet-${season(c)}`]; return { ok: true }; } },
    ],
  },
  {
    // the doctor's word (§9.18): the body cannot go on. Queued by retire(career, 'injury'), before the press.
    id: 'forced-retirement', stage: 'retired', order: 1, scene: 'talk', set: 'physio', cast: ['doctor', 'me'], title: 'The doctor’s word', kicker: 'The clinic',
    prep: (c) => castOf(c, 'doctor', 'doctor'),
    lines: [
      ['doctor', 'I have looked at every scan twice. I am sorry.'],
      ['doctor', 'If you keep playing at this level, you will not walk well at fifty. My advice is to stop.'],
      ['me', 'The room is very quiet.'],
    ],
    choices: [{ id: 'ok', label: 'Nod', fx: { mood: -6 } }],
  },
];

// ---------------------------------------------------------------- §9.25 retirement (as the owner decided it)
const shapeOf = (c) => {
  const s = c.retired?.summary || {};
  if (c.retired?.reason === 'injury') return 'injury';
  if ((s.proTitles || 0) + (s.leagueTitles || 0) + (s.cupTitles || 0) + (s.tourFinalsTitles || 0) >= 3) return 'legend';
  return (s.titles || 0) > 0 ? 'titles' : 'none';
};
const RETIRE = [
  {
    // the "Retire" option (from stage 2 on): your statement, in a letter. Asked for from the Career screen.
    id: 'retire-letter', stage: 'circuit', order: 1, repeat: 'any', scene: 'letter', set: 'home', cast: ['me'], title: 'Your statement', kicker: 'At the kitchen table',
    lines: [['me', 'You write it three times before it sounds like you.']],
    extra: (c) => ({ panel: { kind: 'letter', from: c.me.name, title: 'A statement', body: [
      `After ${season(c)} season${season(c) > 1 ? 's' : ''}, I am retiring from playing.`,
      (c.stats.titles || 0) ? `${c.stats.titles} title${c.stats.titles > 1 ? 's' : ''}, and more friends than I can count.` : 'I did not win everything I wanted to. I loved every week of trying.',
      'Thank you to my coaches, my family, and everyone who came to watch.',
    ] } }),
    choices: [
      { id: 'send', label: 'Send it', fx: {}, run: (c, x, d, api) => { const r = api.retire('choice'); return r.ok ? { ok: true } : r; } },
      { id: 'not-yet', label: 'Tear it up. Not yet.', fx: { mood: 1 } },
    ],
  },
  {
    id: 'retire-press', stage: 'retired', order: 2, scene: 'paper', set: 'home', cast: ['me'], title: 'The papers', kicker: 'The morning after',
    lines: [['me', (t) => ({ legend: 'Every paper has you on the front.', titles: 'The papers are kind.', none: 'A few papers carry the news.', injury: 'The papers say it is too soon.' }[shapeOf(t.career)])]],
    extra: (c) => ({ panel: { kind: 'articles', items: (after(c)?.news || []).slice(0, 3) } }),
    choices: [{ id: 'read', label: 'Read them', fx: {} }],
  },
  {
    id: 'rest-weeks', stage: 'retired', hook: 'week', order: 3, scene: 'montage', set: 'home', cast: ['me'], title: 'Time off', kicker: 'The weeks after',
    when: (c) => after(c)?.phase === 'rest' && (after(c)?.log || []).length >= 1,
    lines: [
      ['me', (t) => (after(t.career)?.log || []).flatMap((l) => l.lines || [])[0] || 'You sleep without an alarm for the first time in years.'],
      ['me', (t) => (after(t.career)?.log || []).flatMap((l) => l.lines || [])[1] || 'You walk past a court and do not stop.'],
    ],
    choices: [{ id: 'ok', label: 'Go on', fx: { mood: 2 } }],
  },
  {
    // "What next?": asked every week until you choose (as decided), framed at home.
    id: 'what-next', stage: 'retired', hook: 'week', order: 4, repeat: 'any', scene: 'talk', set: 'home', cast: ['me'], title: 'What next?', kicker: 'At home',
    when: (c) => after(c)?.phase === 'ask' && after(c)?.lastAsked !== c.week && !after(c)?.paths?.length,
    lines: [['me', 'The game gave you a life. What do you want to do with it now?']],
    choices: [
      { id: 'academy', label: 'Start an academy', when: (c) => !!c.academy && !c.academy.founded && c.money >= Math.round(ACADEMY.FOUND_COST * SITES_VIEW.edge.cost), fx: {}, run: (c, x, d, api) => { const r = api.afterChoose('academy'); return r.ok ? { ok: true, next: ['find-site'] } : r; } },
      { id: 'owner', label: 'Buy into a club', fx: {}, run: (c, x, d, api) => { const r = api.afterChoose('owner'); return r.ok ? { ok: true, next: ['investor-pitch'] } : r; } },
      { id: 'new', label: 'Start a new career in the same world', fx: {}, run: () => ({ ok: true, next: ['starting-again'] }) },
      { id: 'forever', label: 'Retire for good', fx: {}, run: (c, x, d, api) => { const r = api.afterChoose('forever'); return r.ok ? { ok: true, next: ['for-good'] } : r; } },
      { id: 'nothing', label: 'Nothing for now', fx: {}, run: (c, x, d, api) => api.afterChoose('nothing') },
    ],
  },
  {
    id: 'for-good', stage: 'retired', scene: 'letter', set: 'home', cast: ['me'], title: 'For good', kicker: 'A last note',
    lines: [['me', 'You put the paddle on the shelf, next to the medals.']],
    extra: (c) => ({ panel: { kind: 'letter', from: c.me.name, title: 'Stepping away', body: ['I am stepping away from pickleball.', 'If the game ever calls me back, I will know where to find it.'] } }),
    choices: [{ id: 'ok', label: 'Close the door', fx: {} }],
  },
];

// ---------------------------------------------------------------- §9.26 owning an academy (gate 34)
const SITE_IDS = ['edge', 'park', 'centre'];
const ACAD = [
  {
    // gate 34 before retirement (Level 6.25 or a big title, money, spotlight): a businessperson's approach
    id: 'open-academy', stage: 'pro', order: 8, scene: 'talk', set: 'restaurant', cast: ['biz', 'me'], title: 'An approach', kicker: 'Over dinner', opens: 'academy',
    prep: (c) => castOf(c, 'biz', 'businessperson'),
    lines: [
      ['biz', (t) => `Parents in this city would pay a lot for their kids to learn from ${t.career.me.name}.`],
      ['biz', 'An academy with your name on it. You coach when you can, I run the money. Think about it.'],
    ],
    choices: [
      { id: 'listen', label: '“Show me the sites.”', fx: {}, run: () => ({ ok: true, next: ['find-site'] }) },
      { id: 'later', label: '“After I stop playing, maybe.”', fx: {} },
    ],
  },
  {
    id: 'find-site', stage: 'pro', hook: 'week', order: 39, repeat: 4, scene: 'visit', set: 'courts', cast: ['me'], title: 'Finding a site', kicker: 'Three places to see',
    when: (c) => !!c.academy && !c.academy.founded && (c.retired ? (after(c)?.paths || []).includes('academy') : seen(c, 'open-academy')) && c.money >= Math.round(ACADEMY.FOUND_COST * 0.75),
    lines: [['me', 'Three empty buildings, three prices. The courts are the easy part.']],
    extra: (c, x) => ({ panel: { kind: 'picks', title: 'The sites', on: 'park', note: `You have ${usd(c.money)}.`, items: SITE_IDS.map((id) => {
      const s = SITES_VIEW[id];
      return { id, title: s.name, sub: s.text, rows: [['Opening costs', usd(Math.round(ACADEMY.FOUND_COST * s.cost))], ['People will hear of it', s.rep >= 14 ? 'everyone' : s.rep ? 'the neighbourhood' : 'almost nobody']] };
    }) } }),
    choices: [
      { id: 'open', label: 'Take this site', data: true, fx: {}, run: (c, x, d, api) => {
        // your pick; with none (the headless run), the best site you can afford
        const site = SITE_IDS.includes(d?.pick) ? d.pick : [...SITE_IDS].reverse().find((id) => c.money >= Math.round(ACADEMY.FOUND_COST * SITES_VIEW[id].cost)) || 'edge';
        const r = api.academy({ found: { name: `${lastName(c)} Academy`, site } });
        return r.ok ? { ok: true, next: ['opening-day'] } : r;
      } },
      { id: 'wait', label: 'Not yet', fx: {} },
    ],
  },
  {
    id: 'opening-day', stage: 'pro', scene: 'ceremony', set: 'club', cast: ['me'], title: 'Opening day', kicker: (t) => t.career.academy?.name || 'Your academy',
    lines: [['me', 'Kids in new shoes, parents with phones out, a red ribbon across the gate.']],
    choices: [{ id: 'cut', label: 'Cut the ribbon', fx: { mood: 3, draw: 2 } }],
  },
  {
    id: 'academy-trials', stage: 'pro', hook: 'week', order: 40, repeat: 6, scene: 'session', set: 'courts', cast: ['me'], title: 'Trials', kicker: (t) => t.career.academy?.name || 'Your academy',
    when: (c) => !!academyOf(c) && (c.academy.applicants || []).length >= 2 && (c.academy.students || []).length < (c.academy.slots || 0),
    lines: [['me', 'They play the drills you set. One of them keeps looking at you after every shot.']],
    extra: (c) => ({ panel: { kind: 'picks', title: 'The applicants', items: (c.academy?.applicants || []).slice(0, 4).map((s) => ({ id: s.id, title: s.name, sub: `${Math.floor(s.age)} · ${s.style || 'all-round'}`, rows: [['Your read', s.read || 'Watch them play first']] })) } }),
    choices: [
      { id: 'admit', label: 'Offer a place', data: true, fx: {}, run: (c, x, d, api) => api.academy({ admit: d?.pick || c.academy.applicants[0]?.id }) },
      { id: 'none', label: 'Nobody this time', fx: {} },
    ],
  },
  {
    id: 'student-struggle', stage: 'pro', hook: 'week', order: 41, repeat: 5, scene: 'talk', set: 'courts', cast: ['student', 'me'], title: 'A hard week', kicker: (t) => t.career.academy?.name || 'Your academy',
    prep: (c, x) => { const s = (c.academy?.students || []).find((y) => y.morale < 40); if (s) { x.student = s.id; named(c, 'student', s.name, 'student'); } },
    when: (c) => !!academyOf(c) && (c.academy.students || []).some((s) => s.morale < 40 && !(s.advice && s.advice.until >= c.academy.week)),
    lines: [['student', 'I lost again. Maybe I am not good enough for this.']],
    choices: Object.keys(ACADEMY.ADVICE).map((topic) => ({ id: topic, label: ACADEMY.ADVICE[topic].name, fx: {}, run: (c, x, d, api) => api.academy({ advise: { id: x.student, topic } }) })),
  },
  {
    id: 'one-on-one', stage: 'pro', hook: 'week', order: 42, repeat: 4, scene: 'session', set: 'courts', cast: ['student', 'me'], title: 'One-on-one', kicker: 'On court with a student',
    prep: (c, x) => { const s = (c.academy?.students || []).slice().sort((a, b) => b.level - a.level)[0]; if (s) { x.student = s.id; named(c, 'student', s.name, 'student'); } },
    when: (c) => !!academyOf(c) && (c.academy.students || []).length >= 1 && (c.retired || (c.academy.coachDays || 0) > 0 || c.week % 4 === 0),
    lines: [['student', 'Can you feed me balls to the backhand? Again and again until it is right?']],
    choices: [
      { id: 'feed', label: 'Feed them a basket', mini: 'feed', fx: { mood: 1 }, run: (c, x, d, api) => api.academy({ oneOnOne: { id: x.student, score: Number.isFinite(d?.miniScore) ? d.miniScore : 0.6 } }) },
      { id: 'talk', label: 'Talk them through it instead', fx: {}, run: (c, x, d, api) => api.academy({ oneOnOne: { id: x.student, score: 0.45 } }) },
    ],
  },
  {
    id: 'graduation', stage: 'pro', hook: 'week', order: 43, repeat: 8, scene: 'ceremony', set: 'club', cast: ['student', 'me'], title: 'Graduation', kicker: (t) => t.career.academy?.name || 'Your academy',
    prep: (c, x) => { const s = academyOf(c) ? readyStudents(c.academy)[0] : null; if (s) { x.student = s.id; named(c, 'student', s.name, 'student'); } },
    when: (c) => !!academyOf(c) && readyStudents(c.academy).length > 0,
    lines: [['student', 'You taught me everything. I will not let you down.']],
    choices: [
      { id: 'place', label: 'Place them with a club', fx: { mood: 2 }, run: (c, x, d, api) => api.academy({ graduate: { id: x.student, to: 'place' } }) },
      { id: 'sign', label: 'Sign them for your club', when: (c) => !!c.owners?.club, fx: { mood: 2 }, run: (c, x, d, api) => api.academy({ graduate: { id: x.student, to: 'sign' } }) },
    ],
  },
  {
    id: 'student-beats-you', stage: 'pro', hook: 'week', order: 44, scene: 'paper', set: 'home', cast: ['me'], title: 'Your record', kicker: 'The paper',
    when: (c) => (c.academy?.graduates || []).some((g) => (g.level || 0) > (c.me.best || 0)),
    lines: [['me', 'One of yours has gone higher than you ever did. You read it twice.']],
    extra: (c) => { const g = (c.academy?.graduates || []).find((x) => (x.level || 0) > (c.me.best || 0)); return { panel: { kind: 'paper', masthead: 'The Sports Pages', headline: `${g?.name || 'A graduate'} passes ${lastName(c)}`, standfirst: `The ${c.academy?.name || 'academy'} graduate is now rated above the best ${c.me.name} ever reached.` } }; },
    choices: [{ id: 'proud', label: 'Call them', fx: { mood: 3 } }],
  },
];

// ---------------------------------------------------------------- §9.27 buying into a club (gate 34)
const invNow = (c) => (ownersOf(c)?.investors || []).find((i) => i.status === 'new' || i.status === 'offer' || (i.status === 'declined' && c.week - (i.lastWeek || 0) >= Owners.OWN.DECLINED_WEEKS));
const lotsNow = (c) => Owners.openLots(c).filter((l) => l.status === 'open');
const mineLot = (c) => lotsNow(c).find((l) => l.joined);
const OWNER = [
  {
    id: 'open-auctions', stage: 'pro', order: 9, scene: 'meeting', set: 'boardroom', cast: ['biz2', 'me'], title: 'A consortium', kicker: 'A boardroom downtown', opens: 'auctions',
    prep: (c) => castOf(c, 'biz2', 'businessperson'),
    lines: [
      ['biz2', 'Clubs come up for sale once a season, one league at a time. Nobody buys one alone.'],
      ['biz2', 'A famous name brings investors to the table. Put a group together and you could own a club.'],
    ],
    choices: [
      { id: 'yes', label: '“Introduce me to them.”', fx: {}, run: (c) => { Owners.ensureOwners(c); return { ok: true, next: ['investor-pitch'] }; } },
      { id: 'later', label: '“One day.”', fx: {} },
    ],
  },
  {
    id: 'investor-pitch', stage: 'pro', hook: 'week', order: 45, repeat: 3, scene: 'meeting', set: 'restaurant', cast: ['investor', 'me'], title: 'An investor', kicker: (t) => { const i = invNow(t.career); return i ? `${i.name}, ${i.business}` : 'Lunch'; },
    prep: (c, x) => { Owners.ensureOwners(c); const i = invNow(c); if (i) { x.inv = i.id; named(c, 'investor', i.name, 'investor'); } },
    when: (c) => Owners.canBuy(c) && !!ownersOf(c) && !ownersOf(c).club && !!invNow(c) && (c.retired ? (after(c)?.paths || []).includes('owner') : true),
    lines: [
      ['investor', (t) => { const i = (ownersOf(t.career)?.investors || []).find((y) => y.id === t.ctx.inv); return i ? `I run ${i.business}. I ${Owners.OWN.WANTS[i.wants].text.replace(/^wants/, 'want')}.` : 'Tell me about this club of yours.'; }],
      ['investor', 'How much are you asking me for?'],
    ],
    choices: [
      { id: 'small', label: (t) => `Ask for ${usd(60000)}`, fx: {}, run: (c, x, d, api) => api.owner({ pitch: { id: x.inv, ask: 60000 } }) },
      { id: 'medium', label: (t) => `Ask for ${usd(150000)}`, fx: {}, run: (c, x, d, api) => api.owner({ pitch: { id: x.inv, ask: 150000 } }) },
      { id: 'large', label: (t) => `Ask for ${usd(350000)}`, fx: {}, run: (c, x, d, api) => api.owner({ pitch: { id: x.inv, ask: 350000 } }) },
      { id: 'take', label: 'Take their smaller offer', when: (c, x) => (ownersOf(c)?.investors || []).find((i) => i.id === x.inv)?.status === 'offer', fx: {}, run: (c, x, d, api) => api.owner({ acceptOffer: x.inv }) },
      { id: 'pass', label: 'Just lunch today', fx: {} },
    ],
  },
  {
    id: 'the-block', stage: 'pro', hook: 'week', order: 46, repeat: 2, scene: 'visit', set: 'stadium', cast: ['me'], title: 'Clubs for sale', kicker: 'This week’s league sale',
    when: (c) => Owners.canBuy(c) && !!ownersOf(c) && !ownersOf(c).club && lotsNow(c).length > 0 && !mineLot(c) && (ownersOf(c).investors || []).some((i) => i.status === 'in'),
    lines: [['me', (t) => `You walk the empty stands. Your group can raise ${usd(Owners.buyingPower(t.career))}.`]],
    extra: (c) => ({ panel: { kind: 'picks', title: 'For sale', items: lotsNow(c).map((l) => { const d = Owners.dossier(c, l.clubId) || {}; return { id: l.id, title: l.name, sub: l.league || '', rows: [['Reserve', usd(l.reserve)], ['Bidding at', usd(l.next || l.price)], ['Fans', d.fans || d.prestige || '—']] }; }) } }),
    choices: [
      { id: 'join', label: 'Bid for this club', data: true, fx: {}, run: (c, x, d, api) => { const r = api.owner({ join: d?.pick || lotsNow(c)[0]?.id }); return r.ok ? { ok: true, next: ['club-auction'] } : r; } },
      { id: 'walk', label: 'Not this year', fx: {} },
    ],
  },
  {
    id: 'club-auction', stage: 'pro', hook: 'week', order: 47, repeat: 'any', scene: 'auction', set: 'auction', cast: ['me'], title: 'The club auction', kicker: (t) => mineLot(t.career)?.name || 'The hall',
    when: (c) => !!mineLot(c),
    lines: [['me', (t) => { const l = mineLot(t.career); return l ? `${l.leader ? `${l.leader} lead at ${usd(l.price)}.` : `The reserve is ${usd(l.reserve)}.`} The next bid is ${usd(l.next)}.` : 'The hall is quiet.'; }]],
    extra: (c) => { const l = mineLot(c); return l ? { panel: { kind: 'auction', league: l.league, lot: l.name, base: l.reserve, clubs: l.rivals.filter((r) => r.active).map((r) => r.name), bids: l.bids.slice().reverse().map((b) => ({ club: b.who, price: b.amount })) } } : {}; },
    choices: [
      { id: 'bid', label: (t) => `Bid ${usd(mineLot(t.career)?.next || 0)}`, fx: {}, run: (c, x, d, api) => { const l = mineLot(c); if (!l) return { ok: true }; const r = api.owner({ bid: { lot: l.id, amount: l.next } }); if (!r.ok) return r; return { ok: true, next: r.won ? ['handover'] : r.closed ? [] : ['club-auction'] }; } },
      { id: 'pass', label: 'Pass this round', fx: {}, run: (c, x, d, api) => { const l = mineLot(c); if (!l) return { ok: true }; const r = api.owner({ pass: l.id }); if (!r.ok) return r; return { ok: true, next: r.won ? ['handover'] : r.closed ? [] : ['club-auction'] }; } },
      { id: 'drop', label: 'Drop out', fx: { mood: -1 }, run: (c, x, d, api) => { const l = mineLot(c); return l ? api.owner({ drop: l.id }) : { ok: true }; } },
    ],
  },
  {
    id: 'handover', stage: 'pro', hook: 'week', order: 48, scene: 'ceremony', set: 'boardroom', cast: ['me'], title: 'The handover', kicker: (t) => ownersOf(t.career)?.club?.name || 'Your club',
    when: (c) => !!ownersOf(c)?.club,
    lines: [['me', (t) => `The keys to ${ownersOf(t.career)?.club?.name || 'the club'}, a pen, and a photographer. Your partners are smiling.`]],
    choices: [{ id: 'sign', label: 'Sign', fx: { mood: 4, draw: 3 } }],
  },
  {
    id: 'board-meeting', stage: 'pro', hook: 'week', order: 49, repeat: 'any', scene: 'meeting', set: 'boardroom', cast: ['me'], title: 'Board meeting', kicker: (t) => ownersOf(t.career)?.club?.name || 'Your club',
    when: (c) => { const ag = ownersOf(c)?.club?.board?.agenda; return !!ag && ag.items.some((i) => !ag.answered[i.id]); },
    lines: [['me', (t) => { const ag = ownersOf(t.career)?.club?.board?.agenda; return ag?.items.find((i) => !ag.answered[i.id])?.text || 'The partners take their seats.'; }]],
    choices: [0, 1, 2].map((k) => ({
      id: `c${k}`, label: (t) => { const ag = ownersOf(t.career)?.club?.board?.agenda; const it = ag?.items.find((i) => !ag.answered[i.id]); return it?.choices[k]?.label || ''; },
      when: (c) => { const ag = ownersOf(c)?.club?.board?.agenda; const it = ag?.items.find((i) => !ag.answered[i.id]); return !!it?.choices[k]; },
      fx: {}, run: (c, x, d, api) => { const ag = ownersOf(c).club.board.agenda; const it = ag.items.find((i) => !ag.answered[i.id]); return api.owner({ board: { item: it.id, choice: it.choices[k].id } }); },
    })),
  },
  {
    // the player auction from the other side (§9.27): your club's league sells players this week; you name one
    id: 'owner-player-auction', stage: 'pro', hook: 'week', order: 50, repeat: 30, scene: 'auction', set: 'auction', cast: ['me'], title: 'Buying a player', kicker: (t) => ownersOf(t.career)?.club?.name || 'Your club',
    when: (c) => !!ownersOf(c)?.club && freeAgents(c).length >= 2 && wos(c) >= 33,
    lines: [['me', 'Your manager has a list. The club can afford one of them.']],
    extra: (c) => ({ panel: { kind: 'picks', title: 'The pool', items: freeAgents(c).slice(0, 4).map((p) => ({ id: p.id, title: p.name, sub: `${p.age} · Level ${p.level.toFixed(2)}`, rows: [['Asking', usd(askOf(c, p))]] })) } }),
    choices: [
      { id: 'buy', label: 'Bid for this player', data: true, fx: {}, run: (c, x, d) => signFor(c, d?.pick || freeAgents(c)[0]?.id) },
      { id: 'none', label: 'Keep the squad as it is', fx: {} },
    ],
  },
  {
    id: 'selling-up', stage: 'pro', hook: 'week', order: 51, repeat: 24, scene: 'meeting', set: 'boardroom', cast: ['biz3', 'me'], title: 'An offer for your stake', kicker: (t) => Owners.saleOffer(t.career)?.buyer || 'A rival group',
    prep: (c) => castOf(c, 'biz3', 'businessperson'),
    when: (c) => !!ownersOf(c)?.club && !!Owners.saleOffer(c) && c.week - (ownersOf(c).club.since || 0) >= 36,
    lines: [['biz3', (t) => `We would pay ${usd(Owners.saleOffer(t.career)?.mine || 0)} for your share of the club.`]],
    choices: [
      { id: 'sell', label: 'Sell', fx: { mood: 1 }, run: (c, x, d, api) => api.owner({ sell: true }) },
      { id: 'keep', label: '“It is not for sale.”', fx: {} },
    ],
  },
];
// players without a club in your club's league (the pool after the auction)
function freeAgents(c) {
  const own = ownersOf(c)?.club;
  if (!own) return [];
  const cl = c.world.clubs[own.clubId];
  return Object.values(c.world.players).filter((p) => !p.club && !p.retired && p.age < 34 && (!cl || p.gender === 'f' || p.gender === 'm')).sort((a, b) => b.level - a.level).slice(0, 6);
}
const askOf = (c, p) => Math.round(1500 + p.level * p.level * 400);
function signFor(c, id) {
  const own = ownersOf(c)?.club, p = c.world.players[id];
  if (!own || !p) return { ok: false, reason: 'gone', message: 'That player has signed elsewhere.' };
  const ask = askOf(c, p);
  if ((own.balance || 0) < ask) return { ok: false, reason: 'money', message: `The club has ${usd(own.balance || 0)}; the asking price is ${usd(ask)}.` };
  const cl = c.world.clubs[own.clubId];
  const out = cl.squad.map((x) => c.world.players[x]).filter((x) => x && x.gender === p.gender).sort((a, b) => a.level - b.level)[0];
  if (out) { cl.squad = cl.squad.filter((x) => x !== out.id); out.club = null; out.contract = null; }
  cl.squad.push(p.id); p.club = cl.id; p.contract = { pay: Math.round(ask / 36), until: season(c) + 2 };
  own.balance -= ask;
  return { ok: true };
}

// ---------------------------------------------------------------- §9.28 a new player in the same world
const AGAIN = [
  {
    id: 'starting-again', stage: 'retired', scene: 'letter', set: 'home', cast: ['me'], title: 'Starting again', kicker: 'A new name on the entry list',
    lines: [['me', 'Somewhere in this city a kid has just picked up a paddle. This time, it is you.']],
    extra: (c) => ({ panel: { kind: 'letter', from: 'Your next career', title: 'The same world', body: [
      `The clubs, the players and the rivals you know stay. ${c.me.name} becomes part of the game's history.`,
      c.academy?.founded || c.owners?.club ? 'What you built keeps running without you.' : 'Your old career goes to the archive. You can open it again.',
    ] } }),
    choices: [
      { id: 'start', label: 'Start the new career', fx: {}, run: () => ({ ok: true, newCareer: true }) },
      { id: 'back', label: 'Not yet', fx: {} },
    ],
  },
  {
    id: 'old-self', stage: 'circuit', hook: 'week', order: 60, scene: 'paper', set: 'home', cast: ['me'], title: 'A legend', kicker: 'The paper',
    when: (c) => !!legendOf(c) && wos(c) === 18,
    lines: [['me', (t) => `There is a piece about ${legendOf(t.career)?.name || 'an old champion'}. You read it on the bus.`]],
    extra: (c) => { const L = legendOf(c) || { name: 'an old champion', seasons: 0, titles: 0, best: 0 }; return { panel: { kind: 'paper', masthead: 'The Sports Pages', headline: `Remembering ${L.name}`, standfirst: `${L.seasons || 'Many'} season${L.seasons === 1 ? '' : 's'}, ${L.titles || 0} title${L.titles === 1 ? '' : 's'}, a best Level of ${L.best}.${L.academy ? ` The ${L.academy} still trains the next ones.` : ''}` } }; },
    choices: [{ id: 'read', label: 'Read it', fx: { mood: 1 } }],
  },
  {
    id: 'old-player-pundit', stage: 'national', hook: 'week', order: 61, scene: 'talk', set: 'studio', cast: ['legend', 'me'], title: 'A familiar face', kicker: 'The television studio',
    prep: (c) => { if (c.legend) c.cast = { ...(c.cast || {}), legend: c.legend }; },
    when: (c) => !!legendOf(c) && (legendOf(c).academy || (legendOf(c).bigTitles || 0) >= 1) && wos(c) === 12,
    lines: [
      ['legend', (t) => `I saw your match. You remind me of someone I used to know.`],
      ['legend', 'Hit the backhand earlier. Trust me on that one.'],
    ],
    choices: [{ id: 'thanks', label: '“Thank you. I will.”', fx: { mood: 2, rel: { who: 'legend', cause: 'warm-words' } } }],
  },
  {
    id: 'old-rivals-students', stage: 'pro', hook: 'match', order: 62, scene: 'talk', set: 'courts', cast: ['opp', 'me'], title: 'An old rival’s student', kicker: 'At the net',
    prep: (c, x) => { if (x.opponent) c.cast = { ...(c.cast || {}), opp: x.opponent }; },
    when: (c, f, x) => !!legendOf(c) && !!x?.opponent && (c.world.players[x.opponent]?.age || 99) <= 24 && (c.world.academies || []).length > 0,
    lines: [['opp', (t) => `My coach trained at the ${(t.career.world.academies || [])[0]?.name || 'old academy'}. They told me to watch out for you.`]],
    choices: [{ id: 'nod', label: '“Good. Let’s play.”', fx: { mood: 1 } }],
  },
];

for (const m of [...ACAD, ...OWNER, ...AGAIN]) if (m.stage !== 'retired') m.after = m.id !== 'old-self' && m.id !== 'old-player-pundit' && m.id !== 'old-rivals-students';
Story.register([...AGEING, ...RETIRE, ...ACAD, ...OWNER, ...AGAIN]);
export const END_IDS = [...AGEING, ...RETIRE, ...ACAD, ...OWNER, ...AGAIN].map((m) => m.id);
// re-exported for tests
export const _test = { freeAgents, askOf, signFor, shapeOf, named, nameOfId, list };
