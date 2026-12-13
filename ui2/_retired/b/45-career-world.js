// ROUTE B · Career tabs: People, Academy, Auctions. The world around the athlete. Nothing forced.
const C_ACAD0 = () => D.ACADEMY.map((a) => ({ ...a }));
const C_FACS = [['courts', 'Courts', 'paddle', 2000, 'Better practice surface for students'], ['gym', 'Gym', 'dumbbell', 1500, 'Faster strength gains in the weekly plan'], ['video', 'Video room', 'camera', 1200, 'Students learn from their own match data']];
const C_FOCUS = ['Dinks', 'Serve', 'Footwork', 'Lob', 'Drives'];
const C_ensureWorld = () => { const c = C_C(); c.acad = c.acad || C_ACAD0(); c.fac = c.fac || { courts: { lv: 1, wk: 0 }, gym: { lv: 1, wk: 0 }, video: { lv: 0, wk: 0 } }; c.slots = c.slots ?? 3; return c; };
{
  const A = PB.acts, c0 = () => C_C(), ensure = C_ensureWorld;
  A.cr_evening = ({ v }) => {
    const c = c0();
    if (c.phase !== 'plan') { PB.toast('This week is already locked in', 'bad'); return false; }
    c.eve = v; C_open('week'); S.crui.step = 'eve'; PB.toast('Added to tonight');
  };
  A.cr_meet = () => { PB.toast('Anna: "My door is open." Nothing is forced.'); return false; };
  A.cr_focus = ({ i, v }) => { ensure().acad[+i].focus = v; };
  A.cr_fac = ({ id }) => {
    const c = ensure(), f = C_FACS.find((x) => x[0] === id), st = c.fac[id];
    if (st.wk > 0) return false;
    if (c.money < f[3]) { PB.toast('Not enough Career money', 'bad'); return false; }
    c.money -= f[3]; st.wk = 3; PB.sfx('coin'); PB.toast(`${f[1]} upgrade started. It takes 3 weeks.`);
  };
  A.cr_slot = () => { const c = ensure(); if (c.slots >= 4) return false; if (c.money < 1500) { PB.toast('Not enough Career money', 'bad'); return false; } c.money -= 1500; c.slots++; c.acad.push({ n: 'Rin Okafor', age: 15, level: 2.6, focus: 'Dinks', ready: 6, who: 'tom-oduya' }); PB.sfx('coin'); PB.toast('A new student joins. They start at the beginning.'); };
  const orig = A.cadvance;
  A.cadvance = (a, el, e) => {
    const c = ensure(); c.acad.forEach((s) => { s.ready = Math.min(100, s.ready + 8 + (c.hired.has('coach') ? 2 : 0)); });
    Object.values(c.fac).forEach((f) => { if (f.wk > 0 && --f.wk === 0) f.lv++; });
    return orig(a, el, e);
  };
  A.bid = ({ i }) => {
    const c = c0(), k = +i, au = D.AUCTIONS[k], next = Math.max(c.bids[k] || 0, au.cur) + 100;
    if (next > c.limit) { PB.toast('That is past your limit', 'bad'); return false; }
    c.bids[k] = next; PB.sfx('coin'); PB.toast('Bid placed (demo: computer-run clubs only)');
  };
}

// ---- People ---------------------------------------------------------------------------------------------------------------------------
const C_CAUSES = {
  coach: [['+', 'Wk 3', 'Handled the Saltport entry calmly'], ['−', 'Wk 2', 'Skipped a technical session']],
  mia: [['+', 'Wk 3', 'Called after her Lakeshore loss'], ['+', 'Wk 1', 'Two hitting sessions in a row']],
  rival: [['−', 'Wk 3', 'He took the Lakeshore quarter-final'], ['+', 'Wk 2', 'Shook hands after a tight set']],
  owner: [['−', 'Wk 3', 'Played through a niggle in practice'], ['+', 'Wk 1', 'Accepted the squad role']],
};
const C_PEOPLEACT = { coach: ['Talk tactics tonight', 'cr_evening', 'tactics', 'target'], mia: ['Dinner with Mia', 'cr_evening', 'dinner', 'food'], rival: ["See Jake's scouting", 'cr_goto', 'team:analyst', 'chart'], owner: ['Ask for a meeting', 'cr_meet', '', 'user'] };
C_TAB.people = (c) => {
  const card = (p) => {
    const tb = p.trust < 20 ? 'Cold' : p.trust < 40 ? 'Wary' : p.trust < 70 ? 'Steady' : p.trust < 85 ? 'Warm' : 'Close', [lbl, act, v, icn] = C_PEOPLEACT[p.id];
    const kind = /Rival/.test(p.role) ? 'rv' : /Friend/.test(p.role) ? 'fr' : '';
    return `<section class="cr-pc ${kind}"><span class="cr-pf big">${PB.face(p.who)}</span><div class="hd"><div class="nm"><b>${esc(p.n)}</b>${C_tag(esc(p.role), kind === 'rv' ? 'bad' : kind === 'fr' ? 'ok' : '')}</div>
      <div class="tr"><small>Trust</small>${C_seg(p.trust, { n: 10, cls: 'thin', col: kind === 'rv' ? 'var(--bad)' : 'var(--cy)' })}<b>${tb}</b></div></div>
      <p>${esc(p.story)}</p>
      <ul>${C_CAUSES[p.id].map(([s, w, t]) => `<li class="${s === '+' ? 'p' : 'm'}"><i>${s === '+' ? ic('plus') : ic('x')}</i><small>${w}</small>${t}</li>`).join('')}</ul>
      ${K.btn(lbl, { k: 'sec', size: 'sm', act, v: v || undefined, icon: icn })}</section>`;
  };
  const news = [['friends', 'Friends', 'Mia Santos bounced back with a three-set win.'], ['trophy', 'Rival', 'Jake Hollis names you in the Saltport draw. A rematch is waiting.'], ['briefcase', 'Club', 'Harbor Smashers hint at a face-of-the-club offer in year two.']];
  return `<div class="cr-pp"><div class="cr-pg">${D.PEOPLE.map(card).join('')}</div>
    <section class="panel cr-news"><header><h3>The Saltport Sun</h3><span class="aside">Newsletter · Wk ${c.wk}</span></header><div class="pbody">
      ${news.map(([i, k, t]) => `<div class="nw"><i>${ic(i)}</i><span><small>${k}</small><b>${t}</b></span></div>`).join('')}
      <p class="mut">Stories come from what you did, week by week. Nothing is forced. Adults only; nothing explicit.</p></div></section></div>`;
};

// ---- Academy -----------------------------------------------------------------------------------------------------------------------------
C_TAB.academy = (c) => {
  C_ensureWorld();
  const row = (s, i) => {
    const wks = Math.max(1, Math.ceil((100 - s.ready) / 10)), band = s.ready >= 90 ? 'Ready' : s.ready >= 55 ? 'Close' : 'Developing';
    return `<div class="cr-st2"><span class="cr-pf big">${PB.face(s.who)}</span><div class="nf"><b>${esc(s.n)}</b><em>Age ${s.age} · Level ${s.level.toFixed(1)}</em><div class="cr-fcs">${C_FOCUS.map((f) => `<button class="${s.focus === f ? 'on' : ''}" data-act="cr_focus" data-i="${i}" data-v="${f}" aria-pressed="${s.focus === f}"><span>${f}</span></button>`).join('')}</div></div>
      <div class="rd"><small>Ready for the tour</small>${K.bar(s.ready, { cls: 'big', col: s.ready >= 90 ? 'var(--ok)' : 'var(--cy)', label: `${s.ready}%` })}<em>${band} · about ${wks} week${wks > 1 ? 's' : ''} at this pace</em></div></div>`;
  };
  const facs = C_FACS.map(([id, n, icn, cost, e]) => {
    const f = c.fac[id], busy = f.wk > 0;
    return `<div class="cr-fc"><i>${ic(icn)}</i><span><b>${n}</b><em>${e}</em>${C_seg(f.lv / 3 * 100, { n: 3, cls: 'fat', col: 'var(--gold)' })}</span>${busy ? C_tag(`${f.wk} wk left`, 'gold') : f.lv >= 3 ? C_tag('Max', 'ok') : K.btn(`Upgrade · ${C_money(cost)}`, { k: 'sec', size: 'sm', act: 'cr_fac', d: { id }, off: c.money < cost })}</div>`;
  }).join('');
  return `<div class="cr-ac"><section class="panel cr-stu"><header><h3>Students</h3><span class="aside">${c.acad.length} students · choose a weekly focus</span></header><div class="pbody">${c.acad.map(row).join('')}</div></section>
    <section class="panel cr-fac"><header><h3>Facilities and slots</h3></header><div class="pbody">${facs}
      <div class="cr-fc"><i>${ic('user')}</i><span><b>Student slot</b><em>${c.slots} of 4 open</em></span>${c.slots >= 4 ? C_tag('Full', 'ok') : K.btn(`Add · ${C_money(1500)}`, { k: 'sec', size: 'sm', act: 'cr_slot', off: c.money < 1500 })}</div>
      <p class="mut">Money buys facilities and slots, never a ready student.</p></div></section></div>`;
};

// ---- Auctions ----------------------------------------------------------------------------------------------------------------------------
C_TAB.auctions = (c) => {
  const card = (a, i) => {
    const mine = c.bids[i] || 0, lead = mine > a.cur, shown = Math.max(a.cur, mine), next = shown + 100, atLimit = next > c.limit;
    return `<section class="cr-au"><div class="in">
      <div class="tp">${C_tag('Demo', 'gold')}<span class="end">${ic('clock')}Ends in ${a.ends}</span></div>
      <b class="nm">${esc(a.n)}</b><em>${esc(a.note)}</em>
      <div class="px"><div><small>${lead ? 'Your bid leads' : 'Current bid'}</small><b class="num">${C_money(shown)}</b></div>
        <div class="lm"><small>Your limit ${C_money(c.limit)}</small>${K.bar(shown / c.limit * 100, { cls: 'big', col: lead ? 'var(--ok)' : 'var(--cy)', label: lead ? 'You lead' : 'No bid yet' })}</div></div>
      ${K.btn(atLimit ? 'At your limit' : `Bid ${C_money(next)}`, { k: 'sec', size: 'lg', act: 'bid', d: { i }, off: atLimit, icon: 'gavel' })}</div></section>`;
  };
  return `<div class="cr-aw"><div class="cr-demo">${ic('info')}<span><b>Demo: pending legal review.</b> These clubs and their bids are computer-run. In the final game only real users may bid.</span></div><div class="cr-auc">${D.AUCTIONS.map(card).join('')}</div></div>`;
};

C_PAGE.life = (c, sub) => (C_TAB[sub] || C_TAB.people)(c);
