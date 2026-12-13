// ROUTE C · Career DEALS: Agent (three tier cards), Club (offers + squad), National (availability). Career money only.

C_VIEWS.deals = () => ({ agent: C_agent, club: C_club, national: C_national }[C_sub('deals')] || C_agent)();

// ---- AGENT ------------------------------------------------------------------------------------------------
const C_UNL = [['Opens', 0], ['Leagues', 1], ['Contracts', 1], ['Sponsors', 2]];
const C_BEST = ['Best for playing opens on your own.', 'Best for joining a club and a league.', 'Best for sponsors and the biggest contracts.'];
const C_OBL = [['Appear at the Saltport clinic', 0, 1, 'Week 6'], ['Wear the Tide Kit in every open', 1, 3, 'This season'], ['Reach a semi-final', 1, 1, 'This season']];
PB.act('cr_agent', ({ v }) => {
  const c = S.career, a = D.AGENTS.find((x) => x.id === v), cur = D.AGENTS.find((x) => x.id === c.agent), pay = Math.max(0, a.price - (cur ? cur.price : 0));
  if (c.agent === v) return false;
  if (c.money < pay) { PB.toast(`You need ${C_money(pay - c.money)} more Career money`, 'bad'); return false; }
  c.money -= pay; S.C_ui.selAgent = v; PB.acts.cagent({ id: v }); PB.sfx('coin');
});
function C_agent() {
  const c = S.career, u = S.C_ui, cur = D.AGENTS.find((x) => x.id === c.agent), selId = u.selAgent || c.agent, a = D.AGENTS.find((x) => x.id === selId), ai = D.AGENTS.indexOf(a);
  const tiers = ['common', 'rare', 'epic'];
  const cards = D.AGENTS.map((x, i) => C_pickCard('cr_sel', 'selAgent', x.id, x.id === selId, K.gearCard({
    rar: tiers[i], rating: i + 1, icon: `<span class="cr-agi">${ic('briefcase')}</span>`, name: `${x.n} agent`, line: esc(x.who),
    chips: C_UNL.filter(([, from]) => i >= from).map(([l]) => l), badge: c.agent === x.id ? `<span class="cr-on">${ic('check')}</span>` : '', foot: `<span>${c.agent === x.id ? 'Your agent' : 'Once a season'}</span><span>${C_money(x.price)}</span>`, cls: x.id === selId ? 'on' : '',
  }))).join('');
  const pay = Math.max(0, a.price - (cur ? cur.price : 0)), up = a.price > cur.price, poor = c.agent !== a.id && c.money < pay;
  const cta = c.agent === a.id ? K.btn('Done', { k: 'pri', size: 'lg', icon: 'check', act: 'cr_home', primary: true })
    : K.btn(poor ? `Need ${C_money(pay - c.money)} more` : up ? `Upgrade · ${C_money(pay)}` : 'Switch · no refund', { k: poor ? 'ghost' : 'pri', size: 'lg', icon: poor ? 'lock' : 'check', act: 'cr_agent', v: a.id, off: poor, primary: true });
  const elite = c.agent === 'elite';
  const obl = K.panel('Sponsor deals and obligations', `<div class="cr-obl ${elite ? '' : 'locked'}">${C_OBL.map(([t, n, g, w]) => `<div><b>${t}</b><small>${w} · ${n} of ${g}</small>${C_bar(PB.pct(n, 0, g), 'var(--teal)')}</div>`).join('')}</div>${elite ? '' : `<p class="cr-warn">${ic('lock')}<span>Preview. Sponsor and advertising deals start with the Elite agent, and they come with obligations.</span></p>`}`, { cls: 'cr-oblp', aside: elite ? 'Active deals' : 'Elite only' });
  return C_frame('deals', `${esc(cur.n)} agent · ${esc(cur.who)}`, `<section class="cr-sec"><div class="cr-cards3">${cards}</div><p class="cr-say"><b>${esc(a.n)}:</b> ${C_BEST[ai]} ${esc(a.gives.join(' · '))}.</p></section>
    <aside class="cr-aside">${obl}<div class="cr-go"><small>An agent advises. You decide.</small>${cta}</div></aside>`, { main: 'two' });
}

// ---- CLUB -----------------------------------------------------------------------------------------------------
const C_POOL = { m: ['tom-oduya', 'max-keller', 'sam-carter', 'kwame-mensah', 'raj-mehta', 'diego-ramos'], w: ['mia-santos', 'aiko-tanaka', 'priya-nair', 'lena-voss', 'sofia-rossi', 'noor-haddad'] };
const C_squadOf = (n) => { const k = Math.max(0, D.CLUBS.findIndex((x) => x.n === n)) * 2; const pick = (a) => [0, 1, 2, 3].map((i) => a[(i + k) % a.length]); return [pick(C_POOL.m), pick(C_POOL.w)]; };
const C_CLUBR = [78, 86, 66];
PB.act('cr_join', ({ v }) => { if (S.career.club === v) return false; S.C_ui.selClub = v; PB.acts.cclub({ n: v }); PB.sfx('coin'); });
PB.act('cr_stay', () => { S.tab.career = 'home'; PB.toast('You stay. Nobody holds it against you.'); });
function C_club() {
  const c = S.career, u = S.C_ui, selN = u.selClub || c.club, sel = D.CLUBS.find((x) => x.n === selN) || D.CLUBS[0], inj = c.body.injury;
  const tiers = ['rare', 'epic', 'common'];
  const cards = D.CLUBS.map((x, i) => C_pickCard('cr_sel', 'selClub', x.n, x.n === selN, K.gearCard({
    rar: tiers[i], rating: C_CLUBR[i], icon: `<span class="cr-crest" style="--cc:${x.col}">${ic('shield')}<b>${esc(x.n.split(' ').map((w) => w[0]).slice(0, 2).join(''))}</b></span>`, name: x.n, line: esc(x.pay),
    chips: [i === 1 ? 'Title contenders' : i === 0 ? 'Face of the club' : 'Court time'], badge: c.club === x.n ? `<span class="cr-on">${ic('check')}</span>` : '', foot: `<span>${c.club === x.n ? 'Your club' : 'Offer'}</span><span>${esc(x.pay.replace(' / wk', ''))}</span>`, cls: x.n === selN ? 'on' : '',
  }))).join('');
  const [men, women] = C_squadOf(sel.n);
  const sq = (ids, lab) => `<div class="sqr"><h4>${lab}</h4>${ids.map((id) => `<span>${K.mono(C_pname(id))}<b>${esc(C_pname(id).split(' ')[0])}</b></span>`).join('')}</div>`;
  const aside = K.panel(`${esc(sel.n)} squad`, `${sq(men, 'Men')}${sq(women, 'Women')}<p class="cr-mgmt">${K.mono('Anna')}<span><b>Management has the final say</b><small>${inj ? `On your ${esc(inj.region.toLowerCase())}: they may overrule your physio, and being overruled strains things.` : 'If you are injured, they decide with your physio.'}</small></span></p>`, { cls: 'cr-squad', aside: 'Four men, four women · demo' });
  const mine = sel.n === c.club;
  const cta = mine ? K.btn('Stay at this club', { k: 'pri', size: 'lg', icon: 'check', act: 'cr_stay', primary: true }) : K.btn('Join this club', { k: 'pri', size: 'lg', icon: 'next', act: 'cr_join', v: sel.n, primary: true });
  return C_frame('deals', `${esc(c.club)} · offers arrive at season end`, `<section class="cr-sec"><div class="cr-cards3">${cards}</div><p class="cr-say">${esc(sel.pitch)} <b>Leaving is always your choice. Staying is never punished.</b></p></section>
    <aside class="cr-aside">${aside}<div class="cr-go"><small>Demo: answer any offer at any time.</small>${cta}</div></aside>`, { main: 'two' });
}

// ---- NATIONAL ---------------------------------------------------------------------------------------------------
const C_COMMITTEE = ['ben-whitlock', 'sofia-rossi', 'kwame-mensah'];
const C_NSQUAD = [['raj-mehta', 'Captain'], ['anna-lindqvist', 'Vice captain'], ['jake-hollis', 'Singles'], ['mia-santos', 'Doubles'], ['diego-ramos', 'Doubles']];
function C_national() {
  const c = S.career, on = c.national, inj = c.body.injury, cert = C_CERT[c.body.cert], fit = c.body.cert === 'fit';
  const main = K.panel('Nations Cup', `<div class="cr-nat"><div class="av ${on ? 'on' : ''}">${ic(on ? 'check' : 'x')}<span><b>${on ? 'You are available' : 'You declined this tour'}</b><small>Weeks 10 to 12 · 3 matches · Pro controls</small></span></div>
    <p class="cr-say">${on ? 'The selection committee decides who plays. You may only decline availability, and declining never removes you from the squad.' : 'You are still in the squad. You can change your mind at any time.'}</p>
    <div class="cm"><small>Selection committee · demo: computer-run</small><span class="who3">${C_COMMITTEE.map((id) => `<span>${K.mono(C_pname(id))}<b>${esc(C_pname(id).split(' ')[0])}</b></span>`).join('')}</span></div>
    <div class="lk"><small>They look at</small>${[['Tour ranking', 'up'], ['Recent form', 'up'], [`Certificate: ${cert[0]}`, fit ? 'up' : 'warn']].map(([t, k]) => `<span class="cr-hint ${k}">${C_arrow(k)}${t}</span>`).join('')}</div>
    ${on ? `<div class="dc">${K.btn('Decline this tour', { k: 'ghost', size: 'sm', icon: 'x', act: 'cnatl' })}</div>` : ''}</div>`, { cls: 'cr-natp', aside: 'Next tour' });
  const squad = K.panel('National squad', `<div class="cr-nsq"><div class="me">${K.mono(S.look.name)}<span><b>You</b><small>Squad member</small></span><i class="cr-st ok">${ic('check')} Selected</i></div>${C_NSQUAD.map(([id, r]) => `<div>${K.mono(C_pname(id))}<span><b>${esc(C_pname(id))}</b><small>${r}</small></span></div>`).join('')}</div>`, { cls: 'cr-nsqp', aside: '6 players' });
  const cta = on ? K.btn('Done', { k: 'pri', size: 'lg', icon: 'check', act: 'cr_home', primary: true }) : K.btn('Make myself available', { k: 'pri', size: 'lg', icon: 'check', act: 'cnatl', primary: true });
  return C_frame('deals', `National team · ${on ? 'available' : 'declined'}`, `<section class="cr-sec">${main}</section><aside class="cr-aside">${squad}<div class="cr-go"><small>National matches always use Pro controls.${inj && !fit ? ' Selectors may leave you out until Fit.' : ''}</small>${cta}</div></aside>`, { main: 'two' });
}
