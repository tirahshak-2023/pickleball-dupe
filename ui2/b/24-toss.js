// ROUTE B · Toss: the umpire's coin toss as a TV graphic. Stages (S.toss.stage): call, flip, choose, lost, ready.
let F_tt = null;
const F_CHI = { serve: 'ball', receive: 'target', side: 'sun', defer: 'swap' };

// The animation must never decide: settle the result when the call is made, then play the flip toward it.
PB.acts.tossCall = ({ v }) => {
  const t = S.toss; if (!t || t.stage !== 'call') return false;
  t.call = v; t.res = PB.pick(['heads', 'tails']); t.won = t.res === v; t.stage = 'flip'; PB.sfx('flip');
  PB.after(1800, () => {
    t.stage = t.won ? 'choose' : 'lost';
    if (!t.won) { t.choice = PB.pick(['serve', 'receive']); PB.after(2600, () => { if (PB.cur === 'toss') { t.stage = 'ready'; PB.refresh(); } }); }
    PB.refresh();
  });
};
const F_youServe = (t) => (t.won ? t.choice === 'serve' : t.choice === 'receive');
function F_tossSummary(t) {
  const o = F_short(S.session.opp), c = t.choice;
  if (t.won) return { head: c === 'serve' ? 'You serve first' : c === 'receive' ? `${o} serves first` : c === 'side' ? 'You pick the side' : `${o} chooses`, line: c === 'serve' ? 'You won the toss and took the ball.' : c === 'receive' ? 'You won the toss and chose to receive.' : c === 'side' ? `You took the better side. ${o} serves first.` : `You deferred the choice. ${o} takes the ball and serves first.` };
  return { head: c === 'serve' ? `${o} serves first` : 'You serve first', line: `${o} won the toss and chose to ${c === 'serve' ? 'serve' : 'receive'}.` };
}
function F_court(t) {
  const you = F_youServe(t), sx = you ? 78 : 522;
  return `<svg class="flt-court" viewBox="0 0 600 300" role="img" aria-label="${you ? 'You serve from the left end' : 'They serve from the right end'}">
    <rect x="30" y="30" width="270" height="240" fill="rgba(53,214,255,.2)"/><rect x="300" y="30" width="270" height="240" fill="rgba(255,194,71,.18)"/>
    <g fill="none" stroke="#fff" stroke-width="3" opacity=".9"><rect x="30" y="30" width="540" height="240"/><path d="M214 30v240M386 30v240M30 150h184M386 150h184"/></g>
    <path d="M300 14v272" stroke="#fff" stroke-width="5" stroke-dasharray="4 5"/>
    <text x="165" y="296" text-anchor="middle" class="t cy">${esc(F_short('me'))}</text><text x="435" y="296" text-anchor="middle" class="t gd">${esc(F_short(S.session.opp))}</text>
    <g transform="translate(${sx} 108)"><circle r="26" fill="none" stroke="var(--pri)" stroke-width="4"><animate attributeName="r" values="22;38;22" dur="1.6s" repeatCount="indefinite"/><animate attributeName="opacity" values="1;.1;1" dur="1.6s" repeatCount="indefinite"/></circle><circle r="15" fill="#d9f23a"/><path d="M-9 -3a10 10 0 0 1 8 -7M9 3a10 10 0 0 1 -8 7" stroke="#6b7a05" stroke-width="2" fill="none"/></g>
    <text x="${sx}" y="170" text-anchor="middle" class="t sv">SERVES</text></svg>`;
}
const F_coin = (res) => `<div class="fl-coin"><div class="fl-cf f"><b>H</b><small>Heads</small></div><div class="fl-cf b"><b>T</b><small>Tails</small></div></div>`;

PB.screen('toss', {
  title: 'Coin toss', chrome: false, wash: 'fltw', sharp: true, kind: 'wide',
  get arena() { return F_arena(); },
  laws: [
    ['aesthetic', 'The umpire, the spinning coin and a ten-second ring make a rules step feel like a TV moment instead of a dialog box.'],
    ['doherty', 'The coin reacts the instant you call; the flip is 1.7 seconds, the result wipes in, and the next stage follows with no waiting screen.'],
    ['hicks', 'The call is two buttons. The choice after winning is four, with Serve already highlighted as the default.'],
    ['tesler', 'If you do nothing, the ring runs out and the system calls Heads for you. Complexity (and a slow player) is absorbed by the default.'],
    ['working', 'The ready summary shows who serves and from which end in a diagram, so nothing about the toss has to be remembered during play.'],
    ['restorff', 'In each stage only one control is orange: Heads, Serve, then Start match.'],
  ],
  render() {
    const t = S.toss, s = S.session, st = t.stage, o = F_short(s.opp), dbl = s.format !== 'singles';
    const res = t.res, end = res === 'tails' ? '1980deg' : '1800deg', rest = res === 'tails' ? 180 : 0;
    const ump = { call: 'Player, call it in the air.', flip: `Coin is in the air.${t.call ? ` You called ${t.call}.` : ''}`, choose: 'You won the toss. Your choice.', lost: `${o} won the toss.${t.choice ? ` ${o} chooses to ${t.choice}.` : ''}`, ready: 'Play begins on your signal.' }[st];
    const head = res ? `<div class="flt-res"><div class="flt-coin sm" style="--rest:${rest}deg">${F_coin()}</div><div><small>${t.won ? 'You called ' + t.call + ' · you win the toss' : 'You called ' + t.call + ' · ' + o + ' wins the toss'}</small><h1>${res}</h1></div></div>` : '';
    let main = '';
    if (st === 'call' || st === 'flip') {
      main = `<div class="flt-stage"><div class="flt-coin ${st}" style="--end:${end}">${F_coin()}</div><i class="flt-sh"></i>
        ${st === 'call' ? `<svg class="flt-ring" viewBox="0 0 400 400"><circle cx="200" cy="200" r="178" class="bg"/><circle id="fltR" cx="200" cy="200" r="178" class="fg" style="stroke-dashoffset:${(1 - t.left / 10) * 1118}"/></svg><div class="flt-n"><b id="fltN">${t.left}</b><span>seconds to call</span></div>` : ''}</div>`;
    } else if (st === 'choose') {
      main = `${head}<div class="flt-ch">${D.TOSS_CHOICES.map(([id, l, sub], i) => `<button class="btn ${i === 0 ? 'pri' : 'sec'} flt-card" ${i === 0 ? 'data-primary' : ''} data-act="tossChoose" data-v="${id}"><span>${ic(F_CHI[id])}<b>${l}</b><em>${sub}</em>${i === 0 ? '<u>Recommended</u>' : ''}</span></button>`).join('')}</div>`;
    } else if (st === 'lost') {
      main = `${head}<div class="flt-think"><small>${esc(o)} is choosing</small><div class="dots"><i></i><i></i><i></i></div><h2><span>${esc(o)} chooses to ${t.choice}</span></h2></div>`;
    } else {
      const sm = F_tossSummary(t);
      main = `${head}<div class="flt-ready"><div class="tx"><small>Ready</small><h2>${sm.head}</h2><p>${sm.line}</p><ul><li>${ic('flag')}<span>${F_kind(s)} · ${F_fmtName(s.format)} · ${F_lenName(s.length)}</span></li><li>${ic('pin')}<span>${D.ARENAS[F_arena()].n}</span></li>${t.choice === 'side' ? `<li>${ic('sun')}<span>You chose the end with the sun behind you.</span></li>` : ''}</ul></div>${F_court(t)}</div>`;
    }
    const acts = st === 'call' ? `<div class="flt-act">${K.btn('Tails', { k: 'sec', size: 'lg', act: 'tossCall', v: 'tails' })}${K.btn('Heads', { k: 'pri', size: 'lg', act: 'tossCall', v: 'heads', primary: true })}</div>`
      : st === 'ready' ? `<div class="flt-act">${K.btn('Start match', { k: 'pri', size: 'lg', icon: 'play', act: 'tossGo', primary: true })}</div>` : '';
    return `<div class="flt s-${st}">
      ${F_top('Coin toss', 'Umpire')}
      <div class="flt-names"><b>${esc(F_short('me'))}</b><i>vs</i><b>${esc(o)}</b></div>
      ${main}
      <div class="flt-ump"><span class="ico">${ic('flag')}</span><span><small>Umpire</small><b>${ump}</b>${st === 'call' && dbl ? '<em>Doubles: either partner may call.</em>' : ''}</span></div>
      ${acts}
      ${F_legend(st === 'call' ? [['Enter', 'Heads'], ['M', 'Sound']] : [['Enter', 'Select'], ['M', 'Sound']])}
    </div>`;
  },
  after() {
    const t = S.toss; if (F_tt) clearInterval(F_tt);
    if (t.stage !== 'call') return;
    F_tt = PB.every(1000, () => {
      if (PB.cur !== 'toss' || t.stage !== 'call') return;
      t.left = Math.max(0, t.left - 1);
      const n = PB.$('#fltN'); if (n) n.textContent = t.left;
      const r = PB.$('#fltR'); if (r) r.style.strokeDashoffset = (1 - t.left / 10) * 1118;
      if (t.left <= 0) { PB.acts.tossCall({ v: 'heads' }); PB.refresh(); }
    });
  },
  leave() { if (F_tt) clearInterval(F_tt); },
});
