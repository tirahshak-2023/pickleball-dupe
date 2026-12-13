// ROUTE B · Career pages: This week (three focused steps, then Confirm; report and event after Start) and Tour (opens table, one detail panel).
const C_opt = (o) => `<button class="cr-opt ${o.on ? 'on' : ''} ${o.cls || ''}" data-act="${o.act}" data-v="${o.id}" aria-pressed="${!!o.on}"><i>${ic(o.icon)}</i><span><b>${o.name}${o.flag ? `<s class="${o.flag[0]}">${o.flag[1]}</s>` : ''}</b>${C_chips(o.chips)}</span>${o.n ? `<u>${o.n}</u>` : o.on ? `<u>${ic('check')}</u>` : ''}</button>`;
const C_evIcon = (ev) => (ev ? ic(C_EVI[ev[0]]) : ic('plus'));

// ---- the 7-day strip: the week as a broadcast schedule ------------------------------------------------------------------
function C_strip(c) {
  const started = c.phase === 'week', lock = c.phase !== 'plan', ne = C_nowEv(), entered = c.entered != null, played = c.eventDone === c.wk;
  const slot = (i, days) => {
    const a = c.day[i] ? C_day(c.day[i]) : null, T = lock ? 'div' : 'button';
    return `<${T} class="cr-cell ${a ? '' : 'empty'} ${started ? 'done' : ''}" style="grid-column:span 2" ${lock ? '' : 'data-act="cr_step" data-v="day"'}><small>${days}</small>${a ? `<b>${ic(a[4])}${a[1]}</b>${C_chips(a[5].slice(0, 2))}` : `<b class="m">${ic('plus')}Pick an activity</b>`}${started && a ? `<u>${ic('check')}</u>` : ''}</${T}>`;
  };
  const travel = `<div class="cr-cell fixed ${started ? 'done' : ''}"><small>Fri</small><b>${ic('pin')}Travel and rest</b>${started ? `<u>${ic('check')}</u>` : ''}</div>`;
  const evName = entered && ne >= 0 ? D.TOUR[ne].n : null;
  const wend = evName
    ? `<div class="cr-cell ev ${started && !played ? 'now' : ''} ${played ? 'done' : ''}" style="grid-column:span 2"><small>${played ? 'Sat · played' : started ? 'Sat · today' : 'Sat to Sun'}</small><b>${ic('trophy')}${esc(evName)}</b><span class="cr-sub">Round of 16 vs Jake Hollis</span>${played ? `<u>${ic('check')}</u>` : ''}</div>`
    : `<button class="cr-cell fixed free" style="grid-column:span 2" data-act="cr_goto" data-v="tour"><small>Sat to Sun</small><b>${ic('sun')}Free weekend</b><span class="cr-sub">No event entered · open Tour</span></button>`;
  const ev = D.EVENINGS.find((e) => e[0] === c.eve), food = D.FOODS.find((f) => f[0] === c.food), T = lock ? 'div' : 'button';
  return `<div class="cr-strip">
    ${slot(0, 'Mon to Tue')}${slot(1, 'Wed to Thu')}${travel}${wend}
    <${T} class="cr-eve" style="grid-column:span 5" ${lock ? '' : 'data-act="cr_step" data-v="eve"'}><i>${C_evIcon(ev)}</i><small>Every evening</small><b>${ev ? ev[1] : 'Pick an evening'}</b>${ev ? C_chips(ev[2].split(' · ').slice(0, 2)) : ''}</${T}>
    <${T} class="cr-eve food" style="grid-column:span 2" ${lock ? '' : 'data-act="cr_step" data-v="food"'}><i>${ic(C_FOODI[c.food] || 'food')}</i><small>Food</small><b>${food ? food[1] : 'Pick a plan'}</b></${T}>
  </div>`;
}

// ---- week report (after Start week) ------------------------------------------------------------------------------------------
function C_report(c) {
  const rep = c.report || [];
  return `<section class="panel cr-rep"><header><h3>Week report</h3><span class="aside">What changed, and why</span></header><div class="pbody">${rep.map((r) => `<div class="cr-rr ${r.d}"><i>${ic(r.d === 'up' ? 'bolt' : r.d === 'down' ? 'down' : r.d === 'warn' ? 'info' : 'clock')}</i><span><b>${esc(r.chip)}</b><em>${esc(r.why)}</em></span></div>`).join('') || K.empty('Nothing to report', 'A quiet week.')}</div></section>`;
}

function C_fixture(c) {
  const ne = C_nowEv(), e = D.TOUR[ne], cert = C_CERT[c.body.cert], plan = C_PLANS.find((p) => p[0] === c.plan);
  return `<section class="panel cr-fx"><header><h3>${esc(e.n)}</h3><span class="aside">Round of 16</span></header><div class="pbody">
    <div class="cr-vs"><div class="cr-side">${PB.face('me')}<b>${esc(S.look.name)}</b><small>Seed ${e.seed ?? '-'}</small></div><span class="cr-vsb">VS</span><div class="cr-side opp">${PB.face('jake-hollis')}<b>Jake Hollis</b><small>Rival · leads 2–1</small></div></div>
    <div class="cr-brief">
      <div><i>${ic(c.body.cert === 'fit' ? 'check' : 'medical')}</i><span><small>Certificate</small><b>${cert[0]}</b></span></div>
      <div><i>${ic('target')}</i><span><small>Game plan</small><b>${plan ? plan[1] : 'None set'}</b></span></div>
    </div>
    <p class="cr-pro">${ic('gear')}<span>Career match: <b>Pro controls</b> for opens and the national team. Press Play event when ready.</span></p></div></section>`;
}
function C_result(c) {
  const r = c.result;
  return `<section class="panel cr-fx res ${r.win ? 'win' : 'loss'}"><header><h3>Saltport Open</h3><span class="aside">Round of 16 · played</span></header><div class="pbody">
    <div class="cr-big"><b class="num">${r.win ? 'Won' : 'Lost'}</b><span>${r.gw[0] + r.gw[1] > 0 && (r.gw[0] > 1 || r.gw[1] > 1) ? `${r.gw[0]}–${r.gw[1]} in games` : `${r.you}–${r.bot}`} vs Jake Hollis</span></div>
    <div class="cr-gain"><div><small>Prize</small><b class="num">+${C_money(r.prize)}</b></div><div><small>Tour Points</small><b class="num">+${r.tour}</b></div><div><small>Career Level</small><b class="num">+${r.lv.toFixed(2)}</b></div></div>
    <p class="cr-pro">${ic('chart')}<span>Tour rank <b>${r.rankBefore}</b> to <b>${r.rankAfter}</b>.${r.win ? ' A win over a stronger rival moves you the most.' : ' A close loss still earns points. Rival rematches stay open.'}</span></p></div></section>`;
}

// ---- Tour ------------------------------------------------------------------------------------------------------------------------
const C_DIV = ['Amateur', 'Amateur', 'Intermediate', 'Intermediate', 'Intermediate', 'Pro event', 'Pro event', 'Pro event'];
const C_ENTRY = ['', '', 'Level 4.0 or higher', 'Level 4.0 or higher', 'Level 4.0 or higher', 'Top 24 on Tour Points', 'Top 16 on Tour Points', 'Top 8 on Tour Points'];
const C_evState = (c, e, i) => {
  const r = c.tourRes && c.tourRes[i];
  if (r) return { k: 'done', text: r.text, wk: `Wk ${r.wk}` };
  if (i === 0) return { k: 'done', text: e.status, wk: e.when };
  if (e.now) return c.entered == null ? { k: 'open', text: 'Entry open', wk: 'This week' } : { k: 'in', text: c.phase === 'week' ? 'Entered · locked' : 'Entered', wk: 'This week' };
  return { k: 'lock', text: e.status, wk: e.when };
};
function C_rankSnippet(c) {
  const t = C_table(c), me = t.findIndex((r) => r.me), keep = new Set([0, me - 1, me, me + 1].filter((i) => i >= 0 && i < t.length));
  const idx = [...keep].sort((a, b) => a - b);
  let out = '', prev = -1;
  idx.forEach((i) => {
    if (prev >= 0 && i - prev > 1) out += '<div class="cr-gap">· · ·</div>';
    const r = t[i]; out += `<div class="cr-rk ${r.me ? 'me' : ''}"><b class="num">${r.rank}</b><span>${esc(r.name)}</span><em>${PB.fmt(r.p)}</em></div>`; prev = i;
  });
  return out;
}

// ---- the week as three focused steps, then Confirm ---------------------------------------------------------------------------------
const C_STEPS = [['day', 'Daytime'], ['eve', 'Evening'], ['food', 'Food'], ['review', 'Confirm']];
function C_stepper(c) {
  const cur = S.crui.step || 'day', done = { day: c.day.length > 0, eve: !!c.eve, food: !!c.food, review: false };
  return `<div class="cr-stp">${C_STEPS.map(([id, l], i) => `<button class="${cur === id ? 'on' : ''} ${done[id] ? 'ok' : ''}" data-act="cr_step" data-v="${id}" aria-current="${cur === id}"><b class="num">${i + 1}</b><span>${l}${id === 'day' ? ` ${c.day.length}/2` : ''}</span>${done[id] ? ic('check') : ''}</button>`).join('')}</div>`;
}
function C_stepPanel(c, step) {
  const st = C_stage(c);
  const hd = { day: ['Daytime', 'Pick up to two. A third replaces the oldest.'], eve: ['Evening', 'One evening, every night of the week.'], food: ['Food plan', 'Hints, never rules.'] }[step];
  let body;
  if (step === 'day') {
    body = `<div class="cr-opts two">${D.DAY_ACTS.map(([id, name, , , icon, hints]) => {
      const i = c.day.indexOf(id);
      return C_opt({ act: 'cday', id, icon, name, chips: hints, on: i >= 0, n: i >= 0 ? i + 1 : 0, flag: st && st.ok.includes(id) ? ['ok', 'Helps now'] : st && st.no.includes(id) ? ['bad', 'Setback risk'] : null });
    }).join('')}</div>`;
  } else if (step === 'eve') {
    body = `<div class="cr-opts two tall">${D.EVENINGS.map(([id, name, hint]) => C_opt({ act: 'ceve', id, icon: C_EVI[id], name, chips: hint.split(' · '), on: c.eve === id, cls: 'tall', flag: st && st.eveOk.includes(id) ? ['ok', 'Helps now'] : st && st.eveNo.includes(id) ? ['bad', 'Setback risk'] : null })).join('')}</div>`;
  } else {
    body = `<div class="cr-opts two tall">${D.FOODS.map(([id, name, hint]) => C_opt({ act: 'cfood', id, icon: C_FOODI[id], name, chips: [hint], on: c.food === id, cls: 'tall' })).join('')}</div>`;
  }
  return `<section class="panel cr-sp"><header><h3>${hd[0]}</h3><span class="aside">${hd[1]}</span>${step === 'day' ? K.btn(st ? "Physio's picks" : 'Suggested picks', { k: 'sec', size: 'sm', act: 'cr_suggest', icon: 'medical' }) : ''}</header><div class="pbody">${body}</div></section>`;
}
const C_hints = (c) => {
  const ev = D.EVENINGS.find((e) => e[0] === c.eve), fd = D.FOODS.find((f) => f[0] === c.food), hints = [];
  [...c.day.flatMap((id) => C_day(id)[5]), ...(ev ? ev[2].split(' · ') : []), ...(fd && /^[↑↓⚠]/.test(fd[2]) ? [fd[2]] : [])].forEach((h) => { const key = h.replace(/^[↑↓⚠]+\s*/, ''), i = hints.findIndex((x) => x.replace(/^[↑↓⚠]+\s*/, '') === key); if (i < 0) hints.push(h); else if (h.length > hints[i].length && h[0] === hints[i][0]) hints[i] = h; });
  return hints.slice(0, 8);
};
const C_phys = (c) => {
  const inj = C_inj(c), st = C_stage(c), a = C_assess(c);
  return inj ? `<div class="cr-phys ${a.bad.length ? 'bad' : a.good.length ? 'good' : ''}"><small>${ic('medical')}Physio · ${esc(inj.region)}, stage ${inj.stage} of 6 (${st.n})</small><p>${a.bad.length ? `<b>Setback risk:</b> ${esc(a.bad.join(' and '))}. ${esc(st.bad)} slow this stage.` : a.good.length ? `<b>This helps:</b> ${esc(a.good.join(' and '))}.` : `Nothing here helps the stage on. It responds to: ${esc(st.help.toLowerCase())}.`}</p></div>` : `<div class="cr-phys good"><small>${ic('check')}Physio · Fit</small><p>No injury. Train as you like, but rest still matters.</p></div>`;
};
const C_lastWeek = (c) => (c.lastWeek ? `<div class="cr-lw"><small>Last week</small><span>Club pay <b>+${C_money(c.lastWeek.pay)}</b> · Staff <b>-${C_money(c.lastWeek.staff)}</b></span></div>` : '');
// the small supporting panel beside a step: what you have picked so far
function C_picks(c) {
  const rows = [['Day 1', c.day[0] ? C_day(c.day[0]) : null], ['Day 2', c.day[1] ? C_day(c.day[1]) : null]].map(([l, a]) => `<div class="cr-sl ${a ? '' : 'none'}"><small>${l}</small><b>${a ? ic(a[4]) + a[1] : 'Not picked'}</b></div>`);
  const ev = D.EVENINGS.find((e) => e[0] === c.eve), fd = D.FOODS.find((f) => f[0] === c.food);
  rows.push(`<div class="cr-sl"><small>Evening</small><b>${ev ? ic(C_EVI[ev[0]]) + ev[1] : 'Not picked'}</b></div>`, `<div class="cr-sl"><small>Food</small><b>${fd ? ic(C_FOODI[fd[0]]) + fd[1] : 'Not picked'}</b></div>`);
  return `<section class="panel cr-sum"><header><h3>Your week so far</h3></header><div class="pbody"><div class="cr-sls">${rows.join('')}</div><div class="cr-add"><small>It adds up to</small>${C_chips(C_hints(c))}</div>${C_phys(c)}${C_lastWeek(c)}</div></section>`;
}
// step 4 (and the confirmed state): the whole week on one strip, nothing else
function C_review(c) {
  const locked = c.phase === 'planned';
  return `<section class="panel cr-rv"><header><h3>${locked ? 'Plan confirmed' : 'Your week'}</h3><span class="aside">${locked ? 'Editable until you press Start week' : 'Tap a block to change it. Nothing locks until Start week.'}</span></header><div class="pbody">${C_strip(c)}<div class="cr-rv2"><div class="cr-add"><small>It adds up to</small>${C_chips(C_hints(c))}${C_lastWeek(c)}</div>${C_phys(c)}</div></div></section>`;
}
// after Start week: what happened, and (right) the event, the result, or a calm "no event"
function C_wcard(c) {
  const played = c.eventDone === c.wk, entered = c.entered != null;
  if (entered && played && c.result) return C_result(c);
  if (entered) return C_fixture(c);
  const nx = D.TOUR.find((e, i) => C_evState(c, e, i).k === 'lock') || D.TOUR[2];
  return `<section class="panel cr-sum"><header><h3>No event this week</h3></header><div class="pbody"><div class="cr-calm">${ic('sun')}<p>The week is played. Nothing is entered, so the weekend is yours.</p></div>
    <div class="cr-next"><small>Next entry</small><b>${esc(nx.n)}</b><em>${esc(nx.where)} · ${esc(nx.when)} · ${nx.pts} Tour Points</em><em>${esc(nx.status)}</em></div></div></section>`;
}
C_PAGE.week = (c) => {
  if (c.phase === 'week') return `<div class="cr-w2 two">${C_report(c)}${C_wcard(c)}</div>`;
  if (c.phase === 'planned') return `<div class="cr-w2 one">${C_review(c)}</div>`;
  const step = S.crui.step || 'day';
  if (step === 'review') return `<div class="cr-w2 one pre">${C_stepper(c)}${C_review(c)}</div>`;
  return `<div class="cr-w2 two pre">${C_stepper(c)}${C_stepPanel(c, step)}${C_picks(c)}</div>`;
};


C_PAGE.tour = (c) => {
  const ne = C_nowEv(), sel = S.crui.ev ?? (ne >= 0 ? ne : Math.max(0, D.TOUR.findIndex((x, i) => C_evState(c, x, i).k === 'lock'))), e = D.TOUR[sel], stt = C_evState(c, e, sel);
  const rows = D.TOUR.map((x, i) => {
    const s = C_evState(c, x, i), ic2 = { done: 'check', open: 'flag', in: 'check', lock: 'lock' }[s.k];
    return `<button class="cr-tr ${s.k} ${i === sel ? 'sel' : ''}" data-act="cr_ev" data-v="${i}"><b>${esc(x.n)}<small>${esc(x.where)}</small></b><span>${s.wk}</span><span>${C_DIV[i]}</span><span class="num">${x.pts}</span><span class="num">${x.seed ?? '–'}</span><em>${ic(ic2)}${esc(s.text)}</em></button>`;
  }).join('');
  const canWithdraw = stt.k === 'in' && c.phase !== 'week';
  const isNow = sel === D.TOUR.findIndex((x) => x.now), entered = c.entered != null && isNow && stt.k === 'in';
  const cert = C_CERT[c.body.cert], plan = C_PLANS.find((p) => p[0] === c.plan);
  const fix = entered ? `<div class="cr-fxm"><div class="vs"><span class="cr-rf">${PB.face('me')}</span><b>${esc(S.look.name)}</b><em>vs</em><b>Jake Hollis</b><span class="cr-rf">${PB.face('jake-hollis')}</span></div>
      <div class="bf"><span>${ic(c.body.cert === 'fit' ? 'check' : 'medical')}Certificate: <b>${cert[0]}</b></span><span>${ic('target')}Game plan: <b>${plan ? plan[1] : 'None set'}</b></span><span>${ic('gear')}Pro controls</span></div>
      <p class="hint">${c.phase === 'week' ? 'Press Play event when you are ready.' : 'Start the week first. The event is played at the end of it.'}</p></div>` : '';
  const res = c.result && c.tourRes && c.tourRes[sel] && c.eventDone === c.wk ? `<p class="cr-lockn ok">${ic('check')}<span>${c.result.win ? 'Won' : 'Lost'} vs Jake Hollis · <b>+${C_money(c.result.prize)}</b> · <b>+${c.result.tour}</b> Tour Points</span></p>` : '';
  const note = stt.k === 'lock' ? `<p class="cr-lockn">${ic('lock')}<span>${esc(stt.text.replace('Locked · ', 'Locked: ').replace('Top 8 only', 'Locked: top 8 on Tour Points'))}${C_ENTRY[sel] && !/needs/.test(stt.text) ? `. Entry: ${C_ENTRY[sel]}` : ''}</span></p>`
    : stt.k === 'done' ? `<p class="cr-lockn ok">${ic('check')}<span>${esc(stt.text)}</span></p>${res}`
    : `<p class="cr-lockn ${stt.k === 'in' ? 'ok' : ''}">${ic(stt.k === 'in' ? 'check' : 'flag')}<span>${stt.k === 'in' ? 'You are in the draw.' : 'Entry is open.'} Opens accept <b>${cert[0]}</b>. Entering Unfit is allowed but makes an injury worse.</span></p>`;
  const detail = `<section class="panel cr-ed"><header><h3>${esc(e.n)}</h3><span class="aside">${esc(e.where)} · ${stt.wk}</span></header><div class="pbody">
    <div class="cr-facts"><div><small>Division</small><b>${C_DIV[sel]}</b></div><div><small>Tour Points</small><b class="num">${e.pts}</b></div><div><small>Your seed</small><b class="num">${e.seed ?? '–'}</b></div></div>
    ${note}${fix}${canWithdraw ? `<div class="cr-wd">${K.btn('Withdraw', { k: 'danger', size: 'sm', act: 'cwithdraw', icon: 'x' })}</div>` : ''}
    <div class="cr-rkh"><small>Tour ranking</small><em>You are ${C_myRank(c)} of ${C_table(c).length}</em></div>${C_rankSnippet(c)}</div></section>`;
  return `<div class="cr-tour"><section class="panel cr-tt"><header><h3>This season</h3><span class="aside">Seed 1 is the top · Division follows your Career Level</span></header><div class="pbody">
      <div class="cr-trh"><span>Event</span><span>When</span><span>Division</span><span>Points</span><span>Seed</span><span>Status</span></div>${rows}</div></section>${detail}</div>`;
};
