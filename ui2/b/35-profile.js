// ROUTE B · Profile: a broadcast player card on the left; Levels, the rank ladder and the arenas on the right.
// Lifetime numbers from the real ladders: counted (ranked) matches across singles, doubles and mixed.
M_.LIFE = () => {
  const st = ['singles', 'doubles', 'mixed'].map((l) => S.cards[l].stats), sum = (k) => st.reduce((n, x) => n + (x[k] || 0), 0);
  const played = sum('played'), won = sum('won');
  return [[fmt(played), 'Matches counted'], [played ? Math.round(won / played * 100) + '%' : '–', 'Win rate'], [fmt(won), 'Wins'], [fmt(Math.max(...st.map((x) => x.bestStreak || 0))), 'Best win streak']];
};
M_.relOf = () => {
  const c = S.cards[S.prefs?.ladder || 'singles'] || S.cards.singles, n = c.matches;
  if (c.provisional) return { word: 'Placing', segs: 1, txt: `Your Level is still being placed: <b>${c.placementLeft} more counted ${c.placementLeft === 1 ? 'match' : 'matches'}</b> and it settles. Until then it moves in big steps.` };
  const segs = n >= 40 ? 5 : n >= 25 ? 4 : n >= 15 ? 3 : 2;
  return { word: segs >= 4 ? 'High' : 'Settling', segs, txt: `Your Level is built from <b>${fmt(n)} counted ${n === 1 ? 'match' : 'matches'}</b>. The more you play against people near your Level, the less it moves and the more it can be trusted. Friendly and practice matches never count.` };
};
M_.lvCard = (k, name) => {
  const l = S.lv[k], r = PB.rankOf(l), nr = PB.nextRank(l), top = nr === r, cur = S.prefs.format === k;
  return `<div class="mt-lc mt-sk ${cur ? 'sel' : ''}" style="--rc:${r.col}">
    <small>${name}${cur ? ' · your default' : ''}</small>
    <b class="mt-lnum"><i data-cu="${l}" data-dec="2">${l.toFixed(2)}</i></b>
    <div class="mt-lr">${K.rank(l, 60)}<span><b>${r.n}</b><small>${top ? 'Top rank' : `${(nr.min - l).toFixed(2)} to ${nr.n}`}</small></span></div>
    ${K.bar(top ? 100 : PB.pct(l, r.min, nr.min), { cls: 'thin', col: r.col })}
    <small class="mt-lrr">${r.min.toFixed(2)}<span>${top ? '' : nr.min.toFixed(2)}</span></small></div>`;
};
M_.tabLevels = () => `<div class="mt-lcs">${M_.lvCard('singles', 'Singles')}${M_.lvCard('doubles', 'Doubles')}${M_.lvCard('mixed', 'Mixed doubles')}</div>
  <div class="mt-rel">
    <div><small>Reliability</small><b>${M_.relOf().word}</b></div>
    <div class="mt-segs rel">${[0, 1, 2, 3, 4].map((s) => `<i class="${s < M_.relOf().segs ? 'f' : ''}"></i>`).join('')}</div>
    <p>${M_.relOf().txt}</p>
  </div>`;
M_.tabRanks = () => {
  const cur = PB.rankIdx(PB.lv()), lv = PB.lv();
  return `<div class="mt-ladder">${D.RANKS.map((r, i) => {
    const nx = D.RANKS[i + 1], done = i < cur, here = i === cur, hi = nx ? `${(nx.min - 0.01).toFixed(2)}` : '8.00';
    return `<div class="mt-rg ${here ? 'here' : ''} ${done ? 'done' : ''}" style="--rc:${r.col};width:${58 + i * 6}%">
      ${M_.hex(r.col, i + 1, 54)}<b>${r.n}</b><span class="mt-band">${r.min.toFixed(2)} – ${hi}</span>
      <em>${here ? `<span class="mt-tag cy">You · ${lv.toFixed(2)}</span>${nx ? `<small>${(nx.min - lv).toFixed(2)} to go</small>` : ''}` : done ? `<span class="mt-tag ok">${ic('check')}Reached</span>` : `<span class="mt-tag">${ic('lock')}${(r.min - lv).toFixed(2)} to go</span>`}</em></div>`;
  }).reverse().join('')}</div>`;
};
M_.tabArenas = () => {
  const ai = PB.arenaIdx(), best = S.best;
  return `<div class="mt-arenas">${D.ARENAS.map((a, i) => {
    const open = best >= a.min, cur = i === ai, nxt = i === ai + 1;
    return `<div class="mt-ar ${open ? '' : 'lock'} ${cur ? 'cur' : ''} ${nxt ? 'nxt' : ''}" style="--a:${a.a}">
      <span class="mt-arimg" style="background:linear-gradient(135deg,${a.a},${a.b})"></span><span class="mt-arbig">${i + 1}</span>
      <span class="mt-arn">${i + 1}</span>
      <div class="mt-art"><b>${a.n}</b><small>${a.mood}</small></div>
      <span class="mt-ars">${cur ? '<span class="mt-tag cy">Current</span>' : open ? `<span class="mt-tag ok">${ic('check')}Unlocked</span>` : `<span class="mt-tag ${nxt ? 'gold' : ''}">${ic('lock')}Level ${a.min.toFixed(2)}</span>`}${nxt ? `<small>${(a.min - best).toFixed(2)} to go</small>` : ''}</span></div>`;
  }).join('')}</div><p class="mt-armsg">Arenas unlock by the highest Level you have reached (${best.toFixed(2)}), so a bad week never takes one away.</p>`;
};

PB.screen('profile', {
  title: 'Profile', nav: 'profile',
  laws: [
    ['chunking', 'Three tabs (Levels, Ranks, Arenas) hold what could have been 20 numbers on one wall. Lifetime stats sit beside the title as a single line of four.'],
    ['goal', 'Every Level card, the ladder row and the next arena show how far you are from the next step, in numbers and in a bar.'],
    ['similarity', 'Singles, Doubles and Mixed use the same card, so comparing them is a glance, not a read.'],
    ['working', 'Reliability is explained in one sentence beside the Levels, so you do not have to remember why your Level moves.'],
    ['aesthetic', 'A rank hex and big numbers say who you are; no character, no photo, so the page loads the eye with the one thing that matters: your Level.'],
    ['restorff', 'One orange button, "Play to climb". The tabs and cards are glass and cyan so only the next action jumps out.'],
  ],
  render() {
    const tab = PB.tab('profile', 'levels'), lvl = PB.lv(), r = PB.rankOf(lvl), fm = D.FORMATS.find((f) => f[0] === S.prefs.format)[1];
    const tabs = K.tabs([['levels', 'Levels'], ['ranks', 'Ranks'], ['arenas', 'Arenas']], tab);
    const body = tab === 'levels' ? M_.tabLevels() : tab === 'ranks' ? M_.tabRanks() : M_.tabArenas();
    return `<div class="mt-wrap"><div class="mt-head">${K.ribbon('Profile', `${esc(S.look.name)} · ${r.n} · ${fm} ${lvl.toFixed(2)}`)}<span class="sp"></span><div class="mt-life">${M_.LIFE().map(([n, l]) => `<div class="mt-stat"><b>${n}</b><small>${l}</small></div>`).join('')}</div></div>
      <div class="mt-tabrow">${tabs}</div><div class="mt-pbody">${body}</div></div>
    <div class="mt-foot">${K.btn('Play to climb', { k: 'pri', size: 'lg', icon: 'play', go: 'play', primary: true })}</div>`;
  },
  after(el) { M_.count(el); },
});
