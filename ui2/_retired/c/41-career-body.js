// ROUTE C · Career pages: TOUR (the opens, your standing) and BODY (the way back, condition, certificate).

// ---- TOUR ---------------------------------------------------------------------------------------------------
PB.act('cr_pickopen', ({ v }) => { S.C_ui.selOpen = +v; });
const C_openRow = (o, i) => {
  const c = S.career, st = C_openState(o, i), now = st.k === 'open', inn = c.entered === o.n, started = c.phase === 'week';
  let end = '';
  if (st.k === 'done') end = `<span class="cr-st ok">${ic('trophy')} ${esc(st.label)}</span>`;
  else if (now) end = inn ? `<span class="cr-st ok">${ic('check')} You are in</span>${started ? '' : K.btn('Withdraw', { k: 'ghost', size: 'sm', act: 'cwithdraw' })}` : `<span class="cr-st go">${ic('flag')} Entry open</span>`;
  else if (st.k === 'missed') end = `<span class="cr-st">${esc(st.label)}</span>`;
  else if (st.need) end = `<span class="cr-need"><span><b>${esc(st.label)}</b><small>You: ${c.level.toFixed(2)}</small></span>${C_bar(PB.pct(c.level, 2.5, st.need), 'var(--gold)')}</span>`;
  else end = `<span class="cr-st">${ic('lock')} ${esc(st.label)}</span>`;
  return `<li class="op ${st.k} ${inn ? 'in' : ''}"><span class="wk"><small>Week</small><b>${C_wkOf(o)}</b></span><span class="nm"><b>${esc(o.n)}</b><small>${esc(o.where)}${now && o.seed ? ` · draw seed ${o.seed}` : ''}</small></span><span class="pts">${ic('trophy')}${fmt(o.pts)}</span><span class="end">${end}</span></li>`;
};
C_VIEWS.tour = () => {
  const c = S.career, tb = C_table(), me = tb.findIndex((r) => r.me), dv = C_division(c.level), i = C_curOpen(), o = D.TOUR[i];
  const idx = [0, 1, me - 1, me, me + 1].filter((n, k, a) => n >= 0 && n < tb.length && a.indexOf(n) === k);
  const rank = idx.map((n, k) => { const r = tb[n], gap = k > 0 && n - idx[k - 1] > 1; return `${gap ? '<li class="gap"><b>···</b></li>' : ''}<li class="${r.me ? 'me' : ''}"><i>${r.seed}</i>${K.mono(r.me ? S.look.name : C_pname(r.id))}<b>${r.me ? 'You' : esc(C_pname(r.id))}</b><span>${fmt(r.p)}</span></li>`; }).join('');
  const standing = K.panel('Your standing', `<div class="cr-divi"><span class="sd"><small>Seed</small><b>${me + 1}</b></span><span class="dv"><b>${dv[0]} division</b><small>Set by Career Level ${c.level.toFixed(2)} · range ${dv[1]}</small></span></div>
    <ol class="cr-rank"><li class="head"><i>Seed</i><b>Player</b><span>Tour Points</span></li>${rank}</ol>
    <div class="cr-pro"><span><b>Pro events</b><small>Entered on Tour Points, not Level</small></span><em>${fmt(c.tourPts)} / 1,000</em></div>${K.bar(PB.pct(c.tourPts, 0, 1000), { cls: 'big', col: 'var(--gold)', label: `${fmt(Math.max(0, 1000 - c.tourPts))} to go` })}`, { cls: 'cr-standing', aside: 'Seed 1 is the top' });
  const canEnter = i >= 0 && !c.entered && c.phase !== 'week';
  const cta = canEnter ? K.btn(`Enter ${esc(o.n)}`, { k: 'pri', size: 'lg', icon: 'flag', act: 'center', v: o.n, primary: true }) : K.btn('Back to my week', { k: 'pri', size: 'lg', icon: 'calendar', act: 'cr_goto', v: 'week', primary: true });
  const note = canEnter ? 'You can withdraw until the week starts.' : c.entered ? 'You are entered. The draw is made when the week starts.' : 'Nothing to enter right now.';
  return C_frame('tour', `${D.TOUR.length} opens a season · ${fmt(c.tourPts)} Tour Points`, `<section class="cr-sec">${K.panel('The opens', `<ol class="cr-opens">${D.TOUR.map(C_openRow).join('')}</ol>`, { cls: 'cr-oplist', aside: 'Season 1' })}</section>
    <aside class="cr-aside">${standing}<div class="cr-go"><small>${note}</small>${cta}</div></aside>`, { main: 'two' });
};

// ---- BODY ---------------------------------------------------------------------------------------------------
PB.act('cr_staffgo', ({ v }) => { S.C_ui.selStaff = v; S.tab.career = 'team'; S.tab.careerSub = 'staff'; S.C_ui.sub.team = 'staff'; });
const C_GAUGE = {
  stamina: ['Stamina', 'bolt', ['Drained', 'Low', 'Okay', 'Good', 'Peak'], ['#ff2d55', '#ff8a1c', '#f2b84b', '#27d3dc', '#5cf0f6']],
  load: ['Load and recovery', 'chart', ['Rested', 'Light', 'Balanced', 'Heavy', 'Overload'], ['#5cf0f6', '#27d3dc', '#27d3dc', '#ff8a1c', '#ff2d55']],
  mood: ['Mood', 'heart', ['Down', 'Flat', 'Okay', 'Good', 'Great'], ['#ff2d55', '#ff8a1c', '#f2b84b', '#27d3dc', '#5cf0f6']],
};
const C_gauge = (k, v) => {
  const [label, icon, names, cols] = C_GAUGE[k], i = Math.min(4, Math.floor(v / 20));
  return `<div class="cr-g"><i>${ic(icon)}</i><b>${label}</b><span class="seg" role="img" aria-label="${label}: ${names[i]}">${[0, 1, 2, 3, 4].map((n) => `<s class="${n <= i ? 'on' : ''}" style="--c:${cols[i]}"></s>`).join('')}</span><em style="color:${cols[i]}">${names[i]}</em></div>`;
};
const C_track = (inj) => {
  const u = S.C_ui;
  return `<div class="cr-track"><div class="ln"><i style="width:${(inj.stage - 1) * 20}%"></i></div>${C_STAGES.map((s, i) => {
    const n = i + 1, st = n < inj.stage ? 'done' : n === inj.stage ? 'now' : 'next';
    return `<div class="sg ${st}"><i>${st === 'done' ? ic('check') : n === 6 ? ic('shield') : n}</i><b>${s.n}</b>${st === 'now' ? `<span class="pips" title="Progress to the next stage">${[0, 1, 2].map((p) => `<s class="${p < u.prog ? 'on' : ''}"></s>`).join('')}</span>` : ''}</div>`;
  }).join('')}</div>`;
};
C_VIEWS.body = () => {
  const c = S.career, b = c.body, inj = b.injury, cert = C_CERT[b.cert], has = c.hired.has('physio'), loadI = Math.floor(b.load / 20), food = C_food(c.food);
  let main;
  if (inj) {
    const st = C_STAGES[inj.stage - 1];
    main = K.panel(`The way back · ${esc(inj.region)}`, `${C_track(inj)}
      <p class="cr-sig">${ic('info')}<span><small>Body language, not advice</small><b>You rub your ${esc(inj.region.toLowerCase())} between points.</b></span></p>
      <div class="cr-hs"><div><h4>Stage ${inj.stage}: ${st.n}</h4><small>Helps</small><p>${st.helps.map((h) => `<span class="cr-hint up">${C_arrow('up')}${esc(h)}</span>`).join('')}</p></div><div><h4>&nbsp;</h4><small>Causes a setback</small><p>${st.bad.map((h) => `<span class="cr-hint warn">${C_arrow('warn')}${esc(h)}</span>`).join('')}</p></div></div>
      <div class="cr-spd"><small>Speeds it up</small>${st.staff.map((id) => `<button class="cr-sf ${c.hired.has(id) ? 'on' : ''}" data-act="cr_staffgo" data-v="${id}" aria-label="${esc(C_staff(id)[1])}: ${c.hired.has(id) ? 'on your team' : 'open Team'}">${ic(c.hired.has(id) ? 'check' : 'plus')}${esc(C_staff(id)[1])}</button>`).join('')}</div>`, { cls: 'cr-way', aside: `<span class="cr-grade">${esc(inj.grade)}</span> · stage ${inj.stage} of 6` });
  } else {
    main = K.panel('No injury', `<div class="cr-clear"><i>${ic('shield')}</i><span><b>You are fit to play</b><small>Injuries are never bought off, and never random alone. Load, sleep, food and nightlife all feed them.</small></span></div>
      <p class="cr-sig">${ic('info')}<span><small>Body language, not advice</small><b>You move freely and look sharp between points.</b></span></p>
      <div class="cr-hs"><div><small>Helps</small><p>${['Rest days', 'Good sleep', 'Food and fluids'].map((h) => `<span class="cr-hint up">${C_arrow('up')}${h}</span>`).join('')}</p></div><div><small>Raises the risk</small><p>${['Load without rest', 'Late nights', 'Playing through a niggle'].map((h) => `<span class="cr-hint warn">${C_arrow('warn')}${h}</span>`).join('')}</p></div></div>`, { cls: 'cr-way', aside: 'Cleared' });
  }
  const side = K.panel('Condition', `${C_gauge('stamina', b.stamina)}${C_gauge('load', b.load)}${C_gauge('mood', b.mood)}
    <p class="cr-nt">${ic('food')}<span><b>${esc(food[1])}</b> · ${loadI >= 3 ? 'Load is high. Add a recovery day.' : loadI <= 1 ? 'Well rested. Room for a hard day.' : 'Load is balanced.'}</span></p>
    <div class="cr-cert"><small>Physio certificate${has ? '' : ' · no physio on staff'}</small><span class="cs ${b.cert}">${ic(cert[1])}<b>${cert[0]}</b></span><small>${has ? 'Club, league and national games need one. In opens you may play Unfit, but it makes it worse.' : 'Hire a physio in Team to get a certificate.'}</small></div>`, { cls: 'cr-cond', aside: 'Bands, not numbers' });
  return C_frame('body', inj ? `${esc(inj.region)} · stage ${inj.stage} of 6` : 'Fit to play', `<section class="cr-sec">${main}</section><aside class="cr-aside">${side}<div class="cr-go"><small>${inj ? 'The right sessions shorten a stage. The wrong ones send you back.' : 'Plan rest as carefully as training.'}</small>${K.btn(inj ? 'Plan a recovery week' : 'Plan my week', { k: 'pri', size: 'lg', icon: 'calendar', act: 'cr_goto', v: 'week', primary: true })}</div></aside>`, { main: 'two' });
};
