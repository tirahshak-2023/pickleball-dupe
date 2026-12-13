// ROUTE C · Career LIFE: People (story cards), Academy (students), Auctions (DEMO). Adults only, nothing forced, nothing explicit.

C_VIEWS.life = () => ({ people: C_people, academy: C_academy, auctions: C_auctions }[C_sub('life')] || C_people)();

// ---- PEOPLE ------------------------------------------------------------------------------------------------------
const C_REC = {
  coach: [['+', 'Wk 3', 'You listened in the tactics talk'], ['+', 'Wk 2', 'You arrived early for training'], ['−', 'Wk 1', 'You skipped film study']],
  mia: [['+', 'Wk 3', 'You called after her loss'], ['+', 'Wk 2', 'You hit together on a free day'], ['−', 'Wk 1', 'You missed the team dinner']],
  rival: [['−', 'Wk 3', 'He beat you 2 to 1 at Lakeshore'], ['+', 'Wk 3', 'You shook hands after the match'], ['−', 'Wk 2', 'A sharp word on court']],
  owner: [['−', 'Wk 3', 'You played through a niggle'], ['+', 'Wk 2', 'You turned up for the sponsor day'], ['+', 'Wk 1', 'You signed on time']],
};
const C_HELP = { coach: ['Talk tactics in the evening', 'Follow the plan'], mia: ['Hit together', 'Call after a loss'], rival: ['A rematch', 'Scout his film'], owner: ['Rest when told', 'Show up for sponsors'] };
const C_KIND = { coach: 'Coach', mia: 'Friend', rival: 'Rival', owner: 'Management' };
const C_trust = (t) => (t < 25 ? ['Cold', 'common'] : t < 45 ? ['Distant', 'common'] : t < 60 ? ['Steady', 'rare'] : t < 75 ? ['Warm', 'epic'] : ['Close', 'legendary']);
const C_recRow = (r) => `<li class="${r[0] === '+' ? 'p' : 'm'}"><i>${r[0]}</i><small>${r[1]}</small><span>${esc(r[2])}</span></li>`;
PB.sheet('cr_news', {
  kind: 'sheet',
  render() {
    return `<div class="cr-newsh"><header><i>${ic('mail')}</i><span><b>The Weekly Rally</b><small>Your newsletter · Season ${S.career.season}, week ${S.career.wk}</small></span></header>
      <ul><li>${ic('friends')}<span><b>Friends</b><small>Mia asked about a hit on your next free day.</small></span></li>
      <li>${ic('flag')}<span><b>Rivals</b><small>Jake Hollis leads the head-to-head 2 to 1. A rematch is waiting.</small></span></li>
      <li>${ic('heart')}<span><b>Romance</b><small>Nothing yet. It only starts if you choose, with someone in your own club.</small></span></li>
      <li>${ic('crew')}<span><b>Team</b><small>The coach likes how you handled Saltport.</small></span></li></ul>
      <p>Adults only. Nothing is forced, and one event never changes a relationship: only a clear trend over several weeks.</p>
      <div class="mact">${K.btn('Close', { k: 'pri', close: true, primary: true })}</div></div>`;
  },
});
function C_people() {
  const sel = D.PEOPLE.find((p) => p.id === S.C_ui.selPerson) || D.PEOPLE[0], [tl, tier] = C_trust(sel.trust);
  const cards = D.PEOPLE.map((p) => { const [lab, t] = C_trust(p.trust), on = p.id === sel.id; return C_pickCard('cr_sel', 'selPerson', p.id, on, K.gearCard({ rar: t, rating: p.trust, icon: C_big(p.n), name: esc(p.n), line: esc(p.role), chips: [C_KIND[p.id], lab], foot: `<span>Trust</span><span>${lab}</span>`, cls: on ? 'on' : '' })); }).join('');
  const aside = K.panel(esc(sel.n), `<div class="cr-ptop"><span class="cr-hint ${sel.id === 'rival' ? 'warn' : 'up'}">${C_KIND[sel.id]}</span><small>${esc(sel.role)}</small></div>
    <div class="cr-tr"><i>${ic('heart')}</i>${C_bar(sel.trust, K.tierCol(tier))}<b>${tl}</b></div>
    <p class="cr-story">${esc(sel.story)}</p><h4>What happened</h4><ul class="cr-rec">${C_REC[sel.id].map(C_recRow).join('')}</ul>
    <h4>What could help</h4><p class="hlp">${C_HELP[sel.id].map((h) => `<span class="cr-hint up">${C_arrow('up')}${h}</span>`).join('')}</p>`, { cls: 'cr-story-p', aside: 'Trust moves over weeks' });
  return C_frame('life', `${D.PEOPLE.length} people · nothing is forced`, `<section class="cr-sec"><div class="cr-cards4 cr-people">${cards}</div></section>
    <aside class="cr-aside">${aside}<div class="cr-go"><small>A single event never changes a relationship.</small>${K.btn('Read the newsletter', { k: 'pri', size: 'lg', icon: 'mail', sheet: 'cr_news', primary: true })}</div></aside>`, { main: 'two' });
}

// ---- ACADEMY -----------------------------------------------------------------------------------------------------------
const C_FOCUS = ['Dinks', 'Serve', 'Footwork', 'Drives', 'Lobs'];
const C_FAC = [['gym', 'Gym', 'dumbbell', 1500, 2, 'Faster growth for every student'], ['video', 'Video room', 'camera', 900, 1, 'Students learn from match film'], ['slots', 'Student slot', 'plus', 2000, 4, 'Room for one more student']];
PB.act('cr_focus', ({ v }) => { const s = S.C_ui.acad[S.C_ui.selStu]; if (s) s.wk = v; });
PB.act('cr_fac', ({ v }) => {
  const c = S.career, u = S.C_ui, f = C_FAC.find((x) => x[0] === v);
  if (u.fac[v] >= f[4]) return false;
  if (c.money < f[3]) { PB.toast(`You need ${C_money(f[3] - c.money)} more Career money`, 'bad'); return false; }
  c.money -= f[3]; u.fac[v] += 1; PB.sfx('coin');
  PB.toast(v === 'slots' ? 'New slot. Scout a student to fill it.' : `${f[1]} upgraded. Students grow a little faster.`);
});
PB.act('cr_scout', () => {
  const u = S.C_ui, c = S.career;
  if (u.acad.length >= u.fac.slots) { PB.toast('No open slot. Buy one in Facilities.', 'bad'); return false; }
  if (c.money < 500) { PB.toast('You need $500 to scout', 'bad'); return false; }
  c.money -= 500; u.acad.push({ n: 'Kai Brooks', age: 15, level: 2.7, focus: 'Drives', ready: 6, who: 'sam-carter', wk: 'Drives' }); u.selStu = u.acad.length - 1; PB.sfx('coin');
  PB.toast('Kai Brooks joined. Not ready yet: they grow week by week.');
});
PB.sheet('cr_fac', {
  kind: 'sheet',
  render() {
    const u = S.C_ui, c = S.career;
    return `<div class="cr-facsh"><h3>Facilities and slots</h3><p class="sub">Career money ${C_money(c.money)}</p>${C_FAC.map(([id, n, icon, cost, max, fx]) => {
      const lv = u.fac[id], full = lv >= max, poor = c.money < cost;
      return `<div class="fc"><i>${ic(icon)}</i><span><b>${n} <em>${id === 'slots' ? `${u.fac.slots} of 4` : `Level ${lv}`}</em></b><small>${fx}</small></span>${full ? '<span class="cr-st ok">Maxed</span>' : K.btn(C_money(cost), { k: poor ? 'ghost' : 'pri', size: 'sm', icon: poor ? 'lock' : 'coin', act: 'cr_fac', v: id, off: poor })}</div>`;
    }).join('')}<p class="cr-warn">${ic('clock')}<span>Money buys facilities and slots. It never makes a student ready: only weeks do.</span></p></div>`;
  },
});
function C_academy() {
  const c = S.career, u = S.C_ui, rate = 3 + (u.fac.video ? 1 : 0) + (u.fac.gym > 1 ? 1 : 0), i = Math.min(u.selStu, u.acad.length - 1), s = u.acad[i];
  const tierOf = (r) => (r >= 70 ? 'epic' : r >= 40 ? 'rare' : 'common');
  const cards = u.acad.map((x, k) => C_pickCard('cr_sel', 'selStu', k, k === i, K.gearCard({ rar: tierOf(x.ready), rating: x.level.toFixed(1), icon: C_big(x.n), name: esc(x.n), line: `Age ${x.age}`, chips: [x.wk], foot: `<span>Ready</span><span>${x.ready}%</span>`, cls: k === i ? 'on' : '' }))).join('');
  const open = u.fac.slots - u.acad.length;
  const slot = open > 0 ? `<div class="cr-open-slot">${ic('plus')}<b>Open slot</b><small>${open} free · scout a student for $500. They start with little skill.</small></div>` : '';
  const aside = K.panel(esc(s.n), `<p class="cr-sline"><small>Age ${s.age} · Level ${s.level.toFixed(1)} · ${esc(s.focus)}</small></p>${K.bar(s.ready, { col: s.ready > 80 ? 'var(--gold)' : 'var(--teal)', label: `${s.ready}% ready` })}
    <p class="cr-sline"><small>About ${Math.max(1, Math.ceil((100 - s.ready) / rate))} weeks · +${rate}% a week</small></p><h4>This week’s focus</h4><div class="cr-foc">${C_FOCUS.map((f) => `<button class="${s.wk === f ? 'on' : ''}" data-act="cr_focus" data-v="${f}" aria-pressed="${s.wk === f}">${f}</button>`).join('')}</div>
    <p class="cr-warn">${ic('clock')}<span>Only weeks make a student ready. Money buys slots and facilities.</span></p>`, { cls: 'cr-story-p', aside: `Money ${C_money(c.money)}` });
  const full = open <= 0, poor = c.money < 500;
  const cta = K.btn(full ? 'No open slot' : poor ? 'Need $500 to scout' : 'Scout a student · $500', { k: full || poor ? 'ghost' : 'pri', size: 'lg', icon: full || poor ? 'lock' : 'plus', act: 'cr_scout', off: full || poor, primary: !(full || poor) });
  return C_frame('life', `${u.acad.length} of ${u.fac.slots} slots · demo: unlocked early`, `<section class="cr-sec"><div class="cr-cards4 cr-people">${cards}${slot}</div><p class="cr-say">An academy opens after your first open win. It is unlocked early here so you can try it.</p></section>
    <aside class="cr-aside">${aside}<div class="cr-go"><span class="cr-two">${K.btn('Facilities and slots', { k: 'ghost', size: 'sm', icon: 'gear', sheet: 'cr_fac' })}</span>${cta}</div></aside>`, { main: 'two' });
}

// ---- AUCTIONS ----------------------------------------------------------------------------------------------------------
PB.act('cr_bid', () => {
  const c = S.career, k = S.C_ui.selAuc, a = D.AUCTIONS[k], price = a.cur + c.bids[k];
  if (price + 100 > c.limit) { PB.toast(`That passes your limit of ${C_money(c.limit)}`, 'bad'); return false; }
  PB.acts.bid({ i: k });
});
function C_auctions() {
  const c = S.career, k = Math.min(S.C_ui.selAuc, D.AUCTIONS.length - 1), a = D.AUCTIONS[k], price = a.cur + c.bids[k], over = price + 100 > c.limit, lead = c.bids[k] > 0;
  const tiers = ['rare', 'epic'];
  const cards = D.AUCTIONS.map((x, i) => C_pickCard('cr_sel', 'selAuc', i, i === k, K.gearCard({
    rar: tiers[i % 2], rating: [72, 64][i % 2], icon: `<span class="cr-crest" style="--cc:${['#8a6b45', '#7a42ea'][i % 2]}">${ic('shield')}<b>${esc(x.n.split(' ').map((w) => w[0]).slice(0, 2).join(''))}</b></span>`, name: esc(x.n), line: `Ends in ${esc(x.ends)}`, chips: ['Computer-run'],
    badge: '<span class="cr-demo">DEMO</span>', foot: `<span>${c.bids[i] > 0 ? 'You lead' : 'Current bid'}</span><span>${C_money(x.cur + c.bids[i])}</span>`, cls: i === k ? 'on' : '',
  }))).join('');
  const aside = K.panel(esc(a.n), `<p class="cr-demoline">${C_arrow('warn')}<span><b>Demo: pending legal review.</b> Computer-run clubs only. In the final game only real users may bid.</span></p>
    <div class="cr-pr"><small>Current bid</small><b>${C_money(price)}</b>${lead ? `<span class="cr-st ok">${ic('check')} You lead</span>` : '<span class="cr-st">Computer-run bidders</span>'}</div>
    <div class="cr-lim"><span><small>Your limit</small><b>${C_money(c.limit)}</b></span>${K.bar(PB.pct(price, 0, c.limit), { cls: 'big', col: over ? 'var(--red)' : 'var(--teal)', label: over ? 'At your limit' : `${C_money(c.limit - price)} of room` })}</div>
    <p class="cr-sline"><small>${esc(a.note)} · ends in ${esc(a.ends)}</small></p>`, { cls: 'cr-story-p', aside: 'Auction' });
  const cta = K.btn(over ? 'At your limit' : 'Bid +$100', { k: over ? 'ghost' : 'pri', size: 'lg', icon: over ? 'lock' : 'gavel', act: 'cr_bid', off: over, primary: !over });
  return C_frame('life', 'Computer-run clubs · DEMO', `<section class="cr-sec"><div class="cr-cards4 cr-people">${cards}</div><p class="cr-say"><b>How it works:</b> pick a club, place a bid, keep the lead until it ends. Win and you pay your bid.</p></section>
    <aside class="cr-aside">${aside}<div class="cr-go"><small>Bids go up in steps of $100.</small>${cta}</div></aside>`, { main: 'two' });
}
