// ROUTE B · Match: a TV broadcast. The real game frame full-bleed; a scoreboard bug, a lower-third shot bar and a stamina stat on the edges.
const F_GRADE = { PERFECT: ['perfect', 'star'], GOOD: ['good', 'check'], EARLY: ['bad', 'clock'], LATE: ['bad', 'clock'] };
const F_REFUEL = [['1', 'Sip', 10], ['2', 'Gel', 15], ['3', 'Snack', 25], ['4', 'Meal', 35]];

function F_names(side) {
  const s = S.session; if (side === 'you') return s.partner ? `${F_short('me')} / ${F_short(s.partner)}` : F_short('me');
  return s.oppPartner ? `${F_short(s.opp)} / ${F_short(s.oppPartner)}` : F_short(s.opp);
}
function F_serveMark() {
  const m = S.match, bits = S.session.format !== 'singles' ? 2 : 1;
  return S.settings.server === 'ball' ? `<span class="balls">${Array.from({ length: bits }, () => '<i></i>').join('')}</span>` : '<i class="sdot" aria-label="Serving"></i>';
}
function F_call() {
  const m = S.match, sv = m.srv === 'you' ? m.you : m.bot, rc = m.srv === 'you' ? m.bot : m.you, dbl = S.session.format !== 'singles';
  return dbl ? `${sv}, ${rc}, ${(m.you + m.bot) % 2 + 1}` : `${sv}, ${rc}`;
}
function F_tier(side, m, bo3) {
  const you = side === 'you', pts = you ? m.you : m.bot, srv = m.srv === side, gw = m.gw[you ? 0 : 1];
  return `<div class="fl-tier ${you ? 'me' : 'op'} ${srv ? 'srv' : ''}"><i class="notch"></i><span class="nm">${esc(F_names(side))}${srv ? F_serveMark() : ''}</span>${bo3 ? `<span class="gw" aria-label="Games won ${gw}">${[0, 1].map((k) => `<i class="${k < gw ? 'on' : ''}"></i>`).join('')}</span>` : ''}<b class="pt">${pts}</b></div>`;
}

PB.act('forfeit', () => { PB.openSheet('fl_forfeit'); return false; });

PB.screen('match', {
  title: 'Match', chrome: false, noBack: true, bg: null, cls: 'flm-scene',
  esc: () => PB.acts.pause(),
  keys: { j: ['shot', { v: 'drive' }], k: ['shot', { v: 'soft' }], l: ['shot', { v: 'lob' }], i: ['shot', { v: 'chop' }], a: ['atk'], shift: ['atk'], t: ['timeout'], 1: ['refuel', { v: '0' }], 2: ['refuel', { v: '1' }], 3: ['refuel', { v: '2' }], 4: ['refuel', { v: '3' }] },
  laws: [
    ['attention', 'The real match frame owns the screen. Every graphic hugs an edge and uses the broadcast vocabulary players already read: score bug top-left, lower third at the bottom.'],
    ['working', 'The score, games won, who is serving, the umpire\u2019s call and your stamina are all on screen, so nothing is held in the player\u2019s head mid-rally.'],
    ['doherty', 'Each key press answers at once: the frame cuts, the timing grade pops (PERFECT, GOOD, EARLY, LATE) and stamina ticks down.'],
    ['fitts', 'The four shot keys are 120 px tall tiles, centred at the bottom where the thumbs rest. Mouse players can click them too.'],
    ['active', 'No tutorial: a single line (Press J K L I to play shots) and the timing ring teach by doing.'],
    ['restorff', 'The only orange on screen is the live timing ring and the server notch, so the eye finds what matters right now.'],
    ['miller', 'Four shots, three tools (Attack, Timeout, Refuel) and one pause button. The bar never grows past what fits on one glance.'],
  ],
  render() {
    const m = S.match, s = S.session, bo3 = s.length === 3, lowSta = m.stam < 30;
    const hi = Math.max(m.you, m.bot), gp = !m.over && hi >= 10 && Math.abs(m.you - m.bot) >= 1 && hi - Math.min(m.you, m.bot) >= 1;
    const g = m.grade ? F_GRADE[m.grade] : null;
    const bn = m.over ? { who: m.gw[0] > m.gw[1] ? 'you' : 'bot', text: m.gw[0] > m.gw[1] ? 'Game, set, match' : 'Match to them' } : m.banner;
    const segs = Array.from({ length: 20 }, (_, i) => `<i class="${i < Math.round(m.stam / 5) ? 'on' : ''}"></i>`).join('');
    return `<div class="flm" data-rally="${m.rally}">
      <img class="flm-frame" key="${m.frame}" alt="" src="${PB.action(m.frame)}">
      <div class="flm-vig"></div>
      <div class="flm-bug">
        <div class="fl-tiers">${F_tier('you', m, bo3)}${F_tier('bot', m, bo3)}</div>
        <div class="meta"><span>Game ${m.game}</span><span>To 11, win by 2</span>${gp ? '<span class="gp">Game point</span>' : ''}${m.atk ? `<span class="atk">${ic('bolt')}Attack</span>` : ''}</div>
      </div>
      <div class="flm-live"><span class="lv"><i></i>Live</span><span class="ar">${D.ARENAS[F_arena()].n}</span><button class="btn ghost sm flm-pause" data-act="pause" aria-label="Pause"><span>${ic('pause')}Pause<kbd>Esc</kbd></span></button></div>
      ${bn ? `<div class="flm-ban ${bn.who} ${m.over ? 'fin' : ''}" key="${m.stats.shots}-${m.you}-${m.bot}"><small>${bn.who === 'you' ? 'Point to you' : 'Point to them'}</small><b>${esc(bn.text)}</b></div>` : ''}
      ${S.settings.subtitles && !m.over ? `<div class="flm-cap"><span>Score call</span><b>${F_call()}</b></div>` : ''}
      <div class="flm-bot">
        <div class="flm-sta ${lowSta ? 'low' : ''}"><div class="h"><small>Stamina</small><b>${m.stam}<em>%</em></b>${lowSta ? '<u>Low: refuel or take a timeout</u>' : ''}</div><div class="seg">${segs}</div>
          <div class="rf"><small>Refuel</small>${F_REFUEL.map(([k, n, v], i) => `<button class="rfb" data-act="refuel" data-v="${i}" aria-label="${n} plus ${v}"><kbd>${k}</kbd><span>+${v}</span></button>`).join('')}</div></div>
        <div class="flm-shots ${m.over ? 'off' : ''}">
          <div class="tp"><span class="hint">Press <kbd>J</kbd><kbd>K</kbd><kbd>L</kbd><kbd>I</kbd> to play shots</span>${g ? `<span class="grade ${g[0]}" key="${m.gk}">${ic(g[1])}<b>${m.grade}</b><em>${esc(m.last || '')}</em></span>` : '<span class="grade idle">Your ball is coming</span>'}</div>
          <div class="row"><div class="fl-ring" aria-hidden="true"><b></b><i></i><i class="b"></i></div>${D.SHOTS.map(([id, k, n, sub]) => `<button class="fl-sk" data-act="shot" data-v="${id}"><kbd>${k}</kbd><b>${n}</b><small>${sub}</small></button>`).join('')}</div>
        </div>
        <div class="flm-tools">
          <button class="fl-tl ${m.atk ? 'on' : ''}" data-act="atk" aria-pressed="${m.atk}"><span>${ic('bolt')}<b>Attack ${m.atk ? 'on' : 'off'}</b><small>Hit harder, spend more stamina</small></span><kbd>Shift</kbd></button>
          <button class="fl-tl" data-act="timeout" ${m.timeouts < 1 ? 'aria-disabled="true"' : ''}><span>${ic('clock')}<b>Timeout</b><small>${m.timeouts} left this game</small></span><kbd>T</kbd></button>
        </div>
      </div>
    </div>`;
  },
});

PB.sheet('pause', {
  kind: 'modal', cls: 'flpz',
  leave() { if (S.match) S.match.paused = false; },
  render() {
    const m = S.match, s = S.session;
    return `<div class="flpz-h"><small>Match paused</small><h3>Paused</h3><p>${esc(F_names('you'))} <b>${m.you}</b> : <b>${m.bot}</b> ${esc(F_names('bot'))}${s.length === 3 ? ` · Games ${m.gw[0]}–${m.gw[1]}` : ''}</p></div>
    <div class="flpz-b">
      <div class="keys"><small>Controls</small>${D.SHOTS.map(([id, k, n]) => `<span><kbd>${k}</kbd>${n}</span>`).join('')}<span><kbd>Shift</kbd>Attack</span><span><kbd>T</kbd>Timeout</span><span><kbd>1</kbd>–<kbd>4</kbd>Refuel</span><span><kbd>Esc</kbd>Pause</span></div>
      <div class="proto"><small>Prototype shortcuts</small><div>${K.btn('Skip to a win', { k: 'sec', size: 'sm', icon: 'skip', act: 'skipMatch' })}${K.btn('Skip to a loss', { k: 'sec', size: 'sm', icon: 'skip', act: 'loseMatch' })}</div></div>
    </div>
    <div class="mact flpz-a">${K.btn('Forfeit match', { k: 'danger', size: 'sm', icon: 'flag', act: 'forfeit' })}<span class="sp"></span>${K.btn('Resume', { k: 'pri', size: 'lg', icon: 'play', act: 'resume', primary: true })}</div>`;
  },
});
PB.sheet('fl_forfeit', {
  kind: 'modal', cls: 'flpz fz',
  leave() { if (S.match) S.match.paused = false; },
  render() {
    return `<h3>Forfeit this match?</h3><div class="mbody"><p>It counts as a loss${S.session?.ranked ? ' and your Level may drop' : ''}. You keep your Coins for playing.</p></div>
    <div class="mact flpz-a">${K.btn('Forfeit', { k: 'danger', size: 'sm', act: 'forfeitOk' })}<span class="sp"></span>${K.btn('Keep playing', { k: 'pri', size: 'lg', icon: 'play', act: 'resume', primary: true })}</div>`;
  },
});
