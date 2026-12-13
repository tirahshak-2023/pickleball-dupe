// ROUTE C · Season: one horizontal tier track that opens centred on your tier. Tier rewards pay out the moment a tier is reached.
M_.tileReward = (r) => {
  if (r.ch) return { art: K.chest(r.ch), txt: `${K.tierName(r.ch)} chest`, sub: r.item ? `+ ${esc(D.GBY[r.item].name)}` : '', tc: K.tierCol(r.ch) };
  return { art: `<span class="mt-coinbig"><i class="coin-i"></i></span>`, txt: `${r.c} Coins`, sub: '', tc: '#f2b84b' };
};
PB.act('mtrack', ({ v }) => { const tr = PB.$('.mt-track'); if (tr) tr.scrollBy({ left: +v * 680, behavior: 'smooth' }); return false; });

PB.screen('season', {
  title: 'Season', cls: 'mt-season',
  laws: [
    ['goal', 'The bar above the track shows how many points are left to the next tier, and the next reward is named beside it: you can see the goal getting closer.'],
    ['restorff', 'Earned tiers carry a teal tick, chests get a taller, tier-coloured frame, and everything locked stays flat and dim.'],
    ['miller', 'The track is 30 tiles but only about nine are on screen at once, and it opens centred on your tier so you never hunt for it.'],
    ['working', 'The bottom bar names the tile you picked, its reward and its state, so you never have to remember what tier 10 gave.'],
    ['proximity', 'Each tile keeps its number, reward and state in one stack, with a line through the middle that joins them like a path.'],
    ['occam', 'It is a free track only: one row of rewards, nothing to claim by hand.'],
  ],
  render() {
    const tier = PB.tierOf(), nextT = Math.min(30, tier + 1), need = D.tierNeed(tier), nn = D.tierNeed(nextT), have = S.points;
        let sel = +S.mt.sel.season || 0;
    if (!sel) sel = nextT;
    S.mt.sel.season = String(sel);
    const pr = tier >= 30 ? 100 : PB.pct(have, need, nn), nextRew = D.TRACK[nextT - 1], nr = M_.tileReward(nextRew);
    const tiles = D.TRACK.map((r) => {
      const t = r.t, claimed = t <= tier, can = false, locked = t > tier, rw = M_.tileReward(r);
      const cls = [claimed ? 'claimed' : '', can ? 'can' : '', locked ? 'locked' : '', t === nextT && tier < 30 ? 'next' : '', t === tier ? 'cur' : '', r.ch ? 'big' : '', t === sel ? 'on' : ''].join(' ');
      const st = claimed ? `${ic('check')}Earned` : t === nextT ? `${nn - have} pts` : `${ic('lock')}Locked`;
      return `<button class="mt-tt ${cls}" style="--tc:${rw.tc};--pg:${t === nextT ? pr : t <= tier ? 100 : 0}%" data-act="msel" data-k="season" data-v="${t}" aria-label="Tier ${t}, ${rw.txt}, ${claimed ? 'earned' : 'locked'}">
        <i class="ln"></i><span class="nd"><b>${t}</b></span><span class="rw"><span class="art">${rw.art}</span><strong>${rw.txt}</strong>${rw.sub ? `<small>${rw.sub}</small>` : ''}</span><span class="ts">${st}</span></button>`;
    }).join('');
    const r = D.TRACK[sel - 1], rw = M_.tileReward(r), sv = S.seasonView || {};
    const stTxt = sel <= tier ? '<span class="good">Earned: it went straight to you.</span>' : sel === nextT ? `${nn - have} more points to unlock.` : `Reach tier ${sel} to unlock.`;
    const left = `<span class="mt-bsw" style="--tc:${rw.tc}">${rw.art}</span><div class="mt-bt"><b>Tier ${sel} · ${rw.txt}</b><span>${rw.sub ? rw.sub + ' · ' : ''}${stTxt}</span></div>`;
    const btn = K.btn('Play a match', { k: 'pri', size: 'lg', icon: 'play', act: 'hubMode', v: 'quick', primary: true });
    return `<div class="mt-pg sea">
      ${M_.head(`Season ${sv.index || 1}`, 'Free track · 30 tiers', `${sv.daysLeft ? `<span class="mt-sub">Ends in ${sv.daysLeft} day${sv.daysLeft === 1 ? '' : 's'}</span>` : ''}${K.btn('Back', { k: 'ghost', size: 'sm', icon: 'back', back: true })}`)}
      <div class="mt-prog"><div class="tn"><small>Your tier</small><b>${tier}</b></div>
        <div class="pb">${K.bar(pr, { cls: 'big', label: tier >= 30 ? 'Season complete' : `${have} / ${nn} pts · ${nn - have} to tier ${nextT}` })}<span>Next reward: <b>${nr.txt}</b> at tier ${nextT}</span></div></div>
      <div class="mt-main tr"><button class="mt-tn" data-act="mtrack" data-v="-1" aria-label="Scroll back">${ic('back')}</button><div class="mt-track scroll-keep" role="list">${tiles}</div><button class="mt-tn" data-act="mtrack" data-v="1" aria-label="Scroll forward">${ic('next')}</button></div>
      ${M_.bar(left, btn)}
    </div>`;
  },
  after(el) {
    const tr = PB.$('.mt-track', el); if (!tr) return;
    if (el.classList.contains('fresh')) { const on = PB.$('.mt-tt.on', tr) || PB.$('.mt-tt.cur', tr); if (on) tr.scrollLeft = on.offsetLeft - tr.clientWidth / 2 + on.offsetWidth / 2; }
    tr.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { tr.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  },
});
