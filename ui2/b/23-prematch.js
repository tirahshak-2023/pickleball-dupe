// ROUTE B · Search and Versus: the two broadcast "waiting" moments before the toss.
const F_hash = (s) => [...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0);
const F_mmss = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;

// ---- SEARCH ------------------------------------------------------------------------------------------
// The real matchmaker (or room) reports through PB.onGame('online-status'); when a match is made the game takes over.
function F_searchCopy() {
  const s = S.session, q = S.search || {};
  if (q.how === 'host') return { over: q.code ? `Room ${q.code}` : 'Private room', h: q.code ? 'Room is open' : 'Opening a room', line: q.status };
  if (q.how === 'join') return { over: `Room ${S.prefs.room}`, h: 'Joining the room', line: q.status };
  return { over: s.ranked ? 'Ranked match' : 'Online match', h: 'Finding a match', line: q.status };
}
PB.act('fl_bot', () => {
  G.online.cancel(); PB.hist = PB.hist.filter((h) => h[0] !== 'search');
  PB.toVersus({ kind: 'quick', ladder: S.session?.format === 'singles' ? 'singles' : 'doubles', format: PB.formatOf(11), botLevel: PB.lv(), botStyle: 'allround' }, { direct: true });
  PB.toast('Playing a bot. It counts as Quick Play'); return false;
});
PB.act('fl_copy', () => { try { navigator.clipboard.writeText(S.search.code); PB.toast(`Copied ${esc(S.search.code)}`); } catch (e) { PB.toast('Copy blocked: read the code out instead', 'bad'); } return false; });

PB.screen('search', {
  title: 'Searching', chrome: false, wash: 'flsw', sharp: true,
  get arena() { return PB.arenaIdx(); },
  leave() { if (!S.search?.matched) G.online.cancel(); },
  esc() { PB.acts.cancelSearch(); },
  laws: [
    ['zeigarnik', 'The clock counts up, so waiting reads as progress, not a frozen screen.'],
    ['working', 'It says exactly what the matchmaker is doing, in its own words.'],
    ['postel', 'You can leave any time: Esc or Cancel goes back, and a bot match is always one press away.'],
  ],
  render() {
    const s = S.session, se = S.search, lv = PB.lv(), c = F_searchCopy();
    return `<div class="fls">
      ${F_top('Search', c.over)}
      <div class="fls-l">
        <small class="fls-ov">${esc(c.over)} · ${F_fmtName(s.format)}</small>
        <h1 id="flsH">${c.h}</h1>
        <div class="fls-clock"><b id="flsT">${F_mmss(se.t)}</b><span>${ic('clock')}Elapsed</span></div>
        ${se.code ? `<div class="fl-code"><small>Your room code</small><b>${esc(se.code)}</b>${K.btn('Copy code', { k: 'sec', size: 'sm', icon: 'copy', act: 'fl_copy' })}</div>` : ''}
        <p class="fls-line" id="flsS">${esc(c.line || '')}</p>
        <div class="fls-me"><span class="avc">${PB.face('me')}</span><span><b>${esc(S.look.name)}</b><small>${PB.rankOf(lv).n} · Level ${F_lv(lv)}</small></span></div>
      </div>
      <div class="fls-cards">${[0, 1, 2].map((i) => `<div class="fls-card ${i === 1 ? 'mid' : ''}" style="--i:${i}"><div class="in"><span class="q">?</span></div><div class="nm"><b>?</b><small>${i === 1 ? `Near Level ${F_lv(lv)}` : ''}</small></div></div>`).join('')}</div>
      <div class="fls-act2">${K.btn('Cancel', { k: 'ghost', size: 'lg', icon: 'x', act: 'cancelSearch' })}${se.how === 'host' ? '' : `<button class="btn sec lg fls-bot" data-act="fl_bot"><span>${ic('ball')}Play a bot instead<small>Counts as Quick Play</small></span></button>`}</div>
      ${F_legend([['Esc', 'Cancel'], ['M', 'Sound']])}
    </div>`;
  },
  after() {
    const se = S.search;
    PB.every(1000, () => { if (PB.cur !== 'search') return; se.t++; const t = PB.$('#flsT'); if (t) t.textContent = F_mmss(se.t); });
  },
});

// ---- VERSUS ------------------------------------------------------------------------------------------------
function F_pipsRow(eff, raw, col) {
  return `<span class="pips ${col}">${[1, 2, 3, 4].map((n) => `<i class="${n <= eff ? 'on' : n <= raw ? 'cap' : ''}"></i>`).join('')}</span>`;
}
function F_side(id, cls, partner) {
  const s = S.session, lv = id === 'me' ? PB.lv() : s.oppLevel, rk = PB.rankOf(lv), crew = F_crewOf(id), crewName = id === 'me' ? (S.crew.member ? D.CREW.name : '') : (D.CREW.members.some((m) => m.id === id) ? D.CREW.name : (D.RV[id]?.crewName || ''));
  return `<div class="flv-lt ${cls}">
    <div class="rk">${K.rank(lv, 92)}</div>
    <div class="tx"><small>${id === 'me' ? 'You' : (D.RV[id] ? esc(D.RV[id].from) : '')}</small><h2>${esc(F_full(id))}</h2><p><b>${rk.n}</b> · Level ${F_lv(lv)}</p>
      <div class="tags">${crew ? `<span class="crew">${esc(crew)}</span>` : ''}<em>${esc(crewName)}</em>${partner ? `<span class="pt"><span class="avc">${PB.face(partner)}</span>with ${esc(F_short(partner))}</span>` : ''}</div></div>
  </div>`;
}
PB.screen('vs', {
  title: 'Versus', chrome: false, wash: 'flat',
  get arena() { return F_arena(); },
  kind: 'wide',
  enter() { F_resolve(); },
  laws: [
    ['aesthetic', 'A broadcast versus card turns a loading beat into a moment of anticipation: two athletes, two lower thirds, one arena.'],
    ['working', 'Everything you need is on the card: both names, Levels, ranks, crews, partners, the venue and the match type. Nothing to remember into the toss.'],
    ['similarity', 'Both sides use the identical lower-third, in cyan for you and gold for them, so comparing is a glance, not a read.'],
    ['fitts', 'It advances on its own after a few seconds, and Continue (or Enter) skips it from the same bottom-right spot as every other primary button.'],
    ['mental', 'Gear tiers are compared with pips and capped by the arena, with a plain note that this keeps matches fair.'],
  ],
  render() {
    const s = S.session, ai = F_arena(), A = D.ARENAS[ai], gm = F_gear('me'), cap = F_tierCap(ai);
    const dbl = s.format !== 'singles';
    return `<div class="flv">
      <div class="flv-me"></div><div class="flv-op"></div>
      ${dbl ? `<div class="flv-f ptl">${PB.body(s.partner, '', { pose: 'ready' })}</div><div class="flv-f ptr">${PB.body(s.oppPartner, 'flip', { pose: 'ready' })}</div>` : ''}
      <div class="flv-f l"><i class="fl-pool"></i>${PB.body('me', '', { pose: 'ready' })}</div>
      <div class="flv-f r"><i class="fl-pool gold"></i>${PB.body(s.opp, 'flip', { pose: 'ready' })}</div>
      <div class="flv-vs"><b>VS</b></div>
      <div class="flv-type"><b>${F_kind(s)}</b><span>${F_fmtName(s.format)} · ${F_lenName(s.length)}</span></div>
      <div class="flv-arena"><span class="th" style="background-image:url(${PB.arena(ai, 'court')})"></span><span><small>Arena</small><b>${A.n}</b></span></div>
      ${F_side('me', 'l', dbl ? s.partner : null)}${F_side(s.opp, 'r', dbl ? s.oppPartner : null)}
      <div class="flv-gear"><h4>Your gear</h4>${gm.map(([l, e, r]) => `<div class="row">${F_pipsRow(e, r, 'cy')}<b>${l}</b></div>`).join('')}<p>This arena counts gear up to tier ${cap}, so matches stay fair.</p></div>
      <div class="flv-act"><span class="flv-cd">Starting in <b id="flvC">6</b></span><button class="btn pri lg" data-act="vsGo" data-primary><span>Continue${ic('next')}</span><i class="tm"></i></button></div>
      ${F_top('Versus', F_kind(s))}
      ${F_legend([['Enter', 'Continue'], ['Esc', 'Back'], ['M', 'Sound']])}
    </div>`;
  },
  after() {
    let n = 6;
    PB.every(1000, () => { n--; const c = PB.$('#flvC'); if (c) c.textContent = Math.max(0, n); });
    PB.after(6200, () => { if (PB.cur === 'vs') PB.acts.vsGo(); });
  },
});
