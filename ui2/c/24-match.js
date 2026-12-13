// ROUTE C · Match: broadcast-clean HUD over the real game frame. Scorebug top-left, four lit shot keys along the bottom.
// The HUD updates in place (no full re-render), so the frame never flickers while the rally runs.
let F_bk = '';
const F_GRADE = { PERFECT: ['star', 'Perfect', '#f2b84b'], GOOD: ['check', 'Good', '#27d3dc'], EARLY: ['back', 'Early', '#ff6b86'], LATE: ['next', 'Late', '#ff6b86'] };
const F_matchWon = () => { const m = S.match; return m.gw[0] > m.gw[1] || (S.session.length === 11 && m.you > m.bot); };

function F_hud(hit) {
  const m = S.match, s = S.session, bo3 = s.length === 3, dbl = s.format !== 'singles', set = S.settings;
  const you = m.srv === 'you';
  const sv = (on) => !on ? '<i class="sv"></i>' : set.server === 'ball' ? `<i class="sv ball">${ic('ball')}<em>${dbl ? (m.you + m.bot) % 2 + 1 : 1}</em></i>` : '<i class="sv on"></i>';
  const pips = (n) => bo3 ? `<span class="gw" aria-label="${n} games won">${[0, 1].map((i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>` : '';
  const row = (id, side, pts, gw) => `<div class="row ${side}">${sv(m.srv === (side === 'you' ? 'you' : 'bot'))}<span class="nm">${esc(id === 'me' ? S.look.name : F_first(id))}${dbl ? `<small> &amp; ${esc(F_first(side === 'you' ? s.partner : F_oppPartner(s.opp)))}</small>` : ''}</span>${pips(gw)}<b class="pt">${pts}</b></div>`;
  const call = set.subtitles ? `<div class="call">${ic('volume')}<span>Score call: <b>${(you ? [m.you, m.bot] : [m.bot, m.you]).concat(dbl ? [(m.you + m.bot) % 2 + 1] : []).join(', ')}</b></span></div>` : '';
  const id = `${m.gk}|${m.game}|${m.you}|${m.bot}|${m.over ? 1 : 0}`;
  const fresh = id !== F_bk; F_bk = id;
  let ban = '';
  if (m.over) ban = { who: F_matchWon() ? 'you' : 'bot', text: F_matchWon() ? 'Match to you' : 'Match to them' };
  else if (m.banner) ban = m.banner;
  const gr = m.grade ? F_GRADE[m.grade] : null;
  const keys = D.SHOTS.map(([v, k, n, sub]) => `<button class="k ${hit === v ? 'hit' : ''} ${m.last && m.last.replace('Power ', '') === n ? 'last' : ''}" data-act="fl_shot" data-v="${v}" aria-label="${n}, key ${k}"><b>${k}</b><span><strong>${n}</strong><small>${sub}</small></span></button>`);
  const stamCol = m.stam < 25 ? '#ff4d6d' : m.stam < 55 ? '#f2b84b' : 'var(--teal)';
  return `
    <div class="flm-bug"><div class="meta">${bo3 ? `Game ${m.game} of 3 · first to 11` : 'One game · first to 11'}<em>${F_kind(s)}</em></div>
      ${row('me', 'you', m.you, m.gw[0])}${row(s.opp, 'opp', m.bot, m.gw[1])}</div>
    ${call}
    ${ban ? `<div class="flm-ban ${ban.who === 'you' ? 'you' : 'opp'} ${fresh ? 'in' : ''}"><b>${ban.text}</b></div>` : ''}
    <div class="flm-tr">${K.btn(`Timeout · ${m.timeouts}`, { k: 'ghost', size: 'sm', icon: 'clock', act: 'fl_timeout', cls: 'to' })}<button class="ibtn flm-pause" data-act="pause" aria-label="Pause (Esc)">${ic('pause')}</button></div>
    <div class="flm-bl">
      <div class="stam" style="--sc:${stamCol}">${ic('bolt')}<div class="bar thin"><i style="width:${m.stam}%"></i></div><b>${Math.round(m.stam)}</b></div>
      ${m.stam < 70 ? `<div class="fuel"><small>Refuel</small>${[1, 2, 3, 4].map((n) => `<button data-act="fl_refuel" data-v="${n - 1}" aria-label="Refuel ${n}">${n}</button>`).join('')}</div>` : ''}
      <button class="atk ${m.atk ? 'on' : ''}" data-act="fl_atk" aria-pressed="${m.atk}">${ic('bolt')}<span>Attack<small>${m.atk ? 'On · costs more stamina' : 'Off · press A'}</small></span></button>
    </div>
    <div class="flm-gr">${gr ? `<div class="g" style="--gc:${gr[2]}">${ic(gr[0])}<b>${gr[1]}</b><small>${esc(m.last || '')}</small></div>` : `<div class="hint">Press <span class="kc">J</span><span class="kc">K</span><span class="kc">L</span><span class="kc">I</span> to hit</div>`}<i class="ring"><u></u></i></div>
    <div class="flm-keys"><div class="kg">${keys[0]}${keys[1]}</div><div class="kg">${keys[2]}${keys[3]}</div></div>`;
}
function F_mupdate(hit) {
  const m = S.match; if (!m) return;
  const h = PB.$('#flHud'); if (h) h.innerHTML = F_hud(hit);
  const f = PB.$('#flFrame'); const u = PB.action(m.frame); if (f && f.getAttribute('src') !== u) f.src = u;
}
PB.act('fl_shot', ({ v }) => { PB.acts.shot({ v }); F_mupdate(v); return false; });
PB.act('fl_atk', () => { if (S.match.paused || S.match.over) return false; PB.acts.atk(); F_mupdate(); return false; });
PB.act('fl_timeout', () => { if (S.match.paused || S.match.over) return false; PB.acts.timeout(); F_mupdate(); return false; });
PB.act('fl_refuel', ({ v }) => { if (S.match.paused || S.match.over) return false; PB.acts.refuel({ v }); F_mupdate(); return false; });
PB.act('fl_forfeit', () => { PB.openSheet('fl_forfeit'); return false; });

PB.screen('match', {
  title: 'Match', chrome: false, noBack: true, bg: null, photo: false,
  esc() { PB.acts.pause(); },
  keys: { j: ['fl_shot', { v: 'drive' }], k: ['fl_shot', { v: 'soft' }], l: ['fl_shot', { v: 'lob' }], i: ['fl_shot', { v: 'chop' }], a: ['fl_atk'], shift: ['fl_atk'], t: ['fl_timeout'], p: ['pause'], 1: ['fl_refuel', { v: '0' }], 2: ['fl_refuel', { v: '1' }], 3: ['fl_refuel', { v: '2' }], 4: ['fl_refuel', { v: '3' }] },
  laws: [
    ['attention', 'The real frame fills the screen and the HUD stays on the edges. Score is top-left, shots are along the bottom: nothing sits on the rally.'],
    ['working', 'The score, the umpire call, the server dot and the last grade are always on screen, so no one has to count points in their head.'],
    ['fitts', 'The four shot keys are large, lit and in one row (two per corner on a phone). Attack and Timeout are small and kept off the shot bar so they are not hit by mistake.'],
    ['doherty', 'Every key press lights the key and updates the grade in the same frame. The HUD changes in place, so nothing flickers.'],
    ['chunking', 'Four zones: score (top-left), match controls (top-right), body (bottom-left), shots (bottom). Refuel keys appear only when stamina is low.'],
    ['restorff', 'Only the key you just pressed and the PERFECT grade glow brightly; the rest of the HUD stays calm glass.'],
  ],
  render() {
    const m = S.match; F_bk = '';
    return `<div class="flm" data-paused="${m.paused}">
      <img id="flFrame" class="flm-frame" alt="" src="${PB.action(m.frame)}"><i class="flm-vig"></i>
      <div id="flHud">${F_hud()}</div>
    </div>`;
  },
});

// ---- pause ---------------------------------------------------------------------------------------------------
PB.sheet('pause', {
  kind: 'modal', cls: 'flm-modal',
  leave() { if (S.match) S.match.paused = false; },
  render() {
    return `<h3>Paused</h3><div class="mbody flp-body">
      <div class="keys">${D.SHOTS.map(([, k, n, sub]) => `<span><b>${k}</b><strong>${n}</strong><small>${sub}</small></span>`).join('')}</div>
      <p class="more"><span class="kc">A</span> or <span class="kc">Shift</span> attack <i></i> <span class="kc">T</span> timeout <i></i> <span class="kc">1</span>–<span class="kc">4</span> refuel <i></i> <span class="kc">Esc</span> pause</p>
      <div class="go">${K.btn('Resume', { k: 'pri', size: 'lg', icon: 'play', act: 'resume', primary: true })}</div>
      <div class="foot"><div class="proto"><small>Prototype shortcuts</small>${K.btn('Skip to a win', { k: 'ghost', size: 'sm', act: 'skipMatch' })}${K.btn('Skip to a loss', { k: 'ghost', size: 'sm', act: 'loseMatch' })}</div>${K.btn('Forfeit', { k: 'danger', size: 'sm', icon: 'flag', act: 'fl_forfeit' })}</div>
    </div>`;
  },
});
PB.sheet('fl_forfeit', {
  kind: 'modal', cls: 'flm-fo',
  leave() { if (S.match) S.match.paused = false; },
  render() {
    return `<h3>Forfeit this match?</h3><div class="mbody"><p>It counts as a loss${S.session?.ranked ? ' and your Level may drop' : ''}.</p></div>
      <div class="mact">${K.btn('Forfeit', { k: 'danger', size: 'sm', act: 'forfeitOk' })}${K.btn('Keep playing', { k: 'pri', size: 'lg', act: 'resume', primary: true })}</div>`;
  },
});
