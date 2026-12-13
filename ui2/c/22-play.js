// ROUTE C · Match setup as steps (owner, 2026-12-11): one question per page.
//   Quick match: Format (+ length, opponent) -> Arena -> VS.   Online: Format -> How -> Friend or Room -> search.
// The choices and their order live in core/flow.js; this file only draws them.

function F_psync() {
  PB.$$('#overlay [data-act="fl_pref"]').forEach((el) => { const on = String(S.prefs[el.dataset.k]) === el.dataset.v; el.classList.toggle('on', on); el.setAttribute('aria-pressed', on); });
}
PB.act('fl_pref', ({ k, v }) => { PB.acts.pref({ k, v }); F_psync(); PB.refresh(); return false; });
PB.act('fl_lvl', ({ v }) => { PB.acts.lvl({ v }); const n = PB.$('#flLv'); if (n) n.innerHTML = F_lvBody(); PB.refresh(); return false; });

const F_opt = (act, k, v, title, sub, on) => `<button class="fl-opt ${on ? 'on' : ''}" data-act="${act}" data-k="${k}" data-v="${v}" aria-pressed="${on}"><span class="t"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span>${ic('check', 'ck')}</button>`;
const F_done = (label = 'Done', extra = '') => `<div class="done">${K.btn(label, { k: 'pri', close: true, primary: true, icon: 'check', attrs: extra })}</div>`;
const F_lvBody = () => {
  const l = S.prefs.botLevel, me = PB.lv(), d = l - me, r = PB.rankOf(l);
  const rel = Math.abs(d) < 0.13 ? 'About your Level' : d > 0 ? `${d.toFixed(2)} above you: harder` : `${Math.abs(d).toFixed(2)} below you: easier`;
  return `<div class="fl-step"><button class="fl-sq" data-act="fl_lvl" data-v="-0.25" aria-label="Lower the bot Level">${ic('back')}</button>
    <div class="fl-lvn" style="--rc:${r.col}">${K.rank(l, 84)}<span><b>Level ${l.toFixed(2)}</b><small>${r.n} · ${rel}</small></span></div>
    <button class="fl-sq" data-act="fl_lvl" data-v="0.25" aria-label="Raise the bot Level">${ic('next')}</button></div>
    <div class="fl-mine">${K.btn(`Match my Level (${me.toFixed(2)})`, { k: 'ghost', size: 'sm', act: 'fl_lvl', v: 'me' })}</div>`;
};
PB.sheet('fl_opp', {
  render() {
    const p = S.prefs;
    return `<div class="fl-sh"><h2>Opponent</h2><p class="cap">A practice bot. It never changes your Level.</p>
      <div class="grp"><small>Bot Level</small><div id="flLv">${F_lvBody()}</div></div>
      <div class="grp"><small>Bot style</small>${Object.entries(D.STYLES).map(([id, [n, sub]]) => F_opt('fl_pref', 'botStyle', id, n, sub, p.botStyle === id)).join('')}</div>${F_done()}</div>`;
  },
});

// ---- pieces --------------------------------------------------------------------------------------------------------
// One choice card: press to select it; the teal button moves on.
const F_pick = (o) => `<button class="fl-pk tilt ${o.on ? 'on' : ''}" data-act="${o.act}" data-v="${o.v}" aria-pressed="${!!o.on}"><i class="facets"></i>
  <span class="k">${o.over}</span><span class="vis">${o.vis || `<i class="wm">${ic(o.icon || 'ball')}</i>`}</span><span class="v">${o.name}</span><span class="s">${o.sub}</span>
  <span class="chg">${o.on ? `${ic('check')}Selected` : 'Choose'}</span></button>`;
const F_head = (title, over, tag = '') => `<div class="flp-head">${K.ribbon(title, over)}${tag ? `<p class="flp-tag">${tag}</p>` : ''}</div>`;
// Back and How to play on the left, the one teal button on the right
const F_act = (label, icon, o, help = false) => `<div class="flp-act"><div class="l">${K.btn('Back', { k: 'ghost', size: 'sm', icon: 'back', back: true })}${help ? K.btn('How to play', { k: 'ghost', size: 'sm', icon: 'help', go: 'howto' }) : ''}</div>
  ${K.btn(label, { k: 'pri', size: 'xl', icon, primary: true, off: !!o.off, attrs: 'id="flGo"', ...(o.go ? { go: o.go } : { act: o.act }) })}</div>`;
const F_crumbs = (parts) => parts.map(esc).join(' · ');

// ---- QUICK PLAY · step 1: format ------------------------------------------------------------------------------------
function F_quickFormat() {
  const p = S.prefs, r = PB.rankOf(p.botLevel), st = D.STYLES[p.botStyle];
  const vis = { singles: '1 v 1', doubles: '2 v 2', mixed: '2 v 2' };
  const line = { singles: 'Just you against one player.', doubles: 'You and a computer partner against a pair.', mixed: 'Doubles with one man and one woman a side.' };
  const cards = D.FORMATS.map(([id, n, sub]) => F_pick({ act: 'qfmt', v: id, on: p.format === id, over: sub, name: n, sub: line[id], vis: `<em class="fl-vs">${vis[id]}</em>` })).join('');
  const lens = D.LENGTHS.map(([id, n, sub]) => `<button class="fl-opt ${p.length === id ? 'on' : ''}" data-act="qlen" data-v="${id}" aria-pressed="${p.length === id}"><span class="t"><b>${n}</b><small>${sub}</small></span></button>`).join('');
  return `<div class="flp">
    ${F_head('Quick match', 'Step 1 of 2 · Format', 'Practice against a bot')}
    <div class="flq-main"><div class="fl-pks">${cards}</div></div>
    <div class="flq-bar"><div class="fl-seg flq-len" role="group" aria-label="Length">${lens}</div>
      <button class="fl-fmt flq-opp" data-sheet="fl_opp">${K.rank(p.botLevel, 46)}<span><b>Opponent · Level ${p.botLevel.toFixed(2)}</b><small>${r.n} · ${esc(st[0])} · change</small></span>${ic('next')}</button></div>
    <div class="flp-stake">${F_stakeBand(F_stake('quick'))}</div>
    ${F_act('Next: arena', 'next', { go: 'parena' }, true)}
  </div>`;
}

// ---- ONLINE · step 1: format -----------------------------------------------------------------------------------------
function F_onlineFormat() {
  PB.flowFix();
  const p = S.prefs;
  const cards = PB.OFORMATS.map(([id, n, over, sub]) => F_pick({ act: 'o1', v: id, on: p.oformat === id, over, name: n, sub, icon: id === 'singles' ? 'user' : id === 'full' ? 'crew' : 'friends' })).join('');
  return `<div class="flp">
    ${F_head('Online', 'Step 1 · Format', 'One game to 5, win by 2')}
    <div class="flq-main"><div class="fl-pks four">${cards}</div></div>
    ${F_act('Next', 'next', { act: 'onext' }, true)}
  </div>`;
}

PB.screen('play', {
  get title() { return S.prefs.mode === 'online' ? 'Online' : 'Quick match'; },
  nav: 'hub',
  laws: [
    ['hicks', 'One question per page: the format here, then the arena (Quick match) or how to play (Online).'],
    ['chunking', 'Length sits under the format because players choose them together; the opponent is one line that opens a sheet.'],
    ['tesler', 'Every choice is remembered, so a returning player presses the teal button twice and plays.'],
    ['restorff', 'One teal button, bottom right, where the eye ends. Everything else is outlined glass.'],
    ['goal', 'The ribbon says which step you are on, so the end of the setup is always in sight.'],
  ],
  render() { return S.prefs.mode === 'online' ? F_onlineFormat() : S.prefs.mode === 'crew' ? F_crewPage() : F_quickFormat(); },
});

// ---- QUICK PLAY · step 2: arena --------------------------------------------------------------------------------------
PB.screen('parena', {
  title: 'Arena', nav: 'hub',
  laws: [
    ['hicks', 'Only the arena is asked here; the match you set up is repeated in one line.'],
    ['goal', 'Locked arenas say the Level that opens them, so the next one is a visible goal.'],
  ],
  render() {
    const p = S.prefs, open = PB.arenaOpen(), fm = F_fmtName(p.format), len = F_lenName(p.length);
    const tiles = D.ARENAS.map((a, i) => {
      const lock = i > open, on = p.arena === i;
      return `<button class="fl-at ${on ? 'on' : ''} ${lock ? 'lock' : ''}" data-act="qarena" data-v="${i}" aria-pressed="${on}" aria-label="${esc(a.n)}${lock ? `, opens at Level ${a.min.toFixed(2)}` : ''}" style="background-image:url(${PB.arena(i, 'wide')})">
        <span class="nm"><b>${esc(a.n)}</b><small>${lock ? `Opens at Level ${a.min.toFixed(2)}` : esc(a.mood)}</small></span>${lock ? `<i class="lk">${ic('lock')}</i>` : on ? `<i class="ok">${ic('check')}</i>` : ''}</button>`;
    }).join('');
    return `<div class="flp">
      ${F_head('Arena', 'Quick match · Step 2 of 2', `${fm[1]} · ${len[1]} · bot Level ${p.botLevel.toFixed(2)}`)}
      <div class="fl-ats">${tiles}</div>
      <div class="flp-stake">${F_stakeBand(F_stake('quick'))}</div>
      ${F_act('Play', 'play', { act: 'startMatch' })}
    </div>`;
  },
});

// ---- ONLINE · step 2: how ---------------------------------------------------------------------------------------------
PB.screen('ohow', {
  title: 'Online', nav: 'hub',
  laws: [
    ['hicks', 'Three ways at most (two for Full court), each one card.'],
    ['working', 'The stake line changes with the choice, so nobody has to remember what Ranked risks.'],
  ],
  render() {
    PB.flowFix();
    const cur = PB.howOf(), [label, icon, to] = PB.flowNext();
    const cards = PB.howChoices().map((id) => { const [n, i, sub] = PB.how(id); return F_pick({ act: 'o2', v: id, on: cur === id, over: PB.oFormatName(), name: n, sub, icon: i }); }).join('');
    return `<div class="flp">
      ${F_head('How to play', F_crumbs(PB.flowCrumbs(false)))}
      <div class="flq-main"><div class="fl-pks ${PB.howChoices().length === 2 ? 'two' : ''}">${cards}</div></div>
      <div class="flp-stake">${F_stakeBand(F_stake('online', S.prefs.ofmt))}</div>
      ${F_act(label, icon, to)}
    </div>`;
  },
});

// ---- ONLINE · friendly: who ---------------------------------------------------------------------------------------------
PB.screen('ofriend', {
  title: 'Friendly', nav: 'hub',
  laws: [
    ['hicks', 'Only people you follow, the ones who can play first.'],
    ['working', 'Each row says what happens if you pick them: they play now on this device, or they get a room invite.'],
  ],
  render() {
    const list = [...(S.friends?.list || [])].sort((a, b) => !PB.friendOk(a)[0] - !PB.friendOk(b)[0]);
    if (!PB.friendOk(list.find((f) => f.id === S.oFriend))[0]) S.oFriend = list.find((f) => PB.friendOk(f)[0])?.id || null;
    const sel = list.find((f) => f.id === S.oFriend), team = S.prefs.oformat === 'team';
    const rows = list.map((f) => { const [ok, why] = PB.friendOk(f), on = f.id === S.oFriend;
      return `<button class="fl-opt ${on ? 'on' : ''}" data-act="ofriend" data-id="${f.id}" aria-pressed="${on}" ${ok ? '' : 'disabled'}>${K.mono(f.name)}<span class="t"><b>${esc(f.name)}</b><small>Level ${f.level.toFixed(2)} · ${esc(why || f.status)}</small></span>${ic('check', 'ck')}</button>`; }).join('');
    const body = list.length ? `<div class="fl-frs">${rows}</div>`
      : `<div class="fl-frs empty">${K.empty('You don\'t follow anyone yet', 'Follow a friend with their player code. Then you can invite them here.', K.btn('Follow someone', { k: 'ghost', icon: 'friends', go: 'friends' }))}</div>`;
    return `<div class="flp">
      ${F_head(team ? 'Your partner' : 'Choose who', F_crumbs(PB.flowCrumbs()), team ? 'They play on your side' : 'Level never changes')}
      ${body}
      ${F_act(sel ? `${sel.status === 'Computer-run' ? 'Play' : 'Invite'} ${esc(sel.name.split(' ')[0])}` : 'Pick someone', 'play', { act: 'ofriendGo', off: !sel })}
    </div>`;
  },
});

// ---- ONLINE · private room: host or join ------------------------------------------------------------------------------
PB.screen('oroom', {
  title: 'Private room', nav: 'hub',
  laws: [
    ['postel', 'The code box forgives capitals, small letters and the PH- prefix.'],
    ['hicks', 'Two choices: host or join. Join shows the one box you need.'],
  ],
  render() {
    const p = S.prefs, host = p.ofmt !== 'join';
    const cards = ['host', 'join'].map((id) => { const [n, i, sub] = PB.how(id); return F_pick({ act: 'oroomMode', v: id, on: (id === 'host') === host, over: PB.oFormatName(), name: n, sub, icon: i }); }).join('');
    const code = host ? '' : `<div class="fl-codein"><small>Room code <em>Capitals or small letters both work</em></small><input class="field" name="room-code" data-input="fl_join" maxlength="8" autocomplete="off" spellcheck="false" placeholder="PH-XXXX" value="${esc(p.room)}" aria-label="Room code"></div>`;
    const ok = host || (p.room || '').length === 5;
    return `<div class="flp">
      ${F_head('Private room', F_crumbs(PB.flowCrumbs()), host ? 'The server gives you a code to share' : 'Type the code your friend sent')}
      <div class="flq-main short"><div class="fl-pks two short">${cards}</div></div>${code}
      ${F_act(host ? 'Open the room' : 'Join the room', 'play', { act: 'oroomGo', off: !ok })}
    </div>`;
  },
  after(el) { const j = PB.$('input[data-input="fl_join"]', el); if (j) { j.focus(); j.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); PB.acts.oroomGo(); } }); } },
});
PB.act('fl_join', ({ value }) => { PB.acts.joinroom({ value }); const b = PB.$('#flGo'); if (b) b.disabled = S.prefs.room.length !== 5; return false; });

// ---- crew battle (old links only: the hub sends Crew straight to the Crew page) -----------------------------------------
function F_crewPage() {
  return `<div class="flp">${F_head('Crew battle', 'Match setup', 'Set up on your crew\'s page')}${F_act('Open Crew', 'crew', { go: 'crew' })}</div>`;
}
