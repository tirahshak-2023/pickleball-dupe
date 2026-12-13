// ROUTE C · Results, Rewards, Chest. The peak moments: restrained, lit with tier colour, counted up. No cartoon.

const F_money = (n) => '$' + PB.fmt(n);
const F_count = (n, to, ms, fmtv, from = 0) => { const t0 = performance.now(); const step = (t) => { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3); n.textContent = fmtv(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); };
const F_tierAt = (pts) => { let t = 0; for (let i = 1; i <= 30; i++) if (pts >= D.tierNeed(i)) t = i; return t; };
const F_tierPct = (pts, t) => { const a = t ? D.tierNeed(t) : 0, b = D.tierNeed(t + 1); return PB.clamp((pts - a) / (b - a) * 100, 0, 100); };

// ---- results ----------------------------------------------------------------------------------------------
PB.screen('results', {
  title: 'Results', chrome: false, noBack: true, cls: 'fl-dim', esc() {},
  laws: [
    ['peakend', 'The result is the peak: a lit headline, the score, and a Level that counts up. The last thing you see is one Continue button, so the end is calm and clear.'],
    ['working', 'The Level change comes with its reason in plain words, and the four stats sit beside it, so nobody has to ask why the number moved.'],
    ['restorff', 'Only Continue is teal. Rematch is outlined glass, so the finishing action is obvious.'],
    ['doherty', 'The Level number starts counting the moment the page opens, with the change chip following it.'],
    ['goal', 'The bar under the Level shows how far you are from the next rank, so even a small rise reads as progress toward something.'],
    ['mental', 'A defeat stays respectful: the same layout, a calmer colour, and one line on what to try next. Practice and friendly matches say plainly that Level does not change.'],
  ],
  render() {
    const r = S.res, s = S.session, win = r.win, bo3 = s.length === 3, car = !!r.career;
    this.arena = s.arena;
    const col = r.rankUp ? '#f2b84b' : win ? '#27d3dc' : '#6f86a8';
    const cur = PB.rankOf(r.after), nxt = PB.nextRank(r.after), top = nxt === cur;
    const pct = (v) => (top ? 100 : PB.clamp((v - cur.min) / (nxt.min - cur.min) * 100, 0, 100));
    const st = r.stats, dsg = r.delta > 0 ? 'pos' : r.delta < 0 ? 'neg' : '';
    const tip = win ? (st.perfect >= 8 ? 'Your timing was sharp. Keep taking the ball early.' : 'Solid win. Next, try a Perfect-timing drill.') : (st.errors > st.winners ? 'More errors than winners: play soft (K) when stretched.' : (Math.abs(r.you - r.bot) <= 2 ? 'A close one. Rematch now, or head home.' : 'Not your day. A rematch, or a drill first?'));
    const level = car
      ? r.career.academy ? K.panel('Academy match', `<p class="why">${win ? 'A win in front of your coach.' : 'A loss, but your coach saw how you played.'} There is no prize money at the academy.</p>`, { cls: 'flr-p' }) : K.panel(F_careerKind(S.session || {}), `<div class="flr-car"><div><small>Prize money</small><b>${F_money(r.career.prize || 0)}</b></div><div><small>This week</small><b>${r.career.next ? 'Next match ready' : 'Week done'}</b></div></div><p class="why">Career matches never change your Level. Money stays in Career and is never converted to Coins.</p>`, { cls: 'flr-p', aside: 'Pro controls' })
      : K.panel(`Level · ${F_fmtName(s.format)[1]}`, `<div class="flr-lv" style="--rc:${cur.col}">${K.rank(r.after, 116)}<div class="num"><b id="flLvN">${r.before.toFixed(2)}</b>${r.counts ? `<em class="d ${dsg}"><span id="flD">0.00</span></em>` : '<em class="d">No change</em>'}</div></div>
        <div class="flr-bar">${K.bar(pct(r.before), { cls: 'big', col: cur.col })}<div class="ends"><small>${cur.n}</small><small>${top ? 'Top rank' : `${nxt.n} at ${nxt.min.toFixed(2)}`}</small></div></div>
        <p class="why">${r.rankUp ? '<b>Rank up!</b> ' : ''}${esc(r.reason)}</p>`, { cls: 'flr-p', aside: r.counts ? (s.kind === 'crew' ? 'Crew battle' : 'Ranked') : 'Level unchanged' });
    const tiles = [['Winners', st.winners, 'target'], ['Errors', st.errors, 'x'], ['Longest rally', st.best, 'swap'], ['Perfect timings', st.perfect, 'star']];
    const chips = car ? '' : `<span class="chip2">${K.coin(0, 'cc')}<small>Coins</small></span><span class="chip2"><i>${ic('trophy')}</i><b class="cp">+0</b><small>Season points</small></span>${r.chest ? `<span class="chip2 gl" style="--tc:${K.tierCol(r.chest)}"><i class="mini">${K.chest(r.chest)}</i><b>${D.RARITY[r.chest].n}</b><small>Chest earned</small></span>` : r.chestFull ? `<span class="chip2 warn"><i>${ic('lock')}</i><b>Chests full</b><small>Open one first</small></span>` : ''}`;
    return `<div class="flr ${win ? 'win' : 'loss'}" style="--gl:${col}">
      ${F_glow(col)}
      <header class="flr-h"><small>${F_kind(s)} · ${F_fmtName(s.format)[1]} · ${D.ARENAS[s.arena].n}</small><h1>${win ? 'Victory' : 'Defeat'}</h1>
        <div class="flr-sc"><span>${esc(S.look.name)}</span><b>${bo3 ? r.gw[0] : r.you}</b><i>–</i><b>${bo3 ? r.gw[1] : r.bot}</b><span>${esc(F_first(s.opp))}</span></div>${r.retired ? `<small class="gm">${r.retired === 'me' ? 'Forfeited' : 'Your opponent retired'}${bo3 ? ` · last game ${r.you}–${r.bot}` : ''}</small>` : bo3 ? `<small class="gm">Games · last game ${r.you}–${r.bot}</small>` : ''}</header>
      <div class="flr-row">${level}
        ${K.panel(`Match stats`, `<div class="flr-st">${tiles.map(([n, v, i]) => `<div><i>${ic(i)}</i><b data-to="${v}">0</b><small>${n}</small></div>`).join('')}</div><p class="why">${tip}</p>`, { cls: 'flr-p', aside: `${st.shots} shots` })}</div>
      ${chips ? `<div class="flr-chips">${chips}</div>` : ''}
      <div class="flr-act">${car ? '' : K.btn('Rematch', { k: 'ghost', size: 'lg', icon: 'swap', act: 'rematch' })}${K.btn('Continue', { k: 'pri', size: 'lg', icon: 'next', act: 'toRewards', primary: true })}</div>
    </div>`;
  },
  after(el) {
    const r = S.res;
    PB.after(250, () => PB.sfx(r.win ? 'win' : 'tick'));
    if (r.career && !r.career.academy) { F_count(PB.$('.flr-car b', el), r.career.prize, 1200, F_money); }
    else {
      PB.countUp(PB.$('#flLvN', el), r.after, 1300, 2, r.before);
      const d = PB.$('#flD', el); if (d) PB.countUp(d, Math.abs(r.delta), 1300, 2, 0);
      const cur = PB.rankOf(r.after), nxt = PB.nextRank(r.after), top = nxt === cur, bar = PB.$('.flr-bar .bar i', el);
      if (bar) setTimeout(() => { bar.style.width = (top ? 100 : PB.clamp((r.after - cur.min) / (nxt.min - cur.min) * 100, 0, 100)) + '%'; }, 120);
      const cc = PB.$('.cc b', el); if (cc) PB.countUp(cc, r.coins, 1000, 0); const cp = PB.$('.cp', el); if (cp) { PB.countUp(cp, r.pts, 1000, 0); }
    }
    PB.$$('.flr-st b', el).forEach((b, i) => setTimeout(() => PB.countUp(b, +b.dataset.to, 900, 0), 120 * i));
  },
});
// ---- rewards -------------------------------------------------------------------------------------------------
const F_STEPNAME = { chest: 'Chest', coins: 'Rewards', quest: 'Quest', rankup: 'Rank up' };
PB.screen('rewards', {
  title: 'Rewards', chrome: false, noBack: true, cls: 'fl-dim', esc() {},
  laws: [
    ['chunking', 'Each reward is its own calm beat: chest, coins, quest, rank. One idea per page, never a long receipt.'],
    ['zeigarnik', 'The step dots show how many beats are left, and the season and quest bars show the unfinished goal that the reward moved forward.'],
    ['peakend', 'A rank-up gets the whole screen and gold light. The last step says exactly where Next goes.'],
    ['fitts', 'Next is the one big button at the bottom centre. Skip is small, top-right, and far from it.'],
    ['doherty', 'Numbers count up and bars slide as each beat opens. The whole walk-through takes under ten seconds, or one press to skip.'],
  ],
  render() {
    const R = S.rewards, step = R.steps[R.i], r = S.res, s = S.session, last = R.i === R.steps.length - 1, car = s.kind === 'career';
    if (!step) { PB.after(0, () => PB.acts.rskip()); return ''; } // nothing to collect (an academy match)
    this.arena = s.arena;
    const dots = `<div class="flw-dots" aria-label="Step ${R.i + 1} of ${R.steps.length}">${R.steps.map((_, i) => `<i class="${i < R.i ? 'done' : i === R.i ? 'on' : ''}"></i>`).join('')}</div>`;
    let col = '#27d3dc', body = '';
    if (step.type === 'chest') {
      if (r.chest) {
        const c = r.chest, rr = D.RARITY[c]; col = K.tierCol(c);
        const mine = S.chests.map((x, i) => (x && x.t === c && x.st === 'locked' ? i : -1)).filter((i) => i >= 0).pop();
        body = `<div class="flw-chest in" style="--tc:${col}"><div class="cs">${K.chest(c)}</div></div>
          <div class="flw-t"><small>Chest earned</small><h1>${rr.n} chest</h1><p>Start it from Home. Opening takes ${rr.h} ${rr.h === 1 ? 'hour' : 'hours'}.</p></div>
          <div class="flw-slots">${S.chests.map((x, i) => `<span class="${i === mine ? 'new' : ''} ${x ? '' : 'empty'}" style="--tc:${x ? K.tierCol(x.t) : '#4a5d78'}">${x ? K.chest(x.t) : ic('plus')}</span>`).join('')}</div>`;
      } else {
        col = '#8fa4bf';
        body = `<div class="flw-chest dim"><div class="cs">${K.chest('rare')}</div></div><div class="flw-t"><small>Chest slots</small><h1>Chests are full</h1><p>Open one on Home first, or play on. This chest was not saved.</p></div>
          <div class="flw-slots">${S.chests.map((x) => `<span style="--tc:${x ? K.tierCol(x.t) : '#4a5d78'}">${x ? K.chest(x.t) : ic('plus')}</span>`).join('')}</div>`;
      }
    } else if (step.type === 'coins') {
      if (car) {
        body = `<div class="flw-t"><small>Event reward</small><h1>Prize money</h1></div>
          <div class="flw-big"><div><b class="n" data-to="${r.career.prize}" data-money="1">$0</b><small>Prize money</small></div><i></i><div><b>${r.career.next ? 'Next match ready' : 'Week done'}</b><small>This week</small></div></div>
          <p class="flw-note">Career money stays in Career. It is never converted to Coins.</p>`;
      } else {
        const t1 = F_tierAt(S.points), t0 = F_tierAt(S.points - r.pts), nx = D.TRACK[t1] || null;
        body = `<div class="flw-t"><small>Match reward</small><h1>${r.win ? 'Coins and points' : 'Still worth it'}</h1></div>
          <div class="flw-big"><div><span class="cn">${K.coin('')}</span><b class="n" data-to="${r.coins}" data-plus="1">+0</b><small>Coins</small></div><i></i><div><b class="n" data-to="${r.pts}" data-plus="1">+0</b><small>Season points</small></div></div>
          <div class="flw-season"><div class="row"><b>Season tier ${t1}</b>${t1 > t0 ? '<em>Tier up!</em>' : ''}<small>${nx ? `Next reward at tier ${nx.t}: ${nx.ch ? D.RARITY[nx.ch].n + ' chest' : nx.c + ' coins'}` : 'Season complete'}</small></div>${K.bar(t1 > t0 ? 0 : F_tierPct(S.points - r.pts, t1), { cls: 'big', label: '' }).replace('<i ', `<i data-to="${F_tierPct(S.points, t1)}" `)}</div>`;
      }
    } else if (step.type === 'quest') {
      const dq = S.quests.daily, q = r.win ? dq[0] : (dq.filter((x) => !x[3]).sort((a, b) => b[1] / b[2] - a[1] / a[2])[0] || dq[0]);
      const done = q[1] >= q[2], adv = r.win && q === dq[0];
      body = `<div class="flw-t"><small>Daily quest</small><h1>${adv ? 'Quest moved forward' : done ? 'A quest is ready' : 'Your closest quest'}</h1></div>
        <div class="flw-quest ${done ? 'done' : ''}"><div class="q"><i>${ic(done ? 'check' : 'quests')}</i><b>${esc(q[0])}</b><span>${q[1]} / ${q[2]}</span></div>
          ${K.bar(0, { cls: 'big', col: done ? '#f2b84b' : 'var(--teal)' }).replace('<i ', `<i data-to="${PB.pct(q[1], 0, q[2])}" `)}
          <p>${done ? 'Complete. Claim your reward in Quests.' : `${q[2] - q[1]} to go.`}${adv ? '' : ' No quest moved this time.'}</p></div>`;
    } else {
      col = '#f2b84b';
      const nr = PB.rankOf(r.after), pr = PB.rankOf(r.before), ar = D.ARENAS.find((a) => a.min <= r.after && a.min > r.before);
      body = `<div class="flw-rank">${K.rank(r.after, 300)}</div>
        <div class="flw-t gold"><small>Rank up</small><h1>${nr.n}</h1><p>${pr.n} <span>→</span> ${nr.n} · Level ${r.after.toFixed(2)}</p></div>
        ${ar ? `<div class="flw-unl"><span class="ph" style="background-image:url(${PB.arena(D.ARENAS.indexOf(ar), 'wide')})"></span><span class="tx"><small>New arena unlocked</small><b>${ar.n}</b></span></div>` : `<div class="flw-unl"><span class="tx"><small>Unlocked</small><b>Ranked matches at ${nr.n} Level</b></span></div>`}`;
    }
    return `<div class="flw" style="--gl:${col}" data-step="${step.type}">
      ${F_glow(col)}
      <header class="flw-top"><span class="lbl">${F_STEPNAME[step.type]} · ${R.i + 1} of ${R.steps.length}</span>${dots}<span class="skp">${K.btn('Skip', { k: 'ghost', size: 'sm', icon: 'skip', act: 'rskip' })}</span></header>
      <div class="flw-body">${body}</div>
      <div class="flw-act">${K.btn(last ? (car ? 'Back to Career' : 'Back to Home') : 'Next', { k: 'pri', size: 'lg', icon: last ? 'home' : 'next', act: 'rnext', primary: true })}</div>
    </div>`;
  },
  after(el) {
    PB.$$('[data-to]', el).forEach((n) => {
      const to = +n.dataset.to;
      if (n.tagName === 'I') { setTimeout(() => { n.style.width = to + '%'; }, 250); return; }
      F_count(n, to, 1100, (v) => (n.dataset.money ? F_money(v) : n.dataset.plus ? '+' + PB.fmt(v) : PB.fmt(v)));
    });
    PB.after(200, () => S.rewards.steps[S.rewards.i] && PB.sfx(S.rewards.steps[S.rewards.i].type === 'chest' ? 'chest' : 'coin'));
  },
});

// ---- chest ------------------------------------------------------------------------------------------------------
let F_kt = [];
function F_kstage(st) {
  const k = PB.$('.flk'); if (!k || k.dataset.st === st) return;
  k.dataset.st = st;
  if (st === 'burst') PB.sfx('chest');
  if (st === 'open') {
    const l = S.loot, c = PB.$('#flC'); if (c) PB.countUp(c, l.coins, 1100, 0);
    const b = PB.$('#flClaim'); if (b) { b.setAttribute('data-back', ''); b.removeAttribute('disabled'); if (PB.S.ui.kb) b.focus({ preventScroll: true }); }
    PB.sfx('coin');
  }
}
PB.screen('chest', {
  title: 'Chest', chrome: false, cls: 'fl-dim',
  laws: [
    ['peakend', 'The chest is the peak. It shakes, bursts, and the coins and gear arrive in a short staged reveal, then one Claim button ends it.'],
    ['doherty', 'The shake starts instantly and the whole reveal lands in about two seconds. A click anywhere fast-forwards it.'],
    ['working', 'The item card spells out name, tier, slot and effect. Look-only gear says plainly that it never changes your stats.'],
    ['restorff', 'Only the item card and the Claim button are lit once the dust settles, so the eye lands on what you won.'],
    ['fitts', 'Claim is a full-size button at the bottom centre, and Enter works as soon as the reveal ends.'],
  ],
  render() {
    const l = S.loot, free = l.t === 'free', g = l.item ? D.GBY[l.item] : null, col = free ? '#27d3dc' : K.tierCol(l.t), rn = free ? 'Free' : D.RARITY[l.t].n;
    const parts = Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2 + (i % 2) * 0.2, d = 320 + (i % 4) * 90; return `<i style="--dx:${Math.round(Math.cos(a) * d)}px;--dy:${Math.round(Math.sin(a) * d * 0.62 - 40)}px;--dl:${(i % 5) * 40}ms"></i>`; }).join('');
    return `<div class="flk" data-st="shake" style="--tc:${col};--gl:${col}">
      ${F_glow(col)}
      <i class="flk-flash"></i><i class="flk-rays"></i>
      <div class="flk-chest"><div class="c">${K.chest(l.t)}</div><div class="o">${K.chest(l.t, true)}</div></div>
      <div class="flk-parts">${parts}</div>
      <header class="flk-h"><small>${rn} chest</small><h1>${g ? 'You found gear' : 'Coins from the chest'}</h1></header>
      <div class="flk-rev">
        <div class="co"><span class="cn">${K.coin('')}</span><b id="flC">0</b><small>Coins</small></div>
        ${g ? `<div class="it">${K.gearCard({ rar: g.rar, rating: g.tier, icon: K.gearIcon(g), name: g.name, line: `${D.SLOTS[g.slot]} · ${K.tierName(g.rar)}`, chips: [g.fx], cls: 'big' })}<div class="tx"><small>New in your Locker</small><p>${g.fx === 'Look only' ? 'Look-only items never change your stats.' : `${esc(g.fx)}. A small bonus: skill still decides the point.`}</p></div></div>` : `<div class="it none"><p>No new gear this time.</p><small>Every chest still adds Coins.</small></div>`}
      </div>
      <div class="flk-act">${K.btn('Claim', { k: 'pri', size: 'xl', icon: 'check', primary: true, attrs: 'id="flClaim"' })}</div>
      <p class="flk-skip">Click anywhere to skip</p>
    </div>`;
  },
  after(el) {
    F_kt.forEach(clearTimeout);
    PB.sfx('chest');
    F_kt = [PB.after(1000, () => F_kstage('burst')), PB.after(1450, () => F_kstage('open'))];
    PB.$('.flk', el).addEventListener('click', (e) => { if (PB.$('.flk').dataset.st !== 'open' && !e.target.closest('[data-back]')) { F_kt.forEach(clearTimeout); F_kstage('burst'); F_kstage('open'); } });
  },
});
