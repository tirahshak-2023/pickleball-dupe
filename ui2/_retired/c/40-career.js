// ROUTE C · Career (Night Series). One screen id, `career`, driven by S.tab.career = home | week | tour | body | team | deals | life.
// Home is a hub of six tall cards. Each section is one focused page: one primary region, one teal button, at most one supporting panel.
// team / deals / life carry ONE small sub-tab row in S.tab.careerSub. Career money is its own purse and never becomes Coins.
// Files: 40 shell + home + week, 41 tour + body, 42 team, 43 deals, 44 life. Prototype-only state lives in S.C_ui.

S.C_ui = S.C_ui ?? {
  step: 0, re: false, played: null, settled: null, week: null, prog: 0, done: {}, anim: null, lastSec: 'week',
  selOpen: null, selStaff: 'coach', selAgent: null, selClub: null, selPerson: 'coach', selStu: 0, selAuc: 0,
  sub: { team: 'staff', deals: 'agent', life: 'people' },
  acad: D.ACADEMY.map((s) => ({ ...s, wk: s.focus })), fac: { slots: 3, gym: 1, video: 0 },
};
const C_VIEWS = {};
const C_AFTER = {};
const C_SECS = [['week', 'This week', 'calendar'], ['tour', 'Tour', 'trophy'], ['body', 'Body', 'heart'], ['team', 'Team', 'crew'], ['deals', 'Deals', 'briefcase'], ['life', 'Life', 'friends']];
const C_SUBS = {
  team: [['staff', 'Staff'], ['analyst', 'Analyst']],
  deals: [['agent', 'Agent'], ['club', 'Club'], ['national', 'National']],
  life: [['people', 'People'], ['academy', 'Academy'], ['auctions', 'Auctions']],
};
const C_TITLE = { week: 'This week', tour: 'Tour', body: 'Body', team: 'Team', deals: 'Deals', life: 'Life' };

// ---- helpers -------------------------------------------------------------------------------------
const C_money = (n) => '$' + fmt(n);
const C_act = (id) => D.DAY_ACTS.find((a) => a[0] === id);
const C_eve = (id) => D.EVENINGS.find((a) => a[0] === id);
const C_food = (id) => D.FOODS.find((a) => a[0] === id);
const C_staff = (id) => D.STAFF.find((s) => s[0] === id);
const C_bill = () => [...S.career.hired].reduce((n, id) => n + (C_staff(id)?.[3] || 0), 0);
const C_pname = (id) => (D.RV[id] ? D.RV[id].name : id);
const C_sec = () => { const t = PB.tab('career', 'home'); return t === 'home' || C_SECS.some((x) => x[0] === t) ? t : 'home'; };
const C_sub = (sec) => { const cur = S.tab.careerSub, ok = (C_SUBS[sec] || []).some((x) => x[0] === cur); return ok ? cur : S.C_ui.sub[sec]; };
const C_AR = { up: 'M6 10.5V2M2 5.8l4-4 4 4', dn: 'M6 1.5V10M2 6.2l4 4 4-4', warn: 'M6 1.4 11 10.5H1zM6 5v2.3M6 8.8v.1' };
const C_arrow = (k) => `<svg class="cr-ar" viewBox="0 0 12 12" aria-hidden="true"><path d="${C_AR[k]}"/></svg>`;
// "↑ Power" -> arrow icon + word. Meaning is never colour alone.
const C_hint = (t) => {
  const m = /^(↑+|↓+|⚠\uFE0F?)\s*(.*)$/.exec(String(t).trim());
  if (!m) return `<span class="cr-hint">${esc(t)}</span>`;
  const g = m[1][0], k = g === '↑' ? 'up' : g === '↓' ? 'dn' : 'warn';
  return `<span class="cr-hint ${k}">${C_arrow(k).repeat(k === 'warn' ? 1 : m[1].length)}${esc(m[2])}</span>`;
};
const C_hints = (a, max = 6) => `<span class="cr-hints">${a.slice(0, max).map(C_hint).join('')}</span>`;
const C_big = (name) => `<span class="cr-big">${K.mono(name)}</span>`;
const C_pill = (label, val, cls = '') => `<span class="cr-pill ${cls}"><small>${label}</small><b>${val}</b></span>`;
const C_chips = () => `<div class="cr-chips">${C_pill('Career Level', S.career.level.toFixed(2))}${C_pill('Career money · not Coins', C_money(S.career.money), 'cash')}</div>`;
const C_bar = (pct, col, label) => K.bar(pct, { cls: 'thin', col, label });
const C_STAGES = [
  { n: 'Protect', helps: ['Rest', 'Diet', 'Sleep'], bad: ['Weights', 'Drills', 'Parties'], ok: ['recover'], okE: ['early'], no: ['hard', 'weights', 'machine', 'games'], noE: ['party'], staff: ['physio', 'nutri'] },
  { n: 'Recover', helps: ['Massage', 'Physio sessions', 'Yoga'], bad: ['Heavy weights', 'Matches'], ok: ['recover', 'yoga'], okE: ['early'], no: ['hard', 'weights', 'games'], noE: ['party'], staff: ['physio', 'massage', 'nutri'] },
  { n: 'Rebuild', helps: ['Weight training', 'Low-impact cardio', 'Diet plan'], bad: ['Matches', 'Late nights'], ok: ['weights', 'foot', 'yoga'], okE: [], no: ['games'], noE: ['party'], staff: ['str', 'nutri'] },
  { n: 'Return drills', helps: ['Ball-machine drills', 'Footwork drills'], bad: ['Matches'], ok: ['machine', 'foot', 'tech'], okE: [], no: ['games'], noE: [], staff: ['nutri'] },
  { n: 'Practice games', helps: ['Practice sets with teammates'], bad: ['Rushing straight to a match'], ok: ['games'], okE: [], no: [], noE: [], staff: ['nutri'] },
  { n: 'Clearance', helps: ['The physio issues the certificate'], bad: ['Nothing: you are clear'], ok: [], okE: [], no: [], noE: [], staff: ['physio'] },
];
const C_certFor = (stage) => (stage <= 1 ? 'unfit' : stage >= 6 ? 'fit' : 'restrictions');
const C_CERT = { fit: ['Fit', 'check'], restrictions: ['Fit with restrictions', 'info'], unfit: ['Unfit', 'x'] };

// ---- the tour table is needed by the week page too -------------------------------------------------
const C_FIELD = [['anna-lindqvist', 2980], ['raj-mehta', 2640], ['kwame-mensah', 2210], ['ben-whitlock', 1840], ['sofia-rossi', 1500], ['lena-voss', 1230], ['diego-ramos', 1010], ['jake-hollis', 860], ['sam-carter', 760], ['aiko-tanaka', 640], ['mia-santos', 585], ['tom-oduya', 505], ['priya-nair', 430], ['max-keller', 360]];
const C_table = () => [...C_FIELD.map(([id, p]) => ({ id, p })), { id: 'me', p: S.career.tourPts, me: true }].sort((a, b) => b.p - a.p || (a.me ? 1 : -1)).map((r, i) => ({ ...r, seed: i + 1 }));
const C_NEED = [null, 3.0, 4.0, 4.25, 4.5, 5.0, 5.5, null];
const C_wkOf = (o) => parseInt(o.when.replace(/\D/g, ''), 10);
// state of one open: done | open | missed | locked | top8
const C_openState = (o, i) => {
  const c = S.career, u = S.C_ui, wk = C_wkOf(o), need = /Level ([\d.]+)/.exec(o.status) ? +/Level ([\d.]+)/.exec(o.status)[1] : C_NEED[i];
  if (u.done[i]) return { k: 'done', label: u.done[i] };
  if (/^Done/.test(o.status)) return { k: 'done', label: o.status.replace(/^Done · /, '') };
  if (/Top 8/.test(o.status)) return { k: 'top8', label: 'Top 8 on the tour only' };
  if (need && c.level < need && wk >= c.wk) return { k: 'locked', label: `Needs Level ${need.toFixed(2)}`, need };
  if (wk < c.wk) return { k: 'missed', label: 'Missed this time' };
  if (wk === c.wk) return { k: 'open', label: 'Entry open' };
  return { k: 'locked', label: `Opens week ${wk}`, need: null };
};
const C_curOpen = () => D.TOUR.findIndex((o, i) => C_openState(o, i).k === 'open');
const C_division = (lv) => (lv < 3 ? ['Open C', '2.00 to 2.99'] : lv < 4 ? ['Open B', '3.00 to 3.99'] : lv < 5 ? ['Open A', '4.00 to 4.99'] : ['Pro', '5.00 and up']);

// ---- guarded core actions (core does not guard these) -----------------------------------------------------
const C_core = { cgoOk: PB.acts.cgoOk, cadvance: PB.acts.cadvance, center: PB.acts.center, cwithdraw: PB.acts.cwithdraw, cplan: PB.acts.cplan };
PB.acts.cplan = (a, el, e) => { if (S.career.phase === 'plan') { S.C_ui.week = null; return C_core.cplan(a, el, e); } };
PB.acts.cgoOk = (a, el, e) => { if (S.career.phase !== 'planned') return 'close'; C_runWeek(); S.C_ui.anim = 'start'; C_core.cgoOk(a, el, e); return 'close'; };
PB.acts.center = (a, el, e) => { const c = S.career; if (c.phase === 'week' || c.entered === a.v) return false; const i = C_curOpen(); if (i < 0 || D.TOUR[i].n !== a.v) return false; return C_core.center(a, el, e); };
PB.acts.cwithdraw = (a, el, e) => { const c = S.career; if (c.phase === 'week' || !c.entered) return false; return C_core.cwithdraw(a, el, e); };
PB.acts.cadvance = (a, el, e) => {
  const c = S.career, u = S.C_ui;
  if (c.phase !== 'week') return false;
  if (c.entered && !u.played) { PB.toast('Play your event first', 'bad'); return false; }
  const bill = C_bill();
  c.money = Math.max(0, c.money - bill);
  u.acad.forEach((s) => { s.ready = Math.min(100, s.ready + 3 + (u.fac.video ? 1 : 0) + (u.fac.gym > 1 ? 1 : 0)); });
  c.entered = null; u.played = null; u.week = null; u.step = 0;
  return C_core.cadvance(a, el, e);
};

// What the week's choices do to the body (shown as bands, never numbers). Runs once, when the week starts.
function C_runWeek() {
  const c = S.career, u = S.C_ui, b = c.body, inj = b.injury, rows = [];
  const picks = c.day.map(C_act), eve = C_eve(c.eve), food = C_food(c.food);
  const hs = [...picks.flatMap((a) => a[5]), ...eve[2].split(' · ')];
  const n = (re) => hs.filter((h) => re.test(h)).length;
  b.stamina = PB.clamp(b.stamina + 5 * n(/Recovery/) + 3 * n(/Stamina/) - 5 * n(/Energy/) + (c.food === 'carb' ? 2 : 0), 30, 100);
  b.load = PB.clamp(b.load + 7 * n(/Injury risk|Energy/) - 6 * n(/Recovery|↓ Injury/) - 2, 8, 95);
  b.mood = PB.clamp(b.mood + 4 * n(/Morale|Mood|Friendship|Relationships/) - 3 * n(/↓ Morale/) + 1, 20, 100);
  picks.forEach((a) => rows.push([a[4], a[1], '', a[5].slice(0, 3)]));
  rows.push([{ quiet: 'moon', dinner: 'food', party: 'star', early: 'clock', tactics: 'target', film: 'camera' }[eve[0]], eve[1], '', eve[2].split(' · ')]);
  if (inj) {
    const st = C_STAGES[inj.stage - 1];
    const good = c.day.filter((d) => st.ok.includes(d)).length + (st.okE.includes(c.eve) ? 1 : 0) + (c.hired.has('physio') ? 1 : 0);
    const bad = c.day.filter((d) => st.no.includes(d)).length + (st.noE.includes(c.eve) ? 1 : 0);
    if (bad && inj.stage > 1) { inj.stage -= 1; u.prog = 0; rows.push(['shield', `${inj.region}: back to ${C_STAGES[inj.stage - 1].n}`, 'Setback', ['⚠ Setback']]); }
    else if (good) {
      u.prog += good;
      if (u.prog >= 3) { u.prog = 0; if (inj.stage < 6) { inj.stage += 1; rows.push(['shield', `${inj.region}: stage up to ${C_STAGES[inj.stage - 1].n}`, '', ['↑ Recovery']]); } else { b.injury = null; rows.push(['shield', 'Cleared to play', 'The physio signed you off', ['↑ Fit']]); } }
      else rows.push(['shield', `${inj.region}: progress is building`, `${st.n} stage`, ['↑ Recovery']]);
    } else rows.push(['shield', `${inj.region}: nothing helped or hurt`, `${st.n} stage`, []]);
    b.cert = b.injury ? C_certFor(b.injury.stage) : 'fit';
  }
  const bill = C_bill();
  rows.push(['coin', 'Staff bill', '', [bill ? `↓ ${C_money(bill)} a week` : '↑ No staff bill']]);
  u.week = { rows, food: food[1] };
}
// Apply the career match result once, when we come back from results.
function C_settle() {
  const r = S.res, u = S.C_ui, c = S.career;
  if (!r || !r.career || u.settled === r) return;
  u.settled = r;
  if (!c.entered) return;
  const i = Math.max(0, D.TOUR.findIndex((o) => o.n === c.entered)), lv0 = c.level, lv1 = +(c.level + (r.win ? 0.08 : 0.02)).toFixed(2);
  const inj = c.body.injury, setback = !!inj && inj.stage < 6 && inj.stage > 1;
  u.played = { win: r.win, prize: r.career.prize, tour: r.career.tour, lv0, lv1, you: r.you, bot: r.bot, gw: r.gw, name: c.entered, setback };
  c.money += r.career.prize; c.tourPts += r.career.tour; c.level = lv1;
  c.seed = C_table().find((x) => x.me).seed;
  u.done[i] = r.win ? 'Won the Round of 16' : 'Out in the Round of 16';
  if (setback) { inj.stage -= 1; u.prog = 0; c.body.cert = C_certFor(inj.stage); }
  S.tab.career = 'week';
}

// ---- actions ---------------------------------------------------------------------------------------------
PB.act('cr_open', ({ v }) => { S.tab.career = v; S.C_ui.lastSec = v; if (C_SUBS[v]) S.tab.careerSub = S.C_ui.sub[v]; });
PB.act('cr_home', () => { S.tab.career = 'home'; });
PB.act('cr_sub', ({ v }) => { S.tab.careerSub = v; S.C_ui.sub[C_sec()] = v; });
PB.act('cr_goto', ({ v, sub }) => { S.tab.career = v; S.C_ui.lastSec = v; if (sub) { S.tab.careerSub = sub; S.C_ui.sub[v] = sub; } });
PB.act('cr_sel', ({ k, v }) => { S.C_ui[k] = /^\d+$/.test(v) ? +v : v; });
PB.act('cr_step', ({ v }) => { S.C_ui.step = +v; });
PB.act('cr_next', () => { S.C_ui.step = Math.min(2, S.C_ui.step + 1); });
PB.act('cr_edit', () => { if (S.career.phase === 'planned') { S.career.phase = 'plan'; S.C_ui.step = 2; PB.toast('Plan unlocked: change anything you like'); } });
PB.act('cr_scroll', ({ v }, el) => { const r = el.closest('.cr-sec')?.querySelector('.cr-rail'); if (r) r.scrollBy({ left: +v * (r.clientWidth * 0.8), behavior: 'smooth' }); return false; });
PB.act('cr_exit', () => { PB.home(); return false; });

// ---- first-time intro --------------------------------------------------------------------------------------
const C_intro = () => `<div class="cr cr-intro">
  <section class="panel cr-welcome"><div class="pbody">
    <div class="cr-wl">${K.ribbon('Career', 'A second game inside the game')}${K.mono(S.look.name, 'sq cr-nm')}</div>
    <p class="cr-lead">You are the athlete. Every week is yours to plan, and nothing runs out while you think.</p>
    <div class="cr-feats">
      <div><i>${ic('calendar')}</i><b>Plan each week</b><small>Two daytime sessions, one evening and your meals. No timer.</small></div>
      <div><i>${ic('trophy')}</i><b>Play the opens</b><small>About eight a season. Wins earn Tour Points, and Tour Points set your seed.</small></div>
      <div><i>${ic('crew')}</i><b>Build your people</b><small>Staff, an agent, a club, friends and rivals. Nothing is forced.</small></div>
    </div>
    <div class="cr-start">${K.btn('Start career', { k: 'pri', size: 'lg', icon: 'play', act: 'cstart', primary: true })}<small>Career money is its own purse. It can never be turned into Coins.</small></div>
  </div></section></div>`;

// ---- HOME: six tall cards, one live line each --------------------------------------------------------------
function C_status(id) {
  const c = S.career, u = S.C_ui, i = C_curOpen(), o = i >= 0 ? D.TOUR[i] : null, inj = c.body.injury;
  if (id === 'week') return c.phase === 'plan' ? 'Plan not confirmed' : c.phase === 'planned' ? 'Plan confirmed: start the week' : c.entered && !u.played ? `Play ${c.entered}` : 'Week done: move on';
  if (id === 'tour') return c.entered ? `Entered: ${c.entered}` : o ? `${o.n}: entry open` : `${D.TOUR[D.TOUR.findIndex((x, k) => ['locked'].includes(C_openState(x, k).k))]?.n || 'Tour'} is next`;
  if (id === 'body') return inj ? `${inj.region}: stage ${inj.stage} of 6` : 'No injury: fit to play';
  if (id === 'team') return `${c.hired.size} of ${D.STAFF.length} staff hired`;
  if (id === 'deals') return `${D.AGENTS.find((a) => a.id === c.agent)?.n || 'No'} agent · ${c.club}`;
  return `${u.acad.length} students · ${D.AUCTIONS.length} auctions (demo)`;
}
const C_tag = (id) => (id === 'week' ? `Week ${S.career.wk}` : id === 'body' && S.career.body.injury ? 'Recovering' : id === 'tour' && C_curOpen() >= 0 && !S.career.entered ? 'Open' : '');
C_VIEWS.home = () => {
  const c = S.career, u = S.C_ui;
  const cards = C_SECS.map(([id, l, i]) => K.card(l, i, { act: 'cr_open', v: id, cls: 'tilt', sub: C_status(id), tag: C_tag(id), primary: id === u.lastSec }));
  return `<div class="cr cr-home"><header class="cr-h">${K.ribbon('Career', `Season ${c.season} · Week ${c.wk} · ${esc(c.club)}`)}<span class="sp"></span>${C_chips()}</header>
    <div class="cr-cards">${cards.join('')}</div><div class="cr-dots">${C_SECS.map(() => '<i></i>').join('')}</div></div>`;
};
C_AFTER.home = (el) => {
  const cards = PB.$$('.cr-cards .mcard', el), dots = PB.$$('.cr-dots i', el);
  const sel = (c) => cards.forEach((x, i) => { x.classList.toggle('sel', x === c); dots[i]?.classList.toggle('on', x === c); });
  cards.forEach((c) => { c.addEventListener('mouseenter', () => sel(c)); c.addEventListener('focus', () => sel(c)); });
  sel(cards[Math.max(0, C_SECS.findIndex((x) => x[0] === S.C_ui.lastSec))]);
};

// ---- section frame ------------------------------------------------------------------------------------------
const C_frame = (sec, kicker, body, o = {}) => {
  const sub = C_SUBS[sec] ? `<div class="cr-sub">${K.tabs(C_SUBS[sec], C_sub(sec), 'cr_sub')}</div>` : '';
  return `<div class="cr cr-${sec} ${o.cls || ''}"><header class="cr-h">${K.btn('Career', { k: 'ghost', size: 'sm', icon: 'back', act: 'cr_home', cls: 'cr-bk' })}${K.ribbon(C_TITLE[sec], kicker)}<span class="sp"></span>${o.head || ''}${C_chips()}</header>${sub}<div class="cr-main ${o.main || ''}">${body}</div></div>`;
};

// ---- WEEK: a calm three-step plan, then Confirm -> Start -> Play event -> Next week ----------------------------
const C_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const C_EVE_IC = { quiet: 'moon', dinner: 'food', party: 'star', early: 'clock', tactics: 'target', film: 'camera' };
const C_FOOD_IC = { bal: 'food', prot: 'dumbbell', carb: 'bolt', light: 'heart' };
const C_FOODS_TXT = { bal: 'Good all-round fuel for any week.', prot: 'Helps muscles recover after hard sessions.', carb: 'Fuel for long matches. Best before an open.', light: 'Easy on the body when you are recovering.' };
const C_opt = (o) => `<button class="cr-opt ${o.on ? 'on' : ''}" data-act="${o.act}" data-v="${o.id}" aria-pressed="${o.on}"><span class="oi">${ic(o.icon)}</span><b>${o.name}</b>${o.desc ? `<small>${o.desc}</small>` : ''}${C_hints(o.hints)}${o.on ? `<i class="mk">${o.n || ic('check')}</i>` : ''}</button>`;
const C_pickSummary = () => { const c = S.career; return [c.day.length ? c.day.map((d) => C_act(d)[1]).join(' + ') : 'Pick up to two', C_eve(c.eve)[1], C_food(c.food)[1]]; };
function C_eventLine() {
  const c = S.career, i = C_curOpen();
  if (i < 0) return `<span class="cr-evl">${ic('flag')}<span>No open this week.</span></span>`;
  const o = D.TOUR[i], inn = c.entered === o.n;
  return `<span class="cr-evl ${inn ? 'ok' : ''}">${ic(inn ? 'check' : 'flag')}<span>${inn ? `You are in ${esc(o.n)}.` : `Not entered in ${esc(o.n)}. Entries close when the week starts.`}</span></span>${inn ? '' : K.btn('Enter open', { k: 'ghost', size: 'sm', act: 'center', v: o.n })}`;
}
function C_planFlow() {
  const c = S.career, u = S.C_ui, step = u.step, sum = C_pickSummary();
  const steps = [['Daytime', sum[0]], ['Evening', sum[1]], ['Food', sum[2]]];
  const stepper = `<div class="cr-steps" role="tablist">${steps.map(([l, s], i) => `<button role="tab" class="${i === step ? 'on' : ''} ${i < step ? 'done' : ''}" aria-selected="${i === step}" data-act="cr_step" data-v="${i}"><i>${i < step ? ic('check') : i + 1}</i><span><b>${l}</b><small>${esc(s)}</small></span></button>`).join('')}</div>`;
  let title, aside, body;
  if (step === 0) {
    title = 'Daytime'; aside = `<span class="cr-count ${c.day.length === 2 ? 'full' : ''}">${c.day.length} of 2</span> ${K.btn('', { k: 'ghost', size: 'sm', icon: 'back', act: 'cr_scroll', v: -1, attrs: 'aria-label="Scroll left"', cls: 'cr-arw' })}${K.btn('', { k: 'ghost', size: 'sm', icon: 'next', act: 'cr_scroll', v: 1, attrs: 'aria-label="Scroll right"', cls: 'cr-arw' })}`;
    body = `<div class="cr-rail scroll-keep">${D.DAY_ACTS.map((a) => C_opt({ act: 'cday', id: a[0], icon: a[4], name: a[1], desc: a[2], hints: a[5], on: c.day.includes(a[0]), n: c.day.indexOf(a[0]) + 1 })).join('')}</div>`;
  } else if (step === 1) {
    title = 'Evening'; aside = 'Pick one';
    body = `<div class="cr-row6">${D.EVENINGS.map((e) => C_opt({ act: 'ceve', id: e[0], icon: C_EVE_IC[e[0]], name: e[1], hints: e[2].split(' · '), on: c.eve === e[0] })).join('')}</div>`;
  } else {
    title = 'Food plan'; aside = 'Hints, never rules';
    body = `<div class="cr-row4">${D.FOODS.map((f) => C_opt({ act: 'cfood', id: f[0], icon: C_FOOD_IC[f[0]], name: f[1], desc: C_FOODS_TXT[f[0]], hints: [f[2].replace(/^↑/, '↑ ')], on: c.food === f[0] })).join('')}</div>`;
  }
  const cta = step < 2 ? K.btn(`Next: ${['Evening', 'Food'][step]}`, { k: 'pri', size: 'lg', icon: 'next', act: 'cr_next', primary: true }) : K.btn('Confirm plan', { k: 'pri', size: 'lg', icon: 'check', act: 'cplan', primary: true });
  return `${stepper}<section class="cr-sec">${K.panel(title, body, { aside, cls: 'cr-pick' })}</section>
    <footer class="cr-foot">${C_eventLine()}<span class="sp"></span><small>No timer. Your last plan is remembered.</small>${cta}</footer>`;
}
const C_dayIc = (k) => ['calendar', 'moon', 'calendar', 'food', 'target', 'trophy', 'chart'][k];
function C_strip() {
  const c = S.career, u = S.C_ui, ph = c.phase, i = C_curOpen(), pending = c.entered && !u.played;
  const today = ph === 'week' ? (pending ? 5 : 6) : -1;
  const [d1, d2] = c.day.map(C_act), eve = C_eve(c.eve), fd = C_food(c.food), plan = S.career.plan;
  const tiles = [
    [d1 ? d1[4] : 'sun', 'Daytime 1', d1 ? d1[1] : 'Free day'], [C_EVE_IC[c.eve], 'Evening', eve[1]], [d2 ? d2[4] : 'sun', 'Daytime 2', d2 ? d2[1] : 'Free day'],
    [C_FOOD_IC[c.food], 'Food', fd[1]], ['target', 'Game plan', C_PLAN_NAME(plan)], [c.entered ? 'trophy' : 'flag', 'Event', c.entered || (i >= 0 ? 'Not entered' : 'No event')], ['chart', 'Results', ph === 'week' ? 'Ready' : 'After the event'],
  ];
  return `<div class="cr-strip ${u.anim === 'start' ? 'run' : ''}" aria-label="Your week">${tiles.map(([icon, lab, t], k) => `<div class="cr-day ${k < today ? 'done' : ''} ${k === today ? 'today' : ''}" style="--k:${k}"><em>${C_DAYS[k]}</em><i>${ic(icon)}</i><small>${lab}</small><b>${esc(t)}</b>${k < today ? `<u>${ic('check')}</u>` : ''}</div>`).join('')}</div>`;
}
const C_PLAN_NAME = (id) => ({ backhand: 'Target a side', low: 'Keep it low', corners: 'Corner to corner', lob: 'Keep lobbing', slice: 'Keep slicing' }[id] || 'No plan');
function C_eventPanel() {
  const c = S.career, i = C_curOpen(), inj = c.body.injury;
  if (i < 0) {
    const k = D.TOUR.findIndex((x, n) => ['locked'].includes(C_openState(x, n).k)), nx = D.TOUR[k];
    return K.panel('This week’s event', K.empty('No open this week', nx ? `Next up: ${esc(nx.n)} in ${esc(nx.where)}, ${esc(nx.when)}.` : 'Check the Tour for what is next.', K.btn('See the tour', { k: 'ghost', size: 'sm', act: 'cr_open', v: 'tour' })), { cls: 'cr-evp' });
  }
  const o = D.TOUR[i], inn = c.entered === o.n, started = c.phase === 'week', opp = 'jake-hollis';
  const ctl = inn ? `<span class="cr-st ok">${ic('check')} You are in</span>${started ? '<small>The draw is made.</small>' : K.btn('Withdraw', { k: 'ghost', size: 'sm', act: 'cwithdraw' })}`
    : started ? '<span class="cr-st">Entries closed</span>' : `<span class="cr-st">Not entered yet</span>${K.btn('Enter open', { k: 'ghost', size: 'sm', icon: 'flag', act: 'center', v: o.n })}`;
  return K.panel('This week’s event', `<div class="cr-ev"><div class="eh"><b>${esc(o.n)}</b><small>${esc(o.where)} · ${ic('trophy')} ${o.pts} Tour Points · Pro controls</small></div>
    <div class="vs">${K.avatarChip('me', S.look.name, `Seed ${o.seed}`)}<i>VS</i>${K.avatarChip(opp, C_pname(opp), 'Rival · round of 16')}</div>
    ${inj && inn ? `<p class="cr-warn">${C_arrow('warn')}<span><b>${esc(inj.region)}</b> is at stage ${inj.stage}. Playing now can set you back a stage.</span></p>` : ''}
    <div class="ctl">${ctl}</div></div>`, { cls: 'cr-evp' });
}
function C_resultsPanel() {
  const u = S.C_ui, p = u.played, rows = (u.week?.rows || []).slice(), out = [];
  if (p) out.push(['trophy', `${p.win ? 'Won' : 'Lost'} ${p.you} to ${p.bot} · ${p.name}`, '', [`↑ ${C_money(p.prize)} prize`, `↑ ${p.tour} Tour Points`, `↑ Level ${p.lv1.toFixed(2)}`]]);
  if (p && p.setback) out.push(['shield', `Back to stage ${S.career.body.injury.stage}`, 'Played while injured', ['⚠ Setback']]);
  const all = [...out, ...rows].slice(0, 6);
  return K.panel('Week results', `<div class="cr-res">${all.map((r) => `<div class="rr"><i>${ic(r[0])}</i><span><b>${esc(r[1])}</b>${r[2] ? `<small>${esc(r[2])}</small>` : ''}</span>${C_hints(r[3], 3)}</div>`).join('')}</div>`, { cls: 'cr-evp', aside: p ? (p.win ? 'You won' : 'Tough day') : 'What changed' });
}
function C_weekLocked() {
  const c = S.career, u = S.C_ui, pending = c.entered && !u.played;
  const panel = c.phase === 'week' && !pending ? C_resultsPanel() : C_eventPanel();
  const cta = c.phase === 'planned' ? K.btn('Start week', { k: 'pri', size: 'lg', icon: 'play', act: 'cgo', primary: true })
    : pending ? K.btn('Play event', { k: 'pri', size: 'lg', icon: 'play', act: 'cplay', primary: true })
      : K.btn('Next week', { k: 'pri', size: 'lg', icon: 'next', act: 'cadvance', primary: true });
  const note = c.phase === 'planned' ? 'Starting locks your plan.' : pending ? 'Goes through the VS screen, toss and match. Pro controls.' : 'Week done. Move on when you are ready.';
  return `${C_strip()}<div class="cr-lower"><section class="cr-sec">${panel}</section><div class="cr-go"><small>${note}</small>${cta}</div></div>`;
}
C_VIEWS.week = () => {
  const c = S.career, locked = c.phase !== 'plan';
  const head = c.phase === 'planned' ? K.btn('Change plan', { k: 'ghost', size: 'sm', icon: 'swap', act: 'cr_edit' }) : c.phase === 'week' ? `<span class="cr-lock">${ic('lock')} Plan locked in</span>` : '';
  const kick = locked ? (c.phase === 'planned' ? 'Plan confirmed' : 'Week in progress') : 'Plan your week';
  return C_frame('week', `Season ${c.season} · Week ${c.wk} · ${kick}`, locked ? C_weekLocked() : C_planFlow(), { head, main: locked ? 'locked' : 'planning', cls: '' });
};

// ---- screen ---------------------------------------------------------------------------------------------------------------
const C_LAWS = {
  intro: [
    ['occam', 'Career is explained in three lines and "Start career" is the only big control on the page.'],
    ['mental', 'Weeks, opens, staff and clubs are the words every career mode already uses, so nothing new has to be learned.'],
    ['peakend', 'The first moment ends on one clear, lit button, so Career starts with a decision, not a manual.'],
  ],
  home: [
    ['hicks', 'Six cards, each one area. The old 11 tabs, four group pills and the stat strip are gone; only two small chips stay in the header.'],
    ['working', 'Every card shows one live line (Plan not confirmed, Left calf: stage 2 of 6), so you do not have to open a page to know what needs you.'],
    ['restorff', 'The card under the pointer or focus grows and lights teal. The last section you used is the one Enter opens.'],
    ['chunking', 'Team, Deals and Life each fold two or three areas behind one small tab row, so a page never shows more than one idea.'],
    ['jakobs', 'A row of tall cards that lead to one page each is the same pattern as the Home screen and as other sports-sim career menus.'],
  ],
  week: [
    ['chunking', 'Three small steps (Daytime, Evening, Food) instead of three big grids at once; the step row shows what you picked.'],
    ['restorff', 'One teal button changes with the stage of the week: Next, Confirm plan, Start week, Play event, Next week.'],
    ['tesler', 'Last week’s plan is remembered, so a returning player can press Confirm after one look.'],
    ['zeigarnik', 'The seven-day strip ticks off what is done and lights today once the week starts.'],
    ['working', 'Arrow chips say what each choice does, so you do not have to remember or calculate.'],
    ['fitts', 'The main button is 80 px tall and always bottom-right, away from the ghost Change plan and Withdraw buttons.'],
  ],
  tour: [
    ['proximity', 'Each open is one row with its week, points and state side by side; your standing sits in one panel on the right.'],
    ['goal', 'Locked opens show a bar from your Level to the one needed, and the pro bar shows how far your Tour Points are from 1,000.'],
    ['restorff', 'Only the open you can enter has a teal button; everything else is quiet.'],
    ['hicks', 'Eight rows and one action. Withdraw is a ghost button on the row, never next to the main one.'],
  ],
  body: [
    ['zeigarnik', 'The six-stage way back shows where you are and what is left; three pips show progress to the next stage.'],
    ['working', 'Stamina, load and mood are bands with a word (Good, Heavy), never hidden numbers. What helps and what causes a setback is on screen.'],
    ['region', 'The way back is one big region; condition and certificate share one supporting panel.'],
    ['attention', 'The body signal ("You rub your calf between points") is shown as a signal, not as advice.'],
  ],
  team: [
    ['chunking', 'One small tab row splits Staff from Analyst; each page does one job.'],
    ['similarity', 'Every staff member is the same tier card with a rating, a role and a weekly cost, so they compare at a glance.'],
    ['restorff', 'One teal button: Hire the selected person. Let go is a ghost button far from it.'],
    ['working', 'The analyst shows sample size and confidence beside every claim. With no data there is no claim.'],
  ],
  deals: [
    ['chunking', 'Agent, Club and National sit behind one small tab row instead of three more cards.'],
    ['hicks', 'Three agent tiers, three club offers, one tour decision: each page has at most three things to choose.'],
    ['tesler', 'Upgrading shows the exact price after the credit for your current tier, so there is nothing to work out.'],
    ['restorff', 'Leaving a club is always your choice and staying costs nothing; the page says so in one line.'],
  ],
  life: [
    ['chunking', 'People, Academy and Auctions share one tab row; each page keeps one subject.'],
    ['working', 'A relationship shows a trust band and a short record of causes, so you can see why it moved.'],
    ['peakend', 'An academy student grows only with weeks. Money buys slots and facilities, never a ready player.'],
    ['attention', 'Auctions carry a DEMO label on the page and on each card.'],
  ],
};
PB.screen('career', {
  title: 'Career', nav: 'career',
  get laws() { return !S.career.started ? C_LAWS.intro : (C_LAWS[C_sec()] || C_LAWS.home); },
  esc() { if (S.career.started && C_sec() !== 'home') { PB.acts.cr_home(); PB.refresh(); } else PB.home(); },
  enter() { if (S.C_ui.re) S.tab.career = 'home'; else if (!S.tab.career) S.tab.career = 'home'; C_settle(); },
  leave() { S.C_ui.re = true; queueMicrotask(() => { S.C_ui.re = false; }); },
  render() {
    if (!S.career.started) return C_intro();
    const sec = C_sec();
    return (C_VIEWS[sec] || C_VIEWS.home)();
  },
  after(el) {
    S.C_ui.anim = null;
    if (!S.career.started) return;
    const f = C_AFTER[C_sec()]; if (f) f(el);
  },
});
