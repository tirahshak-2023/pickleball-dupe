// Story moments of the Student stage (design 2026-12-12 §9.1–9.6). Plain language (the owner's plain-language
// skill). Every moment is a scene; every choice has an effect the player meets later.
import { register } from '../story.js';
import * as St from '../student.js';
import { NATIONS } from '../world.js';

const usd = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
const first = (n) => String(n || '').split(' ')[0];
const S = (c) => c.student;
const acad = (c) => St.academyOf(c);
const coachFirst = (t) => t.coachFirst || 'Coach';
const weeksIn = (c) => (S(c)?.term ? c.week - S(c).term.start : -1);

register([
  // ---------------------------------------------------------------- 9.1 getting noticed
  {
    id: 'approach', order: 1, scene: 'talk', set: 'courts', cast: ['coach', 'me'], kicker: 'After the match',
    lines: [
      ['coach', ['Good match. I have watched you play a few times now.', 'That was a good win. I have been watching you for a few weeks.', 'Nice match. You might not have noticed me, but I have seen you play here before.']],
      ['coach', (t) => `I'm ${t.coach}. I coach at ${t.career.student.academies[1].name}.`],
      ['coach', 'Ever thought of joining the big league, taking this up as a professional career?'],
    ],
    choices: [
      { id: 'more', label: 'Tell me more', then: [['coach', 'You learn properly, at an academy, from someone who knows the game. You pay for it, and you work hard. If you show promise, I enter you in tournaments. Where it goes from there is up to you.']],
        fx: { rel: { who: 'coach', cause: 'warm-words' } }, run: (c) => ({ ok: true, next: [c.me.age <= 19 ? 'home-talk' : c.me.age >= 24 ? 'boss-talk' : 'academy-visits'] }) },
      { id: 'later', label: 'Not now', then: [['coach', 'Fair enough. Here is my card. Call me when you are ready.']], fx: { flag: 'not-now' } },
    ],
    auto: () => ({ choice: 'more' }),
  },
  {
    id: 'call-coach', order: 1, scene: 'phone', set: 'home', cast: ['coach'], kicker: 'Calling',
    lines: [['coach', (t) => `${t.first}! I hoped you would call. Still thinking about it?`]],
    choices: [
      { id: 'ready', label: "I'm ready. Let's talk", then: [['coach', 'Good. Come and see the academies first. Then decide.']], run: (c) => ({ ok: true, next: [c.me.age <= 19 ? 'home-talk' : c.me.age >= 24 ? 'boss-talk' : 'academy-visits'] }) },
      { id: 'not-yet', label: 'Not yet', then: [['coach', 'No rush. The card is still good.']] },
    ],
    repeat: 'any', auto: () => ({ choice: 'ready' }),
  },
  {
    id: 'coach-text', order: 1, scene: 'phone', set: 'home', cast: ['coach'], kicker: 'A message', repeat: 'any',
    lines: [['coach', (t) => [`Saw you win again today. The offer stands. Call me. ${t.coachFirst}`, `Still thinking about it? You keep winning. That is not luck. ${t.coachFirst}`][t.career.moments.n % 2]]],
    choices: [
      { id: 'call', label: 'Call back', then: [['coach', 'Good. Come and see the academies first. Then decide.']], run: (c) => ({ ok: true, next: [c.me.age <= 19 ? 'home-talk' : c.me.age >= 24 ? 'boss-talk' : 'academy-visits'] }) },
      { id: 'later', label: 'Not yet', fx: { flag: 'not-now' } },
    ],
    auto: () => ({ choice: 'call' }),
  },
  {
    id: 'friend-nudge', order: 1, scene: 'phone', set: 'home', cast: ['mate2'], kicker: 'A message', repeat: 'any',
    lines: [['mate2', (t) => [`Heard a coach asked you to join the academy. I train there. Honestly, come. It is fun and the coach knows what they are doing.`, `You are the one the coach keeps talking about? Come to a session. Worst case, you get better.`][t.career.moments.n % 2]]],
    choices: [
      { id: 'call', label: 'Call the coach', fx: { rel: { who: 'mate2', cause: 'warm-words' } }, run: (c) => ({ ok: true, next: [c.me.age <= 19 ? 'home-talk' : c.me.age >= 24 ? 'boss-talk' : 'academy-visits'] }) },
      { id: 'later', label: 'Maybe later' },
    ],
    auto: () => ({ choice: 'call' }),
  },
  {
    id: 'home-talk', order: 2, scene: 'talk', set: 'home', cast: ['family', 'me'], kicker: 'At home',
    lines: [
      ['me', 'A coach came up to me after my match today. They think I could go professional.'],
      ['family', ['Professional? That costs money. Academies, kit, travel. Have you thought about that?', 'That is big news. But academies are not cheap. How would you pay for it?']],
    ],
    choices: [
      { id: 'help', label: 'Ask for help with the fee', then: [['family', 'We can put something in. Not everything. You will still need to work.']], fx: { flag: 'family-help', rel: { who: 'family', cause: 'warm-words' } },
        run: (c, x, d, api) => { api.earn(600, 'Family help'); return { ok: true, next: ['academy-visits'] }; } },
      { id: 'own', label: "I'll pay my own way", then: [['family', 'Then you have our support, if not our money. We are proud of you.']], fx: { flag: 'own-way', rel: { who: 'family', cause: 'proud' } }, next: ['academy-visits'] },
    ],
  },
  {
    id: 'boss-talk', order: 2, scene: 'talk', set: 'job', cast: ['manager', 'me'], kicker: 'At work',
    lines: [
      ['me', 'I want to take pickleball seriously. I am joining an academy.'],
      ['manager', ['That is a big change at your age. What does it mean for your hours here?', 'Good for you. So what happens with your job here?']],
    ],
    choices: [
      { id: 'part', label: 'Ask for part-time hours', then: [['manager', 'Three days a week. I can do that. Do not let me down.']], fx: { flag: 'kept-job' },
        run: (c) => { St.takeJob(c, c.me.age >= 20 ? 'tutor' : 'shop', 3); return { ok: true, next: ['academy-visits'] }; } },
      { id: 'quit', label: 'Quit outright', then: [['manager', 'Then good luck. I mean it.']], fx: { flag: 'quit-old-job' }, next: ['academy-visits'] },
    ],
    when: () => true,
  },

  // ---------------------------------------------------------------- 9.2 choosing an academy
  {
    id: 'academy-visits', order: 3, scene: 'visit', set: 'courts', cast: ['me'], title: 'Visit the academies', kicker: 'Choose where you learn',
    lines: [['me', 'Three academies near you. Look round each one, try a drill if you like, then choose.']],
    extra: (c) => ({
      stops: S(c).academies.map((a) => {
        const p = c.world.people[a.coach];
        return { id: a.id, name: a.name, label: a.label, fee: a.fee, feeText: `${usd(a.fee)} a term (12 weeks)`, coach: p.name, coachId: p.id, coachStyle: St.STYLE_WORDS[p.style] || p.style,
          blurb: a.blurb, facilities: a.facilities >= 0.85 ? 'Excellent courts and a full gym' : a.facilities >= 0.6 ? 'Good courts and a small gym' : 'Shared public courts', kind: a.kind };
      }),
      money: c.money,
    }),
    choices: [{ id: 'choose', label: 'Choose this academy', data: true,
      run: (c, x, d, api) => {
        const r = St.register(c, { academy: d.academy });
        if (!r.ok) return r;
        for (const [id, score] of Object.entries(d.trials || {})) if (score >= 0.7) api.rel('coach', 'warm-words');
        return { ok: true, next: ['registration'] };
      } }],
    auto: (c) => ({ academy: (c.money >= 4300 ? S(c).academies[2] : c.money >= 2400 ? S(c).academies[1] : S(c).academies[0]).id }),
  },
  {
    id: 'registration', order: 4, scene: 'form', set: 'office', cast: ['coach'], title: 'Registration', kicker: (t) => St.academyOf(t.career)?.name || 'The academy',
    lines: [['coach', 'Fill this in and you are one of us.']],
    extra: (c) => ({ fields: { name: c.me.name, age: c.me.age, nation: c.me.nation, hand: c.me.hand, gender: c.me.gender }, ages: [16, 30], nations: Object.entries(NATIONS).map(([k, n]) => ({ id: k, name: n.name })) }),
    choices: [{ id: 'sign', label: 'Sign', data: true, run: (c, x, d, api) => { const r = api.registerForm(d); return r.ok ? { ok: true, next: ['money-talk'] } : r; } }],
    auto: (c) => ({}),
  },
  {
    id: 'money-talk', order: 5, scene: 'meeting', set: 'office', cast: ['coach', 'me'], title: 'The money', kicker: 'In the coach’s office',
    lines: [
      ['coach', (t) => `The term is twelve weeks. ${usd(St.academyOf(t.career).fee)}, in full now, or in weekly parts for a little more.`],
      ['coach', (t) => (t.career.money - St.academyOf(t.career).fee < St.weeklyCosts(t.career) * 12 ? 'Looking at your savings, you will need some work as well. Most of my students have a part-time job.' : 'Your savings cover it. A part-time job would still give you a cushion.')],
    ],
    extra: (c) => {
      const a = acad(c);
      return { wallet: [{ label: 'Your savings', value: usd(c.money) }, { label: 'Term fee, in full', value: usd(a.fee) }, { label: 'Or each week, for 12 weeks', value: usd(Math.round(a.fee * 1.1 / 12)) }, { label: 'Living costs each week', value: usd(35) }] };
    },
    choices: [
      { id: 'full', label: (t) => `Pay in full (${usd(St.academyOf(t.career).fee)})`, when: (c) => c.money >= acad(c).fee,
        hint: (t) => (t.career.money - St.academyOf(t.career).fee < 400 ? 'That leaves almost nothing for kit.' : null),
        run: (c, x, d, api) => { const r = St.payTerm(c, 'full', api); return r.ok ? { ok: true, next: [S(c).job ? 'kit-list' : 'job-interview'] } : r; } },
      { id: 'plan', label: 'Pay each week', run: (c, x, d, api) => { St.payTerm(c, 'plan', api); return { ok: true, next: [S(c).job ? 'kit-list' : 'job-interview'] }; } },
      { id: 'cheaper', label: 'Look at a cheaper academy', when: (c) => S(c).academies.some((a) => a.fee < acad(c).fee),
        run: (c) => { S(c).academy = null; delete c.moments.seen['academy-visits']; delete c.moments.seen.registration; return { ok: true, next: ['academy-visits'] }; } },
    ],
    auto: (c, x, ch) => ({ choice: c.money - acad(c).fee >= 500 ? 'full' : 'plan' }),
  },

  // ---------------------------------------------------------------- 9.3 the part-time job
  {
    id: 'job-interview', order: 6, scene: 'talk', set: 'job', cast: ['me'], title: 'The job interview', kicker: 'A part-time job',
    lines: [['me', 'A few places are hiring for part-time work. Pick one and how many days a week.']],
    extra: (c) => ({
      jobs: Object.entries(St.JOBS).filter(([, J]) => !J.minAge || c.me.age >= J.minAge).map(([kind, J]) => ({ kind, name: J.name, role: J.role, pay: J.pay + (c.me.age >= 22 ? 5 : 0), payText: `${usd(J.pay + (c.me.age >= 22 ? 5 : 0))} a day`, hard: !!J.hard })),
      days: [{ n: 2, text: 'Two days (Tuesday, Thursday)' }, { n: 3, text: 'Three days (Monday, Wednesday, Friday)' }, { n: 4, text: 'Four days (Monday, Tuesday, Thursday, Friday)' }],
      questions: [
        { q: 'Why do you want to work here?', answers: [{ id: 'honest', text: 'I need the money to pay for my training.', view: 0.05 }, { id: 'keen', text: 'I like the place and I work hard.', view: 0.1 }] },
        { q: 'What if a shift clashes with your sport?', answers: [{ id: 'swap', text: 'I would swap it with someone, with plenty of notice.', view: 0.1 }, { id: 'sport', text: 'My sport comes first, I will be honest.', view: -0.05 }] },
        { q: 'Can you start this week?', answers: [{ id: 'yes', text: 'Yes.', view: 0.05 }, { id: 'next', text: 'Next week would be better.', view: 0 }] },
      ],
    }),
    choices: [
      { id: 'take', label: 'Take the job', data: true, run: (c, x, d) => {
        const r = St.takeJob(c, d.kind, Number(d.days));
        if (!r.ok) return r;
        const view = (d.answers || []).reduce((s, a) => s + (Number(a) || 0), 0);
        S(c).job.view = Math.max(0, Math.min(1, 0.5 + view));
        return { ok: true, next: ['kit-list'] };
      } },
      { id: 'none', label: 'No job for now', when: (c) => c.money >= St.weeklyCosts(c) * 10, next: ['kit-list'] },
    ],
    auto: (c) => ({ kind: c.me.age >= 20 ? 'tutor' : 'cafe', days: c.money < 900 ? 3 : 2, answers: [0.1, 0.1, 0.05] }),
  },
  {
    id: 'first-shift', scene: 'montage', set: 'job', cast: ['me'], hook: 'day', title: 'First shift', block: true,
    when: (c, f) => !!S(c)?.job && f.lastDay === 'job-shift' && c.week >= S(c).job.since,
    lines: [['me', (t) => `Your first day at ${St.JOBS[t.career.student.job.kind].place}. Long hours on your feet, a few things to learn, and tired legs at training tomorrow.`]],
    choices: [{ id: 'ok', label: 'Carry on' }],
  },
  {
    id: 'overtime', scene: 'phone', set: 'home', cast: ['manager'], hook: 'week', repeat: 6, block: false, kicker: 'A message',
    when: (c) => !!S(c)?.job && c.stage === 'student' && c.money < St.weeklyCosts(c) * 3,
    lines: [['manager', ['Someone called in sick. Can you do an extra shift this week? Same pay as always.', 'We are short this week. Want an extra shift?']]],
    choices: [
      { id: 'take', label: 'Take it', fx: { rel: { who: 'manager', cause: 'reliable' }, mood: -1 }, run: (c, x, d, api) => { api.earn(S(c).job.pay, 'Extra shift'); api.tired(0.06); return { ok: true }; } },
      { id: 'no', label: 'Not this week, sorry' },
    ],
  },
  {
    id: 'manager-support', scene: 'talk', set: 'job', cast: ['manager', 'me'], hook: 'week', kicker: 'At work',
    when: (c) => !!S(c)?.job && S(c).job.view >= 0.72 && c.week - S(c).job.since >= 6,
    lines: [['manager', ['You have been reliable. If a tournament comes up, tell me early and we will sort your shifts.', 'You never let me down. Your sport matters to you, I get it. We will work around it.']]],
    choices: [{ id: 'thanks', label: 'Thank you', fx: { flag: 'flexible-job', rel: { who: 'manager', cause: 'warm-words' } } }],
  },
  {
    id: 'losing-job', scene: 'talk', set: 'job', cast: ['manager', 'me'], hook: 'week', kicker: 'At work',
    when: (c) => !!S(c)?.job && S(c).job.misses >= 4 && S(c).job.view < 0.3,
    lines: [['manager', 'You have missed too many shifts. I need someone I can count on. This is your last week.']],
    choices: [
      { id: 'plead', label: 'Ask for one more chance', when: (c) => S(c).job.view >= 0.15, then: [['manager', 'One more. Miss a shift and that is it.']], run: (c) => { S(c).job.misses = 0; S(c).job.view = 0.3; return { ok: true }; } },
      { id: 'accept', label: 'I understand', then: [['manager', 'Good luck with the sport.']], fx: { flag: 'lost-job' }, run: (c) => St.quitJob(c, 'fired') },
    ],
  },

  // ---------------------------------------------------------------- 9.5 kit
  {
    id: 'kit-list', order: 7, scene: 'meeting', set: 'office', cast: ['coach', 'me'], title: 'What you need', kicker: 'The coach’s list',
    lines: [['coach', (t) => {
      const k = St.kitAdvice(t.career);
      return `Here is what I want you to have. A ${St.KIT.paddle[k.paddle].name.toLowerCase()} and ${St.KIT.shoes[k.shoes].name.toLowerCase()}${k.bag ? ', and a bag with spare grips' : ''}. Good shoes matter more than a fancy paddle: they stop you getting hurt.`;
    }]],
    extra: (c) => { const k = St.kitAdvice(c); return { list: Object.entries(k).filter(([, t]) => t > 0).map(([slot, t]) => ({ slot, name: St.KIT[slot][t].name, price: usd(St.KIT[slot][t].price) })) }; },
    choices: [{ id: 'shop', label: 'Go to the shop', next: ['kit-shop'] }],
  },
  {
    id: 'kit-shop', order: 8, scene: 'shop', set: 'shop', cast: ['me'], title: 'The sports shop', kicker: 'Kit',
    lines: [['me', 'Your coach’s picks are marked. Buy what you can afford.']],
    extra: (c) => ({ money: c.money, have: { ...S(c).kit }, advice: St.kitAdvice(c), items: Object.fromEntries(Object.entries(St.KIT).map(([slot, tiers]) => [slot, tiers.map((x, i) => ({ tier: i, name: x.name, price: x.price }))])) }),
    choices: [
      { id: 'buy', label: 'Buy', data: true, run: (c, x, d, api) => { const r = St.buyKit(c, d.cart || {}, api); return r.ok ? { ok: true, next: seenFirstNight(c) ? [] : ['first-night'] } : r; } },
      { id: 'leave', label: 'Leave without buying', then: [['me', 'The borrowed paddle and old trainers will have to do for now.']], fx: { flag: 'no-kit' }, run: (c) => ({ ok: true, next: seenFirstNight(c) ? [] : ['first-night'] }) },
    ],
    auto: (c) => ({ cart: St.affordableKit(c) }),
    repeat: 'any',
  },
  {
    id: 'worn-shoes', scene: 'phone', set: 'home', cast: ['coach'], hook: 'week', repeat: 20, block: false, kicker: 'A message',
    when: (c) => !!S(c)?.term && S(c).kit.shoes > 0 && c.week - (S(c).kit.shoesWeek || 0) >= 30,
    lines: [['coach', 'Your shoes are worn through. Worn shoes are how ankles go. Get a new pair.']],
    choices: [
      { id: 'shop', label: 'Go to the shop', run: (c) => { S(c).kit.shoes = Math.max(0, S(c).kit.shoes - 1); St.wearShoes(c); return { ok: true, next: ['kit-shop'] }; } },
      { id: 'wait', label: 'They will do for now', fx: { flag: 'worn-shoes' }, run: (c) => { S(c).kit.shoes = Math.max(0, S(c).kit.shoes - 1); S(c).kit.shoesWeek = c.week; St.wearShoes(c); return { ok: true }; } },
    ],
  },
  {
    id: 'first-night', order: 9, scene: 'montage', set: 'home', cast: ['me'], title: 'The night before',
    lines: [['me', ['Kit laid out on the floor. New shoes by the door. Tomorrow you start at the academy.', 'You check your bag three times. Tomorrow is the first day.']]],
    choices: [{ id: 'sleep', label: 'Sleep' }],
  },

  // ---------------------------------------------------------------- 9.4 academy life
  {
    id: 'first-week-talk', order: 10, scene: 'meeting', set: 'office', cast: ['coach', 'me'], hook: 'week', title: 'Your first week', kicker: 'In the coach’s office',
    when: (c) => !!S(c)?.term && seenFirstNight(c),
    lines: [
      ['coach', ['Welcome. Here is how it works. You come to sessions, you play an academy match most Saturdays, and you listen.', 'Right. Sessions most days, a match on Saturdays, and you rest on Sundays. Simple.']],
      ['coach', 'There are classes in town if you can afford them: yoga, the gym, a food plan. You pay for those yourself, every week. Sign up whenever you like.'],
      ['coach', 'First, pick one thing to work on.'],
    ],
    extra: (c) => ({ extras: Object.entries(St.EXTRAS).map(([id, X]) => ({ id, name: X.name, cost: `${usd(X.cost)} a week`, blurb: X.blurb })) }),
    choices: [
      { id: 'serve', label: 'My serve', fx: { flag: 'focus-serve' }, run: (c) => { S(c).focus = 'serve'; return { ok: true }; } },
      { id: 'footwork', label: 'My footwork', fx: { flag: 'focus-footwork' }, run: (c) => { S(c).focus = 'footwork'; return { ok: true }; } },
      { id: 'consistency', label: 'Keeping the ball in play', fx: { flag: 'focus-consistency' }, run: (c) => { S(c).focus = 'consistency'; return { ok: true }; } },
    ],
  },
  {
    id: 'classes', order: 60, scene: 'form', set: 'hall', cast: ['me'], title: 'Classes', kicker: 'Paid every week, from your own pocket', repeat: 'any',
    lines: [['me', 'Sign up for a class or cancel one. It is charged at the end of each week.']],
    extra: (c) => ({ extras: Object.entries(St.EXTRAS).map(([id, X]) => ({ id, name: X.name, cost: X.cost, costText: `${usd(X.cost)} a week`, blurb: X.blurb, on: St.extraOn(c, id) })) }),
    choices: [{ id: 'save', label: 'Done', data: true, run: (c, x, d) => { for (const [id, on] of Object.entries(d.extras || {})) St.setExtra(c, id, on); return { ok: true }; } }],
    auto: () => ({ extras: {} }),
  },
  {
    id: 'mates-intro', scene: 'talk', set: 'changing', cast: ['mate1', 'mate2', 'mate3', 'me'], hook: 'week', kicker: 'The changing room',
    when: (c) => weeksIn(c) >= 0 && seen(c, 'first-week-talk'),
    lines: [
      ['mate2', (t) => `You're new. I'm ${t.mate2First}. That's ${t.mate3First}, and the loud one is ${t.mate1First}.`],
      ['mate1', ['Another one. Let us see if you last the term.', 'Hope you can keep up. Most new ones cannot.']],
    ],
    choices: [
      { id: 'quiet', label: 'Just say hello', fx: { rel: [{ who: 'mate2', cause: 'warm-words' }, { who: 'mate3', cause: 'warm-words' }] } },
      { id: 'joke', label: 'Make a joke of it', then: [['mate3', 'Ha. You will fit in.']], fx: { rel: [{ who: 'mate3', cause: 'warm-words', weight: 2 }, { who: 'mate1', cause: 'cold-words' }] } },
      { id: 'confident', label: '"We will see who keeps up."', then: [['mate1', 'Saturday, then.']], fx: { flag: 'rival-seed', rel: [{ who: 'mate1', cause: 'stood-up-to' }, { who: 'mate2', cause: 'warm-words' }] } },
    ],
  },
  {
    id: 'showoff', scene: 'talk', set: 'courts', cast: ['showoff', 'me'], hook: 'week', kicker: 'After the session',
    when: (c) => weeksIn(c) >= 3 && weeksIn(c) <= 6,
    lines: [['showoff', ['You still hit that drop like it owes you money. Want me to show you how it is done?', 'Saw your serve today. Brave of you to keep trying it.']]],
    choices: [
      { id: 'ignore', label: 'Ignore it', fx: { flag: 'ignored-showoff' } },
      { id: 'stand', label: 'Stand up to them', then: [['showoff', 'Prove it on Saturday.']], fx: { flag: 'rival-seed', rel: { who: 'showoff', cause: 'stood-up-to' } } },
      { id: 'laugh', label: 'Laugh it off', then: [['showoff', 'Fine. You are all right.']], fx: { rel: { who: 'showoff', cause: 'banter-warm' } } },
    ],
  },
  {
    id: 'bad-session', scene: 'talk', set: 'courts', cast: ['coach', 'me'], hook: 'day', repeat: 3, kicker: 'After the session',
    when: (c, f) => f.lastDay === 'academy-session' && f.lastQuality != null && f.lastQuality < 0.85,
    lines: [['coach', ['That was not good enough. Your head was somewhere else.', 'Sloppy today. Every second ball in the net.', 'I have seen you play better than that. What happened?']]],
    choices: [
      { id: 'take', label: 'You are right. Tomorrow will be better.', fx: { rel: { who: 'coach', cause: 'took-criticism' }, readiness: 0.01 } },
      { id: 'push', label: 'I was tired from work.', then: [['coach', 'Then plan your week better. That is part of the job.']], fx: { rel: { who: 'coach', cause: 'pushed-back' } } },
    ],
  },
  {
    id: 'praise', scene: 'talk', set: 'courts', cast: ['coach', 'me'], hook: 'day', repeat: 3, kicker: 'After the session',
    when: (c, f) => f.lastDay === 'academy-session' && f.lastQuality != null && f.lastQuality >= 1.25,
    lines: [['coach', ['That is what I want to see. Every drop landed.', 'Excellent today. Do that on Saturday.', 'Now that was a session. Well done.']]],
    choices: [{ id: 'thanks', label: 'Thanks, coach', fx: { mood: 2, rel: { who: 'coach', cause: 'warm-words' } } }],
  },
  {
    id: 'overdoing', scene: 'talk', set: 'courts', cast: ['coach', 'me'], hook: 'week', repeat: 4, kicker: 'Before training',
    when: (c, f) => c.stage === 'student' && weeksIn(c) >= 3 && (f.loadRatio || 0) > 1.4,
    lines: [['coach', 'You are limping. You have done too much these last weeks. Bodies break when you do that.']],
    choices: [
      { id: 'rest', label: 'Take a day off', fx: { flag: 'rested-on-advice', rel: { who: 'coach', cause: 'followed-advice' } }, run: (c, x, d, api) => { api.rest(0.12); return { ok: true }; } },
      { id: 'push', label: 'Train through it', then: [['coach', 'Your choice. Do not say I did not tell you.']], fx: { flag: 'pushed-through', rel: { who: 'coach', cause: 'ignored-advice' } }, run: (c, x, d, api) => { api.risk(0.15); return { ok: true }; } },
    ],
  },
  {
    id: 'fee-due', scene: 'meeting', set: 'office', cast: ['coach', 'me'], hook: 'week', repeat: 4, title: 'Fees', kicker: 'In the coach’s office',
    when: (c) => ['student', 'circuit', 'national'].includes(c.stage) && !c.me.club && !!S(c)?.term && c.money < St.weeklyCosts(c) * 2,
    lines: [
      ['coach', ['The office tells me you are behind with money. What is the plan?', 'Your weekly payments are getting tight. Let us sort it before it gets worse.']],
    ],
    extra: (c) => ({ wallet: [{ label: 'Money now', value: usd(c.money) }, { label: 'Costs each week', value: usd(St.weeklyCosts(c)) }, ...(S(c).job ? [{ label: 'Pay each shift', value: usd(S(c).job.pay) }] : [])] }),
    choices: [
      { id: 'more-shifts', label: 'Work another day a week', when: (c) => !!S(c)?.job && S(c).job.days < 4,
        run: (c) => { S(c).job.days += 1; return { ok: true }; }, then: [['coach', 'Fine. But you will be tired. Rest when you can.']] },
      { id: 'job', label: 'Find a part-time job', when: (c) => !S(c)?.job, next: ['job-interview'] },
      { id: 'cut', label: 'Cancel my classes', when: (c) => Object.values(S(c).extras).some(Boolean),
        run: (c) => { for (const k of Object.keys(S(c).extras)) S(c).extras[k] = false; return { ok: true }; } },
      { id: 'family', label: 'Ask family for help', when: (c) => !c.moments.flags['asked-family-twice'],
        run: (c, x, d, api) => { const again = c.moments.flags['family-help'] !== undefined; api.earn(again ? 300 : 500, 'Family help'); c.moments.flags[again ? 'asked-family-twice' : 'family-help'] = c.week; return { ok: true }; },
        fx: { rel: { who: 'family', cause: 'let-down' } } },
    ],
    auto: (c) => ({ choice: S(c)?.job ? (S(c).job.days < 4 ? 'more-shifts' : 'cut') : 'job' }),
  },
  {
    id: 'term-review', scene: 'meeting', set: 'office', cast: ['coach', 'me'], hook: 'week', repeat: 10, title: 'Term review', kicker: 'In the coach’s office',
    when: (c) => St.termOver(c) && ['student', 'circuit', 'national'].includes(c.stage) && !c.me.club && !S(c)?.left,
    lines: [
      ['coach', (t) => {
        const s = t.career.student;
        return `Twelve weeks. ${s.wins} wins from ${s.matches} academy matches. ${s.wins >= s.matches / 2 ? 'You are improving and you know it.' : 'The results are not there yet, but the work is.'}`;
      }],
      ['coach', 'The next term starts now. Same fee. Are you staying?'],
    ],
    choices: [
      { id: 'full', label: (t) => `Stay, pay in full (${usd(St.academyOf(t.career).fee)})`, when: (c) => c.money >= acad(c).fee, run: (c, x, d, api) => St.payTerm(c, 'full', api) },
      { id: 'plan', label: 'Stay, pay each week', run: (c, x, d, api) => St.payTerm(c, 'plan', api) },
      { id: 'move', label: 'Look at the other academies', when: (c) => S(c).academies.length > 1, then: [['coach', 'I understand. The door is open if you come back.']], fx: { rel: { who: 'coach', cause: 'let-down' } },
        run: (c) => { S(c).academy = null; S(c).term = null; delete c.moments.seen['academy-visits']; delete c.moments.seen.registration; delete c.moments.seen['money-talk']; return { ok: true, next: ['academy-visits'] }; } },
    ],
  },
  {
    id: 'family-call', scene: 'phone', set: 'home', cast: ['family'], hook: 'week', repeat: 5, block: false, kicker: 'Calling',
    when: (c) => !!S(c)?.term && (c.me.age <= 19 || !!c.moments.flags['family-help']) && weeksIn(c) >= 2,
    lines: [['family', ['How is the academy? Are you eating properly?', 'Just checking in. How is training going?', 'We were talking about you at dinner. How are things?']]],
    choices: [
      { id: 'good', label: 'It is going well', fx: { rel: { who: 'family', cause: 'warm-words' } } },
      { id: 'hard', label: 'Honestly, it is hard', then: [['family', 'Hard is how it should feel. Keep going. We are here.']], fx: { mood: 2, rel: { who: 'family', cause: 'warm-words' } } },
    ],
  },
  {
    id: 'lonely', scene: 'phone', set: 'home', cast: ['mate2'], hook: 'week', repeat: 6, block: false, kicker: 'A message',
    when: (c, f) => !!S(c)?.term && weeksIn(c) >= 3 && (f.moodLow || false),
    lines: [['mate2', ['A few of us are getting food tonight. Coming?', 'You have been quiet. Want to grab something to eat after training?']]],
    choices: [
      { id: 'go', label: 'Go', fx: { mood: 4, rel: { who: 'mate2', cause: 'social' } }, run: (c, x, d, api) => { api.tired(0.02); return { ok: true }; } },
      { id: 'stay', label: 'Stay in tonight', fx: { mood: -1 } },
    ],
  },
  {
    id: 'coach-doubt', scene: 'talk', set: 'office', cast: ['coach', 'me'], hook: 'week', repeat: 6, kicker: 'In the coach’s office',
    when: (c) => c.stage === 'student' && weeksIn(c) >= 8 && (S(c).readiness || 0) < 0.5,
    lines: [['coach', 'We are not moving forward. Something has to change. What do you think it is?']],
    choices: [
      { id: 'plan', label: 'Give me a new plan', then: [['coach', 'More sessions, fewer distractions. And win on Saturday.']], fx: { readiness: 0.05, rel: { who: 'coach', cause: 'took-criticism' } } },
      { id: 'up', label: 'Put me in a tournament anyway', then: [['coach', 'Not yet. Earn it.']], fx: { rel: { who: 'coach', cause: 'pushed-back' } } },
      { id: 'angry', label: 'Maybe it is the coaching', then: [['coach', 'Maybe. Or maybe not. You know where the door is.']], fx: { flag: 'fell-out-coach', rel: { who: 'coach', cause: 'cold-words', weight: 2 } } },
    ],
  },

  // ---------------------------------------------------------------- 9.6 academy matches
  {
    id: 'visiting-day', scene: 'ceremony', set: 'courts', cast: ['coach', 'me'], hook: 'week', repeat: 3, kicker: 'Visiting academy day',
    when: (c) => !!St.academyMatch(c)?.visiting,
    lines: [['coach', ['Another academy is visiting this Saturday. You play one of theirs. Show them how we do things here.', 'Visitors on Saturday. New faces, new styles. Good practice for tournaments.']]],
    choices: [{ id: 'ok', label: 'Ready' }],
  },
  {
    id: 'first-academy-match', scene: 'talk', set: 'courts', cast: ['coach', 'me'], hook: 'match', kicker: 'After your first academy match',
    when: (c, f) => f.type === 'academy' && S(c).matches === 1,
    lines: [['coach', (t) => (t.ctx.won ? 'A win in your first match. Good. Do not get carried away.' : 'You lost, but I saw things I liked. We work on the rest.')]],
    ctx: (c, f) => ({ won: f.won }),
    choices: [
      { id: 'more', label: 'What should I work on?', then: [['coach', 'Your third shot. Every week.']], fx: { readiness: 0.02, rel: { who: 'coach', cause: 'tactics-talk' } } },
      { id: 'ok', label: 'Thanks, coach' },
    ],
  },
  {
    id: 'beat-showoff', scene: 'talk', set: 'courts', cast: ['showoff', 'me'], hook: 'match', kicker: 'At the net',
    when: (c, f) => f.type === 'academy' && f.won && f.opponent === S(c).showoff,
    lines: [['showoff', ['Lucky. Next time.', 'Fine. You played well.', 'Do not get used to it.']]],
    choices: [
      { id: 'gracious', label: 'Good game. You pushed me.', fx: { rel: { who: 'showoff', cause: 'gracious' }, unflag: 'rival-seed' } },
      { id: 'gloat', label: '"Who keeps up now?"', fx: { flag: 'rival-seed', rel: { who: 'showoff', cause: 'gloated' } } },
    ],
  },
  {
    id: 'streak', scene: 'talk', set: 'courts', cast: ['coach', 'me'], hook: 'match', repeat: 6, kicker: 'After the match',
    when: (c, f) => f.type === 'academy' && S(c).streak === 3,
    lines: [['coach', ['Three in a row. People are starting to notice you here.', 'That is three wins on the bounce. I am thinking about what comes next for you.']]],
    choices: [{ id: 'ok', label: 'I want more', fx: { readiness: 0.03, mood: 2 } }],
  },
  {
    id: 'hard-loss', scene: 'talk', set: 'changing', cast: ['coach', 'me'], hook: 'match', repeat: 4, kicker: 'The changing room',
    when: (c, f) => f.type === 'academy' && !f.won && (f.oppLevel || 9) < c.me.level - 0.25,
    lines: [['coach', ['You should have won that. What happened out there?', 'That one hurts, I know. You were the better player and you lost.']]],
    choices: [
      { id: 'own', label: 'I lost my head. That is on me.', fx: { rel: { who: 'coach', cause: 'took-criticism' }, readiness: 0.02 } },
      { id: 'blame', label: 'The bounces went their way.', then: [['coach', 'The bounces always go somebody’s way. Fix what you can fix.']], fx: { rel: { who: 'coach', cause: 'pushed-back' } } },
    ],
  },
]);

function seenFirstNight(c) { return c.moments?.seen?.['first-night'] !== undefined; }
function seen(c, id) { return c.moments?.seen?.[id] !== undefined; }
