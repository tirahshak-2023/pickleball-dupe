// ROUTE B · Results: a broadcast "FINAL" card. Calm and premium: one light sweep, counting numbers, one clear next step.
function F_tip(r) {
  const st = r.stats, errs = st.errors, win = st.winners;
  if (r.win) return st.perfect >= 8 ? `${st.perfect} perfect timings: your timing is the reason you won. Keep pressing as the ring closes.` : `You hit ${win} winners. Look for the ball you can attack, then ${PB.touch ? 'hit it hard' : 'press Shift for a harder shot'}.`;
  if (errs > win) return `${errs} points were given away on errors. When you are stretched, ${PB.touch ? 'a soft shot' : 'K soft'} is the safest way to reset a rally.`;
  return `A ${st.best}-shot rally shows your consistency is there. Try ${PB.touch ? 'attacking' : 'a Shift attack on'} a short ball to finish points sooner.`;
}
function F_stat(label, val, icon, delay) {
  return `<div class="st" style="--d:${delay}ms">${ic(icon)}<b data-to="${val}">0</b><small>${label}</small></div>`;
}
PB.screen('results', {
  title: 'Final', chrome: false, noBack: true, wash: 'flsw', sharp: true, kind: 'wide',
  get arena() { return F_arena(); },
  esc: () => PB.acts.toRewards(),
  laws: [
    ['peakend', 'Results is the peak: a calm FINAL card, one light sweep and numbers that count up. It ends on a single clear next step, Continue.'],
    ['working', 'The Level change comes with its reason in plain words, and practice or friendly matches say outright that Level never changes.'],
    ['goal', 'The bar under the Level shows how far you are from the next rank, so even a small rise reads as progress toward something.'],
    ['miller', 'Four stats, two earnings and one Level card. Nothing else competes for attention.'],
    ['restorff', 'Continue is the only orange. Rematch is outlined, so there is never a doubt which button moves the player forward.'],
    ['doherty', 'The score is on screen instantly; counters take about a second, so nothing waits on animation to be readable.'],
  ],
  render() {
    const r = S.res, s = S.session, win = r.win, bo3 = s.length === 3, lv = PB.lv(), cur = PB.rankOf(r.after), nr = PB.nextRank(r.after), up = r.delta >= 0;
    const me = F_names('you') || F_short('me'), op = F_names('bot');
    const big = bo3 ? [r.gw[0], r.gw[1]] : [r.you, r.bot];
    const career = r.career;
    const lvPanel = career
      ? career.academy ? `<div class="flr-lv"><small>Academy match</small><p>${win ? 'A win in front of your coach.' : 'A loss, but your coach saw how you played.'} There is no prize money at the academy.</p></div>` : `<div class="flr-lv"><small>Career</small><div class="cr"><span><b>$${PB.fmt(career.prize)}</b><em>Prize money</em></span></div><p>${career.champion ? 'Champion. The winner’s prize is in your Career account.' : career.circuit ? (win ? 'Through to the next round. Prize money is paid when your tournament ends.' : 'You are out. Your prize money for the round you reached is paid.') : win ? 'You won the round. Prize money goes to your Career account.' : 'You lost the round, but prize money and Tour Points still count.'}</p></div>`
      : r.counts
        ? `<div class="flr-lv"><small>Level · ${F_fmtName(s.format)}</small><div class="num"><b id="flrN">${F_lv(r.before)}</b><span class="dl ${up ? 'up' : 'dn'}">${ic(up ? 'chart' : 'down')}${up ? '+' : '−'}${Math.abs(r.delta).toFixed(2)}</span></div>
            <div class="rk">${K.rank(r.after, 44)}<span><b>${cur.n}</b>${nr === cur ? '<small>Top rank</small>' : `<small>${(nr.min - r.after).toFixed(2)} to ${nr.n}</small>`}</span>${r.rankUp ? `<u>${ic('crown')}Rank up</u>` : ''}</div>
            ${K.bar(nr === cur ? 100 : PB.pct(r.after, cur.min, nr.min), { cls: 'thin', col: cur.col })}<p>${esc(r.reason)}</p></div>`
        : `<div class="flr-lv safe"><small>Level · ${F_fmtName(s.format)}</small><div class="num"><span class="sh">${ic('shield')}</span><b>${F_lv(r.after)}</b></div><div class="rk">${K.rank(r.after, 44)}<span><b>${cur.n}</b><small>Level unchanged</small></span></div><p>${esc(r.reason)}</p></div>`;
    return `<div class="flr ${win ? 'win' : 'loss'}">
      <div class="flr-tag"><b>Final</b><span>${F_kind(s)} · ${F_fmtName(s.format)} · ${F_lenName(s.length)} · ${D.ARENAS[F_arena()].n}</span></div>
      <div class="flr-ttl"><h1>${win ? 'Victory' : 'Defeat'}</h1><i class="sw"></i><p>${win ? `You beat ${esc(F_full(s.opp))}.` : `${esc(F_full(s.opp))} took this one. You can come back from it.`}</p></div>
      <div class="flr-score">
        <div class="row ${win ? 'w' : ''}"><span class="nm">${esc(me)}</span><b>${big[0]}</b></div>
        <div class="row ${win ? '' : 'w'}"><span class="nm">${esc(op)}</span><b>${big[1]}</b></div>
        ${bo3 ? `<div class="gm">${r.retired === 'me' ? 'Forfeited · ' : r.retired === 'them' ? 'Your opponent retired · ' : ''}Games won · last game ${r.you}–${r.bot}</div>` : `<div class="gm">${r.retired === 'me' ? 'Forfeited' : r.retired === 'them' ? 'Your opponent retired' : r.you > r.bot ? 'Won by ' + (r.you - r.bot) : 'Lost by ' + (r.bot - r.you)} · ${r.stats.shots} shots played</div>`}
      </div>
      <div class="flr-stats">${F_stat('Winners', r.stats.winners, 'target', 700)}${F_stat('Errors', r.stats.errors, 'x', 800)}${F_stat('Longest rally', r.stats.best, 'swap', 900)}${F_stat('Perfect timings', r.stats.perfect, 'star', 1000)}</div>
      <div class="flr-earn">${career ? career.academy ? `<span class="pts">${ic('user')}<b>Coach</b> was watching</span>` : `<span class="pts">${ic('briefcase')}<b>$${PB.fmt(career.prize)}</b> prize money</span><span class="pts" hidden><b> Tour Points</span>` : `<span>${K.coin('+' + r.coins)}</span><span class="pts">${ic('trophy')}<b>+${r.pts}</b> season points</span>`}${r.chest ? `<span class="pts">${ic('chest')}<b>${D.RARITY[r.chest].n}</b> chest</span>` : ''}</div>
      <p class="flr-tip">${ic('info')}<span><b>Coach note</b> ${esc(F_tip(r))}</span></p>
      <div class="flr-fig">${F_fig('me', { cls: 'f', pose: win ? 'cheer' : 'sad' })}</div>
      ${lvPanel}
      <div class="flr-act">${career ? '' : K.btn('Rematch', { k: 'sec', size: 'lg', icon: 'swap', act: 'rematch' })}${K.btn('Continue', { k: 'pri', size: 'lg', icon: 'next', act: 'toRewards', primary: true })}</div>
      ${F_legend([['Enter', 'Continue'], ['M', 'Sound']])}
    </div>`;
  },
  after() {
    const r = S.res;
    PB.sfx(r.win ? 'win' : 'bad');
    PB.$$('.flr-stats b[data-to]').forEach((b, i) => PB.after(700 + i * 100, () => PB.countUp(b, +b.dataset.to, 900)));
    const n = PB.$('#flrN'); if (n && r.counts) PB.after(900, () => PB.countUp(n, r.after, 1400, 2, r.before));
  },
});
