// Story moments of rivals, press and the mind (design 2026-12-12 §9.21 rivals, §9.22 press and spotlight, §9.23 mind).
// The spotlight is the existing draw (hidden): it decides how often the press asks for you and how big the papers
// write. Rivals come from the relationships module (three meetings in half a season; the handshake and banter cards
// play here). Plain language; every choice changes something.
import { register } from '../story.js';
import * as Life from '../life-adapter.js';
import { usd, flag, setFlag, seen, isPro, clubWeeks, clubCast, castOf, nameOfId, first, Pro } from './pro-util.js';

const rivalsOf = (c) => (Life.peopleView(c)?.rivals || []).filter((r) => r.series);
const topRival = (c) => rivalsOf(c).sort((a, b) => b.met - a.met)[0] || null;
const reporter = (c) => castOf(c, 'reporter', 'reporter');
const ctxCard = (c, x) => (c.people?.cards || []).find((k) => k.id === x?.card) || null;
const cardOf = (c, kind) => (c.people?.cards || []).find((x) => x.kind === kind && x.choices?.length && x.expires >= c.week && !(c.pro?.cardsPlayed || []).includes(x.id)) || null;
// the net scenes are for your named rivals only (the paper made them a rivalry)
const rivalCard = (c, kind) => { const k = cardOf(c, kind); return k && (c.pro?.rivals || []).includes(k.personId) ? k : null; };
const play = (i) => (c, x, d, api) => { const k = ctxCard(c, x); const p = Pro.ensurePro(c); p.cardsPlayed = [...(p.cardsPlayed || []), k.id].slice(-40); return api.card(k.id, k.choices[i].id); };
const headline = (c, text, kind = 'you') => Pro.addHeadline(c, { text, kind });
const morale = (c) => Life.morale(c);

register([
  // ---------------------------------------------------------------- 9.21 rivals
  {
    id: 'rivalry-begins', stage: 'pro', hook: 'week', order: 46, repeat: 'any', scene: 'paper', set: 'home', cast: ['me'], title: 'A rivalry', kicker: 'The paper',
    when: (c) => isPro(c) && !!topRival(c) && !(c.pro?.rivals || []).includes(topRival(c).id),
    lines: [['me', (t) => `${topRival(t.career).name} again. That is ${topRival(t.career).met} meetings now.`]],
    extra: (c) => { const r = topRival(c); return { panel: { kind: 'paper', masthead: 'The Sports Pages', headline: `A rivalry is born: ${c.me.name} and ${r.name}`, standfirst: `Head to head: ${r.w}–${r.l}. Neither gives an inch.`, rows: [{ a: c.me.name, b: `${r.w} wins`, c: '' }, { a: r.name, b: `${r.l} wins`, c: '' }] } }; },
    choices: [{ id: 'read', label: 'Fold the paper', fx: { draw: 2 }, run: (c) => { const p = Pro.ensurePro(c); p.rivals = [...(p.rivals || []), topRival(c).id]; c.cast = { ...(c.cast || {}), rival: topRival(c).id }; return { ok: true }; } }],
  },
  {
    id: 'net-handshake', stage: 'pro', hook: 'week', order: 47, repeat: 4, scene: 'talk', set: 'stadium', cast: ['rival', 'me'], title: 'At the net', kicker: 'After the match',
    prep: (c, x) => { const k = rivalCard(c, 'handshake'); if (k) { x.card = k.id; c.cast = { ...(c.cast || {}), rival: k.personId }; } },
    when: (c) => isPro(c) && !!rivalCard(c, 'handshake'),
    lines: [['me', (t) => ctxCard(t.career, t.ctx)?.text || 'The net is waiting.']],
    choices: [0, 1, 2].map((i) => ({ id: `c${i}`, label: (t) => ctxCard(t.career, t.ctx)?.choices?.[i]?.text || '', when: (c, x) => !!ctxCard(c, x)?.choices?.[i], fx: {}, run: play(i) })),
  },
  {
    id: 'net-words', stage: 'pro', hook: 'week', order: 48, repeat: 5, scene: 'talk', set: 'stadium', cast: ['rival', 'me'], title: 'Words', kicker: 'At the net',
    prep: (c, x) => { const k = rivalCard(c, 'banter'); if (k) { x.card = k.id; c.cast = { ...(c.cast || {}), rival: k.personId }; } },
    when: (c) => isPro(c) && !!rivalCard(c, 'banter'),
    lines: [['rival', (t) => ctxCard(t.career, t.ctx)?.text || 'Lucky today.']],
    choices: [0, 1, 2].map((i) => ({ id: `c${i}`, label: (t) => ctxCard(t.career, t.ctx)?.choices?.[i]?.text || '', when: (c, x) => !!ctxCard(c, x)?.choices?.[i], fx: {}, run: play(i) })),
  },
  {
    id: 'press-barbs', stage: 'pro', hook: 'match', order: 50, repeat: 8, scene: 'press', set: 'press', cast: ['reporter', 'me'], title: 'The press', kicker: 'After the match', prep: (c) => reporter(c),
    when: (c, f) => isPro(c) && seen(c, 'open-press') && (c.pro?.rivals || []).includes(f.opponent),
    lines: [['reporter', (t) => `${nameOfId(t.career, t.ctx.opponent || t.career.cast?.rival)} said before the match that you are overrated. Your answer?`]],
    choices: [
      { id: 'fuel', label: '“The scoreboard answers for me.”', fx: { draw: 3 }, run: (c) => { headline(c, `${c.me.name} hits back at ${nameOfId(c, c.cast?.rival)}`); return { ok: true }; } },
      { id: 'calm', label: '“I respect every opponent.”', fx: { draw: 1, mood: 1 } },
    ],
  },
  {
    id: 'revenge', stage: 'pro', hook: 'match', order: 51, repeat: 'any', scene: 'ceremony', set: 'stadium', cast: ['me'], title: 'Revenge', kicker: 'The final point',
    when: (c, f) => isPro(c) && f.won && rivalsOf(c).some((r) => r.id === f.opponent && r.revengeNext === false && r.l > 0) && (c.pro?.rivals || []).includes(f.opponent) && c.stats.lossRun === 0 && c.pro?.lastRivalLoss === f.opponent,
    lines: [['me', (t) => `You lost to ${nameOfId(t.career, t.ctx.opponent)} last time. Not today.`]],
    choices: [{ id: 'yes', label: 'Clench a fist', fx: { mood: 4, draw: 2 }, run: (c) => { c.pro.lastRivalLoss = null; return { ok: true }; } }],
  },
  {
    id: 'the-series', stage: 'pro', hook: 'week', order: 49, repeat: 26, scene: 'paper', set: 'home', cast: ['me'], title: 'The series', kicker: 'The front page',
    when: (c) => isPro(c) && !!topRival(c) && topRival(c).met >= 6 && (c.pro?.rivals || []).includes(topRival(c).id),
    lines: [['me', 'Your rivalry is the story of the season.']],
    extra: (c) => { const r = topRival(c); return { panel: { kind: 'paper', masthead: 'The Sports Pages', headline: `${c.me.name} v ${r.name}: round ${r.met + 1}`, standfirst: `${r.w}–${r.l} in their meetings so far.` } }; },
    choices: [{ id: 'ok', label: 'Bring it on', fx: { draw: 2 } }],
  },
  {
    id: 'respect', stage: 'pro', hook: 'week', order: 50, scene: 'talk', set: 'restaurant', cast: ['rival', 'me'], title: 'Respect', kicker: 'After the season',
    prep: (c) => { const r = topRival(c); if (r) c.cast = { ...(c.cast || {}), rival: r.id }; },
    when: (c) => isPro(c) && c.me.age >= 30 && !!topRival(c) && topRival(c).met >= 10,
    lines: [['rival', 'Years of this. You made me better. Drink?']],
    choices: [
      { id: 'yes', label: '“You made me better too.”', fx: { mood: 3, rel: { who: 'rival', cause: 'warm-words' } } },
      { id: 'no', label: '“Next season, I win.”', fx: { mood: 1 } },
    ],
  },
  {
    id: 'show-off-returns', stage: 'pro', hook: 'week', order: 51, scene: 'talk', set: 'courts', cast: ['showoff', 'me'], title: 'An old face', kicker: 'At a tournament',
    prep: (c) => { if (c.cast?.showoff) return; if (c.cast?.mate2) c.cast.showoff = c.cast.mate2; },
    when: (c) => isPro(c) && clubWeeks(c) >= 30 && !!(c.cast?.showoff || c.cast?.mate2),
    lines: [['showoff', 'Well, well. The quiet one from the academy. I never thought you would make it.']],
    choices: [
      { id: 'smile', label: '“Neither did I. See you on court.”', fx: { mood: 2 } },
      { id: 'cold', label: 'Walk past', fx: { mood: 1 } },
    ],
  },

  // ---------------------------------------------------------------- 9.22 press and spotlight
  {
    id: 'open-press', stage: 'pro', scene: 'press', set: 'press', cast: ['reporter', 'me'], title: 'The mixed zone', kicker: 'After your first league match', opens: 'press', prep: (c) => reporter(c),
    lines: [
      ['reporter', 'First match for the club. How did it feel?'],
      ['reporter', 'What do you want from this season?'],
    ],
    choices: [
      { id: 'big', label: '“I want to be the best player in this league.”', fx: { draw: 4 }, run: (c) => { headline(c, `${c.me.name}: “I want to be the best in this league”`); return { ok: true }; } },
      { id: 'team', label: '“Whatever helps the team win.”', fx: { draw: 2, rel: { who: 'manager', cause: 'warm-words' } }, run: (c) => { headline(c, `New signing ${c.me.name} puts the team first`); return { ok: true }; } },
      { id: 'short', label: '“Good. Next question.”', fx: { draw: 1 } },
    ],
  },
  {
    id: 'press-conference', stage: 'pro', hook: 'week', order: 24, repeat: 5, scene: 'press', set: 'press', cast: ['reporter', 'me'], title: 'Press conference', kicker: (t) => `Before ${Pro.lineupView(t.career)?.opponent || 'the tie'}`, prep: (c) => reporter(c),
    when: (c) => isPro(c) && seen(c, 'open-press') && Pro.lineupView(c)?.big && Pro.lineupView(c)?.status === 'in' && (c.me.draw || 0) >= 20,
    lines: [
      ['reporter', (t) => `A big one against ${Pro.lineupView(t.career).opponent}. Are you favourites?`],
      ['reporter', 'And how is the body?'],
    ],
    choices: [
      { id: 'confident', label: '“We are ready. They should worry.”', fx: { draw: 2, mood: 1 }, run: (c) => { headline(c, `${c.me.name} confident before the big tie`); return { ok: true }; } },
      { id: 'careful', label: '“They are good. We respect them.”', fx: { draw: 1 } },
      { id: 'joke', label: 'Make them laugh', fx: { draw: 2, mood: 2 } },
    ],
  },
  {
    id: 'tough-question', stage: 'pro', hook: 'match', order: 52, repeat: 6, scene: 'press', set: 'press', cast: ['reporter', 'me'], title: 'A tough question', kicker: 'After the match', prep: (c) => reporter(c),
    when: (c, f) => isPro(c) && seen(c, 'open-press') && !f.won && f.type === 'league' && (c.me.draw || 0) >= 20,
    lines: [['reporter', 'That was a poor performance. Are you good enough for this level?']],
    choices: [
      { id: 'honest', label: '“Today, no. I will be next week.”', fx: { draw: 1, mood: 1 }, run: (c) => { headline(c, `${c.me.name} owns the defeat`); return { ok: true }; } },
      { id: 'deflect', label: '“Ask me after the season.”', fx: {} },
      { id: 'walk', label: 'Walk out', fx: { draw: 3, mood: -1 }, run: (c) => { headline(c, `${c.me.name} walks out of the press room`); return { ok: true }; } },
    ],
  },
  {
    id: 'headline', stage: 'pro', hook: 'week', order: 70, repeat: 4, scene: 'paper', set: 'home', cast: ['me'], title: 'The paper', kicker: 'This week', block: false,
    when: (c) => isPro(c) && seen(c, 'open-press') && (c.me.draw || 0) >= 25 && !!Pro.lastHeadline(c) && Pro.lastHeadline(c).week >= c.week - 2,
    lines: [['me', (t) => `You are in the paper: “${Pro.lastHeadline(t.career)?.text || 'A name to watch'}”.`]],
    extra: (c) => ({ panel: { kind: 'paper', masthead: 'The Sports Pages', headline: Pro.lastHeadline(c)?.text || 'A name to watch', standfirst: Pro.spotlightWords(c.me.draw || 0) === 'Hardly known' ? '' : `${c.me.name}: ${Pro.spotlightWords(c.me.draw || 0).toLowerCase()}.` } }),
    choices: [{ id: 'ok', label: 'Read it', fx: {} }],
  },
  {
    id: 'number-one', stage: 'pro', hook: 'week', order: 6, scene: 'ceremony', set: 'stadium', cast: ['me'], title: 'Number 1', kicker: 'The ranking',
    when: (c, f) => isPro(c) && f.tourRankSingles === 1,
    lines: [['me', 'The new ranking is out. Your name is at the top.']],
    extra: (c) => ({ panel: { kind: 'paper', masthead: 'The Sports Pages', headline: `${c.me.name} is world number 1`, standfirst: 'The top of the sport has a new name.' } }),
    choices: [{ id: 'yes', label: 'Look at it for a long time', fx: { mood: 8, draw: 10 }, next: ['pressure-one'] }],
  },
  {
    id: 'quiet-pro', stage: 'pro', hook: 'week', order: 71, scene: 'paper', set: 'home', cast: ['me'], title: 'One line', kicker: 'The results page', block: false,
    when: (c) => isPro(c) && clubWeeks(c) >= 30 && (c.me.draw || 0) < 20 && (c.stats.wins || 0) > (c.stats.losses || 0),
    lines: [['me', (t) => `One line in the results: “${t.career.me.name}, another win.” No headline. The money and the wins are the same.`]],
    choices: [{ id: 'ok', label: 'Good enough', fx: { mood: 1, flag: 'quiet-pro' } }],
  },
  {
    id: 'social-post', stage: 'pro', hook: 'week', order: 72, repeat: 8, scene: 'phone', set: 'home', cast: ['brand'], title: (t) => t.career.sponsorship?.deals?.[0]?.name || 'Your sponsor', kicker: 'A message', block: false, prep: (c) => castOf(c, 'brand', 'brand'),
    when: (c) => isPro(c) && seen(c, 'open-sponsors') && (c.sponsorship?.deals || []).some((d) => d.status === 'active') && c.week % 4 === 0,
    lines: [['brand', 'We need one post from you this week. Your choice which.']],
    choices: [
      { id: 'kit', label: 'A photo in the new kit', fx: { draw: 1 } },
      { id: 'training', label: 'A training clip', fx: { draw: 2 } },
      { id: 'fans', label: 'A thank-you to the fans', fx: { draw: 1, mood: 1 } },
    ],
  },
  {
    id: 'misquote', stage: 'pro', hook: 'week', order: 73, repeat: 30, scene: 'paper', set: 'home', cast: ['me'], title: 'A misquote', kicker: 'The paper',
    when: (c) => isPro(c) && seen(c, 'open-press') && (c.me.draw || 0) >= 35 && c.week % 17 === 9,
    lines: [['me', (t) => `The paper says you called your manager “past it”. You said nothing of the kind.`]],
    extra: (c) => ({ panel: { kind: 'paper', masthead: 'The Sports Pages', headline: `${c.me.name} questions the manager`, standfirst: 'Sources close to the player say…' } }),
    choices: [
      { id: 'clarify', label: 'Call the manager and explain', fx: { rel: { who: 'manager', cause: 'warm-words' } } },
      { id: 'leave', label: 'Leave it', fx: { rel: { who: 'manager', cause: 'cold-words' } } },
    ],
  },

  // ---------------------------------------------------------------- 9.23 the mind
  {
    id: 'open-mind', stage: 'pro', scene: 'talk', set: 'office', cast: ['psych', 'me'], title: 'The psychologist', kicker: 'A quiet office', opens: 'mind', prep: (c) => castOf(c, 'psych', 'psychologist'),
    lines: [
      ['psych', 'The club asked me to see you. Nothing is wrong with you. Everyone at this level has something to work on in their head.'],
      ['psych', 'What should we start with?'],
    ],
    choices: [
      { id: 'nerves', label: 'Nerves in close games', fx: { mood: 2 }, run: (c) => { const p = Pro.ensurePro(c); p.mindWork = 'nerves'; p.traits.nerves = Math.max(Pro.PRO.FLOOR, +(p.traits.nerves - 0.05).toFixed(2)); return { ok: true }; } },
      { id: 'focus', label: 'Staying focused for a whole match', fx: { mood: 2, readiness: 0.02 }, run: (c) => { Pro.ensurePro(c).mindWork = 'focus'; return { ok: true }; } },
      { id: 'confidence', label: 'Believing I belong here', fx: { mood: 4 }, run: (c, x, d, api) => { Pro.ensurePro(c).mindWork = 'confidence'; api.morale(5); return { ok: true }; } },
    ],
  },
  {
    id: 'pre-final-nerves', stage: 'pro', hook: 'week', order: 8, repeat: 'any', scene: 'session', set: 'office', cast: ['psych', 'me'], title: 'Breathe', kicker: 'Before the final', prep: (c) => castOf(c, 'psych', 'psychologist'),
    when: (c) => isPro(c) && seen(c, 'open-mind') && Pro.lineupView(c)?.stage === 'final' && Pro.lineupView(c)?.status === 'in',
    lines: [['psych', 'In for four. Hold for four. Out for six. Again. Feel your feet on the floor.']],
    choices: [{ id: 'breathe', label: 'Breathe with them', fx: { mood: 3 }, run: (c, x, d, api) => { api.stress(-8); return { ok: true }; } }],
  },
  {
    id: 'losing-run', stage: 'pro', hook: 'match', order: 53, repeat: 10, scene: 'talk', set: 'office', cast: ['clubcoach', 'me'], title: 'A bad run', kicker: 'After the match', prep: (c) => clubCast(c),
    when: (c) => isPro(c) && (c.stats.lossRun || 0) >= 4,
    lines: [['clubcoach', 'Four in a row. It happens to everyone. We go back to basics this week: simple patterns, nothing clever.']],
    choices: [
      { id: 'basics', label: 'Back to basics', fx: { mood: 1, readiness: 0.03 } },
      { id: 'rest', label: 'I need a few days off', fx: { mood: 2 }, run: (c, x, d, api) => { api.rest(0.15); return { ok: true }; } },
    ],
  },
  {
    id: 'burnout', stage: 'pro', hook: 'week', order: 9, repeat: 20, scene: 'talk', set: 'office', cast: ['psych', 'clubcoach'], title: 'Running on empty', kicker: 'A meeting', prep: (c) => { castOf(c, 'psych', 'psychologist'); clubCast(c); },
    when: (c) => isPro(c) && seen(c, 'open-mind') && (c.body?.fatigue || 0) > 0.7 && morale(c) < 40,
    lines: [
      ['psych', 'High load for weeks and your mood keeps falling. That is how burnout starts.'],
      ['clubcoach', 'Take a week off. Real off. Or we keep going and hope.'],
    ],
    choices: [
      { id: 'break', label: 'Take the week off', fx: { mood: 5 }, run: (c, x, d, api) => { api.rest(0.35); api.morale(8); return { ok: true }; } },
      { id: 'push', label: 'Push on', fx: { mood: -2 }, run: (c, x, d, api) => { api.risk(0.05); return { ok: true }; } },
    ],
  },
  {
    id: 'pressure-one', stage: 'pro', repeat: 'any', scene: 'talk', set: 'office', cast: ['psych', 'me'], title: 'At the top', kicker: 'A quiet office', prep: (c) => castOf(c, 'psych', 'psychologist'),
    lines: [['psych', 'Everyone wants to beat number 1 now. Every match is their final. How does that feel?']],
    choices: [
      { id: 'fine', label: '“Like a target on my back.”', fx: { mood: 1 }, run: (c, x, d, api) => { api.stress(4); return { ok: true }; } },
      { id: 'love', label: '“I love it.”', fx: { mood: 3 } },
    ],
  },
  {
    id: 'finding-joy', stage: 'pro', hook: 'match', order: 54, repeat: 20, scene: 'montage', set: 'courts', cast: ['me'], title: 'Joy', kicker: 'After the match',
    when: (c, f) => isPro(c) && f.won && (c.pro?.slump || 0) >= 4,
    lines: [['me', 'A clean win after weeks of grind. You remember why you started: the sound of a good shot.']],
    choices: [{ id: 'ok', label: 'Keep that feeling', fx: { mood: 6 }, run: (c) => { c.pro.slump = 0; return { ok: true }; } }],
  },
]);
export const pressMoments = true;
