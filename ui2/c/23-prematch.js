// ROUTE C · Pre-match: search, vs, toss. Dark stage, arena photo behind glass, monogram plates, no characters.
let F_st = null, F_tt = null;

// ---- search ---------------------------------------------------------------------------------------------
// The real matchmaker (or room) reports through PB.onGame('online-status'); when a match is made the game takes over.
function F_stick() { const q = S.search; if (!q) return; q.t++; const t = PB.$('#flT'); if (t) t.textContent = F_clock(q.t); }
PB.act('fl_bot', () => {
  G.online.cancel(); PB.hist = PB.hist.filter((h) => h[0] !== 'search');
  PB.toVersus({ kind: 'quick', ladder: S.session?.format === 'singles' ? 'singles' : 'doubles', format: PB.formatOf(11), botLevel: PB.lv(), botStyle: 'allround' }, { direct: true });
  PB.toast('Playing a bot. It counts as Quick Play'); return false;
});
PB.act('fl_copy', () => { try { navigator.clipboard.writeText(S.search.code); PB.toast(`Copied ${esc(S.search.code)}`); } catch (e) { PB.toast('Copy blocked: read the code out instead', 'bad'); } return false; });

PB.screen('search', {
  title: 'Searching', chrome: false, cls: 'fl-dim',
  leave() { clearInterval(F_st); if (!S.search?.matched) G.online.cancel(); },
  esc() { PB.acts.cancelSearch(); },
  laws: [
    ['doherty', 'The clock starts at once and counts up each second, so the wait never feels frozen.'],
    ['working', 'The matchmaker says in its own words what it is doing.'],
    ['fitts', 'Cancel is a full-size button and Esc also cancels. A bot match is one press away.'],
  ],
  render() {
    this.arena = S.session.arena;
    const s = S.session, q = S.search, lv = PB.lv(), r = PB.rankOf(lv);
    const fn = F_fmtName(s.format);
    const head = q.how === 'host' ? (q.code ? 'Room is open' : 'Opening a room') : q.how === 'join' ? 'Joining the room' : 'Searching';
    return `<div class="fls">
      ${F_leave('Cancel', { act: 'cancelSearch' })}
      <header class="fls-h"><small>${F_kind(s)} · ${fn[1]}</small><h1>${head}<u><i>.</i><i>.</i><i>.</i></u></h1></header>
      <div class="fls-row">
        <div class="fls-me">${F_plate('me', { level: lv, sub: `Level ${lv.toFixed(2)} · ${r.n}` })}</div>
        <div class="fls-x">VS</div>
        <div class="fls-ghosts">${[0, 1, 2].map((i) => `<div class="fls-g" style="--d:${i * 0.5}s"><i>?</i><b></b><small></small></div>`).join('')}</div>
      </div>
      <div class="fls-meta">
        <div class="clk"><small>Elapsed</small><b id="flT">${F_clock(q.t)}</b></div>
        <div class="rng">${q.code ? `<span>Room code <b class="fls-code">${esc(q.code)}</b> ${K.btn('Copy', { k: 'ghost', size: 'sm', act: 'fl_copy' })}</span>` : ''}<span id="flsS">${esc(q.status || '')}</span></div>
      </div>
      <div class="fls-act">${K.btn('Cancel', { k: 'ghost', size: 'lg', act: 'cancelSearch', primary: true })}${q.how === 'host' ? '' : K.btn('No one yet? Play a bot instead', { k: 'ghost', size: 'sm', act: 'fl_bot', cls: 'botl' })}</div>
    </div>`;
  },
  after() { clearInterval(F_st); F_st = PB.every(1000, F_stick); },
});

// ---- vs ---------------------------------------------------------------------------------------------------
const F_side = (id, o) => {
  const r = PB.rankOf(o.level), me = id === 'me';
  return `<section class="flv-s ${me ? 'me' : 'opp'}" style="--rc:${r.col}">
    ${K.mono(F_first(id), 'fl-big')}
    <div class="nm"><small>${me ? 'You' : 'Opponent'}</small><b>${esc(F_full(id))}</b></div>
    <div class="lv">${K.rank(o.level, 64)}<span><b>Level ${o.level.toFixed(2)}</b><small>${r.n}</small></span></div>
    <div class="ln">${ic(me ? 'crew' : 'pin')}<span>${me ? (S.crew.member ? `${D.CREW.name} · ${D.CREW.tag}` : 'No crew') : esc(D.RV[id]?.from || '')}</span></div>
    ${o.tier ? `<div class="gr"><small>Gear</small>${F_pips(o.tier)}<b style="color:${F_tierCol(o.tier)}">${F_tierName(o.tier)}</b></div>` : ''}
    ${o.partner ? `<div class="pt"><small>With</small><span>${K.mono(F_first(o.partner), 'xs')}${esc(F_full(o.partner))}</span></div>` : ''}
  </section>`;
};
PB.screen('vs', {
  title: 'Versus', chrome: false, cls: 'fl-dim', esc() { F_exit(); },
  laws: [
    ['peakend', 'A short, bold pause before the match: both names, Levels and ranks side by side build the moment, then one button moves on.'],
    ['working', 'Level, rank, gear tier and arena are all on the page, so the player does not need to remember who or where they are about to face.'],
    ['proximity', 'Everything about one player (name, Level, crew or hometown, gear) is stacked together on their own side of the slash.'],
    ['fitts', 'Continue is one wide button at the bottom centre. It also advances by itself after six seconds, so the screen can never trap anyone.'],
    ['restorff', 'Only the teal Continue button and the large VS carry light. Everything else is quiet glass.'],
  ],
  render() {
    this.arena = S.session.arena;
    const s = S.session, lv = PB.lv(), ar = D.ARENAS[s.arena], fn = F_fmtName(s.format), ln = F_lenName(s.length);
    const oppPartner = s.oppPartner || null;
    const oppTier = 0;
    return `<div class="flv">
      <i class="flv-l"></i><i class="flv-r"></i>
      ${F_leave('Leave', {})}
      <header class="flv-h"><span class="kind">${F_kind(s)}</span><b>${ar.n}</b><small>${fn[1]} · ${ln[1]}</small></header>
      ${F_side('me', { level: lv, tier: F_myTier(), partner: s.partner })}
      <div class="flv-vsw"><div class="flv-vs"><b>VS</b></div></div>
      ${F_side(s.opp, { level: s.oppLevel, tier: oppTier, partner: oppPartner })}
      <p class="flv-fair">${ic('shield')}<span>This arena counts gear up to tier ${ar.gearTier || 1}, so matches stay fair.</span></p>
      <div class="flv-act"><i class="flv-t"></i>${K.btn('Continue', { k: 'pri', size: 'xl', icon: 'play', act: 'vsGo', primary: true })}</div>
    </div>`;
  },
  after() { PB.after(6000, () => PB.acts.vsGo()); },
});

// ---- toss --------------------------------------------------------------------------------------------------
PB.act('fl_call', ({ v }) => { if (S.toss?.stage !== 'call') return false; clearInterval(F_tt); PB.acts.tossCall({ v }); });
const F_CIRC = 2 * Math.PI * 208;
function F_ttick() {
  const t = S.toss; if (!t || t.stage !== 'call') { clearInterval(F_tt); return; }
  t.left = Math.max(0, t.left - 1);
  const n = PB.$('#flCt'), ring = PB.$('#flRing');
  if (n) { n.textContent = t.left; n.parentElement.classList.toggle('low', t.left <= 3); }
  if (ring) ring.style.strokeDashoffset = F_CIRC * (1 - t.left / 10);
  if (t.left <= 0) { clearInterval(F_tt); PB.acts.fl_call({ v: 'heads' }); PB.refresh(); }
}
const F_coin = (res, cls = '') => `<div class="fl-coinw ${cls}"><div class="fl-coin ${res === 'tails' ? 'rt' : ''}">${'<i class="th"></i>'.repeat(7)}<span class="f h"><em>${ic('ball')}</em><b>Heads</b></span><span class="f t"><em>${ic('paddle')}</em><b>Tails</b></span></div></div>`;
const F_youServe = () => { const t = S.toss, c = t.choice; return t.won ? c === 'serve' : c === 'receive'; };

PB.screen('toss', {
  title: 'The toss', chrome: false, cls: 'fl-dim', esc() { F_exit(); },
  keys: { h: ['fl_call', { v: 'heads' }], t: ['fl_call', { v: 'tails' }] },
  laws: [
    ['doherty', 'The coin spins the moment the screen opens and the Heads and Tails cards answer a press instantly. The 10-second ring shows how long is left.'],
    ['hicks', 'Only two choices to call, then only four to make. Each stage of the toss is its own quiet page, never both at once.'],
    ['working', 'The umpire line, the countdown and the called side stay on screen, so there is nothing to remember during the flip.'],
    ['mental', 'It plays like a real umpire toss: call, flip, winner chooses serve, receive, side or defer. The result is shown, not hidden behind a menu.'],
    ['fitts', 'Heads and Tails are two big cards either side of the coin, and H and T work on the keyboard.'],
    ['peakend', 'The flip lands with a lit reveal and ends on a summary of who serves, then one Start match button.'],
  ],
  render() {
    this.arena = S.session.arena;
    const t = S.toss, s = S.session, st = t.stage, opp = F_first(s.opp), ar = D.ARENAS[s.arena];
    const dbl = s.format !== 'singles';
    const called = t.call ? t.call[0].toUpperCase() + t.call.slice(1) : '';
    const res = t.res ? t.res[0].toUpperCase() + t.res.slice(1) : '';
    let top = '', mid = '', bot = '';
    if (st === 'call') {
      top = ['Umpire', 'Player, call it in the air.', dbl ? 'Either partner may call.' : 'Call it before the clock runs out.'];
      mid = `<div class="flt-ringw"><svg viewBox="0 0 440 440" class="flt-ring"><circle cx="220" cy="220" r="208" class="bg"/><circle id="flRing" cx="220" cy="220" r="208" class="fg" style="stroke-dasharray:${F_CIRC};stroke-dashoffset:${F_CIRC * (1 - t.left / 10)}" transform="rotate(-90 220 220)"/></svg>${F_coin(null, 'spin')}<div class="flt-ct ${t.left <= 3 ? 'low' : ''}">${ic('clock')}<b id="flCt">${t.left}</b><small>s</small></div></div>
        ${K.card('Heads', 'ball', { act: 'fl_call', v: 'heads', sub: 'The ball side · press H', cls: 'tilt fl-tc l' })}${K.card('Tails', 'paddle', { act: 'fl_call', v: 'tails', sub: 'The paddle side · press T', cls: 'tilt fl-tc r' })}`;
    } else if (st === 'flip') {
      top = ['Umpire', `You called ${called}.`, 'The coin is in the air.'];
      mid = `<div class="flt-ringw">${F_coin(null, 'flip')}</div>`;
    } else if (st === 'choose') {
      top = [`${res}`, 'You won the toss.', 'Choose how to start.'];
      mid = `<div class="flt-ringw sm">${F_coin(t.res, 'reveal')}</div>`;
      bot = `<div class="flt-ch">${D.TOSS_CHOICES.map(([id, n, sub], i) => K.card(n, ['play', 'back', 'flag', 'swap'][i], { act: 'tossChoose', v: id, sub, cls: 'tilt fl-tc c', primary: i === 0 })).join('')}</div>`;
    } else if (st === 'lost') {
      top = [`${res}`, `${opp} won the toss.`, `${opp} chose to ${t.choice}.`];
      mid = `<div class="flt-ringw sm">${F_coin(t.res, 'reveal')}</div>`;
    } else {
      const you = F_youServe(), c = t.choice;
      const why = t.won ? ({ serve: 'You chose to serve.', receive: 'You chose to receive.', side: `You picked your side, so ${opp} serves first.`, defer: `You deferred, so ${opp} serves first.` }[c]) : `${opp} chose to ${c}.`;
      top = ['Ready', you ? 'You serve first.' : `${opp} serves first.`, why];
      mid = `<div class="flt-ringw sm">${F_coin(t.res, '')}</div>`;
      bot = `<div class="flt-sum"><div class="r"><small>Serves</small><b>${esc(you ? S.look.name : F_full(s.opp))}</b></div><i></i><div class="r"><small>Receives</small><b>${esc(you ? F_full(s.opp) : S.look.name)}</b></div><i></i><div class="r"><small>Arena</small><b>${ar.n}</b></div></div>
        <div class="flt-go">${K.btn('Start match', { k: 'pri', size: 'xl', icon: 'play', act: 'tossGo', primary: true })}</div>`;
    }
    return `<div class="flt s-${st}">
      ${F_leave('Leave', {})}
      <header class="flt-h"><small>${top[0]}</small><h1>${top[1]}</h1><p>${top[2]}</p></header>
      <div class="flt-m">${mid}</div>
      ${bot}
    </div>`;
  },
  after() { clearInterval(F_tt); if (S.toss.stage === 'call') F_tt = PB.every(1000, F_ttick); },
});
