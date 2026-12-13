// ROUTE C · Profile: rank hex and progress on top, then one tab at a time: Levels / Ranks / Arenas. No characters, no photos.
M_.levelCard = (id, label, lv) => {
  const r = PB.rankOf(lv), nx = PB.nextRank(lv), top = nx === r, cur = S.prefs.format === id;
  return `<div class="mt-lc ${cur ? 'cur' : ''}" style="--rc:${r.col}">${cur ? '<em>Your match type</em>' : ''}<small>${label}</small><b class="n">${lv.toFixed(2)}</b>
    <span class="rk">${K.rank(lv, 54)}<strong>${r.n}</strong></span>
    ${K.bar(top ? 100 : PB.pct(lv, r.min, nx.min), { cls: 'thin', col: r.col })}<span class="nx">${top ? 'Top rank reached' : `${(nx.min - lv).toFixed(2)} to ${nx.n}`}</span></div>`;
};

PB.screen('profile', {
  title: 'Profile', nav: 'profile',
  laws: [
    ['chunking', 'One summary strip, then three tabs: Levels, Ranks, Arenas. Each tab has one job and fits on the screen.'],
    ['goal', 'The bar under your rank always shows how far the next rank is, and the bottom bar names what it unlocks.'],
    ['similarity', 'Rank hexes use one shape and one colour per rank everywhere: here, in the top bar, on results and in crew cards.'],
    ['proximity', 'The three Levels sit side by side as three equal cards, so singles, doubles and mixed are easy to compare.'],
    ['restorff', 'Only the match type you play most carries a teal tag; the arena you are in now is the only outlined tile.'],
    ['occam', 'No avatar or photo is needed to say who you are: a hex, a name and a Level are enough.'],
  ],
  render() {
    const T = PB.tab('profile', 'levels'), lv = PB.lv(), r = PB.rankOf(lv), nx = PB.nextRank(lv), top = nx === r;
    const tabs = K.tabs([['levels', 'Levels'], ['ranks', 'Ranks'], ['arenas', 'Arenas']], T);
    const ai = PB.arenaIdx(), nextAr = D.ARENAS[Math.min(7, ai + 1)];
    let body;
    if (T === 'levels') {
      body = `<div class="mt-lcs mt-in">${D.FORMATS.map(([id, l]) => M_.levelCard(id, l, S.lv[id])).join('')}</div>
        ${M_.note('shield', '<b>Reliability: settled.</b> After 20 ranked matches your Level moves in small steps, so one bad day does not drop you a rank.', 'mt-rel')}`;
    } else if (T === 'ranks') {
      const here = PB.rankIdx(lv);
      body = `<div class="mt-ladder mt-in">${D.RANKS.map((x, i) => `<div class="mt-rg ${i === here ? 'here' : i < here ? 'past' : 'ahead'}" style="--rc:${x.col}">${i === here ? '<em>You are here</em>' : ''}${K.rank(x.min, 92)}<strong>${x.n}</strong><small>Level ${x.min.toFixed(2)}+</small></div>`).join('')}</div>`;
    } else {
      body = `<div class="mt-ars mt-in">${D.ARENAS.map((a, i) => {
        const open = S.best >= a.min;
        return `<div class="mt-ar ${open ? '' : 'lk'} ${i === ai ? 'here' : ''}" style="--a:${a.a};--b:${a.b}"><i class="no">${i + 1}</i><strong>${a.n}</strong><small>${a.mood}</small>
          <span class="st">${open ? `${ic('check')}${i === ai ? 'Your arena' : 'Unlocked'}` : `${ic('lock')}Level ${a.min.toFixed(2)}`}</span><span class="gt">Gear tier ${1 + Math.floor(i / 2)}</span></div>`;
      }).join('')}</div>`;
    }
    const left = top ? `<div class="mt-bt"><b>Top rank reached</b><span>Keep playing ranked to hold ${r.n}.</span></div>`
      : `<div class="mt-bt"><b>Next: ${nx.n} at Level ${nx.min.toFixed(2)}</b><span>${(nx.min - lv).toFixed(2)} to go${ai < 7 && S.best < nextAr.min ? ` · ${esc(nextAr.n)} opens at Level ${nextAr.min.toFixed(2)}` : ''}. Ranked matches move your Level.</span></div>`;
    return `<div class="mt-pg prf">
      ${M_.head('Profile', 'Your name, Level and rank', '')}
      <section class="mt-hero">${K.rank(lv, 128)}<div class="hn"><small>${esc(S.look.name)} · ${D.FORMATS.find((f) => f[0] === S.prefs.format)[1]}</small><b style="color:${r.col}">${r.n}</b><span>Level ${lv.toFixed(2)}</span></div>
        <div class="hb">${K.bar(top ? 100 : PB.pct(lv, r.min, nx.min), { cls: 'big', col: r.col, label: top ? 'Top rank' : `${(nx.min - lv).toFixed(2)} to ${nx.n}` })}</div>
        <div class="hs"><span><b>${S.best.toFixed(2)}</b><small>Best Level</small></span><span><b>${S.owned.size}/${D.GEAR.length}</b><small>Gear owned</small></span><span><b>${S.drills.size}/10</b><small>Drills done</small></span></div></section>
      <div class="mt-tabrow">${tabs}</div>
      <div class="mt-main tp">${body}</div>
      ${M_.bar(left, K.btn('Play ranked', { k: 'pri', size: 'lg', icon: 'play', act: 'hubMode', v: 'online', primary: true }))}
    </div>`;
  },
});
