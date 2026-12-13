// ROUTE B · Career tabs: Agent, Club, National. Business of the career: advice you may take or leave, never a trap.
{
  const A = PB.acts;
  A.cagent = ({ id }) => {
    const c = C_C(), cur = D.AGENTS.find((a) => a.id === c.agent), nx = D.AGENTS.find((a) => a.id === id);
    if (id === c.agent) return false;
    const diff = Math.max(0, nx.price - (cur ? cur.price : 0));
    if (c.money < diff) { PB.toast('Not enough Career money', 'bad'); return false; }
    c.money -= diff; c.agent = id; PB.sfx('coin');
    PB.toast(diff ? `${nx.n} agent for the season · paid ${C_money(diff)}` : `${nx.n} agent from next season`);
  };
}
const C_AGENTFACE = { look: { skin: 1, hair: 'ponytail', hairColor: '#6b3f24', headwear: 'none', glasses: true, top: '#243b6b', shorts: '#1c2433', shoes: '#f4f4f0', paddle: '#35d6ff', hand: 'right', height: 'medium', build: 'slim' }, name: 'DANA', number: '1' };
const C_DEALS = [['Voltrix Sports', 'Kit and a clinic fee', ['Wear the kit at every open', 'Two clinics by season end', 'Reach one semi-final'], 1, 2], ['Brightwell Energy', 'Advertising and money', ['One shoot day', 'Mention in two interviews'], 0, 2]];

C_TAB.agent = (c) => {
  const cur = D.AGENTS.findIndex((a) => a.id === c.agent), elite = c.agent === 'elite';
  const card = (a, i) => {
    const on = a.id === c.agent, up = i > cur, diff = Math.max(0, a.price - D.AGENTS[cur].price);
    return `<section class="cr-tier ${on ? 'on' : ''}"><div class="hd"><small>Tier ${i + 1}</small><b class="num">${a.n}</b><em>$${PB.fmt(a.price)} <i>/ season</i></em></div>
      <ul>${a.gives.map((g) => `<li>${ic('check')}<span>${esc(g)}</span></li>`).join('')}</ul>
      <div class="ft">${on ? C_tag('Active this season', 'ok') : K.btn(up ? `Upgrade · ${C_money(diff)}` : 'Switch next season', { k: 'sec', size: 'sm', act: 'cagent', d: { id: a.id }, off: up && c.money < diff })}</div></section>`;
  };
  const deals = C_DEALS.map(([n, what, obl, done, of], i) => `<div class="cr-dl ${elite ? '' : 'lock'}"><b>${elite ? '' : ic('lock')}${n}</b><em>${what}</em><ul>${obl.map((o, k) => `<li>${ic(elite && k < done ? 'check' : 'flag')}${o}</li>`).join('')}</ul>${elite ? `<span class="pg">${C_seg(done / of * 100, { n: 6, cls: 'thin' })}<small>${done} of ${of} done</small></span>` : ''}</div>`).join('');
  return `<div class="cr-ag"><div class="cr-agh"><span class="cr-pf">${PB.face(C_AGENTFACE)}</span><span><small>Your agent · computer-run</small><b>Dana Whitfield</b><em>Advises. You decide. A subscription lasts one season.</em></span>
      <span class="note">${ic('info')}<span>Opens can be entered alone. Leagues need an agent or a direct club offer.</span></span></div>
    <div class="cr-tiers">${D.AGENTS.map(card).join('')}</div>
    <section class="cr-obl ${elite ? '' : 'lock'}"><div class="hd"><small>${ic(elite ? 'briefcase' : 'lock')}Sponsor deals</small><b>${elite ? 'Obligations you have agreed to' : 'Unlock with Elite'}</b><em>${elite ? 'Deals pay and give gear. They also ask for appearances, kit and results.' : 'Preview: every deal pays and gives gear, and carries obligations.'}</em></div><div class="dls">${deals}</div></section></div>`;
};

// ---- Club ---------------------------------------------------------------------------------------------------------------------------
const C_MEN = ['diego-ramos', 'sam-carter', 'raj-mehta', 'tom-oduya', 'kwame-mensah', 'max-keller'];
const C_WOMEN = ['aiko-tanaka', 'sofia-rossi', 'lena-voss', 'priya-nair', 'noor-haddad', 'mia-santos'];
C_TAB.club = (c) => {
  const idx = Math.max(0, D.CLUBS.findIndex((x) => x.n === c.club)), club = D.CLUBS[idx] || D.CLUBS[0];
  const pick = (arr) => [0, 1, 2, 3].map((k) => arr[(idx * 2 + k) % 6]);
  const sq = (id, g) => `<div class="cr-sq"><span class="cr-pf sm">${PB.face(id)}</span><span><b>${esc(D.RV[id].name)}</b><em>${g}</em></span></div>`;
  const offers = D.CLUBS.filter((x) => x.n !== c.club).map((o) => `<section class="cr-of" style="--cc:${o.col}"><div><b>${esc(o.n)}</b><span class="cr-tag">${esc(o.pay)}</span>${K.btn('Join', { k: 'sec', size: 'sm', act: 'cclub', d: { n: o.n } })}</div><p>${esc(o.pitch)}</p></section>`).join('');
  return `<div class="cr-cl"><div class="cr-clh" style="--cc:${club.col}"><small>Your club · Season ${c.season}</small><b class="num">${esc(club.n)}</b><div class="tags">${C_tag(esc(club.pay), 'gold')}${C_tag('Squad member')}${C_tag('Contract to season end', 'mute')}</div><p>${esc(club.pitch)}</p></div>
    <section class="panel cr-squad"><header><h3>Squad of 8</h3><span class="aside">Four men, four women</span></header><div class="pbody"><div class="sqg">${pick(C_MEN).map((id) => sq(id, 'Men')).join('')}${pick(C_WOMEN).map((id) => sq(id, 'Women')).join('')}</div></div></section>
    <div class="cr-clr"><div class="ofh"><small>Offers on the table</small><em>Season-end offers arrive on their own. Staying is never punished.</em></div>${offers}
      <div class="cr-say">${ic('shield')}<span><b>Management has the final say</b> on an injured player. If they overrule your physio, it builds or strains your relationship with the manager.</span></div></div></div>`;
};

// ---- National ------------------------------------------------------------------------------------------------------------------------
C_TAB.national = (c) => {
  const av = c.national;
  const steps = [['The committee names the squad', 'They pick on results, form and fitness. You cannot lobby them.', 'done'], ['You confirm availability', 'Say yes or decline. Declining never removes you from the squad.', 'now'], ['Match week', 'Pro controls always. A certificate is needed.', 'next']];
  return `<div class="cr-nt"><section class="cr-nth ${av ? '' : 'out'}"><small>National squad · Spring tour</small><b class="num">${av ? 'You are in' : 'Availability declined'}</b>
      <p>${av ? 'The committee has you in the squad. You are marked available for the Spring tour: three matches, weeks 9 to 11.' : 'You told the committee you are not available. You stay in the squad and can say yes again until they announce the team.'}</p>
      <div class="seg2" role="group" aria-label="Availability"><button class="${av ? 'on' : ''}" ${av ? 'aria-pressed="true"' : 'data-act="cnatl" aria-pressed="false"'}><span>${ic('check')}Available</span></button><button class="${av ? '' : 'on'}" ${av ? 'data-act="cnatl" aria-pressed="false"' : 'aria-pressed="true"'}><span>${ic('x')}Decline this tour</span></button></div>
      <p class="mut">Only you can change this, and only the committee can pick the team.</p></section>
    <div class="cr-ntr"><section class="panel"><header><h3>How selection works</h3></header><div class="pbody"><div class="cr-nst">${steps.map(([t, s, k], i) => `<div class="${k}"><b class="num">${i + 1}</b><span><strong>${t}</strong><em>${s}</em></span>${k === 'done' ? ic('check') : ''}</div>`).join('')}</div></div></section>
</div></div>`;
};

C_PAGE.deals = (c, sub) => (C_TAB[sub] || C_TAB.agent)(c);
