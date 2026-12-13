// ROUTE B · Rewards: one calm beat per step (chest, coins, quest, rank up). Every step skippable; under ten seconds with Enter.
const F_rar = (t) => D.RARITY[t] || { n: 'Free', col: '#38d98a', h: 1 };
const F_hours = (t) => { const h = F_rar(t).h; return h >= 24 ? `${h / 24} days` : `${h} hour${h === 1 ? '' : 's'}`; };

function F_slots(newIdx) {
  return `<div class="flw-slots">${S.chests.map((c, i) => {
    if (!c) return `<div class="sl empty"><span>${ic('plus')}</span><small>Empty</small></div>`;
    const r = F_rar(c.t), nw = i === newIdx;
    return `<div class="sl ${nw ? 'new' : ''}" style="--rc:${r.col}">${K.chest(c.t, c.st === 'ready')}<b>${r.n}</b>${nw ? '<u>New</u>' : `<small>${c.st === 'ready' ? 'Ready' : c.st === 'unlocking' ? 'Unlocking' : c.st === 'queued' ? 'Queued' : r.h + 'h'}</small>`}</div>`;
  }).join('')}</div>`;
}
function F_stepChest(r) {
  if (r.chestFull) return `<div class="flw-l"><small>Chest</small><h1>Chests are full</h1><p>All four slots hold a chest. Open one from Home to make room, or play on. Nothing is lost: your Coins and points are already saved.</p>${F_slots(-1)}</div>
    <div class="flw-c"><i class="beam"></i><div class="fl-crate off">${K.chest('common')}<span>${ic('lock')}</span></div></div>`;
  const idx = S.chests.map((c, i) => (c && c.st === 'locked' && c.t === r.chest ? i : -1)).filter((i) => i >= 0).pop(), rr = F_rar(r.chest);
  return `<div class="flw-l"><small>Chest earned</small><h1>${rr.n} chest</h1><p>Added to slot ${idx + 1}. It unlocks in <b>${F_hours(r.chest)}</b> once you start it from Home.</p>${F_slots(idx)}</div>
    <div class="flw-c" style="--rc:${rr.col}"><i class="beam"></i><i class="glow"></i><div class="fl-crate drop">${K.chest(r.chest)}</div><i class="floor"></i></div>`;
}
function F_stepCareer(r) {
  return `<div class="flw-l"><small>Career pay</small><h1>${r.win ? 'Round won' : 'Round played'}</h1><p>Career money stays in your Career account. It never converts to Coins, and Coins never buy Career results.</p>
      <div class="flw-big"><span>$<b data-to="${r.career.prize}" data-dur="1100">0</b></span><em>Prize money</em></div></div>
    <div class="flw-r"><div class="flw-card"><small>This week</small><h2>${r.career.next ? 'Next match ready' : 'Week done'}</h2><p class="nx">${ic('calendar')}<span>${r.career.next ? 'Another match is waiting in this event.' : 'Back in Career, finish the week to see your report.'}</span></p></div></div>`;
}
function F_stepCoins(r) {
  if (r.career) return F_stepCareer(r);
  const t = PB.tierOf(), base = D.tierNeed(t), nxt = t < 30 ? D.tierNeed(t + 1) : base, span = Math.max(1, nxt - base);
  const to = t >= 30 ? 100 : PB.pct(S.points, base, nxt), fp = S.points - r.pts, from = fp >= base ? PB.pct(fp, base, nxt) : 0;
  const nx = D.TRACK[Math.min(29, t)], nxLabel = nx.ch ? `${F_rar(nx.ch).n} chest` : nx.c ? `${nx.c} Coins` : 'a gear piece';
  return `<div class="flw-l"><small>${r.career ? 'Career pay' : 'Coins and points'}</small><h1>Nicely played</h1><p>${r.win ? 'Coins pay for gear and chests.' : 'Even a loss pays something. Coins and points never buy Level or skill.'}</p>
      <div class="flw-big"><i class="coin-i"></i><span>+<b data-to="${r.coins}" data-dur="1100">0</b></span><em>Coins · now ${PB.fmt(S.coins)}</em></div></div>
    <div class="flw-r"><div class="flw-card"><small>Season track</small><h2>Tier ${t}</h2><p class="pt">+<b data-to="${r.pts}" data-dur="900">0</b> season points</p>${K.bar(from, { cls: 'big flw-bar', col: 'var(--cy)', label: t >= 30 ? 'Track complete' : `${S.points - base} / ${span}` })}
      <p class="nx">${ic('gift')}<span>${t >= 30 ? 'You reached the last tier' : `Next reward at Tier ${t + 1}: <b>${nxLabel}</b>`}</span></p>
      ${r.career ? `<p class="nx">${ic('briefcase')}<span>Career: <b>$${PB.fmt(r.career.prize)}</b> prize money</span></p>` : ''}</div><i class="to" data-to="${to}"></i></div>`;
}
function F_stepQuest(r) {
  const q = S.quests.daily, done = q[0][1] >= q[0][2];
  return `<div class="flw-l"><small>Daily quests</small><h1>${r.win && done ? 'Quest done' : 'Quest progress'}</h1><p>${r.win && done ? 'You finished today\u2019s match quest. Claim it right here.' : 'A win is the fastest way to move today\u2019s match quest. Your other quests carry on.'}</p></div>
    <div class="flw-r"><div class="flw-card q">${q.map(([t, p, g, cl], i) => `<div class="fl-qr ${i === 0 ? 'hot' : ''} ${p >= g ? 'done' : ''}"><span class="ck">${p >= g ? ic('check') : ''}</span><div><b>${esc(t)}</b>${K.bar(PB.pct(p, 0, g), { cls: 'thin', col: p >= g ? 'var(--ok)' : 'var(--cy)' })}</div><em>${Math.min(p, g)}/${g}</em>${i === 0 && p >= g ? (cl ? '<u>Claimed</u>' : `<button class="btn ok sm" data-act="qclaim" data-k="daily" data-i="0"><span>Claim +30</span></button>`) : ''}</div>`).join('')}</div></div>`;
}
function F_stepRank(r) {
  const nw = PB.rankOf(r.after), old = PB.rankOf(r.before), ar = D.ARENAS.find((a) => a.min > r.before && a.min <= r.after), nr = PB.nextRank(r.after);
  return `<div class="flw-rank" style="--rc:${nw.col}"><i class="rays"></i><i class="rays b"></i>
    <small>Rank up</small>
    <div class="bd">${K.rank(r.after, 380)}<i class="sw"></i></div>
    <h1>${nw.n}</h1>
    <div class="mv"><span>${K.rank(r.before, 56)}${old.n}</span><i>${ic('next')}</i><span class="n">${K.rank(r.after, 56)}${nw.n}</span><em>Level ${F_lv(r.after)}</em></div>
    <div class="un">${ar ? `<span class="th" style="background-image:url(${PB.arena(D.ARENAS.indexOf(ar), 'court')})"></span><span><small>New arena unlocked</small><b>${ar.n}</b></span>` : `<span class="th g">${ic('target')}</span><span><small>Next goal</small><b>${nr === nw ? 'You are at the top' : `${nr.n} at Level ${nr.min.toFixed(2)}`}</b></span>`}</div></div>`;
}

PB.screen('rewards', {
  title: 'Rewards', chrome: false, noBack: true, wash: 'flsw', sharp: true, kind: 'wide',
  get arena() { const st = S.rewards && S.rewards.steps[S.rewards.i]; return st && st.type === 'rankup' ? PB.arenaIdx() : F_arena(); },
  esc: () => PB.acts.rskip(),
  laws: [
    ['peakend', 'Each reward is its own calm beat, and the Rank Up is the last and biggest. The flow ends on one button that goes Home.'],
    ['goal', 'The season bar fills toward the next tier and names its reward, so every match visibly moves a goal closer.'],
    ['zeigarnik', 'Step pips show how many beats are left, and the chest slots show how many are still empty or waiting.'],
    ['fitts', 'Next is the same big orange button in the same bottom-right place on every step. Mashing Enter finishes in about five seconds.'],
    ['working', 'The chest step says which slot it landed in and how long it takes to open, so no one has to look it up on Home.'],
    ['doherty', 'Numbers count up, the chest drops and the bar slides within half a second of arriving on each step.'],
  ],
  render() {
    if (!S.rewards.steps[S.rewards.i]) { PB.after(0, () => PB.acts.rskip()); return ''; } // nothing to collect (an academy match)
    const rw = S.rewards, r = S.res, i = rw.i, n = rw.steps.length, st = rw.steps[i], last = i === n - 1, rank = st.type === 'rankup';
    const body = { chest: F_stepChest, coins: F_stepCoins, quest: F_stepQuest, rankup: F_stepRank }[st.type](r);
    const nextLabel = rank && last ? (S.session?.kind === 'career' ? 'Back to Career' : 'Back to Home') : last ? (S.session?.kind === 'career' ? 'Back to Career' : 'Back to Home') : 'Next';
    return `<div class="flw ${st.type}">
      <div class="flw-top"><small>Reward ${i + 1} of ${n}</small>${F_pips(i, n)}</div>
      ${body}
      <div class="flw-act">${last ? '' : K.btn('Skip all', { k: 'ghost', size: 'lg', act: 'rskip' })}${K.btn(nextLabel, { k: 'pri', size: 'lg', icon: last ? 'home' : 'next', act: 'rnext', primary: true })}</div>
      ${F_legend([['Enter', nextLabel], ['M', 'Sound']])}
    </div>`;
  },
  after() {
    const st = S.rewards.steps[S.rewards.i]; if (!st) return;
    PB.sfx(st.type === 'rankup' ? 'win' : st.type === 'chest' ? 'chest' : 'coin');
    PB.$$('.flw b[data-to]').forEach((b) => PB.after(350, () => PB.countUp(b, +b.dataset.to, +b.dataset.dur || 900)));
    const to = PB.$('.flw .to'), bar = PB.$('.flw-bar i');
    if (to && bar) PB.after(600, () => { bar.style.width = to.dataset.to + '%'; });
  },
});
