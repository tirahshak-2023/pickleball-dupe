// ROUTE C · Crew, on the real Crew service (core/social.js): a card hub (Members, Battles, Treasury, Settings), each
// card opens one page inside this screen (S.tab.crew). Not in a crew: invites, crews to join, start your own.
M_.pending = () => S.crew.requests.filter((r) => r.needsMe);
M_.crewMembers = () => PB.crewMembers().slice().sort((a, b) => b.level - a.level);
M_.nextBattle = () => D.CREW.battles.find((b) => b.playable) || D.CREW.battles.find((b) => !/^Won|^Lost|Finished|Cancelled/.test(b.state)) || null;
M_.back = (to = 'home') => K.btn(to === 'home' ? 'Crew' : 'Back', { k: 'ghost', size: 'sm', icon: 'back', ...(to === 'home' ? { act: 'tab', v: 'home' } : { back: true }) });
PB.act('mtsign', ({ id }) => { PB.acts.sign({ id }); return false; });
PB.act('mcrewplay', () => { const b = M_.nextBattle(); return PB.acts.crewPlay(b?.playable ? { id: b.id } : {}); });

M_.crewHome = () => {
  const cr = D.CREW, ms = PB.crewMembers(), on = ms.filter((m) => m.last === 'Online').length, nb = M_.nextBattle(), pend = M_.pending().length;
  const j = { invite: 'Invite only', request: 'By request', open: 'Open' }[cr.policy] || '';
  const cards = [
    ['Members', 'crew', { act: 'tab', v: 'members', sub: `${ms.length} of ${cr.capacity} · ${on} online`, tag: cr.joinRequests.length ? `${cr.joinRequests.length} asking` : '' }],
    ['Battles', 'flag', { act: 'tab', v: 'battles', sub: nb ? `${nb.state} · vs ${nb.vs}` : 'Challenge a crew or call a practice', tag: PB.cev.waiting() ? `${PB.cev.waiting()} to answer` : nb?.playable ? 'Your line' : '' }],
    ['Treasury', 'coin', { act: 'tab', v: 'treasury', sub: `${fmt(cr.treasury)} Coins`, tag: pend ? `${pend} to sign` : '', primary: !!pend }],
    ['Settings', 'gear', { act: 'tab', v: 'settings', sub: j }],
  ];
  if (!pend) cards[1][2].primary = true;
  return `<div class="mt-cb" style="--ca:${cr.a};--cbb:${cr.b}"><span class="tg"><b>${esc(cr.tag)}</b></span><div class="cn"><small>Your crew</small><b>${esc(cr.name)}</b></div>
      <div class="cs"><span><b>${cr.cup}</b><small>Cups</small></span><span><b>${esc(cr.rank)}</b><small>Won–lost</small></span><span><b>${fmt(cr.treasury)}</b><small>Treasury</small></span></div></div>
    <div class="mt-cards mt-in">${cards.map(([t, i, o]) => K.card(t, i, { ...o, cls: 'tilt mt-cc' })).join('')}</div>`;
};

M_.crewMembersPage = () => {
  const cr = D.CREW, all = M_.crewMembers(), per = M_.page('crewm', all, 10);
  let sel = S.mt.sel.member; if (!all.find((m) => m.id === sel)) sel = all[0].id; S.mt.sel.member = sel;
  const m = all.find((x) => x.id === sel), nm = m.me ? S.look.name : m.name, r = PB.rankOf(m.level);
  const cards = per.items.map((x) => {
    const n = x.me ? S.look.name : x.name;
    const card = K.gearCard({ rar: M_.rarOf(x.level), rating: x.level.toFixed(1), icon: K.mono(n), name: esc(n), line: esc(x.roles.join(' · ')), cls: `mt-sm ${x.id === sel ? 'on' : ''}`, badge: `<span class="dmt">${x.me ? 'You' : x.cpu ? 'CPU' : ''}</span>`, foot: `<span>${esc(x.last)}</span>` });
    return M_.pick(card, 'msel', 'member', x.id, `${n}, Level ${x.level.toFixed(1)}, ${x.roles.join(', ')}`);
  }).join('');
  const asks = cr.can.decideRequest && cr.joinRequests.length ? `<div class="rc-row">${cr.joinRequests.map((p) => `<span>${esc(p.name)} asks to join</span>${K.btn('Accept', { k: 'pri', size: 'sm', act: 'crewDecide', d: { id: p.id, ok: 'true' } })}${K.btn('Decline', { k: 'ghost', size: 'sm', act: 'crewDecide', d: { id: p.id, ok: 'false' } })}`).join('')}</div>` : '';
  const invite = cr.can.recruit ? `<div class="rc-row"><input class="rc-sel" data-input="crewForm" data-k="code" placeholder="Player code to invite" value="${esc(S.crew.form.code)}">${K.btn('Invite', { k: 'ghost', size: 'sm', act: 'crewInviteCode' })}</div>` : '';
  const left = `${K.mono(nm)}<div class="mt-bt"><b>${esc(nm)}${m.me ? ' (you)' : ''}</b><span>${esc(m.roles.join(' · '))} · Level ${m.level.toFixed(2)} · ${r.n}</span><span>${m.me ? 'Your own card' : esc(m.last)}</span></div>`;
  const btn = m.me ? K.btn('Open my profile', { k: 'ghost', size: 'lg', icon: 'user', go: 'profile', primary: true }) : K.btn('Practise together', { k: 'pri', size: 'lg', icon: 'play', act: 'crewPlay', d: { mate: m.id }, primary: true });
  return { body: `<div class="mt-mg mt-in scroll-keep">${cards}</div>${asks}${invite}`, bar: M_.bar(left, btn), sub: `${all.length} players · sorted by Level`, pager: per.pager };
};

// battles, tournaments, member matches and practice: core/crew-events.js (challenge, answer, sign up, play)
M_.crewBattlesPage = () => {
  const nb = M_.nextBattle(), wait = PB.cev.waiting(), cr = D.CREW;
  const left = wait ? `<div class="mt-bt"><b>${wait} waiting for your answer</b><span>Accept and the time is set from the windows both sides offer.</span></div>`
    : nb ? `<div class="mt-bt"><b>${esc(nb.state)}</b><span>vs ${esc(nb.vs)} · ${esc(nb.fmt)}</span><span>Played in a window both sides agree.</span></div>`
      : `<div class="mt-bt"><b>Nothing planned</b><span>${cr.can.schedule ? 'Challenge a crew near your Level.' : 'Your Coach sets up battles.'}</span><span>Or call a practice for your crew-mates.</span></div>`;
  const btn = nb?.playable ? K.btn('Play your line', { k: 'pri', size: 'lg', icon: 'play', act: 'mcrewplay', primary: true })
    : cr.can.schedule ? K.btn('Challenge a crew', { k: 'pri', size: 'lg', icon: 'flag', act: 'cevNew', v: 'battle', primary: true })
      : K.btn('Call a practice', { k: 'pri', size: 'lg', icon: 'play', act: 'cevNew', v: 'practice', primary: true });
  return { body: `<div class="mt-in cev-wrap scroll-keep">${PB.cev.page()}</div>`, bar: M_.bar(left, btn), sub: 'Battles, matches and practice' };
};

M_.crewTreasuryPage = () => {
  const cr = D.CREW, reqs = cr.requests, open = M_.pending();
  let sel = S.mt.sel.req; if (!reqs.find((r) => String(r.id) === String(sel))) sel = (open[0] || reqs[0])?.id; S.mt.sel.req = sel == null ? null : String(sel);
  const r = reqs.find((x) => String(x.id) === String(sel));
  const slot = (q, role, who) => `<span class="sg ${who ? 'ok' : ''}">${who ? ic('check') : ic('clock')}<small>${role}</small><b>${who ? `${esc(who)} signed` : 'Waiting'}</b></span>`;
  const cards = reqs.map((q) => M_.pick(`<span class="mt-rq ${String(q.id) === String(sel) ? 'on' : ''} ${q.cap && q.tre ? 'ok' : ''}"><span class="rt"><b>${esc(q.why)}</b><span class="am">${M_.coins(q.amt)}</span></span><small>Raised by ${esc(q.by)}</small><span class="sgs">${slot(q, 'Captain', q.cap)}${slot(q, 'Treasurer', q.tre)}</span></span>`, 'msel', 'req', q.id, `${q.why}, ${q.amt} Coins`)).join('');
  const deposit = `<div class="rc-row">${[50, 100, 250].map((n) => K.btn(`Pay in ${n}`, { k: 'ghost', size: 'sm', act: 'deposit', v: n, off: S.coins < n })).join('')}</div>`;
  const left = r ? `<div class="mt-bt"><b>${esc(r.why)} · ${fmt(r.amt)} Coins</b><span>${r.needsMe ? `Your signature as ${r.signAs === 'captain' ? 'Captain' : 'Treasurer'} is needed.` : r.cap && r.tre ? 'Approved.' : 'Waiting for the other signature.'}</span></div>`
    : '<div class="mt-bt"><b>No spends waiting</b><span>The Captain or a Treasurer asks the treasury for upgrades, entries and courts.</span></div>';
  const btn = r?.needsMe ? K.btn(`Sign as ${r.signAs === 'captain' ? 'Captain' : 'Treasurer'}`, { k: 'plum', size: 'lg', icon: 'check', act: 'mtsign', d: { id: r.id }, primary: true })
    : r?.canDecline && !(r.cap && r.tre) ? K.btn('Decline', { k: 'ghost', size: 'lg', act: 'spendDecline', d: { id: r.id } }) : K.btn('Back to Crew', { k: 'pri', size: 'lg', icon: 'back', act: 'tab', v: 'home', primary: true });
  const body = `<div class="mt-trs mt-in"><div class="mt-bal"><small>Crew treasury</small><b data-cu="${cr.treasury}">${fmt(cr.treasury)}</b><span class="cu"><i class="coin-i"></i>Coins only</span>${deposit}${M_.note('shield', 'Coins never buy Level or skill. Two people sign every spend: the Captain and a Treasurer.')}</div>
    <div class="mt-rqs">${cards || '<p class="rc-note">Nothing to sign.</p>'}${cr.can.raiseSpend ? K.btn('Ask the treasury', { k: 'ghost', size: 'sm', icon: 'coin', act: 'cevSpend' }) : ''}<div class="cev-lockp"><b>Gear locker</b>${PB.cev.locker()}</div></div></div>`;
  return { body, bar: M_.bar(left, btn), sub: open.length ? `${open.length} waiting for your signature` : 'Nothing waiting for you' };
};

M_.set = (label, hint, ctrl) => `<div class="mt-set"><div class="l"><b>${label}</b><small>${hint}</small></div><div class="c">${ctrl}</div></div>`;
M_.crewSettingsPage = () => {
  const cr = D.CREW, me = cr.all.find((m) => m.me);
  const pol = [['invite', 'Invite only'], ['request', 'By request'], ['open', 'Open']];
  const rows = [
    M_.set('Crew name', 'Chosen when the crew was made', `<span class="mt-val">${esc(cr.name)} · ${esc(cr.tag)}</span>`),
    M_.set('Who can join', cr.can.setPolicy ? 'Applies to new players' : 'Set by the Captain', cr.can.setPolicy ? `<div class="mt-seg" role="group">${pol.map(([k, l]) => `<button class="${cr.policy === k ? 'on' : ''}" aria-pressed="${cr.policy === k}" data-act="crewPolicy" data-v="${k}"><span>${l}</span></button>`).join('')}</div>` : `<span class="mt-val">${pol.find(([k]) => k === cr.policy)?.[1] || ''}</span>`),
    M_.set('Crew slots', `${cr.all.length} of ${cr.capacity} used`, K.btn(`Buy a slot · ${fmt(cr.slotPrice || 0)}`, { k: 'ghost', size: 'sm', act: 'crewSlot', off: !cr.slotPrice || S.coins < cr.slotPrice })),
    M_.set('Your roles', 'One person can hold several', `<span class="mt-val">${esc((me?.roles || ['Member']).join(' · '))}</span>`),
    M_.set('Spending', 'Fixed by the game', `<span class="mt-val">${ic('lock')}Captain + Treasurer sign together</span>`),
    M_.set('Leave crew', 'You keep everything you earned', K.btn('Leave crew', { k: 'ghost', size: 'sm', cls: 'mt-leave', act: 'crewLeave' })),
  ].join('');
  return { body: `<div class="mt-sets mt-in">${rows}</div>`, bar: M_.bar('<div class="mt-bt"><b>Crew settings</b><span>Changes save as you tap them.</span></div>', K.btn('Done', { k: 'pri', size: 'lg', icon: 'check', act: 'tab', v: 'home', primary: true })), sub: 'Crew and your roles' };
};

PB.screen('crew', {
  title: 'Crew', nav: 'crew',
  enter(p) { S.tab.crew = (p && p.tab) || 'home'; PB.socialLoad(true); },
  esc() { if (PB.tab('crew', 'home') !== 'home') { S.tab.crew = 'home'; PB.refresh(); } else PB.back(); },
  laws: [
    ['hicks', 'The crew home has exactly four cards. Everything about a crew sits behind one of them.'],
    ['zeigarnik', 'The Treasury card carries a "to sign" tag and is the default Enter target when a spend waits for you.'],
    ['fitts', 'On every page the one action is a large button in the bottom-right corner, and Esc goes back to the four cards.'],
  ],
  render() {
    if (!S.crew.member) return `<div class="mt-pg crw rx rx-${ROUTE}">${M_.head('Crew', S.crew.loaded ? 'Not in a crew' : 'Loading…', K.btn('Back', { k: 'ghost', size: 'sm', icon: 'back', back: true }))}<div class="rc-body">${PB.crewNone('ghost')}</div></div>`;
    const T = PB.tab('crew', 'home'), tabs = ['members', 'battles', 'treasury', 'settings'];
    if (T === 'home' || !tabs.includes(T)) {
      return `<div class="mt-pg crw">${M_.head('Crew', `${esc(D.CREW.name)} · ${esc(D.CREW.tag)}`, K.btn('Back', { k: 'ghost', size: 'sm', icon: 'back', back: true }))}<div class="mt-main crh">${M_.crewHome()}</div></div>`;
    }
    const pg = { members: M_.crewMembersPage, battles: M_.crewBattlesPage, treasury: M_.crewTreasuryPage, settings: M_.crewSettingsPage }[T]();
    const titles = { members: 'Members', battles: 'Battles', treasury: 'Treasury', settings: 'Settings' };
    return `<div class="mt-pg crw ${T}">${M_.head(titles[T], esc(D.CREW.name), M_.back('home'))}
      <div class="mt-tabrow"><span class="mt-sub">${pg.sub}</span>${pg.pager || ''}</div>
      <div class="mt-main tp">${pg.body}</div>${pg.bar}</div>`;
  },
  after(el) { M_.count(el); },
});
