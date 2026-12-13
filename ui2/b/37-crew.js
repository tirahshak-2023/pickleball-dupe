// ROUTE B · Crew, on the real Crew service (core/social.js). A banner in crew colours and four cards (Members, Battles,
// Treasury, Settings). Every Treasury spend needs the Captain and a Treasurer, two different people. No crew yet:
// invites, crews to join and a form to start one.
M_.crest = (name, size = 84) => {
  const ini = String(name).split(' ').map((w) => w[0]).join('').slice(0, 3).toUpperCase(); let h = 0; for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `<span class="mt-crestb" style="--h:${h};width:${size}px;height:${size}px;font-size:${size * 0.4}px">${ini}</span>`;
};
M_.pending = () => S.crew.requests.filter((r) => r.needsMe);
M_.roleTag = (r) => r === 'Member' ? '' : `<span class="mt-tag ${{ Captain: 'gold', 'Vice Captain': 'cy', Treasurer: 'ok' }[r] || ''}">${r === 'Captain' ? ic('crown') : r === 'Treasurer' ? ic('coin') : ''}${r}</span>`;
M_.nextBattle = () => D.CREW.battles.find((b) => b.playable) || D.CREW.battles.find((b) => !/^Won|^Lost|Finished|Cancelled/.test(b.state)) || null;
PB.act('mcrewplay', () => { const b = M_.nextBattle(); return PB.acts.crewPlay(b?.playable ? { id: b.id } : {}); });
PB.act('mcinvite', () => { S.tab.crew = 'members'; PB.after(50, () => document.querySelector('[data-k="code"]')?.focus()); });

M_.crewHome = () => {
  const cr = D.CREW, nb = M_.nextBattle(), pend = M_.pending(), ms = PB.crewMembers(), online = ms.filter((m) => m.last === 'Online').length;
  const CARDS = [
    ['members', 'Members', 'friends', 'var(--cy)', `${ms.length} of ${cr.capacity || ms.length} people`, `${online} online now${cr.joinRequests.length ? ` · ${cr.joinRequests.length} asking to join` : ''}`],
    ['battles', 'Battles', 'trophy', 'var(--pri)', PB.cev.waiting() ? `${PB.cev.waiting()} waiting for your answer` : nb ? `${nb.vs}` : 'No battle planned', nb ? nb.state : 'Challenge a crew or call a practice'],
    ['treasury', 'Treasury', 'coin', 'var(--gold)', pend.length ? `${pend.length} spend${pend.length > 1 ? 's' : ''} need your signature` : 'Nothing waiting for you', `${fmt(cr.treasury)} Coins`],
    ['settings', 'Settings', 'gear', '#a45bff', `Your role: ${(cr.all.find((m) => m.me)?.roles || ['Member']).join(' · ')}`, { open: 'Open to all', request: 'Join by request', invite: 'Invite only' }[cr.policy] || ''],
  ];
  return `<div class="mt-cban"><i class="mt-cstripe"></i><span class="mt-ccrest">${esc(cr.tag)}</span><div><small>Your crew</small><h2>${esc(cr.name)}</h2><div class="mt-row"><span class="mt-tag gold">${ic('trophy')}${esc(cr.rank)}</span>${cr.focus ? `<span class="mt-tag cy">${esc(cr.focus)}</span>` : ''}</div></div>
      <div class="mt-cups"><b data-cu="${cr.cup}">${cr.cup}</b><small>Team cups</small></div></div>
    <div class="mt-mcs">${CARDS.map(([id, name, icon, col, a, b]) => `<button class="mt-mc" style="--ac:${col}" data-act="tab" data-s="crew" data-v="${id}" aria-label="${name}: ${esc(a)}"><i class="mt-mwm">${ic(icon)}</i>${id === 'treasury' && pend.length ? K.badge(pend.length) : ''}<small>${name}</small><b>${esc(a)}</b><span>${esc(b)}</span></button>`).join('')}</div>`;
};
M_.crewMembers = () => {
  const cr = D.CREW, order = ['Captain', 'Vice Captain', 'Treasurer', 'Coach', 'Analyst', 'Member'];
  const ms = PB.crewMembers().slice().sort((a, b) => order.indexOf(a.roles[0]) - order.indexOf(b.roles[0]) || b.level - a.level);
  const row = (m) => {
    const name = m.me ? S.look.name : m.name, r = PB.rankOf(m.level);
    const attrs = m.me ? 'data-go="profile"' : `data-act="crewPlay" data-mate="${m.id}"`;
    return `<button class="mt-sk mt-mb ${m.me ? 'me' : ''}" style="--rc:${r.col}" ${attrs} aria-label="${esc(name)}, ${m.roles.join(', ')}, level ${m.level.toFixed(2)}${m.me ? '' : ', play a practice match'}">
      <span class="avc">${PB.face(m.id)}</span>
      <span class="mt-mbn"><b>${esc(name)}${m.me ? ' <em>You</em>' : ''}</b><span class="mt-roles">${m.roles.map(M_.roleTag).join('') || '<small>Member</small>'}</span></span>
      <span class="mt-mbl">${K.rank(m.level, 38)}<b>${m.level.toFixed(2)}</b></span><span class="mt-mbs">${M_.state(m.last)}</span></button>`;
  };
  const asks = cr.can.decideRequest && cr.joinRequests.length ? K.panel('Asking to join', `<ul class="rc-list">${cr.joinRequests.map((p) => `<li><b>${esc(p.name)}</b><span>Level ${(p.top?.level ?? 2.5).toFixed(2)}</span>${K.btn('Accept', { k: 'pri', size: 'sm', act: 'crewDecide', d: { id: p.id, ok: 'true' } })}${K.btn('Decline', { k: 'sec', size: 'sm', act: 'crewDecide', d: { id: p.id, ok: 'false' } })}</li>`).join('')}</ul>`) : '';
  const invite = cr.can.recruit ? K.panel('Invite a player', `<div class="rc-row"><input class="rc-sel" data-input="crewForm" data-k="code" placeholder="Player code, like P-ABC123" value="${esc(S.crew.form.code)}">${K.btn('Send invite', { k: 'sec', size: 'sm', act: 'crewInviteCode' })}</div>`) : '';
  return `${K.panel(`Members · ${ms.length} of ${cr.capacity || ms.length}`, `<div class="mt-mgrid">${ms.map(row).join('')}</div>`, { cls: 'mt-mp', aside: 'Pick a crew-mate to practise with' })}${asks}${invite}`;
};
// battles, tournaments, member matches and practice: core/crew-events.js (challenge, answer, sign up, play)
M_.crewBattles = () => PB.cev.page();
M_.sigSlot = (role, who, r, key) => `<div class="mt-sig ${who ? 'done' : ''}"><small>${role}</small>${who ? `<b>${ic('check')}${esc(who)}</b><span class="mt-ink">${esc(who)}</span>` : r.needsMe && r.signAs === key ? `<b>You</b>${K.btn('Sign', { k: 'pri', size: 'sm', icon: 'check', act: 'sign', d: { id: r.id } })}` : '<b class="wait">Waiting</b>'}</div>`;
M_.crewTreasury = () => {
  const cr = D.CREW, pend = M_.pending();
  const uses = [['trophy', 'Tournament entry'], ['star', 'Upgrades'], ['flag', 'Banner and kit colours'], ['ball', 'Practice courts'], ['dumbbell', 'Training week'], ['gift', 'Gear loans and prize bonuses']];
  const cards = cr.requests.map((r) => `<div class="mt-rq ${r.cap && r.tre ? 'ok' : ''}"><div class="mt-rqh"><div><b>${esc(r.why)}</b><small>${esc(r.kind)} · raised by ${esc(r.by)}</small></div>${M_.coins(r.amt)}${r.canDecline ? K.btn('Decline', { k: 'sec', size: 'sm', act: 'spendDecline', d: { id: r.id } }) : ''}${r.canWithdraw ? K.btn('Withdraw', { k: 'sec', size: 'sm', act: 'crewWithdrawSpend', d: { id: r.id } }) : ''}</div>
      <div class="mt-sigs">${M_.sigSlot('Captain', r.cap, r, 'captain')}<i>${ic('plus')}</i>${M_.sigSlot('Treasurer', r.tre, r, 'treasurer')}</div></div>`).join('');
  return `<div class="mt-trl2"><div class="mt-tcol">
    <div class="mt-bal mt-sk"><small>Treasury balance</small><b><i data-cu="${cr.treasury}">${fmt(cr.treasury)}</i> <em>Coins</em></b><p>Coins only. Never a travel fund.</p>
      <div class="rc-row">${[50, 100, 250].map((n) => K.btn(`Pay in ${n}`, { k: 'sec', size: 'sm', act: 'deposit', v: n, off: S.coins < n })).join('')}</div></div>
    ${K.panel('The treasury can pay for', `<div class="mt-uses">${uses.map(([i, l]) => `<span>${ic(i)}${l}</span>`).join('')}</div>${cr.can.raiseSpend ? K.btn('Ask the treasury', { k: 'sec', size: 'sm', icon: 'coin', act: 'cevSpend' }) : '<p class="cev-dim">The Captain or a Treasurer asks for spends.</p>'}`, { cls: 'mt-up' })}</div>
    <div class="mt-rqs"><div class="mt-rqt"><h3>Spends to approve</h3>${M_.note('shield', `<b>Two signatures, always.</b> The Captain and a Treasurer, two different people.${pend.length ? ` ${pend.length} wait${pend.length > 1 ? '' : 's'} for you.` : ''}`)}</div>${cards || '<p class="rc-note">No spends waiting.</p>'}${K.panel('Gear locker', PB.cev.locker(), { cls: 'mt-up cev-lockp' })}</div></div>`;
};
M_.crewSettings = () => {
  const cr = D.CREW, me = cr.all.find((m) => m.me);
  const pol = [['open', 'Open'], ['request', 'By request'], ['invite', 'By invite']];
  return `<div class="mt-cset">
  ${K.panel('Crew', `<div class="mt-srow"><span><b>Who can join</b><small>${cr.can.setPolicy ? 'You can change this' : 'Set by the Captain'}</small></span><div class="mt-pills ${cr.can.setPolicy ? '' : 'ro'}">${pol.map(([k, x]) => `<button class="${cr.policy === k ? 'on' : ''}" ${cr.can.setPolicy ? `data-act="crewPolicy" data-v="${k}"` : 'disabled'}><span>${x}</span></button>`).join('')}</div></div>
    <div class="mt-srow"><span><b>Crew slots</b><small>${cr.all.length} of ${cr.capacity} used. A bigger crew costs Coins.</small></span><div class="mt-segs">${Array.from({ length: 10 }, (_, i) => `<i class="${i < Math.round(10 * cr.all.length / Math.max(1, cr.capacity)) ? 'f' : ''}"></i>`).join('')}<em>${cr.all.length} / ${cr.capacity}</em></div></div>
    <div class="mt-srow"><span><b>Banner colours</b><small>Changed by a Treasury spend</small></span><div class="mt-sw"><i style="background:${cr.a}"></i><i style="background:${cr.b}"></i></div></div>`, { cls: 'mt-cs' })}
  ${K.panel('You', `<div class="mt-srow"><span><b>Your role</b><small>One person can hold several roles</small></span>${(me?.roles || ['Member']).map(M_.roleTag).join('') || 'Member'}</div>
    <div class="mt-srow"><span><b>Leave this crew</b><small>You keep everything you earned</small></span>${K.btn('Leave crew', { k: 'danger', size: 'sm', act: 'crewLeave' })}</div>`, { cls: 'mt-cs' })}</div>`;
};

M_.crewSections = { members: ['Members', 'friends'], battles: ['Battles', 'trophy'], treasury: ['Treasury', 'coin'], settings: ['Settings', 'gear'] };
PB.screen('crew', {
  title: 'Crew',
  enter() { S.tab.crew = 'home'; PB.socialLoad(true); },
  laws: [
    ['hicks', 'Home is a banner and four cards: Members, Battles, Treasury, Settings. One decision, no tab strip; each card opens one focused page.'],
    ['working', 'Every card carries its own live status (people online, the next battle, spends waiting for your signature), so you rarely need to open one just to look.'],
    ['connected', 'In Treasury each spend shows both signature slots joined by a plus sign: Captain, then Treasurer. Two linked boxes read as one approval.'],
    ['restorff', 'Only one orange button per page and it changes with the page.'],
  ],
  render() {
    const cr = D.CREW, tab = PB.tab('crew', 'home'), pend = M_.pending().length;
    if (!S.crew.member) return `<div class="mt-wrap rx rx-${ROUTE} rc-crew"><div class="rc-head">${K.ribbon('Crew', S.crew.loaded ? 'Not in a crew' : 'Loading…')}</div><div class="rc-body">${PB.crewNone('sec')}</div></div>`;
    const sec = M_.crewSections[tab];
    const body = sec ? { members: M_.crewMembers, battles: M_.crewBattles, treasury: M_.crewTreasury, settings: M_.crewSettings }[tab]() : M_.crewHome();
    const nb = M_.nextBattle(), play = K.btn(nb?.playable ? 'Play your line' : 'Practise with the crew', { k: 'pri', size: 'lg', icon: 'play', act: 'mcrewplay', primary: true });
    const foot = { home: pend ? K.btn(`Review spends (${pend})`, { k: 'pri', size: 'lg', icon: 'coin', act: 'tab', d: { s: 'crew', v: 'treasury' }, primary: true }) : play,
      members: cr.can.recruit ? K.btn('Invite a player', { k: 'pri', size: 'lg', icon: 'plus', act: 'mcinvite', primary: true }) : play,
      battles: play, treasury: pend ? '' : play,
      settings: K.btn(`Buy a crew slot · ${fmt(cr.slotPrice || 0)}`, { k: 'pri', size: 'lg', icon: 'plus', act: 'crewSlot', primary: true, off: !cr.slotPrice || S.coins < cr.slotPrice }) }[tab];
    return `<div class="mt-wrap mt-crew" style="--ca:${cr.a};--cb:${cr.b}"><div class="mt-head">${K.ribbon(sec ? sec[0] : 'Crew', `${esc(cr.name)} · ${esc(cr.tag)}`)}</div><div class="mt-cbody mt-t-${tab}">${body}</div></div><div class="mt-foot">${foot}</div>`;
  },
  after(el) { M_.count(el); },
});
