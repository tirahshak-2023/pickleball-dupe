// ROUTE B · Match setup as steps (owner, 2026-12-11): one question per page.
//   Quick Play: Format (+ length, opponent) -> Arena -> VS.   Online: Format -> How -> Friend or Room -> search.
// The choices and their order live in core/flow.js; this file only draws them.
const F_MODE = { quick: ['Quick Play', 'ball', 'Practice against a bot. Nothing here changes your Level.'], online: ['Online', 'globe', 'Real players, ranked or with a friend.'], crew: ['Crew battle', 'crew', 'Play your next crew battle.'] };
const F_pref = (k, v, label, sub = '') => { const on = String(S.prefs[k]) === String(v); return `<button class="fl-opt two ${on ? 'on' : ''}" data-act="pref" data-k="${k}" data-v="${v}" aria-pressed="${on}"><span><b>${label}${ic('check', 'ck')}</b>${sub ? `<i>${sub}</i>` : ''}</span></button>`; };
const F_shHead = (over, title, sub = '') => `<div class="fl-shh"><small>${over}</small><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>`;
const F_shell = (inner) => `<div class="fl-sh">${inner}<div class="fl-shd">${K.btn('Done', { k: 'pri', size: 'lg', icon: 'check', close: true, primary: true })}</div></div>`;

function F_stakes(p) {
  const online = p.mode === 'online', ranked = online && p.ofmt === 'ranked', crew = p.mode === 'crew', lvl = ranked || crew;
  return [
    ['chart', 'Level', lvl ? 'Can change' : 'Never changes', lvl ? 'warn' : 'safe'],
    ['coin', 'Coins', lvl ? 'Full reward' : 'A few coins', ''],
    ['chest', 'Chest', lvl ? 'Win one' : 'None here', ''],
  ].map(([i, l, v, t]) => `<div class="flp-st ${t}">${ic(i)}<span><small>${l}</small><b>${v}</b></span></div>`).join('');
}
const F_fmtSum = (p) => [F_fmtName(p.format), F_lenName(p.length)];

PB.act('fl_locked', ({ v }) => { const a = D.ARENAS[+v]; PB.toast(`${a.n} opens at Level ${a.min.toFixed(2)}`, 'bad'); return false; });

// ---- the opponent sheet (Quick Play's "change" link) ---------------------------------------------------------------
PB.sheet('fl_opp', {
  render() {
    const p = S.prefs, lv = p.botLevel, rk = PB.rankOf(lv), id = F_botFor(lv, p.botStyle);
    return F_shell(`${F_shHead('Quick Play', 'Opponent', `You will face ${esc(F_full(id))}, ${esc(D.RV[id].from)}.`)}
      <div class="fl-grp"><small>Bot Level</small><div class="fl-lvl"><button class="fl-step" data-act="lvl" data-v="-0.25" aria-label="Lower the bot Level">${ic('back')}</button><div><b>${lv.toFixed(2)}</b><span>${K.rank(lv, 38)}${rk.n}</span></div><button class="fl-step" data-act="lvl" data-v="+0.25" aria-label="Raise the bot Level">${ic('next')}</button>
        <button class="fl-opt sm ghostl" data-act="lvl" data-v="me"><span>${ic('user')}Match my Level ${PB.lv().toFixed(2)}</span></button></div></div>
      <div class="fl-grp"><small>Style <em>${D.STYLES[p.botStyle][1]}</em></small><div class="fl-row">${Object.entries(D.STYLES).map(([k, [n]]) => `<button class="fl-opt sm ${p.botStyle === k ? 'on' : ''}" data-act="pref" data-k="botStyle" data-v="${k}" aria-pressed="${p.botStyle === k}"><span>${n}${ic('check', 'ck')}</span></button>`).join('')}</div></div>`);
  },
});

// ---- pieces ----------------------------------------------------------------------------------------------------------
// One big choice card. Pressing it selects; the orange button moves on.
const F_pick = (cls, over, big, sub, o = {}) => `<button class="fl-mc ${cls} ${o.on ? 'on' : ''}" data-act="${o.act}" data-v="${o.v}" aria-pressed="${!!o.on}" ${o.style ? `style="${o.style}"` : ''}>
  <i class="wm">${ic(o.icon || 'ball')}</i><small>${over}</small>${o.badge || ''}<b>${big}</b><em>${sub}</em><span class="chg">${o.on ? `${ic('check')}Selected` : 'Choose'}</span></button>`;
const F_head = (over, title, sub) => `<div class="fl-mh"><small>${over}</small><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>`;
// the frame's top bar already has Back (Esc), so the foot holds only the stakes and the one orange button
const F_foot = (stakes, btn) => `<div class="fl-mf">${stakes ? `<div class="flp-stakes"><small>At stake</small><div>${stakes}</div></div>` : ''}<div class="flp-act">${btn}</div></div>`;
const F_go = (label, icon, o) => `<button class="btn pri lg" id="flPlay" ${o.go ? `data-go="${o.go}"` : `data-act="${o.act}"`} data-primary ${o.off ? 'disabled' : ''}><span>${ic(icon)}${label}</span></button>`;
const F_crumbs = (parts) => parts.map(esc).join(' › ');

// ---- QUICK PLAY · step 1: format ---------------------------------------------------------------------------------------
function F_quickFormat() {
  const p = S.prefs, lv = p.botLevel, rk = PB.rankOf(lv);
  const cards = D.FORMATS.map(([id, n, sub]) => F_pick('quick', sub, n, { singles: 'Just you against one player.', doubles: 'You and a computer partner against a pair.', mixed: 'Doubles with one man and one woman a side.' }[id],
    { act: 'qfmt', v: id, on: p.format === id, icon: id === 'singles' ? 'user' : 'friends' })).join('');
  const lens = D.LENGTHS.map(([id, n, sub]) => `<button class="fl-len ${p.length === id ? 'on' : ''}" data-act="qlen" data-v="${id}" aria-pressed="${p.length === id}"><b>${n}</b><i>${sub}</i></button>`).join('');
  return `<div class="fl-mp">
    <div class="fl-how">${K.btn('How to play', { k: 'ghost', size: 'sm', icon: 'help', go: 'howto' })}</div>
    ${F_head('Quick Play · Step 1 of 2', 'Format', 'Practice against a bot. Nothing here changes your Level.')}
    <div class="fl-mcs quick">${cards}</div>
    <div class="fl-qbar"><div class="fl-lens" role="group" aria-label="Length"><small>Length</small>${lens}</div>
      <button class="fl-oppl" data-sheet="fl_opp"><small>Opponent</small><span class="rb">${K.rank(lv, 40)}</span><b>Level ${lv.toFixed(2)} · ${esc(D.STYLES[p.botStyle][0])}</b><em>Change${ic('next')}</em></button></div>
    ${F_foot(F_stakes(p), F_go('Next: Arena', 'next', { go: 'parena' }))}
  </div>`;
}

// ---- ONLINE · step 1: format -------------------------------------------------------------------------------------------
function F_onlineFormat() {
  PB.flowFix();
  const p = S.prefs;
  const cards = PB.OFORMATS.map(([id, n, over, sub]) => F_pick('online', over, n, sub, { act: 'o1', v: id, on: p.oformat === id, icon: id === 'singles' ? 'user' : id === 'full' ? 'crew' : 'friends' })).join('');
  return `<div class="fl-mp">
    <div class="fl-how">${K.btn('How to play', { k: 'ghost', size: 'sm', icon: 'help', go: 'howto' })}</div>
    ${F_head('Online · Step 1', 'Format', 'Real players. Every online match is one game to 5, win by 2.')}
    <div class="fl-mcs online four">${cards}</div>
    ${F_foot('', F_go('Next', 'next', { act: 'onext' }))}
  </div>`;
}

PB.screen('play', {
  get title() { return S.prefs.mode === 'online' ? 'Online' : 'Quick Play'; },
  nav: 'hub',
  laws: [
    ['hicks', 'One question per page. Quick Play asks the format here and the arena next; Online asks the format first and how to play next.'],
    ['chunking', 'Format and length sit together because players think of them together. The opponent is one line with a Change link, not a third card.'],
    ['tesler', 'Every choice is remembered, so a returning player presses Enter twice and plays the same match again.'],
    ['restorff', 'The cards are quiet glass. The only orange on the page is the button that moves on, bottom right.'],
    ['goal', 'The page title says which step you are on, so the end is always in sight.'],
    ['fitts', 'Cards are 410 px tall and the button is 92 px tall, easy to hit with a thumb or a pad stick.'],
  ],
  render() { return S.prefs.mode === 'online' ? F_onlineFormat() : S.prefs.mode === 'crew' ? F_crewPage() : F_quickFormat(); },
});

// ---- QUICK PLAY · step 2: arena -----------------------------------------------------------------------------------------
PB.screen('parena', {
  title: 'Arena', nav: 'hub',
  laws: [
    ['hicks', 'Only the arena is asked here. The format you picked is repeated in the bar, so nothing has to be remembered.'],
    ['goal', 'Locked arenas say the Level that opens them, so the next one is a visible goal.'],
    ['restorff', 'The chosen arena is outlined in white; Play is the only orange.'],
  ],
  render() {
    const p = S.prefs, open = PB.arenaOpen(), [f, l] = F_fmtSum(p);
    const tiles = D.ARENAS.map((a, i) => {
      const lock = i > open, on = p.arena === i;
      return `<button class="fl-arn ${on ? 'on' : ''} ${lock ? 'lock' : ''}" data-act="${lock ? 'fl_locked' : 'qarena'}" data-v="${i}" aria-pressed="${on}" aria-label="${esc(a.n)}${lock ? `, opens at Level ${a.min.toFixed(2)}` : ''}">
        <span class="im" style="background-image:url(${PB.arena(i, 'court')})">${lock ? ic('lock') : on ? ic('check') : ''}</span><b>${esc(a.n)}</b><small>${lock ? `Opens at Level ${a.min.toFixed(2)}` : esc(a.mood)}</small></button>`;
    }).join('');
    return `<div class="fl-mp">
      ${F_head('Quick Play · Step 2 of 2', 'Arena', 'Where you play. More arenas open as your best Level rises.')}
      <div class="fl-arns">${tiles}</div>
      <div class="fl-sumbar"><small>Your match</small><b>${esc(f)} · ${esc(l)} · bot Level ${p.botLevel.toFixed(2)}</b></div>
      ${F_foot(F_stakes(p), F_go('Play', 'play', { act: 'startMatch' }))}
    </div>`;
  },
});

// ---- ONLINE · step 2: how ------------------------------------------------------------------------------------------------
PB.screen('ohow', {
  title: 'Online', nav: 'hub',
  laws: [
    ['hicks', 'Three ways to play at most (two for the private formats), each one card.'],
    ['working', 'The line under the title repeats the format you picked.'],
    ['restorff', 'One orange button; its words say exactly what happens next.'],
  ],
  render() {
    PB.flowFix();
    const cur = PB.howOf(), [label, icon, to] = PB.flowNext();
    const cards = PB.howChoices().map((id) => { const [n, i, sub] = PB.how(id); return F_pick('online', PB.oFormatName(), n, sub, { act: 'o2', v: id, on: cur === id, icon: i }); }).join('');
    const ranked = S.prefs.ofmt === 'ranked';
    const stakes = [['chart', 'Level', ranked ? 'Can change' : 'Never changes', ranked ? 'warn' : 'safe'], ['coin', 'Coins', ranked ? 'Full reward' : 'A few coins', ''], ['chest', 'Chest', ranked ? 'Win one' : 'None here', '']]
      .map(([ic2, l, v, t]) => `<div class="flp-st ${t}">${ic(ic2)}<span><small>${l}</small><b>${v}</b></span></div>`).join('');
    return `<div class="fl-mp">
      ${F_head(F_crumbs(PB.flowCrumbs(false)), 'How to play', PB.oFormatName() === 'Full court' ? 'Four people play in a private room.' : 'Pick how you find your match.')}
      <div class="fl-mcs online ${PB.howChoices().length === 2 ? 'two' : ''}">${cards}</div>
      ${F_foot(stakes, F_go(label, icon, to))}
    </div>`;
  },
});

// ---- ONLINE · friendly: who ---------------------------------------------------------------------------------------------
PB.screen('ofriend', {
  title: 'Friendly', nav: 'hub',
  laws: [
    ['hicks', 'Only people you follow are listed, online first.'],
    ['working', 'Each row shows the person\'s state, so you never invite someone who is away.'],
  ],
  render() {
    const list = [...(S.friends?.list || [])].sort((a, b) => !PB.friendOk(a)[0] - !PB.friendOk(b)[0]);
    if (!PB.friendOk(list.find((f) => f.id === S.oFriend))[0]) S.oFriend = list.find((f) => PB.friendOk(f)[0])?.id || null;
    const sel = list.find((f) => f.id === S.oFriend), team = S.prefs.oformat === 'team';
    const rows = list.map((f) => { const [ok, why] = PB.friendOk(f), on = f.id === S.oFriend;
      return `<button class="fl-frow ${on ? 'on' : ''}" data-act="ofriend" data-id="${f.id}" aria-pressed="${on}" ${ok ? '' : 'disabled'}><span class="avc">${PB.face(f.id)}</span><span><b>${esc(f.name)}</b><small>Level ${f.level.toFixed(2)} · ${esc(f.status)}</small></span><em class="why">${esc(why)}</em>${on ? ic('check', 'ck') : ''}</button>`; }).join('');
    const body = list.length ? `<div class="fl-frows">${rows}</div>`
      : `<div class="fl-empty">${K.empty('You don\'t follow anyone yet', 'Follow a friend with their player code. Then you can invite them here.', K.btn('Follow someone', { k: 'sec', icon: 'friends', go: 'friends' }))}</div>`;
    return `<div class="fl-mp">
      ${F_head(F_crumbs(PB.flowCrumbs()), team ? 'Your partner' : 'Choose who', team ? 'They play on your side. Level never changes.' : 'Friendly matches never change your Level.')}
      ${body}
      ${F_foot('', F_go(sel ? `${sel.status === 'Computer-run' ? 'Play' : 'Invite'} ${esc(sel.name.split(' ')[0])}` : 'Pick someone', 'play', { act: 'ofriendGo', off: !sel }))}
    </div>`;
  },
});

// ---- ONLINE · private room: host or join ---------------------------------------------------------------------------------
PB.screen('oroom', {
  title: 'Private room', nav: 'hub',
  laws: [
    ['postel', 'The code box forgives capitals, small letters and the PH- prefix.'],
    ['hicks', 'Two choices: host or join. Join shows the one box you need.'],
  ],
  render() {
    const p = S.prefs, host = p.ofmt !== 'join';
    const cards = ['host', 'join'].map((id) => { const [n, i, sub] = PB.how(id); return F_pick('online', PB.oFormatName(), n, sub, { act: 'oroomMode', v: id, on: (id === 'host') === host, icon: i }); }).join('');
    const code = host ? '' : `<div class="fl-codebox"><small>Room code <em>Capitals or small letters both work</em></small><input class="field" name="room-code" data-input="fl_join" maxlength="8" autocomplete="off" spellcheck="false" placeholder="PH-XXXX" value="${esc(p.room)}" aria-label="Room code"></div>`;
    const ok = host || (p.room || '').length === 5;
    return `<div class="fl-mp">
      ${F_head(F_crumbs(PB.flowCrumbs()), 'Private room', host ? 'Open a room and the server gives you a code to share.' : 'Type the 5-character code your friend sent.')}
      <div class="fl-mcs online two short">${cards}</div>${code}
      ${F_foot('', F_go(host ? 'Open the room' : 'Join the room', host ? 'play' : 'next', { act: 'oroomGo', off: !ok }))}
    </div>`;
  },
  after(el) { const j = PB.$('input[data-input="fl_join"]', el); if (j) { j.focus(); j.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); PB.acts.oroomGo(); } }); } },
});
PB.act('fl_join', ({ value }) => {
  PB.acts.joinroom({ value });
  const b = PB.$('#flPlay'); if (b) b.disabled = S.prefs.room.length !== 5;
  return false;
});

// ---- crew battle (reached only from old links; the hub sends Crew straight to the Crew page) --------------------------
function F_crewPage() {
  return `<div class="fl-mp">${F_head('Crew battle', 'Crew', 'Crew battles are set up on your crew\'s page.')}${F_foot('', F_go('Open Crew', 'crew', { go: 'crew' }))}</div>`;
}
