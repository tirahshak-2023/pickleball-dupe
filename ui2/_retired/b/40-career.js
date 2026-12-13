// ROUTE B · Career (core). One screen, 11 tabs in 4 chunks. Tabs live in 41-44; this file holds helpers, the weekly sim,
// the header (stat strip), the grouped tab strip, the bottom-right action dock and the first-time intro.
const C_C = () => S.career;
S.crui = S.crui || { step: 'day', ev: null };
const C_money = (n) => (n < 0 ? '-$' : '$') + PB.fmt(Math.abs(n));
const C_day = (id) => D.DAY_ACTS.find((a) => a[0] === id);
const C_EVI = { quiet: 'mail', dinner: 'food', party: 'star', early: 'moon', tactics: 'target', film: 'camera' };
const C_FOODI = { bal: 'food', prot: 'dumbbell', carb: 'bolt', light: 'sun' };
const C_chip = (s) => `<span class="cr-chip ${s[0] === '↑' ? 'up' : s[0] === '↓' ? 'dn' : s[0] === '⚠' ? 'wn' : ''}">${esc(s)}</span>`;
const C_chips = (list) => `<span class="cr-chips">${list.map(C_chip).join('')}</span>`;
// segmented skewed meter (stamina, trust, confidence): v is 0 to 100
const C_seg = (v, o = {}) => { const n = o.n || 10, on = Math.round(PB.clamp(v, 0, 100) / 100 * n); return `<span class="cr-seg ${o.cls || ''}" style="--c:${o.col || 'var(--cy)'}">${Array.from({ length: n }, (_, i) => `<i class="${i < on ? 'on' : ''}"></i>`).join('')}</span>`; };
const C_band = (v, names) => names[Math.min(names.length - 1, Math.floor(PB.clamp(v, 0, 99.9) / (100 / names.length)))];
const C_tag = (t, cls = '') => `<span class="cr-tag ${cls}">${t}</span>`;

// ---- tour ranking: the field is fixed demo data, you sit among it by Tour Points ----------------------------------
const C_FIELD = [['the-wall', 1920], ['jake-hollis', 1740], ['anna-lindqvist', 1610], ['raj-mehta', 1485], ['mia-santos', 1290], ['ben-whitlock', 1150], ['kwame-mensah', 1040], ['sofia-rossi', 920], ['lena-voss', 780], ['diego-ramos', 700], ['aiko-tanaka', 610], ['sam-carter', 470], ['noor-haddad', 420], ['max-keller', 330], ['tom-oduya', 250], ['priya-nair', 180]];
const C_table = (c) => [...C_FIELD.map(([id, p]) => ({ id, p, name: D.RV[id].name })), { id: 'me', p: c.tourPts, name: S.look.name, me: true }].sort((a, b) => b.p - a.p).map((r, i) => ({ ...r, rank: i + 1 }));
const C_myRank = (c) => C_table(c).find((r) => r.me).rank;

// ---- injury: the staged return (spec 9.6) -----------------------------------------------------------------------------
const C_STAGES = [
  { n: 'Protect', help: 'Rest, diet, sleep', bad: 'Weights, drills, parties', ok: ['recover'], no: ['hard', 'weights', 'machine'], eveOk: ['early', 'quiet'], eveNo: ['party'], staff: 'Physio' },
  { n: 'Recover', help: 'Massage, physio sessions, yoga', bad: 'Heavy weights, matches', ok: ['recover', 'yoga'], no: ['hard', 'weights', 'games'], eveOk: ['early'], eveNo: ['party'], staff: 'Physio and massage therapist' },
  { n: 'Rebuild', help: 'Weight training, strength work, low-impact cardio, a diet plan', bad: 'Matches, late nights', ok: ['weights', 'foot'], no: ['games', 'hard'], eveOk: ['early'], eveNo: ['party'], staff: 'Strength trainer' },
  { n: 'Return drills', help: 'Ball-machine and footwork drills', bad: 'Matches', ok: ['machine', 'foot', 'tech'], no: ['games'], eveOk: [], eveNo: ['party'], staff: 'Nutritionist' },
  { n: 'Practice games', help: 'Practice sets with teammates', bad: 'Rushing straight to a match', ok: ['games'], no: [], eveOk: [], eveNo: ['party'], staff: 'Nutritionist' },
  { n: 'Clearance', help: 'The physio issues the certificate', bad: 'Nothing', ok: [], no: [], eveOk: [], eveNo: [], staff: 'Physio' },
];
const C_CERT = { fit: ['Fit', 'check'], restrictions: ['Fit with restrictions', 'info'], unfit: ['Unfit', 'x'] };
const C_certFor = (stage) => (stage <= 1 ? 'unfit' : stage >= 6 ? 'fit' : 'restrictions');
const C_inj = (c) => c.body.injury;
const C_stage = (c) => (C_inj(c) ? C_STAGES[PB.clamp(C_inj(c).stage, 1, 6) - 1] : null);
// How the current picks sit against the stage: names of helpful and risky picks (shown as hints, never rules)
const C_assess = (c) => {
  const st = C_stage(c), r = { good: [], bad: [] };
  if (!st) return r;
  c.day.forEach((id) => { const n = C_day(id)[1]; if (st.ok.includes(id)) r.good.push(n); if (st.no.includes(id)) r.bad.push(n); });
  const en = D.EVENINGS.find((e) => e[0] === c.eve);
  if (en && st.eveOk.includes(c.eve)) r.good.push(en[1]); if (en && st.eveNo.includes(c.eve)) r.bad.push(en[1]);
  return r;
};

// ---- the week plays out when you press Start week: body, injury, money, and a readable report -----------------------------
const C_FX = { hard: [-6, 18, -2], tech: [-2, 8, 1], foot: [-3, 10, 0], weights: [-3, 10, 0], yoga: [3, -8, 3], recover: [5, -12, 2], spons: [-2, 2, 0], social: [0, -4, 6], games: [-4, 12, 3], machine: [-3, 10, 0] };
const C_EFX = { quiet: [0, -4, 4], dinner: [0, 2, 4], party: [-2, 10, 8], early: [4, -10, -1], tactics: [0, 0, 1], film: [0, 2, 0] };
const C_sim = (c) => {
  const b = c.body, pre = { stamina: b.stamina, load: b.load, mood: b.mood };
  const parts = { 0: [], 1: [], 2: [] }, add = (name, fx) => fx.forEach((d, i) => { if (d) parts[i].push([name, d]); });
  c.day.forEach((id) => add(C_day(id)[1], C_FX[id] || [0, 0, 0]));
  const ev = D.EVENINGS.find((e) => e[0] === c.eve); if (ev) add(ev[1], C_EFX[c.eve] || [0, 0, 0]);
  if (c.food === 'light') add('Light and clean food', [0, -3, 0]);
  if (c.hired.has('massage')) add('Massage therapist', [2, 0, 0]);
  add('A normal week', [3, -6, 0]);
  const tot = [0, 1, 2].map((i) => parts[i].reduce((s, [, d]) => s + d, 0));
  b.stamina = PB.clamp(b.stamina + tot[0], 5, 100); b.load = PB.clamp(b.load + tot[1], 0, 100); b.mood = PB.clamp(b.mood + tot[2], 5, 100);
  const why = (i, up) => parts[i].filter(([, d]) => (up ? d > 0 : d < 0)).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 2).map(([n]) => n).join(' and ');
  const dir = (d) => (d > 2 ? 'up' : d < -2 ? 'down' : 'same');
  const mv = (i, name, a, z, bands) => { const x = C_band(a, bands), y = C_band(z, bands), ar = tot[i] > 2 ? '↑' : tot[i] < -2 ? '↓' : '→'; return x === y ? `${ar} ${name}: ${y}, ${tot[i] > 2 ? 'rising' : tot[i] < -2 ? 'easing' : 'steady'}` : `${ar} ${name}: ${x} to ${y}`; };
  const rep = [
    { k: 'Stamina', d: dir(tot[0]), chip: mv(0, 'Stamina', pre.stamina, b.stamina, ['Empty', 'Low', 'Fair', 'Strong', 'Peak']), why: tot[0] > 2 ? why(0, true) : tot[0] < -2 ? why(0, false) : 'Training and rest roughly cancelled out' },
    { k: 'Load', d: dir(tot[1]), chip: mv(1, 'Load', pre.load, b.load, ['Light', 'Moderate', 'Heavy', 'Red zone']), why: tot[1] > 2 ? why(1, true) : tot[1] < -2 ? why(1, false) : 'A steady week' },
    { k: 'Mood', d: dir(tot[2]), chip: mv(2, 'Mood', pre.mood, b.mood, ['Low', 'Flat', 'Settled', 'Good', 'Buzzing']), why: tot[2] > 2 ? why(2, true) : tot[2] < -2 ? why(2, false) : 'Nothing moved it much' },
  ];
  if (c.day.includes('spons')) { c.money += 600; rep.push({ k: 'Money', d: 'up', chip: '↑ Sponsor event +$600', why: 'Appearance fee paid into Career money' }); }
  const inj = C_inj(c);
  if (inj) {
    const st = C_stage(c), a = C_assess(c), helps = a.good.length, hurts = a.bad.length;
    const hasPhysio = c.hired.has('physio');
    let delta = 0;
    if (hurts >= 2) delta = -1; else if (hurts === 0 && (helps >= 2 || (helps >= 1 && hasPhysio))) delta = 1;
    const was = inj.stage; inj.stage = PB.clamp(inj.stage + delta, 1, 6);
    const note = delta > 0 ? `${a.good.join(' and ')}${hasPhysio ? ', with your physio' : ''} moved you on` : delta < 0 ? `${a.bad.join(' and ')} sent you back` : hurts ? `${a.bad[0]} held you at this stage` : `Nothing this week helped enough${hasPhysio ? '' : ' (no physio to speed it up)'}`;
    rep.push({ k: 'Injury', d: delta > 0 ? 'up' : delta < 0 ? 'down' : 'same', chip: `${delta > 0 ? '↑' : delta < 0 ? '↓' : '→'} ${inj.region}: ${C_STAGES[was - 1].n}${delta ? ' to ' + C_STAGES[inj.stage - 1].n : ', no change'}`, why: note });
    b.cert = C_certFor(inj.stage);
    if (inj.stage >= 6) { rep.push({ k: 'Physio', d: 'up', chip: '↑ Certificate: Fit', why: 'Your physio signed you off. Stage 6, Clearance.' }); c.cleared = inj.region; b.injury = null; }
    else if (c.entered != null && inj.stage < 5) rep.push({ k: 'Risk', d: 'warn', chip: '⚠ Entered before Practice games', why: 'Playing an open at this stage raises re-injury risk.' });
  }
  c.report = rep;
};
{
  const A = PB.acts;
  const wrap = (name, fn) => { const orig = A[name]; A[name] = (a, el, e) => fn(orig, a, el, e); };
  wrap('cgoOk', (o, a, el, e) => { C_sim(C_C()); return o(a, el, e); });
  wrap('cplay', (o, a, el, e) => { const c = C_C(); c.rankBefore = C_myRank(c); return o(a, el, e); });
  wrap('center', (o, a, el, e) => { if (C_C().phase === 'week') { PB.toast('Entries lock when the week starts', 'bad'); return; } return o(a, el, e); });
  wrap('cwithdraw', (o, a, el, e) => { if (C_C().phase === 'week') { PB.toast('Entries lock when the week starts', 'bad'); return; } return o(a, el, e); });
  wrap('cadvance', (o, a, el, e) => {
    const c = C_C(), club = D.CLUBS.find((x) => x.n === c.club), pay = club ? +club.pay.replace(/[^\d]/g, '') : 0;
    const staff = D.STAFF.filter((s) => c.hired.has(s[0])).reduce((n, s) => n + s[3], 0);
    let rushed = false;
    if (c.entered != null && c.eventDone === c.wk && C_inj(c) && C_inj(c).stage < 5) { rushed = true; C_inj(c).stage = Math.max(1, C_inj(c).stage - 1); c.body.cert = C_certFor(C_inj(c).stage); }
    c.money += pay - staff; c.lastWeek = { pay, staff, rushed };
    const r = o(a, el, e);
    c.entered = null; c.eventDone = null; c.report = null; c.result = null; S.crui.step = 'day';
    if (rushed) PB.toast('You rushed back: the calf went back a stage', 'bad');
    return r;
  });
  A.cr_step = ({ v }) => { S.crui.step = v; };
  A.cr_next = () => { const o = ['day', 'eve', 'food', 'review'], i = o.indexOf(S.crui.step); S.crui.step = o[Math.min(3, i + 1)]; };
  A.cr_prev = () => { const o = ['day', 'eve', 'food', 'review'], i = o.indexOf(S.crui.step); S.crui.step = o[Math.max(0, i - 1)]; };
  A.cr_edit = () => { C_C().phase = 'plan'; S.crui.step = 'review'; };
  A.cr_suggest = () => {
    const c = C_C(), st = C_stage(c);
    if (st) { c.day = [...new Set([...st.ok, ...['recover', 'yoga', 'tech', 'foot'].filter((x) => !st.no.includes(x))])].slice(0, 2); c.eve = st.eveOk[0] || 'early'; c.food = 'light'; }
    else { c.day = ['tech', 'foot']; c.eve = 'early'; c.food = 'bal'; }
    PB.toast('Physio picks are in your plan');
  };
  A.cr_open = ({ v }) => { C_open(v); };
  A.cr_goto = ({ v }) => { const [s, sub] = v.split(':'); C_open(s, sub); };
  A.cr_sub = ({ v }) => { S.tab.careerSub = v; S.crui.sub[S.tab.career] = v; };
  A.cr_return = () => { A.cr_suggest(); C_open('week'); S.crui.step = 'review'; };
  A.cr_ev = ({ v }) => { S.crui.ev = +v; };
  A.cr_fire = ({ v }) => { C_C().hired.delete(v); PB.toast('Contract ended. Nothing is held against you.'); return 'close'; };
  A.cr_hire = ({ id }) => { const c = C_C(), s = D.STAFF.find((x) => x[0] === id); if (c.hired.has(id)) return; if (c.money < s[3]) { PB.toast('Not enough Career money', 'bad'); return; } c.hired.add(id); PB.toast(`${s[1]} joins your team`); PB.sfx('coin'); };
  A.cr_firecfm = ({ id }) => { const s = D.STAFF.find((x) => x[0] === id); PB.confirm(`Let the ${s[1].toLowerCase()} go?`, `<p>The contract ends at once and the effect stops: <b>${esc(s[2])}</b>.</p><p>You can hire again any time.</p>`, 'End contract', 'cr_fire', { v: id }); return false; };
}

// ---- pages: a card hub (home) and six focused pages inside the same screen. Merged areas get ONE small sub-tab row. ---------
const C_PAGES = ['home', 'week', 'tour', 'body', 'team', 'deals', 'life'];
const C_SUBS = { team: [['staff', 'Staff'], ['analyst', 'Analyst']], deals: [['agent', 'Agent'], ['club', 'Club'], ['national', 'National']], life: [['people', 'People'], ['academy', 'Academy'], ['auctions', 'Auctions']] };
const C_TITLE = { week: 'This week', tour: 'Tour', body: 'Body', team: 'Team', deals: 'Deals', life: 'Life' };
S.crui.sub = S.crui.sub || {};
const C_nowEv = () => { const i = D.TOUR.findIndex((e) => e.now), r = C_C().tourRes; return i >= 0 && !(r && r[i]) ? i : -1; };
// Opening a page leaves a "home" marker in the history, so Back and Esc always go up exactly one level (page -> home -> hub).
const C_open = (sec, sub) => {
  if (sec !== 'home') { const top = PB.hist[PB.hist.length - 1]; if (!(top && top[0] === 'career')) PB.hist.push(['career', { tab: 'home' }]); }
  S.tab.career = sec;
  if (C_SUBS[sec]) { if (sub) S.crui.sub[sec] = sub; S.tab.careerSub = S.crui.sub[sec] || C_SUBS[sec][0][0]; }
};
const C_sub = (tab) => { const o = C_SUBS[tab]; if (!o) return null; const s = S.tab.careerSub; return o.some(([id]) => id === s) ? s : (S.crui.sub[tab] || o[0][0]); };

// What each card says, live (one line + a small second line)
const C_status = (c) => {
  const ne = C_nowEv(), played = c.eventDone === c.wk, inj = C_inj(c), st = C_stage(c), agent = D.AGENTS.find((a) => a.id === c.agent);
  const ev = D.TOUR.find((e) => e.now), tr = c.tourRes && c.tourRes[D.TOUR.indexOf(ev)];
  C_ensureWorld();
  const week = c.phase === 'plan' ? ['Plan not confirmed', `${c.day.length} of 2 days picked`] : c.phase === 'planned' ? ['Plan confirmed, ready to start', 'You can still edit it'] : c.entered != null && !played ? ['Week under way: event today', 'Play it from Tour'] : played ? ['Event played: report ready', 'Advance when you are ready'] : ['Week under way', 'No event entered'];
  const tour = ne >= 0 ? [`${ev.n}: ${c.entered == null ? 'entry open' : 'entered'}`, `Rank ${C_myRank(c)} of ${C_table(c).length} · ${PB.fmt(c.tourPts)} Tour Points`] : [`${ev.n}: ${tr ? tr.text.replace('Done · ', '').toLowerCase() : 'done'}`, `Rank ${C_myRank(c)} of ${C_table(c).length} · next entry later`];
  const body = inj ? [`${inj.region}: stage ${inj.stage} of 6`, `${st.n} · ${C_CERT[c.body.cert][0]}`] : ['Fit and healthy', `Stamina ${C_band(c.body.stamina, ['empty', 'low', 'fair', 'strong', 'peak'])}`];
  const team = [`${c.hired.size} of ${D.STAFF.length} staff hired`, c.hired.has('analyst') ? 'Analyst on the team' : 'No analyst yet'];
  const deals = [`${agent ? agent.n : 'No'} agent · ${c.club}`, `National squad: ${c.national ? 'available' : 'declined'}`];
  const life = [`${D.PEOPLE.length} stories · ${c.acad ? c.acad.length : D.ACADEMY.length} students`, `${D.AUCTIONS.length} club auctions (demo)`];
  return [['week', 'calendar', 'Plan', '#35d6ff', week], ['tour', 'trophy', 'Compete', '#ffc247', tour], ['body', 'heart', 'Health', '#ff5a8a', body], ['team', 'user', 'Staff and scouting', '#38d98a', team], ['deals', 'briefcase', 'Agent, club, national', '#8f9bff', deals], ['life', 'friends', 'People, academy, auctions', '#c07bff', life]];
};
// The one orange button on the home page: the next step of the week
const C_next = (c) => {
  const played = c.eventDone === c.wk;
  if (c.phase === 'plan') return { v: 'week', label: 'Plan this week', icon: 'calendar' };
  if (c.phase === 'planned') return { v: 'week', label: 'Start this week', icon: 'play' };
  if (c.entered != null && !played) return { v: 'tour', label: 'Go to the event', icon: 'flag' };
  return { v: 'week', label: 'See week report', icon: 'check' };
};
const C_home = (c) => {
  const nx = C_next(c).v;
  return `<div class="cr2-cards">${C_status(c).map(([id, icon, kick, col, [line, sub]]) => `<button class="cc ${id}" style="--ac:${col}" data-act="cr_open" data-v="${id}" aria-label="${C_TITLE[id]}: ${esc(line)}"><i class="wm">${ic(icon)}</i><small>${kick}</small><b>${C_TITLE[id]}</b><em>${esc(line)}</em><u>${esc(sub)}</u>${id === nx ? '<s>Next step</s>' : ''}<span class="go">Open</span></button>`).join('')}</div>`;
};

// ---- the one primary action lives bottom-right on every page ---------------------------------------------------------------
const C_upBtn = (label = 'Back to Career') => K.btn(label, { k: 'pri', back: true, primary: true, icon: 'back', size: 'lg' });
const C_dock = (tab, c, sub) => {
  const ne = C_nowEv(), played = c.eventDone === c.wk, ghost = (l, a) => K.btn(l, { k: 'ghost', act: a });
  if (tab === 'home') { const n = C_next(c); return K.btn(n.label, { k: 'pri', act: 'cr_open', v: n.v, primary: true, size: 'lg', icon: n.icon }); }
  if (tab === 'week') {
    if (c.phase === 'plan') {
      const s = S.crui.step || 'day', back = s === 'day' ? '' : ghost('Back', 'cr_prev');
      if (s === 'day') return K.btn('Next: Evening', { k: 'pri', act: 'cr_next', primary: true, size: 'lg', off: !c.day.length, icon: 'next' });
      if (s === 'eve') return back + K.btn('Next: Food', { k: 'pri', act: 'cr_next', primary: true, size: 'lg', icon: 'next' });
      if (s === 'food') return back + K.btn('Review week', { k: 'pri', act: 'cr_next', primary: true, size: 'lg', icon: 'next' });
      return back + K.btn('Confirm plan', { k: 'pri', act: 'cplan', primary: true, size: 'lg', off: !c.day.length, icon: 'check' });
    }
    if (c.phase === 'planned') return ghost('Edit plan', 'cr_edit') + K.btn('Start week', { k: 'pri', act: 'cgo', primary: true, size: 'lg', icon: 'play' });
    if (c.entered != null && !played) return K.btn('Play event', { k: 'pri', act: 'cplay', primary: true, size: 'lg', icon: 'play' });
    return K.btn(`Advance to week ${c.wk + 1}`, { k: 'pri', act: 'cadvance', primary: true, size: 'lg', icon: 'next' });
  }
  if (tab === 'tour' && ne >= 0) {
    if (c.entered == null && c.phase !== 'week') return K.btn(`Enter ${D.TOUR[ne].n}`, { k: 'pri', act: 'center', v: ne, primary: true, size: 'lg', icon: 'flag' });
    if (c.entered != null && c.phase === 'week' && !played) return K.btn('Play event', { k: 'pri', act: 'cplay', primary: true, size: 'lg', icon: 'play' });
    if (c.entered != null && c.phase !== 'week') return K.btn(c.phase === 'plan' ? 'Plan the week' : 'Start the week', { k: 'pri', act: 'cr_open', v: 'week', primary: true, size: 'lg', icon: 'calendar' });
  }
  if (tab === 'body' && C_inj(c) && c.phase === 'plan') return K.btn('Plan my return week', { k: 'pri', act: 'cr_return', primary: true, size: 'lg', icon: 'heart' });
  if ((tab === 'team') && !c.hired.has('analyst')) { const s = D.STAFF.find((x) => x[0] === 'analyst'); return K.btn(`Hire analyst · $${s[3]} / wk`, { k: 'pri', act: 'cr_hire', d: { id: 'analyst' }, primary: true, size: 'lg', icon: 'chart' }); }
  return C_upBtn();
};

// ---- screen --------------------------------------------------------------------------------------------------------------------
const C_TAB = {};
PB.screen('career', {
  title: 'Career', nav: 'hub', cls: 'cr-scene',
  laws: [
    ['hicks', 'The home page is six cards, nothing else. Each page below it holds one job, so a decision never has more than a handful of choices.'],
    ['chunking', 'Staff, Deals and Life each merge two or three old tabs under ONE small sub-tab row; the 11-tab strip and the stat plates are gone.'],
    ['restorff', 'Exactly one orange button, always bottom-right, and on the home page it is the next step of your week. The card it leads to wears a "Next step" tag.'],
    ['zeigarnik', 'Each card shows its live state ("Plan not confirmed", "Left calf: stage 2 of 6"), and the week steps show Daytime 2/2 and ticks, so unfinished things stay visible.'],
    ['working', 'Hidden numbers are bands (Moderate, Strong), choices show effects as arrows, and the one-line status on a card saves opening the page to check.'],
    ['jakobs', 'Card menus that open one focused page are how console sports games (FIFA, Real Cricket) do career modes. Back and Esc go up exactly one level.'],
  ],
  enter(p) {
    const c = C_C(), r = S.res;
    if (p && p.tab) S.tab.career = p.tab;
    if (!C_PAGES.includes(S.tab.career)) S.tab.career = 'home';
    if (c.started && r && r.career && !r.applied && S.session?.kind === 'career') {
      r.applied = true;
      const lvUp = r.win ? 0.06 : 0.02;
      c.money += r.career.prize; c.tourPts += r.career.tour; c.level = +(c.level + lvUp).toFixed(2); c.eventDone = c.wk;
      c.result = { win: r.win, you: r.you, bot: r.bot, gw: r.gw, prize: r.career.prize, tour: r.career.tour, lv: lvUp, rankBefore: c.rankBefore ?? C_myRank(c), rankAfter: C_myRank(c) };
      const ne = C_nowEv(); c.tourRes = c.tourRes || {}; if (ne >= 0) c.tourRes[ne] = { wk: c.wk, text: r.win ? 'Done · Won round of 16' : 'Done · Lost round of 16' };
      S.tab.career = 'week';
    }
    if (c.started && S.tab.career !== 'home') { const top = PB.hist[PB.hist.length - 1]; if (!(top && top[0] === 'career')) PB.hist.push(['career', { tab: 'home' }]); }
  },
  render() {
    const c = C_C();
    if (!c.started) return C_intro(c);
    const tab = C_PAGES.includes(S.tab.career) ? S.tab.career : 'home', sub = C_sub(tab);
    const title = tab === 'home' ? 'Career' : C_TITLE[tab];
    const body = tab === 'home' ? C_home(c) : C_PAGE[tab](c, sub);
    return `<div class="cr2 ${tab === 'home' ? 'home' : ''} ${sub ? 'has-sub' : ''}">
      <div class="cr2-head">${K.ribbon(title, `Season ${c.season} · Week ${c.wk}`)}<div class="cr2-chips"><span><small>Career Level</small><b class="num">${c.level.toFixed(2)}</b></span><span><small>Career money</small><b class="num">${C_money(c.money)}</b></span></div></div>
      ${sub ? `<div class="cr2-sub">${K.tabs(C_SUBS[tab], sub, 'cr_sub')}</div>` : ''}
      <div class="cr2-body cr2-${tab}">${body}</div><div class="cr-dock">${C_dock(tab, c, sub)}</div></div>`;
  },
});
// page renderers are filled in by 41 to 45: C_PAGE.week(c), .tour(c), .body(c), .team(c, sub), .deals(c, sub), .life(c, sub)
const C_PAGE = {};

// ---- first-time intro (no characters: Career is a menu of cards) ---------------------------------------------------------------
function C_intro(c) {
  const rows = [
    ['calendar', 'Weeks, not timers', 'Plan two days and one evening. No energy timer, no rush.'],
    ['trophy', 'Eight opens a season', 'Tour Points set your seed. Seed 1 is the top.'],
    ['heart', 'Body, staff, people', 'Rest, food and company feed one hidden load. Injuries are never bought off.'],
  ];
  return `<div class="cr-intro">
    <div class="cr-ileft">${K.ribbon('Career', 'A separate game inside the game')}
      <div class="cr-feats">${rows.map(([i, t, s]) => `<div class="cr-feat"><i>${ic(i)}</i><b>${t}</b><em>${s}</em></div>`).join('')}</div>
      <div class="cr-areas">${['This week', 'Tour', 'Body', 'Team', 'Deals', 'Life'].map((l) => `<em><b>${l}</b></em>`).join('')}</div>
      <p class="cr-inote">Demo save: you join Harbor Smashers in Season ${c.season}, week ${c.wk}, with a coach, a physio and a strength trainer. Career money never turns into Coins.</p>
    </div>
    <div class="cr-dock">${K.btn('Not now', { k: 'ghost', back: true })}${K.btn('Start career', { k: 'pri', act: 'cstart', primary: true, size: 'lg', icon: 'play' })}</div>
  </div>`;
}
