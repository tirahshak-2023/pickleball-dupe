// Story moments of the body, sponsors and people (design 2026-12-12 §9.18 body, §9.19 sponsors, §9.20 friends, nights
// out, gifts, romance). The body is simulated from day one; the physio and the masseuse make it visible. Sponsor
// obligations are real days in your week. The relationships module's own cards (sparks, couples, break-ups, team
// dinners, mentoring) play here as scenes. Plain language; every choice changes something.
import { register } from '../story.js';
import * as Life from '../life-adapter.js';
import { sponsorOffer } from '../sponsors.js';
import { agentPerks } from '../agents.js';
import { usd, flag, setFlag, seen, season, isPro, clubWeeks, clubCast, mateCast, castOf, nameOfId, first, Pro } from './pro-util.js';
// a brand's business in plain words, for the sponsor's sheet
const SELLS = { paddles: 'paddles', footwear: 'court shoes', apparel: 'sportswear', drinks: 'sports drinks', nutrition: 'sports food', eyewear: 'sports glasses', watches: 'watches', finance: 'a bank', travel: 'an airline', telecom: 'phones and data' };

const injuries = (c) => Life.injuriesOf(c) || [];
const activeInjury = (c) => injuries(c).find((i) => i.stage < 4) || null;
const fatigue = (c) => c.body?.fatigue || 0;
const deals = (c) => c.sponsorship?.deals?.filter((d) => d.status === 'active') || [];
const obToday = (c, f) => Pro.obligationsThisWeek(c).find((o) => o.day === f.lastDay && o.status === 'booked');
// the relationships module's open cards, by kind
const cardOf = (c, kind) => (c.people?.cards || []).find((x) => x.kind === kind && x.choices?.length && x.expires >= c.week && !(c.pro?.cardsPlayed || []).includes(x.id)) || null;
const ctxCard = (c, x) => (c.people?.cards || []).find((k) => k.id === x?.card) || null;
const personCast = (role) => (c, x) => { const k = ctxCard(c, x); if (k?.personId) c.cast = { ...(c.cast || {}), [role]: k.personId }; };
const cardChoices = (n = 3) => Array.from({ length: n }, (_, i) => ({
  id: `c${i}`, label: (t) => ctxCard(t.career, t.ctx)?.choices?.[i]?.text || '', when: (c, x) => !!ctxCard(c, x)?.choices?.[i],
  fx: {}, run: (c, x, d, api) => { const k = ctxCard(c, x); const p = Pro.ensurePro(c); p.cardsPlayed = [...(p.cardsPlayed || []), k.id].slice(-40); return api.card(k.id, k.choices[i].id); },
}));
// a moment for a relationships card: queued at the week's start when the card is open
const cardMoment = (id, kind, o) => ({
  id, stage: 'pro', hook: 'week', order: 45, repeat: 'any', cast: [o.role || 'person', 'me'], ...o,
  when: (c) => isPro(c) && (o.needs ? seen(c, o.needs) : true) && !!cardOf(c, kind) && !c.moments.q.some((q) => q.id === id),
  prep: (c, x) => { const k = cardOf(c, kind); if (k) { x.card = k.id; if (k.personId) c.cast = { ...(c.cast || {}), [o.role || 'person']: k.personId }; } },
  choices: cardChoices(3),
});

register([
  // ---------------------------------------------------------------- 9.18 body: physio, masseuse, injuries
  {
    id: 'open-body', stage: 'pro', scene: 'session', set: 'physio', cast: ['physio', 'me'], title: 'The physio’s check', kicker: 'The physio room', opens: 'body', prep: (c) => clubCast(c),
    lines: [
      ['physio', 'Bend forward. Now hop on one leg, ten times. Squeeze this as hard as you can.'],
      ['physio', (t) => { const i = activeInjury(t.career); return i ? `Your ${i.region} is not right: ${i.dx || 'it needs managing'}. We work around it.` : 'Good. A few tight spots, nothing worrying.'; }],
      ['physio', 'From now on I see your body every week. You will see it too.'],
    ],
    extra: (c) => { const b = Life.bodyView(c); return { panel: { kind: 'checklist', title: 'Body check', rows: [{ label: 'Bend', value: b.attributes?.speed === 'weak' ? 'Stiff' : 'Good' }, { label: 'Hop, ten each leg', value: activeInjury(c)?.region === 'ankle' || activeInjury(c)?.region === 'knee' ? 'Sore' : 'Good' }, { label: 'Grip', value: activeInjury(c)?.region === 'elbow' || activeInjury(c)?.region === 'wrist' ? 'Weak' : 'Strong' }, { label: 'Freshness', value: b.freshness }, { label: 'Fitness', value: b.fitness }] } }; },
    choices: [{ id: 'ok', label: 'Thanks', fx: { mood: 1, rel: { who: 'physio', cause: 'warm-words' } } }],
  },
  {
    id: 'pre-match-check', stage: 'pro', hook: 'week', order: 19, repeat: 3, scene: 'talk', set: 'physio', cast: ['physio', 'me'], title: 'Before the tie', kicker: 'The physio room', prep: (c) => clubCast(c),
    when: (c) => isPro(c) && seen(c, 'open-body') && Pro.lineupView(c)?.status === 'in' && (fatigue(c) > 0.55 || !!activeInjury(c)),
    lines: [['physio', (t) => (activeInjury(t.career) ? `The ${activeInjury(t.career).region} again. How does it feel, honestly?` : 'You look tired. How do the legs feel?')]],
    choices: [
      { id: 'honest', label: 'Honestly, not great', fx: { rel: { who: 'physio', cause: 'warm-words' } }, then: [['physio', 'Then I write “restricted”. The manager decides.']], run: (c, x, d, api) => { api.rest(0.05); return { ok: true }; } },
      { id: 'fine', label: 'I am fine', fx: {}, run: (c, x, d, api) => { api.risk(0.03); return { ok: true }; } },
    ],
  },
  {
    id: 'first-massage', stage: 'pro', hook: 'match', order: 40, scene: 'session', set: 'physio', cast: ['masseuse', 'me'], title: 'The masseuse', kicker: 'After the match', prep: (c) => castOf(c, 'masseuse', 'masseuse'),
    when: (c, f) => isPro(c) && f.type === 'league' && seen(c, 'open-body'),
    lines: [
      ['masseuse', 'On the table. Face down. This will hurt a little, then a lot less.'],
      ['me', 'Twenty minutes later your calves feel like someone else’s.'],
      ['masseuse', 'After every match. The club pays.'],
    ],
    choices: [{ id: 'ok', label: '“See you after the next one.”', fx: { flag: 'masseuse', mood: 2 }, run: (c, x, d, api) => { api.rest(0.08); return { ok: true }; } }],
  },
  {
    id: 'niggle', stage: 'pro', hook: 'week', order: 18, repeat: 6, scene: 'talk', set: 'physio', cast: ['physio', 'me'], title: 'A niggle', kicker: 'The physio room', prep: (c) => clubCast(c),
    when: (c) => isPro(c) && seen(c, 'open-body') && fatigue(c) > 0.62 && !activeInjury(c),
    lines: [['physio', 'Your calf is tight, the kind that turns into a tear if we ignore it.']],
    choices: [
      { id: 'rest', label: 'Rest two days', fx: { rel: { who: 'physio', cause: 'warm-words' } }, run: (c, x, d, api) => { api.rest(0.15); return { ok: true }; } },
      { id: 'manage', label: 'Train light and tape it', fx: {}, run: (c, x, d, api) => { api.rest(0.06); api.risk(0.02); return { ok: true }; } },
      { id: 'ignore', label: 'It is fine', fx: {}, run: (c, x, d, api) => { api.risk(0.08); return { ok: true }; } },
    ],
  },
  {
    id: 'injury-plan', stage: 'pro', hook: 'week', order: 3, repeat: 'any', scene: 'meeting', set: 'physio', cast: ['physio', 'me'], title: 'The diagnosis', kicker: 'The physio room', prep: (c) => clubCast(c),
    when: (c) => isPro(c) && seen(c, 'open-body') && !!activeInjury(c) && c.pro?.injurySeen !== activeInjury(c).id,
    lines: [
      ['physio', (t) => { const i = activeInjury(t.career); return i ? `${i.dx || `A ${i.grade} ${i.region} injury`}.` : 'Nothing is torn. We keep it that way.'; }],
      ['physio', 'The plan: protect it, load it slowly, then back to court. We do not skip steps.'],
    ],
    extra: (c) => { const i = activeInjury(c); return { panel: { kind: 'checklist', title: 'Return plan', rows: ['Protect', 'Load', 'Court', 'Full'].map((s, k) => ({ label: `${k + 1}. ${s}`, value: k < (i?.stage || 0) ? 'Done' : k === (i?.stage || 0) ? 'Now' : '' })) } }; },
    choices: [
      { id: 'agree', label: 'Agree the plan', fx: { rel: { who: 'physio', cause: 'warm-words' } }, run: (c) => { Pro.ensurePro(c).injurySeen = activeInjury(c).id; return { ok: true }; } },
      { id: 'rush', label: 'Can we go faster?', fx: {}, run: (c) => { Pro.ensurePro(c).injurySeen = activeInjury(c).id; return { ok: true, next: ['rushing-back'] }; } },
    ],
  },
  {
    id: 'rushing-back', stage: 'pro', repeat: 'any', scene: 'talk', set: 'physio', cast: ['physio', 'me'], title: 'Too soon', kicker: 'The physio room', prep: (c) => clubCast(c),
    lines: [['physio', 'We can. And the chance of doing it again doubles. Your body, your choice.']],
    choices: [
      { id: 'wait', label: 'Then we wait', fx: { rel: { who: 'physio', cause: 'warm-words' } } },
      { id: 'push', label: 'Push it', fx: { mood: 1 }, run: (c, x, d, api) => { api.risk(0.1); return { ok: true }; } },
    ],
  },
  {
    id: 'rehab', stage: 'pro', hook: 'week', order: 30, repeat: 6, scene: 'session', set: 'physio', cast: ['physio', 'me'], title: 'Rehab', kicker: 'The physio room', prep: (c) => clubCast(c),
    when: (c) => isPro(c) && seen(c, 'injury-plan') && activeInjury(c)?.stage >= 1 && activeInjury(c).stage < 4,
    lines: [['physio', 'Band work. Slow. Three sets of fifteen. Do not cheat the last five.']],
    choices: [
      { id: 'all', label: 'Do every rep', fx: { readiness: 0.02 }, run: (c, x, d, api) => { api.risk(-0.03); return { ok: true }; } },
      { id: 'half', label: 'Do most of them', fx: {} },
    ],
  },
  {
    id: 'return-match', stage: 'pro', hook: 'match', order: 20, repeat: 'any', scene: 'ceremony', set: 'stadium', cast: ['mate', 'me'], title: 'Back', kicker: 'Your first match back', prep: (c, x) => mateCast(c, x),
    when: (c) => isPro(c) && !!c.pro?.injurySeen && !activeInjury(c) && c.pro.returned !== c.pro.injurySeen,
    lines: [['mate', 'Welcome back. We missed you.']],
    choices: [{ id: 'ok', label: '“Good to be back.”', fx: { mood: 4 }, run: (c) => { c.pro.returned = c.pro.injurySeen; return { ok: true }; } }],
  },
  {
    id: 'ice-bath', stage: 'pro', hook: 'day', order: 40, repeat: 8, scene: 'session', set: 'physio', cast: ['physio', 'me'], title: 'Ice bath', kicker: 'After strength work', prep: (c) => clubCast(c),
    when: (c, f) => isPro(c) && seen(c, 'open-body') && ['strength', 'train-hard', 'gym'].includes(c.wk?.plan?.days?.[f.lastDay]?.day),
    lines: [['physio', 'In. Up to the waist. Eight minutes. Breathe out slowly.']],
    choices: [
      { id: 'in', label: 'Get in', fx: { mood: -1 }, run: (c, x, d, api) => { api.rest(0.07); return { ok: true }; } },
      { id: 'skip', label: 'Not today', fx: {} },
    ],
  },
  {
    id: 'body-failing', stage: 'pro', hook: 'week', order: 4, repeat: 30, scene: 'talk', set: 'physio', cast: ['physio', 'doctor'], title: 'A warning', kicker: 'The physio room', prep: (c) => { clubCast(c); castOf(c, 'doctor', 'doctor'); },
    when: (c) => isPro(c) && c.unlocks?.got?.body !== undefined && injuries(c).filter((i) => i.grade === 'severe').length >= 3,
    lines: [
      ['doctor', 'Three serious injuries. Your body is telling you something.'],
      ['physio', 'Change how you train, how you rest, everything. Or the next one may end it.'],
    ],
    choices: [
      { id: 'change', label: 'Change everything', fx: { flag: 'body-care' }, run: (c, x, d, api) => { api.rest(0.2); api.risk(-0.1); return { ok: true }; } },
      { id: 'carry', label: 'Carry on', fx: {}, run: (c, x, d, api) => { api.risk(0.08); return { ok: true }; } },
    ],
  },
  {
    id: 'ageing', stage: 'pro', hook: 'week', order: 62, scene: 'talk', set: 'physio', cast: ['physio', 'me'], title: 'Getting older', kicker: 'The physio room', prep: (c) => clubCast(c),
    when: (c) => isPro(c) && seen(c, 'open-body') && c.me.age >= 31,
    lines: [['physio', 'You recover more slowly than three years ago. Less volume, more quality. Recovery days are training days now.']],
    choices: [
      { id: 'adapt', label: 'Adapt the training', fx: { flag: 'adapted' }, run: (c, x, d, api) => { api.rest(0.05); return { ok: true }; } },
      { id: 'no', label: 'I feel the same as ever', fx: { mood: 1 } },
    ],
  },

  // ---------------------------------------------------------------- 9.19 sponsors
  {
    id: 'open-sponsors', stage: 'pro', scene: 'meeting', set: 'boardroom', cast: ['brand', 'me'], title: 'A brand', kicker: 'Through your agent', opens: 'sponsors', prep: (c, x) => { castOf(c, 'brand', 'brand'); if (!x.offer) { const o = sponsorCard(c); if (o) x.offer = o; } },
    lines: [
      ['brand', (t) => `We are ${t.ctx.offer?.name || 'a sports brand'}. We would like you to wear our ${t.ctx.offer?.category || 'kit'}.`],
      ['brand', 'Read the sheet. The days you owe us go straight into your week.'],
    ],
    extra: (c, x) => offerSheet(x.offer),
    choices: [
      { id: 'accept', label: 'Sign', when: (c, x) => !!x.offer, fx: { mood: 2, draw: 2 }, run: (c, x, d, api) => api.sponsor(x.offer) },
      { id: 'counter', label: 'Ask for fewer days', when: (c, x) => !!x.offer, fx: {}, run: (c, x, d, api) => api.sponsor({ ...x.offer, appearances: Math.max(1, x.offer.appearances - 1), value: Math.round(x.offer.value * 0.88) }) },
      { id: 'decline', label: 'Not this one', fx: {} },
    ],
  },
  {
    id: 'brand-offer', stage: 'pro', hook: 'week', order: 26, repeat: 10, scene: 'meeting', set: 'boardroom', cast: ['brand', 'me'], title: 'Another brand', kicker: 'Through your agent', prep: (c, x) => { castOf(c, 'brand2', 'brand'); c.cast.brand = c.cast.brand2; const o = sponsorCard(c, false); if (o) x.offer = o; },
    when: (c) => isPro(c) && seen(c, 'open-sponsors') && deals(c).length < 3 && (c.me.draw || 0) >= 30 && c.week % 7 === 2 && !!sponsorCard(c, false),
    lines: [['brand', (t) => `We are ${t.ctx.offer?.name || 'a brand'}. Here is what we offer.`]],
    extra: (c, x) => offerSheet(x.offer),
    choices: [
      { id: 'accept', label: 'Sign', when: (c, x) => !!x.offer, fx: { mood: 1, draw: 1 }, run: (c, x, d, api) => api.sponsor(x.offer) },
      { id: 'decline', label: 'Not now', fx: {} },
    ],
  },
  {
    id: 'shoot-day', stage: 'pro', hook: 'day', order: 10, repeat: 'any', scene: 'session', set: 'studio', cast: ['brand', 'me'], title: 'A shoot', kicker: (t) => t.ctx.brand || 'Sponsor day', prep: (c, x) => { castOf(c, 'brand', 'brand'); const o = Pro.obligationsThisWeek(c).find((k) => k.status === 'booked' && k.kind === 'shoot'); if (o) x.brand = o.brand; },
    when: (c, f) => isPro(c) && obToday(c, f)?.kind === 'shoot',
    lines: [
      ['brand', 'Chin up. Paddle across the chest. Now look like you just won a final.'],
      ['me', 'Two hundred photos later, they have the one they wanted.'],
    ],
    choices: [
      { id: 'pro', label: 'Smile for one more', fx: { draw: 1, mood: 1 } },
      { id: 'done', label: '“Are we finished?”', fx: {} },
    ],
  },
  {
    id: 'appearance', stage: 'pro', hook: 'day', order: 10, repeat: 'any', scene: 'visit', set: 'shop', cast: ['fan', 'me'], title: 'An appearance', kicker: (t) => t.ctx.brand || 'Sponsor day', prep: (c, x) => { castOf(c, 'fan', 'fan'); const o = Pro.obligationsThisWeek(c).find((k) => k.status === 'booked' && k.kind === 'appearance'); if (o) x.brand = o.brand; },
    when: (c, f) => isPro(c) && obToday(c, f)?.kind === 'appearance',
    lines: [
      ['fan', 'Can you sign my paddle? I watched your match on Saturday.'],
      ['me', 'A queue out of the door. Two hours of names and photos.'],
    ],
    choices: [
      { id: 'all', label: 'Sign for everyone in the queue', fx: { draw: 2, mood: 1 }, run: (c, x, d, api) => { api.tired(0.03); return { ok: true }; } },
      { id: 'time', label: 'Leave on time', fx: { draw: 1 } },
    ],
  },
  {
    id: 'missed-obligation', stage: 'pro', repeat: 'any', scene: 'phone', set: 'home', cast: ['brand'], title: (t) => t.ctx.brand || 'Your sponsor', kicker: 'Calling', prep: (c) => castOf(c, 'brand', 'brand'),
    lines: [['brand', (t) => `You were booked for a ${t.ctx.kind === 'shoot' ? 'shoot' : 'store appearance'} this week, and you did not come. That is in your contract.`]],
    choices: [
      { id: 'sorry', label: 'Apologise and promise the next one', fx: { mood: -1 } },
      { id: 'argue', label: '“Training comes first.”', fx: { mood: 1 }, run: (c, x) => { const d = deals(c).find((k) => k.id === x.deal); if (d) d.warnings++; return { ok: true }; } },
    ],
  },
  {
    id: 'clashing-brands', stage: 'pro', hook: 'week', order: 27, repeat: 26, scene: 'meeting', set: 'boardroom', cast: ['brand', 'me'], title: 'A rival brand', kicker: 'Through your agent', prep: (c) => castOf(c, 'brand', 'brand'),
    when: (c) => isPro(c) && deals(c).length >= 1 && (c.me.draw || 0) >= 45 && c.week % 13 === 6,
    lines: [['brand', (t) => `We know you wear ${deals(t.career)[0]?.name || 'another brand'}. We pay forty percent more, if you switch.`]],
    choices: [
      { id: 'switch', label: 'Switch (the break clause costs a warning)', fx: { draw: -1 }, run: (c, x, d, api) => { const old = deals(c)[0]; if (!old) return { ok: true }; old.status = 'ended'; c.sponsorship.deals = c.sponsorship.deals.filter((k) => k !== old); api.earn(Math.round(old.value * 0.15), 'Switching brands'); return { ok: true }; } },
      { id: 'loyal', label: 'Stay loyal', fx: { mood: 1 } },
    ],
  },
  {
    id: 'signature-paddle', stage: 'pro', hook: 'week', order: 28, scene: 'ceremony', set: 'studio', cast: ['brand', 'me'], title: 'Your own paddle', kicker: 'The studio', prep: (c) => castOf(c, 'brand', 'brand'),
    when: (c) => isPro(c) && deals(c).length >= 1 && (c.me.draw || 0) >= 70,
    lines: [['brand', 'Your name on a paddle, sold in shops around the world. Choose the design.']],
    choices: [
      { id: 'bold', label: 'Bold: your colours, big letters', fx: { draw: 4, flag: 'signature-bold' }, run: (c, x, d, api) => { api.earn(15000, 'Signature paddle'); return { ok: true }; } },
      { id: 'clean', label: 'Clean: black and white', fx: { draw: 3, flag: 'signature-clean' }, run: (c, x, d, api) => { api.earn(15000, 'Signature paddle'); return { ok: true }; } },
    ],
  },

  // ---------------------------------------------------------------- 9.20 people
  {
    id: 'open-relationships', stage: 'pro', scene: 'phone', set: 'home', cast: ['mate'], title: (t) => nameOfId(t.career, t.career.cast?.mate), kicker: 'A message', opens: 'relationships', prep: (c, x) => mateCast(c, x),
    lines: [['mate', 'A few of us are getting food after training on Thursday. Coming?']],
    choices: [
      { id: 'go', label: 'Go', fx: { mood: 3, rel: { who: 'mate', cause: 'warm-words' } } },
      { id: 'no', label: 'Not tonight', fx: {} },
    ],
  },
  {
    id: 'open-nightlife', stage: 'pro', scene: 'talk', set: 'restaurant', cast: ['mate', 'me'], title: 'A night out', kicker: 'In town', opens: 'nightlife', prep: (c, x) => mateCast(c, x),
    lines: [['mate', 'What are you drinking? First round is mine.']],
    choices: [
      { id: 'water', label: 'Sparkling water', fx: { mood: 1, rel: { who: 'mate', cause: 'warm-words' } } },
      { id: 'one', label: 'One drink, then water', fx: { mood: 2, rel: { who: 'mate', cause: 'warm-words' } } },
      { id: 'many', label: 'Keep them coming', fx: { mood: 3 }, then: [['me', 'Over two drinks: tomorrow’s session will feel it.']], run: (c, x, d, api) => { api.tired(0.12); return { ok: true }; } },
    ],
  },
  {
    id: 'coffee', stage: 'pro', hook: 'week', order: 64, repeat: 8, scene: 'talk', set: 'restaurant', cast: ['friend', 'me'], title: 'Coffee', kicker: 'A café', block: true,
    prep: (c) => { const f = Life.friendsOf(c)[0]; if (f) c.cast = { ...(c.cast || {}), friend: f.id }; },
    when: (c) => isPro(c) && seen(c, 'open-relationships') && Life.friendsOf(c).length >= 1 && c.week % 5 === 1,
    lines: [['friend', 'So. How are you, really?']],
    choices: [
      { id: 'training', label: 'Talk about training', fx: { rel: { who: 'friend', cause: 'warm-words' } } },
      { id: 'life', label: 'Talk about life', fx: { mood: 2, rel: { who: 'friend', cause: 'warm-words' } } },
      { id: 'them', label: 'Ask about them', fx: { mood: 1, rel: { who: 'friend', cause: 'warm-words' } }, then: [['friend', 'Nobody asks me that. Thanks.']] },
    ],
  },
  {
    id: 'friend-needs', stage: 'pro', hook: 'week', order: 65, repeat: 12, scene: 'phone', set: 'home', cast: ['friend'], title: (t) => nameOfId(t.career, t.career.cast?.friend), kicker: 'Calling',
    prep: (c) => { const f = Life.friendsOf(c)[1] || Life.friendsOf(c)[0]; if (f) c.cast = { ...(c.cast || {}), friend: f.id }; },
    when: (c) => isPro(c) && Life.friendsOf(c).length >= 1 && c.week % 9 === 7,
    lines: [['friend', 'I am moving flat on Saturday and two people let me down. Can you help?']],
    choices: [
      { id: 'go', label: 'I will be there', fx: { rel: { who: 'friend', cause: 'warm-words' }, mood: 1 }, run: (c, x, d, api) => { api.tired(0.06); return { ok: true }; } },
      { id: 'no', label: 'I cannot, I have training', fx: { rel: { who: 'friend', cause: 'cold-words' } } },
    ],
  },
  {
    id: 'open-gifts', stage: 'pro', scene: 'shop', set: 'shop', cast: ['me'], title: 'A birthday', kicker: 'The gift shop', opens: 'gifts', prep: (c, x) => mateCast(c, x),
    lines: [['me', (t) => `It is ${nameOfId(t.career, t.career.cast?.mate)}’s birthday on Friday. Something small, something they will remember.`]],
    extra: (c) => ({ wallet: giftList(c).map((g) => ({ label: g.name, value: g.cost ? usd(g.cost) : 'free' })) }),
    choices: [0, 1, 2].map((k) => ({ id: `g${k}`, label: (t) => { const g = giftList(t.career)[k]; return g ? `${g.name} (${g.cost ? usd(g.cost) : 'free'})` : ''; }, when: (c) => !!giftList(c)[k] && c.money >= giftList(c)[k].cost, fx: {}, run: (c, x, d, api) => giveTo(c, api, giftList(c)[k], c.cast.mate) })),
  },
  {
    id: 'handing-over', stage: 'pro', repeat: 'any', scene: 'talk', set: 'changing', cast: ['mate', 'me'], title: 'Happy birthday', kicker: 'The locker room',
    lines: [['mate', (t) => `For me? ${t.ctx.gift ? `A ${t.ctx.gift.toLowerCase()}!` : ''} You remembered.`]],
    choices: [{ id: 'ok', label: '“Happy birthday.”', fx: { mood: 2 }, run: (c) => { Pro.ensurePro(c).giftMemory = { id: c.cast.mate, gift: c.moments.q.find((q) => q.id === 'handing-over')?.ctx?.gift, week: c.week }; return { ok: true }; } }],
  },
  {
    id: 'gift-remembered', stage: 'pro', hook: 'week', order: 66, scene: 'talk', set: 'courts', cast: ['mate', 'me'], title: 'Remembered', kicker: 'After training',
    prep: (c) => { const g = c.pro?.giftMemory; if (g) c.cast = { ...(c.cast || {}), mate: g.id }; },
    when: (c) => isPro(c) && !!c.pro?.giftMemory && c.week - c.pro.giftMemory.week >= 10,
    lines: [['mate', (t) => `I still have the ${String(t.career.pro?.giftMemory?.gift || 'present').toLowerCase()} you gave me. Brings luck, I think.`]],
    choices: [{ id: 'ok', label: 'Smile', fx: { mood: 2, rel: { who: 'mate', cause: 'warm-words' } } }],
  },
  {
    id: 'old-friend', stage: 'pro', hook: 'week', order: 67, scene: 'phone', set: 'home', cast: ['oldmate'], title: (t) => nameOfId(t.career, t.career.cast?.oldmate), kicker: 'A message', block: false,
    prep: (c) => { if (c.cast?.mate1) c.cast.oldmate = c.cast.mate1; },
    when: (c) => isPro(c) && clubWeeks(c) >= 20 && !!c.cast?.mate1,
    lines: [['oldmate', 'Remember me? The academy, the early sessions. I watch your matches. Coffee some time?']],
    choices: [
      { id: 'yes', label: '“Of course. Next week?”', fx: { mood: 2, rel: { who: 'oldmate', cause: 'warm-words' } } },
      { id: 'later', label: 'Leave it for now', fx: {} },
    ],
  },
  cardMoment('romance-answer', 'spark', { role: 'person', scene: 'talk', set: 'restaurant', title: (t) => nameOfId(t.career, t.career.cast?.person), kicker: 'After training', lines: [['person', (t) => ctxCard(t.career, t.ctx)?.text || 'We have been spending a lot of time together.']] }),
  cardMoment('time-together', 'sign', { role: 'person', scene: 'talk', set: 'courts', title: (t) => nameOfId(t.career, t.career.cast?.person), kicker: 'At the club', lines: [['me', (t) => ctxCard(t.career, t.ctx)?.text || '']] }),
  cardMoment('dates', 'couple', { role: 'person', scene: 'talk', set: 'restaurant', title: 'Together', kicker: 'Dinner', lines: [['person', (t) => ctxCard(t.career, t.ctx)?.text || '']] }),
  cardMoment('rough-patch', 'break-up', { role: 'person', scene: 'talk', set: 'home', title: 'A hard talk', kicker: 'At home', lines: [['person', (t) => ctxCard(t.career, t.ctx)?.text || '']] }),
  cardMoment('team-dinner', 'team-dinner', { role: 'mate', scene: 'phone', set: 'home', title: 'Team dinner', kicker: 'The squad chat', block: false, prep: (c, x) => { const k = cardOf(c, 'team-dinner'); if (k) x.card = k.id; mateCast(c, x); }, lines: [['mate', 'The squad is going out for dinner this week. Coming?']] }),
  cardMoment('mentoring', 'mentoring', { role: 'person', scene: 'talk', set: 'courts', title: 'A young player', kicker: 'After training', lines: [['person', (t) => ctxCard(t.career, t.ctx)?.text || '']] }),
  cardMoment('falling-out', 'relationship', { role: 'person', scene: 'talk', set: 'changing', title: (t) => nameOfId(t.career, t.career.cast?.person), kicker: 'The locker room', lines: [['person', (t) => ctxCard(t.career, t.ctx)?.text || '']] }),
  {
    id: 'break-up-hurts', stage: 'pro', hook: 'week', order: 44, repeat: 20, scene: 'talk', set: 'home', cast: ['friend', 'me'], title: 'The way back', kicker: 'At home',
    prep: (c) => { const f = Life.friendsOf(c)[0]; if (f) c.cast = { ...(c.cast || {}), friend: f.id }; },
    when: (c) => isPro(c) && (c.body?.mind?.heartbreak || 0) > 20 && Life.friendsOf(c).length >= 1,
    lines: [['friend', 'You look terrible. Come on, small steps: a walk, a session, a proper meal. One a day.']],
    choices: [
      { id: 'steps', label: 'One step a day', fx: { mood: 4 }, run: (c, x, d, api) => { api.morale(4); return { ok: true }; } },
      { id: 'alone', label: 'I need to be alone for a bit', fx: { mood: -1 } },
    ],
  },
  {
    id: 'family-big-day', stage: 'pro', hook: 'week', order: 7, repeat: 20, scene: 'phone', set: 'home', cast: ['family'], title: 'Home', kicker: 'Calling',
    when: (c) => isPro(c) && Pro.lineupView(c)?.stage === 'final' && Pro.lineupView(c)?.status === 'in',
    lines: [['family', 'We have tickets. We will be in the crowd for the final, the loud ones near the front.']],
    choices: [{ id: 'yes', label: '“I will look for you.”', fx: { mood: 4, rel: { who: 'family', cause: 'proud' } } }],
  },
  {
    id: 'fans', stage: 'pro', hook: 'week', order: 68, repeat: 12, scene: 'visit', set: 'stadium', cast: ['fan', 'me'], title: 'Fans', kicker: 'After the tie', prep: (c) => castOf(c, 'fan', 'fan'),
    when: (c) => isPro(c) && (c.me.draw || 0) >= 45 && c.week % 6 === 3,
    lines: [['fan', 'Over here! Can I have a photo? My daughter has your poster on her wall.']],
    choices: [
      { id: 'stay', label: 'Stay and sign until the last one', fx: { draw: 2, mood: 2 } },
      { id: 'few', label: 'A few, then the bus', fx: { draw: 1 } },
    ],
  },
  {
    id: 'say-no', stage: 'pro', hook: 'week', order: 69, repeat: 10, scene: 'phone', set: 'home', cast: ['friend'], title: (t) => nameOfId(t.career, t.career.cast?.friend), kicker: 'A message',
    prep: (c) => { const f = Life.friendsOf(c)[0]; if (f) c.cast = { ...(c.cast || {}), friend: f.id }; },
    when: (c) => isPro(c) && seen(c, 'open-nightlife') && Life.friendsOf(c).length >= 1 && Pro.lineupView(c)?.big && Pro.lineupView(c)?.status === 'in',
    lines: [['friend', 'Party at mine on Friday. Everyone is coming. You too, right?']],
    choices: [
      { id: 'no', label: '“Big match Saturday. Next time.”', fx: { rel: { who: 'friend', cause: 'cold-words' } }, run: (c, x, d, api) => { api.rest(0.04); return { ok: true }; } },
      { id: 'yes', label: '“For an hour.”', fx: { mood: 2 }, run: (c, x, d, api) => { api.tired(0.06); return { ok: true }; } },
    ],
  },
]);

// A sponsor offer from the existing sponsors module (the same one the old flow used), for the meeting's sheet.
function sponsorCard(c, lead = true) {
  const perks = agentPerks(c, season(c));
  return sponsorOffer(c, { agentTier: perks.tier, lead, advertising: perks.advertising })?.data || null;
}
function offerSheet(o) {
  if (!o) return { wallet: [{ label: 'Offer', value: 'None this week' }] };
  return { wallet: [
    { label: 'Brand', value: o.name }, { label: 'What they sell', value: SELLS[o.category] || o.category }, { label: 'For the season', value: usd(o.value) },
    { label: 'Days you owe', value: `${o.appearances} (shoots and appearances, booked into your week)` },
    { label: 'Results clause', value: `Reach the ${({ QF: 'quarter-finals', SF: 'semi-finals', F: 'final' })[o.stage] || o.stage} of two opens: +25%` },
  ] };
}
// birthday presents: the first two are the world's own gifts (a friend remembers them), the book is a small thing
const BIRTHDAY = [{ id: 'book', name: 'A book they talked about', cost: 30 }, { id: 'flowers', name: 'Flowers', cost: 60 }, { id: 'signed-paddle', name: 'Your signed paddle', cost: 0 }];
const giftList = () => BIRTHDAY;
function giveTo(c, api, g, personId) {
  const r = g.id !== 'book' ? api.gift(g.id, personId) : { ok: false };
  if (!r || r.ok === false) { if (g.cost) api.spendUpTo(g.cost, g.name); api.rel(personId, 'gift'); }
  return { ok: true, ctx: { gift: g.name }, next: ['handing-over'] };
}
export const proLifeMoments = true;
