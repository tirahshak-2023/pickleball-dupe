// ROUTE C · Career TEAM: Staff (tier cards) and Analyst (scouting report + game plan). Staff cost Career money, never Coins.
// People are monograms. Demo: staff are computer-run.

const C_SKILL = { coach: 84, tech: 78, str: 74, analyst: 76, physio: 80, massage: 66, nutri: 64, psych: 72 };
const C_TAGS = { coach: ['Training gains', 'Match plan'], tech: ['One shot at a time'], str: ['Stamina', 'Power'], analyst: ['Scouting', 'Game plan'], physio: ['Recovery', 'Certificate'], massage: ['Fatigue'], nutri: ['Food hints'], psych: ['Form', 'Morale'] };
const C_tierOf = (cost) => (cost >= 120 ? 'legendary' : cost >= 90 ? 'epic' : cost >= 70 ? 'rare' : 'common');
const C_whoOf = (s) => String(s[4]).replace(/^rival:/, '');
const C_CLUBSTAFF = [['anna-lindqvist', 'Owner and manager'], ['diego-ramos', 'Club coach'], ['raj-mehta', 'Club physio']];
// A selectable tier card is a real button around the collectible card, so Enter and arrows work.
const C_pickCard = (act, k, id, on, card) => `<button class="cr-gc ${on ? 'on' : ''}" data-act="${act}" data-k="${k}" data-v="${id}" aria-pressed="${on}">${card}</button>`;

PB.act('cr_hire', ({ v }) => {
  const c = S.career, s = C_staff(v);
  if (!s || c.hired.has(v)) return false;
  if (c.money < s[3]) { PB.toast(`You need ${C_money(s[3] - c.money)} more Career money`, 'bad'); return false; }
  PB.acts.hire({ id: v }); PB.sfx('coin'); PB.toast(`${s[1]} joined your team`);
});
PB.sheet('cr_firesheet', {
  kind: 'modal',
  render(ds) {
    const s = C_staff(ds.id);
    return `<h3>Let the ${esc(s[1].toLowerCase())} go?</h3><div class="mbody"><p>They stop working for you and you stop paying <b>${C_money(s[3])}</b> a week.</p><p>You can hire them back later.</p></div><div class="mact">${K.btn('Keep them', { k: 'pri', close: true, primary: true })}${K.btn('Let them go', { k: 'danger', act: 'cr_fire', v: ds.id })}</div>`;
  },
});
PB.act('cr_ask', ({ v }) => { PB.openSheet('cr_firesheet', { id: v }); return false; });
PB.act('cr_fire', ({ v }) => { if (S.career.hired.has(v)) { PB.acts.hire({ id: v }); PB.toast(`${C_staff(v)[1]} left your team`); } return 'close'; });

// ---- STAFF ---------------------------------------------------------------------------------------------
const C_staffCard = (s) => {
  const c = S.career, on = c.hired.has(s[0]), sel = S.C_ui.selStaff === s[0], who = C_whoOf(s);
  return C_pickCard('cr_sel', 'selStaff', s[0], sel, K.gearCard({
    rar: C_tierOf(s[3]), rating: C_SKILL[s[0]], icon: C_big(C_pname(who)), name: s[1], line: esc(C_pname(who)), chips: C_TAGS[s[0]],
    badge: on ? `<span class="cr-on">${ic('check')}</span>` : '', foot: `<span>${on ? 'Hired' : 'Hire'}</span><span>${C_money(s[3])}/wk</span>`, cls: sel ? 'on' : '',
  }));
};
C_VIEWS.team = () => (C_sub('team') === 'analyst' ? C_analyst() : C_staffPage());
function C_staffPage() {
  const c = S.career, s = C_staff(S.C_ui.selStaff) || D.STAFF[0], on = c.hired.has(s[0]), bill = C_bill(), weeks = bill ? Math.floor(c.money / bill) : null, poor = !on && c.money < s[3];
  const cta = on ? K.btn('Done', { k: 'pri', size: 'lg', icon: 'check', act: 'cr_home', primary: true })
    : K.btn(poor ? `Need ${C_money(s[3] - c.money)} more` : `Hire ${esc(s[1].toLowerCase())}`, { k: poor ? 'ghost' : 'pri', size: 'lg', icon: poor ? 'lock' : 'plus', act: 'cr_hire', v: s[0], off: poor, primary: true });
  return C_frame('team', `${c.hired.size} of ${D.STAFF.length} hired · ${C_money(bill)} a week`, `<section class="cr-sec"><div class="cr-rail-h"><small>Your personal team · demo: computer-run</small><span>${K.btn('', { k: 'ghost', size: 'sm', icon: 'back', act: 'cr_scroll', v: -1, attrs: 'aria-label="Scroll left"', cls: 'cr-arw' })}${K.btn('', { k: 'ghost', size: 'sm', icon: 'next', act: 'cr_scroll', v: 1, attrs: 'aria-label="Scroll right"', cls: 'cr-arw' })}</span></div>
    <div class="cr-rail scroll-keep">${D.STAFF.map(C_staffCard).join('')}</div></section>
    <footer class="cr-foot sel"><span class="cr-seld"><b>${esc(s[1])}</b><small>${esc(s[2])}</small></span><span class="cr-bill"><small>Weekly bill</small><b>${C_money(bill)}</b><small>${weeks === null ? 'No bill' : `${weeks} weeks covered`}</small></span>${on ? K.btn('Let go', { k: 'ghost', size: 'sm', act: 'cr_ask', v: s[0], cls: 'cr-dng' }) : ''}${cta}</footer>
    <p class="cr-clubstaff"><small>Club staff come with ${esc(c.club)} and are free:</small>${C_CLUBSTAFF.map(([id, r]) => `<span>${K.mono(C_pname(id))}<b>${r}</b></span>`).join('')}</p>`, { main: 'stack' });
}

// ---- ANALYST -------------------------------------------------------------------------------------------
const C_PLANS = [
  ['backhand', 'Target a side', 'target', 'Hit to their weaker side, again and again.', 'Fits the 72% backhand read'],
  ['low', 'Keep it low', 'down', 'Stay under the net so they cannot attack.', 'Fits the low-ball read'],
  ['corners', 'Run them corner to corner', 'swap', 'Move them between the extremes until they tire.', 'Fits the stamina read'],
  ['lob', 'Keep lobbing', 'sun', 'Push them back and make them hit over their head.', 'Not backed by a read'],
  ['slice', 'Keep slicing', 'chart', 'Make them come over the ball with topspin.', 'Fits the slice errors'],
];
const C_FIND = [['Weaker side', 'Backhand', 72, 14, 'target'], ['Weaker height', 'Low balls', 64, 14, 'down'], ['Most errors', 'Slice shots', 58, 11, 'chart'], ['Under pressure', 'Tires when run wide', 61, 9, 'run']];
const C_conf = (p) => (p >= 70 ? ['High', '#27d3dc'] : p >= 50 ? ['Medium', '#f2b84b'] : ['Low', '#ff8a1c']);
PB.act('cr_useplan', () => { S.tab.career = 'week'; PB.toast(`Game plan set: ${C_PLAN_NAME(S.career.plan)}`); });
function C_analyst() {
  const c = S.career, has = c.hired.has('analyst'), opp = 'jake-hollis', both = has && c.hired.has('physio'), r = D.RV[opp];
  const rows = C_FIND.map(([k, claim, base, n, icon]) => {
    const conf = has ? base : Math.round(base * 0.5), m = has ? n : Math.max(2, Math.round(n / 4)), [lv, col] = C_conf(conf);
    return `<div class="fr"><i>${ic(icon)}</i><span class="t"><small>${k}</small><b>${esc(claim)}</b></span><span class="cf"><span class="ln"><b style="color:${col}">${conf}% · ${lv} confidence</b><small>${m} ${m === 1 ? 'match' : 'matches'}${conf < 50 ? ' · a hint only' : ''}</small></span>${C_bar(conf, col)}</span></div>`;
  }).join('');
  const none = `<div class="fr none"><i>${ic('medical')}</i><span class="t"><small>Injuries</small><b>None on the public record</b></span><span class="cf"><span class="ln"><b>No data, no claim</b><small>${both ? 'Your physio shares data' : 'Nothing inferred'}</small></span></span></div>`;
  const report = K.panel(`Scouting report · ${esc(r.name)}`, `<div class="cr-opp">${K.mono(r.name)}<span><b>${esc(r.name)}</b><small>${esc(r.from)} · ${esc(D.STYLES[r.style][0])} · next opponent</small></span><span class="smp ${has ? '' : 'low'}"><b>${has ? 14 : 3}</b><small>${has ? 'matches read' : 'matches seen'}</small></span>${has ? '' : K.btn('Hire analyst', { k: 'ghost', size: 'sm', icon: 'plus', act: 'cr_hire', v: 'analyst' })}</div>
    ${has ? '' : '<p class="cr-warn">' + C_arrow('warn') + '<span>Public results only. Hire an analyst to read recorded data.</span></p>'}
    <div class="cr-finds">${rows}${none}</div>
    <p class="cr-mirror">${ic('info')}<span><small>The mirror: their analyst has read you</small><b>They saw 11 of your matches: you drift wide on forehand lobs (61% confidence). Your ${esc((c.body.injury?.region || 'body').toLowerCase())} is not public, so it cannot be targeted.</b></span></p>`, { cls: 'cr-report', aside: 'Built from recorded matches' });
  const plans = K.panel('Game plan', `<div class="cr-plans">${C_PLANS.map(([id, t, icon, why, fit]) => { const on = c.plan === id; return `<button class="pl ${on ? 'on' : ''}" data-act="cplanpick" data-v="${id}" aria-pressed="${on}"><i>${ic(icon)}</i><span><b>${t}</b>${on ? `<small>${why}</small>` : ''}</span><em class="${/Not/.test(fit) ? 'weak' : ''}">${fit}</em>${on ? `<u>${ic('check')}</u>` : ''}</button>`; }).join('')}</div>`, { cls: 'cr-planp', aside: 'Advice. You decide.' });
  return C_frame('team', 'Analyst · scouting and game plan', `<section class="cr-sec">${report}</section><aside class="cr-aside">${plans}<div class="cr-go"><small>${esc(C_PLAN_NAME(c.plan))} is set. You may ignore it on court.</small>${K.btn('Use this plan', { k: 'pri', size: 'lg', icon: 'check', act: 'cr_useplan', primary: true })}</div></aside>`, { main: 'two' });
}
