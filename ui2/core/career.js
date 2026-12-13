// Career, on the real career simulation (src/career via PBGame.career). Shared by both routes and drawn with the
// route's own kit (K.btn / K.panel), so Route B and Route C each keep their look. Loaded after the route files,
// so these screens replace the prototype's career. Money is dollars ($), never Coins; effects are shown as
// hint arrows, never numbers; systems appear only once the career has revealed them (careerView gives null before).
//
// The week is a story lived day by day (owner, 2026-12-11):
//   plan:   seven days, each a day slot and an evening slot; the coach's pick fills them with a reason; Start week
//   days:   each day in turn: the session (play it as a short game, or just do it), the staff's notes, the evening
//   match:  on a match day: the physio's check, the coach's plan (follow it or play your own game), then the match
//   after:  care for the body (cool-down, ice bath, massage, physio) and small moments with partner and coach
//   report: the week's report; at the season's end, the season told in order before it
// After retiring, core/career-after.js takes over the screen (news, rest, "What next?", academy, club ownership).
(() => {
  const S = PB.S, CA = G.career, A = PB.acts;
  const SEC = ROUTE === 'b' ? 'sec' : 'ghost';
  const usd = (n) => `$${PB.fmt(Math.round(+n || 0))}`;
  const signed = (n) => `${n < 0 ? '−' : '+'}${usd(Math.abs(n))}`;
  const car = () => G.profile().career || null;
  const save = () => G.commit();
  const arrow = (h) => `<span class="rc-h ${h.dir === 'up' ? 'up' : 'dn'} ${h.big ? 'big' : ''} ${/injury|stress|fatigue|cost/.test(h.what || '') === (h.dir === 'up') ? 'bad' : 'good'}">${h.dir === 'up' ? '▲' : '▼'}${h.big ? (h.dir === 'up' ? '▲' : '▼') : ''} ${esc(h.text || h.what)}</span>`;
  const UI = S.rc = S.rc || {};
  Object.assign(UI, { form: UI.form || { age: 21, gender: 'f', nation: 'USA', hand: 'right' }, step: UI.step || {}, afterSeen: UI.afterSeen || {}, cer: UI.cer || 0 });
  const DISC = { singles: 'Singles', doubles: 'Doubles', mixed: 'Mixed doubles' };
  const KIND = { open: 'Open', league: 'Club league', national: 'National team', trial: 'Club trial', cup: 'Cup', tour: 'Tour event', finals: 'Finals' };
  const STATUS = { entries: 'Entries open', closed: 'Entries closed', drawn: 'Draw made', playing: 'This week', done: 'Finished', selected: 'Selected' };
  const QUALITY = (q) => (q == null ? '' : q >= 0.85 ? 'great session' : q >= 0.6 ? 'good session' : q >= 0.35 ? 'ordinary session' : 'poor session');
  const hints = (a) => (a || []).map(arrow).join('');
  const run = (plan, okText) => {
    const r = CA.planWeek(car(), plan) || {};
    if (!r.ok) PB.toast(esc(r.message || 'That did not work this week.'), 'bad');
    else if (okText) PB.toast(okText);
    save(); return r;
  };
  const say = (r, okText) => { if (r && r.ok === false) PB.toast(esc(r.message || 'That did not work.'), 'bad'); else if (okText) PB.toast(okText); save(); return r; };

  // ---- projection used by the hub card and the shell ----------------------------------------------------------
  PB.syncCareer = () => {
    const c = car();
    if (!c) { S.career = { started: false, locked: true, season: 1, wk: 1, next: null }; return; }
    const v = CA.careerView(c);
    S.career = { started: true, season: v.season, wk: v.weekOfSeason, next: v.upcoming?.[0]?.title || null, money: v.money, level: v.levelText, retired: !!v.retired, waiting: v.decisionsWaiting, view: v };
    if (v.staged) {
      // a staged career (2026-12-12): the hub says where you are in your own words, never the calendar of the tour
      const h = CA.careerHome(c);
      Object.assign(S.career, { staged: true, stage: h.stage, stageName: h.academy ? h.stageName : 'A coach is waiting', moment: !!h.moment, next: h.moment ? 'Your coach wants a word' : h.nextMatch ? `${h.nextMatch.title} · ${h.nextMatch.day}` : h.coach?.next?.text || null });
    }
  };
  // Career is locked until a coach notices you (owner, 2026-12-12): one plain line, no number
  PB.CAREER_LOCKED = 'Coaches are watching the players who keep winning.';

  // ---- pieces shared with core/career-after.js -------------------------------------------------------------
  const head = (v, right = '') => {
    const student = v.staged && v.stage === 'student';
    const phone = v.staged ? CA.storyPhone(car()) : [];
    const ph = phone.length ? `<button class="ibtn rc-phone" data-act="rcPhone" aria-label="Messages" title="Messages">${ic('mail')}${K.badge ? K.badge(phone.length) : `<i class="dotbadge">${phone.length}</i>`}</button>` : '';
    return `<div class="rc-head">${K.ribbon('Career', student ? `${esc(v.date)} · ${esc(CA.careerHome(car())?.stageName || 'Academy student')}` : `${esc(v.date)} · ${esc(v.title)}`)}<span class="sp"></span>
    <div class="rc-stats"><div><small>Money</small><b>${usd(v.money)}</b></div>${v.retired ? '' : `<div><small>Career Level</small><b>${esc(v.levelText)}${v.provisional ? '<em>?</em>' : ''}</b></div>${student ? '' : `<div><small>Rank</small><b>${typeof v.tourRank === 'number' ? '#' + PB.fmt(v.tourRank) : esc(v.rank || '—')}</b></div>`}`}</div>${ph}${right}</div>`;
  };
  const chip = (label, on, act, d, sub = '', off = false) => `<button class="rc-chip ${on ? 'on' : ''} ${off ? 'off' : ''}" data-act="${act}" ${dset(d)} aria-pressed="${on}">${on ? ic('check') : ''}<b>${esc(label)}</b>${sub}</button>`;
  const lines = (a) => (a || []).map((t) => `<p>${esc(typeof t === 'string' ? t : t.text || '')}</p>`).join('');
  const inboxTab = (v) => K.panel('Inbox', (v.inbox || []).slice().reverse().map((m) => `<article class="rc-msg ${m.read ? '' : 'new'}"><small>${esc(m.from?.name || m.from || 'Career')} · Week ${(m.week || 0) + 1}</small><b>${esc(m.title)}</b><p>${esc(m.text || '')}</p></article>`).join('') || '<p class="rc-note">No messages.</p>');
  PB.rc = { car, save, usd, signed, SEC, hints, head, chip, lines, UI, say, inboxTab };

  // ---- the week plan being edited (kept until the week changes) ---------------------------------------------
  const opts = () => CA.weekOptions(car()) || {};
  const draft = (o) => {
    if (!UI.days || UI.planWeek !== o.week) {
      const d = o.week7?.days || [];
      UI.days = Array.from({ length: 7 }, (_, i) => ({ day: d[i]?.day ?? null, evening: d[i]?.evening ?? null }));
      UI.food = [...(o.plan?.food || [])];
      UI.coach = !!o.week7?.coach; UI.planWeek = o.week;
    }
    return UI.days;
  };
  const coachOf = (o) => (o.staff?.team?.personal || []).find((m) => m.role === 'coach') || null;
  const nameIn = (list, id, none) => (id == null ? none : list?.find((x) => x.id === id)?.name || id);

  // ---- actions: planning ------------------------------------------------------------------------------------
  A.rcTab = ({ v }) => { S.tab.career = v; };
  A.rcSlotSet = ({ i, kind, id }) => {
    const o = opts(); draft(o);
    const item = id ? (o[kind] || []).find((x) => x.id === id) : null;
    if (item && item.available === false) { PB.toast(esc(item.reason || 'Not open to you this week'), 'bad'); return false; }
    UI.days[+i][kind] = id || null; UI.coach = false;
    return 'close';
  };
  A.rcFood = ({ id }) => {
    const o = opts(), i = UI.food.indexOf(id);
    if (i >= 0) UI.food.splice(i, 1); else { UI.food.push(id); while (UI.food.length > o.foodPicks) UI.food.shift(); }
  };
  A.rcPickUse = () => { const p = CA.coachPick(car()); if (!p?.ok) return 'close'; UI.days = p.days.map((d) => ({ day: d.day ?? null, evening: d.evening ?? null })); UI.coach = true; PB.toast('The week is planned. Change any day you like.'); return 'close'; };
  A.rcClearWeek = () => { UI.days = UI.days.map(() => ({ day: null, evening: null })); UI.coach = false; };
  A.rcDecide = ({ id, choice }) => { run({ decide: { [id]: choice } }); };
  A.rcEnter = ({ fx, opt, div }) => {
    const f = (opts().fixtures || []).find((x) => x.id === fx), o = f?.options?.[+opt], d = o?.divisions?.find((x) => x.id === div);
    if (!f || !o || !d) return false;
    const p = (d.partners || o.partners || [])[0];
    const entry = o.disc === 'singles' ? `${f.id}:singles:${d.id}` : { event: f.id, disc: o.disc, div: d.id, ...(p != null ? { partner: p.id ?? p } : {}) };
    run({ enter: [entry] }, `Entered ${esc(f.name)} · ${esc(d.name)}`);
  };
  A.rcWithdraw = ({ v }) => { PB.closeOverlay(true); run({ withdraw: [v] }, 'Entry withdrawn'); PB.refresh(); return false; };
  A.rcWithdrawAsk = ({ fx, name }) => { PB.confirm('Withdraw entry?', `<p>Pull out of <b>${esc(name)}</b>? An entry fee already paid is not returned.</p>`, 'Withdraw', 'rcWithdraw', { v: fx, danger: true }); return false; };
  A.rcStart = () => { PB.confirm('Start your week?', '<p>Your days and evenings are set once the week starts. You live it one day at a time.</p>', 'Start the week', 'rcStartOk'); return false; };
  A.rcStartOk = () => {
    PB.closeOverlay(true);
    const c = car(), o = opts();
    if (!o.locked) { const r = run({ days: UI.days, food: UI.food, coach: UI.coach }); if (!r.ok) { PB.refresh(); return false; } }
    say(CA.startWeek(c));
    PB.refresh(); return false;
  };

  // ---- actions: the days ------------------------------------------------------------------------------------
  A.rcSession = ({ i, game, by }) => {
    PB.mini(game, ({ score, slip }) => { say(CA.sessionResult(car(), +i, { score, slip })); }, { by: by || null });
    return false;
  };
  A.rcNextDay = () => {
    const r = CA.endDay(car());
    if (r?.ok === false) PB.toast(esc(r.message || 'Not yet.'), 'bad');
    save();
  };
  A.rcStep = ({ id, step }) => { (UI.step[id] = UI.step[id] || {})[step] = true; };
  A.rcBrief = ({ follow }) => { const spec = CA.nextMatch(car()); if (spec) say(CA.briefAnswer(car(), spec, follow === '1'), follow === '1' ? 'You will play the plan.' : 'Your own game, then.'); };
  A.rcPlay = () => {
    const spec = CA.nextMatch(car()); if (!spec) return false;
    save();
    PB.toVersus({ kind: 'career', spec }, { kind: 'career', title: spec.context?.title || spec.title || 'Career match' });
    return false;
  };
  A.rcSkipAsk = () => { PB.confirm('Withdraw from this match?', '<p>You forfeit it. It counts as a loss.</p>', 'Withdraw', 'rcSkip', { danger: true }); return false; };
  A.rcSkip = () => { PB.closeOverlay(true); const c = car(); const spec = CA.nextMatch(c); if (spec) say(CA.skipMatch(c, spec, 'withdraw')); PB.refresh(); return false; };
  A.rcCare = ({ id, kind }) => { say(CA.afterMatch(car(), id, kind), 'Done. Your body thanks you.'); };
  A.rcMoment = ({ id }) => { const r = CA.moment(car(), id); if (r?.ok) PB.toast(esc(r.text)); else say(r); save(); };
  A.rcAfterDone = ({ id }) => { UI.afterSeen[id] = true; };
  A.rcAdvance = () => {
    const r = CA.advanceWeek(car()) || {};
    if (!r.ok) PB.toast(esc(r.message || 'Finish this week first'), 'bad');
    else { UI.report = r; UI.cer = 0; UI.days = null; S.tab.career = 'week'; }
    save();
  };
  A.rcContinue = () => { UI.report = null; UI.cer = 0; };
  A.rcCer = () => { UI.cer++; };
  // a staged career retires through your statement (design §9.25): the letter scene, then the press
  A.rcRetireAsk = () => { const c = car(); if (c?.moments?.on && CA.storyAsk(c, 'retire-letter').ok) { save(); PB.scene('retire-letter'); return false; } PB.confirm('Retire from playing?', '<p>Your playing career ends. The press will write about it, you take some time off, and then you decide what comes next.</p>', 'Retire', 'rcRetire', { danger: true }); return false; };
  A.rcRetire = () => { PB.closeOverlay(true); const r = CA.retire(car(), 'choice'); save(); if (r?.ok) { S.tab.career = 'home'; PB.sfx('win'); } PB.refresh(); return false; };
  A.rcHire = ({ id, weeks }) => { run(weeks ? { hire: [id], contract: +weeks } : { hire: [id] }, 'Hired'); };
  A.rcRelease = ({ id }) => { run({ release: [id] }, 'Contract ended'); };
  A.rcAgent = ({ id }) => { run({ agent: id }, 'Agent signed for the season'); };
  A.rcAssess = () => { run({ assessment: true }, 'Assessment booked'); };
  A.rcGive = ({ gift, who }) => { const r = CA.giveGift(car(), gift, who || null); if (r?.ok) PB.toast(esc(r.text)); else say(r); save(); return 'close'; };

  // ---- the creator ----------------------------------------------------------------------------------------
  A.rcForm = ({ k, v, value }) => { const x = v ?? value; UI.form[k] = k === 'age' ? PB.clamp(+x, 16, 45) : x; };
  A.rcAge = ({ v }) => { UI.form.age = PB.clamp(UI.form.age + (+v), 16, 45); };
  A.rcCreate = () => {
    const p = G.profile(), f = UI.form, look = p.look || {};
    p.career = CA.newCareer({ name: p.name || 'PLAYER', gender: f.gender, age: f.age, nation: f.nation, hand: look.hand || (look.lefty ? 'left' : 'right'), skin: look.skin, face: look.face, look });
    UI.days = null; UI.report = null; S.tab.career = 'week';
    save(); PB.sfx('win'); PB.toast('Your career starts now. Plan your first week.');
  };

  // ---- sheets: a day or evening slot, the coach's pick, a gift ----------------------------------------------
  PB.sheet('rcSlot', {
    render(ds) {
      const o = opts(), i = +ds.i, kind = ds.kind, list = (o[kind] || []).filter((a) => a.id !== 'rest');
      const cur = draft(o)[i]?.[kind] ?? null;
      const none = kind === 'day' ? ['Rest day', 'No training. Sleep, eat, recover.'] : ['Free evening', 'Nothing planned.'];
      const row = (a) => {
        const h = kind === 'day' ? hints(a.hints) : hints(a.plus) + hints(a.minus);
        return `<button class="rc-chip rw-pick ${cur === a.id ? 'on' : ''} ${a.available === false ? 'off' : ''}" data-act="rcSlotSet" ${dset({ i, kind, id: a.id })}><b>${cur === a.id ? ic('check') : ''}${esc(a.name)}</b>${a.blurb ? `<small>${esc(a.blurb)}</small>` : ''}<span class="rc-hs">${h}</span>${a.available === false ? `<small>${esc(a.reason || 'Not open')}</small>` : ''}${a.advice ? `<small class="rc-adv">${esc(a.advice.text || a.advice)}</small>` : ''}</button>`;
      };
      return `<h3>${esc(o.week7.long[i])} · ${kind === 'day' ? 'Day' : 'Evening'}</h3><div class="rw-list">
        <button class="rc-chip rw-pick ${cur == null ? 'on' : ''}" data-act="rcSlotSet" ${dset({ i, kind, id: '' })}><b>${cur == null ? ic('check') : ''}${none[0]}</b><small>${none[1]}</small></button>
        ${list.map(row).join('')}</div>`;
    },
  });
  PB.sheet('rcPick', {
    render() {
      const o = opts(), p = CA.coachPick(car()) || {}, coach = coachOf(o);
      const rows = (p.days || []).map((d, i) => `<li><b>${esc(o.week7.names[i])}</b><span>${o.week7.matchDays?.[i] ? `Match day: ${esc(o.week7.matchDays[i])}` : esc(nameIn(o.day, d.day, 'Rest day'))}</span><em>${esc(nameIn(o.evening, d.evening, 'Free evening'))}</em></li>`).join('');
      return `<h3>${coach ? `${esc(coach.name)}’s pick` : 'A sensible week'}</h3>
        <p class="rc-why">${esc(p.why || '')}</p>${coach ? '' : '<p class="rc-note">With a coach on your staff, the plan is theirs, made for you.</p>'}
        <ul class="rc-list rw-pickl">${rows}</ul>
        <div class="mact"><button class="btn ghost" data-close>I will plan it myself</button>${K.btn('Use this week', { k: 'pri', act: 'rcPickUse', primary: true })}</div>`;
    },
  });
  PB.sheet('rcGift', {
    render(ds) {
      const g = CA.giftOptions(car()); if (!g) return '<p>Not yet.</p>';
      const gift = g.gifts.find((x) => x.id === ds.gift);
      if (!gift) return '';
      const who = gift.team ? `${K.btn(`Book dinner for ${esc(g.team)}`, { k: 'pri', act: 'rcGive', d: { gift: gift.id }, off: g.teamWait || !gift.available })}${g.teamWait ? '<p class="rc-note">You did this not long ago.</p>' : ''}`
        : g.people.filter((p) => !gift.romance || p.kind === 'partner').map((p) => `<li><b>${esc(p.name)}</b><span>${p.kind === 'partner' ? 'Your partner' : 'Friend'}</span>${p.wait ? `<small>in ${p.wait} wk</small>` : K.btn('Give', { k: SEC, size: 'sm', act: 'rcGive', d: { gift: gift.id, who: p.id }, off: !gift.available })}</li>`).join('');
      return `<h3>${esc(gift.name)}${gift.cost ? ` · ${usd(gift.cost)}` : ''}</h3>${gift.team ? `<div class="rc-row">${who}</div>` : `<ul class="rc-list">${who || '<li>Nobody close enough yet.</li>'}</ul>`}`;
    },
  });

  // ---- the week home: plan the seven days -------------------------------------------------------------------
  const decisions = (o) => (o.decisions || []).map((d) => K.panel(esc(d.title || 'Decision'), `<p>${esc(d.text || '')}</p>${d.advice ? `<p class="rc-note">${esc(d.advice.text || d.advice)}</p>` : ''}<div class="rc-row">${(d.choices || []).map((c) => K.btn(esc(c.label || c.id), { k: SEC, size: 'sm', act: 'rcDecide', d: { id: d.id, choice: c.id } })).join('')}</div>`, { cls: 'rc-dec' })).join('');
  const fixtures = (o) => (o.fixtures || []).map((f) => {
    const entered = (f.options || []).some((x) => x.entered);
    const rows = f.status === 'entries' && !entered ? (f.options || []).map((x, oi) => `<div class="rc-opt"><span>${esc(DISC[x.disc] || x.disc)}</span>${(x.divisions || []).map((d) => d.entered ? `<span class="rc-pill">Entered ${esc(d.name)}</span>`
      : K.btn(`${esc(d.name)} · ${d.fee ? usd(d.fee) : 'free'}`, { k: SEC, size: 'sm', act: 'rcEnter', d: { fx: f.id, opt: oi, div: d.id }, off: d.accepted === false || (x.disc !== 'singles' && !(d.partners || []).length) })).join('') || '<small>No division open to you</small>'}</div>`).join('') : '';
    const out = entered && f.status !== 'done' && f.status !== 'playing' ? K.btn('Withdraw', { k: 'danger', size: 'sm', act: 'rcWithdrawAsk', d: { fx: f.id, name: f.name } }) : '';
    return `<div class="rc-fx ${entered ? 'in' : ''}"><div><b>${esc(f.name)}</b><small>${[f.date, KIND[f.kind] || f.kind, STATUS[f.status] || f.status, f.city, f.travel ? `travel ${usd(f.travel)}` : ''].filter(Boolean).map(esc).join(' · ')}</small></div>${rows}${out}</div>`;
  }).join('');
  // The next event, first and biggest on the page (owner, 2026-12-12: "I don't even know when is my first tour.
  // That should be the easiest accessible thing"). Your match this week, else the event you are entered in, else
  // the next open taking entries (with its entry buttons right here), else when the next one opens.
  const nextUp = (o) => {
    const c = car(); if (!c || c.retired) return '';
    if (CA.careerView(c).staged && !(c.unlocks?.order || []).includes('opens')) return ''; // a student does not know the opens yet
    const list = o.fixtures || [], wk = c.week;
    const first = !(c.stats?.opensPlayed > 0);
    const when = (w) => (w == null ? '' : w <= wk ? 'This week' : w - wk === 1 ? 'Next week' : `In ${w - wk} weeks`);
    const now = list.find((f) => f.status === 'drawn' && f.kind === 'open') || list.find((f) => f.kind === 'league' || (f.kind === 'national' && f.selected));
    const entered = list.find((f) => f.status === 'entries' && (f.options || []).some((x) => x.entered || (x.divisions || []).some((d) => d.entered)));
    const open = list.find((f) => f.status === 'entries' && f.kind === 'open');
    const f = now || entered || open;
    const kick = first ? 'Your first event' : 'Next event';
    if (!f) {
      const ev = Object.values(c.tour?.events || {}).filter((e) => e.kind === 'open' && e.status === 'upcoming' && e.week > wk).sort((a, b) => a.week - b.week)[0];
      if (!ev) return '';
      return `<div class="rc-next"><div class="rn-t"><small>${kick}</small><b>${esc(ev.name)}</b><span>${esc(ev.city || '')}${ev.city ? '. ' : ''}Entries open a few weeks before: train well until then.</span></div><div class="rn-when"><b>${esc(when(ev.week))}</b></div></div>`;
    }
    const meta = [f.date, f.city, f.nation, f.travel ? `travel ${usd(f.travel)}` : ''].filter(Boolean).map(esc).join(' · ');
    let act = '';
    if (f === now) act = `<span class="rc-pill">${f.kind === 'open' ? `You’re in · ${esc(f.division || '')}` : esc(KIND[f.kind] || f.kind)}</span><span class="rn-note">Your match day is in your week below.</span>`;
    else if (f === entered) {
      const ins = (f.options || []).flatMap((x) => (x.divisions || []).filter((d) => d.entered).map((d) => `${DISC[x.disc] || x.disc} ${d.name}`));
      act = `<span class="rc-pill">Entered · ${esc(ins.join(', ') || 'yes')}</span><span class="rn-note">Plan your weeks so you arrive fresh.</span>`;
    } else {
      const btns = (f.options || []).flatMap((x, oi) => (x.divisions || []).filter((d) => d.accepted !== false && (x.disc === 'singles' || (d.partners || []).length))
        .map((d) => K.btn(`Enter ${esc(DISC[x.disc] || x.disc)} ${esc(d.name)} · ${d.fee ? usd(d.fee) : 'free'}`, { k: 'pri', size: 'sm', act: 'rcEnter', d: { fx: f.id, opt: oi, div: d.id } }))).slice(0, 3).join('');
      act = btns ? `<div class="rn-btns">${btns}</div><span class="rn-note">Entries are open now.</span>` : '<span class="rn-note">No division open to you yet.</span>';
    }
    return `<div class="rc-next ${f === open && !entered ? 'go' : ''}"><div class="rn-t"><small>${kick}</small><b>${esc(f.name)}</b><span>${meta}</span></div><div class="rn-act">${act}</div><div class="rn-when"><b>${esc(when(f.week ?? wk))}</b></div></div>`;
  };
  const planHome = (v, o) => {
    const days = draft(o), md = o.week7.matchDays || {}, coach = coachOf(o);
    const strip = o.week7.names.map((n, i) => {
      const a = (o.day || []).find((x) => x.id === days[i].day), e = (o.evening || []).find((x) => x.id === days[i].evening);
      const day = md[i] ? `<div class="rw-slot match"><small>Match day</small><b>${esc(md[i])}</b></div>`
        : `<button class="rw-slot ${a ? '' : 'rest'}" data-sheet="rcSlot" ${dset({ i, kind: 'day' })}><small>Day</small><b>${esc(a?.name || 'Rest day')}</b><span class="rc-hs">${hints((a?.hints || []).slice(0, 3))}</span></button>`;
      const eve = `<button class="rw-slot eve ${e ? '' : 'rest'}" data-sheet="rcSlot" ${dset({ i, kind: 'evening' })}><small>Evening</small><b>${esc(e?.name || 'Free evening')}</b></button>`;
      return `<div class="rw-day ${md[i] ? 'md' : ''}"><h4>${esc(n)}</h4>${day}${eve}</div>`;
    }).join('');
    const food = (o.food || []).map((a) => chip(a.name, UI.food.includes(a.id), 'rcFood', { id: a.id }, `<span class="rc-hs">${hints(a.hints || a.plus)}${a.cost ? `<small>${usd(a.cost)}</small>` : ''}</span>`)).join('');
    const tools = `<div class="rc-row">${K.btn(coach ? `${esc(coach.name)}’s pick` : 'Suggest a week', { k: SEC, size: 'sm', icon: 'star', sheet: 'rcPick' })}${K.btn('Clear', { k: 'ghost', size: 'sm', act: 'rcClearWeek' })}${UI.coach ? `<span class="rc-pill">${coach ? 'Your coach’s plan' : 'A suggested plan'}</span>` : ''}</div>`;
    // the next event first, then the week; offers waiting for an answer sit beside it, above the events
    return `${nextUp(o)}<div class="rc-cols"><div class="rc-main">${K.panel(`Your week <small>tap a day or an evening</small>`, `${tools}<div class="rw-strip">${strip}</div>`)}
      ${food ? K.panel(`Food <small>pick up to ${o.foodPicks}</small>`, `<div class="rc-chips">${food}</div>`) : ''}</div>
      <aside class="rc-side">${decisions(o)}${K.panel('Events', fixtures(o) || '<p class="rc-note">No events you can enter this week.</p>')}</aside></div>
      <div class="rc-go">${K.btn('Start the week', { k: 'pri', size: 'lg', icon: 'play', act: 'rcStart', primary: true })}</div>`;
  };

  // ---- the days: today, the match, after the match --------------------------------------------------------
  const progress = (o, dv) => `<div class="rw-prog">${o.week7.names.map((n, i) => {
    const log = dv.log.find((l) => l.i === i), md = o.week7.matchDays?.[i];
    const cls = i < dv.index || dv.done ? 'past' : i === dv.index ? 'now' : '';
    return `<div class="rw-p ${cls} ${md ? 'md' : ''}"><b>${esc(n)}</b><small>${esc(md ? 'Match' : log?.dayName || (i === dv.index ? dv.dayName : ''))}</small>${log?.quality != null ? `<em>${esc(QUALITY(log.quality))}</em>` : ''}</div>`;
  }).join('')}</div>`;
  const report = (r) => {
    if (!r) return '';
    if (r.kind === 'physio') {
      const word = { fit: 'Fit to play', restricted: 'Fit, with limits', unfit: 'Not fit to play' }[r.certificate] || r.certificate;
      return K.panel(`The physio’s report${r.by && r.by !== 'self' ? ` · ${esc(r.by)}` : ''}`, `<p class="rc-cert ${esc(r.certificate)}">${esc(word)}</p>${lines(r.notes)}${(r.restrictions || []).length ? `<p class="rc-note">Avoid: ${esc(r.restrictions.join(', '))}</p>` : ''}`);
    }
    return K.panel('What the analyst found', lines(r.lines));
  };
  const opponentList = (b) => `<ul class="rc-list">${(b.opponents || []).map((x) => `<li><b>${esc(x.name)}</b><span>${esc([x.style, x.hand === 'left' ? 'left-handed' : '', x.level, x.nation, x.club, x.rank ? `#${x.rank}` : ''].filter(Boolean).join(' · '))}</span></li>`).join('')}${b.partner ? `<li><b>With ${esc(b.partner.name)}</b><span>${esc(b.partner.chemistry || 'your partner')}</span></li>` : ''}</ul>`;
  const matchFlow = (c, spec) => {
    const b = CA.matchBrief(c, spec) || {}, st = UI.step[spec.id] || {};
    const card = `<div class="rc-match"><small>Your match</small><b>${esc(spec.context?.title || spec.title || 'Match')}</b><span>${esc(spec.context?.subtitle || spec.subtitle || '')}</span></div>`;
    if (b.physio && !st.physio) {
      const word = { fit: 'Fit to play', restricted: 'Fit, with limits', unfit: 'Not fit to play' }[b.physio.certificate] || b.physio.certificate;
      return { body: K.panel('Step 1 · The physio’s check', `<p class="rc-cert ${esc(b.physio.certificate)}">${esc(word)}</p>${lines(b.physio.notes)}<p class="rc-note">You feel ${esc(b.feel || 'ready')}.</p>`, { cls: 'rw-step' }),
        go: `${card}${b.physio.certificate === 'unfit' ? K.btn('Withdraw', { k: 'danger', act: 'rcSkipAsk' }) : ''}${K.btn('On to the plan', { k: 'pri', size: 'lg', icon: 'next', act: 'rcStep', d: { id: spec.id, step: 'physio' }, primary: true })}` };
    }
    if (b.coach && b.answered == null) {
      return { body: K.panel(`${b.physio ? 'Step 2' : 'Step 1'} · ${esc(b.coach.role)}: ${esc(b.coach.name)}`, `${lines(b.lines)}${opponentList(b)}`, { cls: 'rw-step' }),
        go: `${card}${K.btn('Play my own game', { k: SEC, act: 'rcBrief', d: { follow: 0 } })}${K.btn('Follow the plan', { k: 'pri', size: 'lg', icon: 'check', act: 'rcBrief', d: { follow: 1 }, primary: true })}` };
    }
    const told = b.coach ? `<p class="rc-note">${b.answered ? `You are playing ${esc(b.coach.name)}’s plan.` : 'You are playing your own game.'}</p>` : '';
    return { body: K.panel('The match', `${told}${opponentList(b)}${b.analyst?.lines?.length && !b.coach ? `<h4>Your analyst’s notes</h4>${lines(b.analyst.lines)}` : ''}`, { cls: 'rw-step' }),
      go: `${card}${K.btn('Withdraw', { k: 'danger', act: 'rcSkipAsk' })}${K.btn('Play match', { k: 'pri', size: 'lg', icon: 'play', act: 'rcPlay', primary: true })}` };
  };
  const afterPanel = (c) => {
    const m = c.wk?.lastMatch;
    if (!m || UI.afterSeen[m.id]) return '';
    const done = c.wk.care?.[m.id];
    const care = CA.afterMatchOptions(c).filter((x) => x.id !== 'none');
    const caring = done ? `<p class="rc-note good">${esc(care.find((x) => x.id === done)?.name || 'Done')}: done.</p>`
      : `<div class="rc-row">${care.map((x) => K.btn(esc(x.name), { k: SEC, size: 'sm', act: 'rcCare', d: { id: m.id, kind: x.id }, off: !x.available })).join('')}</div>`;
    const ms = CA.momentsAfterMatch(c);
    const moments = ms.length ? `<h4>At the net</h4><div class="rc-row">${ms.map((x) => K.btn(esc(x.label), { k: x.done ? 'ghost' : SEC, size: 'sm', act: 'rcMoment', d: { id: x.id }, off: x.done })).join('')}</div>` : '';
    return K.panel(`After the match · ${m.won ? 'you won' : 'you lost'}`, `<h4>Look after your body</h4>${caring}${moments}<div class="rc-row rw-end">${K.btn('Done', { k: 'ghost', size: 'sm', act: 'rcAfterDone', d: { id: m.id } })}</div>`, { cls: 'rw-after' });
  };
  const events = (o) => (studentNow() ? '' : K.panel('Events', fixtures(o) || '<p class="rc-note">Nothing to enter.</p>'));
  const studentNow = () => { const c = car(); return !!c && CA.careerView(c).staged && CA.careerHome(c)?.stage === 'student'; };
  const dayHome = (v, o, dv) => {
    const c = car();
    if (dv.done) {
      const log = dv.log.map((l) => `<li><b>${esc(l.name)}</b><span>${esc(l.matchDay ? `Match day: ${l.matchDay}` : l.dayName)}${l.eveningName ? ` · ${esc(l.eveningName)}` : ''}</span>${l.quality != null ? `<em>${esc(QUALITY(l.quality))}</em>` : ''}</li>`).join('');
      return `${progress(o, dv)}<div class="rc-cols"><div class="rc-main">${K.panel('Your week', `<ul class="rc-list">${log}</ul>`)}</div><aside class="rc-side">${afterPanel(c)}${events(o)}</aside></div>
        <div class="rc-go"><span class="rc-note">The week is over.</span>${K.btn('Finish the week', { k: 'pri', size: 'lg', icon: 'next', act: 'rcAdvance', primary: true })}</div>`;
    }
    let main = '', go;
    const side = afterPanel(c);
    const spec = dv.matchDay ? CA.nextMatch(c) : null;
    if (spec && (spec.day ?? dv.index) <= dv.index) {
      const f = matchFlow(c, spec);
      main += f.body; go = f.go;
    } else {
      const sess = dv.game && !dv.played ? `<div class="rc-row">${K.btn('Do the session', { k: SEC, icon: 'play', act: 'rcSession', d: { i: dv.index, game: dv.game, by: dv.staff?.name || '' } })}<span class="rc-note">or just do it: it counts either way.</span></div>`
        : dv.played ? `<p class="rc-note good">${esc(QUALITY(dv.quality))}.</p>` : '';
      main += K.panel(`${esc(dv.name)} · ${esc(dv.dayName)}`, `${dv.staff ? `<p class="rc-note">With ${esc(dv.staff.name)}, ${esc(dv.staff.roleName)}</p>` : ''}${lines(dv.lines)}${sess}${dv.eveningName ? `<p class="rw-eve">${ic('moon')} Evening: <b>${esc(dv.eveningName)}</b></p>` : ''}`, { cls: 'rw-today' });
      main += report(dv.report);
      go = `<span class="rc-note">${esc(dv.name)}, day ${dv.index + 1} of 7</span>${K.btn(dv.index === 6 ? 'End the week' : 'Next day', { k: 'pri', size: 'lg', icon: 'next', act: 'rcNextDay', primary: true })}`;
    }
    return `${progress(o, dv)}${spec ? '' : nextUp(o)}<div class="rc-cols"><div class="rc-main">${main}</div><aside class="rc-side">${side}${events(o)}</aside></div><div class="rc-go">${go}</div>`;
  };
  const weekTab = (v) => {
    const o = opts();
    if (o.ok === false) return `<p class="rc-note bad">${esc(o.message || 'This week is not open for planning.')}</p>`;
    const dv = CA.dayView(car());
    if (!dv.started && o.locked && CA.startWeek(car())?.ok) { save(); return dayHome(v, o, CA.dayView(car())); } // a week begun under the old flow
    return dv.started ? dayHome(v, o, dv) : planHome(v, o);
  };

  // ---- other tabs -----------------------------------------------------------------------------------------
  const overviewTab = (v) => {
    const st = v.stats || {};
    const res = (v.results || []).slice(-8).reverse().map((r) => `<li><b>${esc(r.title || r.event || r.name || 'Event')}</b><span>${esc(r.stage || r.result || r.text || '')}</span>${r.prize ? `<em>${usd(r.prize)}</em>` : ''}</li>`).join('');
    const up = (v.upcoming || []).slice(0, 6).map((u) => `<li><b>${esc(u.title)}</b><span>${esc(u.date)}</span></li>`).join('');
    const led = (v.ledger || []).slice(-8).reverse().map((l) => `<li><b>${esc(l.label)}</b><em class="${l.amount < 0 ? 'neg' : ''}">${signed(l.amount)}</em></li>`).join('');
    return `<div class="rc-grid">
      ${K.panel(`${esc(v.name)} · ${esc(v.nationName)}`, `<div class="rc-kv"><span>Age</span><b>${v.age}</b><span>Division</span><b>${esc(v.division?.name || '—')}</b><span>Best Level</span><b>${(+v.bestLevel).toFixed(2)}</b><span>Record</span><b>${st.wins || 0}–${st.losses || 0}</b><span>Titles</span><b>${st.titles || 0}</b><span>Prize money</span><b>${usd(st.prize)}</b></div>${v.retired ? '' : `<div class="rc-row">${K.btn('Retire', { k: 'danger', size: 'sm', act: 'rcRetireAsk' })}</div>`}`)}
      ${K.panel('Coming up', up ? `<ul class="rc-list">${up}</ul>` : '<p class="rc-note">Nothing on the calendar yet.</p>')}
      ${K.panel('Results', res ? `<ul class="rc-list">${res}</ul>` : '<p class="rc-note">No results yet. Enter an open from This week.</p>')}
      ${K.panel('Money', led ? `<ul class="rc-list">${led}</ul>` : '<p class="rc-note">No money in or out yet.</p>')}</div>`;
  };
  PB.rc.overviewTab = overviewTab;
  // Revealed systems, read from careerView. Values are words and arrows; actions go through planWeek.
  const words = (o, skip = []) => Object.entries(o || {}).filter(([k, x]) => !skip.includes(k) && x != null && typeof x !== 'object' && !/^id$|Id$/.test(k)).slice(0, 10)
    .map(([k, x]) => `<span>${esc(k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()))}</span><b>${esc(typeof x === 'boolean' ? (x ? 'Yes' : 'No') : typeof x === 'number' && /money|fee|wage|pay|cost|prize|value|bid/i.test(k) ? usd(x) : x)}</b>`).join('');
  const sys = (title, o, extra = '') => o ? K.panel(title, `${words(o) ? `<div class="rc-kv">${words(o)}</div>` : ''}${extra}`) : '';
  const bodyTab = (v) => {
    const b = v.body;
    const inj = (b.injuries || []).map((i) => `<li><b>${esc(i.name || i.kind)}</b><span>${esc(i.status || (i.weeks ? `${i.weeks} weeks` : ''))}</span></li>`).join('');
    return `<div class="rc-grid">${sys('Body', b, inj ? `<ul class="rc-list">${inj}</ul>` : '')}${b.assessment === false || b.canAssess ? K.panel('Physio', K.btn('Book an assessment', { k: SEC, act: 'rcAssess' })) : ''}</div>`;
  };
  const teamTab = (v) => {
    const staff = v.staff;
    const mine = (staff?.personal || []).map((m) => `<li><b>${esc(m.name)}</b><span>${esc(m.roleName || m.role)}${m.weeksLeft ? ` · ${m.weeksLeft} wk left` : ''}</span>${K.btn('Release', { k: 'danger', size: 'sm', act: 'rcRelease', d: { id: m.role } })}</li>`).join('');
    const market = (staff?.market || staff?.candidates || []).slice(0, 8).map((c) => `<li><b>${esc(c.name)}</b><span>${esc(c.roleName || c.role)}${c.wage ? ` · ${usd(c.wage)}/wk` : ''}</span>${K.btn('Hire', { k: SEC, size: 'sm', act: 'rcHire', d: { id: c.id, weeks: (c.contracts || [])[0] || '' } })}</li>`).join('');
    const agents = (opts().agents || []).map((a) => `<li><b>${esc(a.name)}</b><span>${esc(a.tierName || a.tier || '')}</span>${a.current ? '<span class="rc-pill">Yours</span>' : K.btn('Sign', { k: SEC, size: 'sm', act: 'rcAgent', d: { id: a.id } })}</li>`).join('');
    const deals = (v.sponsors?.deals || v.sponsors?.active || []).map((d) => `<li><b>${esc(d.name || d.brand)}</b><span>${esc(d.kind || d.slot || '')}</span>${d.pay ? `<em>${usd(d.pay)}</em>` : ''}</li>`).join('');
    return `<div class="rc-grid">${staff ? K.panel('Your team', mine ? `<ul class="rc-list">${mine}</ul>` : '<p class="rc-note">Nobody hired yet.</p>') + K.panel('Hiring market', market ? `<ul class="rc-list">${market}</ul>` : '<p class="rc-note">Nobody available this week.</p>') : ''}
      ${v.agent || agents ? K.panel('Agent', `${v.agent ? `<div class="rc-kv">${words(v.agent)}</div>` : ''}${agents ? `<ul class="rc-list">${agents}</ul>` : ''}`) : ''}
      ${v.sponsors ? K.panel('Sponsors', `${words(v.sponsors) ? `<div class="rc-kv">${words(v.sponsors)}</div>` : ''}${deals ? `<ul class="rc-list">${deals}</ul>` : ''}`) : ''}</div>`;
  };
  const clubsTab = (v) => `<div class="rc-grid">${sys('Club', v.club)}${sys('National team', v.national)}</div>`;
  const lifeTab = (v) => {
    const nl = v.newsletter, ppl = (v.people?.list || v.people || []);
    const people = Array.isArray(ppl) ? ppl.slice(0, 10).map((p) => `<li><b>${esc(p.name)}</b><span>${esc(p.relation || p.kind || '')}</span></li>`).join('') : '';
    const g = CA.giftOptions(car());
    const gifts = g ? K.panel('Gifts', `<p class="rc-note">Small things people remember.</p><div class="rc-chips">${g.gifts.map((x) => `<button class="rc-chip ${x.available ? '' : 'off'}" data-sheet="rcGift" data-gift="${x.id}"><b>${esc(x.name)}</b><small>${x.cost ? usd(x.cost) : 'free'}${x.romance ? ' · for your partner' : x.team ? ' · for your team' : ''}</small></button>`).join('')}</div>`) : '';
    return `<div class="rc-grid">${nl ? K.panel('Newsletter', `<b class="rc-news">${esc(nl.headline || nl.title || '')}</b>${(nl.items || nl.stories || []).slice(0, 5).map((s) => `<p>${esc(s.text || s.title || s)}</p>`).join('')}`) : ''}
      ${people ? K.panel('People', `<ul class="rc-list">${people}</ul>`) : ''}${gifts}</div>`;
  };
  const tabsFor = (v) => {
    const t = [['week', 'This week'], ['overview', 'Overview'], ['inbox', `Inbox${v.inbox?.length ? ` · ${v.inbox.length}` : ''}`]];
    if (v.body) t.push(['body', 'Body']);
    if (v.staff || v.agent || v.sponsors) t.push(['team', 'Team & deals']);
    if (v.club || v.national) t.push(['clubs', 'Club & country']);
    if (v.people || v.newsletter) t.push(['life', 'Life']);
    if (v.academy) t.push(['academy', 'Academy']);
    if (car()?.tryAll && PB.rcAfter?.owner) t.push(['owner', 'Club ownership']); // Try everything: ownership while still playing
    return t;
  };

  // ---- the week report, and the season's end told in order --------------------------------------------------
  const seasonStep = (v, se) => {
    const pages = [];
    const lead = se.leaders.map((l) => `<li><b>${esc(l.cat)}</b><span>${esc(l.name)}${l.you ? ' (you)' : ''}</span></li>`).join('');
    const lg = se.leagues.map((l) => `<li><b>${esc(l.league)}</b><span>Champions: ${esc(l.champion || '—')}${l.challenger ? ` · Challenger winners: ${esc(l.challenger)}` : ''}</span></li>`).join('');
    const mv = se.moves.map((m) => `<li><b>${esc(m.league)}</b><span>${m.up ? `Up: ${esc(m.up)}` : ''}${m.down ? ` · Down: ${esc(m.down)}` : ''}</span></li>`).join('');
    pages.push(K.panel(`Season ${se.season} is over`, `<h4>The tour’s best</h4><ul class="rc-list">${lead}</ul><h4>The leagues</h4><ul class="rc-list">${lg}</ul>${mv ? `<h4>Up and down</h4><ul class="rc-list">${mv}</ul>` : ''}`, { cls: 'rc-repcard' }));
    const y = se.you;
    const dir = y.levelTo > y.levelFrom + 0.02 ? 'up' : y.levelTo < y.levelFrom - 0.02 ? 'down' : 'flat';
    pages.push(K.panel('Your season', `<div class="rc-kv"><span>Titles</span><b>${y.titles}</b><span>Events played</span><b>${y.events}</b><span>Best run</span><b>${esc(y.best || '—')}</b><span>Career Level</span><b>${y.levelFrom.toFixed(2)} → ${y.levelTo.toFixed(2)} ${dir === 'up' ? '▲' : dir === 'down' ? '▼' : ''}</b>${y.rank ? `<span>Tour rank</span><b>#${y.rank}</b>` : ''}</div>`, { cls: 'rc-repcard' }));
    if (se.club || se.released || se.offers.length) {
      const cl = se.club;
      const pos = cl ? `<p>${esc(cl.name)} finished ${cl.position ? `#${cl.position}` : ''}${cl.title ? ': champions!' : ''}${cl.promoted ? ', and go up.' : cl.relegated ? ', and go down.' : '.'}</p>` : '';
      const verdict = se.released ? `<p class="rc-note bad">${esc(se.released)} will not offer you a new contract.</p>` : se.offers.some((o) => o.kind === 'renewal') ? '<p class="rc-note good">Your club wants to keep you. The offer is waiting in This week.</p>' : '';
      const offers = se.offers.filter((o) => o.kind === 'club').length;
      pages.push(K.panel('Your club', `${pos}${verdict}${offers ? `<p>${offers} club${offers > 1 ? 's want' : ' wants'} to sign you. See This week.</p>` : ''}`, { cls: 'rc-repcard' }));
    }
    return pages;
  };
  const reportView = (v, r) => {
    if (r.seasonEnd) {
      const pages = seasonStep(v, r.seasonEnd);
      if (UI.cer < pages.length) return `<div class="mt-wrap rx rx-${ROUTE} rc-rep">${head(v)}<div class="rc-body">${pages[UI.cer]}</div><div class="rc-go"><span class="rc-note">${UI.cer + 1} of ${pages.length}</span>${K.btn('Next', { k: 'pri', size: 'lg', icon: 'next', act: 'rcCer', primary: true })}</div></div>`;
    }
    // the Pro week: a frame a day (the montage), and the paper beside it
    const P = r.pro;
    const montage = P ? `<div class="rc-mont">${P.frames.map((f) => `<div class="rc-fr ${f.kind} ${f.won === true ? 'won' : f.won === false ? 'lost' : ''}"><small>${esc(f.day)}</small><b>${esc(f.title)}</b>${f.text ? `<span>${esc(f.text)}</span>` : ''}</div>`).join('')}</div>` : '';
    const paper = P ? `<div class="sc-paper rc-paper"><h3>The Sports Pages</h3><h2>${esc(P.headline || (P.club ? `${P.club.name}: ${ordinal(P.club.position)} of ${P.club.of}` : 'A week on tour'))}</h2><p>${esc(P.spotlight)}.${P.focus.length ? ` Working on: ${esc(P.focus.join(', ').toLowerCase())}.` : ''}</p></div>` : '';
    const m = r.money || {};
    const ml = (m.lines || []).map((l) => `<li><b>${esc(l.label ?? l.text ?? 'Other')}</b><em class="${l.amount < 0 ? 'neg' : ''}">${l.amount != null ? signed(+l.amount) : ''}</em></li>`).join('');
    const list = (a) => (a || []).map((x) => `<li>${esc(typeof x === 'string' ? x : x.text || x.title || '')}</li>`).join('');
    const body = [
      r.after?.lines ? `<div class="rc-body-rep">${lines(r.after.lines)}</div>` : '',
      r.body ? `<div class="rc-body-rep">${(r.body.feel || []).map((t) => `<p>${esc(t)}</p>`).join('')}<span class="rc-hs">${hints(r.body.hints)}</span>${(r.body.injuries || []).map((i) => `<p class="rc-note bad">${esc(i.text || i.name || i.kind || 'Injury')}</p>`).join('')}</div>` : '',
      r.junior?.length ? `<h4>Junior event</h4><ul class="rc-list">${list(r.junior)}</ul>` : '',
      r.owner?.week?.results?.length ? `<h4>Your club</h4><ul class="rc-list">${r.owner.week.results.map((x) => `<li><b>${x.won ? 'Won' : 'Lost'} ${esc(x.score)}</b><span>v ${esc(x.vs)}</span></li>`).join('')}</ul>` : '',
      r.owner?.season?.text ? `<p class="rc-note">${esc(r.owner.season.text)}</p>` : '',
      r.results?.length && !v.staged ? K.panel('Around the tour', `<ul class="rc-list">${r.results.slice(0, 8).map((x) => `<li><b>${esc(x.winners || x.text || '')}</b><span>${esc([x.event, x.category, x.division, x.kind === 'champion' ? 'won' : x.kind].filter(Boolean).join(' · '))}</span></li>`).join('')}</ul>`) : '',
      m.start != null ? `<p class="rc-money">Money ${usd(m.start)} → <b>${usd(m.end)}</b></p><ul class="rc-list">${ml}</ul>` : '',
      r.messages?.length ? `<ul class="rc-list">${list(r.messages)}</ul>` : '',
      (r.unlocked || []).length && !v.staged ? `<p class="rc-note good">${ic('star')} Something new has opened in your career.</p>` : '',
      r.next ? `<p class="rc-note">Next up: <b>${esc([r.next.date, r.next.title].filter(Boolean).join(' · '))}</b></p>` : '',
    ].join('');
    if (P) return `<div class="mt-wrap rx rx-${ROUTE} rc-rep rc-rep-pro">${head(v)}<div class="rc-body">${K.panel(`Your week${r.title ? ` · ${esc(r.title)}` : ''}`, montage, { cls: 'rc-repcard rc-montc' })}<div class="rc-pro2">${paper}${K.panel('And the rest', body || '<p>A quiet week.</p>', { cls: 'rc-repcard' })}</div></div><div class="rc-go">${K.btn('Continue', { k: 'pri', size: 'lg', icon: 'next', act: 'rcContinue', primary: true })}</div></div>`;
    return `<div class="mt-wrap rx rx-${ROUTE} rc-rep">${head(v)}<div class="rc-body">${K.panel(`Week report${r.title ? ` · ${esc(r.title)}` : ''}`, body || '<p>A quiet week.</p>', { cls: 'rc-repcard' })}</div><div class="rc-go">${K.btn('Continue', { k: 'pri', size: 'lg', icon: 'next', act: 'rcContinue', primary: true })}</div></div>`;
  };

  const creator = () => {
    const f = UI.form, p = G.profile();
    const nations = G.nations.map((n) => `<option value="${n.code}" ${n.code === f.nation ? 'selected' : ''}>${esc(n.name)}</option>`).join('');
    const old = (p.careerArchive || []).length;
    return `<div class="mt-wrap rx rx-${ROUTE} rc-new"><div class="rc-head">${K.ribbon('Career', 'A new pro life')}</div>
      ${K.panel(`${esc(p.name || 'PLAYER')} turns pro`, `<p>Plan each week, live it day by day, enter opens and play your own matches. Your career has its own money (dollars) and its own Career Level. Nothing here costs Coins.</p>
        <div class="rc-form"><label><small>Age</small><span class="rc-step">${K.btn('−', { k: SEC, size: 'sm', act: 'rcAge', v: -1 })}<b>${f.age}</b>${K.btn('+', { k: SEC, size: 'sm', act: 'rcAge', v: 1 })}</span></label>
        <label><small>Plays in</small><span class="rc-row">${chip('Women’s events', f.gender === 'f', 'rcForm', { k: 'gender', v: 'f' })}${chip('Men’s events', f.gender === 'm', 'rcForm', { k: 'gender', v: 'm' })}</span></label>
        <label><small>Nation</small><select class="rc-sel" data-input="rcForm" data-k="nation">${nations}</select></label></div>
        ${old ? `<p class="rc-note">${old} earlier career${old > 1 ? 's are' : ' is'} kept in your archive.</p>` : ''}`)}
      <div class="rc-go">${old ? K.btn('Open my last career', { k: SEC, act: 'rcUnarchive' }) : ''}${K.btn('Start career', { k: 'pri', size: 'lg', icon: 'play', act: 'rcCreate', primary: true })}</div></div>`;
  };

  // ---- the Student home (design §11): your coach, this week, your next match, your money. Nothing else exists yet.
  const face = (look) => (look && window.PB3D?.url ? `<img class="rs-face" src="${PB3D.url({ look }, { view: 'face', pose: 'relax' })}" alt="">` : '');
  A.rcAsk = ({ v }) => { const r = CA.storyAsk(car(), v); if (r?.ok) { save(); PB.scene(v); } else say(r); return false; };
  A.rcCirc = ({ id, how }) => { const r = how === 'withdraw' ? CA.circuitWithdraw(car(), id) : CA.circuitEnter(car(), id); if (!r?.ok) say(r); else { save(); PB.toast(how === 'withdraw' ? 'Withdrawn. Your entry fee is back.' : 'Entered.'); } };
  A.rcPhone = () => { const id = CA.storyPhone(car())[0]; if (id) PB.scene(id); return false; };
  const studentHome = (v, o) => {
    const c = car(), h = CA.careerHome(c);
    if (!h.academy) {
      // you said "Not now": the coach's card is in your pocket
      return `${K.panel('The coach’s card', `<div class="rs-coach">${face(h.coach?.look)}<div><b>${esc(h.coach?.name || 'The coach')}</b><p>“Call me when you are ready.”</p></div></div>
        <div class="rc-row">${K.btn('Call the coach', { k: 'pri', size: 'lg', icon: 'play', act: 'rcAsk', v: 'call-coach', primary: true })}</div>`, { cls: 'rs-card rs-wide' })}`;
    }
    const days = draft(o), md = o.week7.matchDays || {}, jd = h.planner.jobDays || [];
    const strip = o.week7.names.map((n, i) => {
      let slot;
      if (md[i]) slot = `<div class="rw-slot match"><small>Match</small><b>${esc(md[i])}</b></div>`;
      else if (jd.includes(i)) slot = `<div class="rw-slot job"><small>Work</small><b>${esc(h.wallet.job?.name || 'Shift')}</b></div>`;
      else if ((days[i]?.day || '') === 'shop-day') slot = `<div class="rw-slot job"><small>Gear deal</small><b>Signing at the shop</b></div>`;
      else if (i >= (h.planner.slots || 5)) slot = `<div class="rw-slot rest fixed"><small>Rest</small><b>Day off</b></div>`;
      else { const a = (o.day || []).find((x) => x.id === days[i].day); slot = `<button class="rw-slot ${a ? '' : 'rest'}" data-sheet="rcSlot" ${dset({ i, kind: 'day' })}><small>Day</small><b>${esc(a?.name || 'Rest day')}</b><span class="rc-hs">${hints((a?.hints || []).slice(0, 2))}</span></button>`; }
      const ev = h.planner.evenings ? (o.evening || []).find((x) => x.id === days[i]?.evening) : null;
      const eve = h.planner.evenings ? `<button class="rw-eve" data-sheet="rcSlot" ${dset({ i, kind: 'evening' })}>${ic('moon')}<span>${esc(ev?.name || 'Evening')}</span></button>` : '';
      return `<div class="rw-day ${md[i] ? 'md' : ''}"><h4>${esc(n)}</h4>${slot}${eve}</div>`;
    }).join('');
    const food = (o.food || []).map((a) => chip(a.name, UI.food.includes(a.id), 'rcFood', { id: a.id }, `<span class="rc-hs">${hints(a.hints || a.plus)}${a.cost ? `<small>${usd(a.cost)}</small>` : ''}</span>`)).join('');
    const coachBtns = `${K.btn('Classes', { k: SEC, size: 'sm', act: 'rcAsk', v: 'classes' })}${K.btn('Kit shop', { k: SEC, size: 'sm', act: 'rcAsk', v: 'kit-shop' })}`;
    const wm = h.wallet;
    const ml = h.circuit ? [wm.job ? `+${usd(wm.job.pay * wm.job.days)} from work` : null, wm.term && wm.term.weeksLeft > 0 ? `${wm.term.weeksLeft} weeks left this term` : null].filter(Boolean).join(' · ') : '';
    const coach = K.panel('Your coach', `<div class="rs-coach">${face(h.coach?.look)}<div><b>${esc(h.coach?.name || '')}</b><small>${esc(h.academy.name)}</small>${h.coach?.next?.text ? `<p>“${esc(h.coach.next.text)}”</p>` : ''}</div></div>
      ${ml ? `<p class="rs-mline">${esc(ml)}</p>` : ''}${h.circuit ? '' : `<div class="rc-row">${coachBtns}</div>`}`, { cls: 'rs-card' });
    const nm = h.nextMatch;
    const nt = h.circuit?.events.find((e) => e.entered && e.inWeeks > 0);
    const ntLine = nt ? `<p class="rs-next-t">${ic('trophy')}<span><b>${esc(nt.name)}</b> ${nt.inWeeks === 1 ? 'next week' : `in ${nt.inWeeks} weeks`}</span></p>` : '';
    // the player auction, once it is close: the most important date of the season
    const an = h.agent?.auction?.next;
    const aucNext = an && an.inWeeks <= 3 ? `<p class="rs-next-t rs-auc-next">${ic('trophy')}<span><b>${esc(an.name)} auction</b> ${an.inWeeks <= 0 ? 'this week' : an.inWeeks === 1 ? 'next week' : `in ${an.inWeeks} weeks`}${h.agent.auction.price ? ` · base ${usd(h.agent.auction.price)}` : ''}</span></p>` : '';
    const match = K.panel('Your next match', nm ? `<div class="rs-coach">${face(nm.look)}<div><b>${esc(nm.opponent || nm.title)}</b><small>${esc(nm.round ? `${nm.title} · ${nm.round}` : nm.title)}</small><p>${esc(nm.day)}, ${esc(nm.format || 'one game to 11')}.</p></div></div>${ntLine}`
      : `${aucNext}${h.circuit ? (ntLine || aucNext ? ntLine : '<p class="rc-note">No match this week. Enter a tournament.</p>') : `<p class="rc-note">${h.registered ? 'Your first academy match is next week.' : 'Matches start once you are training.'}</p>`}`, { cls: 'rs-card' });
    const w = h.wallet, wl = [
      w.job ? [`Pay: ${w.job.days} shifts at ${w.job.place}`, `+${usd(w.job.pay * w.job.days)}`] : null,
      w.term?.plan ? [`Term fee, this week (${w.term.plan.left} left)`, `−${usd(w.term.plan.weekly)}`] : null,
      ...w.extras.map((x) => [x.name, `−${usd(x.cost)}`]),
      ['Living costs', '−$35'],
    ].filter(Boolean).map(([a, b]) => `<li><span>${esc(a)}</span><b class="${b.startsWith('−') ? 'neg' : ''}">${b}</b></li>`).join('');
    const wallet = K.panel('Your money', `<p class="rs-money">${usd(w.money)}</p><ul class="rs-ledger">${wl}</ul>${w.term ? `<p class="rc-note">${w.term.weeksLeft} weeks left this term.</p>` : ''}`, { cls: 'rs-card' });
    const ci = h.circuit;
    const when = (n) => (n <= 0 ? 'This week' : n === 1 ? 'Next week' : `In ${n} weeks`);
    const coachOnly = ci && ci.events.some((e) => !e.entered && !e.canEnter && e.reason === 'coach');
    const evRow = (e, k) => {
      const act = e.entered ? `<span class="rs-in">${ic('check')}${e.byCoach ? 'Coach entered you' : 'Entered'}</span>${!e.byCoach && !e.live ? K.btn('Withdraw', { k: SEC, size: 'sm', act: 'rcCirc', d: { id: e.id, how: 'withdraw' } }) : ''}`
        : e.canEnter ? K.btn(`Enter · ${usd(e.cost)}`, { k: 'pri', size: 'sm', act: 'rcCirc', d: { id: e.id, how: 'enter' } }) : '';
      return `<li class="${e.entered ? 'in' : ''}"><div><b>${esc(e.name)}</b><small>${when(e.inWeeks)}${k === 0 ? ` · ${e.size} players, ${esc(e.format)} · winner ${usd(e.prize)}` : ''}</small></div><div class="rs-ev-act">${act}</div></li>`;
    };
    const events = ci ? K.panel('Tournaments', `<ul class="rs-events">${ci.events.slice(0, 2).map(evRow).join('') || '<li><small>No tournaments in the next few weeks.</small></li>'}</ul>${coachOnly ? '<p class="rc-note rs-ev-note">Your coach picks your tournaments for now.</p>' : ''}`, { cls: 'rs-card' }) : '';
    // the national stage (Slice 3): the Championship, then the contract and the caps once you play for your country
    const nat = h.national;
    const NC_WORDS = { later: 'Invitations go out a few weeks before', 'not-invited': 'Not invited this year', invited: 'You are invited', entered: 'Entered', declined: 'You said no this year', played: 'Played' };
    const natHtml = nat ? `<div class="rs-nat"><p><b>${esc(nat.nc.name)}</b><small>${nat.nc.inWeeks <= 0 ? 'This week' : nat.nc.inWeeks === 1 ? 'Next week' : `In ${nat.nc.inWeeks} weeks`} · ${esc(NC_WORDS[nat.nc.status] || '')}${nat.nc.titles ? ` · champion ${nat.nc.titles}×` : nat.nc.best ? ` · best: ${esc(nat.nc.best)}` : ''}</small></p>
      ${nat.team ? (nat.walked ? '<p class="rc-note">You no longer play for your country.</p>' : `<p><b>National team</b><small>${nat.caps} cap${nat.caps === 1 ? '' : 's'}${nat.contract ? ` · tier ${esc(nat.contract.tier)} contract, ${usd(nat.contract.weekly)} a week` : ' · no contract'}</small></p>${K.btn('Stop playing for my country', { k: 'ghost', size: 'sm', act: 'rcAsk', v: 'walk-away' })}`) : ''}</div>` : '';
    // your agent and the next player auction (opens with the agency's letter)
    const ag = h.agent, au = ag?.auction;
    const agHtml = ag && ag.name ? `<div class="rs-nat rs-ag"><p><b>Agent: ${esc(ag.name)}</b><small>${ag.current ? esc(ag.tier[0].toUpperCase() + ag.tier.slice(1)) : 'Not paid for this season'}${au && au.next ? ` · ${esc(au.next.name)} auction ${au.next.inWeeks <= 0 ? 'this week' : au.next.inWeeks === 1 ? 'next week' : `in ${au.next.inWeeks} weeks`}${au.price ? `, base ${usd(au.price)}` : ''}` : au && au.entered ? ' · auctions done this season' : au ? ' · your agent sets a base price before the auctions' : ''}</small></p></div>`
      : ag ? `<div class="rs-nat rs-ag"><p><b>No agent</b><small>Only an agent can put you in a league auction.</small></p>${K.btn('Meet the agents', { k: 'ghost', size: 'sm', act: 'rcAsk', v: 'agent-meeting' })}</div>` : '';
    // with the national and agent lines on the card, the ranking shows the rows around you
    const rankRows = (rows, n) => { if (rows.length <= n) return rows; const i = Math.max(0, rows.findIndex((r) => r.me)); const from = Math.max(0, Math.min(rows.length - n, i - Math.floor(n / 2))); return rows.slice(from, from + n); };
    const results = ci ? K.panel(ci.ranking ? `${esc(ci.region)} ranking` : 'Results', `${ci.ranking ? `<table class="rs-rank">${rankRows(ci.ranking.rows, nat && ag ? 3 : nat || ag ? 4 : 9).map((r) => `<tr class="${r.me ? 'me' : ''}"><td>${r.rank}</td><td>${esc(r.name)}</td><td>${r.points}</td></tr>`).join('')}</table>${ci.ranking.rank ? '' : '<p class="rc-note">Play a regional tournament to get a ranking.</p>'}` : ''}
        ${natHtml}${agHtml}<ul class="rs-res">${ci.results.slice(0, nat || ag ? (nat && ag ? 1 : 2) : 3).map((r) => `<li><span>${esc(r.name)}</span><b class="${r.stage === 'W' ? 'gold' : ''}">${esc(r.words)}</b></li>`).join('') || '<li><span>No results yet.</span></li>'}</ul>`, { cls: 'rs-card' }) : '';
    const banner = ci && ci.events[0] && ci.events[0].inWeeks <= 1 ? `<div class="rs-banner">${ic('trophy')}<b>${esc(ci.events[0].name)}</b><span>${when(ci.events[0].inWeeks)}${ci.events[0].entered ? ' · entered' : ''}</span></div>` : '';
    const week = K.panel(`This week <small>tap a training day</small>${h.circuit ? `<span class="rs-wk-acts">${coachBtns}</span>` : ''}`, `<div class="rw-strip rs-strip">${strip}</div>${food ? `<h4>Food plan</h4><div class="rc-chips">${food}</div>` : ''}`, { cls: 'rs-week' });
    // on the circuit the money is one line on the coach's card (the total is in the header), so the week fits beside the tournaments
    if (ci) {
      return `<div class="rs-grid rs-ci-top">${coach}${match}${events}</div><div class="rs-grid rs-ci">${week}${results}</div>
      <div class="rc-go">${K.btn('Start the week', { k: 'pri', size: 'lg', icon: 'play', act: 'rcStart', primary: true })}</div>`;
    }
    return `<div class="rs-grid">${coach}${match}${wallet}</div>
      ${week}
      <div class="rc-go">${K.btn('Start the week', { k: 'pri', size: 'lg', icon: 'play', act: 'rcStart', primary: true })}</div>`;
  };
  // ---- the Pro home (Slice 5): the club, this week's tie, the contract; the week; a card per opened feature ----
  const ordinal = (n) => ORD(n);
  const ORD = (n) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
  const OB = { shoot: 'Photo shoot', appearance: 'Store appearance' };
  const proHome = (v, o) => {
    const c = car(), h = CA.careerHome(c), P = h.pro;
    const cl = P.club, L = P.lineup;
    const club = K.panel(esc(cl.name), `<p class="rs-mline">${esc(cl.league)} · ${esc(cl.division)} · <b>${ORD(cl.position)} of ${cl.of}</b></p>
      <table class="rs-rank">${cl.table.slice(0, 3).map((r, i) => `<tr class="${r.name === cl.name ? 'me' : ''}"><td>${i + 1}</td><td>${esc(r.name)}</td><td>${r.pts} pts</td></tr>`).join('')}</table>
      <p class="rs-mline">Manager: <b>${esc(cl.manager || '')}</b></p>`, { cls: 'rs-card' });
    const tie = K.panel(L ? `This week: ${esc(L.opponent)}` : 'This week', L ? `<p class="rs-mline">${L.home ? 'Home' : 'Away'}${L.big ? ' · a big one' : ''} · ${L.status === 'in' ? '<b class="ok">You play</b>' : L.status === 'bench' ? 'On the bench' : 'Not in the squad'}</p>
      <ul class="rs-tie">${L.rubbers.map((r) => `<li class="${r.me ? 'me' : ''}"><span>${esc(r.name)}</span><b>${esc(r.ours.join(' & ') || '—')}</b><small>v ${esc(r.theirs.join(' & ') || '—')}</small></li>`).join('')}</ul>`
      : `${nextBits(h)}`, { cls: 'rs-card' });
    const ag = h.agent;
    const deal = K.panel('Your contract', `<p class="rs-big">${cl.salary ? `${usd(cl.salary)} <small>a season</small>` : `${usd(cl.pay)} <small>a week</small>`}</p>
      <p class="rs-mline">${usd(cl.pay)} a week · until the end of season ${cl.until}</p>
      ${ag?.name ? `<p class="rs-mline">Agent: <b>${esc(ag.name)}</b>${ag.auction?.next ? ` · ${esc(ag.auction.next.name)} auction ${ag.auction.next.inWeeks <= 1 ? (ag.auction.next.inWeeks <= 0 ? 'this week' : 'next week') : `in ${ag.auction.next.inWeeks} weeks`}` : ''}</p>` : ''}
      ${nextBits(h, true)}`, { cls: 'rs-card' });
    // the week: the club coach's plan; sponsor days are booked in (change one and you miss it)
    const days = draft(o), md = o.week7.matchDays || {};
    const obs = P.obligations || [];
    const strip = o.week7.names.map((n, i) => {
      const ob = obs.find((x) => x.day === i);
      let slot;
      if (md[i]) slot = `<div class="rw-slot match"><small>Match</small><b>${esc(md[i])}</b></div>`;
      else if (ob && days[i]?.day === 'sponsor-event') slot = `<button class="rw-slot job" data-sheet="rcSlot" ${dset({ i, kind: 'day' })}><small>${esc(ob.brand)}</small><b>${esc(OB[ob.kind] || 'Sponsor day')}</b></button>`;
      else { const a = (o.day || []).find((x) => x.id === days[i]?.day); slot = `<button class="rw-slot ${a ? '' : 'rest'} ${ob ? 'warn' : ''}" data-sheet="rcSlot" ${dset({ i, kind: 'day' })}><small>${ob ? 'Missing a sponsor day' : 'Day'}</small><b>${esc(a?.name || 'Rest day')}</b><span class="rc-hs">${hints((a?.hints || []).slice(0, 2))}</span></button>`; }
      const ev = (o.evening || []).find((x) => x.id === days[i]?.evening);
      return `<div class="rw-day ${md[i] ? 'md' : ''}"><h4>${esc(n)}</h4>${slot}<button class="rw-eve" data-sheet="rcSlot" ${dset({ i, kind: 'evening' })}>${ic('moon')}<span>${esc(ev?.name || 'Evening')}</span></button></div>`;
    }).join('');
    const coach = coachOf(o);
    const week = K.panel(`This week <small>${esc(coach ? `${coach.name}’s plan` : 'the club coach’s plan')}: tap a day to change it</small>`, `<div class="rw-strip rs-strip">${strip}</div>`, { cls: 'rs-week' });
    // a card per opened feature, in the order they open
    const cards = [];
    if (P.body) cards.push(K.panel('Body', `<p class="rs-mline">Freshness <b>${esc(P.body.freshness)}</b> · fitness <b>${esc(P.body.fitness)}</b> · mood <b>${esc(P.body.morale)}</b></p>${P.body.injuries.length ? `<ul class="rs-res">${P.body.injuries.map((i) => `<li><span>${esc(i.region)} (${esc(i.grade)})</span><b>${esc(i.stageName || '')}</b></li>`).join('')}</ul>` : '<p class="rc-note">No injuries.</p>'}`, { cls: 'rs-card rs-f' }));
    if (P.focus) cards.push(K.panel('Working on', `${P.focus.length ? `<ul class="rs-res">${P.focus.map((f) => `<li><span>${esc(f.label)}</span><b>${f.weeks} week${f.weeks === 1 ? '' : 's'}</b></li>`).join('')}</ul>` : '<p class="rc-note">Nothing chosen yet.</p>'}${K.btn('See the analyst', { k: SEC, size: 'sm', act: 'rcAsk', v: 'analyst-meeting' })}`, { cls: 'rs-card rs-f' }));
    if (P.sponsors) cards.push(K.panel('Sponsors', P.sponsors.length ? `<ul class="rs-res">${P.sponsors.map((d) => `<li><span>${esc(d.name)} <small>${esc(d.category)}</small></span><b>${d.apps.done}/${d.apps.need} days</b></li>`).join('')}</ul>${obs.length ? `<p class="rs-mline">This week: ${obs.map((x) => `${esc(OB[x.kind] || 'Sponsor day')} for ${esc(x.brand)}, ${esc(o.week7.long?.[x.day] || o.week7.names[x.day])}`).join('; ')}</p>` : ''}` : '<p class="rc-note">No deals yet.</p>', { cls: 'rs-card rs-f' }));
    if (P.press) cards.push(K.panel('Press', `<p class="rs-mline">${esc(P.press.spotlight)}</p>${P.press.headline ? `<p class="rs-head">“${esc(P.press.headline.text)}”</p>` : ''}`, { cls: 'rs-card rs-f' }));
    if (P.people) cards.push(K.panel('People', `${P.people.romance ? `<p class="rs-mline">With <b>${esc(P.people.romance.with)}</b></p>` : ''}${P.people.friends.length ? `<p class="rs-mline">Friends: ${esc(P.people.friends.map((f) => f.name.split(' ')[0]).join(', '))}</p>` : '<p class="rc-note">No close friends yet.</p>'}${P.people.rivals.length ? `<p class="rs-mline">Rival: <b>${esc(P.people.rivals[0].name)}</b> ${P.people.rivals[0].w}–${P.people.rivals[0].l}</p>` : ''}`, { cls: 'rs-card rs-f' }));
    if (P.staff.length) cards.push(K.panel('Club staff', `<ul class="rs-staff">${P.staff.map((m) => `<li><b>${esc(m.name)}</b> <small>${esc(m.roleName)}</small><span>${esc(m.text)}</span></li>`).join('')}</ul>${h.staffOpen ? K.btn('Hire your own', { k: SEC, size: 'sm', act: 'rcAsk', v: 'shortlist' }) : ''}`, { cls: 'rs-card rs-f' }));
    return `<div class="rs-grid rs-pro-top">${club}${tie}${deal}</div><div class="rs-grid rs-pro">${week}<div class="rs-side">${cards.join('')}</div></div>
      <div class="rc-go">${K.btn('Start the week', { k: 'pri', size: 'lg', icon: 'play', act: 'rcStart', primary: true })}</div>`;
  };
  // the next match or event, when there is no tie this week (or under the contract)
  const nextBits = (h, small = false) => {
    const nm = h.nextMatch;
    if (small) return '';
    return nm ? `<p class="rs-mline"><b>${esc(nm.opponent || nm.title)}</b> · ${esc(nm.round ? `${nm.title} · ${nm.round}` : nm.title)} · ${esc(nm.day || '')}</p>` : '<p class="rc-note">No tie this week. Train well.</p>';
  };
  const lockedPage = () => `<div class="mt-wrap rx rx-${ROUTE} rc-new"><div class="rc-head">${K.ribbon('Career', 'Locked')}</div>
    ${K.panel('Not yet', `<p>${esc(PB.CAREER_LOCKED)}</p>`)}<div class="rc-go">${K.btn('Play Quick Play', { k: 'pri', size: 'lg', icon: 'play', act: 'hubMode', v: 'quick', primary: true })}</div></div>`;

  PB.screen('career', {
    title: 'Career',
    render() {
      const c = car();
      if (!c) return lockedPage();
      const v = CA.careerView(c);
      if (UI.report) return reportView(v, UI.report);
      // a story moment waiting: it plays as its own scene (core/scene.js)
      if (v.staged && CA.storyNext(c) && PB.scene) { PB.after(0, () => PB.scene()); return `<div class="mt-wrap rx rx-${ROUTE}"></div>`; }
      if (v.staged && !v.retired) {
        const o = opts(), dv = CA.dayView(c);
        const h = CA.careerHome(c);
        const body = dv.started ? dayHome(v, o, dv) : h?.pro?.club ? proHome(v, o) : studentHome(v, o);
        return `<div class="mt-wrap rx rx-${ROUTE} rs-home">${head(v)}<div class="rc-body">${body}</div></div>`;
      }
      if (v.retired && PB.rcAfter) return PB.rcAfter.render(v);
      const tabs = tabsFor(v), t = tabs.some(([k]) => k === PB.tab('career', 'week')) ? PB.tab('career', 'week') : 'week';
      const body = { week: weekTab, overview: overviewTab, inbox: inboxTab, body: bodyTab, team: teamTab, clubs: clubsTab, life: lifeTab, academy: (x) => PB.rcAfter.academy(x), owner: (x) => PB.rcAfter.owner(x) }[t](v);
      return `<div class="mt-wrap rx rx-${ROUTE}">${head(v)}<div class="rc-tabs">${K.tabs(tabs, t, 'rcTab')}</div><div class="rc-body">${body}</div></div>`;
    },
  });
})();
